import { ZOMBIES } from "./zombies";
import { GAME_CONSTANTS } from "./constants";
import { TIMINGS } from "./timings";

const WAVE_T = TIMINGS.wave;
const BUDGET = TIMINGS.wave.budget;
const PROG = TIMINGS.progression;

export type LocationId = "yard" | "night" | "pool" | "roof";

export interface LocationDef {
  id: LocationId;
  name: string;
  rows: number;
  bg: string;
  waterRows: number[];
  night: boolean;
}

export const LOCATIONS: Record<LocationId, LocationDef> = {
  yard: { id: "yard", name: "Заснеженный Двор", rows: 5, bg: "stage_yard_day", waterRows: [], night: false },
  night: { id: "night", name: "Зимняя Ночь под Ёлкой", rows: 5, bg: "stage_yard_night", waterRows: [], night: true },
  pool: { id: "pool", name: "Морозный Бассейн", rows: 6, bg: "stage_pool", waterRows: [2, 3], night: false },
  roof: { id: "roof", name: "Заснеженная Крыша", rows: 5, bg: "stage_roof", waterRows: [], night: false },
};

export interface WaveGroup {
  z: string;
  n: number;
  row?: number;
  gap?: number;
}

export interface WaveDef {
  t: number;
  groups: WaveGroup[];
  flag: boolean;
}

export interface LevelDef {
  id: number;
  loc: LocationId;
  title: string;
  sun: number;
  conveyor: boolean;
  fog: boolean;
  minigame?: "bowling" | "whack" | "conveyor" | "artillery";
  waves: WaveDef[];
  reward: string[];
  enabledRows: number[];
  maxSlots: number;
  flagCount: number;
}

const g = (z: string, n: number, row?: number, gap = 1.3): WaveGroup => ({ z, n, row, gap });
const pick = <T>(arr: T[], idx: number): T => arr[idx % arr.length];

function buildWaves(levelId: number, loc: LocationId): WaveDef[] {
  const stageIdx = (levelId - 1) % 10;
  const isConveyor = stageIdx === 9;
  const flagCount = stageIdx === 0 ? 1 : stageIdx <= 3 ? 1 : stageIdx <= 7 ? 2 : 3;
  const wavesPerFlag = stageIdx === 0 ? WAVE_T.wavesPerFlagTutorial : WAVE_T.wavesPerFlag;
  const totalWaves = flagCount * wavesPerFlag;
  const allowedRows = getEnabledRows(levelId, loc);
  const waterRows = LOCATIONS[loc].waterRows;
  const landRows = allowedRows.filter((r) => !waterRows.includes(r));
  const rowsTotal = LOCATIONS[loc].rows;

  const pool: string[] = ["boss_basic"];
  for (const def of Object.values(ZOMBIES)) {
    if (def.id === "boss_basic" || def.id === "boss_garland_flag" || def.smash || def.id === "boss_mini_imp") continue;
    if ((def.minLevel ?? 1) <= levelId) pool.push(def.id);
  }

  const locMult = BUDGET.baseDifficulty[loc];
  const firstWaveT = stageIdx === 0 ? WAVE_T.firstWaveTutorialSec : WAVE_T.firstWaveSec;
  const result: WaveDef[] = [];

  for (let w = 0; w < totalWaves; w++) {
    const isFlag = (w + 1) % wavesPerFlag === 0;
    const isFinalFlag = w === totalWaves - 1;
    const waveNum = w + 1;
    const baseBudget = (1.0 + stageIdx * BUDGET.baseStepPerStage + waveNum * BUDGET.stepPerWave) * locMult;
    let budget = Math.max(
      1,
      Math.round((isFlag ? baseBudget * BUDGET.flagMultiplier : baseBudget) * (isConveyor ? BUDGET.conveyorMultiplier : 1.0))
    );
    const groups: WaveGroup[] = [];

    if (w === 0) {
      groups.push({ z: "boss_basic", n: 1, row: allowedRows[Math.floor(allowedRows.length / 2)], gap: BUDGET.firstWaveGapSec });
      result.push({ t: firstWaveT, groups, flag: false });
      continue;
    }

    if (isFlag) {
      groups.push({ z: "boss_garland_flag", n: 1, row: landRows[w % landRows.length], gap: 1.0 });
      budget = Math.max(1, budget - 1);
    }

    const early = w < 3; // первые микроволны — без танков, саней и щитов
    let guard = 0;
    while (budget >= 1 && guard < 40) {
      guard++;
      const candidates = pool.filter((id) => {
        const zdef = ZOMBIES[id];
        if (early && (zdef.weight > 2.5 || zdef.shield || zdef.id === "boss_snow_sled")) return false;
        if (w < 5 && (zdef.id === "boss_bucket_pot" || zdef.id === "boss_snow_sled")) return false;
        return zdef.weight <= budget + 0.49;
      });
      const pickId = candidates.length ? candidates[(guard * 7 + w * 3 + levelId) % candidates.length] : "boss_basic";
      const def = ZOMBIES[pickId];
      let targetRow: number;
      if (def.water && waterRows.length) {
        targetRow = waterRows[(w + guard) % waterRows.length];
      } else {
        targetRow = allowedRows[(w * 2 + guard) % allowedRows.length];
      }
      targetRow = Math.max(0, Math.min(rowsTotal - 1, targetRow));
      groups.push({ z: pickId, n: 1, row: targetRow, gap: isFlag ? BUDGET.gapFlagSec : BUDGET.gapNormalSec });
      budget -= def.weight;
    }

    if (isFinalFlag && levelId === 30) groups.push({ z: "boss_mega_gargantuar", n: 1, row: landRows[0], gap: 1.0 });
    if (isFinalFlag && levelId === 40) groups.push({ z: "boss_super_snowmobile", n: 1, row: 2, gap: 1.0 });
    if (isConveyor && isFinalFlag) {
      groups.push({ z: "boss_snow_sled", n: 1, row: landRows[1 % landRows.length], gap: 1.0 });
      groups.push({ z: "boss_bucket_pot", n: 1, row: landRows[2 % landRows.length], gap: 1.0 });
    }

    result.push({ t: firstWaveT + w * 18, groups, flag: isFlag });
  }
  return result;
}

export function getEnabledRows(levelId: number, loc: LocationId): number[] {
  const total = LOCATIONS[loc].rows;
  if (levelId >= 41 || !GAME_CONSTANTS.PROGRESSIVE_ROWS_TUTORIAL) return Array.from({ length: total }, (_, i) => i);
  if (loc === "yard") {
    if (levelId === 1) return [...PROG.rowsTutorialLevel1];
    if (levelId === 2 || levelId === 3) return [...PROG.rowsTutorialLevels23];
  }
  return Array.from({ length: total }, (_, i) => i);
}

export function getMaxSeedSlots(levelId: number, allOpen: boolean, boughtSlots = 0): number {
  if (allOpen || levelId >= 41 || !GAME_CONSTANTS.PROGRESSIVE_SEED_SLOTS) return PROG.slotMax;
  const base = Math.min(PROG.slotMax, PROG.slotBase + Math.floor(Math.max(0, levelId - 1) / PROG.slotStep));
  return Math.min(PROG.slotMax, Math.max(base, PROG.slotBase + Math.min(3, boughtSlots)));
}

export function uniqueZombiesFromLevel(level: WaveDef[]): string[] {
  const set = new Set<string>();
  for (const w of level) for (const grp of w.groups) set.add(grp.z);
  return [...set];
}

const REWARDS: Record<number, string[]> = {
  2: ["wall_nut"],
  3: ["potato_mine"],
  4: ["cherry_bomb"],
  5: ["snow_pea"],
  6: ["meme_dog"],
  7: ["repeater"],
  11: ["puff_shroom"],
  12: ["sun_shroom"],
  13: ["grave_buster"],
  14: ["fume_shroom"],
  15: ["blover"],
  16: ["hypno_shroom"],
  17: ["scaredy_shroom"],
  18: ["ice_shroom"],
  19: ["doom_shroom", "twin_sunflower"],
  20: ["gloom_shroom", "lily_pad"],
  21: ["squash"],
  22: ["threepeater"],
  23: ["tangle_kelp"],
  24: ["jalapeno"],
  25: ["cactus"],
  26: ["torchwood"],
  27: ["tall_nut"],
  28: ["sea_shroom", "pumpkin"],
  29: ["split_pea", "spikeweed"],
  30: ["plantern", "flower_pot", "gatling_pea"],
  31: ["cabbage_pult"],
  32: ["magnet_shroom"],
  33: ["kernel_pult"],
  34: ["coffee_bean"],
  35: ["garlic"],
  36: ["starfruit"],
  37: ["umbrella_leaf"],
  38: ["marigold"],
  39: ["melon_pult"],
  40: ["cattail", "winter_melon"],
};

const TITLES: Record<LocationId, string[]> = {
  yard: [
    "Первый снег",
    "Ореховая стена",
    "Картофельные сюрпризы",
    "Вишнёвый переполох",
    "Боулинг с Орехами-тян",
    "Пёс выходит на охоту",
    "Двойной залп",
    "Морозные гости",
    "Ночь на носу",
    "Конвейер: Двор",
  ],
  night: [
    "Ёлка зажигает огни",
    "Солнцегриб-копилка",
    "Сугробы-надгробия",
    "Дымовая завеса",
    "Разбей подарки!",
    "Гипноз-вечеринка",
    "Трус не играет в грядки",
    "Ледяная волна",
    "Судный день",
    "Конвейер: Ночь",
  ],
  pool: [
    "Первый заплыв",
    "Кабачок-невидимка",
    "Тройной залп",
    "Водоросли-обнимашки",
    "Перечный шторм",
    "Кактус-ковбой",
    "Факел у воды",
    "Высокая защита",
    "Морской гриб",
    "Конвейер: Бассейн",
  ],
  roof: [
    "Крыша зовёт",
    "Капустный обстрел",
    "Магнитные шалости",
    "Кукуруза и масло",
    "Бомбардировка",
    "Кофе-брейк",
    "Чесночный переполох",
    "Зонтик от снега",
    "Календула-модница",
    "ГРАНД-ФИНАЛ: Супер-BOSS",
  ],
};

export const LEVELS: LevelDef[] = [];
const LOC_ORDER: LocationId[] = ["yard", "night", "pool", "roof"];

for (let id = 1; id <= 40; id++) {
  const loc = LOC_ORDER[Math.floor((id - 1) / 10)];
  const idx = (id - 1) % 10;
  const conveyor = idx === 9;
  let minigame: LevelDef["minigame"];
  if (id === 5) minigame = "bowling";
  if (id === 15) minigame = "whack";
  if (id === 25) minigame = "conveyor";
  if (id === 35) minigame = "artillery";
  if (conveyor) minigame = "conveyor";
  const waves = buildWaves(id, loc);
  LEVELS.push({
    id,
    loc,
    title: TITLES[loc][idx],
    sun: TIMINGS.sun.startSun,
    conveyor,
    fog: loc === "pool" && idx >= 5 && idx <= 8,
    minigame,
    waves,
    reward: REWARDS[id] ?? [],
    enabledRows: getEnabledRows(id, loc),
    maxSlots: getMaxSeedSlots(id, false, 0),
    flagCount: waves.filter((w) => w.flag).length,
  });
}

export function buildSurvival(loc: LocationId = "pool"): LevelDef {
  const waves: WaveDef[] = [];
  const isPool = loc === "pool";
  const rows = LOCATIONS[loc].rows;
  const landPool = [
    "boss_basic",
    "boss_sushki",
    "boss_juice",
    "boss_tray_shield",
    "boss_headshake",
    "boss_cola",
    "boss_bucket_pot",
    "boss_snow_sled",
  ];
  for (let i = 0; i < 80; i++) {
    const scale = 1 + i * 0.18;
    const isFlag = i % 5 === 4;
    const groups: WaveGroup[] = [
      g("boss_basic", Math.round(scale), (i * 2) % rows),
      g("boss_sushki", Math.max(1, Math.round(scale * 0.6)), (i * 2 + 1) % rows),
    ];
    if (i >= 2) groups.push(g(pick(landPool, i + 3), Math.max(1, Math.round(scale * 0.35)), (i + 3) % rows));
    if (isPool && i >= 1) groups.push(g("boss_pool_ducky", 1 + Math.floor(i / 4), i % 2 === 0 ? 2 : 3));
    if (i >= 4) groups.push(g("boss_headshake", 1 + (i % 3 === 0 ? 1 : 0), (i + 2) % rows));
    if (i >= 6) groups.push(g("boss_bucket_pot", 1 + Math.floor(i / 10), (i + 4) % rows));
    if (isFlag) groups.push(g("boss_garland_flag", 1, 0));
    if (i % 10 === 9) groups.push(g("boss_mega_gargantuar", 1 + Math.floor(i / 20), Math.min(2, rows - 1)));
    waves.push({ t: 16 + i * 18, groups, flag: isFlag });
  }
  return {
    id: 41,
    loc,
    title: `Выживание: ${LOCATIONS[loc].name}`,
    sun: 250,
    conveyor: false,
    fog: false,
    waves,
    reward: [],
    enabledRows: Array.from({ length: rows }, (_, i) => i),
    maxSlots: 9,
    flagCount: waves.filter((w) => w.flag).length,
  };
}

export const SURVIVAL_LEVEL = buildSurvival("pool");
const BASE_UNLOCKED = ["sunflower", "peashooter", "meme_dog"];

export function getUnlockedPlants(levelId: number): string[] {
  const set = new Set<string>(BASE_UNLOCKED);
  for (let i = 1; i < levelId; i++) {
    for (const r of LEVELS[i - 1].reward) set.add(r);
  }
  return [...set];
}
