export type WaveTuningSource = "spec" | "pvz";

/**
 * Центральные константы PvZ-канона (аналог GameConstants.h из stabledecompile).
 * При расхождении ТЗ (CLAUDE_MASTER_SPEC_20K) и декомпиляции играются числа ТЗ;
 * числа декомпиляции лежат рядом как справочник и переключаются флагами ниже.
 */
export const GAME_CONSTANTS = {
  USE_PVZ_BUDGET_WAVES: true,
  WAVE_EARLY_TRIGGER_DAMAGE: 0.6, // ТЗ §9.3: следующая волна при сносе 60% HP текущей
  WAVE_MIN_ELAPSED: 4.5, // ТЗ §9.3 (декомпиляция Board.cpp:5471 → 400 тиков = 4.0 с)
  WAVE_MAX_WAIT_NORMAL: 24, // ТЗ §9.3
  WAVE_MAX_WAIT_FLAG: 32, // ТЗ §9.3
  FLAG_BANNER_SEC: 2.2, // ТЗ §9.3 (декомпиляция Board.cpp:5481 → 750 тиков = 7.5 с)
  /** Источник чисел волнового контроллера: "spec" — ТЗ, "pvz" — декомпиляция. */
  WAVE_TUNING: "spec" as WaveTuningSource,
  WAVE_PVZ_TRIGGER_MIN: 0.5, // Board.cpp:5503 RandRangeFloat(0.5f, 0.65f)
  WAVE_PVZ_TRIGGER_MAX: 0.65,
  WAVE_PVZ_MIN_ELAPSED: 4.0, // Board.cpp:5471: > 400 тиков
  WAVE_PVZ_FLAG_BANNER_SEC: 7.5, // Board.cpp:5481: mHugeWaveCountDown = 750
  ZOMBIE_SLOW_FACTOR: 0.5, // ТЗ §14.1: замедление вдвое
  ZOMBIE_CHILLED_SPEED_FACTOR_PVZ: 0.4, // Zombie.h: CHILLED_SPEED_FACTOR (декомпиляция)
  PROGRESSIVE_ROWS_TUTORIAL: true, // 1-1: [2], 1-2..1-3: [1,2,3], далее все
  PROGRESSIVE_SEED_SLOTS: true, // 6 -> 7 -> 8 -> 9
  ROOF_HAS_MOWERS: false,
  DOOM_LEAVES_CRATER_SEC: 90,
  FIRE_PEA_THAWS_SLOW: true,
  FIRE_PEA_SPLASH_RATIO: 0.35,
  MELON_SPLASH_RATIO: 0.5,
  GARGANTUAR_THROWS_IMP_AT: 0.5,
  SUN_COLLECT_FLIGHT_SEC: 0.42,
  INTRO_PAN_DURATION_SEC: 0.85,
  SKY_SUN_BASE_SEC: 4.25,
  SKY_SUN_STEP_SEC: 0.1,
  SKY_SUN_MAX_SEC: 9.5,
  MAX_PARTICLES: 280,
} as const;

/** Доля от cd, с которой «тяжёлые» карты стартуют уровень (ТЗ §9.4). */
export const START_CD_PVZ_RATIO = 0.65;

/** Стартовая перезарядка «тяжёлых» карт при входе в уровень (доля от cd). */
export const START_CD_RATIO: Record<string, number> = {
  cherry_bomb: START_CD_PVZ_RATIO,
  doom_shroom: START_CD_PVZ_RATIO,
  jalapeno: START_CD_PVZ_RATIO,
  ice_shroom: START_CD_PVZ_RATIO,
  potato_mine: START_CD_PVZ_RATIO,
  squash: START_CD_PVZ_RATIO,
  wall_nut: START_CD_PVZ_RATIO,
  tall_nut: START_CD_PVZ_RATIO,
  pumpkin: START_CD_PVZ_RATIO,
  gatling_pea: START_CD_PVZ_RATIO,
  twin_sunflower: START_CD_PVZ_RATIO,
  gloom_shroom: START_CD_PVZ_RATIO,
  cattail: START_CD_PVZ_RATIO,
  winter_melon: START_CD_PVZ_RATIO,
};

/** Тактические подсказки по врагам для экрана выбора колоды. */
export const ZOMBIE_TACTICS: Record<string, string> = {
  boss_basic: "Обычный. 10 горошин — и порядок.",
  boss_garland_flag: "Знаменосец: быстрый, ведёт флаговую волну.",
  boss_sushki: "Сушки-броня +370! Нужен плотный огонь или Пёс.",
  boss_juice: "Пьёт сок и лечится! Бей непрерывно.",
  boss_cola: "Рывок «ПШШШ!» — ставь Орех, Мину или Магнит.",
  boss_headshake: "Трясёт щеками: сбрасывает лёд и глушит тянок.",
  boss_tray_shield: "Щит! Нужен дым, катапульта или Магнит.",
  boss_bucket_pot: "1100 брони! Пёс или Магнит-тян.",
  boss_pool_ducky: "Плывёт по бассейну в уточке.",
  boss_snow_sled: "Сани! Снеси Колючкой-тян, оставят лёд.",
  boss_mini_imp: "Мини-BOSS! Быстрый, грызёт тыл.",
  boss_mega_gargantuar: "ОПАСНОСТЬ! Расплющивает и бросает Мини-BOSS.",
  boss_super_snowmobile: "ФИНАЛЬНЫЙ БОСС! Бери Зонтик-Лист-тян!",
};
