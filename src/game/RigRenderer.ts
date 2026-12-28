import type { AssetLoader } from "../assets/AssetLoader";
import { clamp01, dampedSpring, easeOutQuad, sampleKeyframes, type BoneKeyframe, type EasingFn } from "./motion";
import { catapultArmAngle } from "./plantAnim";

/** Минимальный контракт загрузчика спрайтов, нужный ригу (AssetLoader ему соответствует). */
export type RigSpriteProvider = Pick<AssetLoader, "get" | "drawUnitAnchored" | "drawCentered">;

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
}
