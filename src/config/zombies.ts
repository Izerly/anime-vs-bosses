export interface ZombieDef {
  id: string;
  name: string;
  hp: number;
  armor: number;
  speed: number;
  eatDps: number;
  shield?: boolean;
  metal?: boolean;
  water?: boolean;
  smash?: boolean;
  scale?: number;
}

export const ZOMBIES: Record<string, ZombieDef> = {
  boss_basic: { id: "boss_basic", name: "BOSS-зомби", hp: 200, armor: 0, speed: 13, eatDps: 40 },
  boss_sushki: { id: "boss_sushki", name: "Зомби с сушками", hp: 200, armor: 370, speed: 13, eatDps: 40 },
  boss_juice: { id: "boss_juice", name: "Зомби с соком", hp: 200, armor: 0, speed: 13, eatDps: 40 },
  boss_cola: { id: "boss_cola", name: "Зомби с Кока-Колой", hp: 200, armor: 0, speed: 13, eatDps: 40, metal: true },
  boss_headshake: { id: "boss_headshake", name: "Зомби-шейкер", hp: 220, armor: 0, speed: 12, eatDps: 45 },
  boss_tray_shield: { id: "boss_tray_shield", name: "BOSS с подносом", hp: 200, armor: 500, speed: 12, eatDps: 40, shield: true, metal: true },
  boss_bucket_pot: { id: "boss_bucket_pot", name: "BOSS с кастрюлей", hp: 200, armor: 1100, speed: 12, eatDps: 40, metal: true },
  boss_garland_flag: { id: "boss_garland_flag", name: "BOSS-знаменосец", hp: 200, armor: 0, speed: 17, eatDps: 40 },
  boss_pool_ducky: { id: "boss_pool_ducky", name: "Водный BOSS в уточке", hp: 200, armor: 0, speed: 12, eatDps: 40, water: true },
  boss_snow_sled: { id: "boss_snow_sled", name: "BOSS на санях", hp: 350, armor: 0, speed: 26, eatDps: 45 },
  boss_mega_gargantuar: { id: "boss_mega_gargantuar", name: "Мега-BOSS с ёлкой", hp: 3000, armor: 0, speed: 9, eatDps: 200, smash: true, scale: 1.45 },
  boss_super_snowmobile: { id: "boss_super_snowmobile", name: "Супер-BOSS на снегоходе", hp: 6000, armor: 0, speed: 8, eatDps: 300, smash: true, scale: 1.7 },
};

export const ZOMBIE_ALMANAC: Record<string, string> = {
  boss_basic: "Обычный BOSS-зомби: упитанный, голубоглазый, с сальными каштановыми волосами и худи BOSS. Медленно идёт и грызёт растения.",
  boss_sushki: "На шее и голове — огромные связки золотистых сушек. +370 брони, которая хрустит и рассыпается крошками.",
  boss_juice: "Очень хочет пить. Каждые ~6 секунд отхлёбывает сок через трубочку и лечится.",
  boss_cola: "Трясёт банку колы, открывает её с «ПШШШ!» и делает реактивный рывок вперёд.",
  boss_headshake: "Пухлощёкий шейкер. Каждые ~3,5 секунды бешено трясёт головой и щеками: «бррр-бл-бл-шлёп!», сбрасывает замедление и сбивает темп ближайшей тянке.",
  boss_tray_shield: "Держит перед собой новогодний поднос как щит. Блокирует прямые выстрелы, но пробивается катапультами, дымом и спорами.",
  boss_bucket_pot: "На голове блестящая кастрюля, а в ней снежок и мишура. +1100 брони — настоящий танк.",
  boss_garland_flag: "Знаменосец с гирляндой и звездой. Возглавляет большие волны и шагает бодрее остальных.",
  boss_pool_ducky: "Водный BOSS в надувном круге-уточке в колпачке. Плывёт по бассейну с кругами на воде.",
  boss_snow_sled: "Едет на ледяных санках. Колючка ломает сани с одного касания — дальше он идёт пешком.",
  boss_mega_gargantuar: "Гигант в худи BOSS XL с настоящей наряженной ёлкой наперевес. Расплющивает растение с одного удара.",
  boss_super_snowmobile: "Главный злодей 40-го уровня: огромное худи SUPER BOSS, новогодний снегоход и снежные валуны, которые сбивает Зонтик-тян.",
};
