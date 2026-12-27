import { GAME_CONSTANTS } from "./constants";

/** Базовая частота логики PopCap PvZ: 100 тиков в секунду (SexyAppFramework, шаг 10 мс). */
export const PVZ_TICK_HZ = 100;
export const PVZ_TICK_SEC = 1 / PVZ_TICK_HZ;

export const ticksToSec = (ticks: number): number => ticks * PVZ_TICK_SEC;
export const secToTicks = (sec: number): number => Math.round(sec * PVZ_TICK_HZ);

/** Максимальный шаг одного суб-шага симуляции (ТЗ §16.5, п. 2). */
export const MAX_STEP_SEC = 0.025;
/** Кламп реального dt кадра в GameEngine.loop (ТЗ §16.5, п. 2). */
export const MAX_RAW_DT_SEC = 0.05;

/**
 * Числа декомпиляции PvZ (локальные копии в pvz_refs).
 * Справочник: в игре действуют числа ТЗ (CLAUDE_MASTER_SPEC_20K), а эти значения
 * используются там, где ТЗ молчит, и как флаги GAME_CONSTANTS.WAVE_TUNING.
 * Полная таблица со ссылками — docs/PVZ_TIMINGS.md.
 */
export const PVZ = {
  tickHz: PVZ_TICK_HZ,
  wave: {
    countdownFirstWaveTicks: 1800, // GameConstants.h: ZOMBIE_COUNTDOWN_FIRST_WAVE
    countdownTicks: 2500, // GameConstants.h: ZOMBIE_COUNTDOWN
    countdownRangeTicks: 600, // GameConstants.h: ZOMBIE_COUNTDOWN_RANGE
    countdownBeforeFlagTicks: 4500, // GameConstants.h: ZOMBIE_COUNTDOWN_BEFORE_FLAG
    countdownBeforeRepickTicks: 5499, // GameConstants.h: ZOMBIE_COUNTDOWN_BEFORE_REPICK
    earlyMinElapsedTicks: 400, // Board.cpp:5471: mZombieCountDownStart - mZombieCountDown > 400
    countdownMinTicks: 200, // Board.cpp:5471: mZombieCountDown > 200
    triggerHealthMin: 0.5, // Board.cpp:5503: RandRangeFloat(0.5f, 0.65f)
    triggerHealthMax: 0.65,
    hugeWaveCountdownTicks: 750, // Board.cpp:5481: mHugeWaveCountDown = 750
    hugeWaveSirenAtTicks: 725, // Board.cpp:5414
    hugeWaveBurstAtTicks: 400, // Board.cpp:5425
  },
  sun: {
    countdownTicks: 425, // GameConstants.h: SUN_COUNTDOWN
    countdownStepTicks: 10, // Board.cpp:5343: mNumSunsFallen * 10
    countdownRangeTicks: 275, // GameConstants.h: SUN_COUNTDOWN_RANGE
    countdownMaxTicks: 950, // GameConstants.h: SUN_COUNTDOWN_MAX
  },
  zombie: {
    velXMin: 0.23, // Zombie.cpp:1148 PickRandomSpeed → RandRangeFloat(0.23f, 0.37f)
    velXMax: 0.37,
    chilledSpeedFactor: 0.4, // Zombie.h: CHILLED_SPEED_FACTOR
    armDropAtHp: 2 / 3, // Zombie.cpp:3790: mBodyHealth < 2 * mBodyMaxHealth / 3
    headDropAtHp: 1 / 3, // Zombie.cpp:3795: mBodyHealth < mBodyMaxHealth / 3
  },
  plant: {
    rechargeFastMs: 750, // Plant.cpp:24-78 gPlantDefs (7.5 с)
    rechargeSlowMs: 3000, // 30 с
    rechargeVerySlowMs: 5000, // 50 с
    sunflowerLaunchTicks: 2500, // Plant.cpp:26: launchRate 2500 → 23.5–25 с (ТЗ задаёт 15 с)
    productionFlashTicks: 100, // Plant.cpp:1017-1020: вспышка за 100 тиков до выдачи солнца
    potatoMineArmTicks: 1500, // Plant.cpp:324: mStateCountdown = 1500 (15 с; ТЗ задаёт 14 с)
    shooterLaunchTicks: 150, // Plant.cpp:25: launchRate 150 → 1.35–1.5 с
    shooterRandTicks: 15, // Plant.cpp:938: mLaunchRate - Sexy::Rand(15)
    catapultLaunchTicks: 300, // Plant.cpp:57: launchRate 300 → 2.85–3.0 с
  },
} as const;

/** Декодирование диапазона mVelX (0.23–0.37) в секунды на клетку (4.7–5.5 с). */
export const secPerCellForVelX = (velX: number): number => {
  const span = PVZ.zombie.velXMax - PVZ.zombie.velXMin;
  const t = Math.max(0, Math.min(1, (velX - PVZ.zombie.velXMin) / span));
  return TIMINGS.zombie.secPerCellSlow - t * (TIMINGS.zombie.secPerCellSlow - TIMINGS.zombie.secPerCellFast);
};

/**
 * px/с для зомби: `speedUnits` — относительная скорость из ZOMBIES (boss_basic = 13),
 * одна клетка шириной `cellW` проходится за `secPerCell` секунд.
 */
export const zombieSpeedPxPerSec = (speedUnits: number, cellW: number, secPerCell: number): number =>
  (speedUnits / TIMINGS.zombie.refSpeedUnits) * (cellW / secPerCell);

/** Время баннера большой волны с учётом источника чисел (ТЗ / декомпиляция). */
export const flagBannerSec = (): number =>
  GAME_CONSTANTS.WAVE_TUNING === "pvz" ? GAME_CONSTANTS.WAVE_PVZ_FLAG_BANNER_SEC : GAME_CONSTANTS.FLAG_BANNER_SEC;

/**
 * Единая таблица таймингов игры. Каждое значение — либо константа ТЗ, либо
 * деталь из декомпиляции PvZ (см. docs/PVZ_TIMINGS.md).
 */
export const TIMINGS = {
  loop: {
    maxStepSec: MAX_STEP_SEC,
    maxRawDtSec: MAX_RAW_DT_SEC,
  },
  wave: {
    earlyTriggerDamage: GAME_CONSTANTS.WAVE_EARLY_TRIGGER_DAMAGE, // ТЗ §9.3: 0.60
    minElapsedSec: GAME_CONSTANTS.WAVE_MIN_ELAPSED, // ТЗ: 4.5 с
    maxWaitNormalSec: GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL, // ТЗ: 24 с
    maxWaitFlagSec: GAME_CONSTANTS.WAVE_MAX_WAIT_FLAG, // ТЗ: 32 с
    flagBannerSec: GAME_CONSTANTS.FLAG_BANNER_SEC, // ТЗ: 2.2 с
    tuning: GAME_CONSTANTS.WAVE_TUNING,
    pvzTriggerMin: GAME_CONSTANTS.WAVE_PVZ_TRIGGER_MIN, // 0.50
    pvzTriggerMax: GAME_CONSTANTS.WAVE_PVZ_TRIGGER_MAX, // 0.65
    pvzMinElapsedSec: GAME_CONSTANTS.WAVE_PVZ_MIN_ELAPSED, // 4.0 с
    pvzFlagBannerSec: GAME_CONSTANTS.WAVE_PVZ_FLAG_BANNER_SEC, // 7.5 с
    pvzHugeWaveSec: ticksToSec(PVZ.wave.hugeWaveCountdownTicks), // 7.5
    pvzSirenAtSec: ticksToSec(PVZ.wave.hugeWaveCountdownTicks - PVZ.wave.hugeWaveSirenAtTicks), // 0.25
    pvzCountdownMinSec: ticksToSec(PVZ.wave.countdownTicks), // 25
    pvzCountdownRangeSec: ticksToSec(PVZ.wave.countdownRangeTicks), // 6
    pvzCountdownBeforeFlagSec: ticksToSec(PVZ.wave.countdownBeforeFlagTicks), // 45
    pvzFirstWaveSec: ticksToSec(PVZ.wave.countdownFirstWaveTicks), // 18
    firstWaveSec: 18, // ТЗ §9.3: разогревочная пауза 18 с
    firstWaveTutorialSec: 14, // ТЗ §9.3: на 1-1 — 14 с
    wavesPerFlag: 10, // ТЗ §9.3
    wavesPerFlagTutorial: 8, // ТЗ §9.3: 8–10 микроволн на первом уровне локации
    budget: {
      baseDifficulty: { yard: 1.0, night: 1.35, pool: 1.75, roof: 2.15 },
      baseStepPerStage: 0.25,
      stepPerWave: 0.32,
      flagMultiplier: 2.15,
      conveyorMultiplier: 1.2,
      gapNormalSec: 1.25,
      gapFlagSec: 0.7,
      firstWaveGapSec: 1.5,
    },
  },
  sun: {
    collectFlightSec: GAME_CONSTANTS.SUN_COLLECT_FLIGHT_SEC, // ТЗ §16.1: 0.42 с
    startSun: 50, // ТЗ §9.4: старт 50 (не 150)
    skyBaseSec: GAME_CONSTANTS.SKY_SUN_BASE_SEC, // ТЗ §11.2: min(9.5, 4.25 + 0.1·n)
    skyStepSec: GAME_CONSTANTS.SKY_SUN_STEP_SEC,
    skyMaxSec: GAME_CONSTANTS.SKY_SUN_MAX_SEC,
    skyValue: 25,
    skyFirstSec: GAME_CONSTANTS.SKY_SUN_BASE_SEC,
    skyLifetimeSec: 14,
    plantLifetimeSec: 12,
    /** Золотое предсвечение перед рождением солнца (ТЗ §4.4: мягкий старт за 0.65 с, пик в последние 0.35 с). */
    glowSec: 0.65,
    glowPulseSec: 0.35,
    blinkSec: 2.2, // мигание перед исчезновением
    jumpGravity: 480, // ТЗ §8.2: гравитация прыжка солнца от подсолнуха
    jumpVy: -180,
    pvzCountdownSec: ticksToSec(PVZ.sun.countdownTicks), // 4.25
    pvzCountdownStepSec: ticksToSec(PVZ.sun.countdownStepTicks), // 0.10
    pvzCountdownRangeSec: ticksToSec(PVZ.sun.countdownRangeTicks), // 2.75
    pvzCountdownMaxSec: ticksToSec(PVZ.sun.countdownMaxTicks), // 9.5
  },
  zombie: {
    eatCycleSec: 0.44, // ТЗ §13.1: цикл укуса
    armDropHpRatio: 0.67, // ТЗ §2.1/§13.4: рука отрывается на ≤67% HP
    dyingSec: 0.78, // ТЗ §13.4: dying 0.78 с
    dyingStepSec: 0.24, // ТЗ §13.4: первые 0.24 с делает шаг и покачивается
    dyingStepPxPerSec: 14, // ТЗ §13.4: z.x -= 14 * dt
    debrisGravity: 760, // ТЗ §13.4: g = 760 px/s²
    debrisBounce: 0.32, // ТЗ §13.4: первый отскок vy = -|vy| * 0.32
    biteRecoil: 0.32, // ТЗ §13.1: recoil растению при укусе
    walkCycleSec: 1.35, // ТЗ §13.1: цикл шага
    gargantuarWalkCycleSec: 2.05, // ТЗ §13.1: цикл шага Мега-BOSS
    swimCycleSec: 1.15, // ТЗ §13.1: цикл плавания
    lurchMin: 0.74, // ТЗ §13.1: модуляция скорости при хромоте
    lurchAmp: 0.52,
    slowFactor: GAME_CONSTANTS.ZOMBIE_SLOW_FACTOR, // ТЗ §14.1: 0.5×
    pvzChilledSpeedFactor: GAME_CONSTANTS.ZOMBIE_CHILLED_SPEED_FACTOR_PVZ, // 0.4× (Zombie.h)
    slowSec: 8, // ТЗ §14.1: снежный горох замедляет на 8 с (было 5)
    freezeSec: 4, // ТЗ §14.1: Ледогриб замораживает на 4 с
    freezeSlowSec: 10, // ТЗ §14.1: после разморозки slow ещё 10 с
    winterMelonSlowSec: 10, // ТЗ §14.1: Ледяной Арбуз замедляет на 10 с (было 2.5)
    butterSec: 3.5, // ТЗ §8.3: масло держится 3.5 с (было 3.0)
    squashJumpSec: 0.45, // ТЗ §4.5: прыжок Кабачка
    secPerCell: 5.1, // ТЗ §2.2: 4.7–5.5 с/клетку, середина
    secPerCellSlow: 5.5,
    secPerCellFast: 4.7,
    refSpeedUnits: 13, // ZOMBIES.boss_basic.speed — эталон 5.1 с/клетку
    refCellW: 114, // клетка двора для калибровки
    velXMin: PVZ.zombie.velXMin, // разброс темпа 0.23–0.37 → 5.5–4.7 с/клетку
    velXMax: PVZ.zombie.velXMax,
  },
  cola: {
    shakeSec: 1.2, // ТЗ §9.2: через 1.2 с взбалтывает банку
    dashSec: 0.85, // ТЗ §2.1/§9.2: рывок
  },
  juice: {
    cycleSec: 6.5, // ТЗ §9.2: каждые ~6.5 с отпивает сок
    healSec: 1.2, // ТЗ §2.1
    healRatio: 0.25, // ТЗ §9.2: +25% HP
  },
  headshake: {
    cycleSec: 3.6, // ТЗ §9.2: раз в 3.6 с
    shakeSec: 0.9, // ТЗ §2.1
    stunSec: 1, // ТЗ §9.2: оглушение на 1 с
  },
  snowmobile: {
    boulderSec: 3.5, // ТЗ §2.1: снежные валуны каждые 3.5 с
  },
  gargantuar: {
    impThrowHpRatio: GAME_CONSTANTS.GARGANTUAR_THROWS_IMP_AT, // 0.5
    impPauseSec: 0.65, // ТЗ §13.4
    impFlightSec: 0.72, // ТЗ §13.4
    impGravity: 1100, // ТЗ §13.4
    smashSec: 0.45, // ТЗ §8.4
  },
  plants: {
    shooterIntervalSec: 1.4, // ТЗ §14.1: стрелки раз в 1.4 с
    shooterWindupSec: 0.12, // ТЗ §8.3: замах
    repeaterShotGapSec: 0.14, // ТЗ §13.2: повторный выстрел
    gatlingShotGapSec: 0.1, // ТЗ §13.2: гатлинг 4×0.10 с
    catapultIntervalSec: 2.9, // ТЗ §14.1: катапульта раз в 2.9 с
    catapultWindupSec: 0.24, // ТЗ §8.3: отмашка
    catapultWindupMaxSec: 0.26,
    catapultThrowSec: 0.07, // ТЗ §2.1: бросок 0.07 с
    catapultSpringSec: 0.21, // ТЗ §2.1: пружина 0.21–0.22 с
    catapultSpringMaxSec: 0.22,
    sunflowerFirstSec: 6, // ТЗ §14.1: первый цикл 6–7 с
    sunflowerFirstMaxSec: 7,
    sunflowerIntervalSec: 15, // ТЗ §14.1: раз в 15 с
    sunflowerSun: 25,
    potatoMineArmSec: 14, // ТЗ §14.1: взводится 14 с (было 12)
    chomperBiteSec: 0.22, // ТЗ §4.5: кадр укуса
    chomperChewSec: 20, // ТЗ §4.5/§14.1: пережёвывает 20 с (было 18)
    chomperGiantChewSec: 2.5, // ТЗ §4.5: откат после укуса гиганта (было 2)
    chomperGiantDmg: 400, // ТЗ §14.1
    graveBusterSec: 3.5, // ТЗ §4.5/§14.1
    coffeeWakeSec: 0.8, // ТЗ §4.5
    magnetPullSec: 0.45, // ТЗ §4.5
    magnetCdSec: 12, // ТЗ §4.5/§14.1
    bloverFogSec: 20, // ТЗ §14.1: 15–20 с (было 6)
    marigoldMinSec: 18, // ТЗ §14.1: 18–24 с (было 8)
    marigoldMaxSec: 24,
    marigoldSec: 20,
    instantFuseSec: 0.95, // ТЗ §14.1: Вишня
    jalapenoFuseSec: 0.6, // ТЗ §14.1: Перец
    sunShroomGrowSec: 120, // ТЗ §14.1: Солнцегриб растёт после ~2 минут (малые +15 → +25)
    tangleKelpSec: 1.4, // ТЗ §14.1: утягивает зомби под воду за 1.4 с
    squashWindupSec: 0.18, // Этап 4: «настораживание» Кабачка перед прыжком
    landingPopSec: 0.18, // Этап 4: «плюх» при посадке (dampedSpring)
    muzzleFlashSec: 0.06, // ТЗ §13.2: вспышка дула
    magnetArmorFlySec: 0.45, // ТЗ §4.5: металл летит к Магниту
    butterSplashSec: 0.3,
  },
  defense: {
    garlicHp: 400, // ТЗ §14.1: чеснок 400 HP
    potHp: 300, // ТЗ §14.2: горшок доедается за ~7 с
    lilyHp: 300, // ТЗ §14.2: кувшинка
    craterSec: GAME_CONSTANTS.DOOM_LEAVES_CRATER_SEC, // ТЗ: кратер 90 с
  },
  progression: {
    startSun: 50, // ТЗ §9.4: старт 50 солнца
    startCdRatio: 0.65, // ТЗ §9.4: slot.cd = def.cd * 0.65
    slotBase: 6,
    slotMax: 9,
    slotStep: 10, // 6 (1–10), 7 (11–20), 8 (21–30), 9 (31–40)
    rowsTutorialLevel1: [2], // ТЗ §9.1
    rowsTutorialLevels23: [1, 2, 3],
  },
  round: {
    introPanRightSec: 0.75,
    introPanLeftSec: 0.9,
    readySec: 0.45,
    setSec: 0.45,
    plantSec: 0.55,
  },
} as const;
