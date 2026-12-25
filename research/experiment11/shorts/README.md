# Experiment 11B — Automatic short-pants compiler
Research extension of VELL Wardrobe Engine v1.0 RC1; no change to historical upper/long-lower compiler, rig, site, provider or quality gate. The signed report retains parent compositor engine ID with explicit compilerVariant vell-short-lower-v1.0-rc1 and subtype shorts. The Site already accepts compatible lower-format layers.
Reason: both staged lower inputs show shorts, but existing lower prompt says long pants and lower validation only covers long pants. No paid attempt made for either. This route was created after the real input category was seen; subsequent validation is not a blind test of the old engine.
## Method
- Crop the original rig edit mask at the generic knee envelope, protecting lower legs; use a category-specific "shorts, not long trousers" prompt. Preserve authentic length/cut, pattern, color and hands. Unknown product fit/color remains unknown; gray controlled backdrop used for unknown/mixed. No product-specific conditions.
- Reuse frozen background-masked anatomical similarity registration; no anisotropic warp.
- Determine waist-connected cloth support, independently estimate skin chroma from unaffected legs, inspect border-connected backdrop and known anatomy-master silhouette. Preserve original RGB and avoid background-colored pixels by considering local context, not black color alone.
- For shorter designs, only allow a bounded skin patch supported by continuously connected leg anatomy and source RGB. If hidden old shorts remain uncertain, reject unchanged quality gate (80 px). Preserve explicit masks and pixels.
- E4 edge cleanup, front/protected original RGB, standalone layer+occlusion using S1. No full screenshot substitute.
## Offline evidence
- Six synthetically recolored/extended rig shorts, covering light/dark, high contrast and pattern: technical pass and 1.0 synthetic ground-truth IoU. These are artificial fixtures, not generated or photographed shorts.
- Shorter simulated hem fails missing-master-shorts (119 uncertain px); dark fabric against black, skin-like fabric, unchanged garment, and 3 historical long pants rejected. Do not claim arbitrary shorts support.
- After registration resampling, a spurious thin strand from the antialiased leg boundary reached crop socket. Mixture evidence from independently known skin/background and master silhouette fixed the specific failure without weakening crop or changing original long compiler. Three valid transforms pass, 2 deliberate bad transforms reject. Earlier results in ablation-v1.
- 30 synthetic-lower combinations across all 5 real uppers, 500 CPU switches, P95 25.65ms, no protected/front RGB differences across 683,520 tested pixel comparisons, unchanged hashes, no nondeterminism. NOT smartphone or actual new pants results. Synthetic visual review shows geometry, not proof of material quality.
- No API calls, no used trials, no additional cost. Two new photos pending. Each one-shot request estimated $0.043, no retry. Real output may fail; do not imply guaranteed success. Start with simpler denim shorts, then compare and request visual acceptance. Report and preserve all failures.
## Run with the Experiment 11 package
Within eleven/:
- python shorts/validate.py
- python shorts/full_validation.py (fresh evidence output directories)
- python shorts/robustness.py
- node shorts/composition.cjs (requires newly accepted upper asset and historical assets)
- python shorts/prepare.py --source NORMALIZED.jpg --out NEW_REQUEST_PATH (free, no network)
- shorts/runner.py --prepare --job ID is free; --execute requires job-specific owner approval file, existing credentials via secure env and one atomic reservation. No provider retries. Request exact content hashes on disk. Never commit secrets, real user photos, or preflight multipart bodies.
