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
}

const g = (z: string, n: number, row?: number, gap = 1.3): WaveGroup => ({ z, n, row, gap });
const pick = <T>(arr: T[], idx: number): T => arr[idx % arr.length];

function buildWaves(levelId: number, loc: LocationId): WaveDef[] {
  const stageIdx = (levelId - 1) % 10;
  const waves: WaveDef[] = [];
  const isPool = loc === "pool";
  const rows = isPool ? 6 : 5;
  const rowLand = (k: number) => (k * 2 + stageIdx) % rows;
  const rowWater = (k: number) => (k % 2 === 0 ? 2 : 3);
  const specials = [
    "boss_basic",
    "boss_sushki",
    "boss_juice",
    "boss_tray_shield",
    "boss_headshake",
    "boss_cola",
    "boss_bucket_pot",
    "boss_snow_sled",
  ];
  const poolSpecials = [
    "boss_basic",
    "boss_sushki",
    "boss_juice",
    "boss_tray_shield",
    "boss_headshake",
    "boss_pool_ducky",
    "boss_bucket_pot",
    "boss_snow_sled",
  ];

  const isConveyor = stageIdx === 9;
  const waveCount = isConveyor ? 5 : 3 + (stageIdx >= 5 ? 1 : 0);
  const startT = 16;

  for (let i = 0; i < waveCount; i++) {
    const t = startT + i * (isConveyor ? 24 : 22);
    const groups: WaveGroup[] = [];
    const scale = 1 + stageIdx * 0.25 + i * 0.35 + levelId * 0.03;
    const isFlag = i === waveCount - 1;

    groups.push(g("boss_basic", Math.max(1, Math.round(scale * (isFlag ? 2 : 1))), rowLand(i)));
    if (stageIdx >= 1) groups.push(g("boss_sushki", Math.max(1, Math.round(scale * 0.6)), rowLand(i + 1)));
    if (stageIdx >= 3) groups.push(g("boss_juice", 1 + (i > 1 ? 1 : 0), rowLand(i + 2)));
    if (stageIdx >= 4) {
      groups.push(
        g(
          pick(isPool ? poolSpecials : specials, 3 + i),
          1 + (stageIdx >= 7 ? 1 : 0),
          isPool && i % 2 === 1 ? rowWater(i) : rowLand(i + 3)
        )
      );
    }
    if (stageIdx >= 6) {
      groups.push(
        g(isPool ? "boss_pool_ducky" : "boss_cola", 1 + (isFlag ? 1 : 0), isPool ? rowWater(i) : rowLand(i + 4))
      );
    }
    if (stageIdx >= 7 || (loc === "roof" && stageIdx >= 5)) {
      groups.push(g("boss_headshake", 1 + (isFlag ? 1 : 0), rowLand(i + 2)));
    }
    if ((loc === "night" && stageIdx >= 5) || (loc === "pool" && stageIdx >= 4) || loc === "roof") {
      groups.push(g("boss_snow_sled", 1, rowLand(i)));
    }
    if (stageIdx >= 8 || loc === "roof") {
      groups.push(g("boss_bucket_pot", 1, rowLand(i + 1)));
    }
    if (isFlag) {
      groups.push(g("boss_garland_flag", 1, rowLand(0)));
      if (isPool) groups.push(g("boss_pool_ducky", 2, rowWater(i)));
      if (levelId === 30) groups.push(g("boss_mega_gargantuar", 1, rowLand(2)));
      if (levelId === 40) groups.push(g("boss_super_snowmobile", 1, 2));
    }
    waves.push({ t, groups, flag: isFlag });
  }
  return waves;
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
  LEVELS.push({
    id,
    loc,
    title: TITLES[loc][idx],
    sun: loc === "night" ? 50 : 150,
    conveyor,
    fog: loc === "pool" && idx >= 5 && idx <= 8,
    minigame,
    waves: buildWaves(id, loc),
    reward: REWARDS[id] ?? [],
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
