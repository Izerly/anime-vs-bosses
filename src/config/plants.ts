export type PlantKind =
  | "shooter"
  | "sun"
  | "instant"
  | "wall"
  | "mine"
  | "chomper"
  | "fume"
  | "lily"
  | "squash"
  | "kelp"
  | "spike"
  | "torch"
  | "plantern"
  | "blover"
  | "pumpkin"
  | "pot"
  | "lobbed"
  | "magnet"
  | "coffee"
  | "garlic"
  | "umbrella"
  | "marigold"
  | "upgrade";

export interface PlantDef {
  id: string;
  name: string;
  cost: number;
  cd: number;
  hp: number;
  kind: PlantKind;
  dmg?: number;
  interval?: number;
  sun?: number;
  shots?: number;
  area?: number;
  freeze?: number;
  mushroom?: boolean;
  water?: boolean;
  upgradeOf?: string;
  /** Время пережёвывания для chomper-класса (Пёс — 20 с). */
  chewSec?: number;
  note?: string;
}

export const PLANTS: Record<string, PlantDef> = {
  peashooter: { id: "peashooter", name: "Горохострел-тян", cost: 100, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4 },
  sunflower: { id: "sunflower", name: "Подсолнух-тян", cost: 50, cd: 7.5, hp: 300, kind: "sun", interval: 15, sun: 25 },
  cherry_bomb: { id: "cherry_bomb", name: "Вишня-близняшки", cost: 150, cd: 50, hp: 300, kind: "instant", dmg: 1800, area: 1 },
  wall_nut: { id: "wall_nut", name: "Стена-Орех-тян", cost: 50, cd: 30, hp: 4000, kind: "wall" },
  potato_mine: { id: "potato_mine", name: "Картофельная Мина-тян", cost: 25, cd: 30, hp: 300, kind: "mine", dmg: 1800 },
  snow_pea: { id: "snow_pea", name: "Снежный Горохострел-тян", cost: 175, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, note: "slow" },
  meme_dog: { id: "meme_dog", name: "Чёрный Пёс", cost: 150, cd: 7.5, hp: 400, kind: "chomper", dmg: 400, chewSec: 20 },
  repeater: { id: "repeater", name: "Двойной Горохострел-тян", cost: 200, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, shots: 2 },
  puff_shroom: { id: "puff_shroom", name: "Спорогриб-тян", cost: 0, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, mushroom: true },
  sun_shroom: { id: "sun_shroom", name: "Солнцегриб-тян", cost: 25, cd: 7.5, hp: 300, kind: "sun", interval: 15, sun: 15, mushroom: true },
  fume_shroom: { id: "fume_shroom", name: "Дымогриб-тян", cost: 75, cd: 7.5, hp: 300, kind: "fume", dmg: 20, interval: 1.5, mushroom: true },
  grave_buster: { id: "grave_buster", name: "Могилоед-тян", cost: 75, cd: 7.5, hp: 300, kind: "instant", mushroom: true },
  hypno_shroom: { id: "hypno_shroom", name: "Гипногриб-тян", cost: 75, cd: 30, hp: 300, kind: "instant", mushroom: true },
  scaredy_shroom: { id: "scaredy_shroom", name: "Трусогриб-тян", cost: 25, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.5, mushroom: true, note: "scared" },
  ice_shroom: { id: "ice_shroom", name: "Ледогриб-тян", cost: 75, cd: 50, hp: 300, kind: "instant", mushroom: true, freeze: 4 },
  doom_shroom: { id: "doom_shroom", name: "Судьбогриб-тян", cost: 125, cd: 50, hp: 300, kind: "instant", dmg: 1800, area: 2, mushroom: true },
  lily_pad: { id: "lily_pad", name: "Кувшинка", cost: 25, cd: 7.5, hp: 300, kind: "lily", water: true },
  squash: { id: "squash", name: "Кабачок-тян", cost: 50, cd: 30, hp: 300, kind: "squash", dmg: 1800 },
  threepeater: { id: "threepeater", name: "Трёхстрел-тян", cost: 325, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, note: "three" },
  tangle_kelp: { id: "tangle_kelp", name: "Водоросль-тян", cost: 25, cd: 30, hp: 300, kind: "kelp", water: true },
  jalapeno: { id: "jalapeno", name: "Острый Перец-тян", cost: 125, cd: 50, hp: 300, kind: "instant", dmg: 1800, note: "row" },
  spikeweed: { id: "spikeweed", name: "Колючка-тян", cost: 100, cd: 7.5, hp: 300, kind: "spike", dmg: 20, interval: 1 },
  torchwood: { id: "torchwood", name: "Пень-Факел-тян", cost: 175, cd: 7.5, hp: 300, kind: "torch" },
  tall_nut: { id: "tall_nut", name: "Высокий Орех-тян", cost: 125, cd: 30, hp: 8000, kind: "wall", note: "noJump" },
  sea_shroom: { id: "sea_shroom", name: "Морской Гриб-тян", cost: 0, cd: 30, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, mushroom: true, water: true, note: "range3" },
  plantern: { id: "plantern", name: "Фонарь-тян", cost: 25, cd: 30, hp: 300, kind: "plantern" },
  cactus: { id: "cactus", name: "Кактус-тян", cost: 125, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4 },
  blover: { id: "blover", name: "Клевер-тян", cost: 100, cd: 7.5, hp: 300, kind: "blover" },
  split_pea: { id: "split_pea", name: "Разделённый Горохострел-тян", cost: 125, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, note: "split" },
  starfruit: { id: "starfruit", name: "Звёздочка-тян", cost: 125, cd: 7.5, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, note: "star" },
  pumpkin: { id: "pumpkin", name: "Тыква-броня", cost: 125, cd: 30, hp: 4000, kind: "pumpkin" },
  flower_pot: { id: "flower_pot", name: "Цветочный Горшок", cost: 25, cd: 7.5, hp: 300, kind: "pot" },
  cabbage_pult: { id: "cabbage_pult", name: "Капуста-Катапульта-тян", cost: 100, cd: 7.5, hp: 300, kind: "lobbed", dmg: 40, interval: 2.9 },
  magnet_shroom: { id: "magnet_shroom", name: "Магнит-тян", cost: 100, cd: 7.5, hp: 300, kind: "magnet", mushroom: true },
  kernel_pult: { id: "kernel_pult", name: "Кукуруза-Катапульта-тян", cost: 100, cd: 7.5, hp: 300, kind: "lobbed", dmg: 20, interval: 2.9, note: "butter" },
  coffee_bean: { id: "coffee_bean", name: "Кофе-Боб-тян", cost: 75, cd: 7.5, hp: 300, kind: "coffee" },
  garlic: { id: "garlic", name: "Чеснок-тян", cost: 50, cd: 7.5, hp: 400, kind: "garlic" },
  umbrella_leaf: { id: "umbrella_leaf", name: "Зонтик-Лист-тян", cost: 100, cd: 7.5, hp: 300, kind: "umbrella" },
  marigold: { id: "marigold", name: "Календула-тян", cost: 50, cd: 30, hp: 300, kind: "marigold", interval: 20 },
  melon_pult: { id: "melon_pult", name: "Арбуз-Катапульта-тян", cost: 300, cd: 7.5, hp: 300, kind: "lobbed", dmg: 80, interval: 2.9, note: "area" },
  gatling_pea: { id: "gatling_pea", name: "Пулемётная Горохострел-тян", cost: 250, cd: 50, hp: 300, kind: "shooter", dmg: 20, interval: 1.4, shots: 4, upgradeOf: "repeater" },
  twin_sunflower: { id: "twin_sunflower", name: "Двойной Подсолнух-тян", cost: 150, cd: 50, hp: 300, kind: "sun", interval: 15, sun: 50, upgradeOf: "sunflower" },
  gloom_shroom: { id: "gloom_shroom", name: "Мракогриб-тян", cost: 150, cd: 50, hp: 300, kind: "fume", dmg: 20, interval: 1.9, mushroom: true, upgradeOf: "fume_shroom", note: "gloom" },
  cattail: { id: "cattail", name: "Кошкохвост-тян", cost: 225, cd: 50, hp: 300, kind: "upgrade", dmg: 20, interval: 1.5, upgradeOf: "lily_pad", note: "homing" },
  winter_melon: { id: "winter_melon", name: "Ледяной Арбуз-тян", cost: 200, cd: 50, hp: 300, kind: "lobbed", dmg: 80, interval: 2.9, upgradeOf: "melon_pult", note: "area", water: false },
};

export const PLANT_ALMANAC: Record<string, string> = {
  peashooter: "Зелёная тян-стрелок. Плюётся горошинами так мило, что BOSS-зомби даже не сразу понимают, что их бьют.",
  sunflower: "Лучезарная блондинка-солнышко. Каждые 15 секунд дарит +25 солнца и хорошее настроение.",
  cherry_bomb: "Две озорные сестрички-близняшки. Через секунду после посадки взрываются на 3×3 — не сажай рядом с любимым кактусом.",
  wall_nut: "Стойкая девочка в панцире-платье. 4000 HP спокойствия и решительное лицо.",
  potato_mine: "Сонная мина-тянка. Сначала 12 секунд зарывается, потом ка-ак выпрыгнет!",
  snow_pea: "Голубоволосая ледышка. Замораживающие горошины замедляют зомби вдвое.",
  meme_dog: "ТОТ САМЫЙ Чёрный Пёс с красным ошейником и безумным взглядом. Проглатывает врага целиком, 20 секунд переваривает и смешно икает.",
  repeater: "Боевая тян с двойной повязкой. Две горошины за залп — вдвое больше «пуф!».",
  puff_shroom: "Бесплатная крошка-гриб в фиолетовом берете. Днём спит, ночью стреляет спорками на 3 клетки.",
  sun_shroom: "Малышка-гриб в жёлтом чепчике. Сначала +15 солнца, подрастёт — и уже +25.",
  fume_shroom: "Дерзкая грибная тян с распылителем. Струя пузырей на 4 клетки пробивает подносы-щиты.",
  grave_buster: "Готичная тянка с лопаточкой. Разбирает сугробы-надгробия и возвращает +25 солнца.",
  hypno_shroom: "Загадочная неоновая тян в гипно-очках. Съевший её зомби краснеет глазами и бьёт своих.",
  scaredy_shroom: "Пугливая снайперша. Стреляет через всю линию, но прячется, когда зомби ближе двух клеток.",
  ice_shroom: "Молчаливая снежная тянка. Замораживает всех зомби на экране на 4 секунды.",
  doom_shroom: "Тёмная ультимативная тян в плаще и колпаке. Уничтожает всё в радиусе 5×5.",
  lily_pad: "Светящаяся кувшинка. Платформа для посадки сухопутных тянок на воду.",
  squash: "Сердитая пухлощёкая тянка. Прыгает и расплющивает всех зомби в клетке.",
  threepeater: "Энергичная тян с тремя косичками-пушками. Стреляет по трём рядам сразу.",
  tangle_kelp: "Русалка-водоросль. Утягивает под воду первого подплывшего зомби.",
  jalapeno: "Огненно-красная горячая тянка. Сжигает всю линию целиком.",
  spikeweed: "Панк-тянка в шипах. Колется, а сани ломает с одного касания.",
  torchwood: "Огненная рыжеволосая тянка с факелом-короной. Поджигает горошины (двойной урон), но плавит снег в обычный горох.",
  tall_nut: "Высокая тянка-рыцарь. 8000 HP и перепрыгнуть через неё не выйдет.",
  sea_shroom: "Бесплатный водный грибочек. Стреляет спорами на 3 клетки прямо из воды.",
  plantern: "Тянка с тёплым фонариком. Разгоняет метель в радиусе 5×5.",
  cactus: "Колючая ковбойша. Стреляет иголками и сбивает всё, что летает.",
  blover: "Тянка с пропеллером-клевером. Сдувает метель с поля на 6 секунд.",
  split_pea: "Тянка с глазами спереди и сзади. Вперёд — одна горошина, назад — две.",
  starfruit: "Сияющая аниме-идол в костюме звезды. Стреляет звёздочками в пять сторон.",
  pumpkin: "Светящийся шар-купол. Надевается поверх любой тянки и даёт +4000 брони.",
  flower_pot: "Новогодний керамический горшок с узором. Без него на крыше не растёт даже кактус.",
  cabbage_pult: "Капустная катапульта. Перекидывает кочаны через склон крыши и щиты.",
  magnet_shroom: "Тянка с огромным красно-синим магнитом. Срывает кастрюли, подносы и банки колы.",
  kernel_pult: "Кукурузная фермерша. Кидает зёрна, а иногда — масло, приклеивая его к сальным волосам (стан 3 с).",
  coffee_bean: "Гиперактивная крошка с чашкой кофе. Будит сонных грибов-тянок днём.",
  garlic: "Чесночная тянка. BOSS-зомби кривятся от запаха и уходят на соседний ряд.",
  umbrella_leaf: "Тянка с новогодним зонтом. Защищает клетки 3×3 от снежков босса.",
  marigold: "Тянка-модница. Каждые 8 секунд приносит +10 очков.",
  melon_pult: "Арбузная катапульта. Тяжёлые арбузы наносят урон по области.",
  gatling_pea: "Апгрейд Двойной Горохострел-тян. Четыре горошины за залп!",
  twin_sunflower: "Апгрейд Подсолнух-тян. Даёт +50 солнца за раз.",
  gloom_shroom: "Апгрейд Дымогриб-тян. Бьёт по кругу 3×3 сквозь любые щиты.",
  cattail: "Тянка-кошка на кувшинке. Самонаводящиеся шипы летят в любого зомби на поле.",
  winter_melon: "Апгрейд Арбуз-Катапульта-тян. Ледяные арбузы замораживают всех в радиусе 3×3.",
};
