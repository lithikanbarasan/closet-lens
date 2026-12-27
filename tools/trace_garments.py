"""Turns flat-lay photos into the silhouettes and cutouts the Lens uses.

Usage: python3 tools/trace_garments.py   (macOS 14+, needs numpy, scipy, pillow)

Writes Assets/Scripts/GarmentShapes.ts, and a cutout PNG for each listing.
"""
import subprocess
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "tools" / "photos"

# rotate: degrees counterclockwise that straighten the photo.
# pit_rows: pixel rows (after rotating) where the body is its pit to pit width.
# hem_row: pixel row of the hem, when something like a ribbon hangs below it.
# balance: red, green, blue multipliers that undo the color of the room light.
# cutout: file name for tops shown as a photo. Tops you own only need an outline.
GARMENTS = {
    "kith": {"rotate": 0, "pit_rows": (1050, 1550), "cutout": "Kith Tee"},
    "golf": {"rotate": 0, "pit_rows": (1060, 1580)},
    "hollister": {"rotate": -4, "pit_rows": (970, 995)},
    "skims": {"rotate": 0, "pit_rows": (1085, 1110)},
    "bgc": {"rotate": 0, "pit_rows": (1212, 1225), "cutout": "BGC Tee"},
    "edikted": {"rotate": 0, "pit_rows": (880, 930), "cutout": "Edikted Top", "balance": (0.82, 1.02, 1.05)},
    "anthropologie": {"rotate": 0, "pit_rows": (1110, 1160), "cutout": "Anthropologie Top"},
    "redlace": {"rotate": 0, "pit_rows": (860, 890), "hem_row": 1620, "cutout": "Red Lace Top"},
    "pjparty": {"rotate": 0, "pit_rows": (975, 1010), "cutout": "PJ Party Tee"},
    "stripes": {"rotate": 0, "pit_rows": (985, 1005), "cutout": "Striped Hollister Tee"},
}

STEPS = [(0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)]


def walk_edge(inside):
    """Follows the edge of the mask clockwise, one pixel at a time."""
    inside = np.pad(inside, 1)
    ys, xs = np.where(inside)
    start = (ys.min(), xs[ys == ys.min()].min())
    current, direction, points = start, 0, [start]
    while True:
        for turn in range(8):
            candidate = (direction + 5 + turn) % 8
            nxt = (current[0] + STEPS[candidate][0], current[1] + STEPS[candidate][1])
            if inside[nxt]:
                break
        current, direction = nxt, candidate
        if current == start and len(points) > 50:
            return np.array([(x - 1, y - 1) for y, x in points], float)
        points.append(current)


def simplify(points, tolerance):
    """Ramer-Douglas-Peucker: drops points that barely change the line."""
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    line = b - a
    distance = np.abs(line[0] * (points[:, 1] - a[1]) - line[1] * (points[:, 0] - a[0])) / np.hypot(*line)
    i = distance.argmax()
    if distance[i] <= tolerance:
        return np.array([a, b])
    return np.vstack([simplify(points[: i + 1], tolerance)[:-1], simplify(points[i:], tolerance)])


def trace(inside):
    edge = gaussian_filter(walk_edge(inside), (6, 0), mode="wrap")
    half = len(edge) // 2
    second_half = np.vstack([edge[half:], edge[:1]])
    return np.vstack([simplify(edge[: half + 1], 1.5)[:-1], simplify(second_half, 1.5)[:-1]])


def cut_out(photo, mask, balance):
    """The garment on a see-through background, with no floor color at the edges."""
    pixels = np.array(photo) * np.array(balance, float)
    solid = np.array(mask.filter(ImageFilter.MinFilter(7))) > 250
    filled, done = pixels.copy(), solid.copy()
    for radius in (3, 8, 25):
        weight = gaussian_filter(solid.astype(float), radius)
        spread = (weight > 0.02) & ~done
        for channel in range(3):
            blurred = gaussian_filter(pixels[..., channel] * solid, radius)
            filled[..., channel][spread] = blurred[spread] / weight[spread]
        done |= spread
    alpha = gaussian_filter(np.array(mask) / 255, 5)
    alpha = ((alpha - 0.5) * 4 + 0.5).clip(0, 1) * 255
    return Image.fromarray(np.dstack([filled.clip(0, 255), alpha]).astype(np.uint8), "RGBA")


def process(name, options, workdir):
    photo_path, mask_path = PHOTOS / f"{name}.jpg", Path(workdir) / f"{name}.png"
    subprocess.run([Path(workdir) / "cutout", photo_path, mask_path], check=True)
    photo = ImageOps.exif_transpose(Image.open(photo_path)).convert("RGB")
    mask = Image.open(mask_path).convert("L")
    photo, mask = (image.rotate(options["rotate"], Image.BICUBIC) for image in (photo, mask))
    mask = mask.filter(ImageFilter.MinFilter(3))

    if "hem_row" in options:
        mask.paste(0, (0, options["hem_row"], mask.width, mask.height))

    inside = np.array(mask) > 127
    ys, xs = np.where(inside)
    top, bottom = ys.min(), ys.max() + 1
    rows = [np.where(inside[y])[0] for y in range(*options["pit_rows"])]
    pit = np.median([row.max() + 1 - row.min() for row in rows])
    center = np.median([(row.max() + 1 + row.min()) / 2 for row in rows])
    half = max(center - xs.min(), xs.max() + 1 - center) + 4

    outline = [(round((x - center) / pit, 4), round((y - top) / (bottom - top), 4)) for x, y in trace(inside)]
    print(f"{name}: length is {(bottom - top) / pit:.2f}x pit to pit in the photo")

    if "cutout" in options:
        box = (round(center - half), top, round(center + half), bottom)
        cutout = cut_out(photo, mask, options.get("balance", (1, 1, 1))).crop(box).resize((1024, 1024), Image.LANCZOS)
        cutout.save(ROOT / "Assets" / "Textures" / f"{options['cutout']}.png")
    return round(2 * half / pit, 4), outline


HEADER = """/**
 * Silhouettes traced from flat-lay photos, stored without a size so the
 * seller's measurements can set it.
 *
 * Generated by tools/trace_garments.py, so don't edit it by hand.
 *
 * x is 0 on the center line and 1 unit is the pit to pit width.
 * y is 0 at the top of the shoulders and 1 at the hem.
 */
export type GarmentShape = {
  /** Full width of the cutout photo, sleeves included, in pit to pit widths. */
  photoWidth: number
  outline: number[][]
}

export const GARMENT_SHAPES: {[name: string]: GarmentShape} = {
"""


def main():
    entries = []
    with tempfile.TemporaryDirectory() as workdir:
        # Compile once, then handle a few garments at a time.
        subprocess.run(["swiftc", ROOT / "tools" / "cutout.swift", "-o", Path(workdir) / "cutout"], check=True)
        with ProcessPoolExecutor(max_workers=4) as pool:
            jobs = {name: pool.submit(process, name, options, workdir) for name, options in GARMENTS.items()}
            results = {name: job.result() for name, job in jobs.items()}
        for name, (width, outline) in results.items():
            pairs = [f"[{x}, {y}]" for x, y in outline]
            lines = ",\n".join("      " + ", ".join(pairs[i : i + 6]) for i in range(0, len(pairs), 6))
            entries.append(f"  {name}: {{\n    photoWidth: {width},\n    outline: [\n{lines}\n    ]\n  }}")
    (ROOT / "Assets" / "Scripts" / "GarmentShapes.ts").write_text(HEADER + ",\n".join(entries) + "\n}\n")


if __name__ == "__main__":
    main()
