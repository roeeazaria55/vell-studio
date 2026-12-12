# VELL 6.0 acceptance checklist

Baseline development commit `23b7a2d4118d2c71fe6e456bbc8cf59186d78843`. Sites was serving version 43 at audit. Each garment acceptance requires its real source, stored provider output, and full-resolution composites. Catalog controls measure the local render path.

| Priority | Checkpoint | Required acceptance evidence |
| --- | --- | --- |
| P0 Male | Local fitting and comparison added for transparent short sleeves. The green Sunburst image requires owner access. | Compare the Dec 3 green shirt and the France and Maccabi regressions at 1360 × 2048 with denim, tailored and cargo. Verify neckline, cuffs, shoulder volume, original face, hands, no prior garment showing, print and seams. Save, leave the look, return and refresh. |
| P1 Fabric only | Alpha-based neck and shoulder registration, stretch and coverage gates, local adjustments, independent anatomy and full-size review. Calibrated for short sleeves on the existing male reference. | Real transparent outputs with close and loose cuts, visible logos and contrasting necklines. Verify texture and sleeve alignment. Verify a rejected fit leaves its stored provider output available for local retry. |
| P2 Female | Original eight looks and existing Female Regular saved-fit preview retained. Production scan and outfit paths still require implementation and calibration. | Owner-approved capture, upload, fit, save, switch and refresh for each female category, including skirt or dress, with occlusion verified at full size. |
| P3 Bottoms | Three existing catalog trouser choices remain available. Personal bottoms scan and fitting are outstanding. | Independently capture, fit and save a personal top and each lower-garment category. Check waistband, hip overlap, knees and hems. |
| P4 Layers | Top and preset trousers compose locally. General layer ordering, tuck modes, skirts, dresses, jackets and footwear require further work. | Replace each garment independently with overlap, tuck and loose silhouette cases. Match known base pixels and verify transitions without provider dispatch. |
| P5 Bodies | Six asset prompts, the reference inventory and calibration requirements are in [Body Master asset delivery](body-master-delivery.md). | Deliver and review the six masters, calibrate both pilot masters, and establish independent landmark and anatomy masks per rig. |
| P6 Cross-rig | The existing Female Regular saved-slot reader is retained. General deformation, cache population and cross-rig qualification remain outstanding. | One independent garment, distinct versioned fits on supported rigs, successful refresh and reload, and a visible failure when the calculated fit exceeds quality limits. |
| P7 Wardrobe | Atomic publication of complete uploads, per-generation cache keys and retryable deletion. Historical review images remain referenced in R2. | Run full owner cloud acceptance for source retention, rename, deletion, duplicate suppression, simultaneous device writes, account isolation, lost responses, Library and last-look restore. If rolling back the fitting algorithm, keep the storage reader that supports generation keys. |
| P8 Workflow | Existing Studio flow and owner gates retained. The new local fit is available in the owner Quality Lab and may be saved after visual review. | Confirm camera/gallery through approval, review and keep/discard on both characters. Owner approves a new default when garment quality passes. |
| P9 Original design | Catalog visuals and effects retained. Chromium Pixel 7 emulation exercised look selection, Undo, Redo, View, Library save and refresh, and Randomize using original male assets. | Confirm original female catalog, History and the full effects and transitions on physical Android. |
| P10 Performance | Initial full-size catalog fetches in the local Android emulator fell from 8 to 1, from 1,274,598 bytes to 207,222 bytes. Parallel writes replace sequential uploads and subsequent object-head loops. | Measure local fit, cache hit, network transfers, write-to-ready, reload and animation on physical devices. Verify approximately two seconds for save on a good network after the garment is ready. |

The green trial reserved $0.50 and completed on 2026-12-03 at 12:16 UTC. This change makes no paid request and leaves approvals and limits intact. Verify dispatchable quota through the owner session, independently of historical reservations.

## Personal trousers and local top checkpoint

- Studio accepts transparent short-sleeve shirt cutouts without AI. For full-length trousers it accepts a transparent image or a flat-lay on a plain contrasting background. The local fitter checks the waistband, leg separation, mask holes and stretch, then preserves the independent upper slot and wardrobe state when selecting the lower slot.
- The bottom slot uses D1 migration `0011_personal_bottom_slot.sql`. Apply it before deploying the updated Worker to any Sites environment backed by D1. Preview on the Cloud fixture server stores items in the current browser.
- Desktop Chromium verified gallery to local fit to keep, both garments restored after reload, access denied from a second test account, and zero provider requests. The harness used real catalog-derived cutouts with SQLite and temporary object storage. Test ordinary standalone trouser photos, other cuts, physical phones and authenticated R2/D1 before acceptance.
- The Quality Lab can align a legacy and local render and export full-resolution registration, rendering and face measurements. Complete the nine-composition matrix with the three actual R2 sources.

## Compositor measurements

Seven paired runs in local Chromium with Pixel 7 viewport and touch emulation used the existing catalog-derived short sleeve and trouser cutouts. Each pair used fresh browser contexts and alternated the order of the old and new builds. Durations exclude image fitting, cloud operations and the Studio wipe. Sequential and concurrent output PNGs had identical SHA-256 hashes.

| Operation | Previous median and range | Updated median and range |
| --- | ---: | ---: |
| Cold catalog composition | 168.0 ms (153.6–388.8) | 162.4 ms (147.5–238.9) |
| Cold personal trousers with shoe plate | 172.4 ms (160.2–275.8) | 162.1 ms (144.9–185.1) |
| Change catalog trousers, uncached result | 80.8 ms (77.0–107.2) | 82.4 ms (78.4–127.0) |
| Warm catalog composition with a fresh encode | 43.0 ms (39.3–46.6) | 45.0 ms (41.0–54.0) |
| Reuse an encoded composition | 0.1 ms (0.1–0.4) | 0.2 ms (0.1–0.2) |

Cold personal trousers ran first in a second set of seven fresh-context pairs. The cached anatomy bitmap is 1360 × 1210, with an RGBA storage footprint of about 6.58 MB, down from 11.14 MB. Cold drawing, including mask construction, went from a median of 76.0 ms to 60.6 ms. End-to-end timings overlap between builds. In a separate local Studio workflow with SQLite and temporary object storage, discarding a preview restored the saved outfit from cache. PNG encodes for unused trousers dropped from two to zero.

## Physical Android evidence

1. Record the deployed revision, Android and Chrome versions, device model, network, and test account. In Chrome DevTools over USB, open the Network panel with Preserve log enabled. For the cold-cache run, use a new Chrome tab with HTTP cache disabled and a test account with its own saved outfit. Keep that account’s wardrobe data intact.
2. Open `/preview`. Record the time until the saved outfit appears and the number of garment-image transfers. Switch to a catalog look, return to the personal look, and switch between supported trousers. Record time until display, composition and display-decode timings from Studio diagnostics, and any transfers or visible animation stalls.
3. Capture and upload a personal top and separate trousers using the supported profiles. Start the save timer when tapping **Add to wardrobe** after the preview is visible. Record elapsed time to the successful wardrobe response and separately to the stable displayed outfit. Count image transfers and rule out duplicate writes with the Network panel. Use different garments for three new-upload measurements on a good connection and record the median and range. The cloud write target is about two seconds.
4. On the owner Quality Lab, reprocess an existing stored case. Inspect all trousers at full size, export the JSON QA report, and save the baseline and fitted image panels. Record the case, profile, rig, item, revision and review result alongside the timings. Keep face and anatomy measurements with the visual review of collar, shoulders, hands, waist, seams and hems.
5. Test refresh, editing, taking the garment off, switching accounts, and losing connectivity during a save using test items. Record the recovered state and any retry. Record provider request counts for the run and keep each emulated and physical-device result labeled separately.
