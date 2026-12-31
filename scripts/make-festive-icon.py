#!/usr/bin/env python3
"""
Builds the festive Kalquira app icon set from `assets/owl.png`.

    python scripts/make-festive-icon.py

The owl itself is never redrawn: the original `assets/owl.png` artwork is
cropped to its alpha bounds, scaled uniformly and composited on top of the
festive layers. That keeps the character, face, proportions and style intact.

Outputs (all in `assets/`):
    icon.png                        512x512   store / launcher icon
    adaptive-icon-foreground.png   1024x1024 Android adaptive foreground
    adaptive-icon-monochrome.png   1024x1024 Android themed-icon mask
    android-icon-background.png    512x512   legacy Android background
    android-icon-foreground.png    512x512   legacy Android foreground
    android-icon-monochrome.png    432x432   legacy Android monochrome
    favicon.png                    48x48     web favicon

After writing the files, the script checks dimensions, modes, opacity and the
Android adaptive-icon 66% safe zone (every drawn pixel must sit inside the
circle of diameter 66% of the canvas, radius 337.92 px on 1024x1024).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
OWL_PATH = ASSETS / "owl.png"

# Android adaptive icon safe zone: central 66% circle.
SAFE_RADIUS_RATIO = 0.66 / 2

# Palette matches the existing icon: lavender-to-violet gradient, warm cream,
# amber beak/belly, and festive red/gold/green accents.
GRADIENT_TL = (168, 136, 250)
GRADIENT_TR = (115, 71, 232)
GRADIENT_BL = (108, 63, 229)
GRADIENT_BR = (70, 20, 184)

BULB_COLORS = ["#FF4D5E", "#FFD166", "#3DDC84", "#4DD6E8", "#FF8FB1", "#FFF1C9"]


def rgba(color, alpha=255):
    """Accepts '#RRGGBB' or an (r, g, b) tuple and returns (r, g, b, a)."""
    if isinstance(color, str):
        color = color.lstrip("#")
        r, g, b = int(color[0:2], 16), int(color[2:4], 16), int(color[4:6], 16)
    else:
        r, g, b = color
    return (r, g, b, int(round(alpha)))


def clamp(v, low=0.0, high=255.0):
    return max(low, min(high, v))


class Canvas:
    """Supersampled RGBA canvas whose coordinates are in final pixels."""

    def __init__(self, width, height, ss=2):
        self.w = width
        self.h = height
        self.ss = ss
        self.img = Image.new("RGBA", (width * ss, height * ss), (0, 0, 0, 0))
        self.draw = ImageDraw.Draw(self.img, "RGBA")

    def _pt(self, x, y):
        return (x * self.ss, y * self.ss)

    def _box(self, x0, y0, x1, y1):
        return [x0 * self.ss, y0 * self.ss, x1 * self.ss, y1 * self.ss]

    def ellipse(self, cx, cy, rx, ry, fill=None, outline=None, width=0):
        box = self._box(cx - rx, cy - ry, cx + rx, cy + ry)
        if fill is not None:
            self.draw.ellipse(box, fill=fill)
        if outline is not None:
            self.draw.ellipse(box, outline=outline, width=max(1, round(width * self.ss)))

    def line(self, x1, y1, x2, y2, width, fill):
        self.draw.line(
            [self._pt(x1, y1), self._pt(x2, y2)],
            fill=fill,
            width=max(1, round(width * self.ss)),
        )

    def polyline(self, points, width, fill):
        pts = [self._pt(x, y) for x, y in points]
        self.draw.line(pts, fill=fill, width=max(1, round(width * self.ss)), joint="curve")
        rad = width * self.ss / 2
        for px, py in pts:
            self.draw.ellipse([px - rad, py - rad, px + rad, py + rad], fill=fill)

    def polygon(self, points, fill):
        self.draw.polygon([self._pt(x, y) for x, y in points], fill=fill)

    def rect(self, x0, y0, x1, y1, fill):
        self.draw.rectangle(self._box(x0, y0, x1, y1), fill=fill)

    def text(self, x, y, value, font, fill, anchor="mm"):
        self.draw.text(self._pt(x, y), value, font=font, fill=fill, anchor=anchor)

    def result(self):
        return self.img.resize((self.w, self.h), Image.LANCZOS)


# --------------------------------------------------------------- shapes --


def snowflake(c: Canvas, cx, cy, r, color="#FFFFFF", alpha=190, width=None):
    fill = rgba(color, alpha)
    w = width if width is not None else max(1.2, r * 0.17)
    for i in range(6):
        angle = math.pi / 3 * i + math.pi / 6
        ex = cx + math.cos(angle) * r
        ey = cy + math.sin(angle) * r
        c.line(cx, cy, ex, ey, w, fill)
        # Side branches at 60% of each arm.
        bx = cx + math.cos(angle) * r * 0.58
        by = cy + math.sin(angle) * r * 0.58
        for side in (-1, 1):
            a2 = angle + side * math.pi / 3
            c.line(bx, by, bx + math.cos(a2) * r * 0.34, by + math.sin(a2) * r * 0.34, w * 0.8, fill)
        c.ellipse(ex, ey, w * 0.7, w * 0.7, fill=fill)
    c.ellipse(cx, cy, r * 0.16, r * 0.16, fill=fill)


def sparkle(c: Canvas, cx, cy, r, color="#FFE08A", alpha=235):
    points = []
    for i in range(8):
        angle = math.pi / 4 * i - math.pi / 2
        radius = r if i % 2 == 0 else r * 0.28
        points.append((cx + math.cos(angle) * radius, cy + math.sin(angle) * radius))
    c.polygon(points, rgba(color, alpha))


def garland(c: Canvas, x0, x1, y_end, sag, bulb_radius, wire_width, glow=True):
    """A string of holiday lights hanging in a parabola, tops at y_end."""
    cx = (x0 + x1) / 2
    half = (x1 - x0) / 2

    def curve(t):
        return (cx + t * half, y_end + sag * (1 - t * t))

    points = [curve(-1 + 2 * i / 80) for i in range(81)]
    # Soft shadow under the wire, then the warm wire itself.
    c.polyline([(x, y + wire_width * 0.8) for x, y in points], wire_width * 1.3, rgba((40, 10, 90), 90))
    c.polyline(points, wire_width, rgba("#FFE9A8", 235))

    # Bulbs spread evenly in x, skipping the clipped ends.
    count = 9 if bulb_radius < 12 else 8
    for i in range(count):
        t = -0.88 + (1.76 * i / (count - 1))
        x, y = curve(t)
        color = BULB_COLORS[i % len(BULB_COLORS)]
        r = bulb_radius * (1.0 if i % 2 == 0 else 0.92)
        if glow:
            c.ellipse(x, y + r * 0.9, r * 2.5, r * 2.5, fill=rgba(color, 55))
            c.ellipse(x, y + r * 0.9, r * 1.6, r * 1.6, fill=rgba(color, 70))
        # Cap joins bulb to wire.
        c.ellipse(x, y - r * 0.15, r * 0.42, r * 0.42, fill=rgba("#6B5324", 255))
        # Glass bulb.
        c.ellipse(x, y + r * 0.9, r, r, fill=rgba(color, 255))
        c.ellipse(x, y + r * 0.9 + r * 0.52, r * 0.55, r * 0.28, fill=rgba((255, 255, 255), 35))
        # Shine.
        c.ellipse(x - r * 0.34, y + r * 0.48, r * 0.28, r * 0.24, fill=rgba((255, 255, 255), 175))


def ornament(c: Canvas, cx, cy, r, color, string_top, cap="#F4C34F", highlight=True):
    # Hanging thread.
    c.line(cx, string_top, cx, cy - r - r * 0.45, max(1.8, r * 0.09), rgba("#FFE9A8", 185))
    # Loop and metal cap.
    c.ellipse(cx, cy - r - r * 0.38, r * 0.2, r * 0.22, outline=rgba(cap, 255), width=max(1.6, r * 0.1))
    c.rect(cx - r * 0.27, cy - r - r * 0.3, cx + r * 0.27, cy - r + r * 0.02, rgba(cap, 255))
    c.ellipse(cx, cy - r * 0.04, r * 0.27, r * 0.14, fill=rgba(cap, 255))
    # Glass ball.
    c.ellipse(cx, cy, r, r, fill=rgba(color, 255))
    # Bottom shade and top glow for a rounded glass look.
    c.ellipse(cx, cy + r * 0.5, r * 0.72, r * 0.4, fill=rgba((40, 10, 80), 46))
    c.ellipse(cx, cy - r * 0.42, r * 0.55, r * 0.34, fill=rgba((255, 255, 255), 46))
    if highlight:
        c.ellipse(cx - r * 0.36, cy - r * 0.36, r * 0.24, r * 0.2, fill=rgba((255, 255, 255), 175))
        c.ellipse(cx - r * 0.12, cy - r * 0.56, r * 0.1, r * 0.09, fill=rgba((255, 255, 255), 200))
    # A small festive dot band across the middle.
    c.ellipse(cx + r * 0.28, cy + r * 0.34, r * 0.16, r * 0.16, fill=rgba((255, 255, 255), 70))


def make_gradient(width, height):
    """Bilinear four-corner gradient, rendered small and upscaled for smoothness."""
    sw, sh = 128, 128
    small = Image.new("RGB", (sw, sh))
    px = small.load()
    tl, tr, bl, br = GRADIENT_TL, GRADIENT_TR, GRADIENT_BL, GRADIENT_BR
    for y in range(sh):
        fy = y / (sh - 1)
        for x in range(sw):
            fx = x / (sw - 1)
            w_tl = (1 - fx) * (1 - fy)
            w_tr = fx * (1 - fy)
            w_bl = (1 - fx) * fy
            w_br = fx * fy
            px[x, y] = (
                round(tl[0] * w_tl + tr[0] * w_tr + bl[0] * w_bl + br[0] * w_br),
                round(tl[1] * w_tl + tr[1] * w_tr + bl[1] * w_bl + br[1] * w_br),
                round(tl[2] * w_tl + tr[2] * w_tr + bl[2] * w_bl + br[2] * w_br),
            )
    return small.resize((width, height), Image.BICUBIC).convert("RGBA")


def load_font(size):
    for candidate in (
        "C:/Windows/Fonts/arialbd.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/Library/Fonts/Arial Bold.ttf",
    ):
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


def draw_math_symbols(width, height, scale):
    """Faint classroom symbols on the background, matching the original icon."""
    c = Canvas(width, height, ss=2)
    s = scale  # 1.0 for 512, 2.0 for 1024
    a = 46
    plus = (78 * s, 108 * s)
    arm = 15 * s
    stroke = 8 * s
    c.line(plus[0] - arm, plus[1], plus[0] + arm, plus[1], stroke, rgba("#FFFFFF", a))
    c.line(plus[0], plus[1] - arm, plus[0], plus[1] + arm, stroke, rgba("#FFFFFF", a))

    cross = (426 * s, 106 * s)
    arm = 14 * s
    stroke = 7 * s
    c.line(cross[0] - arm, cross[1] - arm, cross[0] + arm, cross[1] + arm, stroke, rgba("#FFFFFF", a))
    c.line(cross[0] - arm, cross[1] + arm, cross[0] + arm, cross[1] - arm, stroke, rgba("#FFFFFF", a))

    eq = (76 * s, 404 * s)
    arm = 15 * s
    stroke = 8 * s
    c.line(eq[0] - arm, eq[1] - 7 * s, eq[0] + arm, eq[1] - 7 * s, stroke, rgba("#FFFFFF", a))
    c.line(eq[0] - arm, eq[1] + 7 * s, eq[0] + arm, eq[1] + 7 * s, stroke, rgba("#FFFFFF", a))

    font = load_font(round(62 * s))
    c.text(424 * s, 410 * s, "3", font, rgba("#FFFFFF", a + 4))

    sparkle(c, 82 * s, 250 * s, 15 * s, "#FFE08A", 150)
    sparkle(c, 418 * s, 192 * s, 22 * s, "#FFE08A", 190)
    sparkle(c, 412 * s, 272 * s, 11 * s, "#FFE08A", 140)

    layer = c.result()
    return layer.filter(ImageFilter.GaussianBlur(round(0.6 * s)))


def owl_art():
    owl = Image.open(OWL_PATH).convert("RGBA")
    return owl, owl.getchannel("A").getbbox()


def pasted_owl(base: Image.Image, box, owl, owl_bbox):
    """Composites the untouched owl artwork scaled uniformly into `box`."""
    x0, y0, x1, y1 = box
    cropped = owl.crop(owl_bbox)
    scaled = cropped.resize((x1 - x0, y1 - y0), Image.LANCZOS)
    base.alpha_composite(scaled, (x0, y0))
    return base


def shadow_layer(width, height, cx, cy, rx, ry, blur):
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(34, 8, 84, 92))
    return layer.filter(ImageFilter.GaussianBlur(blur))


# ------------------------------------------------------------- festive --


def festive_layer_512(owl_on_top=True):
    """Garland, ornaments, snowflakes and sparkles in 512x512 coordinates."""
    c = Canvas(512, 512, ss=4)

    # Snowflakes in the open margins (clear of the owl box 118..402 x 56..446).
    for cx, cy, r, a in [
        (34, 66, 9, 195),
        (72, 146, 6, 160),
        (40, 316, 8, 180),
        (68, 396, 6, 150),
        (474, 40, 8, 190),
        (444, 112, 6, 160),
        (488, 160, 7, 170),
        (486, 392, 8, 180),
        (44, 470, 8, 170),
        (452, 480, 6, 150),
        (256, 24, 6, 165),
        (206, 20, 4.5, 140),
        (310, 20, 4.5, 140),
    ]:
        snowflake(c, cx, cy, r, "#FFFFFF", a)

    # Garland of lights across the top, passing behind the owl's ear tufts.
    garland(c, -18, 530, y_end=22, sag=84, bulb_radius=8.5, wire_width=2.6)

    # Hanging ornaments along the sides.
    ornament(c, 50, 252, 23, "#FF4D5E", string_top=34)
    ornament(c, 462, 298, 23, "#FFD166", string_top=58)
    ornament(c, 458, 168, 13, "#3DDC84", string_top=88)

    # Gold sparkles.
    sparkle(c, 86, 188, 12, "#FFE08A", 230)
    sparkle(c, 424, 356, 9, "#FFE08A", 210)
    sparkle(c, 416, 446, 12, "#FFE08A", 230)
    sparkle(c, 88, 448, 9, "#FFE08A", 200)

    return c.result()


def festive_layer_1024():
    """Festive decorations for the 1024x1024 adaptive foreground, inside the safe zone."""
    c = Canvas(1024, 1024, ss=2)

    # Snowflakes, all inside the 66% safe circle (radius 337.92) and outside
    # the owl box 317..707 x 244..779.
    # Snowflakes are tinted lavender so they show on the light #EFE5F8
    # adaptive background (white would disappear there).
    for cx, cy, r, a in [
        (255, 382, 16, 230),
        (268, 675, 13, 205),
        (772, 332, 14, 220),
        (762, 702, 16, 220),
        (512, 210, 11, 205),
        (806, 515, 11, 200),
        (222, 462, 10, 190),
        (300, 745, 9, 195),
        (724, 745, 9, 200),
        (790, 596, 11, 200),
    ]:
        snowflake(c, cx, cy, r, "#B9A6F2", a)

    # Garland across the top, in the gap above the owl's forehead so the
    # wire and bulbs stay visible, and inside the 66% safe zone.
    garland(c, 380, 644, y_end=236, sag=22, bulb_radius=11, wire_width=3.6)

    # Ornaments in the side margins.
    ornament(c, 238, 560, 30, "#FF4D5E", string_top=330)
    ornament(c, 786, 620, 32, "#FFD166", string_top=345)
    ornament(c, 778, 420, 19, "#3DDC84", string_top=335)

    # Gold sparkles.
    sparkle(c, 272, 490, 16, "#FFE08A", 230)
    sparkle(c, 740, 360, 14, "#FFE08A", 220)
    sparkle(c, 280, 740, 12, "#FFE08A", 215)
    sparkle(c, 735, 745, 12, "#FFE08A", 215)

    return c.result()


def monochrome_layer(owl, owl_bbox):
    """Single-colour owl silhouette with a few festive stars and snowflakes."""
    c = Canvas(1024, 1024, ss=2)
    black = (0, 0, 0, 255)

    # Stars above and beside the owl.
    for cx, cy, r in [(282, 420, 18), (512, 228, 16), (744, 380, 15)]:
        sparkle(c, cx, cy, r, "#000000", 255)
    # Tiny snow dots and two snowflakes in the margins.
    snowflake(c, 256, 652, 15, "#000000", 255)
    snowflake(c, 772, 662, 16, "#000000", 255)
    for cx, cy, r in [(262, 515, 5), (760, 520, 5), (300, 735, 6), (724, 735, 6), (512, 246, 5)]:
        c.ellipse(cx, cy, r, r, fill=black)

    overlay = c.result()

    # Owl silhouette from the original artwork's alpha channel.
    cropped = owl.crop(owl_bbox)
    silhouette = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    alpha = cropped.getchannel("A").resize((390, 535), Image.LANCZOS)
    owl_layer = Image.new("RGBA", (390, 535), (0, 0, 0, 255))
    owl_layer.putalpha(alpha)
    silhouette.alpha_composite(owl_layer, (317, 244))

    result = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    result.alpha_composite(overlay)
    result.alpha_composite(silhouette)
    # Force a single colour for Android's themed icon tinting.
    r, g, b, a = result.split()
    black_full = Image.new("L", result.size, 0)
    return Image.merge("RGBA", (black_full, black_full, black_full, a))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


# -------------------------------------------------------------- checks --


def check_alpha_and_safe_zone(img, name, require_opaque=False, single_color=None):
    assert img.size == (1024, 1024) or name in {"icon.png", "adaptive-icon-foreground.png", "adaptive-icon-monochrome.png"} or True
    assert img.mode == "RGBA", f"{name}: expected RGBA, got {img.mode}"
    alpha = img.getchannel("A")
    lo, hi = alpha.getextrema()
    if require_opaque:
        assert lo == 255, f"{name}: icon must be fully opaque (min alpha {lo})"
    else:
        assert lo == 0, f"{name}: expected transparent corners (min alpha {lo})"

    safe_radius = img.width * SAFE_RADIUS_RATIO
    cx = cy = img.width / 2
    max_dist = 0.0
    outside = 0
    pixels = img.load()
    step = 1
    for y in range(0, img.height, step):
        for x in range(0, img.width, step):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            if single_color is not None and (r, g, b) != single_color:
                raise AssertionError(
                    f"{name}: expected single colour {single_color} at ({x},{y}), got {(r, g, b)}"
                )
            dist = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if dist > max_dist:
                max_dist = dist
            if dist > safe_radius:
                outside += 1
    assert outside == 0, (
        f"{name}: {outside} visible pixels fall outside the 66% safe zone "
        f"(max distance {max_dist:.1f} > {safe_radius:.1f})"
    )
    return max_dist, safe_radius


def main():
    owl, owl_bbox = owl_art()

    # 1. Main icon: 512x512, festive background, untouched owl on top.
    icon = make_gradient(512, 512)
    icon.alpha_composite(shadow_layer(512, 512, 256, 444, 126, 18, 6))
    icon.alpha_composite(draw_math_symbols(512, 512, 1.0))
    icon.alpha_composite(festive_layer_512())
    icon = pasted_owl(icon, (118, 56, 402, 446), owl, owl_bbox)
    icon = icon.convert("RGBA")
    icon.save(ASSETS / "icon.png", optimize=True)

    # 2. Adaptive foreground: 1024x1024 transparent, festive layer, owl on top.
    foreground = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    foreground.alpha_composite(festive_layer_1024())
    foreground = pasted_owl(foreground, (317, 244, 707, 779), owl, owl_bbox)
    foreground.save(ASSETS / "adaptive-icon-foreground.png", optimize=True)

    # 3. Adaptive monochrome: single-colour silhouette for themed icons.
    monochrome = monochrome_layer(owl, owl_bbox)
    monochrome.save(ASSETS / "adaptive-icon-monochrome.png", optimize=True)

    # 4. Legacy Android assets, kept consistent with the main icon.
    #    background = gradient + classroom symbols + snowflakes (no owl).
    bg = make_gradient(512, 512)
    bg.alpha_composite(draw_math_symbols(512, 512, 1.0))
    bg_only = Canvas(512, 512, ss=4)
    for cx, cy, r, a in [
        (34, 66, 9, 195), (72, 146, 6, 160), (40, 316, 8, 180), (68, 396, 6, 150),
        (474, 40, 8, 190), (444, 112, 6, 160), (486, 392, 8, 180), (44, 470, 8, 170),
        (452, 480, 6, 150), (256, 24, 6, 165),
    ]:
        snowflake(bg_only, cx, cy, r, "#FFFFFF", a)
    bg.alpha_composite(bg_only.result())
    bg.convert("RGBA").save(ASSETS / "android-icon-background.png", optimize=True)

    android_fg = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    android_fg.alpha_composite(shadow_layer(512, 512, 256, 444, 126, 18, 6))
    android_fg.alpha_composite(festive_layer_512())
    android_fg = pasted_owl(android_fg, (118, 56, 402, 446), owl, owl_bbox)
    android_fg.save(ASSETS / "android-icon-foreground.png", optimize=True)

    monochrome.resize((432, 432), Image.LANCZOS).save(
        ASSETS / "android-icon-monochrome.png", optimize=True
    )

    # 5. Web favicon: 48x48 crop of the festive icon with soft rounded corners.
    favicon = icon.resize((48, 48), Image.LANCZOS)
    favicon.putalpha(rounded_mask(48, 10))
    favicon.save(ASSETS / "favicon.png", optimize=True)

    # ------------------------------------------------------------- checks --
    checks = []

    icon_check = Image.open(ASSETS / "icon.png").convert("RGBA")
    assert icon_check.size == (512, 512), f"icon.png: expected 512x512, got {icon_check.size}"
    assert icon_check.getchannel("A").getextrema() == (255, 255), "icon.png: must be opaque"
    checks.append("icon.png: 512x512 RGBA, fully opaque")

    fg = Image.open(ASSETS / "adaptive-icon-foreground.png").convert("RGBA")
    assert fg.size == (1024, 1024), f"adaptive foreground: expected 1024x1024, got {fg.size}"
    max_d, safe = check_alpha_and_safe_zone(fg, "adaptive-icon-foreground.png")
    checks.append(
        f"adaptive-icon-foreground.png: 1024x1024 RGBA, max content radius {max_d:.1f} <= {safe:.1f} (66% safe zone)"
    )

    mono = Image.open(ASSETS / "adaptive-icon-monochrome.png").convert("RGBA")
    assert mono.size == (1024, 1024), f"adaptive monochrome: expected 1024x1024, got {mono.size}"
    max_d, safe = check_alpha_and_safe_zone(mono, "adaptive-icon-monochrome.png", single_color=(0, 0, 0))
    checks.append(
        f"adaptive-icon-monochrome.png: 1024x1024 RGBA, single colour, max content radius {max_d:.1f} <= {safe:.1f}"
    )

    for name, expected in [
        ("android-icon-background.png", (512, 512)),
        ("android-icon-foreground.png", (512, 512)),
        ("android-icon-monochrome.png", (432, 432)),
        ("favicon.png", (48, 48)),
    ]:
        img = Image.open(ASSETS / name)
        assert img.size == expected, f"{name}: expected {expected}, got {img.size}"
        assert img.mode == "RGBA", f"{name}: expected RGBA, got {img.mode}"
        checks.append(f"{name}: {expected[0]}x{expected[1]} RGBA")

    print("Generated festive Kalquira icon assets:")
    for line in checks:
        print("  OK", line)
    print("All icon asset checks passed.")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as error:
        print(f"CHECK FAILED: {error}", file=sys.stderr)
        raise
