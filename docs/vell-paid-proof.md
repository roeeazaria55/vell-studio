# VELL garment scan proof

The proof tests whether a paid image edit can supply a usable garment-only asset for VELL’s local fitting and compositing. Each case uses a real, owner-approved photo and a reference for the selected scoped rig. VELL keeps the raw result and repeats registration, outfit changes and refresh locally.

## Reuse and eligibility

Download and inspect the stored green Sunburst result, France jersey and Maccabi case through the owner session first. Run the green result with denim, street and night trousers at full resolution. Keep the original and compare the current local fit with the baseline using the same input. This stage has a $0 provider budget.

The published Sites version was 43 at audit. Its D1 records hold four quality experiment reservations, three flagged `first_trial` and one Garment Only reservation for the green shirt. Two provider calls completed and two returned HTTP 400. The VELL development dispatcher allows three first-trial reservations within five shared reservations. Its calculated capacity is `min(3 − 3, 5 − 4) = 0`. The owner session must confirm dispatchable quota on the deployed server. A separate historical count of four unused Garment Only trial slots does not confer authorization or capacity in the checked-in dispatcher.

The plan below is conditional on a separately approved quota and dispatch path. Six new paid cases exceed the current five-case lifetime ceiling even with an empty ledger. Preserve existing reservations, owner checks and stored results. Require explicit owner approval for any allocation change and separately for each call. If the owner approves fewer cases, run only that many in order. Keep a case ineligible if a compatible stored result is available.

## Cases and spend

| Order | Owner-approved personal photo | Evidence required |
| --- | --- | --- |
| 1 | Dark short-sleeve shirt with a bright chest logo on a light surface | Preserve logo, collar, shoulder shape, arms and hands. Try the saved shirt with three original lower garments. |
| 2 | Straight denim on a textured floor, waist and hems visible | Preserve fly, pockets and seams, place both legs over the original shoes, and combine with case 1. |
| 3 | Light crew-neck shirt with fine print on a warm-toned surface | Check print, neckline, pale edge halos, original face and exportable alpha. |
| 4 | Dark slim trousers with low contrast against the background | Check fabric source pixels, separate legs, knee placement and preservation of dark leg boundaries. |
| 5 | Loose or long-sleeve shirt on a cluttered background | Verify the intended garment is picked and the sleeves and wordmark survive. Use visual review only until its rig/category compositor qualifies. |
| 6 | Wide full-length trousers with asymmetric folds | Check width, hem geometry and shoe overlap. Toggle the saved top without regenerating the trousers. |

These are selection criteria for the six owner-supplied photos. No private photos have been received. The first candidate is the existing VELL image-edit API binding `gpt-image-2.6-sunburst`, using one garment-only edit at medium quality and 1024 × 1536 for each eligible case. The current dispatcher has no authorized trouser or female fit path. The six-call trial needs a scoped new allocation and a validated garment-only request contract. Use the stored Sunburst result for a free direct-try-on comparison when the owner can export it. Additional generative calls are outside this proposal.

Use one transparent PNG output per call. Reserve at most $0.50 per approved call, or $3.00 across six calls, within the proposed $5 maximum. The $0.16 figure in VELL is a historical estimate from reference token usage. Before approval, confirm the current model, input dimensions and maximum price with the provider. If the maximum provider charge cannot be bounded at $0.50, leave the case blocked. Record the reservation and the attributed actual charge separately. A timeout or ambiguous provider result consumes its reservation. Inspect durable storage and diagnostics without automatically retrying. Case-level acceptance must pass before moving to the next dependent case. Skip a case if the target rig or garment-category Studio path has no working local fit.

## Acceptance and stopping rules

- Record photo and result digests, rig, model, prompt version, request ID, engine version, reservation, token usage and confirmed charge when available. Retain the original photo and raw provider result under owner access.
- At 1360 × 2048, compare the original body, the raw alpha, the local fitted layer and the complete outfit. Require identical pixels in the protected face and hands and review neckline, shoulders, prints, contours, contact shadows and every visible opening. For trousers and skirts, inspect waist overlaps, knees, hems and covered legs. Check the source logo at full size.
- Reject a raw result containing duplicated anatomy, missing cloth, changed print, cropped edges or opaque space where an opening belongs. Preserve it and try local correction. Reject rendering if local alignment or layer visibility checks fail.
- Save each accepted item separately, round-trip through an original look and refresh. Record asset download counts, fit and cache-hit time, and save-to-ready time. Confirm no new provider request during fit, outfit changes, body switches or refresh.
- Stop on missing approval, a quota or spend gate, an ambiguous provider response, or a geometry or quality result the local pipeline cannot correct. A rejected output is evidence about that case. A new paid attempt requires a fresh decision and approval.

## Local inference feasibility

This cloud workspace exposed three x86-64 CPU threads, about 9.7 GiB of RAM and no GPU device at audit. FASHN VTON v1.5 documents roughly 2 GB of model weights plus a roughly 244 MB parser and falls back to float32 on CPU. Its output is a dressed-person image. This makes it an offline research comparator with a different output contract. The bundled parser also inherits noncommercial NVIDIA SegFormer terms. IDM-VTON provides CC BY-NC-SA code and checkpoints and synthesizes a dressed person. Neither has been run in this workspace. [FASHN VTON](https://github.com/fashn-AI/fashn-vton-1.5) · [FASHN parser](https://github.com/fashn-AI/fashn-human-parser#license) · [IDM-VTON](https://github.com/yisol/IDM-VTON#license)

Promptable segmentation and photo matting can produce an alpha layer from visible source fabric without redrawing the body. Fabric hidden behind folds or occluders still requires another reference or synthesis. The benchmark uses the local extraction and compositor already in VELL. [Technique and licensing notes](vto-techniques.md)
