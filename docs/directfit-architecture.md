# DirectFit 2 | experimental VELL 7

Enable only in the private owner Lab with /quality-lab?directfit=1. Omit the query to hide. No Studio rendering switch, migration or automatic adoption. Deploy matching server and clients together because dispatch now requires a fingerprint. Revert the branch changes together for rollback.

## Contracts

Previously, the paid prompt asked for visible neck, arms and hands. The isolated-fabric experiment was dry-run only. The only active architecture is now `garment-only`, version `garment-only-v2`. Old architecture names and stale fingerprints fail before provider lookup. Both edit endpoints use one ordered multipart builder. SHA-256 binds profile, rig, version, fields and ordered file names, types and byte hashes. HTTP multipart boundaries are transport-specific. Owner approval, quotas, reservations and explicit retry checks still apply.

For owner preflight use GET /api/garments/experiment?action=preflight&id=CASE. Image 1 is base.webp, image 2 is the source garment. The request uses gpt-image-2.6-sunburst, n=1, 1024x1536, medium, transparent PNG, no mask. The active trial covers tee, tank and hoodie. Confirm the displayed prompt and fingerprint for each paid attempt. Live provider support and fidelity remain unverified.

Raw results remain evidence. Before accepting a layer, the browser checks alpha, collar, exposed skin and side geometry, then checks the fitted layer again. A mask cannot rescue a failed provider frame. These heuristics can misclassify fabric or miss objects. Inspect seams, cut, print, text, logos, openings and body alignment manually. Server review checks the submitted verdict and RGBA header, without independently classifying pixels.

Maccabi has a transparent V-neck and empty sleeve exits. France has an opaque gray cap, skin, arms and hands. The Quality Lab compares both against a candidate. The [local Maccabi replay](directfit/maccabi-local.png) uses the supplied PNG and local anatomy. It is a compositor test. No new generation was used.

## Replay asset

studio/directfit-lab.js reads the selected owner's stored case or a local VELL store-only ZIP. quality-bundle.js checks lengths, CRC and manifest SHA-256. Integrity checks cannot attest origin. Local input is untrusted and has no account privileges. Export includes original source if present, result, optional fabric alpha, reference, registered layer, grayscale alpha visualization, comparison renders, crops and manifest. Manifest keys include assetId (layer digest), ownerId (null locally), category, rig, anchors, scale, occlusion, engine, quality trace, sourceHash, outputHash, caseId, promptVersion, model, usage and providerRequestId. Missing provenance stays null. Same-tab pairing uses the last valid layer per category. Reload from ZIP. Do not commit private evidence.

studio/directfit.js uses full-frame uniform conversion to 1360×2048, centered horizontally, with up to four pixels per side of aspect mismatch. For 1024×1536 tops the shared fabric fitter aligns the neckline and hem from source pixels, preserving the same vertical scale below the collar. Reject missing coverage, incompatible rig or waist, unsupported mode and significant spill. Base anatomy is clipped using rig geometry. Fixed catalog cuts and shoes, contact shadow, upper layer and foreground hands use native coordinates. No learned inpainting. Separate hand and upper passes avoid double alpha. Approval and rejection are local review records only. No DirectFit item enters the normal wardrobe, even if marked approved. Legacy quality semantics remain for existing saves.
