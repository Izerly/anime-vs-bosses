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
    "boss_mini_imp",
    "boss_ash",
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
        elif name in ("flower_pot", "pumpkin"):
            unit = fit_to_unit_canvas(im, size=280, foot_y_ratio=0.92, fill_ratio=0.88)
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

    # boss_pool_ducky (3x supersampled inflatable ducky ring + water ripple)
    ducky = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    upper = base.crop((0, 0, w, 216))
    ducky.paste(upper, (0, 12), upper)
    dk_hi = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dk_hi, "RGBA")
    dd.ellipse([162, 660, 798, 816], fill=(41, 165, 232, 165), outline=(210, 244, 255, 225), width=11)
    dd.ellipse([198, 534, 738, 750], fill=(255, 213, 48, 255), outline=(28, 21, 38, 255), width=14)
    dd.ellipse([288, 564, 648, 696], fill=(45, 165, 230, 255), outline=(28, 21, 38, 255), width=9)
    dd.ellipse([150, 444, 294, 588], fill=(255, 220, 62, 255), outline=(28, 21, 38, 255), width=12)
    dd.polygon([(156, 504), (84, 528), (156, 552)], fill=(255, 125, 25, 255), outline=(28, 21, 38, 255), width=9)
    dd.ellipse([186, 480, 216, 510], fill=(28, 21, 38, 255))
    ducky = Image.alpha_composite(ducky, dk_hi.resize((w, h), Image.Resampling.LANCZOS))
    ducky.save(OUT_UNITS / "boss_pool_ducky.png")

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


def draw_stylized_anime_plant(
    name: str,
    hair_color: tuple[int, int, int],
    dress_color: tuple[int, int, int],
    hat_type: str = "none",
    hat_color: tuple[int, int, int] = (140, 80, 200),
    prop: str = "none",
    hair_style: str = "bob",
    mood: str = "happy",
) -> None:
    """3x supersampled (840x840 -> 280x280) soft anime-chibi sprites with unique accessories."""
    path = OUT_UNITS / f"{name}.png"
    if name in RAW_FILES or name in DERIVED_FROM_RAW:
        return

    S = 3
    W = 280 * S
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    ink = (42, 30, 52, 255)
    lw = 7  # delicate ~2.3px outline after 3x downsample!
    dark_hair = (max(0, hair_color[0] - 48), max(0, hair_color[1] - 48), max(0, hair_color[2] - 48), 255)
    hi_hair = (min(255, hair_color[0] + 55), min(255, hair_color[1] + 55), min(255, hair_color[2] + 55), 220)
    dark_dress = (max(0, dress_color[0] - 44), max(0, dress_color[1] - 44), max(0, dress_color[2] - 44), 255)

    if name == "lily_pad":
        d.ellipse([96, 460, 744, 740], fill=(48, 162, 86, 255), outline=ink, width=14)
        d.ellipse([132, 488, 708, 708], fill=(74, 194, 110, 220), outline=(185, 248, 210, 190), width=8)
        d.polygon([(420, 600), (744, 540), (744, 650)], fill=(0, 0, 0, 0))
        d.ellipse([348, 412, 492, 548], fill=(248, 174, 218, 255), outline=ink, width=11)
        d.ellipse([378, 434, 462, 514], fill=(255, 215, 240, 230))
        im.resize((280, 280), Image.Resampling.LANCZOS).save(path)
        return
    if name == "flower_pot":
        d.polygon([(180, 444), (660, 444), (590, 750), (250, 750)], fill=(196, 92, 52, 255), outline=ink, width=14)
        d.polygon([(208, 456), (340, 456), (315, 738), (262, 738)], fill=(224, 118, 72, 180))
        d.rounded_rectangle([136, 366, 704, 468], radius=32, fill=(224, 114, 66, 255), outline=ink, width=14)
        d.ellipse([194, 382, 646, 448], fill=(78, 48, 30, 255))
        im.resize((280, 280), Image.Resampling.LANCZOS).save(path)
        return
    if name == "pumpkin":
        d.ellipse([78, 270, 762, 756], fill=(248, 146, 34, 185), outline=ink, width=14)
        d.ellipse([196, 278, 644, 748], outline=(255, 205, 95, 210), width=11)
        d.polygon([(282, 448), (342, 532), (228, 532)], fill=(255, 240, 140, 255), outline=ink, width=9)
        d.polygon([(558, 448), (618, 532), (504, 532)], fill=(255, 240, 140, 255), outline=ink, width=9)
        d.polygon([(280, 610), (560, 610), (490, 678), (350, 678)], fill=(255, 240, 140, 255), outline=ink, width=9)
        im.resize((280, 280), Image.Resampling.LANCZOS).save(path)
        return

    # Hair back layer by style
    if hair_style == "twintails":
        d.ellipse([128, 195, 252, 540], fill=(*hair_color, 255), outline=ink, width=lw)
        d.ellipse([588, 195, 712, 540], fill=(*hair_color, 255), outline=ink, width=lw)
    elif hair_style == "long":
        d.rounded_rectangle([206, 158, 634, 640], radius=150, fill=(*hair_color, 255), outline=ink, width=lw)
    elif hair_style == "spiky":
        for ang_deg in range(-75, 80, 25):
            rad = math.radians(ang_deg - 90)
            cx0, cy0 = 420 + math.cos(rad) * 180, 310 + math.sin(rad) * 170
            tx, ty = 420 + math.cos(rad) * 320, 310 + math.sin(rad) * 290
            d.polygon([(cx0 - 38, cy0), (tx, ty), (cx0 + 38, cy0)], fill=(*hair_color, 255), outline=ink, width=lw)
    d.ellipse([226, 154, 614, 510], fill=(*hair_color, 255), outline=ink, width=lw)

    # Legs & cute winter boots
    d.rounded_rectangle([340, 624, 392, 744], radius=18, fill=(255, 224, 200, 255), outline=ink, width=lw)
    d.rounded_rectangle([448, 624, 500, 744], radius=18, fill=(255, 224, 200, 255), outline=ink, width=lw)
    d.rounded_rectangle([322, 704, 408, 768], radius=22, fill=(*dress_color, 255), outline=ink, width=lw)
    d.rounded_rectangle([432, 704, 518, 768], radius=22, fill=(*dress_color, 255), outline=ink, width=lw)

    # Cute side arms
    d.rounded_rectangle([244, 466, 326, 516], radius=22, fill=(*dress_color, 255), outline=ink, width=lw)
    d.ellipse([226, 470, 266, 512], fill=(255, 228, 210, 255), outline=ink, width=lw)
    d.rounded_rectangle([514, 466, 596, 516], radius=22, fill=(*dress_color, 255), outline=ink, width=lw)
    d.ellipse([574, 470, 614, 512], fill=(255, 228, 210, 255), outline=ink, width=lw)

    # Dress with cel shading & fluffy white winter trim
    d.polygon([(350, 434), (490, 434), (566, 660), (274, 660)], fill=(*dress_color, 255), outline=ink, width=lw)
    d.polygon([(420, 434), (490, 434), (566, 660), (420, 660)], fill=dark_dress)
    d.polygon([(350, 434), (490, 434), (566, 660), (274, 660)], outline=ink, width=lw)
    d.rounded_rectangle([268, 626, 572, 672], radius=22, fill=(244, 250, 255, 255), outline=ink, width=lw)

    # Face + anime bangs
    d.ellipse([272, 198, 568, 458], fill=(255, 232, 214, 255), outline=ink, width=lw)
    # Eyes by mood
    for ex in (354, 486):
        if mood == "sleepy":
            d.arc([ex - 34, 304, ex + 34, 356], start=10, end=170, fill=ink, width=lw + 2)
        elif mood == "grumpy":
            d.ellipse([ex - 36, 294, ex + 36, 374], fill=(255, 255, 255, 255), outline=ink, width=lw)
            d.ellipse([ex - 25, 308, ex + 25, 368], fill=(*hair_color, 255))
            d.ellipse([ex - 13, 322, ex + 13, 354], fill=ink)
            d.ellipse([ex - 18, 308, ex - 2, 326], fill=(255, 255, 255, 255))
            b_tilt = 22 if ex < 420 else -22
            d.line([(ex - 40, 286 - b_tilt // 2), (ex + 40, 286 + b_tilt // 2)], fill=ink, width=lw + 2)
        else:
            d.ellipse([ex - 38, 290, ex + 38, 380], fill=(255, 255, 255, 255), outline=ink, width=lw)
            d.ellipse([ex - 27, 304, ex + 27, 372], fill=(*hair_color, 255))
            d.ellipse([ex - 21, 308, ex + 21, 342], fill=dark_hair)
            d.ellipse([ex - 13, 322, ex + 13, 352], fill=ink)
            d.ellipse([ex - 18, 304, ex - 2, 324], fill=(255, 255, 255, 255))
            d.ellipse([ex + 6, 348, ex + 17, 360], fill=(255, 255, 255, 230))
    # Blush & cute mouth
    d.ellipse([294, 372, 342, 398], fill=(255, 146, 165, 175))
    d.ellipse([498, 372, 546, 398], fill=(255, 146, 165, 175))
    if mood == "grumpy":
        d.arc([390, 406, 450, 434], start=195, end=345, fill=ink, width=lw)
    else:
        d.arc([386, 382, 454, 424], start=15, end=165, fill=ink, width=lw)

    # Tapered anime bangs instead of flat semicircular cap
    d.chord([264, 168, 576, 316], start=180, end=360, fill=(*hair_color, 255), outline=ink, width=lw)
    for bx in (315, 385, 455, 525):
        d.polygon([(bx - 32, 238), (bx, 294), (bx + 32, 238)], fill=(*hair_color, 255), outline=ink, width=lw - 1)
    d.arc([304, 200, 536, 282], start=195, end=345, fill=hi_hair, width=10)

    if hat_type == "mushroom":
        d.chord([176, 62, 664, 310], start=180, end=360, fill=(*hat_color, 255), outline=ink, width=lw)
        d.ellipse([246, 114, 302, 170], fill=(255, 255, 255, 225))
        d.ellipse([510, 128, 560, 178], fill=(255, 255, 255, 225))
    elif hat_type == "cat":
        d.polygon([(274, 204), (236, 74), (354, 162)], fill=(250, 250, 255, 255), outline=ink, width=lw)
        d.polygon([(566, 204), (604, 74), (486, 162)], fill=(250, 250, 255, 255), outline=ink, width=lw)
        d.rounded_rectangle([320, 88, 520, 198], radius=48, fill=(220, 42, 52, 255), outline=ink, width=lw)
        d.rounded_rectangle([310, 168, 530, 208], radius=18, fill=(246, 250, 255, 255), outline=ink, width=lw)
    elif hat_type == "star":
        pts = []
        for i in range(10):
            ang = -math.pi / 2 + i * math.pi / 5
            rad = 285 if i % 2 == 0 else 148
            pts.append((420 + math.cos(ang) * rad, 340 + math.sin(ang) * rad))
        d.polygon(pts, fill=(255, 218, 56, 145), outline=ink, width=lw)
    elif hat_type == "visor":
        d.rounded_rectangle([296, 286, 544, 372], radius=32, fill=(232, 72, 240, 185), outline=ink, width=lw)
    elif hat_type == "mushroom_ice":
        # ледяная шапка-гриб со снежной каймой и сосульками
        d.chord([176, 62, 664, 310], start=180, end=360, fill=(150, 220, 252, 255), outline=ink, width=lw)
        d.rounded_rectangle([168, 250, 672, 312], radius=30, fill=(246, 252, 255, 255), outline=ink, width=lw)
        for ix in (240, 330, 420, 510, 600):
            d.polygon([(ix - 18, 306), (ix, 358), (ix + 18, 306)], fill=(214, 244, 255, 255), outline=ink, width=lw - 2)
        for (ox, oy, rr) in [(290, 150, 22), (440, 120, 26), (560, 172, 20)]:
            d.ellipse([ox - rr, oy - rr, ox + rr, oy + rr], fill=(255, 255, 255, 220))
    elif hat_type == "mushroom_doom":
        # тёмная шляпа Судьбогриба с алыми пятнами и сердитыми бровями
        d.chord([150, 40, 690, 320], start=180, end=360, fill=(58, 44, 84, 255), outline=ink, width=lw)
        for (ox, oy, rr) in [(270, 130, 30), (420, 96, 34), (560, 140, 26), (350, 190, 20), (500, 200, 22)]:
            d.ellipse([ox - rr, oy - rr, ox + rr, oy + rr], fill=(226, 64, 86, 235), outline=ink, width=lw - 2)
    elif hat_type == "chili":
        # острые красные «рожки» перца и зелёный хвостик
        d.polygon([(262, 196), (206, 74), (346, 150)], fill=(226, 48, 44, 255), outline=ink, width=lw)
        d.polygon([(578, 196), (634, 74), (494, 150)], fill=(226, 48, 44, 255), outline=ink, width=lw)
        d.polygon([(420, 176), (392, 40), (448, 40)], fill=(76, 156, 64, 255), outline=ink, width=lw)
    elif hat_type == "garlic":
        # белая чесночная корона-косичка
        d.chord([236, 92, 604, 300], start=180, end=360, fill=(250, 246, 236, 255), outline=ink, width=lw)
        for bx in (300, 420, 540):
            d.ellipse([bx - 44, 150, bx + 44, 250], fill=(255, 252, 244, 255), outline=ink, width=lw - 1)
            d.line([(bx, 150), (bx, 232)], fill=(206, 196, 176, 230), width=lw - 2)
    elif hat_type == "fan":
        # пропеллер-клевер на палочке
        d.line([(420, 170), (420, 40)], fill=(120, 78, 36, 255), width=lw + 2)
        for ang in (0, 120, 240):
            rad = math.radians(ang - 90)
            d.ellipse(
                [420 + math.cos(rad) * 96 - 56, 70 + math.sin(rad) * 96 - 44, 420 + math.cos(rad) * 96 + 56, 70 + math.sin(rad) * 96 + 44],
                fill=(86, 196, 92, 255),
                outline=ink,
                width=lw,
            )
        d.ellipse([398, 48, 442, 92], fill=(255, 220, 80, 255), outline=ink, width=lw)
    elif hat_type == "cup":
        # чашка кофе с паром
        for cx0, cy0 in [(360, 92), (420, 70), (480, 96)]:
            d.arc([cx0 - 22, cy0 - 26, cx0 + 22, cy0 + 26], start=250, end=110, fill=(230, 230, 240, 210), width=lw - 1)
        d.rounded_rectangle([306, 126, 534, 236], radius=26, fill=(250, 250, 255, 255), outline=ink, width=lw)
        d.arc([500, 150, 590, 220], start=-80, end=80, fill=ink, width=lw + 2)
        d.ellipse([326, 132, 514, 160], fill=(112, 66, 36, 255))
    elif hat_type == "kelp":
        # водоросли-ленты вместо волос
        for bx in (250, 320, 420, 520, 580):
            d.ellipse([bx - 30, 140, bx + 30, 420], fill=(40, 160, 110, 255), outline=ink, width=lw - 2)
    elif hat_type == "magnet_hat":
        # красно-белая подкова магнита
        d.chord([206, 70, 634, 300], start=180, end=360, fill=(190, 46, 60, 255), outline=ink, width=lw)
        d.arc([270, 110, 570, 300], start=200, end=340, fill=(232, 234, 240, 255), width=lw + 6)
    elif hat_type == "crown_spike":
        # корона из колючек
        for ix in range(250, 600, 70):
            d.polygon([(ix - 26, 190), (ix, 70), (ix + 26, 190)], fill=(196, 150, 74, 255), outline=ink, width=lw - 1)

    if prop == "cannon":
        d.rounded_rectangle([496, 404, 724, 524], radius=42, fill=(*dress_color, 255), outline=ink, width=lw)
        d.ellipse([664, 396, 732, 532], fill=(28, 62, 28, 255), outline=ink, width=lw)
    elif prop == "gatling":
        d.rounded_rectangle([490, 390, 740, 530], radius=36, fill=(48, 128, 62, 255), outline=ink, width=lw)
        for by in (418, 456, 494):
            d.ellipse([700, by - 14, 746, by + 18], fill=(24, 48, 24, 255), outline=ink, width=lw)
    elif prop == "three":
        for cy in (360, 444, 528):
            d.rounded_rectangle([504, cy - 26, 718, cy + 26], radius=24, fill=(*dress_color, 255), outline=ink, width=lw)
    elif prop == "pult":
        d.arc([500, 216, 732, 564], start=-70, end=70, fill=(130, 82, 42, 255), width=20)
        d.ellipse([588, 186, 698, 290], fill=(*dress_color, 255), outline=ink, width=lw)
    elif prop == "magnet":
        d.arc([486, 276, 726, 528], start=-90, end=90, fill=(220, 42, 48, 255), width=40)
    elif prop == "umbrella":
        d.chord([186, 54, 654, 306], start=180, end=360, fill=(224, 48, 58, 255), outline=ink, width=lw)
        d.line([(420, 190), (430, 540)], fill=(120, 78, 36, 255), width=lw + 2)
    elif prop == "lantern":
        d.line([(600, 330), (650, 470)], fill=(96, 66, 34, 255), width=lw + 2)
        d.rounded_rectangle([614, 452, 700, 534], radius=16, fill=(255, 216, 92, 255), outline=ink, width=lw)
        d.rounded_rectangle([632, 470, 682, 516], radius=10, fill=(255, 248, 200, 235))
    elif prop == "shovel":
        d.line([(618, 320), (690, 520)], fill=(130, 84, 44, 255), width=lw + 4)
        d.polygon([(650, 500), (742, 520), (704, 624), (650, 592)], fill=(196, 208, 222, 255), outline=ink, width=lw)
        d.line([(668, 520), (692, 584)], fill=(236, 242, 250, 200), width=lw - 1)
    elif prop == "sound":
        d.arc([540, 300, 726, 528], start=-70, end=70, fill=(226, 240, 255, 255), width=lw + 2)
        d.arc([580, 340, 780, 488], start=-60, end=60, fill=(226, 240, 255, 200), width=lw)

    im.resize((280, 280), Image.Resampling.LANCZOS).save(path)


def make_remaining_plants() -> None:
    specs = [
        ("repeater", (46, 172, 66), (56, 166, 74), "none", (0, 0, 0), "cannon", "spiky", "grumpy"),
        ("puff_shroom", (158, 92, 214), (132, 74, 188), "mushroom", (164, 96, 224), "none", "bob", "happy"),
        ("sun_shroom", (245, 204, 62), (225, 168, 42), "mushroom", (255, 214, 72), "none", "bob", "sleepy"),
        ("fume_shroom", (134, 62, 182), (108, 48, 152), "mushroom", (142, 68, 198), "cannon", "twintails", "grumpy"),
        ("grave_buster", (72, 68, 92), (54, 50, 74), "none", (0, 0, 0), "shovel", "long", "grumpy"),
        ("hypno_shroom", (232, 82, 218), (92, 206, 238), "mushroom", (238, 86, 226), "sound", "long", "happy"),
        ("scaredy_shroom", (142, 86, 198), (112, 66, 164), "mushroom", (148, 88, 208), "none", "long", "sleepy"),
        ("ice_shroom", (128, 212, 250), (76, 168, 228), "mushroom_ice", (136, 224, 255), "none", "long", "sleepy"),
        ("doom_shroom", (62, 46, 78), (146, 36, 48), "mushroom_doom", (54, 42, 66), "none", "spiky", "grumpy"),
        ("lily_pad", (56, 168, 92), (56, 168, 92), "none", (0, 0, 0), "none", "bob", "happy"),
        ("squash", (92, 178, 56), (76, 154, 44), "none", (0, 0, 0), "none", "bob", "grumpy"),
        ("threepeater", (62, 184, 74), (48, 154, 62), "none", (0, 0, 0), "three", "twintails", "happy"),
        ("tangle_kelp", (34, 148, 118), (28, 118, 96), "kelp", (0, 0, 0), "none", "long", "grumpy"),
        ("jalapeno", (228, 44, 44), (196, 34, 34), "chili", (0, 0, 0), "none", "spiky", "grumpy"),
        ("spikeweed", (98, 146, 62), (76, 118, 48), "crown_spike", (0, 0, 0), "none", "spiky", "grumpy"),
        ("torchwood", (246, 128, 38), (146, 86, 44), "none", (0, 0, 0), "none", "spiky", "grumpy"),
        ("tall_nut", (164, 108, 58), (138, 88, 46), "none", (0, 0, 0), "none", "long", "grumpy"),
        ("sea_shroom", (68, 184, 162), (54, 148, 132), "mushroom", (78, 198, 174), "none", "bob", "happy"),
        ("plantern", (248, 206, 74), (92, 156, 72), "none", (0, 0, 0), "lantern", "bob", "happy"),
        ("cactus", (78, 168, 78), (64, 142, 64), "crown_spike", (0, 0, 0), "cannon", "spiky", "grumpy"),
        ("blover", (96, 202, 104), (72, 166, 82), "fan", (0, 0, 0), "none", "twintails", "happy"),
        ("split_pea", (66, 178, 66), (52, 148, 52), "none", (0, 0, 0), "cannon", "twintails", "happy"),
        ("starfruit", (255, 212, 48), (242, 178, 32), "star", (255, 212, 48), "none", "twintails", "happy"),
        ("pumpkin", (248, 148, 36), (248, 148, 36), "none", (0, 0, 0), "none", "bob", "happy"),
        ("flower_pot", (198, 94, 52), (198, 94, 52), "none", (0, 0, 0), "none", "bob", "happy"),
        ("cabbage_pult", (112, 194, 86), (82, 154, 62), "none", (0, 0, 0), "pult", "twintails", "happy"),
        ("magnet_shroom", (192, 54, 66), (118, 128, 152), "magnet_hat", (186, 52, 62), "magnet", "bob", "happy"),
        ("kernel_pult", (246, 202, 58), (104, 168, 64), "none", (0, 0, 0), "pult", "long", "happy"),
        ("coffee_bean", (134, 84, 52), (102, 62, 38), "cup", (0, 0, 0), "none", "spiky", "happy"),
        ("garlic", (238, 228, 214), (168, 192, 142), "garlic", (0, 0, 0), "none", "bob", "grumpy"),
        ("umbrella_leaf", (218, 54, 64), (72, 164, 78), "none", (0, 0, 0), "umbrella", "long", "happy"),
        ("marigold", (255, 240, 210), (242, 198, 54), "star", (242, 198, 54), "none", "twintails", "happy"),
        ("melon_pult", (58, 152, 64), (44, 124, 52), "none", (0, 0, 0), "pult", "long", "grumpy"),
        ("gatling_pea", (42, 148, 56), (52, 118, 56), "none", (0, 0, 0), "gatling", "spiky", "grumpy"),
        ("twin_sunflower", (255, 212, 56), (72, 168, 74), "star", (255, 212, 56), "none", "twintails", "happy"),
        ("gloom_shroom", (102, 54, 148), (82, 42, 124), "mushroom", (108, 58, 158), "gatling", "spiky", "grumpy"),
        ("cattail", (244, 246, 252), (72, 158, 122), "cat", (220, 42, 52), "none", "long", "happy"),
        ("winter_melon", (74, 186, 238), (54, 146, 204), "none", (0, 0, 0), "pult", "long", "happy"),
    ]
    for item in specs:
        draw_stylized_anime_plant(*item)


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

    # 4. Roof: authentic PopCap PvZ winter terracotta rooftop from Nano Banana stage_roof_raw_v3 (extends cleanly to right border!)
    roof_custom = sorted(ARTIFACTS.glob("stage_roof_raw_v3*.jpg"))
    if roof_custom:
        rf = Image.open(roof_custom[-1]).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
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
    make_remaining_plants()
    make_props_and_projectiles()
    layouts = build_stages()
    with open(OUT_SPRITES / "grid_layouts.json", "w", encoding="utf-8") as f:
        json.dump(layouts, f, indent=2)
    print("Generated Step 2 assets:", len(list(OUT_UNITS.glob("*.png"))), "units,", len(list(OUT_STAGES.glob("*.png"))), "stages")


if __name__ == "__main__":
    main()
