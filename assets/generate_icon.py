from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
FRONTEND_ICON = ROOT / "frontend" / "src" / "app" / "icon.png"


def build_logo(size: int = 1024) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(size * 0.04)
    radius = int(size * 0.22)

    # Outer subtle border + matte obsidian body
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=(16, 16, 19, 255),
        outline=(52, 52, 58, 255),
        width=max(2, int(size * 0.012)),
    )

    # Inner recessed surface
    inner_pad = int(size * 0.085)
    draw.rounded_rectangle(
        [inner_pad, inner_pad, size - inner_pad, size - inner_pad],
        radius=int(radius * 0.78),
        fill=(22, 22, 26, 255),
        outline=(38, 38, 44, 255),
        width=max(1, int(size * 0.006)),
    )

    cx = size // 2
    ink = (244, 244, 245, 255)
    orange = (255, 77, 0, 255)

    # Top geometric T-bar
    bar_w = int(size * 0.48)
    bar_h = int(size * 0.082)
    bar_y = int(size * 0.25)
    draw.rounded_rectangle(
        [cx - bar_w // 2, bar_y, cx + bar_w // 2, bar_y + bar_h],
        radius=bar_h // 2,
        fill=ink,
    )

    # Central downward extraction stem + chevron
    stem_w = int(size * 0.095)
    stem_top = bar_y + bar_h + int(size * 0.03)
    stem_bot = int(size * 0.62)
    draw.rounded_rectangle(
        [cx - stem_w // 2, stem_top, cx + stem_w // 2, stem_bot],
        radius=stem_w // 3,
        fill=ink,
    )

    # Downward arrow head
    head_half_w = int(size * 0.175)
    head_top = int(size * 0.50)
    head_tip = int(size * 0.68)
    draw.polygon(
        [
            (cx - head_half_w, head_top),
            (cx + head_half_w, head_top),
            (cx, head_tip),
        ],
        fill=ink,
    )

    # Braun Signal Orange base bar + LED dot
    tray_w = int(size * 0.34)
    tray_h = int(size * 0.055)
    tray_y = int(size * 0.745)
    draw.rounded_rectangle(
        [cx - tray_w // 2, tray_y, cx + tray_w // 2, tray_y + tray_h],
        radius=tray_h // 2,
        fill=orange,
    )

    dot_r = int(size * 0.032)
    dot_x = int(size * 0.76)
    dot_y = int(size * 0.24)
    draw.ellipse(
        [dot_x - dot_r, dot_y - dot_r, dot_x + dot_r, dot_y + dot_r],
        fill=orange,
    )

    return img


def main() -> None:
    master = build_logo(1024)
    icon_512 = master.resize((512, 512), Image.Resampling.LANCZOS)
    icon_512.save(ASSETS / "icon.png")
    icon_512.save(FRONTEND_ICON)

    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    master.save(ASSETS / "app.ico", format="ICO", sizes=sizes)
    print("Generated:", ASSETS / "icon.png", ASSETS / "app.ico", FRONTEND_ICON)


if __name__ == "__main__":
    main()
