import { GAME_CONSTANTS } from "./constants";

/** Базовая частота логики PopCap PvZ: 100 тиков в секунду (SexyAppFramework, шаг 10 мс). */
export const PVZ_TICK_HZ = 100;
export const PVZ_TICK_SEC = 1 / PVZ_TICK_HZ;

export const ticksToSec = (ticks: number): number => ticks * PVZ_TICK_SEC;
export const secToTicks = (sec: number): number => Math.round(sec * PVZ_TICK_HZ);

/** Максимальный шаг одного суб-шага симуляции (ТЗ §16.5, п. 2). */
export const MAX_STEP_SEC = 0.025;

/**
 * Сводка таймингов, используемых новыми модулями (RoundFlow, цикл и т.д.).
 * Этап 2 расширит эту таблицу значениями из декомпиляции (docs/PVZ_TIMINGS.md).
 */
export const TIMINGS = {
  loop: {
    maxStepSec: MAX_STEP_SEC,
  },
  wave: {
    earlyTriggerDamage: GAME_CONSTANTS.WAVE_EARLY_TRIGGER_DAMAGE,
    minElapsedSec: GAME_CONSTANTS.WAVE_MIN_ELAPSED,
    maxWaitNormalSec: GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL,
    maxWaitFlagSec: GAME_CONSTANTS.WAVE_MAX_WAIT_FLAG,
    flagBannerSec: GAME_CONSTANTS.FLAG_BANNER_SEC,
  },
  sun: {
    collectFlightSec: GAME_CONSTANTS.SUN_COLLECT_FLIGHT_SEC,
    skyBaseSec: GAME_CONSTANTS.SKY_SUN_BASE_SEC,
    skyStepSec: GAME_CONSTANTS.SKY_SUN_STEP_SEC,
    skyMaxSec: GAME_CONSTANTS.SKY_SUN_MAX_SEC,
  },
  round: {
    introPanRightSec: 0.75,
    introPanLeftSec: 0.9,
    readySec: 0.45,
    setSec: 0.45,
    plantSec: 0.55,
  },
} as const;
