#!/usr/bin/env python3
"""Generate the Android launcher icons and splash screens from the official logo.

Usage: python3 scripts/generate-android-assets.py
Requires Pillow. Run after `npx cap add android`.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "public" / "brand" / "bd-studios-official.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
BACKGROUND = (23, 5, 47)

LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FOREGROUND_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}


def circular_logo(size: int, supersample: int = 4) -> Image.Image:
    """Return the logo cropped to a circle, so its black corners never show."""
    big = size * supersample
    logo = Image.open(LOGO).convert("RGBA").resize((big, big), Image.LANCZOS)
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
    logo.putalpha(mask)
    return logo.resize((size, size), Image.LANCZOS)


def legacy_icon(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), BACKGROUND + (255,))
    canvas.alpha_composite(circular_logo(size))
    return canvas


def adaptive_foreground(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = round(size * 0.66)
    offset = (size - inner) // 2
    canvas.alpha_composite(circular_logo(inner), (offset, offset))
    return canvas


def splash(width: int, height: int) -> Image.Image:
    canvas = Image.new("RGB", (width, height), BACKGROUND)
    logo_size = round(min(width, height) * 0.36)
    logo = circular_logo(logo_size)
    canvas.paste(logo, ((width - logo_size) // 2, (height - logo_size) // 2), logo)
    return canvas


def main() -> None:
    for density, size in LEGACY_SIZES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        icon = legacy_icon(size)
        icon.save(folder / "ic_launcher.png")
        icon.save(folder / "ic_launcher_round.png")

    for density, size in FOREGROUND_SIZES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        adaptive_foreground(size).save(folder / "ic_launcher_foreground.png")

    for path in RES.glob("drawable*/splash.png"):
        with Image.open(path) as current:
            width, height = current.size
        splash(width, height).save(path)
        print(f"splash {path.relative_to(RES)} -> {width}x{height}")

    print("Android launcher icons and splash screens regenerated.")


if __name__ == "__main__":
    main()
