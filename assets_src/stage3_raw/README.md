# Stage 3 Nano Banana Art Pack (`assets_src/stage3_raw`)

Сгенерировано 12 качественных PopCap×Anime спрайтов через Nano Banana с уже вырезанным чистым альфа-каналом (без белого ореола и теней на земле, проверено визуально по `contact_sheet_check.png`). Оригинальные несжатые JPG лежат в `raw_jpg/`.

## Список готовых спрайтов (высокое разрешение ~460 px)

| Файл | Назначение в Этапе 3 (`PLAN.md` §3.2) | Подсказка по подключению в `scripts/process_assets.py` |
| :--- | :--- | :--- |
| `winter_melon.png` | **Растение `winter_melon`** (лечит коллизию с 80×80 снарядом!) | Разведи ID: `winter_melon` = это растение (`280×280`), а снаряд переименуй в `winter_melon_proj` (`128×128`) в `AssetLoader.ts` и `GameEngine.ts`. |
| `melon_pult.png` | Растение `melon_pult` | Замени `hue_shift_plant` заготовку; можно вырезать/отделить левый рычаг с арбузом в `melon_arm` или сделать отдельный слой рычага под `RigRenderer`. |
| `cabbage_pult.png` | Растение `cabbage_pult` | Замени `hue_shift_plant` заготовку; левый рычаг с кочаном — база для `cabbage_arm`. |
| `kernel_pult.png` | Растение `kernel_pult` | Замени `hue_shift_plant` заготовку; левая ложка с маслом — база для `kernel_arm` (и кусочка масла!). |
| `tall_nut.png` | Растение `tall_nut` | Подгони чуть выше `wall_nut` (`fill_ratio=0.88` или `280×320`), сгенерируй из него `tall_nut_d1.png` и `tall_nut_d2.png` (трещины на щите, пластырь, слезинка в стиле `wall_nut_d1/_d2`). |
| `pumpkin.png` | **Полая Тыква-броня** | Раздели вдоль внутреннего выреза по Y (верхняя задняя кромка + внутренняя чаша → `pumpkin_back.png`, нижняя передняя стенка с горящими глазами → `pumpkin_front.png`) + сделай стадии `_d1`, `_d2` (сколы, трещины) + иконку для карточки `pumpkin.png`. |
| `flower_pot.png` | Горшок на Крыше (`flower_pot` + `pot_icon`) | Используй напрямую и для карточки `flower_pot.png`, и как `pot_icon.png` (вместо плоской векторной трапеции!). |
| `torchwood.png` | Растение `torchwood` | Замени старую `hue_shift` заготовку на этот арт огненной тянки в дубовом платье. |
| `cattail.png` | Растение `cattail` | Замени прежний составной спрайт на полноценную кошко-тянку на кувшинке с лотосом. |
| `starfruit.png` | Растение `starfruit` | Замени старую `hue_shift` заготовку (раньше была перекраска Подсолнуха). |
| `boss_mini_imp.png` | **Мини-BOSS** (`boss_mini_imp`) | Замени временный уменьшенный плейсхолдер этапа 1 на этот уникальный спрайт (масштаб ~0.75 от обычного зомби). |
| `boss_ash.png` | **Обугленный силуэт (`boss_ash`)** | Используй при взрывной смерти зомби (`cherry_bomb`, `jalapeno`, `doom_shroom`) перед осыпанием пеплом. |

## Что ещё доделать в Pillow внутри `scripts/process_assets.py` (Этап 3)
(Nano Banana упёрся в 5-часовой лимит после 12-го арта, поэтому оставшиеся слои и P1-обвесы делай программно через `Pillow` 3x-суперсэмплингом или модификацией базовых `assets_src/raw/`):
1. `boss_sushki_d1/_d2`, `boss_bucket_pot_d1/_d2`, `boss_tray_shield_d1/_d2` — трещины, вмятины и раскрошенные сушки поверх базовых зомби/аксессуаров.
2. `_armless` / `_headless` варианты (либо вынос руки в отдельный слой) для `boss_sushki`, `boss_juice`, `boss_cola`, `boss_headshake`, `boss_garland_flag`.
3. `meme_dog_bite.png` — раскрытая пасть при броске на основе `assets_src/raw/meme_dog.png`.
4. Крупные `128×128` (вместо старых `80×80`) спрайты всех снарядов (`pea`, `snow_pea_proj`, `cabbage`, `melon`, `winter_melon_proj`, `butter`, `kernel`, `fume`, `star_proj`, `spike_proj`, `snowball_boss`), плюс `sun.png`, `shovel.png`, `debris_pot.png`, `debris_tray.png`, `gravestone.png`, `mower_*`.
5. Оставшиеся P1-растения (`puff_shroom`, `fume_shroom`, `gloom_shroom`, `scaredy_shroom`, `sun_shroom`, `ice_shroom`, `doom_shroom`, `hypno_shroom`, `sea_shroom`, `squash`, `jalapeno`, `garlic`, `umbrella_leaf`, `magnet_shroom`, `grave_buster`, `plantern`, `blover`, `coffee_bean`, `spikeweed`, `tangle_kelp`, `cactus`, `marigold`, `lily_pad`) — либо улучшенные в 3x-суперсэмплинге с уникальными шапками/аксессуарами (чтобы не оставалось похожих клонов картофеля), а при желании пользователя можно будет позже догенерировать и их после сброса квоты.
