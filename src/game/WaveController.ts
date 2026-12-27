import { ZOMBIES } from "../config/zombies";
import { GAME_CONSTANTS, type WaveTuningSource } from "../config/constants";
import { flagBannerSec, TIMINGS } from "../config/timings";
import {
  LOCATIONS,
  getEnabledRows,
  getMaxSeedSlots,
  type LocationId,
  type WaveDef,
} from "../config/levels";

export { getEnabledRows, getMaxSeedSlots, LOCATIONS, ZOMBIES };

export interface ActiveWaveTracker {
  waveIndex: number;
  elapsed: number;
  initialTotalHp: number;
  trackedUids: Set<number>;
  triggeredNext: boolean;
  /** Порог сноса HP волны для досрочного запуска следующей (ТЗ 0.60; PvZ 0.50–0.65). */
  triggerThreshold: number;
}

export interface WaveTuning {
  source: WaveTuningSource;
  triggerThreshold: number;
  minElapsedSec: number;
  maxWaitNormalSec: number;
  maxWaitFlagSec: number;
  flagBannerSec: number;
}

/** Порог досрочного запуска: число из ТЗ или случайный из диапазона декомпиляции. */
export function rollTriggerThreshold(rng: () => number = Math.random): number {
  if (GAME_CONSTANTS.WAVE_TUNING === "pvz") {
    return (
      GAME_CONSTANTS.WAVE_PVZ_TRIGGER_MIN +
      rng() * (GAME_CONSTANTS.WAVE_PVZ_TRIGGER_MAX - GAME_CONSTANTS.WAVE_PVZ_TRIGGER_MIN)
    );
  }
  return GAME_CONSTANTS.WAVE_EARLY_TRIGGER_DAMAGE;
}

/** Действующие параметры триггера с учётом GAME_CONSTANTS.WAVE_TUNING. */
export function waveTuning(triggerThreshold: number = rollTriggerThreshold()): WaveTuning {
  const pvz = GAME_CONSTANTS.WAVE_TUNING === "pvz";
  return {
    source: GAME_CONSTANTS.WAVE_TUNING,
    triggerThreshold,
    minElapsedSec: pvz ? GAME_CONSTANTS.WAVE_PVZ_MIN_ELAPSED : TIMINGS.wave.minElapsedSec,
    maxWaitNormalSec: TIMINGS.wave.maxWaitNormalSec,
    maxWaitFlagSec: TIMINGS.wave.maxWaitFlagSec,
    flagBannerSec: flagBannerSec(),
  };
}

/** Суммарное «живое» HP зомби волны (hp + броня), гипнотизированные не считаются. */
export function remainingWaveHp(
  tracker: ActiveWaveTracker,
  zombies: { uid: number; hp: number; armor: number; hypno: boolean; state: string }[]
): number {
  let sum = 0;
  for (const z of zombies) {
    if (!tracker.trackedUids.has(z.uid)) continue;
    if (z.hypno) continue;
    if (z.state === "dying" || z.state === "mowed" || z.state === "ash") continue;
    sum += Math.max(0, z.hp) + Math.max(0, z.armor);
  }
  return sum;
}

/** Классический 60%-триггер: пора ли запускать следующую микроволну. */
export function shouldTriggerNextWave(
  tracker: ActiveWaveTracker,
  zombies: { uid: number; hp: number; armor: number; hypno: boolean; state: string }[],
  nextWaveIsFlag: boolean
): { trigger: boolean; reason: "none" | "damage" | "timeout" } {
  if (tracker.triggeredNext) return { trigger: false, reason: "none" };
  const tuning = waveTuning(tracker.triggerThreshold);
  const rem = remainingWaveHp(tracker, zombies);
  const ratio = tracker.initialTotalHp > 0 ? 1 - rem / tracker.initialTotalHp : 1;
  if (tracker.elapsed >= tuning.minElapsedSec && ratio >= tuning.triggerThreshold) {
    return { trigger: true, reason: "damage" };
  }
  const maxWait = nextWaveIsFlag ? tuning.maxWaitFlagSec : tuning.maxWaitNormalSec;
  if (tracker.elapsed >= maxWait) return { trigger: true, reason: "timeout" };
  return { trigger: false, reason: "none" };
}

export function createTracker(waveIndex: number, rng: () => number = Math.random): ActiveWaveTracker {
  return {
    waveIndex,
    elapsed: 0,
    initialTotalHp: 0,
    trackedUids: new Set<number>(),
    triggeredNext: false,
    triggerThreshold: rollTriggerThreshold(rng),
  };
}

/** Проверка: есть ли в уровне хоть один враг данного веса и выше. */
export function levelHasHeavy(waves: WaveDef[], minWeight: number): boolean {
  for (const w of waves) {
    for (const grp of w.groups) {
      if ((ZOMBIES[grp.z]?.weight ?? 1) >= minWeight) return true;
    }
  }
  return false;
}
