#!/usr/bin/env python3
"""Build the README screenshots and animated demo from two DSH screenshots.

Usage:
    python scripts/build-demo-assets.py \
        --workbench path/to/workbench.png \
        --workspace path/to/workspace.png \
        --out docs/assets

Both inputs must be full-window screenshots of DeepSeek Harness at 1680x998.
The script redacts the session title row in the left sidebar before writing
anything, then produces:
  - workbench.webp / workspace.webp  (static README screenshots)
  - demo.gif / demo.zh-CN.gif        (animated walkthroughs)
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


SOURCE_SIZE = (1680, 998)
SIDEBAR_BG = (27, 27, 27)
# Session title rows in the left sidebar of the captured 1680x998 frames. The
# two captures have different sidebar layouts, so each hides only its own
# conversation row and keeps the workspace rows visible.
WORKBENCH_SESSION_ROW = (8, 474, 290, 506)
WORKSPACE_SESSION_ROW = (8, 512, 290, 542)
GIF_WIDTH = 1100
CAPTION_HEIGHT = 74


def load_redacted(path: Path, rows: list[tuple[int, int, int, int]]) -> Image.Image:
    image = Image.open(path).convert("RGB")
    if image.size != SOURCE_SIZE:
        raise SystemExit(f"{path}: expected {SOURCE_SIZE[0]}x{SOURCE_SIZE[1]}, got {image.size[0]}x{image.size[1]}")
    draw = ImageDraw.Draw(image)
    for row in rows:
        draw.rectangle(row, fill=SIDEBAR_BG)
    return image


def font(size: int, bold: bool, chinese: bool) -> ImageFont.FreeTypeFont:
    candidates = (
        ["C:/Windows/Fonts/msyhbd.ttc", "C:/Windows/Fonts/msyh.ttc"]
        if chinese
        else ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/segoeui.ttf"]
    )
    for candidate in candidates:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    raise SystemExit("No suitable caption font found (Microsoft YaHei / Segoe UI).")


def highlight(image: Image.Image, box: tuple[int, int, int, int], color=(45, 212, 191)) -> Image.Image:
    result = image.copy()
    draw = ImageDraw.Draw(result)
    draw.rounded_rectangle(box, radius=10, outline=color, width=4)
    return result


def resize_for_gif(image: Image.Image) -> Image.Image:
    height = round(image.height * GIF_WIDTH / image.width)
    return image.resize((GIF_WIDTH, height), Image.Resampling.LANCZOS)


def caption_frame(
    image: Image.Image,
    step: str,
    caption: str,
    language: str,
    brand: str = "dsh-wsl-terminal",
) -> Image.Image:
    chinese = language == "zh-CN"
    shot = resize_for_gif(image)
    frame = Image.new("RGB", (GIF_WIDTH, shot.height + CAPTION_HEIGHT), (17, 24, 39))
    frame.paste(shot, (0, CAPTION_HEIGHT))
    draw = ImageDraw.Draw(frame)

    badge_font = font(21, True, False)
    caption_font = font(25, True, chinese)
    brand_font = font(17, False, False)

    badge = f"{step}/3"
    badge_w = int(draw.textlength(badge, font=badge_font)) + 26
    draw.rounded_rectangle((22, 21, 22 + badge_w, 53), radius=16, fill=(17, 94, 89))
    draw.text((22 + 13, 26), badge, font=badge_font, fill=(240, 253, 250))

    brand_w = int(draw.textlength(brand, font=brand_font))
    brand_x = GIF_WIDTH - 24 - brand_w
    draw.text((brand_x, 29), brand, font=brand_font, fill=(148, 163, 184))

    text_x = 22 + badge_w + 18
    available = brand_x - text_x - 22
    size = 25
    while size > 15 and draw.textlength(caption, font=caption_font) > available:
        size -= 1
        caption_font = font(size, True, chinese)
    draw.text((text_x, (CAPTION_HEIGHT - size) // 2 - 3), caption, font=caption_font, fill=(248, 250, 252))
    return frame


def build_frames(workbench: Image.Image, workspace: Image.Image, language: str) -> list[Image.Image]:
    if language == "zh-CN":
        captions = [
            "打开 WSL 终端，选择文件系统模式与根目录",
            "应用设置，DSH 自动切到 WSL · 工作区",
            "DSH 工作区与会话目录同步到 WSL 根目录",
        ]
    else:
        captions = [
            "Open WSL Terminal and pick a filesystem mode",
            "Apply settings: DSH opens the WSL · workspace",
            "The DSH workspace and session follow the WSL root",
        ]
        highlight_caption = "The DSH workspace and session follow the WSL root"

    # Frame 1: the mode cards in the workbench.
    return [
        caption_frame(
            highlight(workbench, (432, 374, 1200, 506)),
            "1",
            captions[0],
            language,
        ),
        # Frame 2: the WSL workspace row in the sidebar and its blank session.
        caption_frame(
            highlight(workspace, (7, 393, 295, 477)),
            "2",
            captions[1],
            language,
        ),
        # Frame 3: the DSH workspace fact in the right-hand status column.
        caption_frame(
            highlight(workbench, (1212, 150, 1567, 350)),
            "3",
            captions[2],
            language,
        ),
    ]


def save_gif(frames: list[Image.Image], path: Path, durations: tuple[int, ...]) -> None:
    paletted = [frame.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG) for frame in frames]
    paletted[0].save(
        path,
        save_all=True,
        append_images=paletted[1:],
        duration=durations,
        loop=0,
        optimize=True,
        disposal=2,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbench", required=True, type=Path, help="full-window WSL workbench screenshot")
    parser.add_argument("--workspace", required=True, type=Path, help="full-window WSL workspace screenshot")
    parser.add_argument("--out", default=Path("docs/assets"), type=Path, help="output directory")
    args = parser.parse_args()

    workbench = load_redacted(args.workbench, [WORKBENCH_SESSION_ROW])
    workspace = load_redacted(args.workspace, [WORKSPACE_SESSION_ROW])
    args.out.mkdir(parents=True, exist_ok=True)
    workbench.save(args.out / "workbench.webp", quality=90, method=6)
    workspace.save(args.out / "workspace.webp", quality=90, method=6)

    # Keep each step readable; the third frame closes on the synced workspace metadata.
    durations = (3200, 3200, 2800)
    save_gif(build_frames(workbench, workspace, "en"), args.out / "demo.gif", durations)
    save_gif(build_frames(workbench, workspace, "zh-CN"), args.out / "demo.zh-CN.gif", durations)
    for output in ("workbench.webp", "workspace.webp", "demo.gif", "demo.zh-CN.gif"):
        print(f"wrote {args.out / output} ({(args.out / output).stat().st_size} bytes)")


if __name__ == "__main__":
    main()
