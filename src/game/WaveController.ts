import { ZOMBIES } from "../config/zombies";
import { GAME_CONSTANTS } from "../config/constants";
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
  const rem = remainingWaveHp(tracker, zombies);
  const ratio = tracker.initialTotalHp > 0 ? 1 - rem / tracker.initialTotalHp : 1;
  if (tracker.elapsed >= GAME_CONSTANTS.WAVE_MIN_ELAPSED && ratio >= GAME_CONSTANTS.WAVE_EARLY_TRIGGER_DAMAGE) {
    return { trigger: true, reason: "damage" };
  }
  const maxWait = nextWaveIsFlag ? GAME_CONSTANTS.WAVE_MAX_WAIT_FLAG : GAME_CONSTANTS.WAVE_MAX_WAIT_NORMAL;
  if (tracker.elapsed >= maxWait) return { trigger: true, reason: "timeout" };
  return { trigger: false, reason: "none" };
}

export function createTracker(waveIndex: number): ActiveWaveTracker {
  return { waveIndex, elapsed: 0, initialTotalHp: 0, trackedUids: new Set<number>(), triggeredNext: false };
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
