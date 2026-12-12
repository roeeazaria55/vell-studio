"""Offline, mask-only garment preparation using OpenCV GrabCut.

Source RGB is retained byte-for-byte after EXIF orientation and RGB conversion.
This experiment writes cutouts and diagnostics, with no provider or Studio writes.
"""
import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
from PIL import Image, ImageOps


def prepare(source_path):
    with Image.open(source_path) as image:
        if image.width * image.height > 12_000_000 or min(image.size) < 160:
            raise ValueError("Use a complete garment photo between 160px and 12 megapixels.")
        source = ImageOps.exif_transpose(image).convert("RGB")
    proxy = source.copy()
    proxy.thumbnail((768, 768), Image.Resampling.LANCZOS)
    rgb = np.asarray(proxy)
    height, width = rgb.shape[:2]
    inset = max(2, round(min(width, height) * .025))
    mask = np.full((height, width), cv2.GC_BGD, dtype=np.uint8)
    mask[inset:-inset, inset:-inset] = cv2.GC_PR_BGD
    # In a front-on photo a garment occupies the upper center. Use probable
    # labels so the fitted color model can revise this spatial prior.
    mask[round(height * .10):round(height * .57), round(width * .29):round(width * .71)] = cv2.GC_PR_FGD
    bg = np.zeros((1, 65), dtype=np.float64)
    fg = np.zeros((1, 65), dtype=np.float64)
    cv2.setRNGSeed(2026)
    cv2.grabCut(rgb, mask, None, bg, fg, 4, cv2.GC_INIT_WITH_MASK)
    foreground = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(foreground)
    if count < 2:
        raise ValueError("No connected foreground was identified.")
    largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    x, y, w, h, area = map(int, stats[largest])
    foreground_pixels = int(foreground.sum())
    fraction = area / (width * height)
    if not .08 <= fraction <= .78 or area / foreground_pixels < .76:
        raise ValueError("Foreground is too small, fills the frame, or contains several competing objects.")
    if x <= inset or y <= inset or x + w >= width - inset or y + h >= height - inset:
        raise ValueError("Foreground reaches the capture border. Leave space around the garment.")
    alpha = Image.fromarray(np.where(labels == largest, 255, 0).astype(np.uint8))
    alpha = alpha.resize(source.size, Image.Resampling.BILINEAR)
    cutout = source.copy().convert("RGBA")
    cutout.putalpha(alpha)
    return cutout, {
        "method": "opencv-grabcut-v1",
        "opencv": cv2.__version__,
        "proxyBounds": [x, y, w, h],
        "foregroundFraction": round(fraction, 4),
        "dominantFraction": round(area / foreground_pixels, 4),
        "sourcePixels": list(source.size),
        "rgbPreserved": bool(np.array_equal(np.asarray(cutout)[:, :, :3], np.asarray(source))),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo_directory", type=Path)
    parser.add_argument("--manifest", type=Path, default=Path(__file__).with_name("garment-photos.json"))
    parser.add_argument("--photo", type=Path, help="Prepare one photo into the given output directory.")
    options = parser.parse_args()
    if options.photo:
        start = perf_counter()
        try:
            cutout, metadata = prepare(options.photo)
        except (ValueError, cv2.error) as error:
            parser.exit(2, f"{error}\n")
        options.photo_directory.mkdir(exist_ok=True, parents=True)
        cutout.save(options.photo_directory / "cutout.png")
        metadata["sourceSha256"] = hashlib.sha256(options.photo.read_bytes()).hexdigest()
        metadata["prepareMs"] = round((perf_counter() - start) * 1000, 1)
        (options.photo_directory / "preparation.json").write_text(json.dumps(metadata, indent=2) + "\n")
        return
    manifest = json.loads(options.manifest.read_text())
    rows = []
    for case in manifest["cases"]:
        photo = options.photo_directory / case["file"]
        if hashlib.sha256(photo.read_bytes()).hexdigest() != case["sha256"]:
            raise ValueError(f"Unexpected input bytes: {photo.name}")
        start = perf_counter()
        result = {"id": case["id"]}
        try:
            cutout, result["mask"] = prepare(photo)
            file = options.photo_directory / f"hybrid-{case['id']}.png"
            cutout.save(file)
            result["prepared"] = True
        except (ValueError, cv2.error) as error:
            result.update(prepared=False, rejection=str(error))
        result["prepareMs"] = round((perf_counter() - start) * 1000, 1)
        rows.append(result)
    (options.photo_directory / "hybrid-preparation.json").write_text(json.dumps(rows, indent=2) + "\n")


if __name__ == "__main__":
    main()
