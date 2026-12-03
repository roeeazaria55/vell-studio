"""Extract visible lower-garment pixels from the pinned Athletic catalog plate.

Usage: python isolate-athletic-shorts.py athletic.webp new-output-directory
Requires Pillow, NumPy and SciPy. The hidden waistband is deliberately absent.
"""
import argparse
import hashlib
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


def extract(source, output):
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if digest != "f45b616da846b1de420490ae5c7b80fd84c37bdc9af62746636c8f34db984418":
        raise ValueError("This mask is calibrated only for the original Athletic plate")
    with Image.open(source) as image:
        frame = np.asarray(image.convert("RGBA"))
    x, y = 438, 936
    crop = frame[y:1234, x:902]
    r, g, b, a = crop.astype(np.int16).transpose(2, 0, 1)
    # The calibrated window excludes the head, shoes and torso. Neutral navy
    # shorts form one component between the blue tee and the exposed legs.
    cloth = (a >= 96) & (b >= r - 1) & (b - r < 39) & (r < 132) & (g < 135)
    labels, count = ndimage.label(cloth)
    if not count:
        raise ValueError("No shorts found")
    mask = labels == (np.argmax(np.bincount(labels.ravel())[1:]) + 1)
    mask = ndimage.binary_fill_holes(mask)
    if not (85000 < mask.sum() < 119000):
        raise ValueError("Unexpected garment area")
    layer = np.zeros_like(frame)
    patch = layer[y:1234, x:902]
    patch[mask] = crop[mask]
    matte = Image.fromarray(layer[:, :, 3])
    ymin, ymax = matte.getbbox()[1::2]
    if ymin < 940 or ymax > 1233:
        raise ValueError("Unexpected waist or hem")
    # Emit the actual visible-coverage mask for stacking an upper layer last.
    # Pixels occluded in the original photograph cannot be recovered here.
    assert np.array_equal(layer[layer[:, :, 3] > 0], frame[layer[:, :, 3] > 0])
    output.mkdir(parents=True, exist_ok=False)
    Image.fromarray(layer).save(output / "athletic-shorts.png")
    matte.save(output / "visible-coverage.png")
    print(f"Visible cloth pixels {mask.sum()}, bounds {matte.getbbox()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    extract(args.source, args.output)
