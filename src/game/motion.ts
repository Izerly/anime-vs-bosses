/** Плавные кривые и выборка ключевых кадров для RigRenderer / RoundFlow. */

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export type EasingFn = (t: number) => number;

export const linear: EasingFn = (t) => clamp01(t);

export const easeInQuad: EasingFn = (t) => {
  const u = clamp01(t);
  return u * u;
};

export const easeOutQuad: EasingFn = (t) => {
  const u = clamp01(t);
  return 1 - (1 - u) * (1 - u);
};

export const easeOutCubic: EasingFn = (t) => {
  const u = clamp01(t);
  return 1 - (1 - u) * (1 - u) * (1 - u);
};

export const easeInOutCubic: EasingFn = (t) => {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};

/** Плавное синусоидальное сглаживание без резких углов (идеально для циклов ходьбы). */
export const easeInOutSine: EasingFn = (t) => {
  const u = clamp01(t);
  return (1 - Math.cos(Math.PI * u)) / 2;
};

/**
 * Затухающая пружина: 1 при k=0, 0 при k=1.
 * Возврат рычага катапульты после броска (ТЗ §16.2): 0.62 * exp(-4.2k) * cos(k * PI * 1.5).
 */
export function dampedSpring(k: number, damping = 4.2, cycles = 1.5): number {
  const u = clamp01(k);
  if (u >= 1) return 0;
  return Math.exp(-damping * u) * Math.cos(u * Math.PI * cycles);
}

export interface BoneKeyframe {
  /** Нормализованное время цикла 0..1. */
  t: number;
  x: number;
  y: number;
  rot: number;
  sx: number;
  sy: number;
}

export const REST_KEYFRAME: Readonly<BoneKeyframe> = Object.freeze({ t: 0, x: 0, y: 0, rot: 0, sx: 1, sy: 1 });

function interpKey(a: BoneKeyframe, b: BoneKeyframe, u: number): BoneKeyframe {
  return {
    t: lerp(a.t, b.t, u),
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
    rot: lerp(a.rot, b.rot, u),
    sx: lerp(a.sx, b.sx, u),
    sy: lerp(a.sy, b.sy, u),
  };
}

/**
 * Линейная (или со сглаживанием `ease`) выборка трека по нормализованному времени.
 * Ключи должны быть отсортированы по `t` по возрастанию.
 * При `cyclic = true` время берётся по модулю 1, а участок после последнего ключа
 * замыкается на первый (t + 1).
 */
export function sampleKeyframes(
  keys: readonly BoneKeyframe[],
  time: number,
  cyclic = true,
  ease: EasingFn = linear
): BoneKeyframe {
  if (keys.length === 0) return { ...REST_KEYFRAME };
  if (keys.length === 1) return { ...keys[0], t: cyclic ? time - Math.floor(time) : clamp01(time) };

  const t = cyclic ? time - Math.floor(time) : clamp01(time);
  const first = keys[0];
  const last = keys[keys.length - 1];

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const u = span > 0 ? ease((t - a.t) / span) : 0;
      return interpKey(a, b, u);
    }
  }

  if (cyclic) {
    const span = 1 - last.t + first.t;
    const tt = t < first.t ? t + 1 : t;
    const u = span > 0 ? ease((tt - last.t) / span) : 0;
    const res = interpKey(last, { ...first, t: first.t + 1 }, u);
    res.t = t;
    return res;
  }

  if (t <= first.t) return { ...first, t };
  return { ...last, t };
}
