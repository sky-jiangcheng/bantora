#!/usr/bin/env python3
"""渲染 macOS 分层图标的图层（供 build-appicon.mjs 调用）。

人物素材 brand/opensay-mascot-transparent.png 只做等比缩放 + 上移定位，
不做任何重绘，品牌人物像素保持不变。

图层结构（对齐 Loomy 的「坐在窗前」风格）：
  - 底板：白色（由 Icon Composer 的 fill 渲染，圆角/玻璃高光由 macOS 生成）
  - circle.png：暖米色圆形，位于人物之后，形成窗/光晕
  - mascot.png：人物等比缩放到 0.88 并上移，头顶丸子略越过圆上边
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "brand/opensay-mascot-transparent.png"
ASSETS = ROOT / "src-tauri/icons/AppIcon.icon/Assets"

SIZE = 1024
PERSON_SCALE = 0.88
# 圆居中：box 中心 (512,512)。人物同步上移，让头顶丸子略越过圆上边，
# 保留「坐在窗前」的层次（否则圆上移后头顶会完全缩进圆内）。
PERSON_TOP = 25
CIRCLE_BOX = (90, 90, 934, 934)
CIRCLE_RGBA = (190, 228, 205, 255)  # 浅薄荷绿，对标 Loomy


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    if not SOURCE.exists():
        raise SystemExit(f"missing mascot source: {SOURCE}")

    # 米色圆图层（透明底 + 圆）
    circle = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(circle).ellipse(CIRCLE_BOX, fill=CIRCLE_RGBA)
    circle.save(ASSETS / "circle.png")

    # 人物图层：等比缩放 + 上移定位，像素内容不变
    mascot = Image.open(SOURCE).convert("RGBA")
    nw = int(SIZE * PERSON_SCALE)
    person = mascot.resize((nw, nw), Image.LANCZOS)
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    layer.alpha_composite(person, ((SIZE - nw) // 2, PERSON_TOP))
    layer.save(ASSETS / "mascot.png")

    print(f"layers rendered: circle.png + mascot.png (person {nw}px @ top {PERSON_TOP})")


if __name__ == "__main__":
    main()
