"""Проверочный лист слоёв зомби и стыков при поворотах ±25° (Этап 5.1).
Запуск: python scripts/stage5_rig_preview.py
Результат: .artifacts/stage5/rig_layers_*.png и rig_pose_*.png
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
UNITS = ROOT / "public" / "assets" / "sprites" / "units"
OUT = ROOT / ".artifacts" / "stage5"
OUT.mkdir(parents=True, exist_ok=True)

PARTS_Z = ["leg_back", "arm_back", "leg_front", "torso", "head", "arm_front"]
PARTS_FRONTAL = ["leg_back", "leg_front", "torso", "head", "arm_back", "arm_front"]

# Пивоты в координатах 320×320 (должны совпадать с ZOMBIE_RIG_PIVOTS в src/game/zombieAnim.ts)
BASE_PIVOTS = {
    "head": (182, 106),
    "torso": (192, 214),
    "arm_front": (184, 122),
    "arm_back": (156, 108),
    "leg_front": (160, 212),
    "leg_back": (218, 212),
}


def _map(p, kind):
    x, y = p
    if kind == "boss_pool_ducky":
        return (x, y + 12)
    if kind == "boss_snow_sled":
        return (14 + 0.92 * x, 0.92 * y)
    if kind == "boss_super_snowmobile":
        return (50.53 + 0.7895 * x, 3.37 + 0.7895 * y)
    if kind == "boss_mega_gargantuar":
        return (x, y)
    return p


OWN_PIVOTS = {
    "boss_sushki": {"head": (162, 108), "torso": (165, 205), "arm_front": (136, 152), "arm_back": (188, 156), "leg_front": (150, 214), "leg_back": (184, 214)},
    "boss_juice": {"head": (160, 112), "torso": (168, 212), "arm_front": (138, 158), "arm_back": (204, 162), "leg_front": (150, 216), "leg_back": (188, 216)},
    "boss_mini_imp": {"head": (150, 150), "torso": (170, 232), "arm_front": (126, 172), "arm_back": (216, 168), "leg_front": (146, 240), "leg_back": (196, 240)},
}


def pivots_for(rig):
    if rig in OWN_PIVOTS:
        return OWN_PIVOTS[rig]
    return {k: _map(v, rig) for k, v in BASE_PIVOTS.items()}


def rotate_about(img, pivot, angle):
    cx, cy = pivot
    return img.rotate(-math.degrees(angle), resample=Image.Resampling.BICUBIC, center=(cx, cy))


def compose(rig, angles, size=320):
    piv = pivots_for(rig)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    order = PARTS_FRONTAL if rig in ("boss_sushki", "boss_juice") else PARTS_Z
    for part in order:
        f = UNITS / f"{rig}_{part}.png"
        if not f.exists():
            continue
        layer = Image.open(f).convert("RGBA")
        a = angles.get(part, 0.0)
        if a:
            layer = rotate_about(layer, piv[part], a)
        out = Image.alpha_composite(out, layer)
    return out


def on_bg(img, bg=(196, 220, 196, 255), scale=2):
    canvas = Image.new("RGBA", img.size, bg)
    canvas = Image.alpha_composite(canvas, img)
    return canvas.resize((img.width * scale, img.height * scale), Image.Resampling.LANCZOS)


def main():
    rigs = [
        "boss_basic", "boss_cola", "boss_headshake", "boss_bucket_pot", "boss_tray_shield",
        "boss_garland_flag", "boss_pool_ducky", "boss_snow_sled", "boss_mega_gargantuar",
        "boss_super_snowmobile", "boss_sushki", "boss_juice", "boss_mini_imp",
    ]
    for rig in rigs:
        sheet = Image.new("RGBA", (320 * 6 * 2, 320 * 2), (196, 220, 196, 255))
        d = ImageDraw.Draw(sheet)
        for i, part in enumerate(PARTS_Z):
            f = UNITS / f"{rig}_{part}.png"
            if not f.exists():
                continue
            tile = on_bg(Image.open(f).convert("RGBA"), (120, 140, 170, 255))
            sheet.alpha_composite(tile, (i * 640, 0))
            d.text((i * 640 + 8, 6), f"{rig}_{part}", fill=(0, 0, 0, 255))
        sheet.save(OUT / f"rig_layers_{rig}.png")

        # Позы: покой; руки/голова/ноги на +25°; те же на −25°
        poses = [
            {},
            {"arm_back": 0.44, "arm_front": 0.44, "head": 0.30, "leg_front": 0.44, "leg_back": -0.44},
            {"arm_back": -0.44, "arm_front": -0.44, "head": -0.30, "leg_front": -0.44, "leg_back": 0.44},
        ]
        pose_sheet = Image.new("RGBA", (640 * 3, 680), (196, 220, 196, 255))
        pd = ImageDraw.Draw(pose_sheet)
        for i, ang in enumerate(poses):
            pose_sheet.alpha_composite(on_bg(compose(rig, ang)), (i * 640, 30))
            pd.text((i * 640 + 8, 8), f"{rig} pose {i}", fill=(0, 0, 0, 255))
        pose_sheet.save(OUT / f"rig_pose_{rig}.png")
    print("previews written to", OUT)


if __name__ == "__main__":
    main()
