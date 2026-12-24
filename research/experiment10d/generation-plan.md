# Controlled Generation v2 — NOT EXECUTED
Approval required. One isolated experimental call, same approved provider/model, no user-upload allocation, no retries. Historical 10C estimate $0.043, recorded estimate about $0.041642; this call is expected about $0.043, actual provider usage may vary. Stop after the sole result. Do not call until the owner explicitly authorizes this incremental experiment.
 
## A/B control
A = saved 10C gray raw output. B = new gray output, exact same 10C image 1, product image, edit mask, resolution, quality, complexity, image count, background opaque; same goal and same model. Only append fit conditioning. R5 is an evaluation reference, not an input or a mask. No geometric warp. Even with all controls, a single generative sample cannot prove that the prompt alone caused the difference.

Original 10C request: see frozen preflight in 10C; image 1 fixed anatomy on RGB(199,199,199), image 2 original product. model=gpt-image-2.6-sunburst; n=1; quality=medium; complexity=high; size=704x1536; background=opaque; output_format=png.
 
Append the following to the existing prompt immediately after 'Fit fabric to the fixed anatomy with realistic gravity, folds and matching studio light.' Keep all other text, inputs, masks and fields unchanged.

> For this try-on the requested styling is regular, moderately close to the fixed adult torso, not oversized. Keep the shoulder seams near the natural shoulder points and avoid excess width at the upper chest and sleeves; preserve the authentic product cut, neckline, sleeve length and natural hem. Fabric follows the body's contours with moderate natural ease, not stretched or skin-tight. Preserve the print and all exact Hebrew lettering, artwork dimensions relative to the shirt, and original folds and texture. Do not change the anatomy or camera to achieve the fit. Keep the existing uniform neutral light-gray background.

The preference is the owner's desired visual fit of this example, NOT a fact about the real garment's physical sizing. Product evidence is insufficient to infer a labeled fit with high confidence. Later generalize by using Fit Contract category and product metadata rather than forcing this preference on every product.

## Background policy for new products (not tested)
Estimate solid product colours from product segmentation/metadata and choose a neutral or contrasting hue with large color/luminance separation from the garment's edge palette. Avoid colors similar to skin if skin modules need separation. Dark cloth: 10C gray is a documented candidate. White clothes: darker or contrasting background may help. Uncertain or multi-colour cloth: report uncertainty; no extra paid call unless approved. Do not alter existing 10C background for the single-factor test.

## Acceptance
Quick raw comparison (aligned, same source size): shoulder envelope 212 px in R5 vs 253 in 10C, chest 222 vs 231, waist 191 vs 194, central length 344 vs 348; measure with same rig-relative 2D proxy. These are diagnostic comparisons, not synthetic exact physical limits or per-item runtime gates. Review collar, shoulders, cuffs, hem, Hebrew print, folds, hands/face/hair, all independently. Frozen original gate remains mandatory for any future product integration; masked registration is research alternative pending wider validation. Keep raw output immutable. Compile with AR2 + E2 only if confidence checks pass. Render with all three pants/four backgrounds. Ask owner to compare against R5 and 10C. Do not use new upload attempts, begin 5x5 or merge to main.
