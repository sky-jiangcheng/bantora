"""Render the SentenceCraft wordmark lockup as outlines (SVG paths, no font dependencies).

Inputs:
  brand/v3-concepts/mark-correction.svg  — the correction-mark symbol (copied inline)
  /tmp/inter-var.ttf                     — Inter variable font (Google Fonts repo)
  /tmp/noto-sc.ttf                       — Noto Sans SC variable font (OFL, for 「磨句」)

Output:
  brand/sentencraft-lockup.svg           — mark + "SentenceCraft" + 「磨句」, all outlined
  brand/sentencraft-lockup-dark.svg      — 深色模式版本，字色改为暖白
"""
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.misc.transform import Transform

LATIN = "/tmp/inter-var.ttf"
CJK = "/tmp/noto-sc.ttf"
OUT = "brand/sentencraft-lockup.svg"
DARK_OUT = "brand/sentencraft-lockup-dark.svg"
LATIN_TEXT = "SentenceCraft"
CJK_TEXT = "磨句"

MARK = '''  <g transform="translate({x},{y}) scale({s:.6f})" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <g stroke="#E8322A" stroke-width="26">
      <path d="M56 112 L144 158"/>
      <path d="M64 164 L136 104"/>
    </g>
    <g stroke="#FF6B4A">
      <path d="M36 416 Q200 384 436 196" stroke-width="52"/>
      <path d="M436 196 L338 186" stroke-width="40"/>
      <path d="M436 196 L420 296" stroke-width="40"/>
    </g>
  </g>'''


def glyph_svg(font, text, size, tracking=0):
    """Return (svg_group_parts, width) with the baseline at y=0, y-down coords."""
    glyphset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    parts, cursor = [], 0.0
    for ch in text:
        gname = cmap[ord(ch)]
        glyph = glyphset[gname]
        t = Transform().translate(cursor, 0).scale(scale, -scale)
        spen = SVGPathPen(glyphset)
        glyph.draw(TransformPen(spen, t))
        d = spen.getCommands()
        if d.strip():
            parts.append(f'<path transform="translate({x_of(parts, cursor)})" d="{d}"/>')
        # advance-based cursor in svg units
        cursor += glyph.width * scale + tracking
    return parts, cursor


def x_of(parts, cursor):
    return 0


def measure(font, text, size, tracking=0):
    glyphset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    w = 0.0
    for ch in text:
        w += glyphset[cmap[ord(ch)]].width * scale + tracking
    return w - tracking


def ink_box(font, text, size, tracking=0.0):
    """Tight ink bbox of the rendered string, y-up font units scaled to svg units (y-down)."""
    glyphset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    from fontTools.pens.boundsPen import BoundsPen as BP
    xmin = ymin = 1e9
    xmax = ymax = -1e9
    cursor = 0.0
    for ch in text:
        g = glyphset[cmap[ord(ch)]]
        bp = BP(glyphset)
        g.draw(bp)
        if bp.bounds is None:
            cursor += g.width * scale
            continue
        x0, y0, x1, y1 = bp.bounds
        # font units -> svg: x scale, y flip, plus cursor offset
        xmin = min(xmin, cursor + x0 * scale)
        xmax = max(xmax, cursor + x1 * scale)
        ymin = min(ymin, -y1 * scale)
        ymax = max(ymax, -y0 * scale)
        cursor += g.width * scale + tracking
    return xmin, ymin, xmax, ymax  # y: negative up, baseline = 0


def string_paths(font, text, size, dx, dy, tracking=0):
    """Render text as SVG paths; (dx, dy) is the baseline origin, y-down."""
    glyphset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    parts = []
    cursor = dx
    for ch in text:
        g = glyphset[cmap[ord(ch)]]
        t = Transform().translate(cursor, dy).scale(scale, -scale)
        spen = SVGPathPen(glyphset)
        g.draw(TransformPen(spen, t))
        d = spen.getCommands()
        if d.strip():
            parts.append(f'    <path d="{d}"/>')
        cursor += g.width * scale + tracking
    return "\n".join(parts), cursor


def main():
    inter = TTFont(LATIN)
    instantiateVariableFont(inter, {"wght": 600, "opsz": 28}, inplace=True)
    noto = TTFont(CJK)
    instantiateVariableFont(noto, {"wght": 500}, inplace=True)

    size_latin = 100.0
    size_cjk = 92.0
    tracking_latin = 1.5

    ib = ink_box(inter, LATIN_TEXT, size_latin, tracking_latin)
    cap_top = ib[1]           # most negative (highest ink)
    desc_bot = ib[3]          # lowest ink (y descender)
    cap_h = -cap_top          # positive height above baseline
    cb = ink_box(noto, CJK_TEXT, size_cjk)
    cjk_top = cb[1]
    cjk_bot = cb[3]

    # mark ink band inside its 512-unit artwork: x 36..436, y 104..436
    mark_ink_h, mark_ink_w, mark_top_off, mark_left_off = 332.0, 400.0, 104.0, 36.0
    mark_h = cap_h * 1.30
    mark_scale = mark_h / mark_ink_h
    mark_w = mark_ink_w * mark_scale

    gap_mark = 22
    gap_cjk = 30

    text_w = measure(inter, LATIN_TEXT, size_latin, tracking_latin)
    cjk_w = measure(noto, CJK_TEXT, size_cjk)
    total = mark_w + gap_mark + text_w + gap_cjk + cjk_w
    pad = 12
    W = total + pad * 2
    # height must fit: cap band, latin descender, cjk bottom — all below the top pad
    bottom = max(desc_bot, cb[3], cap_h * 1.15)
    H = pad * 2 + cap_h + max(0.0, bottom - cap_h)
    top = pad
    baseline = top + cap_h

    # mark ink band vertically centered on the cap band (mark is taller, slight overshoot)
    ink_top_target = baseline - cap_h + (cap_h - mark_h) / 2
    mark_x = pad - mark_left_off * mark_scale
    mark_y = ink_top_target - mark_top_off * mark_scale

    body = []
    body.append(MARK.format(x=round(mark_x, 2), y=round(mark_y, 2), s=mark_scale))
    latin_paths, _ = string_paths(inter, LATIN_TEXT, size_latin, pad + mark_w + gap_mark, baseline, tracking_latin)
    body.append(f'  <g fill="#1B2A41">\n{latin_paths}\n  </g>')
    cjk_x = pad + total - cjk_w
    cjk_paths, _ = string_paths(noto, CJK_TEXT, size_cjk, cjk_x, baseline)
    body.append(f'  <g fill="#1B2A41">\n{cjk_paths}\n  </g>')

    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" '
           f'width="{W:.0f}" height="{H:.0f}" fill="none">\n'
           f'  <title>SentenceCraft 磨句 · 字标 lockup（轮廓已转曲）</title>\n'
           + "\n".join(body) + "\n</svg>\n")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(svg)
    with open(DARK_OUT, "w", encoding="utf-8") as f:
        f.write(svg.replace("#1B2A41", "#F6F4F1"))
    print(f"written {OUT} + {DARK_OUT} viewBox 0 0 {W:.0f} {H:.0f} cap_h={cap_h:.1f} mark_h={mark_h:.1f}")


if __name__ == "__main__":
    main()
