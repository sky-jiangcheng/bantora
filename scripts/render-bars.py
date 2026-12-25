#!/usr/bin/env python3
"""生成 Bantora「轻条纹 Ease Bars」全套标识资产。

依据 /tmp/bantora-spec/spec.html 的终稿参数（方向 C）：

- 完整版 Full：三条圆头杠，条宽 18/15/12、条长 76/56/38、间距 24，128 视框
- 紧凑版 Compact：两条杠，条宽 22/18、条长 76/50
- 超小版 Mini：两条杠加粗，条宽 24/20、条长 76/46
- 三色职务：聊 #0F62FE / 学 #4C8DFF / 进 #F28C5A；深色专用 #4589FF / #6EA6FF / #FFA06B；
  蓝底反白 #FFFFFF / #BFD6FF / #FFC9AD
- 首条线宽之半 = 圆头半径；间距恒 = 1.33 × 首条线宽；三色顺序永不调换；禁止渐变

字标 bantora 为规范附带的 SVG 手绘圆头几何字形（13 单位等线），
中文「伴叨」用 Noto Sans SC Medium 子集（SIL OFL）转曲，字距 +14%。

用法（需要 fontTools + brotli 的 venv）：
    /tmp/brandenv/bin/python scripts/render-bars.py
"""
from __future__ import annotations

import pathlib
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
PUBLIC = ROOT / "frontend/public"

CJK_FONT = "/tmp/notosc-sub.woff2"
CJK_TEXT = "伴叨"

TALK = "#0F62FE"
LEARN = "#4C8DFF"
GROW = "#F28C5A"

TALK_D = "#4589FF"
LEARN_D = "#6EA6FF"
GROW_D = "#FFA06B"

TALK_S = "#FFFFFF"
LEARN_S = "#BFD6FF"
GROW_S = "#FFC9AD"

INK = "#17181C"
INK_DARK_PLATE = "#1D1D1F"
SILVER = "#F5F5F7"
GRAPHITE = "#86868B"

# 三档条纹几何：(y1, x2_1, w1), (y2, x2_2, w2), ...
X1 = 26
TIERS = {
    "full": [(44, 102, 18), (68, 82, 15), (92, 64, 12)],
    "compact": [(52, 102, 22), (84, 76, 18)],
    "mini": [(52, 102, 24), (84, 72, 20)],
}

# 手绘字标字形（规范 <defs> 原文，56×82 单元，13 单位等线）
GLYPHS = {
    "b": '<line x1="6.5" y1="10" x2="6.5" y2="70"/><circle cx="28.5" cy="48" r="22"/>',
    "a": '<circle cx="28.5" cy="48" r="22"/><line x1="50.5" y1="26" x2="50.5" y2="70"/>',
    "n": '<line x1="6.5" y1="26" x2="6.5" y2="70"/><path d="M 6.5 44 A 22 22 0 0 1 50.5 44"/>'
    '<line x1="50.5" y1="44" x2="50.5" y2="70"/>',
    "t": '<path d="M 6.5 16 L 6.5 56 Q 6.5 70 20.5 70"/><line x1="-4" y1="26" x2="22" y2="26"/>',
    "o": '<circle cx="28.5" cy="48" r="22"/>',
    "r": '<line x1="6.5" y1="26" x2="6.5" y2="70"/><path d="M 6.5 50 A 22 22 0 0 1 28.5 28"/>'
    '<line x1="28.5" y1="28" x2="34" y2="27"/>',
}
# 规范里的排布：字间距按首条线宽取整（62 = 56 + 6，等距 62 / 124 / 186 / 240 / 302 / 364）
WORD_OFFSETS = [0, 62, 124, 186, 240, 302, 364]
WORD_VIEWBOX = (0, 0, 430, 82)


def bars_svg(tier: str, colors: tuple[str, str, str], x_offset: float = 0, opacity: float = 1.0) -> str:
    out = []
    for y, x2, w in TIERS[tier]:
        i = TIERS[tier].index((y, x2, w))
        out.append(
            f'<line x1="{X1 + x_offset}" y1="{y}" x2="{x2 + x_offset}" y2="{y}" '
            f'stroke="{colors[i]}" stroke-width="{w}" stroke-linecap="round"'
            + (f' stroke-opacity="{opacity}"' if opacity < 1 else "")
            + "/>"
        )
    return "\n    ".join(out)


def mark_doc(tier: str, colors, *, title: str, mono: bool = False, opacity: float = 1.0) -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="{title}">
  <title>{title}</title>
  <!-- Bantora 轻条纹 · {tier} · 依据 brand/BRAND.md（方向 C 轻条纹 Ease Bars）。
       几何固定：条宽/条长/间距按模数，圆头端点，左对齐，纯色填充，禁止渐变与描边。 -->
  <g>
    {bars_svg(tier, colors, opacity=opacity)}
  </g>
</svg>
"""


def wordmark(fill: str, translate=(0, 0), scale=1.0) -> str:
    """bantora 手绘字标（描边几何），返回 <g>。"""
    tx, ty = translate
    g = "".join(
        f'<g transform="translate({WORD_OFFSETS[i]},0)">{GLYPHS[ch]}</g>' for i, ch in enumerate("bantora")
    )
    return (
        f'<g transform="translate({tx},{ty}) scale({scale})" fill="none" stroke="{fill}" '
        f'stroke-width="13" stroke-linecap="round">{g}</g>'
    )


def cjk_paths(text: str, font_path: str, size: float, *, letter_spacing_ratio: float = 0.14):
    """把「伴叨」转成 (path_d, 总宽)；字体坐标 y 向上，调用处需翻转 y。"""
    font = TTFont(font_path)
    upem = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    hmtx = font["hmtx"]
    scale = size / upem
    tracking = size * letter_spacing_ratio
    paths = []
    x = 0.0
    for ch in text:
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyph_set)
        glyph_set[name].draw(TransformPen(pen, (scale, 0, 0, scale, x, 0)))
        paths.append(pen.getCommands())
        x += hmtx[name][0] * scale + tracking
    return paths, x - tracking


def lockup_horizontal(*, dark: bool, stacked: bool = False) -> str:
    """正式横排 / 社交竖排字标。

    横排：条纹符号 · 小写 bantora · 细竖线 · 伴叨（字标单色，唯一彩色是条纹）
    竖排：条纹符号居上、bantora 居下
    """
    word_fill = "#F5F5F7" if dark else INK
    divider_fill = "#4A4B51" if dark else "#D6D6DA"
    bars_colors = (TALK_D, LEARN_D, GROW_D) if dark else (TALK, LEARN, GROW)

    s_b = 0.73                 # 条纹缩放：条纹视觉高 ≈ 字标字高
    bars_w = 94 * s_b
    s_w = 0.60                 # 字标缩放（字标单元框 430×82，基线在 y=70）
    word_w = 430 * s_w
    gap_symbol = 2 * 18 * s_b  # 符号 ↔ 字标 = 2 × 首条线宽(18) 按同一缩放
    divider_gap = 18
    cjk_size = 34
    cjk_paths_d, cjk_w = cjk_paths(CJK_TEXT, CJK_FONT, cjk_size)

    baseline = 74              # 字标基线
    word_y = baseline - 70 * s_w
    # 条纹包围盒（y 35..98）中心对齐字标 x-height 中心
    bars_y = (baseline - 26.4 / 2) - 66.5 * s_b
    bars_x = -17 * s_b + 4

    if not stacked:
        word_x = bars_x + bars_w + gap_symbol
        div_x = word_x + word_w + divider_gap
        cjk_x = div_x + divider_gap
        cjk_baseline = baseline + 4
        width = cjk_x + cjk_w + 8
        height = 100
        body = [
            f'<g transform="translate({bars_x:.2f},{bars_y:.2f}) scale({s_b})">',
            bars_svg("full", bars_colors),
            "</g>",
            wordmark(word_fill, (word_x, word_y), s_w),
            f'<line x1="{div_x + divider_gap / 2:.1f}" y1="{baseline - 44 * s_w:.1f}" '
            f'x2="{div_x + divider_gap / 2:.1f}" y2="{baseline:.1f}" '
            f'stroke="{divider_fill}" stroke-width="1.6"/>',
        ]
        for d in cjk_paths_d:
            body.append(
                f'<path transform="translate({cjk_x:.1f},{cjk_baseline}) scale(1,-1)" '
                f'fill="{word_fill}" d="{d}"/>'
            )
        vb = f"0 0 {width:.0f} {height}"
        name = "Bantora 伴叨"
    else:
        width = max(bars_w + bars_x, word_w) + 8
        word_x = 6
        word_y = 14 + 63 * s_b + 26
        body = [
            f'<g transform="translate(6,6) scale({s_b}) translate(-17,0)">',
            bars_svg("full", bars_colors),
            "</g>",
            wordmark(word_fill, (word_x, word_y), s_w),
        ]
        vb = f"0 0 {width:.0f} {word_y + 82 * s_w + 8:.0f}"
        name = "Bantora（社交竖排）"

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{name}">
  <title>{name}</title>
  <!-- Bantora 轻条纹字标（{'竖排 · 社交场合' if stacked else '横排 · 正式场合'}），
       条纹三色不换序，字标为手绘圆头几何，中文「伴叨」思源黑体 Medium 转曲，字距 +14%。 -->
  <g>
    {' '.join(body)}
  </g>
</svg>
"""


def appicon_doc() -> str:
    """1024 满幅：信心蓝底 + 蓝底反白三色杠。macOS/Windows/iOS 各自套遮罩，故不留白边。"""
    s = 0.56 * 1024 / 94                         # 条纹总宽 ≈ 画面的 56%
    w = 94 * s
    h = 63 * s
    x = (1024 - w) / 2 - 17 * s                  # 以条纹包围盒居中
    y = (1024 - h) / 2 - 35 * s
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="Bantora 应用图标">
  <title>Bantora 应用图标</title>
  <!-- 蓝底反白：底 #0F62FE，条纹 #FFFFFF / #BFD6FF / #FFC9AD（与蓝底对比 ≥3:1）。
       满幅无内边距，圆角由系统遮罩生成；不描边、不投影、不加渐变。 -->
  <rect width="1024" height="1024" fill="{TALK}"/>
  <g transform="translate({x:.2f},{y:.2f}) scale({s})">
    {bars_svg("full", (TALK_S, LEARN_S, GROW_S))}
  </g>
</svg>
"""


def favicon_doc() -> str:
    """32px：紧凑版两条杠，银灰圆角底。"""
    # 图块内直接使用 128 视框的原始坐标：条纹包围盒 x 17..111、y 35..98，与底板同心
    s = 1.0
    x = 4 + (120 - 94) / 2 - 17
    y = 4 + (120 - 63) / 2 - 35
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Bantora">
  <title>Bantora</title>
  <!-- favicon：32px 档用紧凑版两条杠，避免三条杠在小尺寸糊成一团。 -->
  <rect x="4" y="4" width="120" height="120" rx="27" fill="{SILVER}"/>
  <g transform="translate({x:.2f},{y:.2f}) scale({s})">
    {bars_svg("compact", (TALK, LEARN))}
  </g>
</svg>
"""


def mono_doc(tier: str, colors, title: str, plate: str | None = None) -> str:
    body = bars_svg(tier, colors)
    bg = f'  <rect x="0" y="0" width="128" height="128" fill="{plate}"/>\n' if plate else ""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="{title}">
  <title>{title}</title>
  <!-- 单色版：商标注册 / 单色印刷 / 雕刻 / 深底视频角标专用。三档灰阶保留由深到浅的层次。 -->
{bg}  <g>
    {body}
  </g>
</svg>
"""


def write(path: pathlib.Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)} ({len(content)} B)")


def main() -> int:
    if not pathlib.Path(CJK_FONT).exists():
        print(f"缺少中文字体子集：{CJK_FONT}", file=sys.stderr)
        return 1

    write(BRAND / "bantora-bars-full.svg", mark_doc("full", (TALK, LEARN, GROW), title="Bantora 轻条纹（完整版）"))
    write(
        BRAND / "bantora-bars-full-dark.svg",
        mark_doc("full", (TALK_D, LEARN_D, GROW_D), title="Bantora 轻条纹（完整版 · 深色）"),
    )
    write(
        BRAND / "bantora-bars-full-solid.svg",
        mark_doc("full", (TALK_S, LEARN_S, GROW_S), title="Bantora 轻条纹（蓝底反白）"),
    )
    write(BRAND / "bantora-bars-compact.svg", mark_doc("compact", (TALK, LEARN), title="Bantora 轻条纹（紧凑版）"))
    write(
        BRAND / "bantora-bars-compact-dark.svg",
        mark_doc("compact", (TALK_D, LEARN_D), title="Bantora 轻条纹（紧凑版 · 深色）"),
    )
    write(BRAND / "bantora-bars-mini.svg", mark_doc("mini", (TALK, LEARN), title="Bantora 轻条纹（超小版）"))
    write(
        BRAND / "bantora-bars-mini-dark.svg",
        mark_doc("mini", (TALK_D, LEARN_D), title="Bantora 轻条纹（超小版 · 深色）"),
    )

    write(BRAND / "bantora-bars-mono-black.svg", mono_doc("full", (INK, "#4B4C52", "#8E8E93"), "Bantora 单色 · 纯黑版"))
    write(
        BRAND / "bantora-bars-mono-white.svg",
        mono_doc("full", ("#FFFFFF", "#FFFFFF", "#FFFFFF"), "Bantora 单色 · 纯白版"),
    )
    write(
        BRAND / "bantora-bars-mono-gray.svg",
        mono_doc("full", ("#17181C", "#55565C", "#AEAEB2"), "Bantora 单色 · 灰度版"),
    )

    write(BRAND / "bantora-lockup.svg", lockup_horizontal(dark=False))
    write(BRAND / "bantora-lockup-dark.svg", lockup_horizontal(dark=True))
    write(BRAND / "bantora-lockup-stacked.svg", lockup_horizontal(dark=False, stacked=True))
    write(BRAND / "bantora-lockup-stacked-dark.svg", lockup_horizontal(dark=True, stacked=True))

    write(BRAND / "bantora-appicon.svg", appicon_doc())
    write(PUBLIC / "favicon.svg", favicon_doc())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
