#!/usr/bin/env python3
"""Render the v3 SentenceCraft app icon —— 圆形浅蓝底 + 头发探出圆边。

画法：以 brand/opensay-mascot-transparent.png（透明底吉祥物）为素材，
在 1024 坐标系里拼出面盘，再导出各平台需要的尺寸：

    brand/opensay-appicon-circle.png   2048 主图（透明外圈，圆外可透）
    brand/opensay-logo.png             512  README / 网页标识
    src-tauri/icons/*.png / icon.ico    Windows / Linux 桌面图标
    src-tauri/icons/android/...         Android mipmap
    src-tauri/icons/ios/*.png           iOS（不透明方图，浅蓝满幅）
    src-tauri/icons/AppIcon.icns        macOS icns（PNG 块）
    src-tauri/icons/AppIcon.icon/...    macOS Icon Composer 图层 + 底色

用法：python3 scripts/render-brand-circle.py（需要 Pillow）
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
ICONS = ROOT / "src-tauri" / "icons"

SRC = BRAND / "opensay-mascot-transparent.png"
MASTER_OUT = BRAND / "opensay-appicon-circle.png"
LOGO_OUT = BRAND / "opensay-logo.png"

SIZE = 1024            # 设计坐标系
SS = 2                 # 画形状时的超采样
R = 385                # 浅蓝内圆；外面留纯白椭圆边框
OUTER_X = 492          # 白色外椭圆横半径
OUTER_Y = 490          # 白色外椭圆纵半径
CX = CY = SIZE // 2
SPAN = 760             # 缩小人物，为丸子头留出图标安全边距
TOP_OFF = 90           # 头发最高点位于画布内，不靠系统圆角边界
# 上半部不按扩大的同心圆裁切，保留完整丸子头；下半部严格收进圆盘。

TOP = (235, 245, 255)   # #EBF5FF 浅蓝（上）
BOT = (176, 210, 255)   # #B0D2FF 浅蓝（下）
FILL = (235, 245, 255)  # 平台方图（iOS）的底色


def _lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


# ---------------------------------------------------------------------------
# 面盘：圆盘（或方图）+ 吉祥物
# ---------------------------------------------------------------------------

def _mascot_layer(work: int) -> Image.Image:
    """把吉祥物缩放到 1024 坐标系，头发顶点顶到 TOP_OFF、水平居中。"""
    src = Image.open(SRC).convert("RGBA")
    bbox = src.split()[-1].getbbox()
    s = SPAN / (bbox[2] - bbox[0])
    scale = s * SS * (work / (SIZE * SS))
    m = src.resize((round(src.width * scale), round(src.height * scale)), Image.LANCZOS)
    ox = round((CX - ((bbox[0] + bbox[2]) / 2) * s) * SS)
    oy = round((TOP_OFF - bbox[1] * s) * SS)
    layer = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    layer.alpha_composite(m, (ox, oy))
    return layer


def _gradient_square(work: int) -> Image.Image:
    """浅蓝竖向渐变，铺满整张方图（iOS 不透明版 / 圆盘底图都用它）。"""
    grad = Image.new("RGB", (work, work), TOP)
    gd = ImageDraw.Draw(grad)
    for y in range(work):
        gd.line([(0, y), (work, y)], fill=_lerp(TOP, BOT, (y / (work - 1)) ** 0.9))
    return grad


def build_master(work: int = SIZE * SS, opaque: bool = False) -> Image.Image:
    """拼一张图标。

    opaque=False → 圆形浅蓝底，圆外透明（桌面图标 / 标识）。
    opaque=True  → 浅蓝满幅方图（iOS 要求不透明，系统自己切圆角）。
    """
    k = work / SIZE                       # 把 1024 坐标放大到 work

    def px(v):                           # 1024 坐标 → 实际像素
        return round(v * k)

    grad = _gradient_square(work).convert("RGBA")

    # 纯白外椭圆始终先于蓝盘和人物；不以蓝盘作整张图的透明边界。
    outer = Image.new("L", (work, work), 0)
    ImageDraw.Draw(outer).ellipse(
        (px(CX - OUTER_X), px(CY - OUTER_Y), px(CX + OUTER_X), px(CY + OUTER_Y)), fill=255
    )
    white = Image.new("RGBA", (work, work), (255, 255, 255, 0))
    white.putalpha(outer)

    if not opaque:
        mask = Image.new("L", (work, work), 0)
        ImageDraw.Draw(mask).ellipse(
            (px(CX - R), px(CY - R), px(CX + R), px(CY + R)), fill=255
        )
        disc = Image.new("RGBA", (work, work), (0, 0, 0, 0))
        disc.paste(grad, (0, 0), mask)

        # 左上柔光 + 底部稍深的蓝（做出圆盘的体积）
        hl = Image.new("RGBA", (work, work), (0, 0, 0, 0))
        ImageDraw.Draw(hl).ellipse(
            (px(CX - 300), px(CY - 380), px(CX + 260), px(CY + 20)),
            fill=(255, 255, 255, 70),
        )
        hl = hl.filter(ImageFilter.GaussianBlur(px(70)))
        hl.putalpha(Image.composite(hl.split()[-1], Image.new("L", (work, work), 0), mask))
        disc.alpha_composite(hl)

        sh_b = Image.new("RGBA", (work, work), (0, 0, 0, 0))
        ImageDraw.Draw(sh_b).ellipse(
            (px(CX - 380), px(CY + 200), px(CX + 420), px(CY + 760)),
            fill=(70, 130, 220, 70),
        )
        sh_b = sh_b.filter(ImageFilter.GaussianBlur(px(55)))
        sh_b.putalpha(Image.composite(sh_b.split()[-1], Image.new("L", (work, work), 0), mask))
        disc.alpha_composite(sh_b)

        # 内圈玻璃亮边
        rim = Image.new("RGBA", (work, work), (0, 0, 0, 0))
        rr = R - 10
        ImageDraw.Draw(rim).ellipse(
            (px(CX - rr), px(CY - rr), px(CX + rr), px(CY + rr)),
            outline=(255, 255, 255, 165), width=max(2, px(3)),
        )
        disc.alpha_composite(rim)
        base = white
        base.alpha_composite(disc)
    else:
        # 平台要求不透明时，方画布也是纯白，中心仍叠同一浅蓝圆盘。
        base = Image.new("RGBA", (work, work), (255, 255, 255, 255))
        blue = Image.new("RGBA", (work, work), (0, 0, 0, 0))
        blue.paste(grad, (0, 0), outer)
        # 方图也只让蓝色留在内圆，而不是铺满外椭圆。
        inner = Image.new("L", (work, work), 0)
        ImageDraw.Draw(inner).ellipse((px(CX - R), px(CY - R), px(CX + R), px(CY + R)), fill=255)
        blue.putalpha(inner)
        base.alpha_composite(blue)

    # ---- 吉祥物：只允许探出圆边一点点（头发） ----
    layer = _mascot_layer(work)
    clip = Image.new("L", (work, work), 0)
    cd = ImageDraw.Draw(clip)
    # 所有平台同一个人物遮罩：头发可超出蓝圆，上半完整；
    # 下半严格沿蓝圆收住。不能让 iOS 方图另走满幅人物路径。
    cd.ellipse((px(CX - R), px(CY - R), px(CX + R), px(CY + R)), fill=255)
    cd.rectangle((0, 0, work, px(CY)), fill=255)
    layer.putalpha(Image.composite(layer.split()[-1], Image.new("L", (work, work), 0), clip))

    # 吉祥物在圆盘上的柔影
    shadow_src = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    shadow_src.putalpha(layer.split()[-1].point(lambda v: int(v * 0.22)))
    shadow_src = shadow_src.filter(ImageFilter.GaussianBlur(px(9)))
    shadow = Image.new("RGBA", (work, work), (30, 64, 130, 0))
    shadow.putalpha(shadow_src.split()[-1])
    shifted = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    shifted.alpha_composite(shadow, (0, px(10)))
    if not opaque:
        # 阴影只落在蓝圆上，不能把白色外底染灰。
        shifted.putalpha(Image.composite(shifted.split()[-1], Image.new("L", (work, work), 0), mask))
        base.alpha_composite(shifted)
    else:
        # 方图下，影子先于吉祥物画在底图上（不是叠在吉祥物上）
        base.alpha_composite(shifted)

    base.alpha_composite(layer)
    return base


# ---------------------------------------------------------------------------
# 导出
# ---------------------------------------------------------------------------

def _resize(im: Image.Image, size: int) -> Image.Image:
    return im.resize((size, size), Image.LANCZOS)


def _write_icns(png: Image.Image, path: Path) -> None:
    """写一个最小可用的 icns：PNG 块（icp4..ic14），macOS 10.7+ 都认。"""
    chunks = [
        (b"icp4", 16), (b"icp5", 32), (b"icp6", 64),
        (b"ic07", 128), (b"ic08", 256), (b"ic09", 512), (b"ic10", 1024),
        (b"ic11", 64), (b"ic12", 128), (b"ic13", 512), (b"ic14", 1024),
    ]
    # macOS 有些版本不喜欢 icp4 的 PNG；去掉 16px 的那块，留 32 起步即可。
    chunks = [c for c in chunks if c[1] >= 32]
    body = bytearray()
    for tag, size in chunks:
        tmp = path.with_suffix(f".{size}.png")
        _resize(png, size).save(tmp, format="PNG")
        data = tmp.read_bytes()
        tmp.unlink()
        body += tag + struct.pack(">I", len(data) + 8) + data
    out = b"icns" + struct.pack(">I", len(body) + 8) + bytes(body)
    path.write_bytes(out)


def main() -> None:
    if not SRC.exists():
        sys.exit(f"missing source: {SRC}")

    master = build_master()                       # 2048 主图（透明圆外）
    master.save(MASTER_OUT, optimize=True)
    print("wrote", MASTER_OUT.relative_to(ROOT))

    _resize(master, 512).save(LOGO_OUT, optimize=True)
    print("wrote", LOGO_OUT.relative_to(ROOT))

    # Windows / Linux / Store logos
    for name, size in [
        ("32x32.png", 32), ("64x64.png", 64), ("128x128.png", 128),
        ("128x128@2x.png", 256), ("256x256.png", 256), ("icon.png", 512),
        ("StoreLogo.png", 50),
        ("Square30x30Logo.png", 30), ("Square44x44Logo.png", 44),
        ("Square71x71Logo.png", 71), ("Square89x89Logo.png", 89),
        ("Square107x107Logo.png", 107), ("Square142x142Logo.png", 142),
        ("Square150x150Logo.png", 150), ("Square284x284Logo.png", 284),
        ("Square310x310Logo.png", 310),
    ]:
        _resize(master, size).save(ICONS / name, optimize=True)
    print("wrote src-tauri/icons PNG/Store logos")

    # Windows .ico 必须每次更新；旧条件判断会跳过它，导致安装后仍显示旧图标。
    base = _resize(master, 256)
    base.save(ICONS / "icon.ico", format="ICO",
              sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

    # Android mipmaps
    for folder, size in [("mipmap-mdpi", 48), ("mipmap-hdpi", 72), ("mipmap-xhdpi", 96),
                         ("mipmap-xxhdpi", 144), ("mipmap-xxxhdpi", 192)]:
        d = ICONS / "android" / folder
        d.mkdir(parents=True, exist_ok=True)
        for fname in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            _resize(master, size).save(d / fname, optimize=True)

    # iOS：不透明方图（浅蓝满幅）
    opaque = build_master(opaque=True)
    opaque1024 = _resize(opaque, 1024).convert("RGB")
    opaque1024.save(ICONS / "ios" / "AppIcon-512@2x.png")
    for name, size in [
        ("AppIcon-20x20@1x.png", 20), ("AppIcon-20x20@2x.png", 40), ("AppIcon-20x20@2x-1.png", 40),
        ("AppIcon-20x20@3x.png", 60), ("AppIcon-29x29@1x.png", 29), ("AppIcon-29x29@2x.png", 58),
        ("AppIcon-29x29@2x-1.png", 58), ("AppIcon-29x29@3x.png", 87), ("AppIcon-40x40@1x.png", 40),
        ("AppIcon-40x40@2x.png", 80), ("AppIcon-40x40@2x-1.png", 80), ("AppIcon-40x40@3x.png", 120),
        ("AppIcon-60x60@2x.png", 120), ("AppIcon-60x60@3x.png", 180), ("AppIcon-76x76@1x.png", 76),
        ("AppIcon-76x76@2x.png", 152), ("AppIcon-83.5x83.5@2x.png", 167),
    ]:
        _resize(opaque, size).convert("RGBA").save(ICONS / "ios" / name)

    # macOS .icns
    _write_icns(_resize(master, 1024), ICONS / "AppIcon.icns")

    # macOS Icon Composer 图层（Icon Composer 用 1024 的图层）
    icon_dir = ICONS / "AppIcon.icon"
    if icon_dir.is_dir():
        assets = icon_dir / "Assets"
        assets.mkdir(exist_ok=True)
        _resize(master, 1024).save(assets / "mascot.png")
        # 底色与浅蓝圆盘同色系：圆盘在圆角方里自然融合
        (icon_dir / "icon.json").write_text(
            '{\n'
            '  "fill": {\n'
            '    "automatic-gradient": "srgb:0.92157,0.96078,1.00000,1.00000"\n'
            '  },\n'
            '  "fill-specializations": {\n'
            '    "dark": {\n'
            '      "automatic-gradient": "srgb:0.14118,0.16471,0.22353,1.00000"\n'
            '    }\n'
            '  },\n'
            '  "groups": [\n'
            '    {\n'
            '      "layers": [\n'
            '        {\n'
            '          "image-name": "mascot.png",\n'
            '          "name": "mascot"\n'
            '        }\n'
            '      ]\n'
            '    }\n'
            '  ],\n'
            '  "supported-platforms": {\n'
            '    "squares": [\n'
            '      "macOS"\n'
            '    ]\n'
            '  }\n'
            '}\n'
        )
        print("wrote AppIcon.icon layer + fill")

    print("icons written to", ICONS.relative_to(ROOT))


if __name__ == "__main__":
    main()