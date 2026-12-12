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

## Mask-only hybrid trial

The offline trial uses OpenCV 4.12 GrabCut, a Gaussian-mixture foreground/background model with graph-cut refinement. It estimates a mask on a downscaled proxy and applies only alpha to the original EXIF-oriented image. Source RGB comparison passed for every exported cutout. That check does not detect garment pixels hidden by an incorrect mask. No checkpoint download, external provider request, or browser upload is involved. [OpenCV source and license](https://github.com/opencv/opencv) · [GrabCut documentation](https://docs.opencv.org/4.x/d8/d83/tutorial_py_grabcut.html)

The 14-photo external holdout was selected before fitting and excludes the 42 original image IDs. It emphasizes unsupported capture conditions such as worn garments, multiple items and partial views. It tests rejection robustness, so its rates should not be interpreted as a population estimate for clean flat lays.

| Gate | Original benchmark | External holdout |
| --- | ---: | ---: |
| Prepared cutout passed automatic mask gates | 14/42 | 5/14 |
| Intact intended garment on visual review | 2/42 | 0/14 |
| Approved fit reached composition | 0/42 | 0/14 |
| Accepted final visual quality | 0/42 | 0/14 |

Development preparation was 7/20 and validation preparation was 7/22. Median offline preparation took 2.18 s on the original set and 3.14 s on the holdout, including writing accepted cutouts. These are local CPU measurements for this run.

- **Background and alpha:** The direct baseline stopped 37 photos at background uniformity and five tops at the missing-alpha requirement.
- **Mask quality:** GrabCut rejected 22/42 cases for foreground reaching the capture margin and 6/42 for area or competing components. Several masks that passed these numerical checks isolated lettering or people instead of the entire target garment. The black tee and straight jeans cutouts preserved the visible garment. The grey hanging tee had noisy side and hem fragments.
- **Structure, fit, and protection:** Of 14 prepared cases, eight failed collar/shoulder detection, three failed trousers outline or waist landmarks, one had an incomplete shirt outline, and two reached protected-face or torso/collar coverage gates. No case reached encoding a final composite. The black tee has fabric inside its opening. The jeans have a full silhouette whose measured height-to-width ratio of 1.26 is outside the current trousers gate of 1.55–3.7.
- **Decision:** Keep the current Studio path and preserve its quality gates. A foreground model is one stage of hybrid preparation. The evidence calls for garment-instance selection and garment-specific collar and stance estimation before accepting another architecture. A stronger semantic candidate such as MobileSAM supplies prompted masks; a matting candidate such as BiRefNet supplies alpha. Check pinned checkpoint rights independently of the repository license. Neither can infer how a closed photographed collar should open on this rig by mask extraction alone. [MobileSAM code](https://github.com/ChaoningZhang/MobileSAM) · [BiRefNet code](https://github.com/ZhengPeng7/BiRefNet)

To reproduce, install pinned `opencv-python-headless==4.12.0.88` into an isolated Python environment with Pillow and NumPy. Use the exact filenames and hashes from the corresponding manifests.

```sh
python engine/benchmark/prepare_hybrid.py PHOTO_DIRECTORY
python engine/benchmark/run.py PHOTO_DIRECTORY hybrid
python engine/benchmark/prepare_hybrid.py HOLDOUT_DIRECTORY --manifest engine/benchmark/garment-holdout.json
python engine/benchmark/run.py HOLDOUT_DIRECTORY hybrid --manifest engine/benchmark/garment-holdout.json
python engine/benchmark/prepare_hybrid.py OUTPUT_DIRECTORY --photo personal-photo.jpg
```

Open the resulting `cutout.png` in the private Quality Lab using the local evidence flow. Inspect it over a plain background before fitting, checking that the collar, cuffs, hems and full print are present. The offline experiment keeps the original photo and cutout separate.

### Capture guidance from the measurements

Start with one garment laid flat, front up, under diffuse light. Leave space around the full item and use a plain surface that contrasts with the garment. Show both cuffs and both trouser legs. Keep the camera parallel to the surface. A front photo with a visible collar opening gives the fit stage more evidence than a photo showing only the printed chest.

Use failure-specific guidance. A border rejection asks for more margin. Competing components call for removing props and other garments. Waist or leg failures ask for a visible waistband and two unfolded hems. A clean mask rejected by collar or stance checks indicates a registration limitation for that capture. Repeating a crop or rerunning the same image will not recover occluded fabric. Capture guidance remains a hypothesis until prospective tests with paired before/after photos measure an improvement.
