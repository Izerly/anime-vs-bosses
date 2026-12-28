import { PLANTS } from "../config/plants";
import { ZOMBIES } from "../config/zombies";
import { ZOMBIE_RIG_LAYER_IDS } from "../game/zombieAnim";

export const MISC_IDS = [
  "wall_nut_d1",
  "wall_nut_d2",
  "tall_nut_d1",
  "tall_nut_d2",
  "meme_dog_chew",
  "meme_dog_bite",
  "pumpkin_back",
  "pumpkin_front",
  "pumpkin_back_d1",
  "pumpkin_front_d1",
  "pumpkin_back_d2",
  "pumpkin_front_d2",
  "cabbage_arm",
  "kernel_arm",
  "melon_arm",
  "winter_arm",
  "boss_ash",
  "boss_basic_armless",
  "boss_basic_headless",
  "boss_sushki_d1",
  "boss_sushki_d2",
  "boss_sushki_armless",
  "boss_sushki_headless",
  "boss_bucket_pot_d1",
  "boss_bucket_pot_d2",
  "boss_tray_shield_d1",
  "boss_tray_shield_d2",
  "boss_juice_armless",
  "boss_juice_headless",
  "boss_cola_armless",
  "boss_cola_headless",
  "boss_headshake_armless",
  "boss_headshake_headless",
  "boss_garland_flag_armless",
  "boss_garland_flag_headless",
  "zombie_arm",
  "zombie_head",
  "debris_pot",
  "debris_tray",
  "mower_lawn",
  "mower_pool",
  "mower_roof",
  "sun",
  "shovel",
  "gravestone",
  "pot_icon",
  "pea",
  "snow_pea_proj",
  "cabbage",
  "melon",
  "winter_melon_proj",
  "snowball_boss",
  "fume",
  "kernel",
  "butter",
  "star_proj",
  "spike_proj",
  ...ZOMBIE_RIG_LAYER_IDS,
];

/** Палитра кэшированных тонировок (гипноз — фиолетовый, без ctx.filter каждый кадр). */
export const TINT_COLORS: Record<string, { color: string; alpha: number; highlight?: string }> = {
  hypno: { color: "#B44BE0", alpha: 0.44, highlight: "#FFB3FF" },
};

export const STAGE_IDS = [
  "stage_yard_day",
  "stage_yard_night",
  "stage_pool",
  "stage_roof",
];

interface EmbeddedAssets {
  __AVB_ASSETS?: Record<string, string>;
}

export function getUnitSpriteUrl(id: string): string {
  const embedded = (window as unknown as EmbeddedAssets).__AVB_ASSETS;
  return embedded?.[id] ?? `./assets/sprites/units/${id}.png`;
}

export function getStageSpriteUrl(id: string): string {
  const embedded = (window as unknown as EmbeddedAssets).__AVB_ASSETS;
  return embedded?.[id] ?? `./assets/sprites/stages/${id}.png`;
}

export class AssetLoader {
  private images = new Map<string, HTMLImageElement>();
  private tintCache = new Map<string, HTMLCanvasElement>();
  /** Активная тонировка для drawCentered/drawUnitAnchored (ключ из TINT_COLORS) или null. */
  public tintKey: string | null = null;

  private tinted(id: string, img: HTMLImageElement): CanvasImageSource {
    const key = this.tintKey;
    if (!key || typeof document === "undefined") return img;
    const preset = TINT_COLORS[key];
    if (!preset) return img;
    const cacheKey = `${id}|${key}`;
    const cached = this.tintCache.get(cacheKey);
    if (cached) return cached;
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth || img.width;
    cv.height = img.naturalHeight || img.height;
    const c = cv.getContext("2d");
    if (!c) return img;
    c.drawImage(img, 0, 0, cv.width, cv.height);
    c.globalCompositeOperation = "source-atop";
    c.globalAlpha = preset.alpha;
    c.fillStyle = preset.color;
    c.fillRect(0, 0, cv.width, cv.height);
    if (preset.highlight) {
      c.globalCompositeOperation = "source-atop";
      c.globalAlpha = 0.22;
      const g = c.createLinearGradient(0, 0, cv.width, cv.height);
      g.addColorStop(0, preset.highlight);
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, cv.width, cv.height);
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    this.tintCache.set(cacheKey, cv);
    return cv;
  }

  public async loadAll(): Promise<void> {
    const embedded = (window as unknown as EmbeddedAssets).__AVB_ASSETS;
    const tasks: Promise<void>[] = [];
    for (const stage of STAGE_IDS) {
      const url = embedded?.[stage] ?? `./assets/sprites/stages/${stage}.png`;
      tasks.push(this.loadImage(`bg_${stage}`, url));
    }
    const unitIds = new Set<string>([
      ...Object.keys(PLANTS),
      ...Object.keys(ZOMBIES),
      ...MISC_IDS,
    ]);
    for (const id of unitIds) {
      tasks.push(this.loadImage(id, getUnitSpriteUrl(id)));
    }
    await Promise.all(tasks);
  }

  private loadImage(key: string, url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        resolve();
      };
      img.onerror = () => reject(new Error(`Не удалось загрузить спрайт: ${url}`));
      img.src = url;
    });
  }

  public get(id: string): HTMLImageElement | undefined {
    return this.images.get(id);
  }

  /** Готовый к отрисовке источник (с учётом активного tintKey): для скиннинга/склейки слоёв. */
  public getDrawable(id: string): CanvasImageSource | undefined {
    const img = this.images.get(id);
    return img ? this.tinted(id, img) : undefined;
  }

  public drawUnitAnchored(
    ctx: CanvasRenderingContext2D,
    id: string,
    footX: number,
    footY: number,
    drawW: number,
    drawH: number,
    anchorY = 0.9
  ): boolean {
    const img = this.images.get(id);
    if (!img) return false;
    ctx.drawImage(this.tinted(id, img), footX - drawW * 0.5, footY - drawH * anchorY, drawW, drawH);
    return true;
  }

  public drawCentered(
    ctx: CanvasRenderingContext2D,
    id: string,
    cx: number,
    cy: number,
    w: number,
    h: number
  ): boolean {
    const img = this.images.get(id);
    if (!img) return false;
    ctx.drawImage(this.tinted(id, img), cx - w / 2, cy - h / 2, w, h);
    return true;
  }

  public drawStage(
    ctx: CanvasRenderingContext2D,
    stageId: string,
    w: number,
    h: number
  ): void {
    const img = this.images.get(`bg_${stageId}`);
    if (img) ctx.drawImage(img, 0, 0, w, h);
  }
}
