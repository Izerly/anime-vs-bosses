import { PLANTS } from "../config/plants";
import { ZOMBIES } from "../config/zombies";

export const MISC_IDS = [
  "wall_nut_d1",
  "wall_nut_d2",
  "meme_dog_chew",
  "boss_basic_armless",
  "boss_basic_headless",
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
  "winter_melon",
  "snowball_boss",
  "fume",
  "kernel",
  "butter",
  "star_proj",
  "spike_proj",
];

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

export class AssetLoader {
  private images = new Map<string, HTMLImageElement>();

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
    ctx.drawImage(img, footX - drawW * 0.5, footY - drawH * anchorY, drawW, drawH);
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
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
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
