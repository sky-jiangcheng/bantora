#!/usr/bin/env python3
"""生成轻条纹 Ease Bars 零件系统（打字节奏 / 进度 / 里程碑）。

依据 /tmp/sololexis-spec/spec.html 的终稿参数（方向 C）：

- 完整版 Full：三条圆头杠，条宽 18/15/12、条长 76/56/38、间距 24，128 视框
- 紧凑版 Compact：两条杠，条宽 22/18、条长 76/50
- 超小版 Mini：两条杠加粗，条宽 24/20、条长 76/46
- 三色职务：聊 #0F62FE / 学 #4C8DFF / 进 #F28C5A；深色专用 #4589FF / #6EA6FF / #FFA06B；
  蓝底反白 #FFFFFF / #BFD6FF / #FFC9AD
- 首条线宽之半 = 圆头半径；间距恒 = 1.33 × 首条线宽；三色顺序永不调换；禁止渐变

只输出零件系统：品牌识别与字标由 scripts/render-bubble.py（符号）与
scripts/render-wordmark.py（SoloLexis 字标）负责，这里不写 lockup / 图标 / favicon，
避免任何一方重新生成时互相覆盖。

用法（纯标准库，无字体依赖）：
    python3 scripts/render-bars.py
"""
from __future__ import annotations

import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"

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
  <!-- SoloLexis 轻条纹 · {tier} · 依据 brand/BRAND.md（方向 C 轻条纹 Ease Bars）。
       几何固定：条宽/条长/间距按模数，圆头端点，左对齐，纯色填充，禁止渐变与描边。 -->
  <g>
    {bars_svg(tier, colors, opacity=opacity)}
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
    write(BRAND / "sololexis-bars-full.svg", mark_doc("full", (TALK, LEARN, GROW), title="SoloLexis 轻条纹（完整版）"))
    write(
        BRAND / "sololexis-bars-full-dark.svg",
        mark_doc("full", (TALK_D, LEARN_D, GROW_D), title="SoloLexis 轻条纹（完整版 · 深色）"),
    )
    write(
        BRAND / "sololexis-bars-full-solid.svg",
        mark_doc("full", (TALK_S, LEARN_S, GROW_S), title="SoloLexis 轻条纹（蓝底反白）"),
    )
    write(BRAND / "sololexis-bars-compact.svg", mark_doc("compact", (TALK, LEARN), title="SoloLexis 轻条纹（紧凑版）"))
    write(
        BRAND / "sololexis-bars-compact-dark.svg",
        mark_doc("compact", (TALK_D, LEARN_D), title="SoloLexis 轻条纹（紧凑版 · 深色）"),
    )
    write(BRAND / "sololexis-bars-mini.svg", mark_doc("mini", (TALK, LEARN), title="SoloLexis 轻条纹（超小版）"))
    write(
        BRAND / "sololexis-bars-mini-dark.svg",
        mark_doc("mini", (TALK_D, LEARN_D), title="SoloLexis 轻条纹（超小版 · 深色）"),
    )

    write(BRAND / "sololexis-bars-mono-black.svg", mono_doc("full", (INK, "#4B4C52", "#8E8E93"), "SoloLexis 单色 · 纯黑版"))
    write(
        BRAND / "sololexis-bars-mono-white.svg",
        mono_doc("full", ("#FFFFFF", "#FFFFFF", "#FFFFFF"), "SoloLexis 单色 · 纯白版"),
    )
    write(
        BRAND / "sololexis-bars-mono-gray.svg",
        mono_doc("full", ("#17181C", "#55565C", "#AEAEB2"), "SoloLexis 单色 · 灰度版"),
    )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
