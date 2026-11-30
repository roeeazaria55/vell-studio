# VELL Character Studio

## Original composition

The scene background sits in a fixed viewport layer. The desktop UI and the model use a 1600×900 coordinate system that scales uniformly to the viewport. The figure box is 440×663 at (580, 72). Full-body images fit that box with bottom-centre alignment. Build, height, and breathing transform around the foot baseline. The camera uses the `modelWrap` transforms for full, mid, and portrait views. Pointer movement offsets the background by up to 11 px horizontally and 6 px vertically, and the figure by up to 5 px horizontally at stage scale.

All original images are served from the existing CDN via its WebP transformation service. The eight female wardrobe masters measured 1360×2048. At alpha 128, their crowns fell in rows 25–30 and their foot baselines in rows 2016–2029, with garment-dependent silhouette widths. The profile and film thumbnails use the same square portrait crop at (500, 46) with a 360 px source width. The original images and crop stay in use for Female. The photographic room and floor are a separate plate. A blurred radial gradient gives the model a shared contact shadow. Realism filters apply to the image and room, and the selected grade changes the colour and masked tint of both.

The original scan and incoming wipe each ran for 1.05 s with `cubic-bezier(.7,0,.25,1)`. The incoming layer previously drew above the intact old silhouette. The renderer now clips the outgoing layer down to the same boundary, so a wider old garment disappears behind the line. A decode check completes before the transition starts. If requests arrive during an active scan, the current scan finishes and only the latest decoded request can start the next one. The stage, timing, glow, tint masks and transforms are shared by the character packs.

## Preparing another character pack

1. Generate one transparent full-body photograph with shoes included, frontal pose and neutral, cool overcast lighting. Edit clothes and shoes using that photograph as the reference each time. Preserve the head, hands, pose, focal length and framing.
2. Inspect alpha over light and dark backgrounds. Use the largest connected component above alpha 85 to locate the subject, preserve a four-pixel margin for antialiased edges, remove residual haze below alpha 16 and remap remaining partial alpha. Keep empty space between limbs transparent.
3. Locate the eyes and nose against the reference using normalized cross-correlation. Register each image with uniform scale and translation using the face match and the last sufficiently opaque shoe row. The male exports share a 1360×2048 frame, a centre line at x=680 and a shoe baseline at y=2026. Use a shared registered head above y=275, blending into each asset over the next 38 pixels to preserve identity at the collar.
4. Export full RGBA WebP masters and separate 360 px wide grid thumbnails. Check silhouette edges, hands and shoes at full scale. Set portrait coordinates and garment hotspots explicitly in the pack. Test forward and reverse wipes between every pair, then exercise rapid selection, character switching, Library restore and smaller viewports.

The male pack includes a neutral reference and eight wardrobe masters. The generated sources were 1024×1536. The delivered frames are resampled to 1360×2048 during registration. A shared head plate preserves the face across outfit edits and shoes vary with the outfit.

## Studio state and integration points

`characters.js` resolves each character's look catalog, source URLs, portrait crop, identity, height baseline and garment anchors. `male.js` contains the male catalog and local asset resolver. `body.js` owns the 150–200 cm range and four visual build presets. Width and height transforms approximate a visual fit around each character's own authored dimensions. The Body controls preserve the original framing options. Actual changes to anatomy need alternate body assets or generated assets.

History keeps complete snapshots, including the selected character. Favourites and cart entries are namespaced by character. Library cards resolve their asset from the saved character and retain look, height, build, framing and grade. Saved cards persist in local browser storage. The original Library kept saves in memory. Older snapshots with numeric favourites and build values are normalized when loaded.

`future-inputs.d.ts` describes Custom Character intake, garment classification and cutout, wardrobe look composition and a cancellable server try-on contract. A future server adapter should keep provider credentials server-side and obtain approval before transferring personal images or incurring charges. A generated result should enter the studio as a registered asset and use the same decode and wipe transition. These integration points have no active provider or upload UI.

## Local wardrobe

Outfits provides separate Looks and My Wardrobe views. Capture uses the phone's rear-facing camera when available, with a native image capture input as a fallback. Gallery files are retained byte for byte. Live captures are stored as JPEG files at the camera stream's frame dimensions. The editor checks whether the browser can decode the image before enabling a new save.

The `vell-wardrobe` IndexedDB database has independent `garments` and `outfits` stores. Garments retain the original file, an ID, category, title and creation time. An outfit references garment IDs, with one slot each for top, bottom, outerwear and shoes, and a list for accessories. Each character has its own current outfit. Deleting or recategorizing an item clears affected references in the same transaction while preserving the other slots.

The runtime `GarmentEngine` supplies local storage operations. The `GarmentRenderProvider` contract in `future-inputs.d.ts` is the boundary for a future server-side image-processing and try-on integration. The current wardrobe selection only updates the outfit record.
