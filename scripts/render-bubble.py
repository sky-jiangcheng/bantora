#!/usr/bin/env python3
"""生成 Bantora「茶话泡 Bubble Bars」品牌标识全套资产（v7）。

概念：**一个正在说话的对话气泡，里面是三条正在打字的 Ease Bars。**

为什么不是「三条杠孤零零地飘着」：v6 的轻条纹极简，但三条横杠在任何图标集里
都只是「菜单 / 加载中」的通用符号，没有故事、没有钩子。给它一个**载体**
（对话气泡 = 说话这件事本身），三色条杠才从装饰变成「他正在回你一句」；
气泡尾巴那个向下的钩子，是这枚标识唯一的记忆点。

产出：
    brand/bantora-mark.svg              符号 · 浅底版（信心蓝气泡 + 白色条杠）
    brand/bantora-mark-dark.svg         符号 · 深底版（天蓝气泡 + 墨色条杠）
    brand/bantora-mark-compact.svg      紧凑版（气泡 + 2 条杠，20–48px）
    brand/bantora-mark-compact-dark.svg
    brand/bantora-mark-mini.svg         超小版（气泡 + 1 条杠，<20px）
    brand/bantora-mark-mini-dark.svg
    brand/bantora-mark-mono-black.svg   单色版（真·镂空，可叠任意底）
    brand/bantora-mark-mono-white.svg
    brand/bantora-mark-mono-gray.svg
    brand/bantora-appicon.svg           应用图标源（1024 满幅，渐变底 + 白泡）
    frontend/public/favicon.svg         32px 档

用法：
    python3 scripts/render-bubble.py
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
PUBLIC = ROOT / "frontend/public"

# --- 色板（brand/BRAND.md §5 的品牌常量）-----------------------------------
TALK = "#0F62FE"      # 信心蓝 · 聊
LEARN = "#4C8DFF"     # 天蓝 · 学
GROW = "#F28C5A"      # 暖橙 · 进
TALK_D = "#4589FF"    # 深色专用 · 聊
LEARN_D = "#6EA6FF"   # 深色专用 · 学
GROW_D = "#FFA06B"    # 深色专用 · 进
INK = "#17181C"       # 墨黑
INK_DEEP = "#0B1220"  # 深底上的负形条杠
WHITE = "#FFFFFF"
SILVER = "#F5F5F7"
GRAPHITE = "#86868B"

# --- 模数（128 视框）--------------------------------------------------------
# 气泡身体：x 16→116，y 16→92，顶部/右侧圆角 28，左下角 6（尾巴从那儿长出来）。
BODY = dict(x0=16.0, y0=16.0, x1=116.0, y1=92.0, rtl=28.0, rtr=28.0, rbr=28.0, rbl=6.0)
# 尾巴：外缘与身体左缘齐平（避免出现凹口），向左下扫出，尖端圆润。
TAIL = dict(x_left=16.0, y_top=68.0, x_right=44.0, x_tip=12.0, y_bot=108.0)
# 条杠：左对齐 x=34，条宽 12/10/8，条长 60/43/26，圆头。
# 刻意比 v6 的 18/15/12 细一档：细杠读作「一行字」，粗杠读作「汉堡菜单」。
BARS_X = 34.0
BARS = [(38.0, 12.0, 60.0), (60.0, 10.0, 43.0), (80.0, 8.0, 26.0)]
BARS_COMPACT = [(40.0, 13.0, 54.0), (62.0, 11.0, 38.0)]
BARS_MINI = [(42.0, 14.0, 46.0)]


def body_path(b: dict = BODY) -> str:
    return (
        f"M {b['x0'] + b['rtl']} {b['y0']} "
        f"H {b['x1'] - b['rtr']} "
        f"A {b['rtr']} {b['rtr']} 0 0 1 {b['x1']} {b['y0'] + b['rtr']} "
        f"V {b['y1'] - b['rbr']} "
        f"A {b['rbr']} {b['rbr']} 0 0 1 {b['x1'] - b['rbr']} {b['y1']} "
        f"H {b['x0'] + b['rbl']} "
        f"A {b['rbl']} {b['rbl']} 0 0 1 {b['x0']} {b['y1'] - b['rbl']} "
        f"V {b['y0'] + b['rtl']} "
        f"A {b['rtl']} {b['rtl']} 0 0 1 {b['x0'] + b['rtl']} {b['y0']} "
        "Z"
    )


def tail_path(t: dict = TAIL) -> str:
    """尾巴外缘与身体左缘齐平，向左下扫出，尖端圆润。"""
    return (
        f"M {t['x_left']} {t['y_top']} "
        f"C {t['x_left']} {t['y_top'] + 18}, {t['x_left'] - 3} {t['y_bot'] - 14}, {t['x_tip']} {t['y_bot']} "
        f"C {t['x_tip'] + 16} {t['y_bot'] - 10}, {t['x_right']} {t['y_bot'] - 22}, {t['x_right'] + 6} {t['y_top'] + 12} "
        f"C {t['x_right'] + 8} {t['y_top'] + 2}, {t['x_right']} {t['y_top']}, {t['x_right'] - 6} {t['y_top']} "
        "Z"
    )


def bar_rects(bars, fill: str, x0: float = BARS_X) -> str:
    return "".join(
        f'<rect x="{x0}" y="{y - w / 2}" width="{ln}" height="{w}" rx="{w / 2}" fill="{fill}"/>'
        for y, w, ln in bars
    )


def symbol_svg(
    bars,
    bubble_fill: str,
    bar_fill: str,
    title: str,
    label: str,
    bar_colors: list[str] | None = None,
    knockout: bool = False,
) -> str:
    """符号本体。

    knockout=True 时用 mask 把条杠真镂空（单色版用），否则条杠是实心颜色。
    """
    if knockout:
        mask = (
            '<mask id="cut">'
            '<rect width="128" height="128" fill="#FFFFFF"/>'
            + "".join(
                f'<rect x="{BARS_X}" y="{y - w / 2}" width="{ln}" height="{w}" rx="{w / 2}" fill="#000000"/>'
                for y, w, ln in bars
            )
            + "</mask>"
        )
        bars_markup = ""
        bubble = f'<g mask="url(#cut)"><path d="{body_path()}" fill="{bubble_fill}"/><path d="{tail_path()}" fill="{bubble_fill}"/></g>'
        defs = f"<defs>{mask}</defs>"
    else:
        defs = ""
        bubble = f'<path d="{body_path()}" fill="{bubble_fill}"/><path d="{tail_path()}" fill="{bubble_fill}"/>'
        if bar_colors:
            bars_markup = "".join(
                f'<rect x="{BARS_X}" y="{y - w / 2}" width="{ln}" height="{w}" rx="{w / 2}" fill="{c}"/>'
                for (y, w, ln), c in zip(bars, bar_colors)
            )
        else:
            bars_markup = bar_rects(bars, bar_fill)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="{label}">'
        f"<title>{title}</title>{defs}{bubble}{bars_markup}</svg>\n"
    )


def appicon_svg() -> str:
    """应用图标源：1024 满幅，渐变底 + 白泡 + 三色条杠 + 柔和投影。

    满幅无内边距：圆角由系统遮罩生成，自己带圆角会在遮罩里套一个方块。
    """
    scale = 1024 / 128
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="Bantora 应用图标">
  <title>Bantora 应用图标</title>
  <defs>
    <linearGradient id="plate" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4A93FF"/>
      <stop offset="0.55" stop-color="#1467FE"/>
      <stop offset="1" stop-color="#0C50D6"/>
    </linearGradient>
    <!-- 茶水间的暖意：右下角一团极淡的暖橙，不破主色也不抢形状 -->
    <radialGradient id="warm" cx="0.82" cy="0.88" r="0.62">
      <stop offset="0" stop-color="#FFB27F" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#FFB27F" stop-opacity="0"/>
    </radialGradient>
    <filter id="lift" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="18" stdDeviation="26" flood-color="#06245C" flood-opacity="0.3"/>
    </filter>
  </defs>
  <rect width="1024" height="1024" fill="url(#plate)"/>
  <rect width="1024" height="1024" fill="url(#warm)"/>
  <g filter="url(#lift)">
    <g transform="translate(512 470) scale(6.05) translate(-64 -58)">
      <path d="{body_path()}" fill="#FFFFFF"/>
      <path d="{tail_path()}" fill="#FFFFFF"/>
    </g>
  </g>
  <g transform="translate(512 470) scale(6.05) translate(-64 -58)">
    {bar_rects(BARS, TALK)}
    <rect x="{BARS_X}" y="{BARS[1][0] - BARS[1][1] / 2}" width="{BARS[1][2]}" height="{BARS[1][1]}" rx="{BARS[1][1] / 2}" fill="{LEARN}"/>
    <rect x="{BARS_X}" y="{BARS[2][0] - BARS[2][1] / 2}" width="{BARS[2][2]}" height="{BARS[2][1]}" rx="{BARS[2][1] / 2}" fill="{GROW}"/>
  </g>
</svg>
"""


def favicon_svg() -> str:
    """32px 档：气泡 + 2 条杠（20–48px 紧凑版）。"""
    return symbol_svg(
        BARS_COMPACT,
        TALK,
        WHITE,
        "Bantora 伴叨",
        "Bantora 伴叨",
    )


def patch_lockup(path: pathlib.Path, bubble_group: str, pattern: str) -> None:
    """把字标里的三杠组换成新的茶话泡组（字标其余部分原样保留）。"""
    svg = path.read_text(encoding="utf-8")
    compiled = re.compile(pattern, re.S)
    if not compiled.search(svg):
        raise SystemExit(f"未能在 {path.name} 里定位旧的三杠组")
    svg = compiled.sub(bubble_group, svg, count=1)
    path.write_text(svg, encoding="utf-8")


HORIZONTAL_BARS = r'<g transform="translate\(-8\.41,12\.25\) scale\(0\.73\)">.*?</g>'
STACKED_BARS = r'<g transform="translate\(6,6\) scale\(0\.73\) translate\(-17,0\)">.*?</g>'


def lockup_group(fill: str, bar_fill: str) -> str:
    """字标里的符号组：沿用旧的缩放与位移，只换形状。"""
    return (
        '<g transform="translate(-8.41,12.25) scale(0.73)">'
        f'<path d="{body_path()}" fill="{fill}"/>'
        f'<path d="{tail_path()}" fill="{fill}"/>'
        f"{bar_rects(BARS, bar_fill)}"
        "</g>"
    )


def stacked_group(fill: str, bar_fill: str) -> str:
    """竖排字标里的符号组：位置与缩放沿用旧版，只换形状。"""
    return (
        '<g transform="translate(6,6) scale(0.73) translate(-17,0)">'
        f'<path d="{body_path()}" fill="{fill}"/>'
        f'<path d="{tail_path()}" fill="{fill}"/>'
        f"{bar_rects(BARS, bar_fill)}"
        "</g>"
    )


def svg_to_png(src: pathlib.Path, dst: pathlib.Path, size: int) -> None:
    """SVG → PNG。优先用 sips；sips 不吃渐变时回落到本机 Chrome 截图。"""
    try:
        subprocess.run(
            ["sips", "-s", "format", "png", "-z", str(size), str(size), str(src), "--out", str(dst)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if dst.exists() and dst.stat().st_size > 1024:
            return
    except subprocess.CalledProcessError:
        pass
    render_with_chrome(src, dst, size)


def render_with_chrome(src: pathlib.Path, dst: pathlib.Path, size: int) -> None:
    """用本机 Chrome 把 SVG 栅格化成 PNG（sips 不支持渐变/滤镜时的退路）。"""
    node_script = f"""
import {{ chromium }} from '/Users/jiangcheng/.nvm/versions/node/v20.19.5/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({{ channel: 'chrome', headless: true }});
const page = await browser.newPage({{ viewport: {{ width: {size}, height: {size} }}, deviceScaleFactor: 1 }});
const svg = await (await import('node:fs/promises')).readFile({str(src)!r}, 'utf8');
await page.setContent(`<html><body style="margin:0;background:transparent">${{svg.replace('<svg', '<svg width="{size}" height="{size}"')}}</body></html>`);
await page.screenshot({{ path: {str(dst)!r}, omitBackground: true }});
await browser.close();
"""
    tmp = pathlib.Path("/tmp") / "svg2png.mjs"
    tmp.write_text(node_script, encoding="utf-8")
    subprocess.run(["node", str(tmp)], check=True)


def main() -> None:
    BRAND.mkdir(parents=True, exist_ok=True)
    (PUBLIC).mkdir(parents=True, exist_ok=True)

    files: dict[pathlib.Path, str] = {}

    # 符号 · 浅底版：信心蓝气泡 + 白色条杠
    files[BRAND / "bantora-mark.svg"] = symbol_svg(
        BARS, TALK, WHITE, "Bantora 茶话泡（浅底版）", "Bantora 茶话泡"
    )
    # 符号 · 深底版：天蓝气泡 + 墨色条杠
    files[BRAND / "bantora-mark-dark.svg"] = symbol_svg(
        BARS, TALK_D, INK_DEEP, "Bantora 茶话泡（深底版）", "Bantora 茶话泡"
    )
    # 紧凑版 / 超小版
    files[BRAND / "bantora-mark-compact.svg"] = symbol_svg(
        BARS_COMPACT, TALK, WHITE, "Bantora 茶话泡（紧凑版）", "Bantora 茶话泡"
    )
    files[BRAND / "bantora-mark-compact-dark.svg"] = symbol_svg(
        BARS_COMPACT, TALK_D, INK_DEEP, "Bantora 茶话泡（紧凑版·深底）", "Bantora 茶话泡"
    )
    files[BRAND / "bantora-mark-mini.svg"] = symbol_svg(
        BARS_MINI, TALK, WHITE, "Bantora 茶话泡（超小版）", "Bantora 茶话泡"
    )
    files[BRAND / "bantora-mark-mini-dark.svg"] = symbol_svg(
        BARS_MINI, TALK_D, INK_DEEP, "Bantora 茶话泡（超小版·深底）", "Bantora 茶话泡"
    )
    # 单色版：真镂空，叠任何底都成立
    for name, color, title in [
        ("bantora-mark-mono-black.svg", INK, "Bantora 茶话泡（单色·墨黑）"),
        ("bantora-mark-mono-white.svg", WHITE, "Bantora 茶话泡（单色·白）"),
        ("bantora-mark-mono-gray.svg", GRAPHITE, "Bantora 茶话泡（单色·灰）"),
    ]:
        files[BRAND / name] = symbol_svg(
            BARS, color, "", title, "Bantora 茶话泡", knockout=True
        )

    # 应用图标源
    files[BRAND / "bantora-appicon.svg"] = appicon_svg()
    # favicon
    files[PUBLIC / "favicon.svg"] = favicon_svg()

    for path, content in files.items():
        path.write_text(content, encoding="utf-8")
    print(f"wrote {len(files)} svg assets")

    # 字标换新符号
    patch_lockup(BRAND / "bantora-lockup.svg", lockup_group(TALK, WHITE), HORIZONTAL_BARS)
    patch_lockup(BRAND / "bantora-lockup-dark.svg", lockup_group(WHITE, INK_DEEP), HORIZONTAL_BARS)
    patch_lockup(BRAND / "bantora-lockup-stacked.svg", stacked_group(TALK, WHITE), STACKED_BARS)
    patch_lockup(BRAND / "bantora-lockup-stacked-dark.svg", stacked_group(WHITE, INK_DEEP), STACKED_BARS)
    print("lockups patched")

    # 应用图标源 PNG（供 render-brand.mjs / build-appicon.mjs 使用）
    src = BRAND / "bantora-appicon-source.png"
    svg_to_png(BRAND / "bantora-appicon.svg", src, 1024)
    print("appicon source:", src, src.stat().st_size, "bytes")

    # favicon PNG（1x / 2x）
    svg_to_png(PUBLIC / "favicon.svg", PUBLIC / "favicon.png", 32)
    svg_to_png(PUBLIC / "favicon.svg", PUBLIC / "favicon-32@2x.png", 64)
    print("favicon png written")


if __name__ == "__main__":
    main()
