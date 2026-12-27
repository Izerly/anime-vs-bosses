# Тайминги PvZ: декомпиляция, ТЗ и целевые значения

Единый справочник по числам этапа 2. Код-источник правды — `src/config/timings.ts`
(`TIMINGS` + `PVZ`), переключатели расхождений — `GAME_CONSTANTS` в `src/config/constants.ts`.
Ссылки на декомпиляцию даны относительно локальной папки `C:\Users\pport\.gemini\antigravity\scratch\pvz_refs`.

**Правило приоритета:** если число есть в ТЗ (`CLAUDE_MASTER_SPEC_20K.md`), играем число ТЗ
(колонка «Целевое»). Из декомпиляции берём то, чего в ТЗ нет, и держим её числа рядом как
справочник и как переключатель `GAME_CONSTANTS.WAVE_TUNING` (`"spec"` | `"pvz"`).

## 0. Единицы

- Частота логики PvZ — **100 тиков/с** (шаг 10 мс): `PVZ_TICK_HZ = 100`, `ticksToSec(t) = t / 100`.
  `1 с = 100 тиков`; `4,5 с = 450 тиков`; `0,44 с = 44 тика`.
- Геометрия поля в проекте (1600×900, `src/game/grid.ts`): `cellW` = двор **114**, ночь **117**,
  бассейн **110**, крыша **128** px; `rowFootY = gridY + (row + 0.88) · cellH`.
- Скорость зомби задана не в px/s, а как «секунд на клетку»: `zombieSpeedPxPerSec(speedUnits, cellW, secPerCell)`
  `= (speedUnits / 13) · (cellW / secPerCell)`. Эталон — `ZOMBIES.boss_basic.speed = 13` = **5,1 с/клетку**
  (середина диапазона ТЗ 4,7–5,5 с/клетку). При масштабе `scale` меняется только отрисовка,
  скорость берётся из `def.speed`.

### 0.1. Шаг зомби в px/с по локациям (базовый `boss_basic`, `speedUnits = 13`)

| Локация | `cellW`, px | 4,7 с/клетку (быстро) | 5,1 с/клетку (средне) | 5,5 с/клетку (медленно) |
| :--- | ---: | ---: | ---: | ---: |
| Двор (`yard`) | 114 | 24,26 px/с | **22,35 px/с** | 20,73 px/с |
| Ночь (`night`) | 117 | 24,89 px/с | 22,94 px/с | 21,27 px/с |
| Бассейн (`pool`) | 110 | 23,40 px/с | 21,57 px/с | 20,00 px/с |
| Крыша (`roof`) | 128 | 27,23 px/с | 25,10 px/с | 23,27 px/с |

Было в baseline HTML: `speed 13 × 0,85 = 11,05 px/с` → ≈10,3 с на клетку 114 px (в 2 раза медленнее цели).

### 0.2. Разброс темпа `mVelX = 0.23–0.37` → секунды на клетку

В декомпиляции `Zombie::PickRandomSpeed` присваивает `mVelX = RandRangeFloat(0.23f, 0.37f)`
(`pvz_refs/PlantsVsZombies-decompilation/Lawn/Zombie.cpp:1146–1156`, там же `mAnimTicksPerFrame = 12`
при `mVelX < 0.3` и `15` иначе). При этом сама скорость ходьбы в `Zombie::UpdateZombieWalking`
берётся из темпа трека `_ground` реанима, умноженного на `mScaleZombie` (`Zombie.cpp:3996–4038`),
а в холод — на `CHILLED_SPEED_FACTOR = 0.4` (`Lawn/Zombie.h:33`). Поэтому `mVelX` трактуем как
нормированный разброс темпа: `secPerCellForVelX(v)` линейно переводит
`0.23 → 5.5 с/клетку`, `0.30 → 5.1`, `0.37 → 4.7` (`TIMINGS.zombie.velXMin/velXMax`).
Каждый заспавненный зомби получает случайный `velX` (`GameEngine.spawnZombie`).

### 0.3. Относительные скорости видов зомби (от `boss_basic = 13`)

| Вид | `speed` | Секунд на клетку (5,1 · 13 / speed) | px/с во дворе (114 px) |
| :--- | ---: | ---: | ---: |
| `boss_basic`, `boss_sushki`, `boss_juice`, `boss_cola` | 13 | 5,10 | 22,35 |
| `boss_headshake`, `boss_tray_shield`, `boss_bucket_pot`, `boss_pool_ducky` | 12 | 5,53 | 20,63 |
| `boss_garland_flag` | 17 | 3,90 | 29,23 |
| `boss_snow_sled` | 26 | 2,55 | 44,70 |
| `boss_mini_imp` | 24 | 2,76 | 41,26 |
| `boss_mega_gargantuar` | 9 | 7,37 | 15,47 |
| `boss_super_snowmobile` | 8 | 8,29 | 13,76 |

Источник относительных скоростей — таблица ТЗ §9.2 (`speed: 17` у знаменосца и т.д., `src/config/zombies.ts`).

## 1. Волны и спавн

| Что | PvZ (тики) | PvZ (с) | Где в pvz_refs | ТЗ (ориентир) | Было в HTML | Целевое (`TIMINGS.wave`) |
| :--- | ---: | ---: | :--- | :--- | :--- | :--- |
| Первая волна | 1800 | 18,0 | `PlantsVsZombies-decompilation/Lawn/Board.cpp:1239`, `GameConstants.h:39` | 18 с (1-1: 14 с) | `t = 16` (1-1: 14) | `firstWaveSec: 18`, `firstWaveTutorialSec: 14` |
| Следующая волна (обычная) | 2500–3100 | 25–31 | `Board.cpp:5510` (`ZOMBIE_COUNTDOWN + Rand(ZOMBIE_COUNTDOWN_RANGE)`) | страховка 24 / 32 с | фиксированные `t = 16 + i·22/24` | `maxWaitNormalSec: 24`, `maxWaitFlagSec: 32` |
| Минимум с начала волны | > 400 | 4,0 | `Board.cpp:5471` (`mZombieCountDownStart - mZombieCountDown > 400`) | 4,5 с | нет триггера | `minElapsedSec: 4.5` (PvZ: `pvzMinElapsedSec: 4.0`) |
| Порог сноса HP волны | — | 0,50–0,65 | `Board.cpp:5503` (`RandRangeFloat(0.5f, 0.65f) * mZombieHealthWaveStart`) | 0,60 | нет | `earlyTriggerDamage: 0.6` (PvZ: `pvzTriggerMin/Max: 0.5/0.65`) |
| Остаток счётчика для триггера | > 200 | > 2,0 | `Board.cpp:5471` (`mZombieCountDown > 200`) | — | — | учтено через `elapsed ≤ maxWait − 2` |
| Спавн в `mZombieCountDown == 0` | 0 | 0 | `Board.cpp:5486–5488` | — | — | `spawnWave` |
| Пауза после флаговой волны | 4500 | 45 | `GameConstants.h:42` (`ZOMBIE_COUNTDOWN_BEFORE_FLAG`), `Board.cpp:5499` | — | — | справочно |
| Пауза после последней (Survival) | 5499 | 54,99 | `GameConstants.h:43`, `Board.cpp:5494` | — | — | справочно |
| Баннер большой волны | 750 | 7,5 | `Board.cpp:5481` (`mHugeWaveCountDown = 750`) | **2,2 с** | 2,2 с | `flagBannerSec: 2.2` (PvZ: `pvzFlagBannerSec: 7.5`) |
| Сирена большой волны | 725 | за 0,25 с до волны | `Board.cpp:5414–5416` (`mHugeWaveCountDown == 725 → SOUND_HUGE_WAVE`) | — | сирена сразу | `pvzSirenAtSec: 0.25` |
| Музыкальный burst | 400 | за 3,5 с до волны | `Board.cpp:5425–5428` | — | — | справочно |
| Баннер выходит при `mZombieCountDown == 5` | 5 | 0,05 | `Board.cpp:5475–5483` | — | — | — |

Константы счётчиков: `pvz_refs/PlantsVsZombies-decompilation/GameConstants.h:39–44` и
`pvz_refs/stabledecompile/GameConstants.h:48–53` (значения совпадают; в `stabledecompile/Lawn/Board.cpp:6288–6320`
та же логика триггера). `re-plants-vs-zombies/Lawn/Board.cpp:5558,5568,5590` — идентично.

### 1.1. Бюджетная модель (`src/config/levels.ts` → `buildWaves`, `TIMINGS.wave.budget`)

- Флагов: `stageIdx = (levelId − 1) % 10`; `0–3` → 1 флаг (8 микроволн при `stageIdx 0`, иначе 10),
  `4–7` → 2 флага (20), `8–9` → 3 флага (30). = 8–30 микроволн (ТЗ §9.3).
- `Budget(w) = BaseDifficulty(loc) · (1 + stageIdx·0.25 + w·0.32) · (isFlag ? 2.15 : 1) · (isConveyor ? 1.2 : 1)`,
  `BaseDifficulty`: двор 1.0, ночь 1.35, бассейн 1.75, крыша 2.15 (ТЗ §9.3, §16.1).
- Первая волна — одиночный `boss_basic` в центральном ряду. Вес угрозы — `ZOMBIES[].weight` (ТЗ §9.2).
- Множитель HP `1 + (level − 1)·0.012` удалён: HP всегда `def.hp` / `def.armor`.
- Флаговая волна: сначала баннер (`flagBannerSec`, сирена), затем спавн `boss_garland_flag` + засады
  (бассейн: `boss_pool_ducky` из воды; ночь: зомби из сугробов).
- Логика триггера — `src/game/WaveController.ts` (`shouldTriggerNextWave`): сначала 60 %-условие
  (`elapsed ≥ 4.5 && damage ≥ 0.60`), иначе страховочный таймаут (`24` / `32` с). Флаг `triggeredNext`
  ставит только `GameEngine.updateWaves`, новый трекер создаёт `spawnWave` — застревания нет.

## 2. Экономика солнца

| Что | PvZ (тики) | PvZ (с) | Где в pvz_refs | ТЗ | Было в HTML | Целевое (`TIMINGS.sun`) |
| :--- | ---: | ---: | :--- | :--- | :--- | :--- |
| Старт уровня | — | — | — | 50 | 150 (ночь 50) | `startSun: 50` — `LEVELS[].sun` |
| Небесное солнце: база | 425 | 4,25 | `GameConstants.h:46`, `Board.cpp:5343` | `min(9,5, 4,25 + 0,1·n)` | 4,25 (но `skyT` стартовал с 5,5; счётчик рос после) | `skyBaseSec: 4.25`, `skyStepSec: 0.1`, `skyMaxSec: 9.5`, `skyFirstSec: 4.25` |
| Небесное солнце: шаг | 10 | 0,10 | `Board.cpp:5343` (`mNumSunsFallen * 10`) | 0,1·n | 0,1·n | `skyStepSec: 0.1` |
| Небесное солнце: максимум | 950 | 9,5 | `GameConstants.h:48` (`SUN_COUNTDOWN_MAX`) | 9,5 | 9,5 | `skyMaxSec: 9.5` |
| Небесное солнце: случайный разброс | 0–275 | 0–2,75 | `GameConstants.h:47`, `Board.cpp:5343` (`+ Rand(SUN_COUNTDOWN_RANGE)`) | нет | нет | справочно (`pvzCountdownRangeSec: 2.75`) |
| Небесное солнце: цена | — | — | `Board.cpp:5344–5345` (`COIN_SUN`) | +25 | +25 | `skyValue: 25` |
| Солнце от подсолнуха: цикл | 2500 (2350–2500) | 23,5–25 | `Plant.cpp:26` (`gPlantDefs` launchRate 2500), `Plant.cpp:1024` (`RandRangeInt(mLaunchRate-150, mLaunchRate)`) | **15 с** (первый 6–7 с) | 15 с, первый 6 с | `sunflowerIntervalSec: 15`, `sunflowerFirstSec: 6`, `sunflowerFirstMaxSec: 7` |
| Вспышка перед солнцем подсолнуха | 100 | 1,0 | `Plant.cpp:1017–1020` (`mLaunchCounter <= 100 → flash`) | 0,65 с (§13.2) | нет | справочно; анимация — этап 4 (4.4) |
| Полёт солнца в счётчик | — | 0,42 с | — | 0,42 с (§8.2) | мгновенно | `collectFlightSec: 0.42` (анимация — этап 4) |
| Время жизни солнца на поле | — | 14 / 12 с | — | — | 14 / 12 | `skyLifetimeSec: 14`, `plantLifetimeSec: 12` |

Примечание: цикл оригинального `Board.cpp:5343` добавляет `Rand(275)` — в ТЗ этой добавки нет,
поэтому играется чистая формула ТЗ. В `Board.cpp:1420` первый счётчик при некоторых режимах
`RandRangeInt(425, 700)`; не используется.

## 3. Прогрессия, слоты, ряды, `startCd`

| Что | Значение | Источник |
| :--- | :--- | :--- |
| Старт солнца | 50 | ТЗ §9.4 (было 150 в baseline) |
| Ряды 1-1 | `[2]` | ТЗ §9.1 → `TIMINGS.progression.rowsTutorialLevel1` |
| Ряды 1-2, 1-3 | `[1, 2, 3]` | ТЗ §9.1 → `rowsTutorialLevels23` |
| Ряды 1-4…40, 11+, 21+, 31+ | все (`0..rows−1`) | ТЗ §9.1 |
| Слоты 1–10 / 11–20 / 21–30 / 31–40 и Выживание | 6 / 7 / 8 / 9 | ТЗ §9.4 → `slotBase: 6`, `slotStep: 10`, `slotMax: 9` |
| «Режим осмотра» (`allOpen`) | 9 | ТЗ §9.4 |
| `startCd` тяжёлых карт | `def.cd × 0,65` | ТЗ §9.4 → `TIMINGS.progression.startCdRatio: 0.65`, `START_CD_RATIO` |
| Карты с `startCd` | `cherry_bomb`, `doom_shroom`, `jalapeno`, `ice_shroom`, `potato_mine`, `squash`, `wall_nut`, `tall_nut`, `pumpkin`, `gatling_pea`, `twin_sunflower`, `gloom_shroom`, `cattail`, `winter_melon` | ТЗ §9.4 |
| Карты с `startCd = 0` | `sunflower`, `sun_shroom`, `peashooter`, `puff_shroom`, `lily_pad`, `flower_pot`, `cabbage_pult` | ТЗ §9.4 |
| Кратер Судьбогриба | 90 с, сажать нельзя | ТЗ §14.2 → `TIMINGS.defense.craterSec`, `checkPlacement` |
| Крыша без косилок | `0` косилок | ТЗ §9.5, `GAME_CONSTANTS.ROOF_HAS_MOWERS` |
| Чеснок | 400 HP | ТЗ §14.1 → `TIMINGS.defense.garlicHp`, `PLANTS.garlic.hp` |
| Горшок / кувшинка доедаются | 300 HP каждый | ТЗ §14.2 → `TIMINGS.defense.potHp / lilyHp` |

`checkPlacement` (`src/game/grid.ts`) проверяет: `enabledRows` → `"wrong-cell"`; `craterT > 0` → `"blocked"`;
вода без кувшинки → `"needs-lily"`; крыша без горшка → `"needs-pot"`; занятая клетка → `"blocked"`;
апгрейды требуют базу (`upgradeOf`), `cattail` — кувшинку без растения, `grave_buster` — только сугроб.

## 4. Зомби: движение, укус, смерть, физика

| Что | PvZ | Где в pvz_refs | ТЗ | Было в HTML | Целевое |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Шаг зомби | темп трека `_ground` × `mScaleZombie`; `mVelX` 0.23–0.37 — темп анимации | `Zombie.cpp:3996–4038`, `:1146–1156` | 4,7–5,5 с/клетку | 13 × 0,85 = 11,05 px/с (≈10 с/клетку) | 5,1 с/клетку (22,35 px/с в дворе), разброс `velX` → 4,7–5,5 с/клетку |
| Цикл шага | — | — | 1,35 с (Мега-BOSS 2,05 с) | `walkPhase` 5,2 рад/с | `walkCycleSec: 1.35`, `gargantuarWalkCycleSec: 2.05` |
| Хромота (модуляция скорости) | — | — | 0,74 + 0,52·\|sin\| | так же | `lurchMin: 0.74`, `lurchAmp: 0.52`; усредняется к 1,0 |
| Замедление (холод) | `× 0.4` | `Zombie.h:33` (`CHILLED_SPEED_FACTOR`), `Zombie.cpp:3819,4011,4028` | 0,5×, 8 с (снежный горох) | 0,5×, 5 с | `slowFactor: 0.5`, `slowSec: 8`; `pvzChilledSpeedFactor: 0.4` в `GAME_CONSTANTS` |
| Укус (цикл) | `anim_eat` реанима, таймера в C++ нет | `Zombie.cpp:4725` (`AnimateChewSound`), `:4782` (`AnimateChewEffect`) | 0,44 с | 0,44 с | `eatCycleSec: 0.44` |
| Отдача растения при укусе | — | — | 0,32 | 0,32 | `biteRecoil: 0.32` |
| Отрыв руки | `mBodyHealth < 2/3 · mBodyMaxHealth` | `Zombie.cpp:3790` | ≤ 67 % HP | 67 % | `armDropHpRatio: 0.67` |
| Падение головы | `< 1/3 · mBodyMaxHealth` (оригинал), у нас на 0 HP | `Zombie.cpp:3795` | 0 HP + `dying` | 0 HP | — (ТЗ) |
| `dying` | — | — | 0,78 с; 0,24 с шага `−14·dt` | 0,78 с; 0,24 с; 14 px/с | `dyingSec: 0.78`, `dyingStepSec: 0.24`, `dyingStepPxPerSec: 14` |
| Гравитация обломков | — | — | 760 px/с² | 760 | `debrisGravity: 760` |
| Отскок обломков | — | — | 0,32 | 0,32 | `debrisBounce: 0.32` |
| HP зомби (справочно) | 270 у обычного (ТЗ: 200) | `Zombie.cpp:167`, `:192`, `:200` | 200 / 370 / 1100 | def.hp | ТЗ приоритетнее (раздел 9.2) |

## 5. Растения и боссовые механики

### 5.1. Стрелки и катапульты

| Что | PvZ (тики/с) | Где в pvz_refs | ТЗ | Было в HTML | Целевое |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Интервал стрелка | 150 тиков (1,5 с) − Rand(15) → 1,35–1,5 с | `Plant.cpp:25,32,33,38,43,49,51,53,54,65,67,68` (launchRate 150), `Plant.cpp:933–938` (`UpdateShooter`, `mLaunchCounter = mLaunchRate - Sexy::Rand(15)`) | 1,4 с | 1,4 с | `shooterIntervalSec: 1.4` (в `PLANTS[].interval`) |
| Замах стрелка | — | — | 0,12 с | нет | `shooterWindupSec: 0.12` (анимация — этап 4) |
| Repeater: второй выстрел | `mLaunchCounter == 25` → 0,25 с до следующего цикла | `Plant.cpp:973–977` | 0,14 с | 0,14 с | `repeaterShotGapSec: 0.14` |
| Gatling: 4 выстрела | 0,10 с между | — | 0,10 с | 0,14 с (общий) | `gatlingShotGapSec: 0.10` |
| Катапульта: период | launchRate 300 → 2,85–3,0 с | `Plant.cpp:57,59,64,69`, `:938` | 2,9 с | 2,9 с | `catapultIntervalSec: 2.9` |
| Катапульта: отмашка (`windup`) | — | — | 0,24–0,26 с → −0,78 rad | нет | `catapultWindupSec: 0.24`, `catapultWindupMaxSec: 0.26` |
| Катапульта: бросок | — | — | 0,07 с → +0,62 rad | нет | `catapultThrowSec: 0.07` |
| Катапульта: пружина | — | — | 0,21–0,22 с | нет | `catapultSpringSec: 0.21`, `catapultSpringMaxSec: 0.22` |
| Полёт снаряда | — | — | `clamp(0.55 + Δx/880, 0.58, 1.35)` | `(z.x − px)/560 + 0.35` | этап 4 (4.6) |

### 5.2. Производящие, защита, специальные

| Растение | PvZ | Где в pvz_refs | ТЗ | Было в HTML | Целевое / где подключено |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sunflower` | 2500 тиков (23,5–25 с) | `Plant.cpp:26,994–1024` | 15 с, первый 6–7 с | 15 с / 6 с | `sunflowerIntervalSec: 15`, `sunflowerFirstSec: 6`, `sunflowerFirstMaxSec: 7` — `GameEngine` |
| `potato_mine` | взвод `mStateCountdown = 1500` (15 с) | `Plant.cpp:315–333` | 14 с; cd 30 с | 12 с; cd 20 с | `potatoMineArmSec: 14`; `PLANTS.potato_mine.cd = 30` |
| `cherry_bomb` | cd 5000 (50 с) | `Plant.cpp:27` | 50 с, startCd 32 | cd 30 с | `PLANTS.cherry_bomb.cd = 50`; `startCd = 50 × 0,65 = 32,5` |
| `wall_nut` | cd 3000 (30 с) | `Plant.cpp:28` | 30 с, startCd 20 | cd 20 с | `PLANTS.wall_nut.cd = 30` |
| `meme_dog` (аналог Chomper) | cd 750 (7,5 с) | `Plant.cpp:31` | cd 7,5 с; chew 20–24 с; гигант 400 / 2,5 с | cd 12 с; chew 18 с; гигант 2 с | `PLANTS.meme_dog.cd = 7.5`, `chewSec: 20`; `chomperChewSec: 20`, `chomperGiantChewSec: 2.5`, `chomperGiantDmg: 400` |
| `ice_shroom` | cd 5000 (50 с) | `Plant.cpp:39` | freeze 4 с, затем slow 10 с | freeze 4 с, без slow | `freezeSec: 4`, `freezeSlowSec: 10` — `freezeAll` ставит и `slow` |
| `winter_melon` | cd 5000 (50 с) | `Plant.cpp:69` | slow 10 с по 3×3 | freeze 2,5 с + slow 5 с | `winterMelonSlowSec: 10`, `Projectile.slow` → `damageZombie(..., slowSec)` |
| `snow_pea` | launchRate 150 | `Plant.cpp:30` | slow 8 с | slow 5 с | `slowSec: 8` |
| `kernel_pult` масло | — | — | стан 3,5 с | 3,0 с | `butterSec: 3.5` |
| `blover` | cd 750 (7,5 с) | `Plant.cpp:52` | туман сдувается 15–20 с | 6 с | `bloverFogSec: 20` — `fogClearT` |
| `marigold` | cd 3000, launchRate 2500 (24–25 с, 10 % золото) | `Plant.cpp:63,1047–1049` | cd 30 с; 18–24 с | cd 7,5 с; 8 с | `PLANTS.marigold.cd = 30`, `interval: 20`; `marigoldMinSec: 18`, `marigoldMaxSec: 24` |
| `sea_shroom` | cd 3000 | `Plant.cpp:49` | cd 30 с | cd 7,5 с | `PLANTS.sea_shroom.cd = 30` |
| `plantern` | cd 3000 | `Plant.cpp:50` | cd 30 с | cd 7,5 с | `PLANTS.plantern.cd = 30` |
| `garlic` | — | — | 400 HP | 300 HP | `PLANTS.garlic.hp = 400`, `defense.garlicHp: 400` |
| `squash` | — | — | дуга 0,45 с | 0,45 с | `squashJumpSec: 0.45` |
| `grave_buster` | 400 тиков ест (4 с) | `Plant.cpp:1098–1118` | 3,5 с | мгновенно | `graveBusterSec: 3.5` (механика — этап 4.5) |
| `coffee_bean` | — | — | 0,8 с | мгновенно | `coffeeWakeSec: 0.8` (анимация — этап 4) |
| `magnet_shroom` | — | — | полёт 0,45 с, cd 12 с | мгновенно, 12 с | `magnetPullSec: 0.45`, `magnetCdSec: 12` (полёт — этап 4.5) |
| `instant` (вишня / перец) | `mDoSpecialCountdown = 100` (1,0 с) | `Plant.cpp:298–311` | 0,95 с / 0,6 с | 0,9 с / 0,6 с | `instantFuseSec: 0.95`, `jalapenoFuseSec: 0.6` |
| `cat-tail` второй шип | `mLaunchCounter == 50` → 0,5 с | `Plant.cpp:969–972` | 2 шипа | 1 шип | этап 4.3 |

Каталожные цены/кулдауны сверены с `gPlantDefs` (`Plant.cpp:24–78`): `recharge 750 = 7,5 с`,
`3000 = 30 с`, `5000 = 50 с`; стоимость совпадает с `PLANTS` (кроме намеренных отличий ТЗ).

### 5.3. Боссы и особые состояния

| Что | ТЗ | Было в HTML | Целевое (`TIMINGS`) |
| :--- | :--- | :--- | :--- |
| `boss_cola`: взболтать → рывок | 1,2 с → 0,85 с | 1,2 / 0,85 | `cola.shakeSec: 1.2`, `cola.dashSec: 0.85` |
| `boss_juice`: цикл / глоток / лечение | 6,5 с / 1,2 с / +25 % | 6,5 / 1,2 / 0,25 | `juice.cycleSec: 6.5`, `healSec: 1.2`, `healRatio: 0.25` |
| `boss_headshake`: цикл / тряска / оглушение | 3,6 с / 0,9 с / 1 с | 3,6 / 0,9 / 1 | `headshake.cycleSec: 3.6`, `shakeSec: 0.9`, `stunSec: 1` |
| `boss_super_snowmobile`: валуны | 3,5 с | 3,5 | `snowmobile.boulderSec: 3.5` |
| `boss_mega_gargantuar`: бросок импа | на 50 % HP, пауза 0,65 с, полёт 0,72 с, `g = 1100`, замах 0,45 с | нет | `gargantuar.impThrowHpRatio: 0.5`, `impPauseSec: 0.65`, `impFlightSec: 0.72`, `impGravity: 1100`, `smashSec: 0.45` (этап 5.5) |
| `boss_mini_imp` | 180 HP, `speed 24` | — | `ZOMBIES.boss_mini_imp` |
| Заморозка (`freeze`) | 4 с | 4 с | `zombie.freezeSec: 4` |
| Огонь/сплэш | `FIRE_PEA_SPLASH_RATIO 0.35`, `MELON_SPLASH_RATIO 0.5` | есть | `GAME_CONSTANTS` |
| Плавание (цикл) | 1,15 с | — | `zombie.swimCycleSec: 1.15` (этап 5) |

## 6. Раунд и интерфейс

| Что | ТЗ | Где | Целевое (`TIMINGS.round` / константы) |
| :--- | :--- | :--- | :--- |
| `intro_pan_right` | 0,75 с | ТЗ §8.1 | `introPanRightSec: 0.75` |
| `intro_pan_left` | 0,90 с | ТЗ §8.1 | `introPanLeftSec: 0.9` |
| «НА СТАРТ!» / «ВНИМАНИЕ!» / «САЖАЙ!» | 0,45 / 0,45 / 0,55 с | ТЗ §8.1 | `readySec`, `setSec`, `plantSec` |
| Проезд камеры (общая константа ТЗ) | 0,85 с | ТЗ §11.2-Г | `GAME_CONSTANTS.INTRO_PAN_DURATION_SEC: 0.85` |
| Сложность боссов | 30-й ур.: `boss_mega_gargantuar`, 40-й: `boss_super_snowmobile` | ТЗ §9.5 | `buildWaves` (финальные флаги) |
| `rawDt` кламп / суб-шаг | 0,05 / 0,025 с | ТЗ §16.5 | `MAX_RAW_DT_SEC: 0.05`, `MAX_STEP_SEC: 0.025` |
| Шаг симуляции | 100 Гц | — | `PVZ_TICK_HZ: 100` |

## 7. Расхождения ТЗ ↔ декомпиляция (вынесены в `GAME_CONSTANTS`)

| Параметр | ТЗ (играем при `WAVE_TUNING: "spec"`) | Декомпиляция (`WAVE_TUNING: "pvz"`) | Константы |
| :--- | :--- | :--- | :--- |
| Порог сноса HP волны | 0,60 | `RandRangeFloat(0.50, 0.65)` — `Board.cpp:5503` | `WAVE_EARLY_TRIGGER_DAMAGE`, `WAVE_PVZ_TRIGGER_MIN/MAX` |
| Минимум с начала волны | 4,5 с | > 400 тиков = 4,0 с — `Board.cpp:5471` | `WAVE_MIN_ELAPSED`, `WAVE_PVZ_MIN_ELAPSED` |
| Баннер большой волны | 2,2 с | 750 тиков = 7,5 с — `Board.cpp:5481` | `FLAG_BANNER_SEC`, `WAVE_PVZ_FLAG_BANNER_SEC` |
| Замедление холодом | 0,5× | `CHILLED_SPEED_FACTOR = 0.4` — `Zombie.h:33` | `ZOMBIE_SLOW_FACTOR`, `ZOMBIE_CHILLED_SPEED_FACTOR_PVZ` |
| Цикл подсолнуха | 15 с | 2500 тиков = 23,5–25 с — `Plant.cpp:26` | `TIMINGS.plants.sunflowerIntervalSec` (PvZ — справочно `PVZ.plant.sunflowerLaunchTicks`) |
| Взвод картофельной мины | 14 с | 1500 тиков = 15 с — `Plant.cpp:324` | `TIMINGS.plants.potatoMineArmSec` (PvZ — `PVZ.plant.potatoMineArmTicks`) |
| HP обычного зомби | 200 | 270 — `Zombie.cpp:167` | `ZOMBIES.boss_basic.hp` (ТЗ §9.2) |
| Первое небесное солнце | 4,25 с (+0,1·n, max 9,5) | 425 тиков + `Rand(275)` — `Board.cpp:5343` | `TIMINGS.sun.sky*` (PvZ — `PVZ.sun`) |
| Гатлинг / повтор / катапульта | 0,10 / 0,14 / 2,9 с | launchRate 150 − Rand(15); 300 − Rand(15); repeater `mLaunchCounter == 25` | `TIMINGS.plants.*` (PvZ — `PVZ.plant.*`) |
| Пауза перед флагом | баннер 2,2 с | 45 с между флаг-волной и следующей — `GameConstants.h:42` | `TIMINGS.wave.pvzCountdownBeforeFlagSec: 45` |

Переключение `WAVE_TUNING` влияет на `WaveController` (`rollTriggerThreshold`, `waveTuning`,
`shouldTriggerNextWave`) и баннер в `GameEngine` (`flagBannerSec()`). Значение по умолчанию — `"spec"`.

## 8. Где что подключено

| Файл | Что использует |
| :--- | :--- |
| `src/config/timings.ts` | `TIMINGS`, `PVZ`, `ticksToSec`, `secToTicks`, `secPerCellForVelX`, `zombieSpeedPxPerSec`, `flagBannerSec` |
| `src/config/constants.ts` | `WAVE_TUNING`, PvZ-значения расхождений, `START_CD_RATIO` (`0.65`) |
| `src/config/plants.ts` | кулдауны/цены/HP по ТЗ: `cherry_bomb.cd 50`, `wall_nut.cd 30`, `potato_mine.cd 30`, `meme_dog.cd 7.5 + chewSec 20`, `marigold.cd 30 / interval 20`, `sea_shroom.cd 30`, `plantern.cd 30`, `garlic.hp 400` |
| `src/config/levels.ts` | `TIMINGS.wave.budget`, `firstWaveSec 18 / 14`, `wavesPerFlag`, `TIMINGS.sun.startSun`, `TIMINGS.progression` (ряды, слоты) |
| `src/game/WaveController.ts` | `TIMINGS.wave`, `flagBannerSec`, `triggerThreshold` в трекере |
| `src/game/GameEngine.ts` | шаг зомби (`secPerCell`), `slowFactor`, укус 0,44, `dying`, обломки 760/0,32, рука 67 %, солнце `4.25+0.1n`, подсолнух 6–7/15, мина 14, Пёс 20/2,5, масло 3,5, клевер 20, календула 18–24, ледяной арбуз 10 с, заморозка 4 + slow 10, кола/сок/шейкер/снегоход, горшок/кувшинка 300 HP, кратер 90 с, `MAX_RAW_DT_SEC` |
| `src/game/zombieAnim.ts` | этап 5: риг зомби (13 баз × 6 слоёв, пивоты), треки `walk` 1,35 с / гигант 2,05 с, `eat` 0,44 с (контакт `EAT_CONTACT_T = 0.55`), `swim` 1,15 с, `dash` 0,85 с, `heal` 1,2 с, `shake` 0,9 с, `tangled` 1,4 с, `dying` 0,78 с (`fall²·1.42`, шаг 0,24 с), `ash` 0,45 + 0,45 с, `smash` 0,45 с, `imp_throw` 0,65 с; бросок импа 0,72 с при `g = 1100`; `isDeadOrDying()` |
| `src/assets/AssetLoader.ts` | `ZOMBIE_RIG_LAYER_IDS` в `MISC_IDS`; кэш фиолетовых спрайтов `TINT_COLORS.hypno` для гипноза (без `ctx.filter`) |
| `src/game/grid.ts` | `checkPlacement`: `enabledRows`, `craterT`, вода/крыша/апгрейды; `potHp`/`lilyHp` |

Что сознательно оставлено на этапы 4–5 (числа уже в `TIMINGS`, но визуал/механика — там):
анимации замахов/выпуска катапульт и стрелков, полёт солнца в банк, честная парабола и вращение снарядов,
укус Пса 0,22 с, Могилоед 3,5 с, Магнит 0,45 с, ледяной след саней, бросок импа, цикл плавания.
Пункты этапа 4 закрыты в коммите `7396860`; этап 5 (риг зомби, состояния, броня, боссы 30/40) — в коммите `stage 5`.

## 9. Лог-трасса и проверка

- Юнит-тесты: `tests/unit/timings.test.ts` (все значения таблицы + сверка с `PLANTS`/`LEVELS`),
  `tests/unit/waveController.test.ts` (флаги/волны/бюджет 40 уровней, 60 %-триггер без застревания,
  `enabledRows`, слоты, `startCd`, кратер, PvZ-режим, трасса волн уровня 1).
- `scripts/test_logic.mjs` — геометрия поля, ассеты, наличие `docs/PVZ_TIMINGS.md` и опорных строк.
- `scripts/e2e_verify.mjs` — меню + уровни 1, 5, 15, 26, 34, 40; для уровня 1 дополнительно проверяет
  один ряд `[2]`, 50 солнца, 6 слотов и реальный запуск волны по 60 %-триггеру.
- Трасса волн уровня 1 пишется тестом в `.artifacts/waves_level1.txt`.
