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
