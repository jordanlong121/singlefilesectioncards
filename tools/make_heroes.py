"""Compose README hero banners: dark rounded panel, big headline left, screenshot right.

The calendar banner uses screenshots/calendar-full.png, staged from tools/calendar-hero-note.md:
  NOTE="tools/calendar-hero-note.md" node tools/preview-harness.mjs <outdir>   # then headless
  chrome --headless=new --screenshot=calendar-full.png --window-size=1280,760 <outdir>/calendar.html
(Copy the note as "Daily Notes 2026.md" first so the tab wears that name.)
"""
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

# `python3 tools/make_heroes.py hero-flashcards.png` rebuilds just the named banners.
ONLY = set(sys.argv[1:])

FONTS = "/mnt/c/Windows/Fonts"
BOLD = f"{FONTS}/segoeuib.ttf"
REG = f"{FONTS}/segoeui.ttf"
SHOTS = "/home/jlong/obsidian-plugins/single-file-section-cards/screenshots"

W, H = 2000, 640
PANEL_BG = (14, 14, 17, 255)
WHITE = (245, 245, 247, 255)
GRAY = (146, 152, 160, 255)

HEAD = ImageFont.truetype(BOLD, 78)
SUB = ImageFont.truetype(REG, 36)


def rounded(img, radius):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1], radius, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def banner(shot_name, lines, subtitle, out_name):
    if ONLY and out_name not in ONLY:
        return
    panel = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(panel)
    draw.rounded_rectangle([0, 0, W - 1, H - 1], 40, fill=PANEL_BG)

    # Screenshot: fit right side, rounded, thin border, soft shadow.
    shot = Image.open(f"{SHOTS}/{shot_name}").convert("RGBA")
    sh = 540
    sw = round(shot.size[0] * sh / shot.size[1])
    shot = rounded(shot.resize((sw, sh), Image.LANCZOS), 18)
    sx, sy = W - sw - 52, (H - sh) // 2

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([sx - 8, sy + 4, sx + sw + 8, sy + sh + 16], 24, fill=(0, 0, 0, 160))
    panel.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
    panel.alpha_composite(shot, (sx, sy))
    ImageDraw.Draw(panel).rounded_rectangle([sx, sy, sx + sw - 1, sy + sh - 1], 18, outline=(58, 58, 64, 255), width=2)

    # Headline: list of lines, each a list of (text, color) segments.
    line_h = 96
    block_h = len(lines) * line_h + 28 + 48
    y = (H - block_h) // 2
    x0 = 96
    d = ImageDraw.Draw(panel)
    for segs in lines:
        x = x0
        for text, color in segs:
            d.text((x, y), text, font=HEAD, fill=color)
            x += d.textlength(text, font=HEAD)
        y += line_h
    y += 28
    d.text((x0, y), subtitle, font=SUB, fill=GRAY)

    panel.save(f"{SHOTS}/{out_name}")
    print(out_name, panel.size)


YELLOW = (247, 207, 107, 255)
PINK = (239, 127, 174, 255)
BLUE = (108, 184, 255, 255)
PURPLE = (177, 140, 255, 255)
TEAL = (95, 212, 196, 255)
GREEN = (158, 219, 106, 255)
CORAL = (242, 131, 107, 255)
ORANGE = (255, 176, 92, 255)

banner(
    "grid.png",
    [
        [("The best of", WHITE)],
        [("sticky notes", YELLOW)],
        [("and ", WHITE), ("daily notes", PINK), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "One card per heading — edit everything in place.",
    "hero-cards.png",
)

banner(
    "custom.png",
    [
        [("The best of", WHITE)],
        [("brainstorming", TEAL)],
        [("and ", WHITE), ("kanban", PURPLE), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "Drag, place, and resize sections on a canvas.",
    "hero-canvas.png",
)

banner(
    "calendar-full.png",
    [
        [("The best of", WHITE)],
        [("a journal", GREEN)],
        [("and ", WHITE), ("a calendar", CORAL), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "Your days on a monthly grid, today highlighted.",
    "hero-calendar.png",
)

# The images banner uses screenshots/images-full.png, staged with real photos:
#   BG=bg-aurora IMAGES="a.jpg,b.jpg,…" node tools/preview-harness.mjs <outdir>   # then headless
#   chrome --headless=new --screenshot=images-full.png --window-size=1280,760 <outdir>/images.html
banner(
    "images-full.png",
    [
        [("The best of", WHITE)],
        [("an idea board", BLUE)],
        [("and ", WHITE), ("your notes", PINK), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "The note's images, arranged freely on a canvas.",
    "hero-images.png",
)

# The day-planner banner shows the Calendar's Week range (screenshots/calendar-week.png, a harness
# shot). The Day Planner layout's own shot, screenshots/planner-full.png, is staged from tools/planner-hero-note.md
# (copied in as "Daily Notes 2026.md"):
#   NOTE=<outdir>/Daily\ Notes\ 2026.md LEVEL=3 TODAY=2026-08-06 ROLO_ACTIVE=2026-08-06 node tools/preview-harness.mjs <outdir>
#   chrome --headless=new --screenshot=planner-full.png --window-size=1280,760 <outdir>/planner.html
banner(
    "calendar-week.png",
    [
        [("The best of", WHITE)],
        [("a day planner", ORANGE)],
        [("and ", WHITE), ("your notes", BLUE), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "Your week at a glance, every day a card you can edit.",
    "hero-planner.png",
)

# The flash-card banner uses screenshots/flashcards-full.png, staged from tools/flashcards-hero-note.md
# (copied in as "Study Deck.md") with a few cards shown flipped:
#   NOTE=<outdir>/Study\ Deck.md SORT=doc FLIPPED="mitochondrion,Ohm,gato,Krebs" node tools/preview-harness.mjs <outdir>
#   chrome --headless=new --screenshot=flashcards-full.png --window-size=1280,760 <outdir>/grid.html
banner(
    "flashcards-full.png",
    [
        [("The best of", WHITE)],
        [("flash cards", ORANGE)],
        [("and ", WHITE), ("a study guide", BLUE), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "A question on the front, the answer on the back — flip a card.",
    "hero-flashcards.png",
)

# The novel banner uses screenshots/novel-full.png, a live shot of tools/novel-hero-note.md
# in Grid Aligned with the Divider view on:
#   ONLY=novel-full node tools/live-screenshots.mjs
banner(
    "novel-full.png",
    [
        [("The best of", WHITE)],
        [("an outline", TEAL)],
        [("and ", WHITE), ("a manuscript", YELLOW), (".", WHITE)],
        [("One file, no complexity.", WHITE)],
    ],
    "Parts and chapters as dividers, scenes as cards.",
    "hero-novel.png",
)

# The embeds banner uses screenshots/embeds-full.png, a live shot of the notes in
# tools/embed-shot/ (a project note holding two embeds):
#   HERO=1 node tools/embed-screenshot.mjs
banner(
    "embeds-full.png",
    [
        [("The best of", WHITE)],
        [("a project page", BLUE)],
        [("and ", WHITE), ("your notes", GREEN), (".", WHITE)],
        [("Many notes, one view.", WHITE)],
    ],
    "Cards from other notes, live — by tag, task or date.",
    "hero-embeds.png",
)
