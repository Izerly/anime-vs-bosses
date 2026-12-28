import type { LocationId } from "../config/levels";

/** Один «этап Выживания» = 2 флага = 10 волн (флаги каждые 5 волн, ТЗ §10.3). */
export const SURVIVAL_STAGE_WAVES = 10;
/** Префикс ключа localStorage; полный ключ — `${SURVIVAL_SAVE_KEY}:${loc}`. */
export const SURVIVAL_SAVE_KEY = "avb_survival_save_v1";

export interface SurvivalCellSave {
  r: number;
  c: number;
  plantId: string | null;
  hp: number;
  armor: number;
  armorMax: number;
  pot: boolean;
  potHp: number;
  lily: boolean;
  lilyHp: number;
  grave: boolean;
  craterT: number;
}

export interface SurvivalSave {
  v: 1;
  loc: LocationId;
  sun: number;
  /** Сколько этапов уже пройдено. */
  stage: number;
  /** Сколько флагов пройдено. */
  flags: number;
  /** Индекс следующей волны (с неё начнётся продолжение). */
  nextWave: number;
  time: number;
  deck: string[];
  mowers: boolean[];
  cells: SurvivalCellSave[];
}

/** Волна (индекс), на которой заканчивается этап `stage` (0-based). */
export function stageBoundaryWave(stage: number): number {
  return (stage + 1) * SURVIVAL_STAGE_WAVES;
}

const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown): boolean => v === true;

/** Строгая проверка распарсенного JSON; возвращает null, если это не сейв Выживания. */
export function parseSurvival(data: unknown, loc: LocationId): SurvivalSave | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.v !== 1 || d.loc !== loc) return null;
  const rawCells = Array.isArray(d.cells) ? d.cells : [];
  const cells: SurvivalCellSave[] = [];
  for (const rc of rawCells) {
    if (!rc || typeof rc !== "object") continue;
    const c = rc as Record<string, unknown>;
    const r = num(c.r, -1);
    const col = num(c.c, -1);
    if (!Number.isInteger(r) || !Number.isInteger(col) || r < 0 || col < 0 || r > 10 || col > 10) continue;
    cells.push({
      r,
      c: col,
      plantId: typeof c.plantId === "string" ? c.plantId : null,
      hp: Math.max(1, num(c.hp, 1)),
      armor: Math.max(0, num(c.armor)),
      armorMax: Math.max(0, num(c.armorMax)),
      pot: bool(c.pot),
      potHp: Math.max(0, num(c.potHp)),
      lily: bool(c.lily),
      lilyHp: Math.max(0, num(c.lilyHp)),
      grave: bool(c.grave),
      craterT: Math.max(0, num(c.craterT)),
    });
  }
  const rawDeck = Array.isArray(d.deck) ? d.deck : [];
  const deck = rawDeck.filter((x): x is string => typeof x === "string");
  const rawMowers = Array.isArray(d.mowers) ? d.mowers : [];
  return {
    v: 1,
    loc,
    sun: Math.max(0, num(d.sun)),
    stage: Math.max(0, Math.floor(num(d.stage))),
    flags: Math.max(0, Math.floor(num(d.flags))),
    nextWave: Math.max(0, Math.floor(num(d.nextWave))),
    time: Math.max(0, num(d.time)),
    deck,
    mowers: rawMowers.map((m) => m === true),
    cells,
  };
}

export function saveSurvival(save: SurvivalSave): void {
  try {
    localStorage.setItem(`${SURVIVAL_SAVE_KEY}:${save.loc}`, JSON.stringify(save));
  } catch {
    // localStorage недоступен — сейв не критичен
  }
}

export function loadSurvival(loc: LocationId): SurvivalSave | null {
  try {
    const raw = localStorage.getItem(`${SURVIVAL_SAVE_KEY}:${loc}`);
    if (!raw) return null;
    return parseSurvival(JSON.parse(raw), loc);
  } catch {
    return null;
  }
}

export function clearSurvival(loc: LocationId): void {
  try {
    localStorage.removeItem(`${SURVIVAL_SAVE_KEY}:${loc}`);
  } catch {
    // ignore
  }
}
