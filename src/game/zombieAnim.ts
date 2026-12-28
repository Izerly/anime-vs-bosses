import { TIMINGS } from "../config/timings";
import { clamp01, REST_KEYFRAME, sampleKeyframes, type BoneKeyframe } from "./motion";
import type { RigLayer } from "./RigRenderer";

/**
 * Этап 5: послойный риг зомби и машина состояний (ТЗ §8.4, §13.1).
 * Все слои — реальные PNG 320×320 (нарезка в scripts/process_assets.py),
 * анимация — детерминированные треки ключевых кадров для RigRenderer.drawRig.
 */

export type ZombiePart = "leg_back" | "leg_front" | "arm_back" | "arm_front" | "head" | "torso";

/** Порядок отрисовки сзади → вперёд для большинства зомби (профиль) и для фронтальных с опущенными руками. */
export const ZOMBIE_RIG_ORDER: readonly ZombiePart[] = [
  "leg_back",
  "arm_back",
  "leg_front",
  "torso",
  "head",
  "arm_front",
];

const FRONTAL_ARM_RIG_ORDER: readonly ZombiePart[] = [
  "leg_back",
  "leg_front",
  "torso",
  "head",
  "arm_back",
  "arm_front",
];

export function rigOrderFor(base: string): readonly ZombiePart[] {
  return base === "boss_sushki" || base === "boss_juice" ? FRONTAL_ARM_RIG_ORDER : ZOMBIE_RIG_ORDER;
}

export const ZOMBIE_RIG_BASES = [
  "boss_basic",
  "boss_cola",
  "boss_headshake",
  "boss_bucket_pot",
  "boss_tray_shield",
  "boss_garland_flag",
  "boss_pool_ducky",
  "boss_snow_sled",
  "boss_mega_gargantuar",
  "boss_super_snowmobile",
  "boss_sushki",
  "boss_juice",
  "boss_mini_imp",
] as const;

/** Стадии брони, для которых есть отдельные слои (остальные слои берутся из базового рига). */
export const ARMOR_RIG_DELTA_PARTS: Record<string, readonly ZombiePart[]> = {
  boss_bucket_pot: ["head"],
  boss_tray_shield: ["arm_back"],
  boss_sushki: ["head", "torso"],
};

export const ZOMBIE_RIG_LAYER_IDS: string[] = [
  ...ZOMBIE_RIG_BASES.flatMap((b) => ZOMBIE_RIG_ORDER.map((p) => `${b}_${p}`)),
  ...Object.entries(ARMOR_RIG_DELTA_PARTS).flatMap(([base, parts]) =>
    ["_d1", "_d2"].flatMap((st) => parts.map((p) => `${base}${st}_${p}`))
  ),
];

/** Нормализованный размер слоя (px), к которому привязаны пивоты и смещения треков. */
export const RIG_CANVAS = 320;

interface Pivot {
  x: number;
  y: number;
}

const BASE_PIVOTS: Record<ZombiePart, Pivot> = {
  head: { x: 182, y: 106 },
  torso: { x: 192, y: 214 },
  arm_front: { x: 184, y: 122 },
  arm_back: { x: 156, y: 108 },
  leg_front: { x: 160, y: 212 },
  leg_back: { x: 218, y: 212 },
};

const OWN_PIVOTS: Record<string, Record<ZombiePart, Pivot>> = {
  boss_sushki: {
    head: { x: 162, y: 108 },
    torso: { x: 165, y: 205 },
    arm_front: { x: 136, y: 152 },
    arm_back: { x: 188, y: 156 },
    leg_front: { x: 150, y: 214 },
    leg_back: { x: 184, y: 214 },
  },
  boss_juice: {
    head: { x: 160, y: 112 },
    torso: { x: 168, y: 212 },
    arm_front: { x: 138, y: 158 },
    arm_back: { x: 204, y: 162 },
    leg_front: { x: 150, y: 216 },
    leg_back: { x: 188, y: 216 },
  },
  boss_mini_imp: {
    head: { x: 150, y: 150 },
    torso: { x: 170, y: 232 },
    arm_front: { x: 126, y: 172 },
    arm_back: { x: 216, y: 168 },
    leg_front: { x: 146, y: 240 },
    leg_back: { x: 196, y: 240 },
  },
};

function mapPivot(p: Pivot, rig: string): Pivot {
  if (rig === "boss_pool_ducky") return { x: p.x, y: p.y + 12 };
  if (rig === "boss_snow_sled") return { x: 14 + 0.92 * p.x, y: 0.92 * p.y };
  if (rig === "boss_super_snowmobile") return { x: 50.53 + 0.7895 * p.x, y: 3.37 + 0.7895 * p.y };
  return { ...p };
}

/** Пивоты слоёв в координатах 320×320 (совпадают со scripts/stage5_rig_preview.py). */
export const ZOMBIE_RIG_PIVOTS: Record<string, Record<ZombiePart, Pivot>> = Object.fromEntries(
  [...ZOMBIE_RIG_BASES].map((rig) => {
    const own = OWN_PIVOTS[rig];
    if (own) return [rig, own];
    return [
      rig,
      Object.fromEntries(ZOMBIE_RIG_ORDER.map((p) => [p, mapPivot(BASE_PIVOTS[p], rig)])) as Record<ZombiePart, Pivot>,
    ];
  })
);

/** Состояния, в которых зомби уже мёртв/умирает — строгий гард от двойной смерти. */
export function isDeadOrDying(state: string): boolean {
  return state === "dying" || state === "mowed" || state === "ash";
}

export interface ZombieRigResolution {
  base: string;
  stage: "" | "_d1" | "_d2";
  /** false — для этого типа нет послойного рига, рисуем цельный спрайт (fallback). */
  rigged: boolean;
  /** Внешний «базовый» id для fallback-спрайта (как раньше: boss_basic без брони). */
  fallbackId: string;
}

/**
 * Какой риг рисовать: стадии брони (66 %/33 %), сломанные сани → пеший boss_basic,
 * снятая броня сушек/кастрюли/подноса → boss_basic (как и раньше).
 */
export function resolveZombieRig(
  defId: string,
  armor: number,
  maxArmor: number,
  sled: boolean,
  stageOf: (armor: number, maxArmor: number) => "" | "_d1" | "_d2"
): ZombieRigResolution {
  let base = defId;
  let stage: "" | "_d1" | "_d2" = "";
  if (defId === "boss_bucket_pot" || defId === "boss_tray_shield" || defId === "boss_sushki") {
    if (armor <= 0) base = "boss_basic";
    else stage = stageOf(armor, maxArmor);
  } else if (defId === "boss_snow_sled" && !sled) {
    base = "boss_basic";
  }
  if (!base.startsWith("boss_")) base = "boss_basic";
  const known = (ZOMBIE_RIG_BASES as readonly string[]).includes(base);
  return { base: known ? base : "boss_basic", stage, rigged: known, fallbackId: base };
}

/** Спрайт конкретного слоя с учётом стадии брони (дельта-слои _d1/_d2). */
export function rigLayerSprite(base: string, stage: string, part: ZombiePart): string {
  if (stage && ARMOR_RIG_DELTA_PARTS[base]?.includes(part)) return `${base}${stage}_${part}`;
  return `${base}_${part}`;
}

// ---------------------------------------------------------------------------
// Ключевые кадры
// ---------------------------------------------------------------------------

const K = (t: number, rot = 0, y = 0, x = 0, sx = 1, sy = 1): BoneKeyframe => ({ t, x, y, rot, sx, sy });

function cycleKeys(raw: readonly BoneKeyframe[]): BoneKeyframe[] {
  const sorted = [...raw].sort((a, b) => a.t - b.t);
  const first = sorted[0];
  return [...sorted, K(1, first.rot, first.y, first.x, first.sx, first.sy)];
}

/** Сдвиг циклического трека по фазе (0..1). */
function shiftKeys(keys: readonly BoneKeyframe[], shift: number): BoneKeyframe[] {
  const raw: BoneKeyframe[] = [];
  for (const k of keys) {
    if (k.t >= 1) continue;
    const nt = (k.t + shift) % 1;
    raw.push(K(Math.round(nt * 1e6) / 1e6, k.rot, k.y, k.x, k.sx, k.sy));
  }
  return cycleKeys(raw);
}

function negateRot(keys: readonly BoneKeyframe[]): BoneKeyframe[] {
  return keys.map((k) => K(k.t, -k.rot, k.y, k.x, k.sx, k.sy));
}

export const REST_TRACK: readonly BoneKeyframe[] = [K(0)];

// --- Ходьба: цикл 1.35 с (гигант 2.05 с), плавный шаг без угловатости ---

const WALK_LEG_FRONT_RAW: readonly BoneKeyframe[] = [
  K(0, -0.26, 0, -2.5),
  K(0.125, -0.17, -5.5, -1),
  K(0.25, 0.0, -9.5, 1),
  K(0.375, 0.17, -5.5, 2),
  K(0.5, 0.26, 0, 2.5),
  K(0.625, 0.18, 1, 1.5),
  K(0.75, 0.0, 1.5, 0),
  K(0.875, -0.18, 1, -1.5),
];

const WALK_ARM_FRONT_RAW: readonly BoneKeyframe[] = [
  K(0, 0.02, 0),
  K(0.25, -0.13, -2.5),
  K(0.5, 0.02, 0),
  K(0.75, 0.15, 2.5),
];

const WALK_ARM_BACK_RAW: readonly BoneKeyframe[] = [
  K(0, 0.0, 0),
  K(0.25, 0.13, -2),
  K(0.5, 0.0, 0),
  K(0.75, -0.13, 2),
];

export const WALK_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  leg_front: cycleKeys(WALK_LEG_FRONT_RAW),
  leg_back: shiftKeys(WALK_LEG_FRONT_RAW, 0.5),
  arm_front: cycleKeys(WALK_ARM_FRONT_RAW),
  arm_back: cycleKeys(WALK_ARM_BACK_RAW),
  torso: cycleKeys([K(0, 0.025, 0), K(0.25, 0, -5.5), K(0.5, -0.025, 0), K(0.75, 0, -5.5)]),
  head: cycleKeys([K(0, -0.035, 0), K(0.25, 0.02, 1.5), K(0.5, 0.035, 0), K(0.75, -0.02, 1.5)]),
};

// --- Поедание: цикл 0.44 с, контакт на t = 0.55 ---

export const EAT_CONTACT_T = 0.55;
export const EAT_CYCLE_SEC = TIMINGS.zombie.eatCycleSec;

const EAT_ARM_FRONT_RAW: readonly BoneKeyframe[] = [
  K(0, 0.0, 0),
  K(0.22, 0.3, -4, 2),
  K(0.4, -0.05, 0, 0),
  K(EAT_CONTACT_T, -0.42, 4, -8),
  K(0.7, -0.12, 2, -3),
  K(0.86, 0.08, 0, 0),
];

export const EAT_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: cycleKeys([
    K(0, -0.04, 0),
    K(0.22, -0.14, 2, 2),
    K(0.4, -0.08, 0, 0),
    K(EAT_CONTACT_T, 0.26, 8, -6),
    K(0.7, 0.18, 5, -3),
    K(0.86, 0.02, 0, 0),
  ]),
  head: cycleKeys([
    K(0, -0.1, 0),
    K(0.22, -0.3, -2),
    K(0.4, 0.05, 0),
    K(EAT_CONTACT_T, 0.3, 5),
    K(0.7, 0.08, 1),
    K(0.86, -0.12, 0),
  ]),
  arm_front: cycleKeys(EAT_ARM_FRONT_RAW),
  // Дальняя рука в противофазе: пока передняя тянется, дальняя сжимается (поочерёдный выпад)
  arm_back: shiftKeys(EAT_ARM_FRONT_RAW, 0.5),
  leg_front: cycleKeys([K(0, 0.06), K(0.5, -0.06)]),
  leg_back: cycleKeys([K(0, -0.06), K(0.5, 0.06)]),
};

/** Пересечение кадром контакта укуса (с учётом замыкания цикла). */
export function crossedEatContact(prev: number, next: number, contact = EAT_CONTACT_T): boolean {
  if (next >= prev) return prev < contact && next >= contact;
  // цикл перескочил через 1: контакт попадает в [prev, 1) или [0, next]
  return contact > prev || contact <= next;
}

// --- Плавание: цикл 1.15 с ---

export const SWIM_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: cycleKeys([K(0, 0.06, 0), K(0.25, 0, -5), K(0.5, -0.06, 0), K(0.75, 0, -5)]),
  head: cycleKeys([K(0, -0.05, 0), K(0.25, 0.02, 2), K(0.5, 0.05, 0), K(0.75, -0.02, 2)]),
  arm_front: cycleKeys([K(0, 0.3, -2), K(0.25, 0, 0), K(0.5, -0.3, 2), K(0.75, 0, 0)]),
  arm_back: cycleKeys([K(0, -0.3, 2), K(0.25, 0, 0), K(0.5, 0.3, -2), K(0.75, 0, 0)]),
  leg_front: cycleKeys([K(0, 0.22), K(0.5, -0.22)]),
  leg_back: cycleKeys([K(0, -0.22), K(0.5, 0.22)]),
};

// --- Рывок колы: быстрый бег + наклон ---

export const DASH_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  ...WALK_TRACKS,
  arm_front: cycleKeys([K(0, 0.32, -2), K(0.5, 0.42, 2)]),
  arm_back: cycleKeys([K(0, 0.4, 2), K(0.5, 0.3, -2)]),
};

// --- Лечение соком: поднять трубочку/коробку к рту (нециклический прогресс 0..1) ---

export const HEAL_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: [K(0, 0), K(0.2, -0.05, 0), K(0.8, -0.06, 0), K(1, 0)],
  head: [K(0, 0), K(0.2, -0.16, -2), K(0.8, -0.2, -2), K(1, 0)],
  arm_front: [K(0, 0), K(0.2, 0.5, -8), K(0.8, 0.55, -9), K(1, 0)],
  arm_back: [K(0, 0), K(0.3, -0.1), K(0.8, -0.12), K(1, 0)],
  leg_front: REST_TRACK,
  leg_back: REST_TRACK,
};

// --- Тряска шейкера: быстрый зигзаг головы и корпуса (цикл ~0.2 с) ---

export const SHAKE_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  head: cycleKeys([K(0, 0.26, 0, 3), K(0.25, -0.26, 0, -3), K(0.5, 0.26, 0, 3), K(0.75, -0.26, 0, -3)]),
  torso: cycleKeys([K(0, 0.05, 0, 1), K(0.25, -0.05, 0, -1), K(0.5, 0.05, 0, 1), K(0.75, -0.05, 0, -1)]),
  arm_front: cycleKeys([K(0, 0.12, 0), K(0.25, -0.08, -2), K(0.5, 0.12, 0), K(0.75, -0.08, -2)]),
  arm_back: cycleKeys([K(0, -0.1, 0), K(0.25, 0.1, -2), K(0.5, -0.1, 0), K(0.75, 0.1, -2)]),
  leg_front: REST_TRACK,
  leg_back: REST_TRACK,
};

// --- Удар гиганта: замах 0.45 с (impact ~0.86 трека) ---

export const SMASH_HIT_T = 0.86;
export const SMASH_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: [K(0, 0), K(0.7, -0.18, -4, 4), K(SMASH_HIT_T, 0.3, 6, -8), K(1, 0.24, 4, -6)],
  head: [K(0, 0), K(0.7, -0.12), K(SMASH_HIT_T, 0.22, 4), K(1, 0.16, 3)],
  arm_front: [K(0, 0), K(0.7, 0.65, -6), K(SMASH_HIT_T, -0.55, 6, -8), K(1, -0.4, 4, -6)],
  arm_back: [K(0, 0), K(0.7, 0.45, -4), K(SMASH_HIT_T, -0.4, 4), K(1, -0.3, 3)],
  leg_front: [K(0, 0), K(0.7, 0.12), K(SMASH_HIT_T, -0.06), K(1, 0)],
  leg_back: [K(0, 0), K(0.7, -0.12), K(SMASH_HIT_T, 0.06), K(1, 0)],
};

// --- Бросок мини-импа (пауза 0.65 с) ---

export const IMP_THROW_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: [K(0, 0), K(0.5, -0.14, -2), K(0.8, 0.16, 2, -4), K(1, 0.08, 0, -2)],
  head: [K(0, 0), K(0.5, -0.1), K(0.8, 0.1), K(1, 0)],
  arm_back: [K(0, 0), K(0.5, 0.95, -8), K(0.75, 1.05, -10), K(1, 0.25, 2, -4)],
  arm_front: [K(0, 0), K(0.5, -0.2, 2), K(1, 0)],
  leg_front: REST_TRACK,
  leg_back: REST_TRACK,
};

// --- Утягивание водорослью: барахтанье ---

export const TANGLED_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: cycleKeys([K(0, 0.08), K(0.5, -0.08)]),
  head: cycleKeys([K(0, -0.12), K(0.5, 0.12)]),
  arm_front: cycleKeys([K(0, 0.5, -6), K(0.5, -0.35, 4)]),
  arm_back: cycleKeys([K(0, -0.35, 4), K(0.5, 0.5, -6)]),
  leg_front: cycleKeys([K(0, 0.2), K(0.5, -0.2)]),
  leg_back: cycleKeys([K(0, -0.2), K(0.5, 0.2)]),
};

// --- Гибель: руки обмякают, головы нет (отлетела) ---

export const DYING_TRACKS: Record<ZombiePart, readonly BoneKeyframe[]> = {
  torso: REST_TRACK,
  head: REST_TRACK,
  arm_front: [K(0, -0.35)],
  arm_back: [K(0, -0.45)],
  leg_front: REST_TRACK,
  leg_back: REST_TRACK,
};

export const WALK_CYCLE_SEC = TIMINGS.zombie.walkCycleSec;
export const GIANT_WALK_CYCLE_SEC = TIMINGS.zombie.gargantuarWalkCycleSec;
export const SWIM_CYCLE_SEC = TIMINGS.zombie.swimCycleSec;

export function walkCycleSecFor(rigBase: string, giant: boolean): number {
  if (giant || rigBase === "boss_super_snowmobile" || rigBase === "boss_mega_gargantuar") return GIANT_WALK_CYCLE_SEC;
  return WALK_CYCLE_SEC;
}

// ---------------------------------------------------------------------------
// Поза: какие треки, время и общие трансформации тела
// ---------------------------------------------------------------------------

export interface ZombiePoseInput {
  rigBase: string;
  state: string;
  /** Накопленное время анимации (с учётом замедления; замирает в масле/заморозке). */
  animT: number;
  /** Фаза цикла поедания 0..1. */
  eatPhase: number;
  stateT: number;
  stateDur: number;
  giant: boolean;
  /** Сани/снегоход/уточка — ноги не шагают. */
  vehicle: boolean;
  inWater: boolean;
  ducky: boolean;
}

export interface ZombiePose {
  tracks: Record<ZombiePart, readonly BoneKeyframe[]>;
  time: number;
  loop: boolean;
  /** Поворот всего тела вокруг ступней (rad). */
  bodyRot: number;
  alpha: number;
  /** Утопание/утягивание вниз в единицах 320-сетки. */
  sink: number;
}

function withStaticLegs(tracks: Record<ZombiePart, readonly BoneKeyframe[]>): Record<ZombiePart, readonly BoneKeyframe[]> {
  return { ...tracks, leg_front: REST_TRACK, leg_back: REST_TRACK };
}

export function computeZombiePose(inp: ZombiePoseInput): ZombiePose {
  const base = { loop: true, bodyRot: 0, alpha: 1, sink: 0 };
  switch (inp.state) {
    case "eat":
      return { ...base, tracks: inp.vehicle ? withStaticLegs(EAT_TRACKS) : EAT_TRACKS, time: inp.eatPhase };
    case "swim":
    case "swim_idle":
      return {
        ...base,
        tracks: SWIM_TRACKS,
        time: inp.animT / SWIM_CYCLE_SEC,
        bodyRot: -0.06 + Math.sin((inp.animT / SWIM_CYCLE_SEC) * Math.PI * 2) * 0.04,
      };
    case "dash":
      return { ...base, tracks: DASH_TRACKS, time: (inp.animT * 3) % 1, bodyRot: 0.16 };
    case "heal": {
      const dur = inp.stateDur || TIMINGS.juice.healSec;
      const p = clamp01(1 - inp.stateT / dur);
      return { ...base, loop: false, tracks: HEAL_TRACKS, time: p };
    }
    case "shake":
      return { ...base, tracks: SHAKE_TRACKS, time: (inp.animT * 5) % 1 };
    case "smash": {
      const dur = inp.stateDur || TIMINGS.gargantuar.smashSec;
      const p = clamp01(1 - inp.stateT / dur);
      return { ...base, loop: false, tracks: SMASH_TRACKS, time: p };
    }
    case "imp_throw": {
      const dur = inp.stateDur || TIMINGS.gargantuar.impPauseSec;
      const p = clamp01(1 - inp.stateT / dur);
      return { ...base, loop: false, tracks: IMP_THROW_TRACKS, time: p };
    }
    case "tangled": {
      const dur = inp.stateDur || TIMINGS.plants.tangleKelpSec;
      const p = clamp01(1 - inp.stateT / dur);
      return {
        ...base,
        tracks: TANGLED_TRACKS,
        time: (inp.animT * 2) % 1,
        bodyRot: Math.sin(p * Math.PI * 5) * 0.05,
        alpha: 1 - clamp01((p - 0.6) / 0.4),
        sink: p * 60,
      };
    }
    case "dying": {
      const dur = inp.stateDur || TIMINGS.zombie.dyingSec;
      const p = clamp01(1 - inp.stateT / dur);
      const stepFrac = TIMINGS.zombie.dyingStepSec / dur;
      let bodyRot = 0;
      if (p < stepFrac) {
        const u = p / stepFrac;
        bodyRot = Math.sin(u * Math.PI * 3) * 0.06;
      } else {
        const fall = clamp01((p - stepFrac) / (1 - stepFrac));
        bodyRot = fall * fall * 1.42;
      }
      return { ...base, loop: false, tracks: DYING_TRACKS, time: p, bodyRot, alpha: clamp01(inp.stateT / TIMINGS.zombie.dyingStepSec) };
    }
    case "mowed":
      return { ...base, loop: false, tracks: DYING_TRACKS, time: 0, alpha: clamp01(inp.stateT / 0.2) };
    case "walk":
    default: {
      const cycle = inp.animT / walkCycleSecFor(inp.rigBase, inp.giant);
      return {
        ...base,
        tracks: inp.vehicle ? withStaticLegs(WALK_TRACKS) : WALK_TRACKS,
        time: cycle,
        bodyRot: inp.vehicle ? Math.sin(cycle * Math.PI * 2) * 0.02 : 0,
      };
    }
  }
}

/** Значение трека в момент `time` (для тестов и отладки). */
export function samplePart(tracks: Record<ZombiePart, readonly BoneKeyframe[]>, part: ZombiePart, time: number, loop = true): BoneKeyframe {
  const k = sampleKeyframes(tracks[part], time, loop);
  return { ...REST_KEYFRAME, ...k };
}

/** Параметры «сгорания»: 0..0.45 с — обугленный силуэт с моргающими глазами, 0.45..0.9 с — рассыпание. */
export const ASH_CHARRED_SEC = 0.45;
export const ASH_CRUMBLE_SEC = 0.45;
export const ASH_TOTAL_SEC = ASH_CHARRED_SEC + ASH_CRUMBLE_SEC;

export interface AshPose {
  phase: "charred" | "crumble";
  alpha: number;
  /** 0 — глаза закрыты (моргание), 1 — открыты. */
  eyeOpen: number;
}

export function ashPose(stateT: number): AshPose {
  const elapsed = ASH_TOTAL_SEC - stateT;
  if (elapsed < ASH_CHARRED_SEC) {
    const blink = Math.sin(elapsed * Math.PI * 2 * 2.5) > -0.55;
    return { phase: "charred", alpha: 1, eyeOpen: blink ? 1 : 0.15 };
  }
  const u = clamp01((elapsed - ASH_CHARRED_SEC) / ASH_CRUMBLE_SEC);
  return { phase: "crumble", alpha: 1 - u, eyeOpen: 0.15 };
}

// ---------------------------------------------------------------------------
// Бросок мини-импа (парабола: g = 1100, полёт 0.72 с)
// ---------------------------------------------------------------------------

export interface ImpLaunch {
  vx: number;
  vy: number;
  g: number;
}

export function impLaunch(sx: number, sy: number, tx: number, ty: number, dur: number, g: number): ImpLaunch {
  const vx = (tx - sx) / dur;
  const vy = (ty - sy - 0.5 * g * dur * dur) / dur;
  return { vx, vy, g };
}

export function impFlightPos(sx: number, sy: number, launch: ImpLaunch, t: number): { x: number; y: number; vx: number; vy: number } {
  return {
    x: sx + launch.vx * t,
    y: sy + launch.vy * t + 0.5 * launch.g * t * t,
    vx: launch.vx,
    vy: launch.vy + launch.g * t,
  };
}

/** Цель броска импа не ближе половины клетки к дому (кламп у дома). */
export function clampImpTargetX(tx: number, gridX: number, cellW: number): number {
  const minX = gridX + cellW * 0.5;
  const maxX = gridX + cellW * 8.5;
  return Math.max(minX, Math.min(maxX, tx));
}

// ---------------------------------------------------------------------------
// Сборка слоёв для RigRenderer.drawRig
// ---------------------------------------------------------------------------

export interface BuildRigOptions {
  armLost?: boolean;
  headLost?: boolean;
}

/** Слои рига для текущего состояния (порядок отрисовки задан ZOMBIE_RIG_ORDER). */
export function buildZombieRigLayers(
  base: string,
  stage: string,
  tracks: Record<ZombiePart, readonly BoneKeyframe[]>,
  opts: BuildRigOptions = {}
): RigLayer[] {
  const piv = ZOMBIE_RIG_PIVOTS[base] ?? ZOMBIE_RIG_PIVOTS.boss_basic;
  const layers: RigLayer[] = [];
  for (const part of rigOrderFor(base)) {
    if (part === "arm_back" && opts.armLost) continue;
    if (part === "head" && opts.headLost) continue;
    const p = piv[part];
    layers.push({
      spriteId: rigLayerSprite(base, stage, part),
      pivotX: p.x / RIG_CANVAS,
      pivotY: p.y / RIG_CANVAS,
      drawW: RIG_CANVAS,
      drawH: RIG_CANVAS,
      keys: tracks[part] ?? REST_TRACK,
    });
  }
  return layers;
}
