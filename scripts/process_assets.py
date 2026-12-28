import colorsys
import json
import math
import random
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(r"C:\Users\pport\.gemini\antigravity\scratch\anime-vs-bosses")
ARTIFACTS = Path(r"C:\Users\pport\.gemini\antigravity\brain\bd1c4206-8d29-4654-8bce-a21ff4fc7c71")
OUT_SPRITES = ROOT / "public" / "assets" / "sprites"
OUT_UNITS = OUT_SPRITES / "units"
OUT_STAGES = OUT_SPRITES / "stages"
OUT_RAW = ROOT / "assets_src" / "raw"

OUT_UNITS.mkdir(parents=True, exist_ok=True)
OUT_STAGES.mkdir(parents=True, exist_ok=True)
OUT_RAW.mkdir(parents=True, exist_ok=True)

RAW_FILES = {
    "stage_yard_day": "stage_yard_day_raw_v2_1798141612675.jpg",
    "sunflower": "sunflower_raw_1798141522850.jpg",
    "peashooter": "peashooter_raw_1798141531286.jpg",
    "snow_pea": "snow_pea_raw_1798141525748.jpg",
    "wall_nut": "wall_nut_raw_1798141536574.jpg",
    "potato_mine": "potato_mine_raw_1798141555155.jpg",
    "cherry_bomb": "cherry_bomb_raw_1798141606401.jpg",
    "meme_dog": "meme_dog_raw_1798141520154.jpg",
    "boss_basic": "boss_basic_raw_1798141560072.jpg",
    "boss_sushki": "boss_sushki_raw_v2_1798141589126.jpg",
    "boss_juice": "boss_juice_raw_1798141553765.jpg",
    "mower_lawn": "mower_lawn_raw_1798141594740.jpg",
}

# Stage 3: 12 готовых вырезанных Nano Banana спрайтов (Этап 3, PLAN.md §3.2)
RAW3 = ROOT / "assets_src" / "stage3_raw"
STAGE3_UNITS = [
    "winter_melon",
    "melon_pult",
    "cabbage_pult",
    "kernel_pult",
    "tall_nut",
    "pumpkin",
    "flower_pot",
    "torchwood",
    "cattail",
    "starfruit",
    "puff_shroom",
    "fume_shroom",
    "gloom_shroom",
    "doom_shroom",
    "squash",
    "spikeweed",
    "tangle_kelp",
    "jalapeno",
    "plantern",
    "garlic",
    "blover",
    "umbrella_leaf",
    "coffee_bean",
    "grave_buster",
    "marigold",
    "cactus",
    "boss_mini_imp",
    "boss_ash",
    "boss_pool_ducky",
]
# Спрайты, которые не перерисовываются процедурным генератором (уже из готового арта)
DERIVED_FROM_RAW = {
    "twin_sunflower",
    "repeater",
    "gatling_pea",
    "threepeater",
    *STAGE3_UNITS,
}
STAGE3_SIZE = 320


def cutout_white_bg(img: Image.Image, white_thresh: int = 234, sat_thresh: int = 26) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg(r: int, g: int, b: int) -> bool:
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mn >= white_thresh and (mx - mn) <= sat_thresh

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = px[x, y]
                if is_bg(r, g, b):
                    visited[idx] = 1
                    bg_mask[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = px[x, y]
                if is_bg(r, g, b):
                    visited[idx] = 1
                    bg_mask[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    visited[idx] = 1
                    r, g, b, _ = px[nx, ny]
                    if is_bg(r, g, b):
                        bg_mask[idx] = 1
                        q.append((nx, ny))

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg_mask[idx]:
                px[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, a = px[x, y]
                touch = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]:
                        touch += 1
                if touch > 0:
                    lum = (r + g + b) / 3.0
                    if lum > 205 and max(r, g, b) - min(r, g, b) < 28:
                        new_a = max(0, int(255 * (1.0 - (lum - 180) / 80.0)))
                        px[x, y] = (int(r * 0.45), int(g * 0.45), int(b * 0.45), new_a)
    return rgba


def fit_to_unit_canvas(rgba: Image.Image, size: int = 320, foot_y_ratio: float = 0.90, fill_ratio: float = 0.82) -> Image.Image:
    bbox = rgba.getbbox()
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if not bbox:
        return out
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    max_dim = size * fill_ratio
    scale = min(max_dim / cw, max_dim / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    dx = (size - nw) // 2
    dy = int(round(size * foot_y_ratio)) - nh
    dy = max(4, min(size - nh, dy))
    out.paste(resized, (dx, dy), resized)
    return out


def process_cutout_sprites() -> dict[str, Image.Image]:
    units: dict[str, Image.Image] = {}
    for key, fname in RAW_FILES.items():
        if key == "stage_yard_day":
            continue
        src = ARTIFACTS / fname
        if not src.exists():
            print("MISSING RAW:", src)
            continue
        im = Image.open(src)
        im.save(OUT_RAW / f"{key}.png")
        cut = cutout_white_bg(im)
        size = 320 if key.startswith("boss_") else (180 if key == "mower_lawn" else 280)
        fill = 0.84 if key.startswith("boss_") else (0.82 if key == "mower_lawn" else 0.82)
        unit = fit_to_unit_canvas(cut, size=size, foot_y_ratio=0.90, fill_ratio=fill)
        unit.save(OUT_UNITS / f"{key}.png")
        units[key] = unit

    # Wall-nut damage variants + Meme Dog chewing variant
    if "wall_nut" in units:
        wn = units["wall_nut"]
        # d1: cute forehead band-aid + shield crack (never covers face/mouth!)
        d1 = wn.copy()
        hi = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        hd = ImageDraw.Draw(hi, "RGBA")
        hd.rounded_rectangle([430, 195, 502, 226], radius=8, fill=(248, 226, 198, 245), outline=(92, 56, 36, 255), width=5)
        hd.line([(456, 200), (456, 221)], fill=(196, 152, 118, 200), width=4)
        hd.line([(476, 200), (476, 221)], fill=(196, 152, 118, 200), width=4)
        # Crack on walnut shield
        hd.line([(540, 395), (585, 455), (560, 515)], fill=(70, 38, 18, 235), width=7)
        d1 = Image.alpha_composite(d1, hi.resize((280, 280), Image.Resampling.LANCZOS))
        d1.save(OUT_UNITS / "wall_nut_d1.png")

        # d2: extra shield crack + tiny cute teardrop on cheek
        d2 = d1.copy()
        hi2 = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        hd2 = ImageDraw.Draw(hi2, "RGBA")
        hd2.ellipse([322, 278, 344, 308], fill=(130, 212, 255, 235), outline=(45, 110, 170, 255), width=4)
        hd2.line([(510, 465), (560, 525), (540, 605)], fill=(70, 38, 18, 240), width=8)
        d2 = Image.alpha_composite(d2, hi2.resize((280, 280), Image.Resampling.LANCZOS))
        d2.save(OUT_UNITS / "wall_nut_d2.png")

    if "meme_dog" in units:
        dog = units["meme_dog"]
        # Clean puffed happy chewing dog: slightly widened chubby posture + cute pink blush & crunch sparks
        wide = dog.resize((298, 272), Image.Resampling.LANCZOS)
        chew = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
        chew.paste(wide, (-9, 8), wide)
        hi = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        hd = ImageDraw.Draw(hi, "RGBA")
        # Comic crunch crumbs flying near muzzle
        for cx, cy, rr in [(680, 330, 12), (720, 370, 9), (660, 420, 10), (735, 315, 7)]:
            hd.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=(255, 218, 88, 235), outline=(120, 72, 16, 255), width=4)
        chew = Image.alpha_composite(chew, hi.resize((280, 280), Image.Resampling.LANCZOS))
        chew.save(OUT_UNITS / "meme_dog_chew.png")

    # Derive key Step 2 anime characters directly from our Nano Banana illustrations for cohesive art!
    if "sunflower" in units:
        sf = units["sunflower"]
        twin = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
        s_small = sf.resize((196, 196), Image.Resampling.LANCZOS)
        twin.paste(s_small, (0, 62), s_small)
        twin.paste(s_small, (82, 56), s_small)
        twin.save(OUT_UNITS / "twin_sunflower.png")

    if "peashooter" in units:
        ps = units["peashooter"]
        # Repeater: Peashooter-chan with energetic red ninja headband & twin-barrel vibe
        rep = ps.copy()
        rhi = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        rd = ImageDraw.Draw(rhi, "RGBA")
        rd.rounded_rectangle([240, 210, 520, 248], radius=12, fill=(220, 42, 52, 235), outline=(28, 21, 38, 255), width=6)
        rd.polygon([(245, 224), (170, 190), (195, 246)], fill=(220, 42, 52, 235), outline=(28, 21, 38, 255), width=6)
        rep = Image.alpha_composite(rep, rhi.resize((280, 280), Image.Resampling.LANCZOS))
        rep.save(OUT_UNITS / "repeater.png")

        # Gatling Pea: sleek green helmet + dual-ring muzzle on Peashooter-chan's real hand cannon!
        gat = ps.copy()
        ghi = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        gd = ImageDraw.Draw(ghi, "RGBA")
        # Tactical helmet strap & small visor badge
        gd.arc([250, 145, 535, 360], start=195, end=345, fill=(44, 96, 48, 240), width=26)
        gd.rounded_rectangle([340, 152, 435, 198], radius=12, fill=(255, 213, 79, 240), outline=(28, 21, 38, 255), width=5)
        # Triple mini-barrels cleanly emerging from the front of her cannon muzzle (x=660..718, y=418..474)
        for by in (422, 446, 470):
            gd.rounded_rectangle([636, by - 9, 718, by + 9], radius=7, fill=(64, 146, 62, 255), outline=(28, 21, 38, 255), width=5)
        gat = Image.alpha_composite(gat, ghi.resize((280, 280), Image.Resampling.LANCZOS))
        gat.save(OUT_UNITS / "gatling_pea.png")

        # Threepeater: 3 cute scaled Peashooter-chans standing in triangle formation!
        tp = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
        p_sm = ps.resize((176, 176), Image.Resampling.LANCZOS)
        tp.paste(p_sm, (16, 16), p_sm)
        tp.paste(p_sm, (80, 64), p_sm)
        tp.paste(p_sm, (22, 92), p_sm)
        tp.save(OUT_UNITS / "threepeater.png")

    if "wall_nut" in units:
        wn = units["wall_nut"]
        tn = wn.resize((260, 310), Image.Resampling.LANCZOS)
        tall = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
        tall.paste(tn, (10, -24), tn)
        tall.save(OUT_UNITS / "tall_nut.png")

    # Stage 3: 12 готовых Nano Banana спрайтов заменяют старые перекраски и временные файлы.
    # Оставшиеся ночные/спец-растения больше не перекрашиваются через hue_shift — их рисует
    # 3x-суперсэмплированный генератор make_remaining_plants() с уникальными аксессуарами.
    apply_stage3_sprites(units)
    return units


def apply_stage3_sprites(units: dict[str, Image.Image]) -> None:
    """Подключает готовые вырезанные спрайты assets_src/stage3_raw (Этап 3)."""
    for name in STAGE3_UNITS:
        src = RAW3 / f"{name}.png"
        if not src.exists():
            print("MISSING STAGE3 RAW:", src)
            continue
        im = Image.open(src).convert("RGBA")
        if name in ("boss_mini_imp", "boss_ash"):
            fill = 0.80 if name == "boss_mini_imp" else 0.82
            unit = fit_to_unit_canvas(im, size=STAGE3_SIZE, foot_y_ratio=0.90, fill_ratio=fill)
        elif name == "boss_pool_ducky":
            unit = im.resize((STAGE3_SIZE, STAGE3_SIZE), Image.Resampling.LANCZOS)
        elif name in ("flower_pot", "pumpkin"):
            unit = fit_to_unit_canvas(im, size=280, foot_y_ratio=0.92, fill_ratio=0.88)
        elif name in ("umbrella_leaf", "spikeweed"):
            unit = fit_to_unit_canvas(im, size=280, foot_y_ratio=0.90, fill_ratio=0.89)
        elif name in ("squash", "grave_buster"):
            unit = fit_to_unit_canvas(im, size=280, foot_y_ratio=0.91, fill_ratio=0.86)
        else:
            unit = fit_to_unit_canvas(im, size=280, foot_y_ratio=0.90, fill_ratio=0.84)
        unit.save(OUT_UNITS / f"{name}.png")
        units[name] = unit
    # pot_icon — высокий горшок новой отрисовки вместо плоской векторной трапеции
    pot = units.get("flower_pot")
    if pot is not None:
        pot.save(OUT_UNITS / "pot_icon.png")


def make_boss_variants(units: dict[str, Image.Image]) -> None:
    base = units["boss_basic"].copy()
    w, h = base.size

    # boss_cola
    cola = base.copy()
    hi = Image.new("RGBA", (240, 300), (0, 0, 0, 0))
    cd = ImageDraw.Draw(hi, "RGBA")
    cd.rounded_rectangle([68, 86, 172, 268], radius=26, fill=(210, 22, 34, 255), outline=(28, 21, 38, 255), width=11)
    cd.rounded_rectangle([78, 96, 108, 258], radius=12, fill=(246, 86, 92, 210))
    cd.rounded_rectangle([142, 96, 164, 258], radius=10, fill=(145, 10, 18, 170))
    cd.rounded_rectangle([74, 72, 166, 102], radius=10, fill=(208, 218, 232, 255), outline=(28, 21, 38, 255), width=9)
    cd.line([(76, 166), (118, 188), (164, 154)], fill=(255, 255, 255, 245), width=14)
    for ox, oy, rr in [(106, 48, 22), (76, 32, 16), (132, 28, 14), (56, 14, 10), (146, 10, 11)]:
        cd.ellipse([ox - rr, oy - rr, ox + rr, oy + rr], fill=(245, 252, 255, 238), outline=(110, 182, 230, 210), width=5)
    can = hi.resize((80, 100), Image.Resampling.LANCZOS).rotate(22, resample=Image.Resampling.BICUBIC, expand=True)
    cola.paste(can, (30, 96), can)
    cola.save(OUT_UNITS / "boss_cola.png")

    # boss_headshake
    ghost_l = base.copy()
    ghost_r = base.copy()
    ghost_l.putalpha(ghost_l.getchannel("A").point(lambda a: int(a * 0.24)))
    ghost_r.putalpha(ghost_r.getchannel("A").point(lambda a: int(a * 0.24)))
    hs_canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hs_canvas.paste(ghost_l, (-14, 0), ghost_l)
    hs_canvas.paste(ghost_r, (14, 0), ghost_r)
    hs_canvas.paste(base, (0, 0), base)
    arcs = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    ad = ImageDraw.Draw(arcs, "RGBA")
    ad.arc([156, 78, 256, 286], start=132, end=228, fill=(255, 224, 130, 235), width=11)
    ad.arc([120, 104, 210, 262], start=136, end=224, fill=(255, 255, 255, 215), width=8)
    ad.arc([642, 78, 742, 286], start=-48, end=48, fill=(255, 224, 130, 235), width=11)
    ad.arc([688, 104, 778, 262], start=-44, end=44, fill=(255, 255, 255, 215), width=8)
    hs_canvas = Image.alpha_composite(hs_canvas, arcs.resize((w, h), Image.Resampling.LANCZOS))
    hs_canvas.save(OUT_UNITS / "boss_headshake.png")

    # boss_bucket_pot (3x supersampled pot + tinsel)
    pot_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pot_hi, "RGBA")
    pd.rounded_rectangle([320, 36, 636, 218], radius=34, fill=(168, 186, 206, 255), outline=(28, 21, 38, 255), width=12)
    pd.rounded_rectangle([346, 56, 420, 198], radius=16, fill=(228, 240, 252, 185))
    pd.rounded_rectangle([290, 180, 666, 228], radius=18, fill=(138, 154, 174, 255), outline=(28, 21, 38, 255), width=11)
    pd.arc([302, 162, 654, 220], start=0, end=180, fill=(229, 57, 53, 255), width=16)
    pot = Image.alpha_composite(base, pot_hi.resize((w, h), Image.Resampling.LANCZOS))
    pot.save(OUT_UNITS / "boss_bucket_pot.png")

    # boss_tray_shield (3x supersampled steel mesh tray)
    sh_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh_hi, "RGBA")
    sd.rounded_rectangle([120, 354, 384, 726], radius=34, fill=(185, 200, 215, 240), outline=(28, 21, 38, 255), width=14)
    sd.rounded_rectangle([148, 384, 356, 696], radius=22, fill=(130, 148, 166, 215), outline=(80, 96, 112, 255), width=6)
    for gx in range(168, 348, 34):
        sd.line([(gx, 396), (gx, 684)], fill=(65, 78, 92, 170), width=5)
    for gy in range(408, 684, 38):
        sd.line([(160, gy), (344, gy)], fill=(65, 78, 92, 170), width=5)
    shield = Image.alpha_composite(base, sh_hi.resize((w, h), Image.Resampling.LANCZOS))
    shield.save(OUT_UNITS / "boss_tray_shield.png")

    # boss_garland_flag (3x supersampled flag pole & glowing star)
    fl_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fl_hi, "RGBA")
    fd.line([(204, 54), (234, 594)], fill=(28, 21, 38, 255), width=26)
    fd.line([(204, 54), (234, 594)], fill=(136, 84, 42, 255), width=16)
    fd.polygon([(210, 66), (504, 132), (462, 204), (504, 276), (216, 258)], fill=(220, 42, 48, 255), outline=(28, 21, 38, 255), width=12)
    fd.ellipse([306, 126, 390, 210], fill=(255, 213, 79, 255), outline=(28, 21, 38, 255), width=8)
    flag = Image.alpha_composite(base, fl_hi.resize((w, h), Image.Resampling.LANCZOS))
    flag.save(OUT_UNITS / "boss_garland_flag.png")

    # boss_pool_ducky: теперь используется готовый Nano Banana спрайт из STAGE3_UNITS
    # boss_snow_sled
    sled = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sled.paste(base.resize((int(w * 0.92), int(h * 0.92)), Image.Resampling.LANCZOS), (14, 0))
    sl_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    sd2 = ImageDraw.Draw(sl_hi, "RGBA")
    sd2.rounded_rectangle([126, 744, 804, 822], radius=28, fill=(38, 142, 225, 255), outline=(28, 21, 38, 255), width=12)
    sd2.arc([72, 702, 210, 858], start=90, end=270, fill=(215, 235, 250, 255), width=16)
    sd2.line([(138, 852), (822, 852)], fill=(205, 225, 245, 255), width=16)
    sled = Image.alpha_composite(sled, sl_hi.resize((w, h), Image.Resampling.LANCZOS))
    sled.save(OUT_UNITS / "boss_snow_sled.png")

    # boss_mega_gargantuar
    mega = base.copy().resize((360, 360), Image.Resampling.LANCZOS)
    mg_hi = Image.new("RGBA", (1080, 1080), (0, 0, 0, 0))
    md = ImageDraw.Draw(mg_hi, "RGBA")
    md.polygon([(615, 135), (810, 555), (465, 585)], fill=(38, 138, 66, 255), outline=(28, 21, 38, 255), width=14)
    md.polygon([(615, 75), (765, 375), (495, 396)], fill=(48, 162, 78, 255), outline=(28, 21, 38, 255), width=12)
    for bx, by, col in [(600, 225, (235, 55, 55)), (675, 375, (255, 215, 64)), (555, 465, (64, 196, 255)), (720, 504, (235, 55, 55))]:
        md.ellipse([bx - 22, by - 22, bx + 22, by + 22], fill=(*col, 255), outline=(28, 21, 38, 255), width=6)
    mega = Image.alpha_composite(mega, mg_hi.resize((360, 360), Image.Resampling.LANCZOS))
    mega.save(OUT_UNITS / "boss_mega_gargantuar.png")

    # boss_super_snowmobile
    super_boss = Image.new("RGBA", (380, 360), (0, 0, 0, 0))
    super_boss.paste(base.resize((300, 300), Image.Resampling.LANCZOS), (60, 4))
    sb_hi = Image.new("RGBA", (1140, 1080), (0, 0, 0, 0))
    sb = ImageDraw.Draw(sb_hi, "RGBA")
    sb.rounded_rectangle([72, 630, 1008, 924], radius=68, fill=(180, 28, 38, 255), outline=(28, 21, 38, 255), width=16)
    sb.rounded_rectangle([126, 558, 456, 696], radius=40, fill=(120, 210, 255, 220), outline=(28, 21, 38, 255), width=12)
    sb.rounded_rectangle([144, 852, 978, 972], radius=40, fill=(45, 52, 66, 255), outline=(28, 21, 38, 255), width=14)
    for wx in (240, 435, 630, 825):
        sb.ellipse([wx - 46, 864, wx + 46, 960], fill=(120, 134, 154, 255), outline=(28, 21, 38, 255), width=9)
    super_boss = Image.alpha_composite(super_boss, sb_hi.resize((380, 360), Image.Resampling.LANCZOS))
    super_boss.save(OUT_UNITS / "boss_super_snowmobile.png")


def make_zombie_parts_and_debris(units: dict[str, Image.Image]) -> None:
    if "boss_basic" not in units:
        return
    base = units["boss_basic"].convert("RGBA")
    w, h = base.size  # 320x320
    px_base = base.load()

    # 1. Clean single outstretched left arm cutout (ends cleanly at torn sleeve oval)
    arm_box = (55, 100, 129, 142)
    arm_crop = base.crop(arm_box).copy()
    arm_px = arm_crop.load()
    for yy in range(arm_crop.height):
        gy = 100 + yy
        for xx in range(arm_crop.width):
            gx = 55 + xx
            if (gy >= 122 and gx >= 118) or (gy >= 128 and gx >= 96) or gx >= 124:
                arm_px[xx, yy] = (0, 0, 0, 0)
    arm_torn = Image.new("RGBA", arm_crop.size, (0, 0, 0, 0))
    atd = ImageDraw.Draw(arm_torn, "RGBA")
    atd.ellipse([60, 4, 72, 24], fill=(54, 54, 58, 255), outline=(24, 22, 28, 255), width=2)
    arm_crop.paste(arm_torn, (0, 0), arm_torn)
    arm_out = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    arm_bb = arm_crop.getbbox()
    if arm_bb:
        ac = arm_crop.crop(arm_bb)
        sc = min(104 / ac.width, 104 / ac.height)
        arz = ac.resize((max(1, int(ac.width * sc)), max(1, int(ac.height * sc))), Image.Resampling.LANCZOS)
        arm_out.paste(arz, ((128 - arz.width) // 2, (128 - arz.height) // 2), arz)
    arm_out.save(OUT_UNITS / "zombie_arm.png")

    # 2. Clean whole zombie head cutout (no loose neck pixels or shoulder cloth)
    head_box = (126, 24, 222, 114)
    head_crop = base.crop(head_box).copy()
    hpx = head_crop.load()
    for yy in range(head_crop.height):
        gy = 24 + yy
        for xx in range(head_crop.width):
            gx = 126 + xx
            r, g, b, a = hpx[xx, yy]
            if a == 0:
                continue
            is_dark = max(r, g, b) < 92
            if gy >= 84 and ((gx < 146 and gy > 96) or (gx > 192 and is_dark) or gy >= 111):
                hpx[xx, yy] = (0, 0, 0, 0)
            elif gy >= 103 and is_dark:
                # Only keep crisp outline pixels directly touching zombie skin
                touch_skin = False
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        nx, ny = gx + dx, gy + dy
                        if 0 <= nx < w and 0 <= ny < h:
                            nr, ng, nb, na = px_base[nx, ny]
                            if na > 40 and ng > nb + 12 and ng > 108:
                                touch_skin = True
                                break
                    if touch_skin:
                        break
                if not touch_skin:
                    hpx[xx, yy] = (0, 0, 0, 0)
    head_out = Image.new("RGBA", (140, 140), (0, 0, 0, 0))
    head_bb = head_crop.getbbox()
    if head_bb:
        hc = head_crop.crop(head_bb)
        sc = min(114 / hc.width, 114 / hc.height)
        hrz = hc.resize((max(1, int(hc.width * sc)), max(1, int(hc.height * sc))), Image.Resampling.LANCZOS)
        head_out.paste(hrz, ((140 - hrz.width) // 2, (140 - hrz.height) // 2), hrz)
    head_out.save(OUT_UNITS / "zombie_head.png")

    # 3. Armless boss_basic (follows exact top-left slope of front hand leaving 2px natural outline)
    armless = base.copy()
    apx = armless.load()
    for yy in range(96, 144):
        if yy < 119:
            limit_x = 137
        elif yy <= 132:
            limit_x = max(100, int(round(135 - (yy - 119) * 2.2)))
        else:
            limit_x = 96
        for xx in range(52, limit_x):
            apx[xx, yy] = (0, 0, 0, 0)
    armless.save(OUT_UNITS / "boss_basic_armless.png")

    # 4. Headless boss_basic (keeps real painted shoulders/collar intact while bridging back hood gap)
    headless = base.copy()
    hlpx = headless.load()
    for yy in range(18, 115):
        for xx in range(122, 236):
            r, g, b, a = hlpx[xx, yy]
            if a == 0:
                continue
            is_shoulder_or_collar = (yy >= 102 and xx < 152 and max(r, g, b) < 92) or (yy >= 111 and xx < 168 and max(r, g, b) < 92)
            is_back_hood = yy >= 86 and xx >= 202 and max(r, g, b) < 88
            if not is_shoulder_or_collar and not is_back_hood:
                hlpx[xx, yy] = (0, 0, 0, 0)
    hood_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hood_hi, "RGBA")
    hd.rectangle([558, 294, 624, 362], fill=(42, 42, 48, 255))
    hd.chord([444, 276, 656, 404], start=180, end=360, fill=(52, 52, 56, 255), outline=(22, 20, 28, 255), width=6)
    hd.ellipse([448, 320, 594, 358], fill=(34, 34, 40, 255), outline=(22, 20, 28, 255), width=6)
    hd.ellipse([482, 328, 552, 350], fill=(96, 112, 86, 255))
    headless = Image.alpha_composite(hood_hi.resize((w, h), Image.Resampling.LANCZOS), headless)
    headless.save(OUT_UNITS / "boss_basic_headless.png")

    # 5. Armor drop debris sprites: pot & serving tray
    pot_d = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    pdd = ImageDraw.Draw(pot_d, "RGBA")
    pdd.rounded_rectangle([24, 34, 104, 90], radius=12, fill=(168, 186, 206, 255), outline=(28, 21, 38, 255), width=4)
    pdd.rounded_rectangle([18, 80, 110, 96], radius=6, fill=(138, 154, 174, 255), outline=(28, 21, 38, 255), width=4)
    pdd.arc([22, 74, 106, 94], start=0, end=180, fill=(229, 57, 53, 255), width=5)
    pot_d.save(OUT_UNITS / "debris_pot.png")

    tray_d = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    trd = ImageDraw.Draw(tray_d, "RGBA")
    trd.rounded_rectangle([28, 16, 100, 112], radius=12, fill=(185, 200, 215, 255), outline=(28, 21, 38, 255), width=4)
    trd.rounded_rectangle([38, 26, 90, 102], radius=8, fill=(130, 148, 166, 255), outline=(80, 96, 112, 255), width=3)
    tray_d.save(OUT_UNITS / "debris_tray.png")


def _is_anime_skin(h_deg: float, s: float, v: float) -> bool:
    """Protects warm peach anime skin tones and rosy blush during palette shifts."""
    if 8.0 <= h_deg <= 38.0 and s <= 0.45 and v >= 0.64:
        return True
    if (h_deg >= 342.0 or h_deg < 8.0) and s <= 0.36 and v >= 0.70:
        return True
    return False


def _in_hue_ranges(h_deg: float, ranges: list[tuple[float, float]] | None) -> bool:
    if not ranges:
        return True
    for lo, hi in ranges:
        if lo <= hi:
            if lo <= h_deg <= hi:
                return True
        else:
            if h_deg >= lo or h_deg <= hi:
                return True
    return False


def recolor_nano_sprite(
    base: Image.Image,
    pixel_fn,
    *,
    min_sat: float = 0.14,
    min_val: float = 0.12,
    protect_skin: bool = True,
    face_ellipse: tuple[float, float, float, float] | None = None,
) -> Image.Image:
    """Applies clean HSV palette transformation over a Nano Banana base sprite."""
    out = base.copy().convert("RGBA")
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 12:
                continue
            if face_ellipse is not None:
                cx, cy, rx, ry = face_ellipse
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0:
                    continue
            h0, s0, v0 = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            h_deg = h0 * 360.0
            if s0 < min_sat or v0 < min_val:
                continue
            if protect_skin and _is_anime_skin(h_deg, s0, v0):
                continue
            res = pixel_fn(x, y, h_deg, s0, v0)
            if res is None:
                continue
            nh_deg, ns, nv = res
            nr, ng, nb = colorsys.hsv_to_rgb((nh_deg % 360.0) / 360.0, max(0.0, min(1.0, ns)), max(0.0, min(1.0, nv)))
            px[x, y] = (int(round(nr * 255)), int(round(ng * 255)), int(round(nb * 255)), a)
    return out


def _strip_brown_sliver(im: Image.Image, x0: int, y0: int, x1: int, y1: int, strip_green: bool = False) -> Image.Image:
    """Erases leftover wooden catapult sling/crate corners without touching desired clothes/skin."""
    out = im.copy()
    px = out.load()
    for y in range(max(0, y0), min(out.height, y1)):
        for x in range(max(0, x0), min(out.width, x1)):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h0, s0, v0 = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            hd = h0 * 360.0
            if (10.0 <= hd <= 52.0 and v0 < 0.78 and s0 >= 0.16) or v0 < 0.28:
                px[x, y] = (0, 0, 0, 0)
            elif strip_green and 68.0 <= hd <= 155.0 and x < 104:
                px[x, y] = (0, 0, 0, 0)
    return out


def _draw_prop_layer(fn, size: int = 280, scale: int = 3) -> Image.Image:
    hi = Image.new("RGBA", (size * scale, size * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(hi, "RGBA")
    fn(d, scale)
    return hi.resize((size, size), Image.Resampling.LANCZOS)


def _scale_on_canvas(im: Image.Image, fill: float = 0.84, foot_y: float = 0.90, size: int = 280) -> Image.Image:
    cut = im.crop(im.getbbox()) if im.getbbox() else im
    return fit_to_unit_canvas(cut, size=size, foot_y_ratio=foot_y, fill_ratio=fill)


def make_clean_lily_pad() -> Image.Image:
    """3x supersampled hand-inked emerald New Year lily pad with sealed V-notch and pink winter lotus."""
    S = 3
    W = 280 * S
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    ink = (28, 21, 38, 255)
    # 1. Clean pieslice leaves exact V-notch open on the right edge (start=22 deg, end=340 deg)
    d.pieslice([56, 484, 784, 756], start=22, end=340, fill=(28, 96, 52, 255), outline=ink, width=14)
    d.pieslice([56, 466, 784, 736], start=22, end=340, fill=(54, 168, 84, 255), outline=ink, width=14)
    d.pieslice([92, 488, 748, 708], start=24, end=338, fill=(82, 198, 104, 235))
    d.pieslice([144, 514, 688, 672], start=26, end=336, fill=(108, 218, 122, 180))
    # 2. Sculpted radial leaf veins (avoiding open wedge!)
    cx, cy = 420, 601
    for ang_deg in (55, 95, 140, 175, 210, 245, 280, 315):
        rad = math.radians(ang_deg)
        d.line([(cx, cy), (cx + math.cos(rad) * 280, cy + math.sin(rad) * 96)], fill=(42, 144, 68, 195), width=9)
        d.line([(cx, cy), (cx + math.cos(rad) * 265, cy + math.sin(rad) * 88)], fill=(154, 240, 152, 155), width=4)
    # 3. Bold PopCap ink outline along top & notch radii
    d.pieslice([56, 466, 784, 736], start=22, end=340, outline=ink, width=14)
    d.arc([74, 478, 766, 722], start=150, end=255, fill=(224, 252, 242, 210), width=8)
    # 4. Cute layered pink winter lotus blossom at back-right edge (leaves middle clear for plants!)
    lx, ly = 564, 466
    for (ox, oy, rx, ry, col) in [
        (-46, 16, 48, 30, (238, 126, 174, 255)),
        (46, 16, 48, 30, (238, 126, 174, 255)),
        (-28, -4, 40, 38, (250, 160, 200, 255)),
        (28, -4, 40, 38, (250, 160, 200, 255)),
        (0, -16, 36, 44, (255, 196, 224, 255)),
    ]:
        d.ellipse([lx + ox - rx, ly + oy - ry, lx + ox + rx, ly + oy + ry], fill=col, outline=ink, width=9)
    d.ellipse([lx - 18, ly - 10, lx + 18, ly + 16], fill=(255, 224, 102, 255), outline=ink, width=6)
    return im.resize((280, 280), Image.Resampling.LANCZOS)


def make_remaining_plants(units: dict[str, Image.Image]) -> None:
    """Derives the remaining shroom hats, split_pea, and clean lily_pad after all unique Nano Banana models."""
    ink = (28, 21, 38, 255)

    def save(name: str, im: Image.Image) -> None:
        im.save(OUT_UNITS / f"{name}.png")
        units[name] = im

    puff = units["puff_shroom"]
    fume = units["fume_shroom"]
    pea = units["peashooter"]

    def _cap_curve_y(x: int) -> float:
        """Exact arched underside curve of puff_shroom mushroom cap (leaves bangs intact)."""
        return 82.0 + 26.0 * (((x - 140.0) / 72.0) ** 2)

    # 1. sun_shroom: compact golden-amber mushroom girl + cozy sun pearl charm
    sun_s = recolor_nano_sprite(
        puff,
        lambda x, y, hd, s, v: (44.0, min(1.0, s * 1.18), min(1.0, v * 1.14)) if _in_hue_ranges(hd, [(228, 330)]) else None,
        min_sat=0.14,
    )
    sun_s = _scale_on_canvas(sun_s, fill=0.75, foot_y=0.90)
    def draw_sun_orb(d, sc):
        cx, cy = 224 * sc, 166 * sc
        for k in range(8):
            ang = k * math.pi / 4
            d.polygon(
                [
                    (cx + math.cos(ang) * 18 * sc, cy + math.sin(ang) * 18 * sc),
                    (cx + math.cos(ang + 0.3) * 10 * sc, cy + math.sin(ang + 0.3) * 10 * sc),
                    (cx + math.cos(ang - 0.3) * 10 * sc, cy + math.sin(ang - 0.3) * 10 * sc),
                ],
                fill=(255, 206, 52, 240),
                outline=(176, 98, 8, 255),
                width=2 * sc,
            )
        d.ellipse([cx - 11 * sc, cy - 11 * sc, cx + 11 * sc, cy + 11 * sc], fill=(255, 232, 82, 255), outline=(176, 98, 8, 255), width=2 * sc)
    save("sun_shroom", Image.alpha_composite(sun_s, _draw_prop_layer(draw_sun_orb)))

    # 2. ice_shroom: glacier-cyan mushroom girl + crisp brim icicles attached right to hat rim
    ice_s = recolor_nano_sprite(
        puff,
        lambda x, y, hd, s, v: (196.0, min(1.0, s * 0.96), min(1.0, v * 1.14)) if _in_hue_ranges(hd, [(228, 330)]) else None,
        min_sat=0.14,
    )
    def draw_icicles(d, sc):
        for ix, iy, ih in [(66, 98, 15), (84, 92, 12), (194, 92, 12), (210, 98, 15)]:
            d.polygon(
                [(ix * sc - 4 * sc, iy * sc), (ix * sc, (iy + ih) * sc), (ix * sc + 4 * sc, iy * sc)],
                fill=(188, 240, 255, 245),
                outline=(42, 96, 152, 255),
                width=2 * sc,
            )
    save("ice_shroom", Image.alpha_composite(ice_s, _draw_prop_layer(draw_icicles)))

    # 3. sea_shroom: compact aqua-teal mushroom girl + translucent crystal puddle ripple
    sea_s = recolor_nano_sprite(
        puff,
        lambda x, y, hd, s, v: (166.0, min(1.0, s * 1.12), min(1.0, v * 1.04)) if _in_hue_ranges(hd, [(228, 330)]) else None,
        min_sat=0.14,
    )
    sea_s = _scale_on_canvas(sea_s, fill=0.76, foot_y=0.88)
    def draw_water_ring(d, sc):
        d.ellipse([66 * sc, 232 * sc, 214 * sc, 264 * sc], fill=(64, 212, 236, 110), outline=(196, 248, 255, 225), width=3 * sc)
        d.ellipse([88 * sc, 240 * sc, 192 * sc, 258 * sc], outline=(235, 252, 255, 190), width=2 * sc)
    save("sea_shroom", Image.alpha_composite(_draw_prop_layer(draw_water_ring), sea_s))

    # 4. hypno_shroom: neon magenta cap + psychedelic cyan coat + spiral badges on cap spots
    def hypno_px(x, y, hd, s, v):
        if not _in_hue_ranges(hd, [(228, 330)]):
            return None
        if y < 154:
            return (318.0, min(1.0, s * 1.25), min(1.0, v * 1.08))
        return (184.0, min(1.0, s * 1.22), min(1.0, v * 1.08))
    hyp = recolor_nano_sprite(puff, hypno_px, min_sat=0.14)
    def draw_hypno_swirls(d, sc):
        for sx, sy, sr in [(100, 56, 11), (168, 52, 10)]:
            d.ellipse([(sx - sr) * sc, (sy - sr) * sc, (sx + sr) * sc, (sy + sr) * sc], fill=(255, 178, 248, 235), outline=(72, 24, 104, 255), width=2 * sc)
            d.ellipse([(sx - sr * 0.56) * sc, (sy - sr * 0.56) * sc, (sx + sr * 0.56) * sc, (sy + sr * 0.56) * sc], outline=(24, 220, 246, 255), width=2 * sc)
            d.ellipse([(sx - 2.5) * sc, (sy - 2.5) * sc, (sx + 2.5) * sc, (sy + 2.5) * sc], fill=(240, 42, 172, 255))
    save("hypno_shroom", Image.alpha_composite(hyp, _draw_prop_layer(draw_hypno_swirls)))

    # 5. magnet_shroom: ruby cap/boots (follows arched cap brim!) + clean silver hair/coat + U-magnet beside hand
    def magnet_px(x, y, hd, s, v):
        if not _in_hue_ranges(hd, [(228, 330)]):
            return None
        if y < _cap_curve_y(x) or y >= 224:
            return (354.0, min(1.0, s * 1.28), min(1.0, v * 1.02))
        return (216.0, s * 0.22, min(1.0, v * 0.96))
    mag = recolor_nano_sprite(puff, magnet_px, min_sat=0.14)
    def draw_magnet(d, sc):
        d.arc([204 * sc, 126 * sc, 256 * sc, 184 * sc], start=-90, end=90, fill=(214, 44, 58, 255), width=11 * sc)
        d.rounded_rectangle([198 * sc, 122 * sc, 220 * sc, 138 * sc], radius=3 * sc, fill=(226, 232, 242, 255), outline=ink, width=2 * sc)
        d.rounded_rectangle([198 * sc, 170 * sc, 220 * sc, 186 * sc], radius=3 * sc, fill=(226, 232, 242, 255), outline=ink, width=2 * sc)
        for sx, sy in [(254, 118), (262, 152)]:
            d.line([((sx - 5) * sc, sy * sc), ((sx + 5) * sc, sy * sc)], fill=(120, 225, 255, 240), width=2 * sc)
            d.line([(sx * sc, (sy - 5) * sc), (sx * sc, (sy + 5) * sc)], fill=(120, 225, 255, 240), width=2 * sc)
    save("magnet_shroom", Image.alpha_composite(mag, _draw_prop_layer(draw_magnet)))

    # 6. scaredy_shroom: slim lavender pastel fume_shroom + anime cyan sweatdrop & tremble lines
    scar = recolor_nano_sprite(
        fume,
        lambda x, y, hd, s, v: (252.0, s * 0.66, min(1.0, v * 1.12)) if _in_hue_ranges(hd, [(228, 330)]) else None,
        min_sat=0.14,
    )
    scar_bb = scar.crop(scar.getbbox())
    thin_w = max(1, int(round(scar_bb.width * 0.85)))
    thin_h = max(1, int(round(scar_bb.height * 1.02)))
    scar_thin = scar_bb.resize((thin_w, thin_h), Image.Resampling.LANCZOS)
    scar_c = fit_to_unit_canvas(scar_thin, size=280, foot_y_ratio=0.90, fill_ratio=0.84)
    def draw_scared_marks(d, sc):
        d.polygon([(192 * sc, 112 * sc), (185 * sc, 128 * sc), (199 * sc, 128 * sc)], fill=(96, 206, 255, 245), outline=(28, 72, 130, 255), width=2 * sc)
        d.ellipse([185 * sc, 122 * sc, 199 * sc, 135 * sc], fill=(96, 206, 255, 245), outline=(28, 72, 130, 255), width=2 * sc)
        d.arc([58 * sc, 48 * sc, 78 * sc, 82 * sc], start=110, end=250, fill=(140, 122, 210, 220), width=3 * sc)
    save("scaredy_shroom", Image.alpha_composite(scar_c, _draw_prop_layer(draw_scared_marks)))

    # 7. split_pea: emerald peashooter + seamlessly tucked rear pea cannon behind left shoulder
    sp_front = recolor_nano_sprite(
        pea,
        lambda x, y, hd, s, v: (116.0, min(1.0, s * 1.12), v * 0.96) if _in_hue_ranges(hd, [(70, 168)]) else None,
    )
    cannon_crop = sp_front.crop((164, 116, 232, 164)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    cw, ch = cannon_crop.size
    small_rear = cannon_crop.resize((round(cw * 0.88), round(ch * 0.88)), Image.Resampling.LANCZOS)
    rear_layer = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
    rear_layer.paste(small_rear, (58, 122), small_rear)
    sp_combined = Image.alpha_composite(rear_layer, sp_front)
    def draw_split_bow(d, sc):
        d.polygon([(118 * sc, 42 * sc), (132 * sc, 48 * sc), (118 * sc, 54 * sc)], fill=(224, 52, 62, 255), outline=ink, width=2 * sc)
        d.polygon([(146 * sc, 42 * sc), (132 * sc, 48 * sc), (146 * sc, 54 * sc)], fill=(224, 52, 62, 255), outline=ink, width=2 * sc)
        d.ellipse([128 * sc, 44 * sc, 136 * sc, 52 * sc], fill=(255, 214, 62, 255), outline=ink, width=2 * sc)
    save("split_pea", Image.alpha_composite(sp_combined, _draw_prop_layer(draw_split_bow)))

    # 8. lily_pad: rich 3x emerald PvZ lily pad with pink lotus bud
    save("lily_pad", make_clean_lily_pad())


def make_props_and_projectiles() -> None:
    mower = Image.open(OUT_UNITS / "mower_lawn.png")
    pool_m = mower.copy()
    px = pool_m.load()
    w, h = pool_m.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r > g + 35 and r > b + 35:
                px[x, y] = (int(b * 0.8), int(g * 1.1 + 95), min(255, r + 30), a)
    pool_m.save(OUT_UNITS / "mower_pool.png")

    roof_m = mower.copy()
    px2 = roof_m.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px2[x, y]
            if a > 0 and r > g + 35 and r > b + 35:
                px2[x, y] = (min(255, r + 15), min(255, g + 145), 35, a)
    roof_m.save(OUT_UNITS / "mower_roof.png")

    # Stage 3: снаряды и солнце — 3x-суперсэмплинг 384 -> 128 px вместо старых 80x80 заглушек
    S = 384
    def down(im: Image.Image, name: str) -> None:
        im.resize((128, 128), Image.Resampling.LANCZOS).save(OUT_UNITS / f"{name}.png")

    def orb(name: str, c1, c2, outline, decor: str = "none") -> None:
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(im, "RGBA")
        cx = cy = S // 2
        r = 128
        if decor == "puff":
            for (ox, oy, rr) in [(-74, -42, 54), (62, -58, 48), (80, 26, 52), (-22, 70, 54), (-92, 42, 44), (20, -10, 80)]:
                d.ellipse([cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr], fill=(*c1, 248), outline=(*outline, 255), width=12)
            for (ox, oy, rr) in [(-46, -30, 22), (54, -40, 20), (34, 40, 24)]:
                d.ellipse([cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr], fill=(*c2, 235))
            down(im, name)
            return
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*c1, 255), outline=(*outline, 255), width=16)
        d.ellipse([cx - r + 34, cy - r + 26, cx + r - 56, cy - 6], fill=(*c2, 235))
        d.ellipse([cx - 82, cy - 92, cx - 18, cy - 28], fill=(255, 255, 255, 228))
        if decor == "leaf":
            d.ellipse([cx + 18, cy - r - 58, cx + 96, cy - r + 22], fill=(76, 178, 66, 255), outline=(*outline, 255), width=12)
            d.line([(cx + 30, cy - r - 34), (cx + 84, cy - r - 4)], fill=(200, 244, 168, 210), width=9)
        elif decor == "stripes":
            for k in (-1, 0, 1):
                d.arc([cx - r + 20, cy - r + 26 + k * 46, cx + r - 20, cy + r - 26 + k * 46], 205, 335, fill=(*outline, 190), width=15)
        elif decor == "ice":
            for ang in range(0, 360, 45):
                rad = math.radians(ang)
                d.line(
                    [(cx + math.cos(rad) * 44, cy + math.sin(rad) * 44), (cx + math.cos(rad) * 112, cy + math.sin(rad) * 112)],
                    fill=(240, 252, 255, 210),
                    width=12,
                )
        elif decor == "snow":
            for (ox, oy, rr) in [(-60, -70, 40), (56, -20, 34), (-40, 60, 36), (70, 60, 30)]:
                d.ellipse([cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr], fill=(236, 248, 255, 255), outline=(*outline, 255), width=12)
        down(im, name)

    orb("pea", (82, 205, 58), (146, 242, 96), (25, 84, 20), "leaf")
    orb("snow_pea_proj", (75, 198, 248), (178, 242, 255), (20, 84, 130), "ice")
    orb("cabbage", (104, 190, 86), (176, 232, 140), (24, 72, 22), "stripes")
    orb("melon", (54, 146, 62), (118, 208, 102), (20, 65, 26), "stripes")
    orb("winter_melon_proj", (66, 175, 238), (186, 240, 255), (20, 74, 126), "stripes")
    orb("snowball_boss", (215, 240, 255), (255, 255, 255), (80, 130, 175), "snow")
    orb("fume", (186, 104, 240), (230, 186, 255), (82, 28, 128), "puff")

    ker = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    kd = ImageDraw.Draw(ker, "RGBA")
    kd.ellipse([84, 110, 300, 292], fill=(245, 205, 56, 255), outline=(140, 95, 12, 255), width=16)
    kd.ellipse([120, 140, 214, 220], fill=(255, 238, 130, 235))
    kd.ellipse([112, 96, 150, 140], fill=(255, 238, 130, 255), outline=(140, 95, 12, 255), width=10)
    down(ker, "kernel")

    butter = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(butter, "RGBA")
    bd.rounded_rectangle([70, 96, 314, 288], radius=36, fill=(255, 214, 64, 255), outline=(140, 88, 10, 255), width=16)
    bd.rounded_rectangle([94, 120, 290, 190], radius=20, fill=(255, 244, 160, 240))
    bd.arc([180, 210, 270, 292], start=10, end=170, fill=(255, 244, 160, 230), width=10)
    down(butter, "butter")

    star = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    st = ImageDraw.Draw(star, "RGBA")
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = 150 if i % 2 == 0 else 68
        pts.append((S // 2 + math.cos(ang) * rad, S // 2 + 8 + math.sin(ang) * rad))
    st.polygon(pts, fill=(255, 218, 48, 255), outline=(156, 98, 8, 255), width=16)
    st.ellipse([S // 2 - 26, S // 2 - 18, S // 2 + 26, S // 2 + 34], fill=(255, 248, 190, 230))
    down(star, "star_proj")

    spike = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sp = ImageDraw.Draw(spike, "RGBA")
    sp.polygon([(44, 150), (336, 192), (44, 240), (92, 195)], fill=(210, 46, 54, 255), outline=(50, 12, 18, 255), width=12)
    sp.polygon([(44, 160), (60, 150), (72, 196), (60, 240), (44, 230), (58, 195)], fill=(255, 236, 236, 255))
    down(spike, "spike_proj")

    sun = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun, "RGBA")
    for k in range(12):
        ang = k * math.pi / 6
        x1, y1 = 192 + math.cos(ang) * 176, 192 + math.sin(ang) * 176
        x2, y2 = 192 + math.cos(ang + 0.2) * 112, 192 + math.sin(ang + 0.2) * 112
        x3, y3 = 192 + math.cos(ang - 0.2) * 112, 192 + math.sin(ang - 0.2) * 112
        sd.polygon([(x1, y1), (x2, y2), (x3, y3)], fill=(255, 200, 35, 242), outline=(210, 120, 10, 255), width=8)
    sd.ellipse([70, 70, 314, 314], fill=(255, 224, 65, 255), outline=(215, 130, 15, 255), width=14)
    sd.ellipse([104, 92, 282, 270], fill=(255, 244, 130, 232))
    sd.ellipse([128, 116, 204, 188], fill=(255, 255, 235, 215))
    down(sun, "sun")

    grave = Image.new("RGBA", (220, 220), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grave, "RGBA")
    gd.rounded_rectangle([42, 46, 178, 198], radius=48, fill=(104, 124, 152, 255), outline=(28, 21, 38, 255), width=6)
    gd.ellipse([36, 40, 184, 88], fill=(235, 248, 255, 255), outline=(28, 21, 38, 255), width=4)
    gd.ellipse([26, 176, 194, 212], fill=(225, 242, 255, 255), outline=(28, 21, 38, 255), width=4)
    grave.save(OUT_UNITS / "gravestone.png")

    # pot_icon больше не рисуется трапецией: он берётся из готового flower_pot (apply_stage3_sprites).

    shovel = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    sh = ImageDraw.Draw(shovel, "RGBA")
    sh.line([(30, 98), (78, 50)], fill=(142, 88, 46, 255), width=12)
    sh.rounded_rectangle([18, 92, 42, 112], radius=6, fill=(176, 112, 62, 255), outline=(28, 21, 38, 255), width=3)
    sh.polygon([(66, 38), (94, 16), (112, 34), (90, 62), (68, 60)], fill=(192, 206, 222, 255), outline=(28, 21, 38, 255), width=4)
    shovel.save(OUT_UNITS / "shovel.png")


def _overlay_3x(size, draw_fn, scale=3):
    hi = Image.new("RGBA", (size[0] * scale, size[1] * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(hi, "RGBA")
    draw_fn(d, scale)
    return hi.resize(size, Image.Resampling.LANCZOS)


def _carve(img: Image.Image, circles) -> Image.Image:
    """Выгрызает прозрачные сколы-круги (по краям силуэта)."""
    out = img.copy()
    px = out.load()
    w, h = out.size
    for cx, cy, r in circles:
        for y in range(max(0, int(cy - r)), min(h, int(cy + r) + 1)):
            for x in range(max(0, int(cx - r)), min(w, int(cx + r) + 1)):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                    px[x, y] = (0, 0, 0, 0)
    return out


def _cracks_layer(size, lines, color=(70, 34, 14, 235), width=3, crumbs=(), dark_holes=(), clip=None):
    def fn(d, sc):
        for pts in lines:
            d.line([(x * sc, y * sc) for x, y in pts], fill=color, width=width * sc, joint="curve")
        for (x, y, r) in crumbs:
            d.ellipse([(x - r) * sc, (y - r) * sc, (x + r) * sc, (y + r) * sc], fill=(232, 172, 80, 245), outline=(120, 72, 16, 255), width=2 * sc)
        for (x, y, r) in dark_holes:
            d.ellipse([(x - r) * sc, (y - r) * sc, (x + r) * sc, (y + r) * sc], fill=(46, 50, 62, 245), outline=(22, 18, 26, 255), width=2 * sc)
    layer = _overlay_3x(size, fn)
    if clip is not None:
        from PIL import ImageChops
        layer.putalpha(ImageChops.multiply(layer.getchannel("A"), clip.getchannel("A")))
    return layer


def make_pumpkin_layers(units: dict[str, Image.Image]) -> None:
    """Режет полую Тыкву на back/front + стадии _d1/_d2 (ТЗ §7.2, §16.2)."""
    src = Image.open(RAW3 / "pumpkin.png").convert("RGBA")
    src = src.crop(src.getbbox())
    S = 320
    scale = min((S * 0.94) / src.width, (S * 0.94) / src.height)
    rz = src.resize((round(src.width * scale), round(src.height * scale)), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dx = (S - rz.width) // 2
    dy = (S - rz.height) // 2
    canvas.paste(rz, (dx, dy), rz)
    split_y = dy + round(rz.height * 0.40)
    back = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    front = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    back.paste(canvas.crop((0, 0, S, split_y)), (0, 0))
    front.paste(canvas.crop((0, split_y, S, S)), (0, split_y))

    # Иконка для карточки — целая тыква (оставляем в units и перезаписываем аккуратной версией)
    icon = fit_to_unit_canvas(canvas, size=280, foot_y_ratio=0.92, fill_ratio=0.92)
    icon.save(OUT_UNITS / "pumpkin.png")
    units["pumpkin"] = icon
    back.save(OUT_UNITS / "pumpkin_back.png")
    front.save(OUT_UNITS / "pumpkin_front.png")

    d1_front = [[(105, 152), (118, 176), (108, 196)], [(216, 152), (204, 178), (214, 200)]]
    d2_front = d1_front + [[(150, 228), (162, 246), (150, 266)], [(82, 204), (94, 220), (86, 240)], [(236, 198), (224, 218), (232, 240)]]
    d1_back = [[(80, 42), (92, 56), (86, 70)]]
    d2_back = d1_back + [[(238, 50), (226, 62), (236, 78)]]

    chips1 = [(34, 246, 11), (286, 240, 10)]
    chips2 = chips1 + [(60, 270, 13)]
    Image.alpha_composite(_carve(front, chips1), _cracks_layer((S, S), d1_front, clip=front)).save(OUT_UNITS / "pumpkin_front_d1.png")
    Image.alpha_composite(_carve(front, chips2), _cracks_layer((S, S), d2_front, clip=front)).save(OUT_UNITS / "pumpkin_front_d2.png")
    Image.alpha_composite(_carve(back, [(76, 40, 10)]), _cracks_layer((S, S), d1_back, clip=back)).save(OUT_UNITS / "pumpkin_back_d1.png")
    Image.alpha_composite(_carve(back, [(76, 40, 10), (240, 46, 11)]), _cracks_layer((S, S), d2_back, clip=back)).save(OUT_UNITS / "pumpkin_back_d2.png")


def make_tall_nut_stages(units: dict[str, Image.Image]) -> None:
    tn = units.get("tall_nut")
    if tn is None:
        return
    S = tn.size
    d1_lines = [[(170, 128), (182, 156), (170, 182)], [(205, 150), (214, 172), (206, 196)]]
    d2_lines = d1_lines + [[(150, 200), (160, 222), (150, 244)], [(222, 205), (212, 226), (222, 242)]]

    def build(lines, tear=False):
        out = Image.alpha_composite(tn, _cracks_layer(S, lines, clip=tn))

        def extra(d, sc):
            d.rounded_rectangle([168 * sc, 118 * sc, 206 * sc, 132 * sc], radius=4 * sc, fill=(248, 226, 198, 240), outline=(92, 56, 36, 255), width=2 * sc)
            d.line([(182 * sc, 119 * sc), (182 * sc, 131 * sc)], fill=(196, 152, 118, 200), width=1 * sc)
            d.line([(192 * sc, 119 * sc), (192 * sc, 131 * sc)], fill=(196, 152, 118, 200), width=1 * sc)
            if tear:
                d.ellipse([112 * sc, 82 * sc, 122 * sc, 96 * sc], fill=(130, 212, 255, 235), outline=(45, 110, 170, 255), width=1 * sc)

        out = Image.alpha_composite(out, _overlay_3x(S, extra))
        return out

    build(d1_lines).save(OUT_UNITS / "tall_nut_d1.png")
    build(d2_lines, tear=True).save(OUT_UNITS / "tall_nut_d2.png")


# Полигоны «рычаг + снаряд» в координатах 280x280 готовых спрайтов катапульт
PULT_ARM_MASKS = {
    "cabbage_pult": [(45, 38), (104, 38), (110, 62), (102, 84), (106, 100), (102, 132), (110, 148), (96, 162), (58, 162), (52, 112), (48, 72)],
    "kernel_pult": [(38, 14), (100, 8), (114, 48), (114, 82), (98, 102), (68, 102), (40, 62)],
    "melon_pult": [(48, 20), (122, 12), (136, 58), (134, 108), (142, 150), (140, 192), (68, 192), (56, 122), (48, 70)],
    "winter_melon": [(50, 68), (100, 64), (116, 94), (120, 114), (120, 152), (102, 172), (66, 170), (60, 130), (50, 100)],
}


def make_catapult_parts(units: dict[str, Image.Image]) -> None:
    """Отделяет рычаги катапульт (*_arm.png) и сохраняет базовые тела без рычага (ТЗ §3.2, §16.2)."""
    for name, poly in PULT_ARM_MASKS.items():
        img = units.get(name)
        if img is None:
            continue
        mask = Image.new("L", img.size, 0)
        ImageDraw.Draw(mask).polygon(poly, fill=255)
        arm = Image.new("RGBA", img.size, (0, 0, 0, 0))
        arm.paste(img, (0, 0), mask)
        arm.save(OUT_UNITS / f"{name.split('_')[0]}_arm.png")
        body = img.copy()
        body.paste((0, 0, 0, 0), (0, 0), mask)
        body.save(OUT_UNITS / f"{name}.png")
        units[name] = body


def make_dog_bite(units: dict[str, Image.Image]) -> None:
    dog = units.get("meme_dog")
    if dog is None:
        return

    def fn(d, sc):
        d.ellipse([150 * sc, 96 * sc, 226 * sc, 152 * sc], fill=(104, 24, 30, 255), outline=(28, 16, 20, 255), width=4 * sc)
        d.ellipse([176 * sc, 120 * sc, 222 * sc, 150 * sc], fill=(236, 108, 124, 255), outline=(120, 36, 46, 255), width=2 * sc)
        for tx in (158, 172, 186):
            d.polygon([(tx * sc, 98 * sc), ((tx + 8) * sc, 98 * sc), ((tx + 4) * sc, 116 * sc)], fill=(250, 250, 245, 255), outline=(40, 30, 30, 255))
        for tx in (166, 182, 198):
            d.polygon([(tx * sc, 150 * sc), ((tx + 8) * sc, 150 * sc), ((tx + 4) * sc, 132 * sc)], fill=(250, 250, 245, 255), outline=(40, 30, 30, 255))
        for (sx, sy, rr) in [(236, 76, 7), (250, 96, 5), (228, 52, 5)]:
            d.ellipse([(sx - rr) * sc, (sy - rr) * sc, (sx + rr) * sc, (sy + rr) * sc], fill=(255, 224, 120, 240), outline=(120, 72, 16, 255), width=2 * sc)

    Image.alpha_composite(dog, _overlay_3x(dog.size, fn)).save(OUT_UNITS / "meme_dog_bite.png")


def make_boss_armor_stages(units: dict[str, Image.Image]) -> None:
    """Стадии брони _d1/_d2 для кастрюли, подноса и сушек (66% / 33% остатка)."""
    S = (320, 320)

    def stage(img, d1_lines, d2_lines, chips1=(), chips2=(), crumbs=(), dark_holes=()):
        d1 = Image.alpha_composite(_carve(img, chips1), _cracks_layer(S, d1_lines, crumbs=crumbs, clip=img))
        d2 = Image.alpha_composite(_carve(img, tuple(chips1) + tuple(chips2)), _cracks_layer(S, d2_lines, crumbs=crumbs, dark_holes=dark_holes, clip=img))
        return d1, d2

    bp = units.get("boss_bucket_pot")
    if bp is not None:
        b1 = [[(122, 24), (132, 46), (124, 66)], [(160, 20), (170, 44), (158, 68)], [(190, 26), (184, 50), (196, 70)]]
        b2 = b1 + [[(140, 50), (150, 64), (142, 74)], [(172, 48), (166, 64), (176, 72)]]
        d1, d2 = stage(bp, b1, b2, chips1=[(110, 70, 7)], chips2=[(200, 68, 8)], crumbs=[(118, 84, 5), (150, 90, 4)], dark_holes=[(158, 46, 10), (182, 36, 6)])
        d1.save(OUT_UNITS / "boss_bucket_pot_d1.png")
        d2.save(OUT_UNITS / "boss_bucket_pot_d2.png")

    ts = units.get("boss_tray_shield")
    if ts is not None:
        t1 = [[(64, 128), (82, 170), (68, 214)], [(120, 124), (106, 160), (124, 206)]]
        t2 = t1 + [[(82, 160), (98, 190), (84, 226)], [(68, 232), (90, 244), (106, 228)]]
        d1, d2 = stage(ts, t1, t2, chips1=[(56, 122, 6)], chips2=[(132, 236, 7)], dark_holes=[(94, 186, 10), (78, 152, 7)])
        d1.save(OUT_UNITS / "boss_tray_shield_d1.png")
        d2.save(OUT_UNITS / "boss_tray_shield_d2.png")

    ss = units.get("boss_sushki")
    if ss is not None:
        s1 = [[(140, 28), (152, 44), (142, 62)], [(168, 26), (176, 44), (166, 62)]]
        s2 = s1 + [[(152, 42), (164, 54), (158, 68)], [(182, 32), (188, 46), (180, 60)]]
        d1, d2 = stage(
            ss, s1, s2,
            chips1=[(146, 24, 8)],
            chips2=[(178, 26, 9)],
            crumbs=[(112, 118, 5), (204, 128, 4), (120, 148, 4), (196, 160, 5)],
            dark_holes=[(158, 34, 6)],
        )
        d1.save(OUT_UNITS / "boss_sushki_d1.png")
        d2.save(OUT_UNITS / "boss_sushki_d2.png")


def make_variant_damage_sprites(units: dict[str, Image.Image]) -> None:
    """_armless/_headless для boss_sushki, boss_juice, boss_cola, boss_headshake, boss_garland_flag."""
    W, H = 320, 320

    def clear_rect(px, rects):
        for (x0, y0, x1, y1) in rects:
            for yy in range(max(0, y0), min(H, y1)):
                for xx in range(max(0, x0), min(W, x1)):
                    px[xx, yy] = (0, 0, 0, 0)

    def erase_basic_arm(px, skip_left=52):
        for yy in range(96, 144):
            if yy < 119:
                limit_x = 137
            elif yy <= 132:
                limit_x = max(100, int(round(135 - (yy - 119) * 2.2)))
            else:
                limit_x = 96
            for xx in range(skip_left, limit_x):
                px[xx, yy] = (0, 0, 0, 0)

    def armless_basic(img, skip_left=52, extra=()):
        out = img.copy()
        px = out.load()
        erase_basic_arm(px, skip_left)
        clear_rect(px, extra)
        return out

    def headless_generic(img, extra=(), patch=True):
        out = img.copy()
        px = out.load()
        for yy in range(18, 116):
            for xx in range(120, 236):
                r, g, b, a = px[xx, yy]
                if a == 0:
                    continue
                is_shoulder_or_collar = (yy >= 102 and xx < 152 and max(r, g, b) < 92) or (yy >= 111 and xx < 168 and max(r, g, b) < 92)
                is_back_hood = yy >= 86 and xx >= 202 and max(r, g, b) < 88
                if not is_shoulder_or_collar and not is_back_hood:
                    px[xx, yy] = (0, 0, 0, 0)
        clear_rect(px, extra)
        if patch and "boss_basic_headless" in units:
            hood = units["boss_basic_headless"]
            region = (138, 84, 236, 136)
            out.paste(hood.crop(region), (region[0], region[1]), hood.crop(region))
        return out

    cola = units.get("boss_cola")
    if cola is not None:
        armless_basic(cola, extra=[(30, 78, 122, 214)]).save(OUT_UNITS / "boss_cola_armless.png")
        headless_generic(cola).save(OUT_UNITS / "boss_cola_headless.png")
    hs = units.get("boss_headshake")
    if hs is not None:
        armless_basic(hs).save(OUT_UNITS / "boss_headshake_armless.png")
        headless_generic(hs, extra=[(100, 18, 122, 120), (234, 18, 258, 120), (40, 28, 66, 94), (226, 28, 286, 96)]).save(OUT_UNITS / "boss_headshake_headless.png")
    gf = units.get("boss_garland_flag")
    if gf is not None:
        armless_basic(gf, skip_left=74).save(OUT_UNITS / "boss_garland_flag_armless.png")
        headless_generic(gf).save(OUT_UNITS / "boss_garland_flag_headless.png")

    # Собственные вырезки (не из boss_basic): руки опущены вдоль тела
    ss = units.get("boss_sushki")
    if ss is not None:
        arm = ss.copy()
        ax = arm.load()
        clear_rect(ax, [(86, 168, 118, 212)])
        arm.save(OUT_UNITS / "boss_sushki_armless.png")
        head = ss.copy()
        hx = head.load()
        clear_rect(hx, [(110, 8, 200, 128)])
        head.save(OUT_UNITS / "boss_sushki_headless.png")
    juice = units.get("boss_juice")
    if juice is not None:
        arm = juice.copy()
        ax = arm.load()
        clear_rect(ax, [(68, 112, 116, 186)])
        arm.save(OUT_UNITS / "boss_juice_armless.png")
        head = juice.copy()
        hx = head.load()
        clear_rect(hx, [(102, 14, 226, 124)])
        head.save(OUT_UNITS / "boss_juice_headless.png")


RIG_PARTS = ("leg_back", "leg_front", "arm_back", "arm_front", "head", "torso")
# Порядок отрисовки сзади → вперёд (совпадает с ZOMBIE_RIG_ORDER в src/game/zombieAnim.ts).
RIG_DRAW_ORDER = ("leg_back", "arm_back", "leg_front", "torso", "head", "arm_front")
FRONTAL_RIG_DRAW_ORDER = ("leg_back", "leg_front", "torso", "head", "arm_back", "arm_front")


def rig_draw_order(kind):
    return FRONTAL_RIG_DRAW_ORDER if kind in ("boss_sushki", "boss_juice") else RIG_DRAW_ORDER

BASIC_FAMILY = [
    "boss_basic",
    "boss_cola",
    "boss_headshake",
    "boss_bucket_pot",
    "boss_tray_shield",
    "boss_garland_flag",
    "boss_snow_sled",
    "boss_mega_gargantuar",
    "boss_super_snowmobile",
]
# Какие слои реально меняются на стадиях _d1/_d2 (остальные берутся из базового рига).
ARMOR_RIG_DELTA_PARTS = {
    "boss_bucket_pot": ("head",),
    "boss_tray_shield": ("arm_back",),
    "boss_sushki": ("head", "torso"),
}

# Геометрия срезов в координатах эталона 320×320 (boss_basic).
BASIC_HEAD_POLY = [(120, 10), (228, 10), (238, 56), (230, 88), (218, 102), (212, 114), (186, 116), (164, 112), (144, 104), (126, 86), (120, 52)]
BASIC_HEAD_GUARD = [(128, 76), (210, 76), (210, 124), (128, 124)]
BASIC_FRONT_ARM_POLYS = [[(94, 122), (108, 154), (138, 154), (158, 140), (186, 138), (202, 132), (202, 108), (170, 108), (150, 116), (118, 117)]]
BASIC_BACK_ARM_POLYS = [[(52, 104), (56, 138), (84, 147), (114, 142), (144, 130), (164, 124), (170, 110), (154, 96), (120, 98), (92, 99)]]
BASIC_FRONT_SHOULDER = (184, 122)
BASIC_BACK_SHOULDER = (156, 108)
BASIC_NECK = (182, 106)
BASIC_HIPS = ((160, 212), (218, 212))
BASIC_TORSO_SOLID_POLY = [(144, 100), (226, 94), (236, 132), (226, 172), (142, 172), (140, 130)]
MEGA_TREE_REGION = [(166, 6), (240, 100), (274, 164), (212, 202), (114, 192), (132, 112), (158, 14)]

# Куда крепится аксессуар варианта (целиком, одним куском).
VARIANT_ACCESSORY_TARGET = {
    "boss_bucket_pot": "head",
    "boss_tray_shield": "arm_back",
    "boss_cola": "arm_back",
    "boss_garland_flag": "arm_back",
    "boss_mega_gargantuar": "arm_front",
    "boss_pool_ducky": "torso",
    "boss_snow_sled": "leg_front",
    "boss_super_snowmobile": "torso",
}

OWN_CFG = {
    "boss_sushki": {
        "head_poly": [(116, 2), (202, 2), (212, 52), (214, 88), (210, 112), (192, 124), (170, 126), (136, 126), (114, 114), (104, 88), (104, 52)],
        "front_poly": [(100, 150), (126, 148), (128, 152), (127, 172), (122, 182), (118, 200), (118, 216), (92, 216), (86, 200), (92, 178), (104, 160)],
        "back_poly": [(182, 134), (202, 134), (210, 152), (212, 178), (211, 206), (208, 224), (196, 227), (184, 222), (186, 202), (187, 180), (182, 156)],
        "front_cap": (130, 156, 8), "back_cap": (195, 144, 10),
        "fs": (130, 156), "bs": (195, 144), "neck": (162, 114), "head_y_max": 100,
        "torso_solid": [(122, 114), (206, 116), (230, 152), (234, 186), (224, 212), (114, 212), (114, 158)],
        "leg_b_solid": [(176, 208), (214, 208), (216, 236), (174, 236)],
        "back_cuff_y": 197,
        "hip_f": (150, 214), "hip_b": (184, 214), "leg_y": 212, "split": (168.0, 0.04),
    },
    "boss_juice": {
        "head_poly": [(98, 12), (214, 12), (224, 52), (226, 84), (220, 108), (212, 122), (184, 128), (140, 128), (114, 116), (96, 92), (94, 56)],
        "front_poly": [(70, 118), (120, 112), (123, 138), (123, 172), (138, 176), (140, 190), (114, 192), (96, 188), (82, 172), (70, 150)],
        "back_poly": [(198, 134), (218, 128), (248, 146), (248, 222), (232, 238), (212, 239), (199, 234), (198, 212), (198, 200), (201, 182), (198, 156)],
        "front_cap": (126, 166, 7), "back_cap": (208, 146, 10),
        "fs": (136, 168), "bs": (208, 146), "neck": (158, 116), "head_y_max": 108,
        "torso_solid": [(118, 114), (202, 120), (205, 154), (203, 214), (115, 214), (114, 156)],
        "leg_b_solid": [(182, 212), (212, 214), (214, 240), (180, 240)],
        "back_cuff_y": 203,
        "arm_front_pivots": ((132.0, 176.0), (100.0, 174.0)),
        "hip_f": (146, 216), "hip_b": (188, 216), "leg_y": 216, "split": (163.0, 0.0),
    },
    "boss_mini_imp": {
        "head_poly": [(76, 16), (254, 16), (258, 102), (228, 112), (220, 134), (206, 158), (180, 166), (136, 166), (102, 152), (80, 134), (76, 80)],
        "front_poly": [(44, 168), (60, 154), (78, 160), (100, 168), (124, 176), (136, 180), (138, 196), (124, 204), (110, 210), (90, 210), (70, 204), (54, 194), (44, 186)],
        "back_poly": [(206, 164), (230, 168), (248, 180), (262, 196), (270, 212), (266, 224), (248, 228), (236, 226), (232, 210), (224, 194), (212, 182)],
        "front_cap": (126, 176, 8), "back_cap": (214, 172, 8),
        "fs": (126, 176), "bs": (214, 172), "neck": (150, 158), "head_y_max": 144,
        "torso_solid": [(116, 148), (210, 148), (216, 200), (216, 238), (120, 238), (112, 195)],
        "hip_f": (146, 240), "hip_b": (196, 240), "leg_y": 238, "split": (168.0, 0.0),
    },
    "boss_pool_ducky": {
        "head_poly": [(108, 6), (206, 6), (212, 64), (192, 92), (170, 102), (144, 102), (120, 88), (112, 54)],
        "front_poly": [(90, 126), (116, 114), (150, 104), (174, 102), (174, 126), (148, 128), (132, 146), (108, 148), (90, 142)],
        "back_poly": [(34, 106), (72, 96), (128, 96), (146, 102), (146, 122), (120, 124), (82, 122), (62, 138), (34, 136)],
        "front_cap": (168, 114, 10), "back_cap": (142, 112, 9),
        "fs": (168, 114), "bs": (142, 112), "neck": (158, 96), "head_y_max": 88,
        "torso_solid": [(126, 92), (218, 86), (232, 130), (236, 178), (122, 178), (122, 124)],
        "hip_f": (142, 234), "hip_b": (206, 234), "leg_y": 236, "split": (176.0, 0.0),
    },
}


def _poly_mask(size, polys=(), circles=()):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon(poly, fill=255)
    for (cx, cy, r) in circles:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    return m


def _mask_np(size, polys=(), circles=()):
    import numpy as np

    return np.array(_poly_mask(size, polys, circles)) > 127


def _dilate(mask, r):
    import numpy as np
    from PIL import ImageFilter

    if r <= 0:
        return mask
    m = Image.fromarray((mask.astype(np.uint8) * 255), "L").filter(ImageFilter.MaxFilter(2 * r + 1))
    return np.array(m) > 127


def _save_layer(arr, mask, name):
    import numpy as np

    out = arr.copy()
    out[~mask] = 0
    Image.fromarray(out, "RGBA").save(OUT_UNITS / f"{name}.png", optimize=True)


def _disc_masks(shape, centers_r, coords=None):
    import numpy as np

    H, W = shape
    yy, xx = np.mgrid[0:H, 0:W]
    if coords is not None:
        cx, cy = coords
    else:
        cx, cy = xx.astype(float), yy.astype(float)
    out = np.zeros(shape, bool)
    for (px, py, r) in centers_r:
        out |= (cx - px) ** 2 + (cy - py) ** 2 <= r * r
    return out


_LAMA_CACHE = {}


def _lama_model():
    """Ленивая загрузка LaMa (simple-lama-inpainting). None — модель недоступна, fallback на cv2.inpaint."""
    if "model" not in _LAMA_CACHE:
        try:
            from simple_lama_inpainting import SimpleLama

            _LAMA_CACHE["model"] = SimpleLama()
        except Exception as exc:  # noqa: BLE001 — любая проблема окружения → мягкий fallback
            print("LaMa unavailable, fallback to cv2.inpaint:", exc)
            _LAMA_CACHE["model"] = None
    return _LAMA_CACHE["model"]


def _inpaint_fill(out_arr, fill_mask, erase_mask=None):
    """Бесшовно восстанавливает прозрачные пиксели `fill_mask` слоя текстурой ткани.

    Контекст — сам слой (его видимые пиксели): LaMa продолжает складки худи/штанов
    внутрь скрытой ранее области, без прямоугольных заплаток и тайлинга. `erase_mask` —
    область соседних (снятых) частей рядом с дырой: она тоже входит в маску LaMa, чтобы
    модель не «дорисовывала» туда фон. Участки, где LaMa всё же вышла за пределы тона
    ткани (фон/светлые пятна), заменяются диффузией cv2.inpaint от настоящих пикселей слоя.
    Если LaMa не установлена/не запускается — cv2.inpaint (Telea) по всей дыре.
    """
    import numpy as np

    if not fill_mask.any():
        return
    h, w = fill_mask.shape
    context = out_arr[..., 3] > 24
    # Контекст для LaMa: прозрачный фон заменяем ближайшим видимым пикселем слоя (тканью),
    # иначе белый фон «протекает» в дыру и оставляет белые пятна на краях силуэта.
    rgb = out_arr[..., :3].copy()
    near_rgb = None
    near_luma = None
    if context.any():
        from scipy import ndimage

        _dist, (iy, ix) = ndimage.distance_transform_edt(~context, return_indices=True)
        near_rgb = out_arr[iy, ix, :3].astype(np.float32)
        near_luma = 0.299 * near_rgb[..., 0] + 0.587 * near_rgb[..., 1] + 0.114 * near_rgb[..., 2]
        ext = near_rgb.astype(np.uint8)
        rgb = np.where(context[..., None], rgb, ext).astype(np.uint8)
    else:
        rgb = np.full((h, w, 3), 128, np.uint8)
    hole = _dilate(fill_mask | erase_mask if erase_mask is not None else fill_mask, 3)
    model = _lama_model()
    if model is not None:
        m = np.zeros((h, w), np.uint8)
        m[hole] = 255
        res = model(Image.fromarray(rgb, "RGB"), Image.fromarray(m, "L"))
        res = np.asarray(res.resize((w, h), Image.Resampling.LANCZOS), dtype=np.float32)
    else:
        import cv2

        res = cv2.inpaint(rgb, hole.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA).astype(np.float32)
    luma = 0.299 * res[..., 0] + 0.587 * res[..., 1] + 0.114 * res[..., 2]
    # Оценка «своего» тона ткани: ближайший видимый пиксель слоя (диффузия к нему).
    if context.any() and near_luma is not None:
        bad = fill_mask & ((luma > np.minimum(215.0, near_luma + 70.0)) | (np.abs(luma - near_luma) > 85.0))
        if bad.any() and (~bad & context).any():
            import cv2

            base = rgb.copy()
            ok = fill_mask & ~bad
            base[ok] = np.clip(res[ok], 0, 255).astype(np.uint8)
            fixed = cv2.inpaint(base, (bad.astype(np.uint8)) * 255, 6, cv2.INPAINT_TELEA).astype(np.float32)
            res[bad] = fixed[bad]
    out_arr[fill_mask, :3] = np.clip(res[fill_mask], 0, 255).astype(np.uint8)
    out_arr[fill_mask, 3] = 255


def _feather_joint_edges(layers, order, feather=3.0):
    """Мягкий альфа-градиент (3 px) на суставных перекрытиях (плечо, шея, пояс/бёдра).

    Спадает только нижний по порядку отрисовки слой (под перекрывающим): верхний остаётся
    непрозрачным, поэтому в покое шва нет, а при сдвиге/повороте стык уходит в постепенное
    затухание, а не в резкую ступеньку.
    """
    import numpy as np
    from scipy import ndimage

    masks = {p: layers[p][..., 3] > 0 for p in layers}
    for i, part in enumerate(order):
        if part not in layers:
            continue
        own = masks[part]
        over = np.zeros_like(own)
        for q in order[i + 1 :]:
            if q in masks:
                over |= masks[q]
        if not over.any():
            continue
        cut = own & ~ndimage.binary_erosion(own) & ndimage.binary_dilation(over, iterations=1)
        if not cut.any():
            continue
        dist = ndimage.distance_transform_edt(~cut)
        w = np.clip((dist - 0.5) / feather, 0.0, 1.0)
        layers[part][..., 3] = np.clip(layers[part][..., 3].astype(np.float32) * w, 0, 255).astype(np.uint8)


def _basic_part_masks():
    """Чистая классификация частей boss_basic (320×320, basic-координаты)."""
    import numpy as np

    S = (320, 320)
    yy, xx = np.mgrid[0:320, 0:320]
    xb = xx.astype(float)
    yb = yy.astype(float)
    head = _mask_np(S, [BASIC_HEAD_POLY], [(*BASIC_NECK, 13)]) | ((yb <= 92.0) & (xb <= 212.0))
    front = _mask_np(S, BASIC_FRONT_ARM_POLYS, [(*BASIC_FRONT_SHOULDER, 14)])
    back = _mask_np(S, BASIC_BACK_ARM_POLYS) & ~head
    split = np.where(yb <= 240.0, 194.0, 194.0 - (yb - 240.0) * 0.30)
    hem = np.maximum(223.0 - 0.0069 * (xb - 190.0) ** 2, 202.0)
    legs = yb >= hem + 1.5
    leg_f = legs & (xb < split)
    leg_b = legs & (xb >= split)
    torso = ~(head | front | back | leg_f | leg_b)
    return {"head": head, "arm_front": front, "arm_back": back, "leg_front": leg_f, "leg_back": leg_b, "torso": torso}


def _basic_coords(kind, xx, yy):
    if kind == "boss_pool_ducky":
        return xx.astype(float), yy.astype(float) - 12.0
    if kind == "boss_snow_sled":
        return (xx.astype(float) - 14.0) / 0.92, yy.astype(float) / 0.92
    if kind == "boss_super_snowmobile":
        k = 320.0 / 380.0
        return ((xx / k) - 60.0) / 0.9375, ((yy / k) - 4.0) / 0.9375
    return xx.astype(float), yy.astype(float)


def _aligned_base(kind, basic_img):
    """Точное выравнивание boss_basic под вариант (то же преобразование, что в make_boss_variants)."""
    S = (320, 320)
    if kind in ("boss_basic", "boss_cola", "boss_headshake", "boss_bucket_pot", "boss_tray_shield", "boss_garland_flag"):
        return basic_img.copy()
    if kind == "boss_pool_ducky":
        out = Image.new("RGBA", S, (0, 0, 0, 0))
        upper = basic_img.crop((0, 0, 320, 216))
        out.paste(upper, (0, 12), upper)
        return out
    if kind == "boss_snow_sled":
        out = Image.new("RGBA", S, (0, 0, 0, 0))
        out.paste(basic_img.resize((int(320 * 0.92), int(320 * 0.92)), Image.Resampling.LANCZOS), (14, 0))
        return out
    if kind == "boss_mega_gargantuar":
        return basic_img.resize((360, 360), Image.Resampling.LANCZOS).resize((320, 320), Image.Resampling.LANCZOS)
    if kind == "boss_super_snowmobile":
        native = Image.new("RGBA", (380, 360), (0, 0, 0, 0))
        native.paste(basic_img.resize((300, 300), Image.Resampling.LANCZOS), (60, 4))
        nh = int(round(360 * 320 / 380))
        out = Image.new("RGBA", S, (0, 0, 0, 0))
        out.paste(native.resize((320, nh), Image.Resampling.LANCZOS), (0, 0))
        return out
    return basic_img.copy()


def _accessory_region(kind, xx, yy):
    import numpy as np

    if kind == "boss_cola":
        return (xx >= 14) & (xx <= 132) & (yy >= 90) & (yy <= 214)
    if kind == "boss_bucket_pot":
        return (xx >= 76) & (xx <= 246) & (yy >= 0) & (yy <= 90)
    if kind == "boss_tray_shield":
        return (xx >= 22) & (xx <= 138) & (yy >= 98) & (yy <= 258)
    if kind == "boss_garland_flag":
        return ((xx >= 46) & (xx <= 178) & (yy <= 104)) | ((xx >= 52) & (xx <= 94) & (yy <= 214))
    if kind == "boss_mega_gargantuar":
        return _mask_np((320, 320), [MEGA_TREE_REGION])
    if kind == "boss_pool_ducky":
        return yy >= 168
    if kind == "boss_snow_sled":
        return yy >= 234
    if kind == "boss_super_snowmobile":
        return (yy >= 174) | ((xx <= 152) & (yy >= 146))
    return np.zeros((320, 320), bool)


def _accessory_mask(kind, variant_arr, base_arr):
    import numpy as np

    H, W = variant_arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    region = _accessory_region(kind, xx, yy)
    va = variant_arr[..., 3].astype(int)
    ba = base_arr[..., 3].astype(int)
    rgbdiff = np.abs(variant_arr[..., :3].astype(int) - base_arr[..., :3].astype(int)).max(axis=2)
    diff = ((va > 24) & (ba > 24) & (rgbdiff > 26)) | ((va > 24) & (ba <= 24))
    return region & diff & (va > 24)


def _slice_basic_family(kind, variant_arr, basic_img, basic_tex):
    """Тело — чистые слои от boss_basic (в выравнивании варианта), аксессуар — целиком на один слой."""
    import numpy as np

    S = (320, 320)
    base_arr = np.array(_aligned_base(kind, basic_img))
    H, W = base_arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    xb, yb = _basic_coords(kind, xx, yy)
    xi = np.clip(np.rint(xb).astype(int), 0, 319)
    yi = np.clip(np.rint(yb).astype(int), 0, 319)
    basic = _basic_part_masks()
    sil = base_arr[..., 3] > 24
    masks = {p: basic[p][yi, xi] & sil for p in RIG_PARTS}

    layers = {}
    for p in RIG_PARTS:
        la = base_arr.copy()
        la[~masks[p]] = 0
        layers[p] = la

    # Убираем одинокие мусорные пиксели слева на груди (остаток кончика рукава передней руки)
    stray_torso = (xb < 140.0) & (yb < 168.0) & (layers["torso"][..., 3] > 0)
    layers["torso"][stray_torso] = 0

    # 1) Худи на torso: восстанавливаем грудь/капюшон под передними руками и головой inpainting-ом
    # (LaMa продолжает складки и надпись BOSS без прямоугольных заплаток и чёрных блоков).
    cover_fg = masks["arm_front"] | masks["head"]
    solid_body = _mask_np((320, 320), [BASIC_TORSO_SOLID_POLY])[yi, xi]
    body_fill = solid_body & sil & (cover_fg | masks["arm_back"]) & (layers["torso"][..., 3] < 128)
    _inpaint_fill(layers["torso"], body_fill, erase_mask=cover_fg | masks["arm_back"])

    # 2) Скруглённые бёдра строго под подолом torso — inpainting продолжает штанину вверх под худи,
    # плотно к краю ноги (без разрыва и без захвата зоны другой ноги).
    split = np.where(yb <= 240.0, 194.0, 194.0 - (yb - 240.0) * 0.30)
    for part, hip, allow_mask, rx, ry in (
        ("leg_front", (166, 208), masks["torso"] & (xb < split + 2), 22.0, 22.0),
        ("leg_back", (214, 208), masks["torso"] & (xb >= split), 32.0, 24.0),
    ):
        allow = allow_mask & sil & (yb >= 186.0) & (yb <= 244.0)
        cap_region = (((xb - hip[0]) / rx) ** 2 + ((yb - hip[1]) / ry) ** 2 <= 1.0) & allow
        fill = cap_region & (layers[part][..., 3] < 128)
        _inpaint_fill(layers[part], fill, erase_mask=masks["torso"])

    # Мягкий альфа-градиент на суставных перекрытиях (плечо, шея, пояс/бёдра).
    _feather_joint_edges(layers, rig_draw_order(kind), feather=3.0)

    # 3) Целевой слой получает аксессуар целиком (для мега-гаргантюа — чистая 3x векторная ёлка без рваной альфы!).
    if kind == "boss_mega_gargantuar":
        mg_hi = Image.new("RGBA", (1080, 1080), (0, 0, 0, 0))
        md = ImageDraw.Draw(mg_hi, "RGBA")
        md.polygon([(615, 135), (810, 555), (465, 585)], fill=(38, 138, 66, 255), outline=(28, 21, 38, 255), width=14)
        md.polygon([(615, 75), (765, 375), (495, 396)], fill=(48, 162, 78, 255), outline=(28, 21, 38, 255), width=12)
        for bx, by, col in [(600, 225, (235, 55, 55)), (675, 375, (255, 215, 64)), (555, 465, (64, 196, 255)), (720, 504, (235, 55, 55))]:
            md.ellipse([bx - 22, by - 22, bx + 22, by + 22], fill=(*col, 255), outline=(28, 21, 38, 255), width=6)
        tree_im = Image.alpha_composite(Image.fromarray(layers["arm_front"], "RGBA"), mg_hi.resize((320, 320), Image.Resampling.LANCZOS))
        layers["arm_front"] = np.array(tree_im)
    else:
        target = VARIANT_ACCESSORY_TARGET.get(kind)
        if target is not None:
            acc = _accessory_mask(kind, variant_arr, base_arr)
            la = layers[target]
            m = acc & (variant_arr[..., 3] > 0)
            la[m] = variant_arr[m]
    return layers


def _slice_own(kind, arr):
    """boss_sushki / boss_juice / boss_mini_imp — собственные спрайты (не производные от boss_basic)."""
    import numpy as np

    cfg = OWN_CFG[kind]
    S = (320, 320)
    H, W = arr.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    xx_f = xx.astype(float)
    yy_f = yy.astype(float)
    sil = arr[..., 3] > 24
    head = (_mask_np(S, [cfg["head_poly"]]) | (yy_f <= cfg["head_y_max"])) & sil
    # Белые буквы BOSS на груди (светлые, без насыщенного оттенка) — всегда остаются на torso:
    # не отдаём их в руки/капюшон и не даём inpainting-у смазать/переписать их.
    rgb_i = arr[..., :3].astype(int)
    letters = (
        sil
        & (rgb_i.min(axis=2) > 160)
        & ((rgb_i.max(axis=2) - rgb_i.min(axis=2)) < 35)
        & _mask_np(S, [cfg["torso_solid"]])
        & (yy_f >= cfg["head_y_max"] + 24)
        & (yy_f <= cfg["leg_y"] - 30)
    )
    letters = _dilate(letters, 3) & sil
    front = _mask_np(S, [cfg["front_poly"]], [cfg["front_cap"]]) & sil & ~head & ~letters
    back = _mask_np(S, [cfg["back_poly"]], [cfg["back_cap"]]) & sil & ~head & ~letters
    cuff_y = cfg.get("back_cuff_y")
    if cuff_y is not None:
        # Оставляем в нижнем контуре кисти только зелёную кожу пальцев + 3 px чёрной обводки;
        # фрагменты тёмных штанов между/под пальцами отдаём обратно ноге.
        green_hand = sil & back & (yy_f >= cuff_y) & ((rgb_i[..., 1] - rgb_i[..., 0]) >= 5) & (rgb_i[..., 1] >= 80)
        hand_keep = _dilate(green_hand, 3) & back
        back = back & ((yy_f < cuff_y) | hand_keep)
    legs = (yy_f >= cfg["leg_y"]) & sil & ~(front | back | head)
    split = cfg["split"][0] + (yy_f - cfg["leg_y"]) * cfg["split"][1]
    leg_f = legs & (xx_f < split)
    leg_b = legs & (xx_f >= split)
    torso = sil & ~(head | front | back | leg_f | leg_b)

    layers = {}
    for p, m in (("head", head), ("arm_front", front), ("arm_back", back), ("leg_front", leg_f), ("leg_back", leg_b), ("torso", torso)):
        la = arr.copy()
        la[~m] = 0
        layers[p] = la

    # 1) Сплошное полотно худи под передними руками и головой (для sushki/juice обе руки спереди!) — inpainting.
    cover = ((front | back | head) if kind in ("boss_sushki", "boss_juice") else (front | head)) & ~letters
    solid = _mask_np(S, [cfg["torso_solid"]])
    body_fill = solid & sil & cover & ~letters & (layers["torso"][..., 3] < 128)
    _inpaint_fill(layers["torso"], body_fill, erase_mask=cover)

    # 2) Закруглённые бёдра под torso / leg_front (и штанина под кистью arm_back у sushki/juice) — inpainting.
    for part, hip, allow_m, rx, ry in (
        ("leg_front", cfg["hip_f"], torso & (xx_f < split + 2), 18.0, 18.0),
        ("leg_back", (cfg["hip_b"][0] - 2, cfg["hip_b"][1] - 4), torso & (xx_f >= split), 18.0, 18.0),
    ):
        allow_l = allow_m & sil & (yy_f >= cfg["leg_y"] - 22) & (yy_f <= cfg["leg_y"] + 12)
        cap = (((xx_f - hip[0]) / rx) ** 2 + ((yy_f - hip[1]) / ry) ** 2 <= 1.0) & allow_l
        fill = cap & (layers[part][..., 3] < 128)
        if part == "leg_back" and "leg_b_solid" in cfg:
            trouser_fill = _mask_np(S, [cfg["leg_b_solid"]]) & sil & back & (xx_f >= split) & (yy_f >= cfg["leg_y"] - 4)
            fill = fill | (trouser_fill & (layers[part][..., 3] < 128))
            _inpaint_fill(layers[part], fill, erase_mask=torso | back)
        else:
            _inpaint_fill(layers[part], fill, erase_mask=torso)

    _feather_joint_edges(layers, rig_draw_order(kind), feather=3.0)
    return layers


def make_zombie_rig_layers() -> None:
    """Этап 5.1: чистая послойная нарезка реальных PNG зомби (без перерисовки)."""
    import numpy as np

    basic_path = OUT_UNITS / "boss_basic.png"
    if not basic_path.exists():
        print("MISSING RIG SOURCE:", basic_path)
        return
    basic_img = Image.open(basic_path).convert("RGBA")
    basic_tex = np.array(basic_img).astype(np.int16)

    def load_norm(name):
        p = OUT_UNITS / f"{name}.png"
        if not p.exists():
            print("MISSING RIG SOURCE:", p)
            return None
        im = Image.open(p).convert("RGBA")
        if im.size != (320, 320):
            if name == "boss_mega_gargantuar":
                im = im.resize((320, 320), Image.Resampling.LANCZOS)
            else:
                k = 320 / im.width
                nh = int(round(im.height * k))
                canvas = Image.new("RGBA", (320, 320), (0, 0, 0, 0))
                canvas.paste(im.resize((320, nh), Image.Resampling.LANCZOS), (0, 0))
                im = canvas
        return np.array(im)

    def write_layers(rig_id, layers, parts=RIG_PARTS):
        for part in parts:
            la = layers[part]
            _save_layer(la, la[..., 3] > 0, f"{rig_id}_{part}")

    for rig_id in BASIC_FAMILY:
        variant = load_norm(rig_id)
        if variant is None:
            continue
        layers = _slice_basic_family(rig_id, variant, basic_img, basic_tex)
        write_layers(rig_id, layers)

    for rig_id in ("boss_sushki", "boss_juice", "boss_mini_imp", "boss_pool_ducky"):
        variant = load_norm(rig_id)
        if variant is None:
            continue
        write_layers(rig_id, _slice_own(rig_id, variant))

    for base, parts in ARMOR_RIG_DELTA_PARTS.items():
        for stage in ("_d1", "_d2"):
            variant = load_norm(f"{base}{stage}")
            if variant is None:
                continue
            if base in OWN_CFG:
                layers = _slice_own(base, variant)
            else:
                layers = _slice_basic_family(base, variant, basic_img, basic_tex)
            write_layers(f"{base}{stage}", layers, parts)

    _write_zombie_skeletons()


# ---------------------------------------------------------------------------
# Этап 5 (риг v2): иерархический 2D-скелет + сетка скиннинга для 13 баз.
# Данные генерируются из только что нарезанных слоёв и пишутся в src/game/zombieSkeleton.ts.
# ---------------------------------------------------------------------------

ZOMBIE_BONE_PARENTS = (
    ("pelvis", None),
    ("torso", "pelvis"),
    ("head", "torso"),
    ("arm_front_upper", "torso"),
    ("arm_front_forearm", "arm_front_upper"),
    ("arm_back_upper", "torso"),
    ("arm_back_forearm", "arm_back_upper"),
    ("leg_front_thigh", "pelvis"),
    ("leg_front_shin", "leg_front_thigh"),
    ("leg_front_foot", "leg_front_shin"),
    ("leg_back_thigh", "pelvis"),
    ("leg_back_shin", "leg_back_thigh"),
    ("leg_back_foot", "leg_back_shin"),
)
SKELETON_TS = ROOT / "src" / "game" / "zombieSkeleton.ts"
SKELETON_RIGS = [
    "boss_basic",
    "boss_cola",
    "boss_headshake",
    "boss_bucket_pot",
    "boss_tray_shield",
    "boss_garland_flag",
    "boss_pool_ducky",
    "boss_snow_sled",
    "boss_mega_gargantuar",
    "boss_super_snowmobile",
    "boss_sushki",
    "boss_juice",
    "boss_mini_imp",
]


def _centroid_rows(mask, y):
    import numpy as np

    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return (160.0, float(y))
    sel = np.abs(ys - y) <= 3.0
    if not sel.any():
        sel = np.abs(ys - y) <= float(np.abs(ys - y).min()) + 1e-6
    return (float(xs[sel].mean()), float(ys[sel].mean()))


def _compute_rig_skeleton(layers, rig_id=""):
    """Пивоты костей в координатах 320×320 из силуэтов слоёв (талия, шея, плечи, локти, бёдра, колени, стопы)."""
    import numpy as np

    masks = {p: layers[p][..., 3] > 24 for p in RIG_PARTS}
    piv = {}

    ty, tx = np.nonzero(masks["torso"])
    tx0, tx1, ty0, ty1 = int(tx.min()), int(tx.max()), int(ty.min()), int(ty.max())
    waist_y = round(float(ty1) - 0.14 * (ty1 - ty0), 1)
    waist_x = round(_centroid_rows(masks["torso"], waist_y)[0], 1)
    piv["pelvis"] = (waist_x, waist_y)
    piv["torso"] = (waist_x, waist_y)

    hy, _hx = np.nonzero(masks["head"])
    neck = _centroid_rows(masks["head"], float(hy.max()) - 3.0)
    piv["head"] = (round(neck[0], 1), round(neck[1], 1))

    torso_mid = ((tx0 + tx1) * 0.5, (ty0 + ty1) * 0.5)
    for part, bone in (("arm_front", "arm_front"), ("arm_back", "arm_back")):
        if rig_id in OWN_CFG and f"{part}_pivots" in OWN_CFG[rig_id]:
            sh_p, el_p = OWN_CFG[rig_id][f"{part}_pivots"]
            piv[f"{bone}_upper"] = (float(sh_p[0]), float(sh_p[1]))
            piv[f"{bone}_forearm"] = (float(el_p[0]), float(el_p[1]))
            continue
        ys, xs = np.nonzero(masks[part])
        pts = np.stack([xs, ys], axis=1).astype(float)
        mean = pts.mean(axis=0)
        _, _, vt = np.linalg.svd(pts - mean, full_matrices=False)
        d = vt[0]
        t = (pts - mean) @ d
        t0, t1 = float(t.min()), float(t.max())
        p0, p1 = mean + d * t0, mean + d * t1
        torso_xy = np.array(torso_mid)
        if float(((p0 - torso_xy) ** 2).sum()) <= float(((p1 - torso_xy) ** 2).sum()):
            sgn, tt0, tt1 = 1.0, t0, t1
        else:
            sgn, tt0, tt1 = -1.0, t1, t0
        shoulder = mean + d * (tt0 + sgn * 3.0)
        mid_t = 0.5 * (tt0 + tt1)
        band = np.abs(t - mid_t) <= max(3.0, abs(tt1 - tt0) * 0.07)
        elbow = pts[band].mean(axis=0) if band.any() else mean + d * mid_t
        piv[f"{bone}_upper"] = (round(float(shoulder[0]), 1), round(float(shoulder[1]), 1))
        piv[f"{bone}_forearm"] = (round(float(elbow[0]), 1), round(float(elbow[1]), 1))

    leg_tops = [float(np.nonzero(masks[p])[0].min()) for p in ("leg_front", "leg_back")]
    hip_row = float(np.clip(waist_y, min(leg_tops) + 2.0, min(leg_tops) + 22.0))
    for part, bone in (("leg_front", "leg_front"), ("leg_back", "leg_back")):
        ys, _xs = np.nonzero(masks[part])
        y0, y1 = float(ys.min()), float(ys.max())
        hip_y = round(float(np.clip(hip_row, y0 + 4.0, y1 - 20.0)), 1)
        hip = _centroid_rows(masks[part], hip_y)
        knee = _centroid_rows(masks[part], hip_y + 0.42 * (y1 - hip_y))
        ankle = _centroid_rows(masks[part], hip_y + 0.80 * (y1 - hip_y))
        piv[f"{bone}_thigh"] = (round(hip[0], 1), round(float(hip_y), 1))
        piv[f"{bone}_shin"] = (round(knee[0], 1), round(knee[1], 1))
        piv[f"{bone}_foot"] = (round(ankle[0], 1), round(ankle[1], 1))
    return piv


def _layer_bbox_union(rig, part):
    """BBox сетки скиннинга: объединение базового слоя и дельта-слоёв брони (с запасом 2 px)."""
    import numpy as np

    files = [OUT_UNITS / f"{rig}_{part}.png", OUT_UNITS / f"{rig}_d1_{part}.png", OUT_UNITS / f"{rig}_d2_{part}.png"]
    boxes = []
    for f in files:
        if not f.exists():
            continue
        a = np.array(Image.open(f).convert("RGBA"))[..., 3]
        ys, xs = np.nonzero(a > 0)
        if len(xs):
            boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    if not boxes:
        return (0, 0, 320, 320)
    x0 = min(b[0] for b in boxes)
    y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes)
    y1 = max(b[3] for b in boxes)
    return (max(0, x0 - 2), max(0, y0 - 2), min(320, x1 + 2), min(320, y1 + 2))


def _write_zombie_skeletons() -> None:
    import numpy as np

    rigs = {}
    for rig in SKELETON_RIGS:
        p = OUT_UNITS / f"{rig}_torso.png"
        if not p.exists():
            print("MISSING RIG BASE:", p)
            continue
        layers = {
            part: np.array(Image.open(OUT_UNITS / f"{rig}_{part}.png").convert("RGBA"))
            for part in RIG_PARTS
            if (OUT_UNITS / f"{rig}_{part}.png").exists()
        }
        piv = _compute_rig_skeleton(layers, rig)
        bones = {}
        for name, parent in ZOMBIE_BONE_PARENTS:
            x, y = piv.get(name, (160.0, 200.0))
            bones[name] = {"parent": parent, "x": float(x), "y": float(y)}
        bbox = {part: list(_layer_bbox_union(rig, part)) for part in ("leg_back", "leg_front", "arm_back", "arm_front", "head", "torso")}
        rigs[rig] = {"bones": bones, "bbox": bbox}

    lines = [
        "// AUTO-GENERATED by scripts/process_assets.py (make_zombie_rig_layers → _write_zombie_skeletons).",
        "// Иерархия костей (2D-скелет) и bbox сеток скиннинга для 13 баз зомби. Не редактировать вручную.",
        "",
        "export type ZombieBoneName =",
        *[f'  | "{name}"' for name, _ in ZOMBIE_BONE_PARENTS],
        "  ;",
        "",
        "export interface ZombieBoneDef {",
        "  parent: ZombieBoneName | null;",
        "  /** Пивот кости в покое, координаты спрайта 320×320. */",
        "  x: number;",
        "  y: number;",
        "}",
        "",
        "export type ZombieMeshPart = \"leg_back\" | \"leg_front\" | \"arm_back\" | \"arm_front\" | \"head\" | \"torso\";",
        "",
        "export interface ZombieRigSkeleton {",
        "  bones: Record<ZombieBoneName, ZombieBoneDef>;",
        "  /** [x0, y0, x1, y1] — bbox сетки скиннинга слоя (объединение базового и дельта-слоёв брони). */",
        "  bbox: Record<ZombieMeshPart, [number, number, number, number]>;",
        "}",
        "",
        "export const ZOMBIE_SKELETONS: Record<string, ZombieRigSkeleton> = {",
    ]
    for rig, data in rigs.items():
        lines.append(f'  {rig}: {{')
        lines.append("    bones: {")
        for name, _parent in ZOMBIE_BONE_PARENTS:
            b = data["bones"][name]
            par = f'"{b["parent"]}"' if b["parent"] else "null"
            lines.append(f'      {name}: {{ parent: {par}, x: {b["x"]:.1f}, y: {b["y"]:.1f} }},')
        lines.append("    },")
        lines.append("    bbox: {")
        for part in ("leg_back", "leg_front", "arm_back", "arm_front", "head", "torso"):
            bb = data["bbox"][part]
            lines.append(f"      {part}: [{bb[0]}, {bb[1]}, {bb[2]}, {bb[3]}],")
        lines.append("    },")
        lines.append("  },")
    lines.append("};")
    lines.append("")
    SKELETON_TS.write_text("\n".join(lines), encoding="utf-8")
    print("zombie skeletons written to", SKELETON_TS)


def make_stage3_derived(units: dict[str, Image.Image]) -> None:
    # make_boss_variants() пишет варианты на диск, но не в словарь units — подхватим их
    for p in sorted(OUT_UNITS.glob("*.png")):
        if p.stem not in units:
            units[p.stem] = Image.open(p).convert("RGBA")
    make_pumpkin_layers(units)
    make_tall_nut_stages(units)
    make_catapult_parts(units)
    make_dog_bite(units)
    make_boss_armor_stages(units)
    make_variant_damage_sprites(units)
    make_zombie_rig_layers()


def build_stages() -> dict:
    base = Image.open(ARTIFACTS / RAW_FILES["stage_yard_day"]).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
    gx, gy, gw, gh = 384, 186, 1026, 660

    def harmonize_grass(img: Image.Image, rows: int, skip_rows: set[int] | None = None, tint_dark=(16, 78, 62), tint_light=(56, 160, 120), box=(gx, gy, gw, gh)) -> Image.Image:
        out = img.copy().convert("RGBA")
        bx, by, bw, bh = box
        cw = bw / 9.0
        ch = bh / float(rows)
        overlay = Image.new("RGBA", out.size, (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay, "RGBA")
        for r in range(rows):
            if skip_rows and r in skip_rows:
                continue
            for c in range(9):
                x0 = int(round(bx + c * cw))
                y0 = int(round(by + r * ch))
                x1 = int(round(bx + (c + 1) * cw))
                y1 = int(round(by + (r + 1) * ch))
                col = tint_light if (r + c) % 2 == 0 else tint_dark
                # Subtle mowing checkerboard without white border lines ("разграничительная метка")
                od.rectangle([x0, y0, x1, y1], fill=(*col, 38))
        overlay = overlay.filter(ImageFilter.GaussianBlur(radius=1.8))
        out = Image.alpha_composite(out, overlay)
        return out.convert("RGB")

    # 1. Yard Day
    yard_day = harmonize_grass(base, 5, tint_dark=(16, 78, 62), tint_light=(56, 160, 120))
    yard_day.save(OUT_STAGES / "stage_yard_day.png", optimize=True)

    # 2. Yard Night: use custom Nano Banana render (exact coordinates 378, 146, 1053, 720)
    night_custom = sorted(ARTIFACTS.glob("stage_yard_night_raw*.jpg"))
    if night_custom:
        yn = Image.open(night_custom[-1]).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
        yard_night = harmonize_grass(yn, 5, tint_dark=(14, 34, 68), tint_light=(36, 78, 120), box=(378, 146, 1053, 720))
        yard_night.save(OUT_STAGES / "stage_yard_night.png", optimize=True)
        night_geom = {"gridX": 378, "gridY": 146, "gridW": 1053, "gridH": 720, "rows": 5, "cols": 9}
    else:
        night_base = ImageEnhance.Brightness(base).enhance(0.58)
        night_base.save(OUT_STAGES / "stage_yard_night.png", optimize=True)
        night_geom = {"gridX": gx, "gridY": gy, "gridW": gw, "gridH": gh, "rows": 5, "cols": 9}

    # 3. Pool: preserve hand-painted crystal pool from Nano Banana stage_pool_raw!
    pool_custom = sorted(ARTIFACTS.glob("stage_pool_raw*.jpg"))
    if pool_custom:
        pool_im = Image.open(pool_custom[-1]).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
        pool_im.save(OUT_STAGES / "stage_pool.png", optimize=True)
        pool_geom = {"gridX": 384, "gridY": 178, "gridW": 990, "gridH": 690, "rows": 6, "cols": 9}
    else:
        pool_img = harmonize_grass(base, 6, skip_rows={2, 3}, tint_dark=(16, 78, 64), tint_light=(54, 156, 118))
        pool_img.save(OUT_STAGES / "stage_pool.png", optimize=True)
        pool_geom = {"gridX": gx, "gridY": gy, "gridW": gw, "gridH": gh, "rows": 6, "cols": 9}

    # 4. Roof: authentic PopCap PvZ winter terracotta rooftop without left brick gable/chimney
    roof_no_chimney = ROOT / "assets_src" / "stage3_raw" / "raw_jpg" / "stage_roof.jpg"
    roof_art = sorted(ARTIFACTS.glob("stage_roof_no_chimney*.jpg"))
    roof_fallback = sorted(ARTIFACTS.glob("stage_roof_raw_v3*.jpg"))
    roof_src = (
        roof_no_chimney
        if roof_no_chimney.exists()
        else (roof_art[-1] if roof_art else (roof_fallback[-1] if roof_fallback else None))
    )
    if roof_src is not None:
        rf = Image.open(roof_src).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
        rf.save(OUT_STAGES / "stage_roof.png", optimize=True)
        roof_geom = {"gridX": 274, "gridY": 228, "gridW": 1152, "gridH": 600, "rows": 5, "cols": 9}
    else:
        base.save(OUT_STAGES / "stage_roof.png", optimize=True)
        roof_geom = {"gridX": gx, "gridY": gy, "gridW": gw, "gridH": gh, "rows": 5, "cols": 9}

    return {
        "canvas": {"w": 1600, "h": 900},
        "yard": {"gridX": gx, "gridY": gy, "gridW": gw, "gridH": gh, "rows": 5, "cols": 9},
        "night": night_geom,
        "pool": pool_geom,
        "roof": roof_geom,
    }


def main() -> None:
    units = process_cutout_sprites()
    make_boss_variants(units)
    make_zombie_parts_and_debris(units)
    make_stage3_derived(units)
    make_remaining_plants(units)
    make_props_and_projectiles()
    layouts = build_stages()
    with open(OUT_SPRITES / "grid_layouts.json", "w", encoding="utf-8") as f:
        json.dump(layouts, f, indent=2)
    print("Generated Step 2 assets:", len(list(OUT_UNITS.glob("*.png"))), "units,", len(list(OUT_STAGES.glob("*.png"))), "stages")


if __name__ == "__main__":
    main()
