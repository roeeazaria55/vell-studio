"""Prepare garment candidates locally with fixed, category-specific SlimSAM prompts.

Writes a separate input directory compatible with run.py's hybrid mode. This
experiment cannot approve a garment: the regular fit and visual gates follow.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import shutil
from time import perf_counter

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from scipy import ndimage
from pretrained_geometry import garment_prompts, inspect_outline, intersection_over_union


MODEL_REPOSITORY = "Xenova/slimsam-77-uniform"
MODEL_REVISION = "5850ab45f587c112167512ffef949107115e26a0"
WEIGHTS = {
    "vision_encoder_quantized.onnx": "cce23c7b2e5d4f330932738fb67ba518e04b0d99ccdd1cccd22a7da4e01f2971",
    "prompt_encoder_mask_decoder_quantized.onnx": "cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2",
}
SIZE = 1024
MEAN = np.array((.485, .456, .406), dtype=np.float32)
STD = np.array((.229, .224, .225), dtype=np.float32)


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def prompts(kind, width, height, selection):
    hints = ((.50, .44), (.39, .39), (.61, .39)) if kind == "top" else (
        (.50, .28), (.39, .61), (.61, .61)
    )
    # The export encodes box corners with labels 2 and 3. Label -10 is padding.
    coordinates = [
        [hints[0], (.025, .025), (.975, .025), (.025, .975), (.975, .975)],
        [(.035, .035), (.965, .965), (0, 0), (0, 0), (0, 0)],
        [(.12, .08), (.88, .94), *hints],
    ]
    prompt_labels = [[1, 0, 0, 0, 0], [2, 3, -10, -10, -10], [2, 3, 1, 1, 1]]
    if selection == "geometry":
        coordinates.extend(garment_prompts(kind))
        prompt_labels.extend([[2, 3, 1, 1, 1], [2, 3, 1, 1, 1], [1, 1, 1, 0, 0]])
    points = np.asarray(coordinates, dtype=np.float32)
    points *= np.asarray((width, height), dtype=np.float32)
    labels = np.asarray(prompt_labels, dtype=np.int64)
    return points[None], labels[None]


def evaluate_mask(scores, width, height):
    logits = np.asarray(Image.fromarray(scores).resize((SIZE, SIZE), Image.Resampling.BILINEAR))[:height, :width]
    foreground = logits > 0
    labels, count = ndimage.label(foreground)
    if not count:
        return None
    sizes = np.bincount(labels.reshape(-1))
    component = sizes[1:].argmax() + 1
    area = int(sizes[component])
    fraction = area / (width * height)
    dominant = area / (foreground.size - sizes[0])
    if not .08 <= fraction <= .78 or dominant < .76:
        return None
    y, x = ndimage.find_objects(labels)[component - 1]
    inset = max(2, round(min(width, height) * .025))
    if x.start <= inset or y.start <= inset or x.stop >= width - inset or y.stop >= height - inset:
        return None
    return labels == component, {
        "proxyBounds": [x.start, y.start, x.stop - x.start, y.stop - y.start],
        "foregroundFraction": round(fraction, 4),
        "dominantFraction": round(dominant, 4),
        "stability": round(np.count_nonzero(logits > 1) / max(1, np.count_nonzero(logits > -1)), 4),
    }


class SlimSAM:
    def __init__(self, model_directory, threads):
        for name, expected in WEIGHTS.items():
            if digest(model_directory / name) != expected:
                raise ValueError(f"Unexpected ONNX checkpoint bytes: {name}")
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        providers = ["CPUExecutionProvider"]
        self.encoder, self.decoder = [
            ort.InferenceSession(str(model_directory / name), sess_options=options, providers=providers)
            for name in WEIGHTS
        ]

    def prepare(self, photo_path, kind, selection):
        with Image.open(photo_path) as opened:
            if opened.width * opened.height > 12_000_000 or min(opened.size) < 160:
                raise ValueError("Use a complete garment photo between 160px and 12 megapixels.")
            original = ImageOps.exif_transpose(opened).convert("RGB")
        scale = SIZE / max(original.size)
        width, height = (int(side * scale + .5) for side in original.size)
        image = np.asarray(original.resize((width, height), Image.Resampling.BILINEAR), dtype=np.float32)
        pixels = np.zeros((1, 3, SIZE, SIZE), dtype=np.float32)
        pixels[0, :, :height, :width] = ((image / 255 - MEAN) / STD).transpose(2, 0, 1)
        start = perf_counter()
        image_embeddings, image_positional_embeddings = self.encoder.run(None, {"pixel_values": pixels})
        encoder_ms = (perf_counter() - start) * 1000
        points, labels = prompts(kind, width, height, selection)
        start = perf_counter()
        predictions, logits = self.decoder.run(None, {
            "input_points": points, "input_labels": labels,
            "image_embeddings": image_embeddings,
            "image_positional_embeddings": image_positional_embeddings,
        })
        decoder_ms = (perf_counter() - start) * 1000
        timing = {"encoderMs": round(encoder_ms, 1), "decoderMs": round(decoder_ms, 1)}
        candidates = []
        geometry_rejections = Counter()
        for index, (prediction, mask) in enumerate(zip(predictions.flat, logits.reshape(-1, 256, 256))):
            candidate = evaluate_mask(mask, width, height)
            if candidate is None or not np.isfinite(prediction):
                continue
            alpha, metrics = candidate
            score = float(prediction) * metrics["stability"] ** 2
            if selection == "geometry":
                rejection, shape = inspect_outline(alpha, kind, metrics["proxyBounds"])
                if rejection:
                    geometry_rejections[rejection] += 1
                    continue
                metrics["shape"] = shape
            metrics.update(predictedIou=round(float(prediction), 4), prompt=index // 3, proposal=index % 3)
            candidates.append((score, alpha, metrics))
        diagnostics = {**timing, "candidateCount": len(candidates)}
        if selection == "geometry":
            diagnostics["geometryRejects"] = dict(geometry_rejections)
        if not candidates:
            return None, {
                **diagnostics,
                "rejection": "No visible outline matches the selected garment category." if geometry_rejections else
                "No mask met the area, dominant component and capture-margin gates.",
            }
        candidates.sort(key=lambda candidate: candidate[0], reverse=True)
        score, alpha, metrics = candidates[0]
        if selection == "geometry" and any(
            other_score >= score * .91 and intersection_over_union(alpha, other) < .55
            for other_score, other, _ in candidates[1:]
        ):
            return None, {**diagnostics, "rejection": "Several competing masks match this category."}
        mask = Image.fromarray(alpha.astype(np.uint8) * 255)
        cutout = original.convert("RGBA")
        cutout.putalpha(mask.resize(original.size, Image.Resampling.BILINEAR))
        return cutout, {
            **diagnostics, **metrics, "sourcePixels": list(original.size),
            "rgbPreserved": bool(np.array_equal(np.asarray(cutout)[:, :, :3], np.asarray(original))),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_directory", type=Path)
    parser.add_argument("photo_directory", type=Path)
    parser.add_argument("output_directory", type=Path)
    parser.add_argument("--manifest", type=Path, default=Path(__file__).with_name("garment-photos.json"))
    parser.add_argument("--case", action="append", default=[], help="Optionally restrict to one or more manifest IDs.")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--selection", choices=("fixed", "geometry"), default="fixed")
    options = parser.parse_args()
    manifest = json.loads(options.manifest.read_text())
    cases = [row for row in manifest["cases"] if not options.case or row["id"] in options.case]
    if not cases or set(options.case) - {row["id"] for row in cases}:
        parser.error("Provide case IDs present in the manifest.")
    if options.output_directory.resolve() == options.photo_directory.resolve() or options.threads < 1:
        parser.error("Use a separate output directory and at least one thread.")
    options.output_directory.mkdir(parents=True, exist_ok=True)
    start = perf_counter()
    model = SlimSAM(options.model_directory, options.threads)
    load_ms = (perf_counter() - start) * 1000
    rows = []
    for case in cases:
        photo = options.photo_directory / case["file"]
        if digest(photo) != case["sha256"]:
            raise ValueError(f"Unexpected input bytes: {photo.name}")
        shutil.copyfile(photo, options.output_directory / photo.name)
        start = perf_counter()
        row = {"id": case["id"], "method": ("slimsam-fixed-prompts-v1" if options.selection == "fixed" else
                                            "slimsam-category-geometry-v1")}
        try:
            cutout, metrics = model.prepare(photo, case["kind"], options.selection)
            row.update(prepared=cutout is not None, mask=metrics)
            if cutout is not None:
                cutout.save(options.output_directory / f"hybrid-{case['id']}.png")
            else:
                row["rejection"] = metrics["rejection"]
        except ValueError as error:
            row.update(prepared=False, rejection=str(error))
        row["prepareMs"] = round((perf_counter() - start) * 1000, 1)
        rows.append(row)
        print(row["id"], "prepared" if row["prepared"] else row["rejection"], row["prepareMs"], flush=True)
    manifest["cases"] = cases
    reports = {
        "pretrained-cases.json": manifest,
        "hybrid-preparation.json": rows,
        "pretrained-run.json": {
            "repository": MODEL_REPOSITORY, "revision": MODEL_REVISION, "sha256": WEIGHTS,
            "runtime": ort.__version__, "providers": model.encoder.get_providers(),
            "threads": options.threads, "selection": options.selection, "loadMs": round(load_ms, 1),
        },
    }
    for filename, report in reports.items():
        (options.output_directory / filename).write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
