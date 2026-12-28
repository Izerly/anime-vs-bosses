import { clamp01, dampedSpring, easeOutQuad } from "./motion";

/**
 * Числовые тайминги стадий анимации растений (этап 4).
 * Значения синхронизированы с `src/config/timings.ts` (docs/PVZ_TIMINGS.md).
 */
export const PLANT_ANIM = {
  /** «Плюх» приземления при посадке (dampedSpring). */
  landPopSec: 0.18,
  shootWindupSec: 0.12,
  catapultWindupSec: 0.24,
  catapultThrowSec: 0.07,
  catapultSpringSec: 0.21,
  /** Полная длительность фазы throw: бросок + пружина = 0.28 с. */
  catapultThrowTotalSec: 0.28,
  muzzleFlashSec: 0.06,
  squashWindupSec: 0.18,
  squashJumpSec: 0.45,
  squashLandSec: 0.22,
  minePopSec: 0.35,
  dogGulpSec: 0.35,
  umbrellaBounceSec: 0.3,
  magnetLungeSec: 0.25,
  bloverSpinSec: 0.9,
  garlicGrimaceSec: 0.4,
  /** Предсвечение подсолнуха: мягкий старт за 0.65 с, пик-пульсация в последние 0.35 с (ТЗ §4.4). */
  sunGlowSec: 0.65,
  sunGlowPulseSec: 0.35,
  /** Сколько времени солнцегриб растёт до большого (+25). */
  sunShroomGrowSec: 120,
} as const;

/** Формула угла ложки катапульты (ТЗ §13.2): совпадает с RigRenderer.getCatapultArmAngle. */
export function catapultArmAngle(
  phase: "idle" | "windup" | "throw",
  progress: number,
  time: number,
  seedPhase: number
): number {
  if (phase === "idle") {
    return Math.sin(time * 2.4 + seedPhase) * 0.04;
  }
  const u = clamp01(progress);
  if (phase === "windup") {
    return u === 0 ? 0 : -0.78 * (u * u);
  }
  // throw: первые 25% — резкий бросок вперёд (-0.78 → +0.62), далее пружина к 0.
  if (u < 0.25) {
    const k = u / 0.25;
    return -0.78 + 1.4 * easeOutQuad(k);
  }
  const k = (u - 0.25) / 0.75;
  return 0.62 * dampedSpring(k, 4.2, 1.5);
}

export const PULT_IDS = ["cabbage_pult", "kernel_pult", "melon_pult", "winter_melon"] as const;
export const PULT_ARM_BY_ID: Record<string, string> = {
  cabbage_pult: "cabbage_arm",
  kernel_pult: "kernel_arm",
  melon_pult: "melon_arm",
  winter_melon: "winter_arm",
};
export const PULT_PAYLOAD_BY_ID: Record<string, string> = {
  cabbage_pult: "cabbage",
  kernel_pult: "kernel",
  melon_pult: "melon",
  winter_melon: "winter_melon_proj",
};

/** Подъём растения над базовой точкой клетки при посадке на Кувшинку или в Горшок (Крыша). */
export const LILY_PLANT_LIFT_Y = -12;
export const POT_PLANT_LIFT_Y = -56;

/**
 * Горизонтальная поправка (в долях ширины спрайта) по положению ног/основания в PNG,
 * чтобы растения стояли ровно по центру горшка и клетки (не смещались вбок).
 */
export const PLANT_FOOT_OFFSET_X: Partial<Record<string, number>> = {
  peashooter: 0.055,
  sunflower: -0.022,
  wall_nut: 0.045,
  snow_pea: 0.036,
  meme_dog: 0.032,
  repeater: 0.055,
  fume_shroom: 0.048,
  scaredy_shroom: 0.04,
  threepeater: 0.1,
  jalapeno: 0.024,
  plantern: 0.046,
  cactus: 0.1,
  split_pea: 0.055,
  starfruit: 0.02,
  cabbage_pult: -0.048,
  kernel_pult: -0.082,
  umbrella_leaf: -0.052,
  marigold: -0.03,
  melon_pult: -0.122,
  gatling_pea: 0.055,
  winter_melon: -0.048,
};

export function plantFootOffsetPx(id: string, drawSize: number): number {
  return (PLANT_FOOT_OFFSET_X[id] ?? 0) * drawSize;
}

export const SHOOTER_IDS = [
  "peashooter",
  "repeater",
  "gatling_pea",
  "snow_pea",
  "threepeater",
  "split_pea",
  "cactus",
  "puff_shroom",
  "sea_shroom",
  "scaredy_shroom",
  "starfruit",
  "cattail",
] as const;

export const SUN_MAKER_IDS = ["sunflower", "twin_sunflower", "sun_shroom", "marigold"] as const;
export const FUSE_IDS = ["cherry_bomb", "jalapeno", "doom_shroom", "ice_shroom"] as const;

export const isPult = (id: string): boolean => PULT_ARM_BY_ID[id] !== undefined;

/**
 * Прохождение горошины через Факел-пень (ТЗ §14.1): обычная → огненный горох ×2 урона,
 * снежная → обычная (замедление снимается), огненный горох остаётся огненным.
 */
export function torchwoodConvert(kind: string, dmg: number): { kind: PlantProjectileKind; dmg: number; changed: boolean } {
  if (kind === "snow") return { kind: "pea", dmg, changed: true };
  if (kind === "pea") return { kind: "fire", dmg: dmg * 2, changed: true };
  return { kind: kind as PlantProjectileKind, dmg, changed: false };
}

export type PlantProjectileKind = "pea" | "snow" | "fire" | "star";
export const isShooter = (id: string): boolean => (SHOOTER_IDS as readonly string[]).includes(id);
export const isSunMaker = (id: string): boolean => (SUN_MAKER_IDS as readonly string[]).includes(id);

export interface PlantPoseInput {
  id: string;
  kind: string;
  /** Индивидуальный случайный фазовый сдвиг (рад). */
  phase: number;
  /** Секунд с момента посадки (для «плюха» приземления). */
  age: number;
  /** Игровое время. */
  time: number;
  /** Остаток до следующего действия (выстрел/солнце/взвод), с. */
  t: number;
  state: string;
  stateT: number;
  recoil: number;
  /** Остаток вспышки дула 0..1. */
  muzzle: number;
  hasTarget: boolean;
  hidden: boolean;
  /** 0..1 плавный страх (scaredy_shroom). */
  scare: number;
  sleeping: boolean;
  chewing: boolean;
  /** 0..1 прогресс жевания (1 → 0). */
  chewFrac: number;
  /** 0..1 предсвечение золотого солнца. */
  glow: number;
  /** 0..1 прогрев фитиля мгновенных растений. */
  fuse: number;
  armed: boolean;
  /** 0..1 прогресс взвода мины. */
  mineProgress: number;
  popT?: number;
  landT?: number;
  gulpT?: number;
  bounceT?: number;
  lungeT?: number;
  spinT?: number;
  grimaceT?: number;
  graveT?: number;
}

export interface PlantPose {
  x: number;
  y: number;
  rot: number;
  sx: number;
  sy: number;
  alpha: number;
  /** 0..1 золотое свечение (подсолнух/солнцегриб). */
  glow: number;
  /** Фаза анимации ложки катапульты. */
  armPhase: "idle" | "windup" | "throw";
  armProgress: number;
  armAngle: number;
  /** 0..1 присед корпуса катапульты. */
  crouch: number;
  /** 0..1 вспышка дула. */
  muzzle: number;
  /** 0..1 видимость красного маячка мины. */
  beacon: number;
  /** 0..1 высота прыжка Кабачка (для тени на земле). */
  jumpLift: number;
  /** Показывать ли снаряд в ложке. */
  showPayload: boolean;
}

/**
 * Вычисляет визуальную позу растения по его состоянию (чистая функция, покрыта тестами).
 * Никаких побочных эффектов и доступа к DOM/ассетам.
 */
export function computePlantPose(inp: PlantPoseInput): PlantPose {
  const t = inp.time;
  const ph = inp.phase;
  let x = 0;
  let y = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  let alpha = 1;
  let glow = 0;
  let armPhase: PlantPose["armPhase"] = "idle";
  let armProgress = 0;
  let crouch = 0;
  let beacon = 0;
  let jumpLift = 0;
  let showPayload = true;

  // 1. Дыхание в покое / сонное дыхание спящих днём грибов
  if (inp.sleeping) {
    const breathe = Math.sin(t * 1.1 + ph) * 0.035;
    sx *= 1 - breathe * 0.5;
    sy *= 1 + breathe;
    rot += Math.sin(t * 0.7 + ph) * 0.015;
  } else if (!inp.chewing) {
    const squash = Math.sin(t * 2.5 + ph) * 0.025;
    sx *= 1 - squash * 0.65;
    sy *= 1 + squash;
  }
  rot += Math.sin(t * 1.4 + ph) * 0.03;

  // 2. «Плюх» приземления при посадке за 0.18 с (dampedSpring)
  if (inp.age < PLANT_ANIM.landPopSec) {
    const k = clamp01(inp.age / PLANT_ANIM.landPopSec);
    const s = dampedSpring(k, 4.2, 1.5);
    sy -= 0.3 * s;
    sx += 0.24 * s;
  }

  // 3. Катапульты: idle → windup → throw (бросок + пружина)
  if (isPult(inp.id)) {
    if (inp.state === "throw" && inp.stateT > 0) {
      armPhase = "throw";
      armProgress = clamp01(1 - inp.stateT / PLANT_ANIM.catapultThrowTotalSec);
      showPayload = false;
      crouch = Math.max(0, 1 - armProgress * 3) * 0.6;
    } else if (inp.hasTarget && inp.t > 0 && inp.t <= PLANT_ANIM.catapultWindupSec) {
      armPhase = "windup";
      armProgress = clamp01(1 - inp.t / PLANT_ANIM.catapultWindupSec);
      crouch = armProgress;
    }
    sx *= 1 + 0.05 * crouch;
    sy *= 1 - 0.05 * crouch;
    rot += 0.07 * crouch;
    return finish();
  }

  // 4. Стрелки: предвыстрел (anticipation) за 0.12 с при наличии цели → отдача → вспышка дула
  if (isShooter(inp.id) || inp.kind === "fume") {
    const windup = inp.hasTarget && inp.t > 0 && inp.t <= PLANT_ANIM.shootWindupSec ? 1 - inp.t / PLANT_ANIM.shootWindupSec : 0;
    const rec = clamp01(inp.recoil);
    sx *= 1 + 0.07 * windup - 0.08 * rec;
    sy *= 1 - 0.05 * windup + 0.08 * rec;
    rot += -0.06 * windup + 0.08 * rec;
    if (inp.id === "puff_shroom" || inp.id === "sea_shroom" || inp.kind === "fume") {
      // раздувание щёк перед выбросом спор
      sy *= 1 + 0.05 * windup;
    }
  }

  // 5. Трусливый гриб: сжимается, приседает и дрожит при приближении зомби
  if (inp.id === "scaredy_shroom") {
    const s = clamp01(inp.scare);
    sx *= 1 + 0.16 * s;
    sy *= 1 - 0.42 * s;
    y += 16 * s;
    rot += Math.sin(t * 38 + ph) * 0.035 * s;
  }

  // 6. Производящие солнце: золотое предсвечение и пульсация перед рождением
  if (isSunMaker(inp.id)) {
    const g = clamp01(inp.glow);
    glow = g;
    sx *= 1 + 0.05 * g + 0.02 * g * Math.sin(t * 16 + ph);
    sy *= 1 + 0.06 * g + 0.02 * g * Math.sin(t * 16 + ph);
  }

  // 7. Орехи: покачивание при укусе
  if (inp.id === "wall_nut" || inp.id === "tall_nut") {
    const rec = clamp01(inp.recoil);
    rot += Math.sin(t * 26 + ph) * 0.09 * rec;
    sx *= 1 + 0.04 * rec;
    sy *= 1 - 0.05 * rec;
  }

  // 8. Картофельная мина: сидит в земле, мигает маячком; при взводе выскакивает пружиной
  if (inp.id === "potato_mine") {
    if (!inp.armed) {
      const p = clamp01(inp.mineProgress);
      y += 10 - 4 * p;
      alpha = 0.94;
      const interval = 0.9 - 0.74 * p; // ускоряется ближе к взводу
      const blink = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / interval + ph);
      beacon = blink > 0.45 ? 1 : 0.12;
    } else if ((inp.popT ?? 0) > 0) {
      const k = clamp01(1 - (inp.popT ?? 0) / PLANT_ANIM.minePopSec);
      const s = dampedSpring(k, 4.2, 1.5);
      y -= 26 * s;
      sx *= 1 - 0.18 * s;
      sy *= 1 + 0.26 * s;
      beacon = 1;
    } else {
      beacon = 1;
      rot += Math.sin(t * 8 + ph) * 0.02;
    }
  }

  // 9. Пёс: жевание с ритмичным покачиванием, финальный глоток
  if (inp.chewing) {
    const bounce = Math.sin(t * 7 + ph);
    sy *= 1 + 0.045 * bounce;
    sx *= 1 - 0.03 * bounce;
    rot += 0.045 * Math.sin(t * 3.5 + ph);
  }
  if ((inp.gulpT ?? 0) > 0) {
    const k = clamp01(1 - (inp.gulpT ?? 0) / PLANT_ANIM.dogGulpSec);
    const s = dampedSpring(k, 4.2, 1.5);
    sy += 0.24 * s;
    sx -= 0.18 * s;
  }

  // 10. Кабачок: настораживание → высокий прыжок → сплющивание при ударе
  if (inp.id === "squash") {
    if (inp.state === "squash_windup") {
      const k = clamp01(1 - inp.stateT / PLANT_ANIM.squashWindupSec);
      rot += -0.14 * k;
      sx *= 1 + 0.1 * k;
      sy *= 1 - 0.1 * k;
    } else if (inp.state === "jump") {
      const k = clamp01(1 - inp.stateT / PLANT_ANIM.squashJumpSec);
      jumpLift = Math.sin(k * Math.PI) * 115;
      y -= jumpLift;
      // растягивается на взлёте, сжимается на спуске
      sy *= 1 + 0.12 * Math.cos(k * Math.PI);
      sx *= 1 - 0.08 * Math.cos(k * Math.PI);
    }
  }
  if ((inp.landT ?? 0) > 0) {
    const k = clamp01(1 - (inp.landT ?? 0) / PLANT_ANIM.squashLandSec);
    const s = dampedSpring(k, 3.6, 1.5);
    sx *= 1 + 0.4 * s;
    sy *= 1 - 0.38 * s;
  }

  // 11. Мгновенные (Вишня, Перец, Судьбогриб, Ледогриб): раскачка/распухание фитиля
  if ((FUSE_IDS as readonly string[]).includes(inp.id) && inp.fuse > 0) {
    const f = clamp01(inp.fuse);
    const pulse = 1 + 0.2 * f * (0.6 + 0.4 * Math.sin(t * (18 + 26 * f) + ph));
    sx *= pulse;
    sy *= pulse;
    rot += Math.sin(t * (26 + 30 * f) + ph) * 0.06 * f;
  }

  // 12. Зонтик-лист: пружинящий подскок при отражении снаряда
  if ((inp.bounceT ?? 0) > 0) {
    const k = clamp01(1 - (inp.bounceT ?? 0) / PLANT_ANIM.umbrellaBounceSec);
    const lift = Math.sin(k * Math.PI);
    y -= 22 * lift;
    sy *= 1 + 0.14 * lift;
    sx *= 1 - 0.06 * lift;
  }

  // 13. Магнит: рывок в сторону металла и прилёт украденного
  if ((inp.lungeT ?? 0) > 0) {
    const k = clamp01(1 - (inp.lungeT ?? 0) / PLANT_ANIM.magnetLungeSec);
    const l = Math.sin(k * Math.PI);
    rot += 0.1 * l;
    sx *= 1 + 0.08 * l;
  }

  // 14. Клевер: кручение пропеллера и отрыв от земли
  if (inp.id === "blover" && (inp.spinT ?? 0) > 0) {
    const k = clamp01(1 - (inp.spinT ?? 0) / PLANT_ANIM.bloverSpinSec);
    y -= 16 * Math.sin(k * Math.PI);
    rot += Math.sin(t * 36 + ph) * 0.1 * (1 - k * 0.4);
    sy *= 1.04;
  }

  // 15. Чеснок: гримаса/отдача при укусе
  if (inp.id === "garlic" && (inp.grimaceT ?? 0) > 0) {
    const k = clamp01((inp.grimaceT ?? 0) / PLANT_ANIM.garlicGrimaceSec);
    sx *= 1 - 0.08 * k;
    sy *= 1 + 0.06 * k;
    rot += Math.sin(t * 32 + ph) * 0.08 * k;
  }

  // 16. Могилоед: тряска и покачивание, пока грызёт надгробие
  if (inp.id === "grave_buster" && (inp.graveT ?? 0) > 0) {
    x += Math.sin(t * 44 + ph) * 2.6;
    rot += Math.sin(t * 38 + ph) * 0.06;
    sy *= 0.94 + 0.03 * Math.sin(t * 22 + ph);
  }

  return finish();

  function finish(): PlantPose {
    const armAngle = isPult(inp.id) ? catapultArmAngle(armPhase, armProgress, t, ph) : 0;
    return {
      x,
      y,
      rot,
      sx,
      sy,
      alpha,
      glow,
      armPhase,
      armProgress,
      armAngle,
      crouch,
      muzzle: clamp01(inp.muzzle),
      beacon,
      jumpLift,
      showPayload,
    };
  }
}
