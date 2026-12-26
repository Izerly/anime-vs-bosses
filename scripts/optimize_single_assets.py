"""Оптимизация ассетов для однофайловой сборки (ТЗ §15.2).

Фоны stages -> WebP q88, юниты -> PNG с максимальным сжатием без потерь.
Запускается из scripts/build_singlefile.mjs; результат пишется во временный каталог.

usage: python optimize_single_assets.py <stages_src> <units_src> <out_dir>
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

from PIL import Image

WEBP_QUALITY = 88


def optimize_stages(src: Path, dst: Path) -> int:
    dst.mkdir(parents=True, exist_ok=True)
    count = 0
    for png in sorted(src.glob("*.png")):
        out = dst / f"{png.stem}.webp"
        with Image.open(png) as im:
            im.convert("RGBA").save(out, "WEBP", quality=WEBP_QUALITY, method=4)
        count += 1
    return count


def optimize_units(src: Path, dst: Path) -> int:
    dst.mkdir(parents=True, exist_ok=True)
    count = 0
    for png in sorted(src.glob("*.png")):
        out = dst / png.name
        original_size = png.stat().st_size
        with Image.open(png) as im:
            im.save(out, "PNG", optimize=True, compress_level=9)
        if out.stat().st_size >= original_size:
            shutil.copyfile(png, out)
        count += 1
    return count


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: optimize_single_assets.py <stages_src> <units_src> <out_dir>")
    stages_src, units_src, out_dir = (Path(arg) for arg in sys.argv[1:4])
    out_dir.mkdir(parents=True, exist_ok=True)
    n_stages = optimize_stages(stages_src, out_dir / "stages")
    n_units = optimize_units(units_src, out_dir / "units")
    print(f"optimized {n_stages} stages -> WebP q{WEBP_QUALITY}, {n_units} units -> PNG")


if __name__ == "__main__":
    main()
