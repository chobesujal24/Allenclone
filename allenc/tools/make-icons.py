#!/usr/bin/env python3
"""Render the PWA app icons (dev tool, needs Pillow).

    python3 tools/make-icons.py

Produces public/assets/img/icon-192.png, icon-512.png and icon-maskable-512.png
from a simple brand gradient + layered mark drawn with Pillow, so no SVG
rasteriser is required.
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "assets", "img")

START = (124, 104, 255)   # #7c68ff
MID = (91, 69, 245)       # #5b45f5
END = (51, 35, 158)       # #33239e


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size):
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = lerp(START, MID, t / 0.6) if t < 0.6 else lerp(MID, END, (t - 0.6) / 0.4)
    return img


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


def glyph(size):
    """Layered-diamond mark, drawn at 4x for clean edges."""
    scale = 4
    big = size * scale
    layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    s = big / 512.0
    white = (255, 255, 255, 255)
    w = round(26 * s)

    diamond = [(256 * s, 140 * s), (380 * s, 203 * s), (256 * s, 267 * s), (132 * s, 203 * s)]
    draw.polygon(diamond, outline=white, width=w)

    chevron = [(132 * s, 262 * s), (256 * s, 326 * s), (380 * s, 262 * s)]
    draw.line(chevron, fill=white, width=w, joint="curve")

    return layer.resize((size, size), Image.LANCZOS)


def render(size, radius_ratio=0.226, pad_ratio=0.0, opaque=False):
    base = gradient(size)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    inner = round(size * (1 - pad_ratio * 2))
    offset = (size - inner) // 2
    art = base.resize((inner, inner), Image.LANCZOS)
    art = art.convert("RGBA")
    art.putalpha(rounded_mask(inner, round(inner * radius_ratio)))

    if pad_ratio:
        canvas = Image.new("RGBA", (size, size), MID + (255,))
        layer.alpha_composite(canvas)
    layer.alpha_composite(art, (offset, offset))

    g = glyph(inner)
    layer.alpha_composite(g, (offset, offset))

    mask = rounded_mask(size, round(size * radius_ratio)) if not pad_ratio else None
    if mask:
        alpha = layer.getchannel("A")
        from PIL import ImageChops
        layer.putalpha(ImageChops.multiply(alpha, mask))
    return layer


def main():
    os.makedirs(OUT, exist_ok=True)
    render(192).save(os.path.join(OUT, "icon-192.png"))
    render(512).save(os.path.join(OUT, "icon-512.png"))
    render(512, radius_ratio=0.0, pad_ratio=0.1, opaque=True).save(os.path.join(OUT, "icon-maskable-512.png"))
    print("icons written to", os.path.normpath(OUT))


if __name__ == "__main__":
    main()
