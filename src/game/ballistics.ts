import { clamp01, easeOutCubic, lerp } from "./motion";

/**
 * Честная баллистика навесных снарядов (ТЗ §8.3, §11.2-В, §16.5):
 * время полёта `clamp(0.55 + |dx|/880, 0.58, 1.35)`, высота дуги `145 + |dx|·0.14`.
 * Парабола задаётся аналитически: y(t) = sy + vy0·t + 0.5·g·t², x(t) = sx + vx·t.
 */
export interface LobParams {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  /** Высота дуги над прямой старт→цель в середине полёта (px). */
  arcH: number;
  /** Полное время полёта (с). */
  tFlight: number;
  vx: number;
  vy0: number;
  g: number;
}

export const LOB_TIME_BASE = 0.55;
export const LOB_TIME_PER_PX = 1 / 880;
export const LOB_TIME_MIN = 0.58;
export const LOB_TIME_MAX = 1.35;
export const LOB_ARC_BASE = 145;
export const LOB_ARC_PER_PX = 0.14;
/** Масштаб снаряда на вершине дуги (по высоте полёта). */
export const LOB_MAX_SCALE_BOOST = 0.25;

export function lobFlightTime(sx: number, tx: number): number {
  const t = LOB_TIME_BASE + Math.abs(tx - sx) * LOB_TIME_PER_PX;
  return Math.max(LOB_TIME_MIN, Math.min(LOB_TIME_MAX, t));
}

export function lobArcHeight(sx: number, tx: number): number {
  return LOB_ARC_BASE + Math.abs(tx - sx) * LOB_ARC_PER_PX;
}

export function solveLob(sx: number, sy: number, tx: number, ty: number, tFlight?: number, arcH?: number): LobParams {
  const T = tFlight ?? lobFlightTime(sx, tx);
  const H = arcH ?? lobArcHeight(sx, tx);
  // Для параболы высота над прямой в середине полёта равна g·T²/8.
  const g = (8 * H) / (T * T);
  const vx = (tx - sx) / T;
  const vy0 = (ty - sy - 0.5 * g * T * T) / T;
  return { sx, sy, tx, ty, arcH: H, tFlight: T, vx, vy0, g };
}

export interface LobSample {
  x: number;
  y: number;
  /** Высота над прямой старт→цель (px), ≥ 0. */
  height: number;
  /** 0..1 фаза полёта. */
  u: number;
  /** Масштаб спрайта по высоте полёта. */
  scale: number;
}

export function lobSample(p: LobParams, t: number): LobSample {
  const u = clamp01(t / p.tFlight);
  const tt = Math.max(0, Math.min(p.tFlight, t));
  const x = p.sx + p.vx * tt;
  const y = p.sy + p.vy0 * tt + 0.5 * p.g * tt * tt;
  const lineY = lerp(p.sy, p.ty, u);
  const height = Math.max(0, lineY - y);
  const scale = 1 + LOB_MAX_SCALE_BOOST * clamp01(height / Math.max(1, p.arcH));
  return { x, y, height, u, scale };
}

/** Доля урона сплэша: арбуз/ледяной арбуз — 50 % по области 3×3, огненный горох — 35 % (ТЗ §14.1). */
export const MELON_SPLASH_RATIO = 0.5;
export const FIRE_SPLASH_RATIO = 0.35;

/** Попадает ли цель в область сплэша 3×3 относительно клетки удара. */
export function splashHits(impactRow: number, impactCol: number, targetRow: number, targetCol: number): boolean {
  return Math.abs(targetRow - impactRow) <= 1 && Math.abs(targetCol - impactCol) <= 1;
}

export function splashDamage(dmg: number, ratio: number): number {
  return dmg * Math.max(0, ratio);
}

/** Угол поворота по вектору скорости (для самонаводящихся шипов и вращения). */
export function velocityAngle(vx: number, vy: number): number {
  return Math.atan2(vy, vx);
}

// --- Солнце (ТЗ §8.2) ---

export const SUN_JUMP_GRAVITY = 480;
export const SUN_JUMP_VY = -180;
export const SUN_JUMP_BOUNCE = 0.32;
export const SUN_COLLECT_TARGET_X = 80;
export const SUN_COLLECT_TARGET_Y = 56;
export const SUN_COLLECT_ARC = 45;
export const SUN_BLINK_SEC = 2.2;

/** Начальная скорость прыжка солнца от подсолнуха: ±(28..52) px/с, vy = −180 px/с. */
export function sunflowerJump(r1: number, r2: number): { vx: number; vy: number; g: number } {
  const dir = r1 < 0.5 ? -1 : 1;
  return { vx: dir * (28 + clamp01(r2) * 24), vy: SUN_JUMP_VY, g: SUN_JUMP_GRAVITY };
}

export interface SunDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounced: boolean;
}

/**
 * Шаг физики выпрыгивающего солнца: летит по параболе, при достижении `targetY`
 * один раз отскакивает (vy = −|vy|·0.32, vx·0.5) и ложится в `idle`.
 */
export function stepSunDrop(dt: number, s: SunDrop, targetY: number, g = SUN_JUMP_GRAVITY): SunDrop {
  if (s.bounced) return s;
  const vx = s.vx;
  const vy = s.vy + g * dt;
  let x = s.x + vx * dt;
  let y = s.y + vy * dt;
  if (y >= targetY && vy > 0) {
    y = targetY;
    return { x, y, vx: vx * 0.5, vy: -Math.abs(vy) * SUN_JUMP_BOUNCE, bounced: true };
  }
  return { x, y, vx, vy, bounced: false };
}

export interface SunCollectPos {
  x: number;
  y: number;
  scale: number;
}

/** Полёт собранного солнца в банк (80, 56) за 0.42 с с дугой и масштабом 1 → 0.48. */
export function sunCollectPos(sx: number, sy: number, u: number): SunCollectPos {
  const k = easeOutCubic(clamp01(u));
  return {
    x: lerp(sx, SUN_COLLECT_TARGET_X, k),
    y: lerp(sy, SUN_COLLECT_TARGET_Y, k) - Math.sin(clamp01(u) * Math.PI) * SUN_COLLECT_ARC,
    scale: lerp(1, 0.48, k),
  };
}

/** Мигание солнца перед исчезновением (за 2.2 с: alpha = 0.45 + 0.55·|sin(time·10)|). */
export function sunLifeAlpha(life: number, time: number): number {
  if (life > SUN_BLINK_SEC) return 1;
  return 0.45 + 0.55 * Math.abs(Math.sin(time * 10));
}

/** Кривая небесного солнца: интервал до следующего падения `min(9.5, 4.25 + 0.1·n)` (ТЗ §11.2). */
export function skySunInterval(fallenCount: number, baseSec = 4.25, stepSec = 0.1, maxSec = 9.5): number {
  return Math.min(maxSec, baseSec + Math.max(0, fallenCount) * stepSec);
}
