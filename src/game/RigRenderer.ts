import type { AssetLoader } from "../assets/AssetLoader";
import { clamp01, dampedSpring, easeOutQuad, sampleKeyframes, type BoneKeyframe, type EasingFn } from "./motion";
import { catapultArmAngle } from "./plantAnim";
import { computeBoneMatrices, skeletonFor, skinMesh, type Mat2D } from "./skin2d";
import { sampleBonePose, type BoneTracks, type SkinnedRigLayer } from "./zombieAnim";

/** Минимальный контракт загрузчика спрайтов, нужный ригу (AssetLoader ему соответствует). */
export type RigSpriteProvider = Pick<AssetLoader, "get" | "drawUnitAnchored" | "drawCentered"> & {
  /** Тонированный источник (hypno-кэш) для скиннинга; без него используется get(id). */
  getDrawable?: (id: string) => CanvasImageSource | undefined;
};

export type Pt = readonly [number, number];

/** Аффинное преобразование [a, b, c, d, e, f], переводящее треугольник src в dst; null для вырожденного. */
export function solveTriangleTransform(src: readonly [Pt, Pt, Pt], dst: readonly [Pt, Pt, Pt]): Mat2D | null {
  const [s0, s1, s2] = src;
  const [d0, d1, d2] = dst;
  const u = s1[0] - s0[0];
  const v = s1[1] - s0[1];
  const p = s2[0] - s0[0];
  const q = s2[1] - s0[1];
  const det = u * q - p * v;
  if (Math.abs(det) < 1e-9) return null;
  const du1 = d1[0] - d0[0];
  const dv1 = d1[1] - d0[1];
  const du2 = d2[0] - d0[0];
  const dv2 = d2[1] - d0[1];
  const a = (du1 * q - du2 * v) / det;
  const c = (u * du2 - p * du1) / det;
  const b = (dv1 * q - dv2 * v) / det;
  const d = (u * dv2 - p * dv1) / det;
  const e = d0[0] - (a * s0[0] + c * s0[1]);
  const f = d0[1] - (b * s0[0] + d * s0[1]);
  return [a, b, c, d, e, f];
}

/** Раздвигает треугольник от центроида на `bleed` px — перекрытие соседних треугольников без щелей. */
function expandTriangle(tri: readonly [Pt, Pt, Pt], bleed: number): [Pt, Pt, Pt] {
  const gx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
  const gy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
  const grow = (pt: Pt): Pt => {
    const dx = pt[0] - gx;
    const dy = pt[1] - gy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return pt;
    const k = (len + bleed) / len;
    return [gx + dx * k, gy + dy * k];
  };
  return [grow(tri[0]), grow(tri[1]), grow(tri[2])];
}

function sourceSize(tex: CanvasImageSource): [number, number] {
  const t = tex as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return [t.naturalWidth || t.width || 320, t.naturalHeight || t.height || 320];
}

export interface DrawSkinnedRigOptions {
  /** База рига — выбирает скелет из ZOMBIE_SKELETONS. */
  base: string;
  /** Множитель размера (px экрана на px спрайта 320×320). */
  scale?: number;
  /** Дополнительная прозрачность. */
  alpha?: number;
  loop?: boolean;
  ease?: EasingFn;
}

/** Центр риг-канваса 320×320: при нулевой позе он попадает в (originX, originY). */
const RIG_CENTER = 160;
/** Перекрытие соседних треугольников в экранных px (против анти-алиасинговых щелей). */
const TRIANGLE_BLEED_PX = 0.6;

export interface CatapultAnim {
  phase: "idle" | "windup" | "throw";
  /** 0..1 внутри текущей фазы. */
  progress: number;
  payloadSprite: string;
}

/** Слой рига: спрайт + точка вращения (доли от размера спрайта) + трек ключевых кадров. */
export interface RigLayer {
  spriteId: string;
  pivotX: number;
  pivotY: number;
  drawW: number;
  drawH: number;
  /** Ключевые кадры трансформации (rot, x, y, sx, sy) по нормализованному времени `0..1`. */
  keys: readonly BoneKeyframe[];
  /** Индивидуальная функция сглаживания (по умолчанию opts.ease -> linear). */
  ease?: EasingFn;
  alpha?: number;
  visible?: boolean;
}

export interface DrawRigOptions {
  /** Общий множитель размера слоёв. */
  scale?: number;
  /** Общая прозрачность (умножается на alpha слоя и ctx.globalAlpha). */
  alpha?: number;
  /** Зацикливать трек (по умолчанию да). */
  loop?: boolean;
  /** Функция сглаживания между ключевыми кадрами. */
  ease?: EasingFn;
}

export type PumpkinSide = "back" | "front";

/** Стадия износа брони: >66% — целая, 33..66% — _d1, <33% — _d2. */
export function armorStage(armor: number, armorMax: number): "" | "_d1" | "_d2" {
  const ratio = armorMax > 0 ? armor / armorMax : 1;
  return ratio < 0.34 ? "_d2" : ratio < 0.67 ? "_d1" : "";
}

/**
 * Послойный рендер юнитов (облегчённый PopCap Reanim на Canvas 2D, ТЗ §6.2 / §16.2).
 * Этап 1: API и отрисовка готовы, юниты подключаются на этапах 4–5.
 */
export class RigRenderer {
  constructor(private readonly assets: RigSpriteProvider) {}

  public has(id: string): boolean {
    return this.assets.get(id) !== undefined;
  }

  /** Угол поворота ложки катапульты (радианы). Формула — в plantAnim.catapultArmAngle. */
  public getCatapultArmAngle(anim: CatapultAnim, time: number, seedPhase: number): number {
    return catapultArmAngle(anim.phase, anim.progress, time, seedPhase);
  }

  /** Тело катапульты + вращающийся рычаг с готовым снарядом в ложке. */
  public drawCatapultPlant(
    ctx: CanvasRenderingContext2D,
    bodySprite: string,
    armSprite: string,
    anim: CatapultAnim,
    footX: number,
    footY: number,
    size: number,
    time: number,
    phase: number
  ): void {
    const armAngle = this.getCatapultArmAngle(anim, time, phase);
    const pivotX = footX - size * 0.06;
    const pivotY = footY - size * 0.38;

    if (this.has(armSprite)) {
      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(armAngle);
      this.assets.drawCentered(ctx, armSprite, 0, -size * 0.22, size * 0.65, size * 0.65);
      if (anim.phase !== "throw" && anim.payloadSprite) {
        this.assets.drawCentered(ctx, anim.payloadSprite, -size * 0.14, -size * 0.44, size * 0.34, size * 0.34);
      }
      ctx.restore();
    }

    const lean = anim.phase === "windup" ? 0.07 * anim.progress : anim.phase === "throw" ? -0.05 : 0;
    ctx.save();
    ctx.translate(footX, footY);
    ctx.rotate(Math.sin(time * 1.5 + phase) * 0.025 + lean);
    this.assets.drawUnitAnchored(ctx, bodySprite, 0, 0, size, size);
    ctx.restore();
  }

  /**
   * Задняя или передняя стенка Тыквы-брони по стадии износа.
   * Если раздельных слоёв ещё нет — для передней стенки рисуется цельный `pumpkin` с alpha 0.58.
   */
  public drawPumpkinLayer(
    ctx: CanvasRenderingContext2D,
    side: PumpkinSide,
    armor: number,
    armorMax: number,
    footX: number,
    footY: number,
    size: number
  ): boolean {
    const spriteId = `pumpkin_${side}${armorStage(armor, armorMax)}`;
    if (this.has(spriteId)) {
      return this.assets.drawUnitAnchored(ctx, spriteId, footX, footY + 6, size * 1.08, size * 1.04);
    }
    if (side === "front") {
      ctx.save();
      ctx.globalAlpha = 0.58;
      const ok = this.assets.drawUnitAnchored(ctx, "pumpkin", footX, footY + 6, size * 1.05, size);
      ctx.restore();
      return ok;
    }
    return false;
  }

  /**
   * Универсальная отрисовка рига: у каждого слоя своя точка вращения и трек.
   * `time` — нормализованная фаза цикла (0..1), общая для слоёв.
   * Возвращает число реально нарисованных слоёв.
   */
  public drawRig(
    ctx: CanvasRenderingContext2D,
    layers: readonly RigLayer[],
    originX: number,
    originY: number,
    time: number,
    opts: DrawRigOptions = {}
  ): number {
    const scale = opts.scale ?? 1;
    const alpha = opts.alpha ?? 1;
    const loop = opts.loop ?? true;
    let drawn = 0;

    for (const layer of layers) {
      if (layer.visible === false || !this.has(layer.spriteId)) continue;
      const kf = sampleKeyframes(layer.keys, time, loop, layer.ease ?? opts.ease);
      const localAlpha = alpha * (layer.alpha ?? 1);
      // Пивот слоя в его родной координате относительно центра слоя (0.5, 0.5):
      // при нулевых keyframes центр картинки попадает ровно в (originX, originY).
      const px = (layer.pivotX - 0.5) * layer.drawW * scale;
      const py = (layer.pivotY - 0.5) * layer.drawH * scale;
      ctx.save();
      ctx.globalAlpha *= localAlpha;
      ctx.translate(originX + px + kf.x * scale, originY + py + kf.y * scale);
      ctx.rotate(kf.rot);
      ctx.scale(kf.sx * scale, kf.sy * scale);
      const cx = (0.5 - layer.pivotX) * layer.drawW;
      const cy = (0.5 - layer.pivotY) * layer.drawH;
      if (this.assets.drawCentered(ctx, layer.spriteId, cx, cy, layer.drawW, layer.drawH)) {
        drawn++;
      }
      ctx.restore();
    }
    return drawn;
  }

  /**
   * Отрисовка скиннингованного рига: слои деформируются иерархическим 2D-скелетом
   * (Linear Blend Skinning), каждый треугольник сетки рисуется аффинно по UV из текстуры слоя.
   * `time` — нормализованная фаза цикла (0..1), как в drawRig. Возвращает число нарисованных слоёв.
   */
  public drawSkinnedRig(
    ctx: CanvasRenderingContext2D,
    layers: readonly SkinnedRigLayer[],
    originX: number,
    originY: number,
    tracks: BoneTracks,
    time: number,
    opts: DrawSkinnedRigOptions
  ): number {
    const scale = opts.scale ?? 1;
    const alpha = opts.alpha ?? 1;
    const loop = opts.loop ?? true;
    const poses = sampleBonePose(tracks, time, loop, opts.ease);
    const mats = computeBoneMatrices(skeletonFor(opts.base), poses);
    const bleed = TRIANGLE_BLEED_PX / Math.max(Math.abs(scale), 0.05);
    let drawn = 0;

    for (const layer of layers) {
      const tex = this.assets.getDrawable ? this.assets.getDrawable(layer.spriteId) : this.assets.get(layer.spriteId);
      if (!tex) continue;
      const [texW, texH] = sourceSize(tex);
      const mesh = layer.mesh;
      const skinned = skinMesh(mesh, mats);

      ctx.save();
      ctx.globalAlpha *= alpha;
      for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
        const i0 = mesh.indices[t];
        const i1 = mesh.indices[t + 1];
        const i2 = mesh.indices[t + 2];
        const v0 = mesh.vertices[i0];
        const v1 = mesh.vertices[i1];
        const v2 = mesh.vertices[i2];
        const dst: [Pt, Pt, Pt] = [
          [originX + (skinned[i0 * 2] - RIG_CENTER) * scale, originY + (skinned[i0 * 2 + 1] - RIG_CENTER) * scale],
          [originX + (skinned[i1 * 2] - RIG_CENTER) * scale, originY + (skinned[i1 * 2 + 1] - RIG_CENTER) * scale],
          [originX + (skinned[i2 * 2] - RIG_CENTER) * scale, originY + (skinned[i2 * 2 + 1] - RIG_CENTER) * scale],
        ];
        const src: [Pt, Pt, Pt] = [
          [v0.u * texW, v0.v * texH],
          [v1.u * texW, v1.v * texH],
          [v2.u * texW, v2.v * texH],
        ];
        const sx0 = Math.max(0, Math.floor(Math.min(src[0][0], src[1][0], src[2][0])) - 2);
        const sy0 = Math.max(0, Math.floor(Math.min(src[0][1], src[1][1], src[2][1])) - 2);
        const sx1 = Math.min(texW, Math.ceil(Math.max(src[0][0], src[1][0], src[2][0])) + 2);
        const sy1 = Math.min(texH, Math.ceil(Math.max(src[0][1], src[1][1], src[2][1])) + 2);
        const sw = sx1 - sx0;
        const sh = sy1 - sy0;
        if (sw <= 0 || sh <= 0) continue;
        const m = solveTriangleTransform(src, dst);
        if (!m) continue;
        const area = Math.abs((dst[1][0] - dst[0][0]) * (dst[2][1] - dst[0][1]) - (dst[2][0] - dst[0][0]) * (dst[1][1] - dst[0][1]));
        if (area < 1e-4) continue;
        const clip = expandTriangle(dst, bleed);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(clip[0][0], clip[0][1]);
        ctx.lineTo(clip[1][0], clip[1][1]);
        ctx.lineTo(clip[2][0], clip[2][1]);
        ctx.closePath();
        ctx.clip();
        ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        ctx.drawImage(tex, sx0, sy0, sw, sh, sx0, sy0, sw, sh);
        ctx.restore();
      }
      ctx.restore();
      drawn++;
    }
    return drawn;
  }
}
