#!/usr/bin/env python3
"""Generate Screen Dive's brand assets (logos, hero art, social card, app icon).

Screen Dive is an independent product by Zohin-X. The mark is a descending
"dive" glyph: a head dot above two nested chevrons pointing down, drawn in an
aqua gradient on deep ocean navy. Everything here is original artwork made for
Screen Dive and reproducible from this file.

Usage:
    python scripts/brand/generate_assets.py            # write all tracked assets
    python scripts/brand/generate_assets.py --preview  # also write preview PNGs

Needs Pillow only (already a brain dependency). Fonts: Bahnschrift / Segoe UI
on Windows; falls back to Pillow's built-in scalable font elsewhere.
"""

from __future__ import annotations

import argparse
import io
import math
import struct
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]

# Palette
NAVY_DEEP = (4, 10, 20)
NAVY = (7, 17, 30)
NAVY_MID = (12, 30, 52)
NAVY_HI = (19, 46, 76)
AQUA_BRIGHT = (150, 246, 255)
AQUA = (75, 226, 242)
AQUA_DEEP = (10, 138, 163)
AQUA_DARK = (6, 98, 120)
INK = (11, 26, 46)
INK_SOFT = (74, 100, 120)
PAPER = (234, 246, 251)
PAPER_SOFT = (143, 176, 196)

# The mark in a 64x64 design box.
HEAD = (32.0, 20.6, 4.3)  # cx, cy, r
MAIN = [(15.0, 26.4), (32.0, 43.6), (49.0, 26.4)]
UPPER = [(21.5, 15.2), (32.0, 26.0), (42.5, 15.2)]
MAIN_W = 6.2
UPPER_W = 4.3

FONT_CANDIDATES_BOLD = ["bahnschrift.ttf", "seguisb.ttf", "segoeuib.ttf", "arialbd.ttf"]
FONT_CANDIDATES_TEXT = ["bahnschrift.ttf", "segoeui.ttf", "arial.ttf"]
WINDOWS_FONTS = Path("C:/Windows/Fonts")


def font(kind: str, size: int) -> ImageFont.FreeTypeFont:
    names = FONT_CANDIDATES_BOLD if kind == "bold" else FONT_CANDIDATES_TEXT
    for name in names:
        for folder in (WINDOWS_FONTS, Path("/usr/share/fonts/truetype/dejavu"), Path("/System/Library/Fonts/Supplemental")):
            p = folder / name
            if p.exists():
                f = ImageFont.truetype(str(p), size)
                if name == "bahnschrift.ttf":
                    try:
                        f.set_variation_by_name("Bold" if kind == "bold" else "Regular")
                    except Exception:
                        pass
                return f
    return ImageFont.load_default(size)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(len(a)))


def gradient_image(size: tuple[int, int], stops: list[tuple[float, tuple[int, int, int]]], diagonal: bool = False) -> Image.Image:
    """Small computed gradient, scaled up smoothly."""
    w, h = size
    small_w, small_h = 96, 96
    img = Image.new("RGB", (small_w, small_h))
    px = img.load()
    for y in range(small_h):
        for x in range(small_w):
            t = (x / (small_w - 1) + y / (small_h - 1)) / 2 if diagonal else y / (small_h - 1)
            for i in range(len(stops) - 1):
                t0, c0 = stops[i]
                t1, c1 = stops[i + 1]
                if t <= t1 or i == len(stops) - 2:
                    px[x, y] = lerp(c0, c1, max(0.0, min(1.0, (t - t0) / (t1 - t0))))
                    break
    return img.resize((w, h), Image.BICUBIC)


def radial_glow(size: int, color: tuple[int, int, int], alpha: float, falloff: float = 2.0) -> Image.Image:
    small = 96
    img = Image.new("RGBA", (small, small), (0, 0, 0, 0))
    px = img.load()
    c = (small - 1) / 2
    for y in range(small):
        for x in range(small):
            d = math.hypot(x - c, y - c) / c
            a = max(0.0, 1.0 - d) ** falloff * alpha
            px[x, y] = (color[0], color[1], color[2], int(a * 255))
    return img.resize((size, size), Image.BICUBIC)


def stroke_mask(px: int, width_px: float) -> Image.Image:
    """Mask of a chevron polyline through normalized 64-box points, drawn at 4x."""
    ss = 4
    size = px * ss
    k = size / 64.0
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    w = max(1, int(round(width_px * k)))
    pts = [(x * k, y * k) for x, y in MAIN]
    return _polyline(d, m, pts, w, ss)


def _polyline(d, m, pts, w, ss):
    for a, b in zip(pts, pts[1:]):
        d.line([a, b], fill=255, width=w)
    for x, y in pts:
        r = w / 2.0
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return m


def mark_masks(size_px: int) -> dict[str, Image.Image]:
    """Masks for main chevron, upper chevron, and head in a size_px square (64-box)."""
    ss = 4
    size = size_px * ss
    k = size / 64.0
    main = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(main)
    _polyline(d, main, [(x * k, y * k) for x, y in MAIN], max(1, int(round(MAIN_W * k))), ss)
    upper = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(upper)
    _polyline(d, upper, [(x * k, y * k) for x, y in UPPER], max(1, int(round(UPPER_W * k))), ss)
    head = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(head)
    cx, cy, r = HEAD
    d.ellipse([(cx - r) * k, (cy - r) * k, (cx + r) * k, (cy + r) * k], fill=255)
    return {"main": main, "upper": upper, "head": head}


def aqua_gradient(size_px: int) -> Image.Image:
    return gradient_image(
        (size_px, size_px),
        [(0.0, AQUA_BRIGHT), (0.42, AQUA), (0.8, AQUA_DEEP), (1.0, AQUA_DARK)],
    )


def render_mark(size_px: int, *, glow: float = 0.0) -> Image.Image:
    """RGBA mark in a transparent square of size_px (mark fills the 64-box)."""
    ss = 4
    big = size_px * ss
    masks = mark_masks(size_px)
    grad = aqua_gradient(big).convert("RGBA")
    out = Image.new("RGBA", (big, big), (0, 0, 0, 0))

    if glow > 0:
        combined = Image.new("L", (big, big), 0)
        for m in masks.values():
            combined = ImageChops.lighter(combined, m)
        blurred = combined.filter(ImageFilter.GaussianBlur(big * 0.045))
        g = Image.new("RGBA", (big, big), AQUA + (0,))
        g.putalpha(blurred.point(lambda v: int(v * glow)))
        out = Image.alpha_composite(out, g)

    for name, opacity in (("upper", 0.72), ("main", 1.0), ("head", 1.0)):
        layer = grad.copy()
        layer.putalpha(masks[name].point(lambda v: int(v * opacity)))
        out = Image.alpha_composite(out, layer)

    return out.resize((size_px, size_px), Image.LANCZOS)


def squircle_mask(size: int, inset: float, radius_ratio: float) -> Image.Image:
    ss = 2
    s = size * ss
    m = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(m)
    pad = inset * s
    w = s - 2 * pad
    d.rounded_rectangle([pad, pad, pad + w, pad + w], radius=w * radius_ratio, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def app_icon(size: int = 1024) -> Image.Image:
    """The Screen Dive app icon: midnight navy squircle, aqua glow, dive mark."""
    s = size
    inset = 100.0 / 1024.0
    tile = Image.new("RGBA", (s, s), (0, 0, 0, 0))

    # Soft drop shadow under the tile.
    shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sm = squircle_mask(s, inset, 0.225)
    shadow.paste((0, 0, 0, 110), (0, int(s * 0.02)), sm)
    tile = Image.alpha_composite(tile, shadow.filter(ImageFilter.GaussianBlur(s * 0.022)))

    mask = squircle_mask(s, inset, 0.225)
    body = gradient_image((s, s), [(0.0, (28, 58, 94)), (0.5, NAVY_MID), (1.0, NAVY_DEEP)], diagonal=True).convert("RGBA")

    # Aqua ambient glow behind the mark, slightly below centre.
    glow_size = int(s * 0.86)
    glow = radial_glow(glow_size, AQUA, 0.30, 2.2)
    gx = (s - glow_size) // 2
    gy = int(s * 0.10)
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    layer.paste(glow, (gx, gy), glow)
    body = Image.alpha_composite(body, layer)

    # Thin glass rim.
    rim = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    pad = inset * s
    w = s - 2 * pad
    rd.rounded_rectangle([pad, pad, pad + w, pad + w], radius=w * 0.225, outline=(255, 255, 255, 40), width=max(1, int(s * 0.006)))
    body = Image.alpha_composite(body, rim)

    tile.paste(body, (0, 0), mask)

    # The mark, centred on its own bounds (the glyph spans y 16.3..46.7 of its
    # 64-unit box), filling ~59% of the tile width.
    mark_size = int(s * 0.94)
    mark = render_mark(mark_size, glow=0.55)
    mx = (s - mark_size) // 2
    my = int(s * 0.49 - mark_size * (31.5 / 64.0))
    tile.alpha_composite(mark, (mx, my))
    return tile


def write_png(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "PNG", optimize=True)
    print("wrote", path.relative_to(ROOT))


def draw_tracked(d: ImageDraw.ImageDraw, xy, text, fnt, fill, tracking: float = 0.0, anchor_center_x: float | None = None):
    """Draw text with letter tracking; optionally centred on anchor_center_x."""
    widths = []
    for ch in text:
        b = d.textbbox((0, 0), ch, font=fnt)
        widths.append(b[2] - b[0])
    total = sum(widths) + tracking * (len(text) - 1)
    x, y = xy
    if anchor_center_x is not None:
        x = anchor_center_x - total / 2.0
    for ch, w in zip(text, widths):
        d.text((x, y), ch, font=fnt, fill=fill)
        x += w + tracking
    return total


def logo(variant: str) -> Image.Image:
    """Horizontal lockup: mark + 'Screen Dive' wordmark + 'by Zohin-X'."""
    w, h = 720, 180
    ss = 2
    W, H = w * ss, h * ss
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    mark_size = 150 * ss
    mark = render_mark(mark_size, glow=0.35 if variant == "dark" else 0.0)
    img.alpha_composite(mark, (2 * ss, int(H * 0.5 - mark_size * (31.5 / 64.0))))

    d = ImageDraw.Draw(img)
    title_color = PAPER if variant == "dark" else INK
    sub_color = PAPER_SOFT if variant == "dark" else INK_SOFT
    title_font = font("bold", 82 * ss)
    sub_font = font("text", 25 * ss)
    x0 = 164 * ss
    tb = d.textbbox((0, 0), "Screen Dive", font=title_font)
    th = tb[3] - tb[1]
    title_y = int(72 * ss - tb[1] - th / 2)
    draw_tracked(d, (x0, title_y), "Screen Dive", title_font, title_color, tracking=0.5 * ss)
    draw_tracked(d, (x0 + 3 * ss, 122 * ss), "BY ZOHIN-X", sub_font, sub_color, tracking=4.2 * ss)
    return img.resize((w, h), Image.LANCZOS)


def hero() -> Image.Image:
    """README / site hero: dark desktop surface, glowing dive mark, wordmark, tagline."""
    w, h = 1640, 920
    bg = gradient_image((w, h), [(0.0, (13, 33, 58)), (0.45, NAVY), (1.0, (3, 8, 16))], diagonal=True).convert("RGBA")

    # Subtle technical grid fading toward the edges.
    grid = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid)
    step = 82
    for x in range(0, w, step):
        gd.line([(x, 0), (x, h)], fill=(120, 210, 235, 12), width=1)
    for y in range(0, h, step):
        gd.line([(0, y), (w, y)], fill=(120, 210, 235, 12), width=1)
    fade = Image.new("L", (w, h), 0)
    fp = fade.load()
    for y in range(h):
        for x in range(0, w, 4):
            dx = (x - w / 2) / (w * 0.55)
            dy = (y - h * 0.42) / (h * 0.62)
            v = int(max(0.0, 1.0 - math.sqrt(dx * dx + dy * dy)) ** 1.6 * 255)
            for xx in range(x, min(w, x + 4)):
                fp[xx, y] = v
    grid.putalpha(Image.composite(grid.getchannel("A"), Image.new("L", (w, h), 0), fade))
    bg = Image.alpha_composite(bg, grid)

    # Ambient glow and reflection ripples below the mark.
    glow = radial_glow(980, AQUA, 0.30, 2.3)
    bg.alpha_composite(glow, ((w - 980) // 2, -110))
    rip = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rip)
    for i, (rx, ry, a) in enumerate([(250, 34, 90), (360, 50, 55), (480, 66, 30)]):
        rd.ellipse([w // 2 - rx, 468 - ry, w // 2 + rx, 468 + ry], outline=(120, 232, 246, a), width=2)
    bg.alpha_composite(rip.filter(ImageFilter.GaussianBlur(0.6)))

    # The dive mark.
    mark_size = 360
    mark = render_mark(mark_size, glow=0.85)
    bg.alpha_composite(mark, ((w - mark_size) // 2, 96))

    d = ImageDraw.Draw(bg)
    title_font = font("bold", 132)
    title = "Screen Dive"
    tb = d.textbbox((0, 0), title, font=title_font)
    tw = tb[2] - tb[0]
    # gradient-ish title in near-white
    draw_tracked(d, (0, 548), title, title_font, (240, 250, 255, 255), tracking=2.0, anchor_center_x=w / 2)
    tag_font = font("text", 40)
    tag = "Dive Into Your Desktop."
    draw_tracked(d, (0, 726), tag, tag_font, AQUA_BRIGHT + (235,), tracking=2.4, anchor_center_x=w / 2)
    small = font("text", 24)
    draw_tracked(d, (0, 818), "BY ZOHIN-X  ·  OPEN SOURCE  ·  MIT", small, (150, 190, 212, 220), tracking=5.0, anchor_center_x=w / 2)

    # Vignette frame lines.
    fd = ImageDraw.Draw(bg)
    fd.rounded_rectangle([26, 26, w - 26, h - 26], radius=36, outline=(120, 220, 240, 40), width=2)
    return bg.convert("RGB")


def og_card() -> Image.Image:
    w, h = 1200, 630
    bg = gradient_image((w, h), [(0.0, (13, 33, 58)), (0.5, NAVY), (1.0, (3, 8, 16))], diagonal=True).convert("RGBA")
    glow = radial_glow(760, AQUA, 0.30, 2.2)
    bg.alpha_composite(glow, (w - 760 - 10, -190))
    mark_size = 232
    bg.alpha_composite(render_mark(mark_size, glow=0.8), (92, 92))
    d = ImageDraw.Draw(bg)
    title_font = font("bold", 128)
    draw_tracked(d, (86, 342), "Screen Dive", title_font, (240, 250, 255, 255), tracking=1.5)
    tag_font = font("text", 40)
    draw_tracked(d, (94, 498), "Dive Into Your Desktop.", tag_font, AQUA_BRIGHT + (235,), tracking=2.0)
    small = font("text", 24)
    draw_tracked(d, (94, 562), "BY ZOHIN-X  ·  OPEN SOURCE  ·  MIT", small, (150, 190, 212, 220), tracking=4.6)
    # Decorative descending chevrons on the right.
    deco = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deco)
    for i, a in enumerate((120, 80, 48, 26)):
        x = 930 + i * 36
        dd.line([(x, 250), (x + 70, 330), (x + 140, 250)], fill=(120, 232, 246, a), width=8, joint="curve")
    bg.alpha_composite(deco)
    d = ImageDraw.Draw(bg)
    d.rounded_rectangle([22, 22, w - 22, h - 22], radius=30, outline=(120, 220, 240, 44), width=2)
    return bg.convert("RGB")


def write_ico(path: Path) -> None:
    master = app_icon(256)
    path.parent.mkdir(parents=True, exist_ok=True)
    master.save(path, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("wrote", path.relative_to(ROOT))


def write_icns(path: Path) -> None:
    chunks: list[tuple[bytes, int]] = [
        (b"icp4", 16),
        (b"icp5", 32),
        (b"icp6", 64),
        (b"ic07", 128),
        (b"ic08", 256),
        (b"ic09", 512),
        (b"ic10", 1024),
        (b"ic11", 32),
        (b"ic12", 64),
        (b"ic13", 256),
        (b"ic14", 512),
    ]
    cache: dict[int, bytes] = {}
    body = bytearray()
    for tag, px in chunks:
        if px not in cache:
            buf = io.BytesIO()
            app_icon(px).save(buf, "PNG", optimize=True)
            cache[px] = buf.getvalue()
        data = cache[px]
        body += tag + struct.pack(">I", len(data) + 8) + data
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"icns" + struct.pack(">I", len(body) + 8) + bytes(body))
    print("wrote", path.relative_to(ROOT))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--preview", action="store_true", help="also write 512px icon previews next to the sources")
    args = ap.parse_args()

    light = logo("light")
    dark = logo("dark")
    write_png(light, ROOT / "assets/screendive-logo-light.png")
    write_png(dark, ROOT / "assets/screendive-logo-dark.png")
    write_png(light, ROOT / "docs/assets/screendive-logo-light.png")
    write_png(dark, ROOT / "docs/assets/screendive-logo-dark.png")
    write_png(hero(), ROOT / "assets/screendive-hero.png")
    write_png(og_card(), ROOT / "docs/og.png")
    write_ico(ROOT / "assets/screendive.ico")
    write_icns(ROOT / "app/Resources/AppIcon.icns")
    if args.preview:
        write_png(app_icon(512), ROOT / "assets/screendive-icon.png")


if __name__ == "__main__":
    main()
