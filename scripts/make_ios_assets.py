"""Draws the iOS app icon and launch screen into assets/ios/ (needs fonttools, brotli, Pillow, google-chrome).

The artwork is the game's own theme (src/theme/BubbleTitle.tsx and CardBack.tsx, blue table) written out
as standalone SVG with the lettering converted to outlines, then rasterised with headless Chrome.

Run: python3 scripts/make_ios_assets.py
"""
import json
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "assets" / "ios"
FONT = TTFont(ROOT / "src/theme/fonts/fredoka-latin-700-normal.woff2")

# the blue theme of src/theme/tokens.css
T = dict(
    table="#2f5fae", table_hi="#4a7fd0", table_lo="#173b7c", deco="rgba(255,255,255,0.07)",
    logo="#6cb8f2", logo_hi="#d6efff", logo_lo="#2f7fd6", logo_outline="#0f2a5c", logo_rim="#5b8fd6",
    star="#ffc531", star_hi="#fff0a8", star_ink="#0f2a5c",
)

HOOK = "M-17,-18 C-17,-37 17,-37 17,-17 C17,-3 0,-4 0,11"
DOT = "M0,32 h0.01"


def star(x, y, r, rotate=0):
    pr = r * 0.8
    pts = " ".join(
        f"{(pr if i % 2 == 0 else pr * 0.52) * math.cos(math.pi / 5 * i - math.pi / 2):.2f},"
        f"{(pr if i % 2 == 0 else pr * 0.52) * math.sin(math.pi / 5 * i - math.pi / 2):.2f}"
        for i in range(10)
    )
    return (
        f'<g transform="translate({x} {y}) rotate({rotate})" stroke-linejoin="round">'
        f'<polygon points="{pts}" fill="{T["star_ink"]}" stroke="{T["star_ink"]}" stroke-width="{r * 0.62}"/>'
        f'<polygon points="{pts}" fill="{T["star"]}" stroke="{T["star"]}" stroke-width="{r * 0.26}"/>'
        f'<ellipse cx="{-r * 0.2}" cy="{-r * 0.24}" rx="{r * 0.2}" ry="{r * 0.11}" transform="rotate(-35)" fill="{T["star_hi"]}" opacity="0.9"/>'
        "</g>"
    )


def question(x, y, scale=1.0, rotate=0, gradient="qfill", rim=None):
    both = f"{HOOK} {DOT}"
    return (
        f'<g transform="translate({x} {y}) rotate({rotate}) scale({scale})" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        f'<path d="{both}" stroke="{rim or T["logo_rim"]}" stroke-width="32"/>'
        f'<path d="{both}" stroke="{T["logo_outline"]}" stroke-width="26"/>'
        f'<path d="{both}" stroke="url(#{gradient})" stroke-width="17"/>'
        f'<path d="{HOOK}" stroke="#fff" stroke-width="4.5" opacity="0.9" pathLength="100" stroke-dasharray="34 100" stroke-dashoffset="-6" transform="translate(-2.5 -3)"/>'
        '<circle cx="-2.6" cy="29.4" r="2.6" fill="#fff" opacity="0.9"/>'
        "</g>"
    )


def fill_gradient(gid, y1=-42, y2=42):
    return (
        f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="0" y1="{y1}" x2="0" y2="{y2}">'
        f'<stop offset="0" stop-color="{T["logo_hi"]}"/><stop offset="0.5" stop-color="{T["logo"]}"/><stop offset="1" stop-color="{T["logo_lo"]}"/>'
        "</linearGradient>"
    )


def table(size, pattern_scale):
    """The table: the card back's radial gradient and its faint question mark pattern."""
    defs = (
        '<radialGradient id="bg" cx="0.5" cy="0.42" r="0.75">'
        f'<stop offset="0" stop-color="{T["table_hi"]}"/><stop offset="0.6" stop-color="{T["table"]}"/><stop offset="1" stop-color="{T["table_lo"]}"/>'
        "</radialGradient>"
        f'<pattern id="deco" width="17.25" height="20" patternUnits="userSpaceOnUse" patternTransform="scale({pattern_scale}) rotate(-12)">'
        f'<g fill="none" stroke="{T["deco"]}" stroke-width="1.5" stroke-linecap="round">'
        '<path d="M3,4.6 C3,2.2 7.4,2.2 7.4,4.7 C7.4,6.5 5.2,6.4 5.2,8.3 M5.2,11 h0.01"/>'
        '<path d="M11.6,14.6 C11.6,12.2 16,12.2 16,14.7 C16,16.5 13.8,16.4 13.8,18.3 M13.8,21 h0.01" transform="translate(0 -3)"/>'
        "</g></pattern>"
    )
    body = f'<rect width="{size}" height="{size}" fill="url(#bg)"/><rect width="{size}" height="{size}" fill="url(#deco)"/>'
    return defs, body


def outline(text, size):
    """The text as one SVG path centred on x=0 with its baseline on y=0, and its width."""
    glyphs, cmap, hmtx = FONT.getGlyphSet(), FONT.getBestCmap(), FONT["hmtx"]
    k = size / FONT["head"].unitsPerEm
    names = [cmap[ord(c)] for c in text]
    width = sum(hmtx[n][0] for n in names) * k
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}")
    x = -width / 2
    for n in names:
        glyphs[n].draw(TransformPen(pen, (k, 0, 0, -k, x, 0)))
        x += hmtx[n][0] * k
    return pen.getCommands(), width


def bubble_title(lines, scale):
    """BubbleTitle from src/theme/BubbleTitle.tsx. Returns (defs, body, (left, top, width, height))."""
    S = 100
    OUTLINE, RIM = 0.15 * S, 0.27 * S
    sizes = [S * s for s in scale]
    paths, widths = zip(*(outline(line, size) for line, size in zip(lines, sizes)))
    baselines, y = [], 0
    for i, size in enumerate(sizes):
        y += size * 0.76 if i == 0 else size * 0.98
        baselines.append(y)
    bottom = y + S * 0.24
    half = max(widths) / 2
    side, pad = S * 0.78, RIM / 2 + 4
    left, top = -half - side - pad, -pad - S * 0.16
    width, height = (half + side + pad) * 2, bottom + pad - top + S * 0.06
    mid = bottom / 2
    box = f'x="{left}" y="{top}" width="{width}" height="{height}"'

    def text(i, attrs, dx=0, dy=0):
        return f'<path d="{paths[i]}" transform="translate({dx} {baselines[i] + dy})" stroke-linejoin="round" {attrs}/>'

    defs, rims, faces = fill_gradient("tfill"), "", ""
    for i, s in enumerate(sizes):
        b = baselines[i]
        defs += fill_gradient(f"g{i}", b - s * 0.74, b + s * 0.06)
        defs += (
            f'<mask id="gloss{i}" maskUnits="userSpaceOnUse" {box}>'
            + text(i, f'fill="#fff" stroke="#000" stroke-width="{s * 0.075}"')
            + text(i, f'fill="#000" stroke="#000" stroke-width="{s * 0.02}"', s * 0.035, s * 0.085)
            + f'</mask><mask id="shade{i}" maskUnits="userSpaceOnUse" {box}>'
            + text(i, 'fill="#fff"')
            + text(i, f'fill="#000" stroke="#000" stroke-width="{s * 0.02}"', -s * 0.02, -s * 0.07)
            + "</mask>"
            f'<linearGradient id="fade{i}" gradientUnits="userSpaceOnUse" x1="0" y1="{b - s * 0.74}" x2="0" y2="{b}">'
            '<stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0.25"/>'
            "</linearGradient>"
        )
        rw = RIM * s / S
        rims += text(i, f'fill="rgba(0,0,0,0.28)" stroke="rgba(0,0,0,0.28)" stroke-width="{rw}"', 0, s * 0.06)
        rims += text(i, f'fill="{T["logo_rim"]}" stroke="{T["logo_rim"]}" stroke-width="{rw}"')
        faces += text(i, f'fill="{T["logo_outline"]}" stroke="{T["logo_outline"]}" stroke-width="{OUTLINE * s / S}"')
        faces += text(i, f'fill="url(#g{i})"')
        faces += text(i, f'fill="{T["logo_lo"]}" mask="url(#shade{i})" opacity="0.55"')
        faces += text(i, f'fill="url(#fade{i})" mask="url(#gloss{i})"')
    deco = (
        question(-half - S * 0.42, mid - S * 0.08, 0.78, -16, "tfill")
        + question(half + S * 0.42, mid - S * 0.08, 0.78, 16, "tfill")
        + star(-half - S * 0.06, -S * 0.05, S * 0.14, -12)
        + star(half * 0.18, -S * 0.1, S * 0.1, 8)
        + star(half + S * 0.1, -S * 0.02, S * 0.16, 14)
        + star(-half - S * 0.5, bottom - S * 0.1, S * 0.11, 10)
        + star(half + S * 0.52, bottom - S * 0.08, S * 0.12, -10)
    )
    return defs, rims + deco + faces, (left, top, width, height)


def svg(size, defs, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}"><defs>{defs}</defs>{body}</svg>\n'


def icon_svg():
    """One big bubble question mark with stars on the table. No lettering, so it reads at 40px."""
    size = 1024
    defs, body = table(size, 9)
    defs += fill_gradient("qfill")
    defs += '<radialGradient id="shadow"><stop offset="0.55" stop-color="#000" stop-opacity="0.22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
    body += '<ellipse cx="512" cy="560" rx="400" ry="430" fill="url(#shadow)"/>'
    body += question(512, 520, 7.4, -8, "qfill", rim="#ffffff")
    body += star(190, 235, 92, -14) + star(835, 300, 66, 12) + star(205, 800, 62, 12) + star(815, 790, 88, -10)
    return svg(size, defs, body)


LOGO_POINTS = 320  # width of the launch logo in points; the narrowest iPhone is 375


def logo_svg():
    """The home screen logo alone on a transparent background, for a launch screen that centres an image on a colour."""
    defs, body, (left, top, width, height) = bubble_title(["Aranda", "Guess Who?"], [0.82, 1])
    w, h = LOGO_POINTS * 3, round(LOGO_POINTS * 3 * height / width)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{left} {top} {width} {height}" width="{w}" height="{h}"><defs>{defs}</defs>{body}</svg>\n', (w, h)


def launch_svg():
    """The logo centred on the table, as one square. Shown aspect-fill it is cropped to the screen,
    so everything that matters sits inside the middle 1000px, which every iPhone and iPad keeps."""
    size, logo_width = 2732, 1000
    defs, body = table(size, 9)
    tdefs, tbody, (left, top, width, height) = bubble_title(["Aranda", "Guess Who?"], [0.82, 1])
    k = logo_width / width
    x, y = size / 2 - (left + width / 2) * k, size / 2 - (top + height / 2) * k
    return svg(size, defs + tdefs, body + f'<g transform="translate({x:.2f} {y:.2f}) scale({k:.4f})">{tbody}</g>')


def render(svg_path, png_path, width, height=None, alpha=False):
    """Rasterise with headless Chrome. Without `alpha` the result is flattened (iOS rejects icons with an alpha channel)."""
    height = height or width
    with tempfile.TemporaryDirectory() as tmp:
        shot = Path(tmp) / "shot.png"
        html = Path(tmp) / "page.html"
        html.write_text(f'<body style="margin:0;overflow:hidden;background:transparent"><img src="{svg_path.as_uri()}" width="{width}" height="{height}" style="display:block">')
        subprocess.run(
            ["google-chrome", "--headless=new", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1",
             "--default-background-color=00000000", f"--window-size={width},{height}", f"--screenshot={shot}", html.as_uri()],
            check=True, capture_output=True,
        )
        Image.open(shot).convert("RGBA" if alpha else "RGB").crop((0, 0, width, height)).save(png_path, optimize=True)


# every slot of a universal iOS icon set: (idiom, points, scale)
ICON_SLOTS = [
    ("iphone", 20, 2), ("iphone", 20, 3), ("iphone", 29, 2), ("iphone", 29, 3), ("iphone", 40, 2), ("iphone", 40, 3),
    ("iphone", 60, 2), ("iphone", 60, 3),
    ("ipad", 20, 1), ("ipad", 20, 2), ("ipad", 29, 1), ("ipad", 29, 2), ("ipad", 40, 1), ("ipad", 40, 2),
    ("ipad", 76, 1), ("ipad", 76, 2), ("ipad", 83.5, 2),
    ("ios-marketing", 1024, 1),
]


def main():
    src, launch = IOS / "src", IOS / "launch"
    for d in (src, launch):
        d.mkdir(parents=True, exist_ok=True)
    (src / "icon.svg").write_text(icon_svg())
    (src / "launch-screen.svg").write_text(launch_svg())
    logo, (w, h) = logo_svg()
    (src / "launch-logo.svg").write_text(logo)

    render(src / "icon.svg", IOS / "icon-1024.png", 1024)
    render(src / "launch-screen.svg", launch / "launch-screen.png", 2732)
    render(src / "launch-logo.svg", launch / "launch-logo@3x.png", w, h, alpha=True)
    big = Image.open(launch / "launch-logo@3x.png")
    for scale, name in ((2, "launch-logo@2x.png"), (1, "launch-logo.png")):
        big.resize((w * scale // 3, h * scale // 3), Image.LANCZOS).save(launch / name, optimize=True)

    iconset = IOS / "AppIcon.appiconset"
    shutil.rmtree(iconset, ignore_errors=True)
    iconset.mkdir()
    master, images = Image.open(IOS / "icon-1024.png"), []
    for idiom, points, scale in ICON_SLOTS:
        px = round(points * scale)
        name = f"AppIcon-{px}.png"
        if not (iconset / name).exists():
            master.resize((px, px), Image.LANCZOS).save(iconset / name, optimize=True)
        images.append({"idiom": idiom, "size": f"{points:g}x{points:g}", "scale": f"{scale}x", "filename": name})
    (iconset / "Contents.json").write_text(json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, indent=2) + "\n")


if __name__ == "__main__":
    main()
