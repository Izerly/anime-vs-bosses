import { TIMINGS } from "../config/timings";
import { clamp01, REST_KEYFRAME, sampleKeyframes, type BoneKeyframe, type EasingFn } from "./motion";
import { skeletonFor, type BonePoseMap, type LayerMesh } from "./skin2d";
import { layerMeshFor } from "./skin2d";
import { ZOMBIE_BONE_NAMES } from "./skin2d";
import type { ZombieBoneName } from "./zombieSkeleton";

/**
 * Этап 5 (риг v2): иерархический 2D-скелет зомби и кривые анимации (ТЗ §8.4, §13.1).
 *
 * Дерево костей: pelvis → torso → { head, arm_*_upper → arm_*_forearm };
 *                 pelvis → leg_*_thigh → leg_*_shin → leg_*_foot.
 * Каждая кость получает свой трек (x, y, rot, sx, sy); мировые матрицы считаются
 * иерархически (skin2d.computeBoneMatrices), а слои деформируются скиннингом сетки.
 *
 * Конвенция знаков (спрайт смотрит влево, y вниз): положительный поворот — по часовой
 * стрелке. Для «стоящих» костей (torso, head) наклон вперёд — отрицательный поворот;
 * для свисающих конечностей мах вперёд — положительный; сгиб колена — отрицательный
 * поворот shin; сгиб локтя — положительный поворот forearm.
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

/** Стиль рук в спрайте: вытянуты вперёд (классический зомби) или опущены вдоль тела (сушки/сок/имп). */
export function armStyleFor(base: string): "forward" | "down" {
  return base === "boss_sushki" || base === "boss_juice" ? "down" : "forward";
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

/** Пивоты слоёв (верхние кости конечностей) в координатах 320×320. */
export const ZOMBIE_RIG_PIVOTS: Record<string, Record<ZombiePart, Pivot>> = Object.fromEntries(
  ZOMBIE_RIG_BASES.map((rig) => {
    const b = skeletonFor(rig).bones;
    return [
      rig,
      {
        head: { x: b.head.x, y: b.head.y },
        torso: { x: b.torso.x, y: b.torso.y },
        arm_front: { x: b.arm_front_upper.x, y: b.arm_front_upper.y },
        arm_back: { x: b.arm_back_upper.x, y: b.arm_back_upper.y },
        leg_front: { x: b.leg_front_thigh.x, y: b.leg_front_thigh.y },
        leg_back: { x: b.leg_back_thigh.x, y: b.leg_back_thigh.y },
      } as Record<ZombiePart, Pivot>,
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
// Треки костей
// ---------------------------------------------------------------------------

export type BoneTracks = Record<ZombieBoneName, readonly BoneKeyframe[]>;

const K = (t: number, rot = 0, y = 0, x = 0, sx = 1, sy = 1): BoneKeyframe => ({ t, x, y, rot, sx, sy });

function cycleKeys(raw: readonly BoneKeyframe[]): BoneKeyframe[] {
  const sorted = [...raw].sort((a, b) => a.t - b.t);
  const first = sorted[0];
  return [...sorted, K(1, first.rot, first.y, first.x, first.sx, first.sy)];
}

export const REST_TRACK: readonly BoneKeyframe[] = [K(0)];

const TAU = Math.PI * 2;

/** Гладкий периодический «горб» 0..1: центр `center`, полуширина `half` (доли цикла). */
function bump(p: number, center: number, half: number): number {
  let d = Math.abs(p - center);
  d = Math.min(d, 1 - d);
  if (d >= half) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * d) / half));
}

/** Сэмплирует гладкую периодическую функцию в трек из `samples` ключей (замкнут на 1). */
function curveTrack(samples: number, fn: (p: number) => Partial<BoneKeyframe>): BoneKeyframe[] {
  const keys: BoneKeyframe[] = [];
  for (let i = 0; i < samples; i++) {
    const t = i / samples;
    const v = fn(t);
    keys.push({ t, x: v.x ?? 0, y: v.y ?? 0, rot: v.rot ?? 0, sx: v.sx ?? 1, sy: v.sy ?? 1 });
  }
  const f = keys[0];
  keys.push({ t: 1, x: f.x, y: f.y, rot: f.rot, sx: f.sx, sy: f.sy });
  return keys;
}

function makeTracks(partial: Partial<Record<ZombieBoneName, readonly BoneKeyframe[]>>): BoneTracks {
  const out = {} as BoneTracks;
  for (const name of ZOMBIE_BONE_NAMES) out[name] = partial[name] ?? REST_TRACK;
  return out;
}

/** Треки одной ноги: фаза 0 — контакт впереди, 0.5..1 — перенос с подъёмом стопы и сгибом колена. */
function legBoneTracks(side: "leg_front" | "leg_back", phase: number): Partial<Record<ZombieBoneName, readonly BoneKeyframe[]>> {
  const sh = (p: number) => (p + phase) % 1;
  const thighAt = (p: number) => 0.33 * Math.cos(TAU * sh(p));
  const swingAt = (p: number) => bump(sh(p), 0.75, 0.25);
  const pushAt = (p: number) => bump(sh(p), 0.42, 0.13);
  const absorbAt = (p: number) => bump(sh(p), 0.12, 0.13);
  const shinAt = (p: number) => -(0.07 + 0.98 * swingAt(p) + 0.20 * absorbAt(p));
  const footAt = (p: number) => -0.85 * (thighAt(p) + shinAt(p)) - 0.30 * pushAt(p) + 0.10 * swingAt(p);
  return {
    [`${side}_thigh`]: curveTrack(24, (p) => ({ rot: thighAt(p) })),
    [`${side}_shin`]: curveTrack(24, (p) => ({ rot: shinAt(p) })),
    [`${side}_foot`]: curveTrack(24, (p) => ({ rot: footAt(p) })),
  };
}

// --- Ходьба: цикл 1.35 с (гигант 2.05 с) ---

function buildWalkTracks(style: "forward" | "down"): BoneTracks {
  const armAmp = style === "down" ? 0.26 : 0.15;
  const armBackAmp = style === "down" ? 0.22 : 0.12;
  const elbowBase = style === "down" ? 0.16 : 0.24;
  return makeTracks({
    ...legBoneTracks("leg_front", 0),
    ...legBoneTracks("leg_back", 0.5),
    pelvis: curveTrack(24, (p) => ({
      y: -3.2 * (0.5 - 0.5 * Math.cos(2 * TAU * p)),
      x: 1.4 * Math.sin(TAU * p),
      rot: 0.03 * Math.sin(TAU * p),
    })),
    torso: curveTrack(24, (p) => ({
      rot: -0.06 - 0.045 * Math.sin(TAU * p + 0.7),
      x: 0.6 * Math.sin(TAU * p + 0.4),
    })),
    head: curveTrack(24, (p) => ({
      rot: 0.055 * Math.sin(TAU * p + 1.15) + 0.02 * Math.sin(2 * TAU * p + 0.3),
      y: 0.8 * Math.sin(2 * TAU * p + 0.6),
    })),
    arm_front_upper: curveTrack(24, (p) => ({ rot: 0.05 - armAmp * Math.cos(TAU * p) })),
    arm_front_forearm: curveTrack(24, (p) => ({ rot: elbowBase + 0.22 * Math.sin(TAU * p + 0.5) + 0.06 })),
    arm_back_upper: curveTrack(24, (p) => ({ rot: 0.04 - armBackAmp * Math.cos(TAU * (p - 0.07)) })),
    arm_back_forearm: curveTrack(24, (p) => ({ rot: elbowBase + 0.19 * Math.sin(TAU * p + 1.05) + 0.04 })),
  });
}

export const WALK_TRACKS: BoneTracks = buildWalkTracks("forward");
export const WALK_TRACKS_DOWN: BoneTracks = buildWalkTracks("down");

/** Ходьба техники (сани/снегоход/уточка): ноги стоят, корпус мягко пружинит. */
function buildVehicleTrack(walk: BoneTracks): BoneTracks {
  return makeTracks({
    ...walk,
    leg_front_thigh: REST_TRACK,
    leg_front_shin: REST_TRACK,
    leg_front_foot: REST_TRACK,
    leg_back_thigh: REST_TRACK,
    leg_back_shin: REST_TRACK,
    leg_back_foot: REST_TRACK,
    pelvis: curveTrack(24, (p) => ({ y: -1.4 * (0.5 - 0.5 * Math.cos(2 * TAU * p)), rot: 0.015 * Math.sin(TAU * p) })),
  });
}

export const VEHICLE_WALK_TRACKS: BoneTracks = buildVehicleTrack(WALK_TRACKS);

// --- Поедание: цикл 0.44 с, контакт на t = 0.55 ---

export const EAT_CONTACT_T = 0.55;
export const EAT_CYCLE_SEC = TIMINGS.zombie.eatCycleSec;

function buildEatTracks(style: "forward" | "down"): BoneTracks {
  // Рука тянется к растению на контакте (t = 0.55); «висящая» рука идёт вперёд (+),
  // вытянутая вперёд — опускается к растению (−).
  const reach = style === "down" ? 1 : -0.55;
  const reachBack = style === "down" ? 0.75 : -0.35;
  const upper = (t: number, r: number): BoneKeyframe => K(t, r * reach, t === EAT_CONTACT_T ? -2 : 0, 0);
  const elbow = (t: number, r: number): BoneKeyframe => K(t, r * (style === "down" ? 0.5 : 0.35), 0, 0);
  // Цикл: замах назад (0.22) → бросок к растению (0.55) → возврат (0.86).
  const armPhase = (peak: number): BoneKeyframe[] => [
    upper(0, 0.05),
    upper(0.22, -0.28),
    upper(0.4, 0.02),
    upper(EAT_CONTACT_T, 0.62),
    upper(0.7, 0.3),
    upper(0.86, 0.02),
  ];
  const elbowPhase = (peak: number): BoneKeyframe[] => [
    elbow(0, 0.05),
    elbow(0.22, -0.2),
    elbow(0.4, 0.03),
    elbow(EAT_CONTACT_T, 0.45),
    elbow(0.7, 0.2),
    elbow(0.86, 0.02),
  ];
  const shift = (keys: readonly BoneKeyframe[], dt: number): BoneKeyframe[] => {
    const raw = keys
      .filter((k) => k.t < 1)
      .map((k) => ({ ...k, t: Math.round((((k.t + dt) % 1) + 1) % 1 * 1e6) / 1e6 }));
    return cycleKeys(raw);
  };
  const armFrontUpper = cycleKeys(armPhase(EAT_CONTACT_T));
  const armFrontFore = cycleKeys(elbowPhase(EAT_CONTACT_T));
  const armBackUpper = shift(armFrontUpper, 0.5);
  const armBackFore = shift(shift(armFrontFore, 0.5), 0.05);
  void reachBack;
  return makeTracks({
    pelvis: cycleKeys([
      K(0, 0, 0, 0),
      K(0.22, 0, 0, 2.5),
      K(0.4, 0, 0.5, 0),
      K(EAT_CONTACT_T, 0, 2.5, -7),
      K(0.7, 0, 1.5, -3.5),
      K(0.86, 0, 0, -0.5),
    ]),
    torso: cycleKeys([
      K(0, -0.05, 0),
      K(0.22, 0.08, -1, 1.5),
      K(0.4, -0.04, 0),
      K(EAT_CONTACT_T, -0.3, 4, -4),
      K(0.7, -0.19, 2.5, -2),
      K(0.86, -0.07, 0.5, 0),
    ]),
    head: cycleKeys([
      K(0, 0.03, 0),
      K(0.22, 0.18, -1.5),
      K(0.4, -0.02, 0.5),
      K(EAT_CONTACT_T, -0.32, 4),
      K(0.7, -0.12, 1.5),
      K(0.86, 0.06, 0),
    ]),
    arm_front_upper: armFrontUpper,
    arm_front_forearm: armFrontFore,
    arm_back_upper: armBackUpper,
    arm_back_forearm: armBackFore,
    leg_front_thigh: cycleKeys([K(0, -0.03), K(0.5, 0.03)]),
    leg_back_thigh: cycleKeys([K(0, 0.03), K(0.5, -0.03)]),
    leg_front_shin: cycleKeys([K(0, -0.06), K(0.5, -0.1)]),
    leg_back_shin: cycleKeys([K(0, -0.1), K(0.5, -0.06)]),
  });
}

export const EAT_TRACKS: BoneTracks = buildEatTracks("forward");
export const EAT_TRACKS_DOWN: BoneTracks = buildEatTracks("down");

/** Пересечение кадром контакта укуса (с учётом замыкания цикла). */
export function crossedEatContact(prev: number, next: number, contact = EAT_CONTACT_T): boolean {
  if (next >= prev) return prev < contact && next >= contact;
  // цикл перескочил через 1: контакт попадает в [prev, 1) или [0, next]
  return contact > prev || contact <= next;
}

// --- Плавание: цикл 1.15 с ---

export const SWIM_TRACKS: BoneTracks = makeTracks({
  pelvis: curveTrack(16, (p) => ({ y: -2.5 * (0.5 - 0.5 * Math.cos(2 * TAU * p)), rot: 0.03 * Math.sin(TAU * p) })),
  torso: curveTrack(16, (p) => ({ rot: -0.12 + 0.05 * Math.sin(TAU * p) })),
  head: curveTrack(16, (p) => ({ rot: 0.06 + 0.05 * Math.sin(TAU * p + 0.8) })),
  arm_front_upper: curveTrack(16, (p) => ({ rot: 0.25 + 0.4 * Math.sin(TAU * p) })),
  arm_front_forearm: curveTrack(16, (p) => ({ rot: 0.35 + 0.25 * Math.sin(TAU * p + 0.6) })),
  arm_back_upper: curveTrack(16, (p) => ({ rot: 0.25 - 0.4 * Math.sin(TAU * p) })),
  arm_back_forearm: curveTrack(16, (p) => ({ rot: 0.35 - 0.25 * Math.sin(TAU * p + 0.6) })),
  leg_front_thigh: curveTrack(16, (p) => ({ rot: 0.2 * Math.sin(TAU * p) })),
  leg_front_shin: curveTrack(16, (p) => ({ rot: -0.3 - 0.18 * Math.sin(TAU * p) })),
  leg_back_thigh: curveTrack(16, (p) => ({ rot: -0.2 * Math.sin(TAU * p) })),
  leg_back_shin: curveTrack(16, (p) => ({ rot: -0.3 + 0.18 * Math.sin(TAU * p) })),
});

// --- Рывок колы: быстрый бег + наклон ---

export const DASH_TRACKS: BoneTracks = makeTracks({
  ...WALK_TRACKS,
  torso: curveTrack(16, (p) => ({ rot: -0.24 - 0.04 * Math.sin(TAU * p) })),
  head: curveTrack(16, (p) => ({ rot: 0.16 + 0.04 * Math.sin(TAU * p) })),
  arm_front_upper: curveTrack(16, (p) => ({ rot: 0.3 + 0.12 * Math.sin(TAU * p) })),
  arm_front_forearm: curveTrack(16, (p) => ({ rot: 0.55 + 0.15 * Math.sin(TAU * p) })),
  arm_back_upper: curveTrack(16, (p) => ({ rot: 0.22 - 0.12 * Math.sin(TAU * p) })),
  arm_back_forearm: curveTrack(16, (p) => ({ rot: 0.5 - 0.15 * Math.sin(TAU * p) })),
});

// --- Лечение соком: поднять трубочку/коробку к рту (нециклический прогресс 0..1) ---

export const HEAL_TRACKS: BoneTracks = makeTracks({
  torso: [K(0, 0), K(0.2, 0.05), K(0.8, 0.06), K(1, 0)],
  head: [K(0, 0), K(0.2, 0.14, -1.5), K(0.8, 0.16, -1.5), K(1, 0)],
  arm_front_upper: [K(0, 0), K(0.2, 0.72, -2), K(0.8, 0.78, -2), K(1, 0)],
  arm_front_forearm: [K(0, 0), K(0.2, 0.95), K(0.8, 1.02), K(1, 0)],
  arm_back_upper: [K(0, 0), K(0.3, -0.08), K(0.8, -0.1), K(1, 0)],
  arm_back_forearm: [K(0, 0), K(0.3, 0.12), K(0.8, 0.14), K(1, 0)],
});

// --- Тряска шейкера: быстрый зигзаг головы и корпуса (цикл ~0.2 с) ---

export const SHAKE_TRACKS: BoneTracks = makeTracks({
  head: curveTrack(12, (p) => ({ rot: 0.3 * Math.sin(2 * TAU * p), x: 2.5 * Math.sin(2 * TAU * p + 0.4) })),
  torso: curveTrack(12, (p) => ({ rot: 0.055 * Math.sin(2 * TAU * p + 0.2), x: 1.2 * Math.sin(2 * TAU * p) })),
  arm_front_upper: curveTrack(12, (p) => ({ rot: 0.08 + 0.14 * Math.sin(2 * TAU * p + 0.6) })),
  arm_front_forearm: curveTrack(12, (p) => ({ rot: 0.3 + 0.18 * Math.sin(2 * TAU * p + 1.0) })),
  arm_back_upper: curveTrack(12, (p) => ({ rot: 0.06 - 0.12 * Math.sin(2 * TAU * p + 0.6) })),
  arm_back_forearm: curveTrack(12, (p) => ({ rot: 0.28 - 0.16 * Math.sin(2 * TAU * p + 1.0) })),
  pelvis: curveTrack(12, (p) => ({ y: 0.8 * Math.sin(2 * TAU * p), x: 0.8 * Math.sin(2 * TAU * p) })),
});

// --- Удар гиганта: замах 0.45 с (impact ~0.86 трека) ---

export const SMASH_HIT_T = 0.86;
export const SMASH_TRACKS: BoneTracks = makeTracks({
  pelvis: [K(0, 0), K(0.7, 0, -1, 3), K(SMASH_HIT_T, 0, 3, -6), K(1, 0, 2, -4)],
  torso: [K(0, 0), K(0.7, 0.2, -2, 2), K(SMASH_HIT_T, -0.36, 6, -4), K(1, -0.28, 4, -3)],
  head: [K(0, 0), K(0.7, 0.14), K(SMASH_HIT_T, -0.24, 3), K(1, -0.18, 2)],
  arm_front_upper: [K(0, 0), K(0.7, 0.5, -4), K(SMASH_HIT_T, -0.6, 4, -4), K(1, -0.45, 3, -3)],
  arm_front_forearm: [K(0, 0), K(0.7, 0.55), K(SMASH_HIT_T, 0.1), K(1, 0.15)],
  arm_back_upper: [K(0, 0), K(0.7, 0.6, -3), K(SMASH_HIT_T, -0.5, 4, -3), K(1, -0.38, 3, -2)],
  arm_back_forearm: [K(0, 0), K(0.7, 0.45), K(SMASH_HIT_T, 0.12), K(1, 0.15)],
  leg_front_thigh: [K(0, 0), K(0.7, 0.12), K(SMASH_HIT_T, -0.08), K(1, 0)],
  leg_front_shin: [K(0, 0), K(0.7, -0.2), K(SMASH_HIT_T, -0.28), K(1, -0.1)],
  leg_back_thigh: [K(0, 0), K(0.7, -0.12), K(SMASH_HIT_T, 0.08), K(1, 0)],
  leg_back_shin: [K(0, 0), K(0.7, -0.12), K(SMASH_HIT_T, -0.22), K(1, -0.08)],
});

// --- Бросок мини-импа (пауза 0.65 с) ---

export const IMP_THROW_TRACKS: BoneTracks = makeTracks({
  pelvis: [K(0, 0), K(0.5, 0, -1, 2), K(0.8, 0, 2, -4), K(1, 0, 1, -2)],
  torso: [K(0, 0), K(0.5, 0.16, -1), K(0.8, -0.2, 2, -3), K(1, -0.1, 1, -1)],
  head: [K(0, 0), K(0.5, 0.1), K(0.8, -0.12), K(1, 0)],
  arm_back_upper: [K(0, 0), K(0.5, 0.95, -5), K(0.75, 1.08, -6), K(1, 0.3, 2, -3)],
  arm_back_forearm: [K(0, 0), K(0.5, 0.35), K(0.75, 0.2), K(0.9, 0.65), K(1, 0.2)],
  arm_front_upper: [K(0, 0), K(0.5, -0.2, 2), K(0.8, 0.25, -2), K(1, 0)],
  arm_front_forearm: [K(0, 0), K(0.5, 0.25), K(0.8, 0.4), K(1, 0)],
  leg_front_thigh: [K(0, 0), K(0.8, 0.1), K(1, 0)],
  leg_front_shin: [K(0, 0), K(0.8, -0.16), K(1, 0)],
  leg_back_thigh: [K(0, 0), K(0.8, -0.1), K(1, 0)],
  leg_back_shin: [K(0, 0), K(0.8, -0.12), K(1, 0)],
});

// --- Утягивание водорослью: барахтанье ---

export const TANGLED_TRACKS: BoneTracks = makeTracks({
  torso: curveTrack(16, (p) => ({ rot: 0.08 * Math.sin(TAU * p) })),
  head: curveTrack(16, (p) => ({ rot: 0.14 * Math.sin(TAU * p + 0.5) })),
  arm_front_upper: curveTrack(16, (p) => ({ rot: 0.2 + 0.55 * Math.sin(TAU * p) })),
  arm_front_forearm: curveTrack(16, (p) => ({ rot: 0.4 + 0.3 * Math.sin(TAU * p + 0.5) })),
  arm_back_upper: curveTrack(16, (p) => ({ rot: 0.2 - 0.55 * Math.sin(TAU * p) })),
  arm_back_forearm: curveTrack(16, (p) => ({ rot: 0.4 - 0.3 * Math.sin(TAU * p + 0.5) })),
  leg_front_thigh: curveTrack(16, (p) => ({ rot: 0.22 * Math.sin(TAU * p) })),
  leg_front_shin: curveTrack(16, (p) => ({ rot: -0.35 - 0.25 * Math.sin(TAU * p) })),
  leg_back_thigh: curveTrack(16, (p) => ({ rot: -0.22 * Math.sin(TAU * p) })),
  leg_back_shin: curveTrack(16, (p) => ({ rot: -0.35 + 0.25 * Math.sin(TAU * p) })),
});

// --- Гибель: единый скелет обмякает (колени подкашиваются, руки опускаются, голова запрокидывается) ---

export const DYING_TRACKS: BoneTracks = makeTracks({
  pelvis: [K(0, 0, 0), K(1, 0, 4)],
  torso: [K(0, 0), K(1, 0.14, 0, 0)],
  head: [K(0, 0), K(1, 0.22)],
  arm_front_upper: [K(0, 0), K(1, -0.3)],
  arm_front_forearm: [K(0, 0), K(1, 0.12)],
  arm_back_upper: [K(0, 0), K(1, -0.22)],
  arm_back_forearm: [K(0, 0), K(1, 0.1)],
  leg_front_thigh: [K(0, 0), K(1, 0.16)],
  leg_front_shin: [K(0, 0), K(1, -0.34)],
  leg_back_thigh: [K(0, 0), K(1, -0.1)],
  leg_back_shin: [K(0, 0), K(1, -0.22)],
});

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
  tracks: BoneTracks;
  time: number;
  loop: boolean;
  /** Поворот всего тела вокруг ступней (rad). */
  bodyRot: number;
  alpha: number;
  /** Утопание/утягивание вниз в единицах 320-сетки. */
  sink: number;
}

export function computeZombiePose(inp: ZombiePoseInput): ZombiePose {
  const base = { loop: true, bodyRot: 0, alpha: 1, sink: 0 };
  const style = armStyleFor(inp.rigBase);
  switch (inp.state) {
    case "eat":
      return {
        ...base,
        tracks: inp.vehicle
          ? makeTracks({ ...(style === "down" ? EAT_TRACKS_DOWN : EAT_TRACKS) })
          : style === "down"
            ? EAT_TRACKS_DOWN
            : EAT_TRACKS,
        time: inp.eatPhase,
      };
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
      const walkTracks = style === "down" ? WALK_TRACKS_DOWN : WALK_TRACKS;
      return {
        ...base,
        tracks: inp.vehicle ? buildVehicleTrack(walkTracks) : walkTracks,
        time: cycle,
        bodyRot: inp.vehicle ? Math.sin(cycle * Math.PI * 2) * 0.02 : 0,
      };
    }
  }
}

/** Поза всех костей скелета в момент `time` (для скиннинга и тестов). */
export function sampleBonePose(tracks: BoneTracks, time: number, loop = true, ease?: EasingFn): BonePoseMap {
  const poses: BonePoseMap = {};
  for (const name of ZOMBIE_BONE_NAMES) {
    const k = sampleKeyframes(tracks[name], time, loop, ease);
    poses[name] = { x: k.x, y: k.y, rot: k.rot, sx: k.sx, sy: k.sy };
  }
  return poses;
}

/** Значение трека кости в момент `time` (для тестов и отладки). */
export function samplePart(tracks: BoneTracks, bone: ZombieBoneName, time: number, loop = true): BoneKeyframe {
  const k = sampleKeyframes(tracks[bone], time, loop);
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
// Слои рига (меш + спрайт) для скиннинга в RigRenderer
// ---------------------------------------------------------------------------

export interface BuildRigOptions {
  armLost?: boolean;
  headLost?: boolean;
}

export interface SkinnedRigLayer {
  part: ZombiePart;
  spriteId: string;
  mesh: LayerMesh;
}

/** Слои рига для текущего состояния (порядок отрисовки задан rigOrderFor). */
export function buildZombieRigLayers(
  base: string,
  stage: string,
  _tracks?: BoneTracks,
  opts: BuildRigOptions = {}
): SkinnedRigLayer[] {
  const layers: SkinnedRigLayer[] = [];
  for (const part of rigOrderFor(base)) {
    if (part === "arm_back" && opts.armLost) continue;
    if (part === "head" && opts.headLost) continue;
    layers.push({
      part,
      spriteId: rigLayerSprite(base, stage, part),
      mesh: layerMeshFor(base, part),
    });
  }
  return layers;
}
