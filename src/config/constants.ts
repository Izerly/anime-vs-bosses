/** Центральные константы PvZ-канона (аналог GameConstants.h из stabledecompile). */
export const GAME_CONSTANTS = {
  USE_PVZ_BUDGET_WAVES: true,
  WAVE_EARLY_TRIGGER_DAMAGE: 0.6, // следующая волна при сносе 60% HP текущей
  WAVE_MIN_ELAPSED: 4.5,
  WAVE_MAX_WAIT_NORMAL: 24,
  WAVE_MAX_WAIT_FLAG: 32,
  FLAG_BANNER_SEC: 2.2,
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

/** Стартовая перезарядка «тяжёлых» карт при входе в уровень (доля от cd). */
export const START_CD_RATIO: Record<string, number> = {
  cherry_bomb: 0.65,
  doom_shroom: 0.65,
  jalapeno: 0.65,
  ice_shroom: 0.65,
  potato_mine: 0.65,
  squash: 0.65,
  wall_nut: 0.65,
  tall_nut: 0.65,
  pumpkin: 0.65,
  gatling_pea: 0.65,
  twin_sunflower: 0.65,
  gloom_shroom: 0.65,
  cattail: 0.65,
  winter_melon: 0.65,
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
