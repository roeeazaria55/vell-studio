# Catalog control | rejected

![Legacy denim, DirectFit denim, DirectFit tailored](directfit/control.jpg)

Left to right, the same isolated tee through Legacy with denim and DirectFit with denim and tailored trousers. The incomplete left render demonstrates contract mismatch on a fabric-only input. It does not represent the quality of a real paid legacy response.

![Left cuff gap on transparent background](directfit/cuff.png)

One catalog tee, zero accepted, one rejected for a cuff gap. Two of three combinations rendered. Cargo rejected for inadequate waist overlap. Zero real provider pairs available, so real visual acceptance is undefined. The mask is a test-only approximation. The control reuses the isolated layer as source and result. Do not infer provider fidelity or assign the cuff defect to OpenAI.

[Export manifest](directfit/control.json) records the final run. Local comparison took 3.08 s in headless Chromium. No API requests. Chest patch 300×350 unchanged. Full upper 290 rows, left hand patch, denim leg and former trouser stripe patch compared bytewise. A separate tailored trouser crop paired with the tee preserved a leg patch. No full-body certification.

Run node engine/fixture-server.mjs then CHROMIUM_PATH=/usr/bin/chromium node engine/tools/directfit.cjs with Playwright available. The test exports /tmp/directfit.zip. It also rejects corrupted evidence, clothed full-frame input without a fabric mask, wrong rig, missing overlap and tucked mode.
