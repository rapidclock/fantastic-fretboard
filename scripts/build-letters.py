"""Draws the site's fretted lettering.

Every letter sits in one fret cell. Each cell is 2^(-1/12) as wide as the one
before it, the same rule that places real frets, so the letters narrow along
the word exactly as frets narrow along a neck. The letter shapes come from the
width axis of Anybody (SIL Open Font License), solved per letter. Only a letter
that is still too wide at the font's narrowest setting (N, W) is squeezed.

Usage: python scripts/build-letters.py   (needs: pip install fonttools brotli)
Writes src/data/letters.json
"""
import json
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "node_modules/@fontsource-variable/anybody/files/anybody-latin-wdth-normal.woff2"
STEP = 2 ** (-1 / 12)
CAP = 100  # cap height in output units
cache = {}


def master(wdth, wght):
    key = (round(wdth, 1), wght)
    if key not in cache:
        cache[key] = instantiateVariableFont(TTFont(FONT), {"wdth": key[0], "wght": wght}, inplace=False)
    return cache[key]


def shape(ch, wdth, wght):
    font = master(wdth, wght)
    glyphs, name = font.getGlyphSet(), font.getBestCmap()[ord(ch)]
    pen = BoundsPen(glyphs)
    glyphs[name].draw(pen)
    return font, glyphs, name, pen.bounds


def fit(ch, target, wght):
    """Find the font width at which this letter's ink is `target` units wide."""
    axis = next(a for a in TTFont(FONT)["fvar"].axes if a.axisTag == "wdth")
    lo, hi = axis.minValue, axis.maxValue
    cap = shape("H", 100, wght)[3][3]
    for _ in range(9):
        mid = (lo + hi) / 2
        b = shape(ch, mid, wght)[3]
        lo, hi = (mid, hi) if (b[2] - b[0]) * CAP / cap < target else (lo, mid)
    return (lo + hi) / 2, CAP / cap


def word(text, first_cell, wght, fill, start=0):
    """Letters of one word; `start` is the fret of its first letter."""
    letters, x = [], 0.0
    for i, ch in enumerate(text):
        cell = first_cell * STEP ** (start + i)
        # an I has no width to give, so it is drawn at its neighbours' width setting
        wdth, scale = fit("T" if ch == "I" else ch, cell * fill, wght)
        _, glyphs, name, b = shape(ch, wdth, wght)
        ink = (b[2] - b[0]) * scale
        squeeze = min(1, cell * fill / ink)
        ink *= squeeze
        pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        glyphs[name].draw(TransformPen(pen, (scale * squeeze, 0, 0, -scale, x + (cell - ink) / 2 - b[0] * scale * squeeze, CAP)))
        letters.append({"d": pen.getCommands(), "x": round(x, 2), "w": round(cell, 2)})
        x += cell
    return {"width": round(x, 2), "height": CAP, "letters": letters}


out = {
    # hero, wide screens: one run of 13 cells, open string to fret 12
    "run": {
        "KNOW": word("KNOW", 104, 800, 0.84, 0),
        "EVERY": word("EVERY", 104, 800, 0.84, 4),
        "NOTE": word("NOTE", 104, 800, 0.84, 9),
    },
    # hero, narrow screens: each word fills the column by itself
    "stack": {
        "KNOW": word("KNOW", 100, 800, 0.86),
        "EVERY": word("EVERY", 82.2, 800, 0.86),
        "NOTE": word("NOTE", 100, 800, 0.86),
    },
    "mark": {
        "FANTASTIC": word("FANTASTIC", 112, 800, 0.82),
        "FRETBOARD": word("FRETBOARD", 112, 800, 0.82),
    },
}
(ROOT / "src/data/letters.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
for group in out.values():
    for name, w in group.items():
        print(name, w["width"])
