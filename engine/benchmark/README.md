# Garment-photo benchmark

The fixed corpus contains 42 Wikimedia Commons photographs from separate capture conditions. The manifest records the author, license, source page, test image URL, content hash, garment and capture type, and partition. Closely related views of the same item stay together. Use the 20 development cases for iteration and keep the 22 validation cases frozen. Photos of folded, cropped, worn and clustered garments probe rejection behavior. No privately supplied photo or VELL catalog control is included in these counts.

## Reproduce

Download the exact image URLs in `garment-photos.json` to a local directory under their listed filenames. Verify attribution and the linked reuse terms for each photo before distributing it. The runner checks SHA-256 and intercepts requests locally. Use Python Playwright with Chromium for all runs, and Pillow, NumPy and SciPy for the optional offline mask experiments.

```sh
python engine/benchmark/run.py PHOTO_DIRECTORY baseline
python engine/benchmark/segment.py PHOTO_DIRECTORY perimeter
python engine/benchmark/run.py PHOTO_DIRECTORY perimeter
python engine/benchmark/segment.py PHOTO_DIRECTORY corners
python engine/benchmark/run.py PHOTO_DIRECTORY corners
```

All three candidates used one fixed, unmodified fit and rig per category, with zero provider requests. An automatic fit pass requires the production geometry checks and a completed denim composition. Release acceptance also requires full-resolution visual inspection. A rejection on an unsupported capture can be correct.

| Run | Development tops | Development bottoms | Validation tops | Validation bottoms |
| --- | ---: | ---: | ---: | ---: |
| Existing direct fit | 0/12 | 0/8 | 0/15 | 0/7 |
| Perimeter palette and dominant silhouette | 0/12 | 0/8 | 0/15 | 0/7 |
| Corner palette and dominant silhouette | 0/12 | 0/8 | 0/15 | 0/7 |

Direct fit rejected 37 opaque photos for background uniformity, and five tops because the fabric path requires source transparency. The offline masks advanced some photos to different checks. The perimeter model lost most of a dark pair of jeans where clothing contaminated the border palette. The corner model retained that silhouette but the fitted rig rejected its spread or outline. The black product tee has fabric behind the visible neckline, so a background mask alone cannot produce the open collar needed by the compositor. No offline mask method is enabled in Studio.

## Architecture decision

| Design | Use | Trade-off |
| --- | --- | --- |
| A. Local geometry | Re-render an accepted cutout on a calibrated body, preserving the body plate and cloth texture. | Fast and reusable. The benchmark shows sensitivity to unsegmented capture, collar occlusion and leg geometry. |
| B. Hybrid garment asset | Prepare one garment mask, neckline and pose-normalized cutout from the authorized capture, then fit and compose locally. | Leading candidate for personal photos. Requires independent validation of the extraction stage on held-out photos and new rigs. Cost is per new asset when extraction uses a paid provider. |
| C. Generative try-on | Evaluate a separate fallback for cases where cloth volume and pose cannot be recovered from a cutout. | Might recover occluded geometry. Adds compute, potentially recurring cost, and risk to logos and face pixels. A full rendered person is harder to reuse across rigs or layer orders. |

Keep the current compositor and its output gates. Validate B with the existing owner-stored outputs and unseen personal photos before choosing an extraction provider or expanding categories. The public corpus measures raw input robustness. Owner-stored provider outputs can qualify a different input domain. The three named shirts still require nine visually reviewed renders with denim, tailored and cargo.

See [upstream techniques and license notes](../../docs/vto-techniques.md).

## Owner evidence export

On the authenticated Sites Quality Lab, **Download selected case bundle** packages existing R2 images, a grayscale alpha mask when a registered layer is available, and a SHA-256 manifest. It works after a rejected fit. The rendered export adds the comparison, anchors, three outfit renders and QA report. Files are built and downloaded in the browser. The live site needs the updated Worker to display these controls. On the current site, the owner can open the source and result panels and save the image files directly.

In the private Cloud Preview, open `/quality-lab`, select **Review images from this device**, and identify the image origin. This path uses browser-only file selection and does not send images to Sites or a provider. Never commit owner uploads, exports, account data or storage credentials.
