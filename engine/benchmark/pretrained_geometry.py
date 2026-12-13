"""Short-sleeve and long-trouser silhouette checks for the offline mask experiment."""
import numpy as np
from PIL import Image


SHAPE_SIZE = 96


def garment_prompts(kind):
    # All coordinates are relative to the full image. Each prompt proposes a
    # different garment extent, so one point on a logo cannot choose the mask.
    if kind == "top":
        return [
            [(.055, .06), (.945, .94), (.34, .35), (.66, .35), (.50, .65)],
            [(.20, .12), (.80, .87), (.41, .44), (.59, .44), (.50, .71)],
            [(.50, .54), (.36, .33), (.64, .33), (.12, .75), (.88, .75)],
        ]
    return [
        [(.08, .05), (.92, .95), (.50, .24), (.32, .72), (.68, .72)],
        [(.18, .08), (.82, .94), (.50, .24), (.38, .76), (.62, .76)],
        [(.50, .27), (.35, .69), (.65, .69), (.5, .86), (.89, .92)],
    ]


def inspect_outline(alpha, kind, bounds):
    x, y, width, height = bounds
    box = alpha[y:y + height, x:x + width]
    outline = Image.fromarray(box.astype(np.uint8) * 255).resize((SHAPE_SIZE, SHAPE_SIZE), Image.Resampling.BOX)
    shape = np.asarray(outline) >= 128
    if kind == "top":
        return inspect_top(shape, width / height)
    return inspect_trousers(shape, width / height)


def inspect_top(shape, aspect):
    occupied = shape.sum(axis=1)
    upper = np.median(occupied[18:38])
    lower = np.median(occupied[54:79])
    shoulder_spread = upper / max(1, lower)
    middle = shape[42:82]
    center_coverage = middle[:, 30:66].mean()
    outer_cuffs = np.count_nonzero(middle[:, :13]) + np.count_nonzero(middle[:, 83:])
    cuff_fraction = outer_cuffs / max(1, np.count_nonzero(middle))
    symmetry = np.count_nonzero(shape & shape[:, ::-1]) / max(1, np.count_nonzero(shape))
    metrics = {
        "widthToHeight": round(aspect, 4),
        "shoulderSpread": round(float(shoulder_spread), 4),
        "torsoCoverage": round(float(center_coverage), 4),
        "lowerCuffFraction": round(cuff_fraction, 4),
        "bilateralAgreement": round(symmetry, 4),
    }
    if not .58 <= aspect <= 1.42 or shoulder_spread < 1.09:
        return "short-sleeve-proportions", metrics
    if center_coverage < .90 or cuff_fraction > .095:
        return "torso-or-sleeve-separation", metrics
    if symmetry < .78:
        return "left-right-disagreement", metrics
    return None, metrics


def inspect_trousers(shape, aspect):
    # The upper center is continuous below the waistband. A contiguous empty
    # strip between two substantial runs lower down distinguishes trouser legs.
    waistband = shape[7:20, 29:67].mean()
    split_rows = 0
    for row in shape[48:88]:
        gap = np.flatnonzero(~row[35:61])
        if not gap.size or not np.any((gap >= 9) & (gap <= 16)):
            continue
        left = np.count_nonzero(row[:37])
        right = np.count_nonzero(row[59:])
        if min(left, right) >= 10 and min(left, right) / max(left, right) >= .47:
            split_rows += 1
    left_hem = np.flatnonzero(shape[:, :43].sum(axis=1) >= 5)
    right_hem = np.flatnonzero(shape[:, 53:].sum(axis=1) >= 5)
    hem_gap = abs(left_hem[-1] - right_hem[-1]) if left_hem.size and right_hem.size else SHAPE_SIZE
    metrics = {
        "widthToHeight": round(aspect, 4),
        "waistCoverage": round(float(waistband), 4),
        "legSplitRows": split_rows,
        "hemHeightDifference": int(hem_gap),
    }
    if not .24 <= aspect <= .89 or waistband < .86:
        return "waist-or-proportions", metrics
    if split_rows < 19 or hem_gap > 13:
        return "two-complete-trouser-legs", metrics
    return None, metrics


def intersection_over_union(first, second):
    return np.count_nonzero(first & second) / max(1, np.count_nonzero(first | second))
