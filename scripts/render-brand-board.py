#!/usr/bin/env python3
"""品牌交付图：把应用图标、标识、字标与角色徽章排成一张对照板。"""
from __future__ import annotations

import pathlib
import subprocess

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
ROLES = ROOT / "frontend/public/roles"
TMP = pathlib.Path("/tmp/brand-showcase")
TMP.mkdir(parents=True, exist_ok=True)

INK = (23, 24, 28)
PANEL = (31, 33, 37)
SILVER = (245, 245, 247)


def svg_png(src: pathlib.Path, size: int) -> Image.Image:
    out = TMP / f"{src.stem}-{size}.png"
    subprocess.run(
        ["sips", "-s", "format", "png", "-z", str(size), str(size), str(src), "--out", str(out)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    return Image.open(out).convert("RGBA")


def on(bg, fg):
    tile = Image.new("RGBA", fg.size, bg)
    tile.alpha_composite(fg)
    return tile.convert("RGB")


def main() -> None:
    W, H = 1600, 1080
    sheet = Image.new("RGB", (W, H), INK)

    # 1) 应用图标（浅底 + 深底两版）
    icon = svg_png(BRAND / "sololexis-appicon.svg", 512)
    x = 70
    for bg in (SILVER, PANEL):
        sheet.paste(on(bg, icon), (x, 70), icon)
        x += 552

    # 2) 品牌符号：浅底版 / 深底版
    mark = svg_png(BRAND / "sololexis-mark.svg", 256)
    mark_dark = svg_png(BRAND / "sololexis-mark-dark.svg", 256)
    sheet.paste(on(SILVER, mark), (70, 640))
    sheet.paste(on(PANEL, mark_dark), (350, 640))

    # 3) 字标
    # 4) 角色徽章
    order = ["tutor", "teacher", "colleague", "boss", "client", "classmate", "mum", "dad", "friend", "kou", "yi"]
    bx = 70
    for name in order:
        src = ROLES / f"{name}.svg"
        if not src.exists():
            continue
        b = svg_png(src, 128)
        sheet.paste(on(PANEL, b), (bx, 900), b)
        bx += 140

    out = BRAND / "sololexis-brand-board.png"
    sheet.save(out)
    print("wrote", out)


main()
