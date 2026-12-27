import { GAME_CONSTANTS } from "../config/constants";

/** Типы частиц из ТЗ §8.5 / §13.3. */
export type ParticleKind =
  | "square"
  | "circle"
  | "leaf"
  | "crumb"
  | "snowflake"
  | "ash"
  | "ember"
  | "bubble"
  | "smoke"
  | "glyph";

export type ParticlePresetId =
  | "pea_splat"
  | "snow_shatter"
  | "fire_embers"
  | "melon_chunks"
  | "sushki_crumbs"
  | "plant_bite"
  | "water_splash"
  | "explosion_wave"
  | "ash_flakes"
  | "spores"
  | "gloom_ring"
  | "leaf_scatter"
  | "butter_crumbs"
  | "star_spark"
  | "stone_crumbs"
  | "wind_streaks"
  | "frost"
  | "steam"
  | "zzz"
  | "fire_wave"
  | "spark_burst"
  | "mine_dirt"
  | "ballistic_splash";

export interface ParticlePreset {
  readonly kind: ParticleKind;
  readonly count: readonly [number, number];
  /** Диапазон vx, px/с. Для radial-пресетов это диапазон скорости разлёта по кругу. */
  readonly vx: readonly [number, number];
  readonly vy: readonly [number, number];
  /** Гравитация, px/с² (< 0 — искры летят вверх). */
  readonly gravity: number;
  readonly size: readonly [number, number];
  readonly life: readonly [number, number];
  readonly colors: readonly string[];
  readonly radial?: boolean;
  /** Текст для частиц-букв (kind = "glyph"). */
  readonly glyph?: string;
}

/** Профили эмиттеров из таблицы ТЗ §13.3. */
export const PARTICLE_PRESETS: Record<ParticlePresetId, ParticlePreset> = {
  pea_splat: {
    kind: "circle",
    count: [5, 6],
    vx: [-90, 90],
    vy: [-80, -20],
    gravity: 320,
    size: [4, 7],
    life: [0.35, 0.55],
    colors: ["#8BC34A"],
  },
  snow_shatter: {
    kind: "snowflake",
    count: [8, 16],
    vx: [-130, 130],
    vy: [-110, -20],
    gravity: 260,
    size: [5, 8],
    life: [0.4, 0.7],
    colors: ["#B3E5FC", "#FFFFFF"],
  },
  fire_embers: {
    kind: "ember",
    count: [7, 10],
    vx: [-100, 100],
    vy: [-160, -40],
    gravity: -90,
    size: [4, 8],
    life: [0.4, 0.7],
    colors: ["#FFB74D", "#FF5722"],
  },
  melon_chunks: {
    kind: "square",
    count: [14, 20],
    vx: [-180, 180],
    vy: [-220, -60],
    gravity: 640,
    size: [5, 10],
    life: [0.6, 0.95],
    colors: ["#E53935", "#2E7D32"],
  },
  sushki_crumbs: {
    kind: "crumb",
    count: [5, 18],
    vx: [-120, 120],
    vy: [-150, -30],
    gravity: 560,
    size: [4, 7],
    life: [0.5, 0.85],
    colors: ["#E0A44B", "#FFD54F"],
  },
  plant_bite: {
    kind: "leaf",
    count: [3, 3],
    vx: [-65, 65],
    vy: [-110, -30],
    gravity: 420,
    size: [4, 6],
    life: [0.35, 0.6],
    colors: ["#81C784", "#FF9800"],
  },
  water_splash: {
    kind: "bubble",
    count: [12, 16],
    vx: [-140, 140],
    vy: [-240, -90],
    gravity: 680,
    size: [4, 8],
    life: [0.45, 0.75],
    colors: ["#E1F5FE", "#81D4FA"],
  },
  explosion_wave: {
    kind: "ember",
    count: [32, 45],
    vx: [120, 360],
    vy: [0, 0],
    gravity: 180,
    size: [7, 14],
    life: [0.45, 0.8],
    colors: ["#FF5252", "#FFAB40", "#7C4DFF"],
    radial: true,
  },
  ash_flakes: {
    kind: "ash",
    count: [16, 16],
    vx: [-35, 35],
    vy: [-20, 30],
    gravity: 85,
    size: [3, 6],
    life: [0.6, 1.1],
    colors: ["#37474F", "#263238"],
  },
  spores: {
    kind: "bubble",
    count: [8, 12],
    vx: [140, 340],
    vy: [-70, 30],
    gravity: -30,
    size: [7, 14],
    life: [0.45, 0.8],
    colors: ["#CE93D8", "#B388FF", "#E1BEE7"],
  },
  gloom_ring: {
    kind: "bubble",
    count: [14, 18],
    vx: [110, 230],
    vy: [0, 0],
    gravity: -24,
    size: [6, 12],
    life: [0.4, 0.7],
    colors: ["#CE93D8", "#B388FF", "#E1BEE7"],
    radial: true,
  },
  leaf_scatter: {
    kind: "leaf",
    count: [8, 12],
    vx: [-120, 120],
    vy: [-170, -40],
    gravity: 420,
    size: [5, 9],
    life: [0.5, 0.85],
    colors: ["#8BC34A", "#558B2F", "#AED581"],
  },
  butter_crumbs: {
    kind: "crumb",
    count: [5, 7],
    vx: [-70, 70],
    vy: [-140, -30],
    gravity: 520,
    size: [3, 6],
    life: [0.4, 0.7],
    colors: ["#FFE082", "#FFD54F"],
  },
  star_spark: {
    kind: "circle",
    count: [5, 8],
    vx: [-150, 150],
    vy: [-150, 40],
    gravity: 260,
    size: [3, 6],
    life: [0.3, 0.55],
    colors: ["#FFD740", "#FFF176"],
  },
  stone_crumbs: {
    kind: "square",
    count: [4, 6],
    vx: [-80, 80],
    vy: [-140, -30],
    gravity: 560,
    size: [4, 8],
    life: [0.4, 0.7],
    colors: ["#90A4AE", "#CFD8DC"],
  },
  wind_streaks: {
    kind: "leaf",
    count: [8, 12],
    vx: [-440, -260],
    vy: [-40, 40],
    gravity: 0,
    size: [4, 8],
    life: [0.5, 0.9],
    colors: ["#E1F5FE", "#B3E5FC"],
  },
  frost: {
    kind: "snowflake",
    count: [20, 26],
    vx: [-160, 160],
    vy: [-140, 60],
    gravity: 120,
    size: [6, 11],
    life: [0.6, 1.0],
    colors: ["#E1F5FE", "#FFFFFF", "#81D4FA"],
  },
  steam: {
    kind: "smoke",
    count: [8, 10],
    vx: [-24, 24],
    vy: [-100, -45],
    gravity: -60,
    size: [6, 12],
    life: [0.5, 0.9],
    colors: ["#ECEFF1", "#FFFFFF"],
  },
  zzz: {
    kind: "glyph",
    count: [1, 1],
    vx: [18, 30],
    vy: [-40, -28],
    gravity: -10,
    size: [16, 16],
    life: [1.2, 1.5],
    colors: ["#E1F5FE", "#FFFFFF"],
    glyph: "Z",
  },
  fire_wave: {
    kind: "ember",
    count: [10, 14],
    vx: [-40, 40],
    vy: [-170, -40],
    gravity: -80,
    size: [6, 12],
    life: [0.4, 0.8],
    colors: ["#FF7043", "#FFB74D", "#FFEB3B"],
  },
  spark_burst: {
    kind: "ember",
    count: [8, 12],
    vx: [80, 230],
    vy: [0, 0],
    gravity: 120,
    size: [3, 6],
    life: [0.3, 0.5],
    colors: ["#FFEB3B", "#FFB74D", "#FFFFFF"],
    radial: true,
  },
  mine_dirt: {
    kind: "circle",
    count: [10, 14],
    vx: [-130, 130],
    vy: [-240, -60],
    gravity: 760,
    size: [5, 9],
    life: [0.4, 0.75],
    colors: ["#795548", "#A1887F", "#4E342E"],
  },
  ballistic_splash: {
    kind: "circle",
    count: [8, 12],
    vx: [-110, 110],
    vy: [-120, 20],
    gravity: 420,
    size: [4, 8],
    life: [0.35, 0.6],
    colors: ["#AED581", "#9CCC65"],
  },
};

interface LiveParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: ParticleKind;
  rot: number;
  vrot: number;
  born: number;
  glyph?: string;
}

const TAU = Math.PI * 2;

/**
 * Пул частиц фиксированного размера (MAX_PARTICLES = 280).
 * При переполнении вытесняется самая старая частица. Модуль не привязан к GameEngine,
 * подключается на этапе 6.
 */
export class ParticleSystem {
  private readonly slots: (LiveParticle | null)[];
  private readonly max: number;
  private readonly rng: () => number;
  private seq = 0;
  private live = 0;

  constructor(maxParticles: number = GAME_CONSTANTS.MAX_PARTICLES, rng: () => number = Math.random) {
    this.max = Math.max(1, Math.floor(maxParticles));
    this.rng = rng;
    this.slots = new Array<LiveParticle | null>(this.max).fill(null);
  }

  public get count(): number {
    return this.live;
  }

  public get capacity(): number {
    return this.max;
  }

  /** Испускает пресет из ТЗ §13.3. Возвращает число созданных частиц. */
  public emit(presetId: ParticlePresetId, x: number, y: number, countScale = 1): number {
    const preset = PARTICLE_PRESETS[presetId];
    const base = this.randInt(preset.count[0], preset.count[1]);
    const n = Math.max(0, Math.round(base * countScale));
    for (let i = 0; i < n; i++) this.spawn(preset, x, y);
    return n;
  }

  /** Испускает произвольный профиль (для эмиттеров вне таблицы). */
  public emitCustom(preset: ParticlePreset, x: number, y: number, count = this.randInt(preset.count[0], preset.count[1])): number {
    const n = Math.max(0, Math.floor(count));
    for (let i = 0; i < n; i++) this.spawn(preset, x, y);
    return n;
  }

  /** Мягкая всплывающая буква (например, «Z» спящего гриба). */
  public emitGlyph(text: string, x: number, y: number, size = 16): number {
    return this.spawn({ ...PARTICLE_PRESETS.zzz, glyph: text, size: [size, size] }, x, y) ? 1 : 0;
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.max; i++) {
      const p = this.slots[i];
      if (!p) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.slots[i] = null;
        this.live--;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.max; i++) {
      const p = this.slots[i];
      if (!p) continue;
      const k = Math.max(0, Math.min(1, p.life / p.maxLife));
      const alpha = k < 0.35 ? k / 0.35 : 1;
      const grow = p.kind === "smoke" || p.kind === "bubble" ? 1 + (1 - k) * 0.6 : 1;
      const r = (p.size * grow) / 2;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      switch (p.kind) {
        case "square":
        case "ash":
          ctx.fillRect(-r, -r, r * 2, r * 2);
          break;
        case "crumb":
          ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2);
          break;
        case "leaf":
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.4, r * 0.6, 0, 0, TAU);
          ctx.fill();
          break;
        case "snowflake":
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, r * 0.35);
          ctx.beginPath();
          for (let a = 0; a < 3; a++) {
            const ang = (a * Math.PI) / 3;
            ctx.moveTo(-Math.cos(ang) * r, -Math.sin(ang) * r);
            ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.stroke();
          break;
        case "bubble":
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, TAU);
          ctx.stroke();
          break;
        case "smoke":
          ctx.globalAlpha *= 0.6;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, TAU);
          ctx.fill();
          break;
        case "glyph":
          ctx.globalAlpha *= 0.9;
          if (typeof ctx.fillText === "function") {
            ctx.font = `bold ${Math.max(8, Math.round(p.size * 1.4))}px "Trebuchet MS", Verdana, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(p.glyph ?? "Z", 0, 0);
          }
          break;
        case "circle":
        case "ember":
        default:
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, TAU);
          ctx.fill();
          break;
      }
      ctx.restore();
    }
  }

  public clear(): void {
    this.slots.fill(null);
    this.live = 0;
  }

  private spawn(preset: ParticlePreset, x: number, y: number): boolean {
    let vx: number;
    let vy: number;
    if (preset.radial) {
      const ang = this.rng() * TAU;
      const spd = this.randRange(preset.vx[0], preset.vx[1]);
      vx = Math.cos(ang) * spd;
      vy = Math.sin(ang) * spd;
    } else {
      vx = this.randRange(preset.vx[0], preset.vx[1]);
      vy = this.randRange(preset.vy[0], preset.vy[1]);
    }
    const life = this.randRange(preset.life[0], preset.life[1]);
    const size = this.randRange(preset.size[0], preset.size[1]);
    const color = preset.colors[Math.min(preset.colors.length - 1, Math.floor(this.rng() * preset.colors.length))];
    const particle: LiveParticle = {
      x: x + (this.rng() - 0.5) * 6,
      y: y + (this.rng() - 0.5) * 6,
      vx,
      vy,
      gravity: preset.gravity,
      life,
      maxLife: life,
      size,
      color,
      kind: preset.kind,
      rot: this.rng() * TAU,
      vrot: (this.rng() - 0.5) * 8,
      born: this.seq++,
      glyph: preset.glyph,
    };

    const slot = this.findFreeOrOldest();
    if (this.slots[slot] === null) this.live++;
    this.slots[slot] = particle;
    return true;
  }

  private findFreeOrOldest(): number {
    let oldestIdx = 0;
    let oldestBorn = Infinity;
    for (let i = 0; i < this.max; i++) {
      const s = this.slots[i];
      if (s === null) return i;
      if (s.born < oldestBorn) {
        oldestBorn = s.born;
        oldestIdx = i;
      }
    }
    return oldestIdx;
  }

  private randRange(a: number, b: number): number {
    return a + (b - a) * this.rng();
  }

  private randInt(a: number, b: number): number {
    return Math.floor(this.randRange(a, b + 1));
  }
}
