#!/usr/bin/env python3
"""生成 SoloLexis 字标锁版（符号 + 拉丁字样，全部转曲）。

字标文字用 Quicksand SemiBold（OFL，几何圆头，圆头端点与茶话泡同血脉），
字形一次性转成路径，构建期不需要字体文件。

产出：
    brand/sololexis-lockup.svg               横排 · 浅底
    brand/sololexis-lockup-dark.svg          横排 · 深底
    brand/sololexis-lockup-stacked.svg       竖排 · 浅底
    brand/sololexis-lockup-stacked-dark.svg  竖排 · 深底

几何只有一处权威：符号轮廓来自 scripts/render-bubble.py（导入复用，不复制参数）。

用法：
    /tmp/brandenv/bin/python scripts/render-wordmark.py
"""
from __future__ import annotations

import importlib.util
import pathlib

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.misc.transform import Transform
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
FONT = "/tmp/quicksand.woff2"

WORD = "SoloLexis"
FONT_SIZE = 46.0
TRACKING = 0.02      # 字距：+2%（几何圆体不需要大字号距）
SYMBOL_SCALE = 0.73  # 符号缩放到字标尺寸
SYM_Y = 9.5          # 符号在字标里的纵向起点
PAD = 10.0
STACK_GAP = 30.0

TALK = "#0F62FE"
WHITE = "#FFFFFF"
INK = "#17181C"
INK_DEEP = "#0B1220"
TALK_D = "#4589FF"
TEXT_DARK = "#F0F1F4"


def load_bubble():
    spec = importlib.util.spec_from_file_location("bubble", ROOT / "scripts/render-bubble.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def glyph_paths(text: str, size: float, tracking_em: float) -> tuple[str, dict]:
    """把文字转成绝对定位的路径，返回 (path 片段, 包围盒)。"""
    font = TTFont(FONT)
    glyphset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm

    pen = SVGPathPen(glyphset)
    bounds = BoundsPen(glyphset)
    cursor = 0.0
    for ch in text:
        glyph = glyphset[cmap[ord(ch)]]
        transform = Transform().translate(cursor, 0).scale(scale, -scale)
        glyph.draw(TransformPen(pen, transform))
        glyph.draw(TransformPen(bounds, transform))
        cursor += glyph.width * scale + tracking_em * size

    bbox = {
        "x0": bounds.bounds[0],
        "y0": bounds.bounds[1],
        "x1": bounds.bounds[2],
        "y1": bounds.bounds[3],
    }
    return pen.getCommands(), bbox


def symbol_group(x: float, y: float, scale: float, bubble_fill: str, bar_fill: str) -> str:
    bub = load_bubble()
    return (
        f'<g transform="translate({x:.3f},{y:.3f}) scale({scale})">'
        f'<path d="{bub.body_path()}" fill="{bubble_fill}"/>'
        f'<path d="{bub.tail_path()}" fill="{bubble_fill}"/>'
        f"{bub.bar_rects(bub.BARS, bar_fill)}"
        "</g>"
    )


def horizontal(*, dark: bool) -> str:
    bubble_fill, bar_fill, text_fill = (WHITE, INK_DEEP, TEXT_DARK) if dark else (TALK, WHITE, INK)
    d, bbox = glyph_paths(WORD, FONT_SIZE, TRACKING)

    # 符号：128 视框里 y 16..92 是气泡本体，尾巴伸到 108
    sym_x = PAD
    sym_y = SYM_Y
    body_center = sym_y + 54 * SYMBOL_SCALE

    # 文字光学中心对齐符号本体中心
    text_center = (bbox["y0"] + bbox["y1"]) / 2
    dy = PAD + body_center - text_center
    text_x = sym_x + 116 * SYMBOL_SCALE + 2.6 * 12 * SYMBOL_SCALE  # 间距 = 2.6 × 首条线宽

    width = text_x + bbox["x1"] - bbox["x0"] + PAD
    height = 100

    title = "SoloLexis" if not dark else "SoloLexis（深底）"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.0f} {height}" role="img" aria-label="{title}">
  <title>{title}</title>
  <!-- SoloLexis 字标（横排 · 正式场合）。符号 = 茶话泡（scripts/render-bubble.py 为几何唯一权威），
       字样 = Quicksand SemiBold 转曲，字距 +2%，光学中心对齐气泡本体。 -->
  {symbol_group(sym_x, sym_y, SYMBOL_SCALE, bubble_fill, bar_fill)}
  <path transform="translate({text_x - bbox["x0"]:.3f},{dy:.3f})" d="{d}" fill="{text_fill}"/>
</svg>
'''


def stacked(*, dark: bool) -> str:
    bubble_fill, bar_fill, text_fill = (WHITE, INK_DEEP, TEXT_DARK) if dark else (TALK, WHITE, INK)
    d, bbox = glyph_paths(WORD, FONT_SIZE, TRACKING)

    sym_w = 128 * SYMBOL_SCALE
    text_w = bbox["x1"] - bbox["x0"]
    width = max(sym_w, text_w) + PAD * 2 + 6

    sym_x = (width - sym_w) / 2 + 4 * SYMBOL_SCALE  # 尾巴伸到 x=12，右侧无突出，视觉居中略右移
    sym_y = PAD
    text_baseline = PAD + 128 * SYMBOL_SCALE + STACK_GAP - bbox["y1"]
    text_x = (width - text_w) / 2

    height = text_baseline + bbox["y1"] + PAD
    title = "SoloLexis（竖排 · 社交）" if not dark else "SoloLexis（竖排 · 社交 · 深底）"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.0f} {height:.0f}" role="img" aria-label="{title}">
  <title>{title}</title>
  <!-- SoloLexis 字标（竖排 · 社交 / 周边 / 贴纸）。符号在上、字样在下，居中对齐。 -->
  {symbol_group(sym_x, sym_y, SYMBOL_SCALE, bubble_fill, bar_fill)}
  <path transform="translate({text_x - bbox["x0"]:.3f},{text_baseline:.3f})" d="{d}" fill="{text_fill}"/>
</svg>
'''


def main() -> None:
    if not pathlib.Path(FONT).exists():
        raise SystemExit(f"缺少字标字体：{FONT}")
    out = {
        "sololexis-lockup.svg": horizontal(dark=False),
        "sololexis-lockup-dark.svg": horizontal(dark=True),
        "sololexis-lockup-stacked.svg": stacked(dark=False),
        "sololexis-lockup-stacked-dark.svg": stacked(dark=True),
    }
    for name, content in out.items():
        path = BRAND / name
        path.write_text(content, encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)} ({len(content)} B)")


if __name__ == "__main__":
    main()
