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

    # Helper to tint hair/dress hues on our Nano Banana anime girls while keeping faces/skin crisp!
    def hue_shift_plant(src_img: Image.Image, target_path: Path, shift_deg: float, sat_mul: float = 1.0, val_mul: float = 1.0) -> Image.Image:
        rgba = src_img.convert("RGBA")
        px = rgba.load()
        w0, h0 = rgba.size
        import colorsys
        for yy in range(h0):
            for xx in range(w0):
                r, g, b, a = px[xx, yy]
                if a < 20:
                    continue
                # Preserve warm skin/dark outlines/white highlights: only shift strongly saturated or colored areas
                mx, mn = max(r, g, b), min(r, g, b)
                if mx - mn < 28 or (r > 205 and g > 155 and b > 130 and r > b + 20 and g > b + 8):
                    continue
                h_v, s_v, v_v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
                nh = (h_v + shift_deg / 360.0) % 1.0
                ns = min(1.0, s_v * sat_mul)
                nv = min(1.0, v_v * val_mul)
                nr, ng, nb = colorsys.hsv_to_rgb(nh, ns, nv)
                px[xx, yy] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
        rgba.save(target_path)
        return rgba

    if "snow_pea" in units and "peashooter" in units and "potato_mine" in units and "sunflower" in units:
        sp = units["snow_pea"]
        ps = units["peashooter"]
        pm = units["potato_mine"]
        sf = units["sunflower"]

        # Cattail: snow_pea-chan wearing Santa hat + cat ears, sitting snugly on lily pad!
        ct = sp.copy().resize((210, 210), Image.Resampling.LANCZOS)
        c_full = Image.new("RGBA", (280, 280), (0, 0, 0, 0))
        lily = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lily, "RGBA")
        ld.ellipse([96, 590, 744, 790], fill=(48, 162, 86, 255), outline=(28, 21, 38, 255), width=12)
        ld.polygon([(420, 690), (744, 650), (744, 730)], fill=(0, 0, 0, 0))
        c_full = Image.alpha_composite(c_full, lily.resize((280, 280), Image.Resampling.LANCZOS))
        c_full.paste(ct, (35, 36), ct)
        hat = Image.new("RGBA", (840, 840), (0, 0, 0, 0))
        hd = ImageDraw.Draw(hat, "RGBA")
        # Cute cat ears + Santa hat seated flush over her hair crown (x=338..478, y=188..224)
        hd.polygon([(334, 202), (306, 114), (388, 174)], fill=(250, 248, 255, 255), outline=(28, 21, 38, 255), width=9)
        hd.polygon([(338, 186), (322, 134), (370, 170)], fill=(255, 168, 192, 255))
        hd.polygon([(482, 204), (510, 116), (428, 176)], fill=(250, 248, 255, 255), outline=(28, 21, 38, 255), width=9)
        hd.polygon([(478, 188), (494, 136), (446, 172)], fill=(255, 168, 192, 255))
        hd.rounded_rectangle([348, 134, 468, 214], radius=38, fill=(220, 42, 52, 255), outline=(28, 21, 38, 255), width=9)
        hd.rounded_rectangle([338, 190, 478, 224], radius=16, fill=(246, 250, 255, 255), outline=(28, 21, 38, 255), width=8)
        c_full = Image.alpha_composite(c_full, hat.resize((280, 280), Image.Resampling.LANCZOS))
        c_full.save(OUT_UNITS / "cattail.png")

        # Cohesive hue-shifted Nano Banana anime-chibi variants for key night/pool/roof plants!
        hue_shift_plant(ps, OUT_UNITS / "puff_shroom.png", 160, 1.0, 0.95)
        hue_shift_plant(ps, OUT_UNITS / "fume_shroom.png", 150, 1.15, 0.88)
        hue_shift_plant(ps, OUT_UNITS / "gloom_shroom.png", 170, 1.25, 0.72)
        hue_shift_plant(ps, OUT_UNITS / "scaredy_shroom.png", 145, 0.85, 0.95)
        hue_shift_plant(ps, OUT_UNITS / "sea_shroom.png", 55, 1.0, 0.95)
        hue_shift_plant(ps, OUT_UNITS / "split_pea.png", -18, 1.05, 1.0)
        hue_shift_plant(ps, OUT_UNITS / "cactus.png", 25, 0.95, 0.90)
        hue_shift_plant(sp, OUT_UNITS / "ice_shroom.png", 15, 1.1, 0.95)
        hue_shift_plant(sp, OUT_UNITS / "winter_melon.png", -10, 1.1, 1.0)
        hue_shift_plant(sf, OUT_UNITS / "sun_shroom.png", 12, 1.05, 0.95)
        hue_shift_plant(sf, OUT_UNITS / "starfruit.png", -8, 1.15, 1.05)
        hue_shift_plant(sf, OUT_UNITS / "kernel_pult.png", -18, 1.0, 0.98)
        hue_shift_plant(sf, OUT_UNITS / "marigold.png", 15, 0.3, 1.1)
        hue_shift_plant(pm, OUT_UNITS / "squash.png", 80, 1.2, 0.95)
        hue_shift_plant(pm, OUT_UNITS / "cabbage_pult.png", 95, 1.1, 1.0)
        hue_shift_plant(pm, OUT_UNITS / "melon_pult.png", 110, 1.2, 0.92)
        hue_shift_plant(pm, OUT_UNITS / "jalapeno.png", -28, 1.5, 1.0)
        hue_shift_plant(pm, OUT_UNITS / "torchwood.png", -10, 1.4, 1.0)
        hue_shift_plant(pm, OUT_UNITS / "hypno_shroom.png", 220, 1.3, 1.05)
        hue_shift_plant(pm, OUT_UNITS / "doom_shroom.png", 190, 0.6, 0.65)
        hue_shift_plant(pm, OUT_UNITS / "grave_buster.png", 180, 0.4, 0.72)
        hue_shift_plant(pm, OUT_UNITS / "magnet_shroom.png", -35, 1.2, 0.95)
        hue_shift_plant(pm, OUT_UNITS / "coffee_bean.png", -5, 1.1, 0.85)
        hue_shift_plant(pm, OUT_UNITS / "garlic.png", 20, 0.25, 1.1)
        hue_shift_plant(pm, OUT_UNITS / "umbrella_leaf.png", 105, 1.15, 1.0)
        hue_shift_plant(pm, OUT_UNITS / "plantern.png", 14, 1.25, 1.05)
        hue_shift_plant(pm, OUT_UNITS / "blover.png", 88, 1.2, 1.05)
        hue_shift_plant(pm, OUT_UNITS / "spikeweed.png", 72, 1.0, 0.90)
        hue_shift_plant(pm, OUT_UNITS / "tangle_kelp.png", 125, 1.15, 0.85)
    return units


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
    """3x supersampled (840x840 -> 280x280) soft anime-chibi sprites for remaining Step 2 units."""
    path = OUT_UNITS / f"{name}.png"
    derived_nanobanana = {
        "twin_sunflower", "repeater", "gatling_pea", "threepeater", "tall_nut", "winter_melon",
        "cattail", "puff_shroom", "fume_shroom", "gloom_shroom", "scaredy_shroom", "sea_shroom",
        "split_pea", "cactus", "ice_shroom", "sun_shroom", "starfruit", "kernel_pult", "marigold",
        "squash", "cabbage_pult", "melon_pult", "jalapeno", "torchwood", "hypno_shroom", "doom_shroom",
        "grave_buster", "magnet_shroom", "coffee_bean", "garlic", "umbrella_leaf", "plantern",
        "blover", "spikeweed", "tangle_kelp",
    }
    if name in RAW_FILES or name in derived_nanobanana:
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

    im.resize((280, 280), Image.Resampling.LANCZOS).save(path)


def make_remaining_plants() -> None:
    specs = [
        ("repeater", (46, 172, 66), (56, 166, 74), "none", (0, 0, 0), "cannon", "spiky", "grumpy"),
        ("puff_shroom", (158, 92, 214), (132, 74, 188), "mushroom", (164, 96, 224), "none", "bob", "happy"),
        ("sun_shroom", (245, 204, 62), (225, 168, 42), "mushroom", (255, 214, 72), "none", "bob", "sleepy"),
        ("fume_shroom", (134, 62, 182), (108, 48, 152), "mushroom", (142, 68, 198), "cannon", "twintails", "grumpy"),
        ("grave_buster", (72, 68, 92), (54, 50, 74), "none", (0, 0, 0), "none", "long", "grumpy"),
        ("hypno_shroom", (232, 82, 218), (92, 206, 238), "mushroom", (238, 86, 226), "none", "long", "happy"),
        ("scaredy_shroom", (142, 86, 198), (112, 66, 164), "mushroom", (148, 88, 208), "none", "long", "sleepy"),
        ("ice_shroom", (128, 212, 250), (76, 168, 228), "mushroom", (136, 224, 255), "none", "long", "sleepy"),
        ("doom_shroom", (62, 46, 78), (146, 36, 48), "mushroom", (54, 42, 66), "none", "spiky", "grumpy"),
        ("lily_pad", (56, 168, 92), (56, 168, 92), "none", (0, 0, 0), "none", "bob", "happy"),
        ("squash", (92, 178, 56), (76, 154, 44), "none", (0, 0, 0), "none", "bob", "grumpy"),
        ("threepeater", (62, 184, 74), (48, 154, 62), "none", (0, 0, 0), "three", "twintails", "happy"),
        ("tangle_kelp", (34, 148, 118), (28, 118, 96), "none", (0, 0, 0), "none", "long", "grumpy"),
        ("jalapeno", (228, 44, 44), (196, 34, 34), "none", (0, 0, 0), "none", "spiky", "grumpy"),
        ("spikeweed", (98, 146, 62), (76, 118, 48), "none", (0, 0, 0), "none", "spiky", "grumpy"),
        ("torchwood", (246, 128, 38), (146, 86, 44), "none", (0, 0, 0), "none", "spiky", "grumpy"),
        ("tall_nut", (164, 108, 58), (138, 88, 46), "none", (0, 0, 0), "none", "long", "grumpy"),
        ("sea_shroom", (68, 184, 162), (54, 148, 132), "mushroom", (78, 198, 174), "none", "bob", "happy"),
        ("plantern", (248, 206, 74), (92, 156, 72), "none", (0, 0, 0), "none", "bob", "happy"),
        ("cactus", (78, 168, 78), (64, 142, 64), "none", (0, 0, 0), "cannon", "spiky", "grumpy"),
        ("blover", (96, 202, 104), (72, 166, 82), "none", (0, 0, 0), "none", "twintails", "happy"),
        ("split_pea", (66, 178, 66), (52, 148, 52), "none", (0, 0, 0), "cannon", "twintails", "happy"),
        ("starfruit", (255, 212, 48), (242, 178, 32), "star", (255, 212, 48), "none", "twintails", "happy"),
        ("pumpkin", (248, 148, 36), (248, 148, 36), "none", (0, 0, 0), "none", "bob", "happy"),
        ("flower_pot", (198, 94, 52), (198, 94, 52), "none", (0, 0, 0), "none", "bob", "happy"),
        ("cabbage_pult", (112, 194, 86), (82, 154, 62), "none", (0, 0, 0), "pult", "twintails", "happy"),
        ("magnet_shroom", (192, 54, 66), (118, 128, 152), "mushroom", (186, 52, 62), "magnet", "bob", "happy"),
        ("kernel_pult", (246, 202, 58), (104, 168, 64), "none", (0, 0, 0), "pult", "long", "happy"),
        ("coffee_bean", (134, 84, 52), (102, 62, 38), "none", (0, 0, 0), "none", "spiky", "happy"),
        ("garlic", (238, 228, 214), (168, 192, 142), "none", (0, 0, 0), "none", "bob", "grumpy"),
        ("umbrella_leaf", (218, 54, 64), (72, 164, 78), "none", (0, 0, 0), "umbrella", "long", "happy"),
        ("marigold", (255, 240, 210), (242, 198, 54), "none", (0, 0, 0), "none", "twintails", "happy"),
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

    sun = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun, "RGBA")
    for k in range(12):
        ang = k * math.pi / 6
        x1, y1 = 64 + math.cos(ang) * 56, 64 + math.sin(ang) * 56
        x2, y2 = 64 + math.cos(ang + 0.2) * 38, 64 + math.sin(ang + 0.2) * 38
        x3, y3 = 64 + math.cos(ang - 0.2) * 38, 64 + math.sin(ang - 0.2) * 38
        sd.polygon([(x1, y1), (x2, y2), (x3, y3)], fill=(255, 200, 35, 240), outline=(210, 120, 10, 255), width=2)
    sd.ellipse([24, 24, 104, 104], fill=(255, 224, 65, 255), outline=(215, 130, 15, 255), width=4)
    sd.ellipse([34, 32, 92, 90], fill=(255, 244, 130, 230))
    sd.ellipse([42, 40, 66, 62], fill=(255, 255, 235, 210))
    sun.save(OUT_UNITS / "sun.png")

    def orb(name: str, c1, c2, outline):
        im = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
        d = ImageDraw.Draw(im, "RGBA")
        d.ellipse([14, 14, 66, 66], fill=(*c1, 255), outline=(*outline, 255), width=4)
        d.ellipse([20, 18, 54, 52], fill=(*c2, 230))
        d.ellipse([24, 22, 38, 34], fill=(255, 255, 255, 220))
        im.save(OUT_UNITS / f"{name}.png")

    orb("pea", (82, 205, 58), (146, 242, 96), (25, 84, 20))
    orb("snow_pea_proj", (75, 198, 248), (178, 242, 255), (20, 84, 130))
    orb("cabbage", (86, 178, 72), (148, 224, 122), (24, 72, 22))
    orb("melon", (54, 146, 62), (118, 208, 102), (20, 65, 26))
    orb("winter_melon", (66, 175, 238), (170, 236, 255), (20, 74, 126))
    orb("snowball_boss", (215, 240, 255), (255, 255, 255), (80, 130, 175))
    orb("fume", (186, 104, 240), (225, 172, 255), (82, 28, 128))
    orb("kernel", (245, 205, 56), (255, 238, 130), (140, 95, 12))

    butter = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    bd = ImageDraw.Draw(butter, "RGBA")
    bd.rounded_rectangle([14, 20, 66, 60], radius=8, fill=(255, 214, 64, 255), outline=(140, 88, 10, 255), width=4)
    bd.rounded_rectangle([18, 24, 62, 42], radius=5, fill=(255, 240, 140, 240))
    butter.save(OUT_UNITS / "butter.png")

    star = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    st = ImageDraw.Draw(star, "RGBA")
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rad = 30 if i % 2 == 0 else 13
        pts.append((40 + math.cos(ang) * rad, 40 + math.sin(ang) * rad))
    st.polygon(pts, fill=(255, 218, 48, 255), outline=(156, 98, 8, 255), width=4)
    star.save(OUT_UNITS / "star_proj.png")

    spike = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    sp = ImageDraw.Draw(spike, "RGBA")
    sp.polygon([(12, 30), (70, 40), (12, 50), (22, 40)], fill=(210, 46, 54, 255), outline=(50, 12, 18, 255), width=3)
    spike.save(OUT_UNITS / "spike_proj.png")

    grave = Image.new("RGBA", (220, 220), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grave, "RGBA")
    gd.rounded_rectangle([42, 46, 178, 198], radius=48, fill=(104, 124, 152, 255), outline=(28, 21, 38, 255), width=6)
    gd.ellipse([36, 40, 184, 88], fill=(235, 248, 255, 255), outline=(28, 21, 38, 255), width=4)
    gd.ellipse([26, 176, 194, 212], fill=(225, 242, 255, 255), outline=(28, 21, 38, 255), width=4)
    grave.save(OUT_UNITS / "gravestone.png")

    # High-res 3x supersampled terracotta flower pot for placed roof tiles
    pot_hi = Image.new("RGBA", (480, 432), (0, 0, 0, 0))
    pt = ImageDraw.Draw(pot_hi, "RGBA")
    pt.polygon([(110, 188), (370, 188), (332, 392), (148, 392)], fill=(198, 94, 52, 255), outline=(42, 24, 28, 255), width=12)
    pt.polygon([(126, 198), (208, 198), (192, 382), (156, 382)], fill=(226, 122, 74, 185))
    pt.rounded_rectangle([82, 128, 398, 204], radius=24, fill=(224, 114, 66, 255), outline=(42, 24, 28, 255), width=12)
    pt.ellipse([114, 140, 366, 188], fill=(78, 48, 30, 255))
    pot_hi.resize((200, 180), Image.Resampling.LANCZOS).save(OUT_UNITS / "pot_icon.png")

    shovel = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    sh = ImageDraw.Draw(shovel, "RGBA")
    sh.line([(30, 98), (78, 50)], fill=(142, 88, 46, 255), width=12)
    sh.rounded_rectangle([18, 92, 42, 112], radius=6, fill=(176, 112, 62, 255), outline=(28, 21, 38, 255), width=3)
    sh.polygon([(66, 38), (94, 16), (112, 34), (90, 62), (68, 60)], fill=(192, 206, 222, 255), outline=(28, 21, 38, 255), width=4)
    shovel.save(OUT_UNITS / "shovel.png")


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
    make_remaining_plants()
    make_props_and_projectiles()
    layouts = build_stages()
    with open(OUT_SPRITES / "grid_layouts.json", "w", encoding="utf-8") as f:
        json.dump(layouts, f, indent=2)
    print("Generated Step 2 assets:", len(list(OUT_UNITS.glob("*.png"))), "units,", len(list(OUT_STAGES.glob("*.png"))), "stages")


if __name__ == "__main__":
    main()
