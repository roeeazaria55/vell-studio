# Core garment fitting comparison

The benchmark uses the real black tee and straight jeans isolated in the preceding GrabCut run. It also includes a catalog tee and catalog denim as alignment controls, a draped logo tee and a trouser mask with an incomplete leg. These controls isolate failures across the stages.

| Stage | Input and evidence |
| --- | --- |
| Garment understanding | The test manifest supplies tee or trousers. The shirt experiment also takes five explicit front-rim landmarks. This is an ideal-input test of fitting, not automatic type or landmark recognition. |
| Garment segmentation | A pre-existing alpha cutout supplies geometry and original fabric pixels. An annotated denim variant removes the visible background patch between the legs while retaining the source RGB. |
| Garment fitting | The default and experimental solvers receive the same cutout. Report stage, rejection code, chosen anchors, stretch and time separately. Results from both experimental modes are ineligible for wardrobe saving. |
| Outfit composition | The current compositor draws each accepted fit in a 1360 × 2048 frame and tests the protected face patch. Human review checks collar, waist, seams, hands and shoe contact. |

## Results with known or reviewed input masks

| Case | Existing fit | Experimental fit | Full-resolution review |
| --- | --- | --- | --- |
| Black short-sleeve tee | Collar landmarks rejected | Three renders with denim, tailored trousers and cargo | Fail. Pale remnants visible at the collar, sleeve and waist. Five annotated points are still required. |
| Straight jeans, original mask | Overall silhouette ratio rejected | One render with a catalog tee | Fail. A background patch survives between the legs. |
| Straight jeans, annotated opening | Overall silhouette ratio rejected | One render with a catalog tee | The patch is substantially removed. Fail on a sharp texture transition near the hips and remaining edge spill. |
| Catalog tee and trousers | Both compose | Both compose | Existing regression controls. |
| Draped logo tee | Coverage rejected | Coverage rejected | No composed result. |
| Incomplete trousers | Waist landmarks rejected | Waist landmarks rejected | No composed result. |

The newly composed real shirt and jeans retained the full output dimensions. The original-face patch comparison was unchanged in the paired runner. Its threshold covers 28,251 visible pixels and is limited to that patch. There were zero provider calls. The experimental results improve diagnosis but do not establish acceptable personal-garment quality.

For spread-leg photographs, the experimental trousers solver uses waistband width, an explicit fork/leg split, and measured knee and ankle separations. It chooses crotch and knee bands whose vertical and horizontal transforms meet bounded stretch. Row-wise fitting preserves the existing fabric RGB samples but can still create discontinuities when body geometry and garment proportions differ. The default ratio gate remains active on the ordinary Studio path. The input mask gate still rejects internal holes and incomplete landmarks.

The shirt solver cuts the interior back panel along five supplied front-rim points, refining the internal points within a bounded luminance search. It does not synthesize neck pixels or print. A closed collar cannot be inferred from the outside silhouette alone. The current rig includes previously worn material and its anatomy matte is another independent limit.

## Reproduction

Use Chromium and Python Playwright. Pass existing cutouts with the four known and two negative controls as appropriate, for example:

```sh
python engine/benchmark/run_fitting.py OUTPUT --contours COLLARS.json top=TEE.png bottom=JEANS.png
```

The black input is Commons photo page ID `16285486`, prepared by the pinned GrabCut workflow. Use `[[124,27],[143,40],[160,46],[179,40],[198,26]]` divided by 349 in both coordinates as the manually annotated front rim for that exact 350 × 350 cutout. The JSON object maps its filename to these normalized points. The straight jeans input is photo page ID `121621529`. For the second jeans run, remove the background from the alpha channel with the pixel-space polygon `[(247,263),(252,274),(260,296),(270,321),(282,350),(283,357),(263,359),(235,295)]`. Keep the unmodified mask for comparison. These annotations are research controls supplied to the fitting stage and never product defaults. Original file attribution and checksums are in the [benchmark manifest](../engine/benchmark/garment-photos.json).

## Pretrained model and architecture comparison

Architecture A is the local compiler and current compositor. Its accepted visual control rates are useful for calibration. The direct 42-photo baseline produced no renders. The local reference rig's face lock persisted in the new fitting runs, but a correct rig placement still requires independent mask quality and visual review.

Architecture B was evaluated with Apache-2.0 SlimSAM checkpoints from a pinned Xenova revision, using fixed category-specific points and boxes. The CLI verifies both weight hashes. It predicts a mask and applies the alpha to original RGB. The weights total 13.8 MB. ONNX Runtime 1.23.2 on two CPU threads had a measured peak process RSS of 3.57 GiB. The experiment did not run in the browser or the Sites Worker.

| Gate | Original 42 | Independent 14 |
| --- | ---: | ---: |
| Mask candidate retained by automatic tests | 18/42 | 5/14 |
| Predominantly the intended garment in review | 11/42 | 0/14 |
| Complete visible fabric, free of major foreign areas and missing edges | 4/42 | 0/14 |
| Existing fit and compositor returned a PNG | 2/42 | 1/14 |
| Human visual acceptance | 0/42 | 0/14 |
| Median preparation time, including writing accepted masks | 1.17 s | 1.27 s |

The selection review required the mask to favor the intended garment over its wearer, a different item, or labels alone. The intact-mask count is stricter. It includes four photographs of complete trousers, with two photos showing the same cargo pair. None reached composition through the unchanged fitter. The three rendered cases exhibited material visual failures, including an unintended worn shirt, plastic and tags, or a long sleeve forced onto a short-sleeve rig. This remains a gate-calibration result with a visually inspected benchmark. The holdout stresses unsupported captures and does not estimate results for clean isolated flat lays. The three failed renders nevertheless kept the 28,251-pixel visible face patch within a 1-level RGB tolerance with unchanged alpha. None establishes print or logo fidelity at acceptance quality.

SlimSAM is promptable foreground selection. It has no garment taxonomy, neckline geometry or pose model. Human parsing and pose estimation can disambiguate a garment on a person but need a separate policy for flat-lay photos, and still cannot reconstruct hidden fabric. Landmark regression could replace manual rim annotation if an appropriate licensed garment dataset and an independent fit set are available. Geometry-preserving warps can limit logo deformation, but contact and occlusion have to be validated after composition. [SlimSAM checkpoint](https://huggingface.co/Xenova/slimsam-77-uniform/tree/5850ab45f587c112167512ffef949107115e26a0) · [SlimSAM upstream](https://github.com/czg1225/SlimSAM) · [Other approaches and terms](vto-techniques.md)

Architecture C remains unverified. The VELL owner-only saved-result export is the first authorized source for assessing whether a generated garment layer can be reused across trousers or across a garment/rig pair. An extracted layer must have clean anatomy, preserved print, a defensible opacity mask and coordinates independent of the final frame. Local full-person diffusion was not run on the CPU-only workspace. The bounded two-stage comparison and approval gates are documented in [the paid proof proposal](vell-paid-proof.md). All experiments here used zero paid calls.

## Follow-up: composition artifacts and shape filtering

The black shirt layer was inspected separately from its render. The isolated layer did not show the large pale neck, shoulder or side streaks visible after composition. They came primarily from the old shirt in the base anatomy matte and from the top edge of the catalog trouser plates. The opt-in refined fit uses explicit skin boundaries traced on the existing male scan, an independently registered collar section that keeps the face boundary, and a clean waistband start for the three known catalog plates. It introduces no synthesized skin. The default Studio path and its masks remain unchanged.

All three refined black-tee renders passed the 1360 × 2048 and protected face checks. In four fixed regions around the neck, sides and waist, pixels with alpha greater than 100, minimum RGB above 160 and RGB channel range below 30 fell from 384 to zero per render. This is a narrow pale-fringe measurement, not an image-quality score. The close comparison still shows a sharp waist overlap and small contour mismatches. The fit remains experimental. The catalog tee control PNGs were byte-identical for all three trousers.

For the hand-annotated jeans, the stance experiment blends the vertical mapping at the hip and knee joins. It leaves the endpoint anchors in place, keeps the transition slopes between those of the adjacent segments, and changes source geometry without applying a color filter. The transition is softer but still visible at full size. The known denim control still composes and the incomplete trousers still fail at waist landmarks. Both experimental paths remain ineligible for the wardrobe.

SlimSAM was also evaluated with extra category-specific prompts and shape gates. The same original 42 photos and separate 14 holdouts were used. The fit and acceptance gates were unchanged.

| Result | Fixed prompts, original / holdout | Category and shape filtering, original / holdout |
| --- | ---: | ---: |
| Masks passed automatic preparation | 18/42 · 5/14 | 12/42 · 0/14 |
| Existing fitter returned a composite | 2/42 · 1/14 | 1/42 · 0/14 |
| Human visual acceptance | 0/42 · 0/14 | 0/42 · 0/14 |
| Median CPU preparation | 1.17 s · 1.27 s | 1.38 s · 1.31 s |

The surviving composite is Commons photo `93754706`. Its geometry looks sufficiently shirt-like to pass, but the transparent wrapping and price tag remain visible. Shape filtering reduces some false positives without solving garment/material selection. The data do not support enabling the filter in Studio or settling on an architecture.

Reproduce the new selection by adding `--selection geometry` to `pretrained_prepare.py`, with separate output folders for the two manifests. Evaluate both with the existing `run.py` hybrid mode. In the local Quality Lab's closed crew-neck section, toggle **Use the refined anatomy matte** and repeat the same input and annotation to export a side-by-side comparison. This only changes the local experimental path and cannot approve a wardrobe item.
