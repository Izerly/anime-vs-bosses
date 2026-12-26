import { ZOMBIE_TACTICS } from "../config/constants";
import { uniqueZombiesFromLevel, type WaveDef } from "../config/levels";
import { ZOMBIES } from "../config/zombies";

export interface EnemyBriefEntry {
  id: string;
  name: string;
  tactic: string;
}

/** Уникальные враги уровня с короткими тактическими подсказками (панель разведки SeedChooser, ТЗ §10.1). */
export function buildEnemyBrief(waves: readonly WaveDef[]): EnemyBriefEntry[] {
  return uniqueZombiesFromLevel([...waves]).map((id) => ({
    id,
    name: ZOMBIES[id]?.name ?? id,
    tactic: ZOMBIE_TACTICS[id] ?? "",
  }));
}
