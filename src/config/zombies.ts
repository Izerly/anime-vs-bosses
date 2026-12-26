export interface ZombieDef {
  id: string;
  name: string;
  hp: number;
  armor: number;
  speed: number;
  eatDps: number;
  weight: number;
  minLevel?: number;
  shield?: boolean;
  metal?: boolean;
  water?: boolean;
  smash?: boolean;
  scale?: number;
}

export const ZOMBIES: Record<string, ZombieDef> = {
  boss_basic: { id: "boss_basic", name: "BOSS-зомби", hp: 200, armor: 0, speed: 13, eatDps: 40, weight: 1.0 },
  boss_sushki: { id: "boss_sushki", name: "Зомби с сушками", hp: 200, armor: 370, speed: 13, eatDps: 40, weight: 2.0, minLevel: 2 },
  boss_juice: { id: "boss_juice", name: "Зомби с соком", hp: 200, armor: 0, speed: 13, eatDps: 40, weight: 2.5, minLevel: 4 },
  boss_cola: { id: "boss_cola", name: "Зомби с Кока-Колой", hp: 200, armor: 0, speed: 13, eatDps: 40, weight: 3.0, metal: true, minLevel: 7 },
  boss_headshake: { id: "boss_headshake", name: "Зомби-шейкер", hp: 220, armor: 0, speed: 12, eatDps: 45, weight: 3.5, minLevel: 7 },
  boss_tray_shield: { id: "boss_tray_shield", name: "BOSS с подносом", hp: 200, armor: 500, speed: 12, eatDps: 40, weight: 4.0, shield: true, metal: true, minLevel: 13 },
  boss_bucket_pot: { id: "boss_bucket_pot", name: "BOSS с кастрюлей", hp: 200, armor: 1100, speed: 12, eatDps: 40, weight: 5.0, metal: true, minLevel: 17 },
  boss_garland_flag: { id: "boss_garland_flag", name: "BOSS-знаменосец", hp: 200, armor: 0, speed: 17, eatDps: 40, weight: 1.0 },
  boss_pool_ducky: { id: "boss_pool_ducky", name: "Водный BOSS в уточке", hp: 200, armor: 0, speed: 12, eatDps: 40, weight: 1.5, water: true, minLevel: 21 },
  boss_snow_sled: { id: "boss_snow_sled", name: "BOSS на санях", hp: 350, armor: 0, speed: 26, eatDps: 45, weight: 4.5, minLevel: 26 },
  boss_mini_imp: { id: "boss_mini_imp", name: "Мини-BOSS (имп)", hp: 180, armor: 0, speed: 24, eatDps: 55, weight: 1.5, scale: 0.72 },
  boss_mega_gargantuar: { id: "boss_mega_gargantuar", name: "Мега-BOSS с ёлкой", hp: 3000, armor: 0, speed: 9, eatDps: 200, weight: 14.0, smash: true, scale: 1.45 },
  boss_super_snowmobile: { id: "boss_super_snowmobile", name: "Супер-BOSS на снегоходе", hp: 6000, armor: 0, speed: 8, eatDps: 300, weight: 25.0, smash: true, scale: 1.7 },
};

export const ZOMBIE_ALMANAC: Record<string, string> = {
  boss_basic: "Обычный BOSS-зомби: упитанный, голубоглазый, с сальными каштановыми волосами и худи BOSS. Медленно идёт и грызёт растения.",
  boss_sushki: "На шее и голове — огромные связки золотистых сушек. +370 брони, которая хрустит и рассыпается крошками.",
  boss_juice: "Очень хочет пить. Каждые ~6 секунд отхлёбывает сок через трубочку и лечится.",
  boss_cola: "Трясёт банку колы, открывает её с «ПШШШ!» и делает реактивный рывок вперёд.",
  boss_headshake: "Пухлощёкий шейкер. Каждые ~3,5 секунды бешено трясёт головой и щеками: «бррр-бл-бл-слёп!», сбрасывает замедление и сбивает темп ближайшей тянке.",
  boss_tray_shield: "Держит перед собой новогодний поднос как щит. Блокирует прямые выстрелы, но пробивается катапультами, дымом и спорами.",
  boss_bucket_pot: "На голове блестящая кастрюля, а в ней снежок и мишура. +1100 брони — настоящий танк.",
  boss_garland_flag: "Знаменосец с гирляндой и звездой. Возглавляет большие волны и шагает бодрее остальных.",
  boss_pool_ducky: "Водный BOSS в надувном круге-уточке в колпачке. Плывёт по бассейну с кругами на воде.",
  boss_snow_sled: "Едет на ледяных санках. Колючка ломает сани с одного касания — дальше он идёт пешком.",
  boss_mini_imp: "Крошечный шустрый зимний гремлин в огромном худи MINI BOSS и съехавшем колпаке. Вылетает из мешка Мега-BOSS и грызёт тыл.",
  boss_mega_gargantuar: "Гигант в худи BOSS XL с настоящей наряженной ёлкой наперевес. Расплющивает растение с одного удара, а на половине HP бросает Мини-BOSS.",
  boss_super_snowmobile: "Главный злодей 40-го уровня: огромное худи SUPER BOSS, новогодний снегоход и снежные валуны, которые сбивает Зонтик-тян.",
};
