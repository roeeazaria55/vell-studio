# VELL Experiment 10D-v2: controlled fit prompt
One explicitly authorized call, no retry, no use of product upload allocator. 10C reference request and 10D generation plan. Same provider/model and all other input fields and image/mask hashes; only fit instruction added. Prior input/request body SHA256 and new one in request/preflight.json. Provider HTTP 200, one 704×1536 PNG, 18.835 seconds; estimated cost based on recorded usage $0.042212 (not invoice). Raw output preserved. No more generation authorized or performed.

## Fit measurements — diagnostic, not physical sizes
R5 / 10C / 10D v2: shoulder exterior envelope 212 / 253 / 235 px; chest 222 / 231 / 179; waist 191 / 194 / 186; collar central y 427 / 417 / 426; hem central y 771 / 765 / 737; center length 344 / 348 / 311; garment mask area 80776 / 84498 / 70910. The new prompt improved shoulder and collar closeness, but torso is tighter and hem shorter than R5. These are mask-derived 2D proxies and not physical measurements or perfect reconstruction of real garment fit. The original print remains visibly legible but is newly generated, not guaranteed pixel-identical. Single stochastic sample, not causal proof. No garment warp.

## Gate and quality
Exact original unmasked registration gate rejected. Independent masked 10D audit passed and its leave-one-out check passed. Held-out anchors 0.637 and 1.339 px. This is diagnostic-only; do not promote or loosen original gate. Frozen AR2 segmentation stable on this frame; quality retains frozen-registration-rejected. E2 changed 547 exterior edge pixels, no support removed/added, protected or inner pixels unchanged. Visible light fringe persists around sides on black; no claim of perfect quality. New cut is shorter than R5. All combinations need owner visual review. No manual corrections.

## Regression
12 combinations with three unchanged tops, new diagnostic Unit150, and three pants. 504 offline composition switches, P95 96.40ms; zero nondeterministic hashes, assets unchanged, zero differences against master on 273408 front-or-protected comparisons. CPU-only, not mobile speed. Zero AI at swaps. Four background matrices and 3-way collar/waist comparison included. No production changes, no merge, no 5×5 or new upload experiment.

## Re-run offline
In preserved workspace layout: tenctest (10C), tend (10D), tenb(dist). Do NOT run dispatch_once.py again; historical request/reservation records are evidence only. Run process.py with stored raw.png copied to dist/A.png, frozen source/input files in dist, and unchanged dependencies. Run regression.cjs / compose-evidence.cjs from this directory. Site assets independent of matching pants. Private preview diagnostic only. The full archived source files for previous models remain in previous research bundles.
