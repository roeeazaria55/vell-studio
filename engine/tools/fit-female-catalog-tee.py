"""Reproduce the experimental Athletic catalog tee on female-regular-v1 locally.

Uses Pillow, NumPy and SciPy. Pass the mounted studio/assets directory and a
new output directory. Both inputs are pinned: the blue mask is specific to the
catalog artwork. This is not a segmentation method for uploaded garments.
"""
import argparse
import hashlib
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

FRAME = (1360, 2048)
# Coordinates measured on 340 x 512 previews, viewer's left to right.
# Each row: source y, target y, source center x, target center x, horizontal scale.
# Collar, outer shoulder, sleeve, cuff, torso, waist, hip and hem stations.
STATIONS = np.array([
    (77, 93, 170, 171, .74), (83, 97, 170, 171, .75),
    (96, 103, 170, 171, .85), (109, 113, 170, 171, .88),
    (145, 142, 170, 171, .82), (155, 150, 170, 171, .88),
    (178, 166, 170, 171, .89), (200, 181, 169, 171, .89),
    (221, 196, 169, 171, .90), (246, 213, 169, 171, .91)
])
BODY = ("masters/VELL_Female_Body_Master_v1.png",
        "e1711f71353ef27e7cfd7b8237b3e1241220ece3f6ba008a29a274ab7bc2376f")
SHIRT = ("male/athletic.webp",
         "f45b616da846b1de420490ae5c7b80fd84c37bdc9af62746636c8f34db984418")


def read_asset(root, asset):
    path, digest = asset
    path = root / path
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Recalibration required for {path.name}")
    with Image.open(path) as image:
        if image.size != FRAME:
            raise ValueError("Unexpected rig frame")
        return image.convert("RGBA")


def fit(assets, output):
    body = read_asset(assets, BODY)
    source = np.asarray(read_asset(assets, SHIRT))
    # Crop excludes trousers and head; label only the contiguous blue catalog tee.
    sx, sy = 360, 300
    crop = source[sy:984, sx:984]
    r, g, b, alpha = crop.astype(np.int16).transpose(2, 0, 1)
    blue = (b > r + 27) & (b > g + 20) & (alpha > 128)
    labels, _ = ndimage.label(blue)
    mask = ndimage.binary_fill_holes(labels == np.bincount(labels.ravel())[1:].argmax() + 1)
    if not 140000 < mask.sum() < 290000:
        raise ValueError("Catalog tee area differs from calibration")

    out_x, out_y = 400, 372
    y, x = np.mgrid[out_y:856, out_x:952]
    source_y, target_y, source_center, target_center, scale = STATIONS.T
    y_quarter = y / 4
    original_y = np.interp(y_quarter, target_y, source_y) * 4
    original_x = ((x / 4 - np.interp(y_quarter, target_y, target_center))
                  / np.interp(y_quarter, target_y, scale)
                  + np.interp(y_quarter, target_y, source_center)) * 4
    coordinates = (original_y - sy, original_x - sx)
    def sample(channel):
        return ndimage.map_coordinates(channel.astype(float), coordinates, order=1,
                                       mode="constant", cval=0)
    coverage = sample(mask)
    coverage[(y_quarter < target_y[0]) | (y_quarter > target_y[-1])] = 0
    rgba = np.zeros((*coverage.shape, 4), dtype=np.uint8)
    for i in range(3):
        color = sample(crop[:, :, i] * mask)
        rgba[:, :, i] = np.rint(np.divide(color, coverage, out=np.zeros_like(color),
                                          where=coverage > 0)).clip(0, 255)
    rgba[:, :, 3] = np.rint(coverage * 255)
    layer = Image.new("RGBA", FRAME)
    layer.paste(Image.fromarray(rgba), (out_x, out_y))
    composite = Image.alpha_composite(body, layer)
    bounds = layer.getchannel("A").getbbox()
    if bounds is None or bounds[1] < 372 or bounds[3] > 856:
        raise ValueError("Garment crosses the protected head or lower body")
    unchanged = np.asarray(layer)[:, :, 3] == 0
    if not np.array_equal(np.asarray(composite)[unchanged], np.asarray(body)[unchanged]):
        raise ValueError("Body pixels outside the garment changed")
    output.mkdir(exist_ok=False, parents=True)
    layer.save(output / "athletic-tee-layer.png")
    composite.save(output / "female-regular-catalog-tee.png")
    print(f"Measured mask area {mask.sum()}, fitted bounds {bounds}, unchanged pixels {unchanged.sum()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assets", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    fit(args.assets, args.output)
