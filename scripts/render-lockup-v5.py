"""Render the Bantora wordmark lockup as outlines (SVG paths, no font dependencies).

Inputs:
  brand/bantora-mark.svg              — the B mark (green), inlined and scaled
  /tmp/quicksand.woff2                — Quicksand 600 (OFL, Latin wordmark)
  /tmp/notosc-sub.woff2               — Noto Sans SC 500 subset for 「伴叨」(OFL)

Outputs:
  brand/bantora-lockup.svg            — mark + "Bantora" + 「伴叨」, all outlined
  brand/bantora-lockup-dark.svg       — 深色模式版本：字色换成暖白

Run:  /tmp/brandenv/bin/python scripts/render-lockup-v5.py
"""
import re
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.misc.transform import Transform

LATIN = "/tmp/quicksand.woff2"
CJK = "/tmp/notosc-sub.woff2"
MARK = "brand/bantora-mark.svg"
OUT = "brand/bantora-lockup.svg"
DARK_OUT = "brand/bantora-lockup-dark.svg"

LATIN_TEXT = "Bantora"
CJK_TEXT = "伴叨"

INK = "#1A2233"
INK_DIM = "#4A5568"
INK_LIGHT = "#F3F8F6"
INK_DIM_LIGHT = "#9FB8AE"


def mark_group() -> str:
    """The mark artwork, scaled from its 512 grid into a 104pt square."""
    svg = Path(MARK).read_text()
    body = re.search(r"<g fill=[^>]*>.*?</g>", svg, re.S)
    if not body:
        raise SystemExit("bantora-mark.svg 里找不到图形组")
    return (
        '<g transform="scale(0.2031)">\n'
        f"      {body.group(0)}\n"
        "    </g>"
    )


def glyph_parts(font: TTFont, text: str, size: float, dx: float, dy: float,
                tracking: float = 0.0):
    """Outlined glyphs with the baseline at (dx, dy), y-down svg units."""
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    parts, cursor = [], dx
    for ch in text:
        g = gs[cmap[ord(ch)]]
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}")
        g.draw(TransformPen(pen, Transform(scale, 0, 0, -scale, cursor, dy)))
        d = pen.getCommands()
        if d.strip():
            parts.append(f'    <path d="{d}"/>')
        cursor += g.width * scale + tracking
    return "\n".join(parts), cursor - tracking


def ink_top(font: TTFont, text: str, size: float) -> float:
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = size / font["head"].unitsPerEm
    top = 1e9
    for ch in text:
        bp = BoundsPen(gs)
        gs[cmap[ord(ch)]].draw(bp)
        if bp.bounds:
            top = min(top, bp.bounds[3] * scale)
    return top  # 距基线的高度（正数）


def build(dark: bool) -> str:
    latin = TTFont(LATIN)
    cjk = TTFont(CJK)

    size_latin = 62.0
    size_cjk = 34.0
    tracking_latin = 1.0

    latin_d, latin_end = glyph_parts(latin, LATIN_TEXT, size_latin, 128.0, 84.0, tracking_latin)
    cjk_d, cjk_end = glyph_parts(cjk, CJK_TEXT, size_cjk, latin_end + 18.0, 84.0, 1.5)

    # 竖向对齐：CJK 字面上沿比拉丁大写略低一点，看起来才是同一行
    cap = ink_top(latin, LATIN_TEXT, size_latin)
    cjk_cap = ink_top(cjk, CJK_TEXT, size_cjk)
    cjk_dy = 84.0 + (cap - cjk_cap) * 0.55
    cjk_d, cjk_end = glyph_parts(cjk, CJK_TEXT, size_cjk, latin_end + 18.0, cjk_dy, 1.5)

    width = round(cjk_end + 28.0)
    height = 116

    word = INK_LIGHT if dark else INK
    sub = INK_DIM_LIGHT if dark else INK_DIM
    fade = "0.18" if dark else "0.4"

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-label="Bantora 伴叨">
  <title>Bantora 伴叨</title>
  <!-- 字标 v5：B 标识 + Bantora（Quicksand 600）+ 伴叨（Noto Sans SC 500），全轮廓转曲。
       Bantora / Banter on. / 把闲聊，练成底气。 —— 由 scripts/render-lockup-v5.py 生成。 -->
  <g fill="{word}">
    <g transform="translate(6,6)">
    {mark_group()}
    </g>
    <g fill="{word}">
{latin_d}
    </g>
    <g fill="{sub}">
{cjk_d}
    </g>
    <rect x="0" y="111" width="{width}" height="1.2" fill="{word}" opacity="{fade}"/>
  </g>
</svg>
'''


def main() -> None:
    # 深度检查：竖线基线、词距都由上面一次算完，两个版本只在配色上分叉
    Path(OUT).write_text(build(False))
    Path(DARK_OUT).write_text(build(True))
    print("wrote", OUT, "and", DARK_OUT)


main()
