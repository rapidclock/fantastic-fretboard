"""Builds the sharp, flat, natural and double sharp signs used in note names.

Text fonts rarely include them, and music fonts draw them small and low because
they expect a staff. These are drawn to sit beside capital letters.

Usage: python scripts/build-signs.py   (needs: pip install fonttools brotli)
Writes src/styles/signs-regular.woff2 and src/styles/signs-bold.woff2
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen

OUT = Path(__file__).resolve().parent.parent / "src/styles"


def poly(pen, *points):
    pen.moveTo(points[0])
    for p in points[1:]:
        pen.lineTo(p)
    pen.closePath()


def sharp(pen, v, b):
    # two uprights, the right one set a little higher, and two rising bars
    for x, y0, y1 in ((150, -40, 700), (330, 10, 750)):
        poly(pen, (x - v / 2, y0), (x - v / 2, y1), (x + v / 2, y1), (x + v / 2, y0))
    for y in (190, 420):
        poly(pen, (40, y), (40, y + b), (440, y + 90 + b), (440, y + 90))


def flat(pen, v, b):
    x0 = 70
    poly(pen, (x0, 0), (x0 + v, 0), (x0 + v, 760), (x0, 760))  # same winding as the bowl, so they join
    # bowl, outer edge then the counter cut the other way
    pen.moveTo((x0, 0))
    pen.curveTo((200, 70), (400, 190), (400, 330))
    pen.curveTo((400, 420), (330, 470), (250, 470))
    pen.curveTo((180, 470), (120, 440), (x0, 390))
    pen.closePath()
    t = v * 1.12
    pen.moveTo((x0 + v, 88))
    pen.lineTo((x0 + v, 330))
    pen.curveTo((150, 368), (190, 470 - b * 0.9), (232, 470 - b * 0.9))
    pen.curveTo((272, 470 - b * 0.9), (400 - t, 385), (400 - t, 322))
    pen.curveTo((400 - t, 240), (240, 150), (x0 + v, 88))
    pen.closePath()


def natural(pen, v, b):
    poly(pen, (60, 130), (60, 760), (60 + v, 760), (60 + v, 130))
    poly(pen, (320 - v, -50), (320 - v, 580), (320, 580), (320, -50))
    for y in (150, 440):
        poly(pen, (60, y), (60, y + b), (320, y + 70 + b), (320, y + 70))


def double_sharp(pen, v, b):
    # a cross with a square block at the end of each arm
    x0, y0, size, pad, t = 40, 130, 420, 110 + v * 0.55, v * 0.72
    x1, y1 = x0 + size, y0 + size
    poly(pen, (x0, y0 + t), (x1 - t, y1), (x1, y1), (x1, y1 - t), (x0 + t, y0), (x0, y0))
    poly(pen, (x0, y1 - t), (x0, y1), (x0 + t, y1), (x1, y0 + t), (x1, y0), (x1 - t, y0))
    for x in (x0, x1 - pad):
        for y in (y0, y1 - pad):
            poly(pen, (x, y), (x, y + pad), (x + pad, y + pad), (x + pad, y))


def build(name, weight, v, b):
    order = [".notdef", "flat", "natural", "sharp", "doublesharp"]
    widths = {".notdef": 500, "flat": 450, "natural": 380, "sharp": 480, "doublesharp": 500}
    fb = FontBuilder(1000, isTTF=False)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap({0x266D: "flat", 0x266E: "natural", 0x266F: "sharp", 0x1D12A: "doublesharp"})
    glyphs = {}
    for g in order:
        pen = T2CharStringPen(widths[g], None)
        {"flat": flat, "natural": natural, "sharp": sharp, "doublesharp": double_sharp}.get(g, lambda *_: None)(pen, v, b)
        glyphs[g] = pen.getCharString()
    fb.setupCFF("FretboardSigns-" + name, {}, glyphs, {})
    fb.setupHorizontalMetrics({g: (widths[g], 0) for g in order})
    fb.setupHorizontalHeader(ascent=950, descent=-250)
    fb.setupNameTable({"familyName": "Fretboard Signs", "styleName": name})
    fb.setupOS2(sTypoAscender=950, sTypoDescender=-250, usWinAscent=950, usWinDescent=250, usWeightClass=weight)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(OUT / f"signs-{name.lower()}.woff2")


build("Regular", 400, 58, 92)
build("Bold", 700, 88, 124)
