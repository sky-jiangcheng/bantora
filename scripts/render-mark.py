"""Generate every vector asset of the Bantora identity from one geometry source.

Sources (OFL, free for commercial use):
  Quicksand 600 — Latin letterform, https://fonts.google.com/specimen/Quicksand
  Fetch the latin woff2 once into /tmp/quicksand.woff2 via the Google Fonts CSS API.

Outputs:
  brand/bantora-mark.svg          — 512 grid, green mark on transparent
  brand/bantora-mark-mono.svg     — 512 grid, white mark (for gradient plates)
  brand/bantora-appicon.svg       — 1024 full-bleed plate, gradient + white mark
  frontend/public/favicon.svg     — 32 grid tile, ≤16px 可辨的简化版

Run:  /tmp/brandenv/bin/python scripts/render-mark.py
"""
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.misc.transform import Transform

SRC = "/tmp/quicksand.woff2"

FOREST = "#064E3B"
GREEN = "#0E9F6E"
CYAN = "#0EA5E9"
YELLOW = "#FFD76E"
WHITE = "#FFFFFF"


def b_path(height: float, baseline: float, left: float) -> str:
    """Quicksand「B」outlined into a y-down SVG path at the requested size."""
    f = TTFont(SRC)
    gs = f.getGlyphSet()
    name = f.getBestCmap()[ord("B")]
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    xmin, ymin, xmax, ymax = bp.bounds
    s = height / (ymax - ymin)
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}")
    gs[name].draw(TransformPen(pen, Transform(s, 0, 0, -s, left - xmin * s, baseline)))
    return pen.getCommands()


def mark_group(scale: float, dx: float, dy: float, ink: str, dot: str) -> str:
    """One mark at `scale` inside a 512 design grid, shifted by (dx, dy)."""
    d = b_path(400.0 * scale, 456.0 * scale, 96.0 * scale)
    tails = f'''
      <path d="M348 96 Q376 46 420 22 Q438 14 432 34 L404 126 Q396 144 378 132 Z" transform="translate({dx},{dy}) scale({scale})"/>
      <path d="M356 398 Q398 446 434 474 Q450 486 430 488 L360 446 Q344 436 348 420 Z" transform="translate({dx},{dy}) scale({scale})"/>'''
    return f'''<g fill="{ink}">
      <path d="{d}" transform="translate({dx},{dy})"/>
      {tails}
      <circle cx="{dx + 470 * scale}" cy="{dy + 70 * scale}" r="{24 * scale}" fill="{dot}"/>
    </g>'''


def write(path: str, body: str) -> None:
    open(path, "w").write(body)
    print("wrote", path)


def main() -> None:
    header = (
        "Bantora 符号：B 的两个半圆就是两个相扣的对话气泡（你一句 / 我一句），"
        "腰线凹弧即微笑的负空间；右上暖黄点是茶水间那盏灯。字形 Quicksand 600（OFL）转曲。"
    )

    write(
        "brand/bantora-mark.svg",
        f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Bantora">
  <!-- {header} -->
  {mark_group(1.0, 0, 0, GREEN, YELLOW)}
</svg>
''',
    )

    write(
        "brand/bantora-mark-mono.svg",
        f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Bantora">
  <!-- {header} 单色版：压渐变底板用白色，暖黄点保留。 -->
  {mark_group(1.0, 0, 0, WHITE, YELLOW)}
</svg>
''',
    )

    write(
        "brand/bantora-appicon.svg",
        f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="Bantora app icon">
  <!-- 满幅应用图标源图：森林绿→天青蓝渐变底板 + 白色 B。圆角由平台遮罩决定。 -->
  <defs>
    <linearGradient id="plate" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{FOREST}"/>
      <stop offset="0.56" stop-color="{GREEN}"/>
      <stop offset="1" stop-color="{CYAN}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.26" cy="0.18" r="0.75">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#plate)"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>
  {mark_group(1.42, 136.0, 40.0, WHITE, YELLOW)}
</svg>
''',
    )

    write(
        "frontend/public/favicon.svg",
        f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Bantora">
  <!-- ≤32px 简化版：绿色圆角底 + 白色 B，保留暖黄点；尾巴在小尺寸会糊掉，去掉。 -->
  <rect width="32" height="32" rx="7.5" fill="{GREEN}"/>
  <path d="{b_path(19.5, 26.5, 6.2)}" fill="{WHITE}"/>
  <circle cx="26.2" cy="5.6" r="2.2" fill="{YELLOW}"/>
</svg>
''',
    )


main()
