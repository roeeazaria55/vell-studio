# VELL 6.0 body masters

## Reference inputs

Use the experimental masters as the input images and the original Studio catalog as a second visual check for identity, lens, lighting and pose. Keep the supplied reference files with the delivery so calibration can be reproduced.

| Reference | Source |
| --- | --- |
| Male Athletic `VELL_Body_Master_v1.png` | Existing VELL Engine Sites asset. Retrieve the original from the owner’s project files. |
| Male catalog neutral and Athletic | [Neutral reference](../studio/assets/male/base.webp), [original Athletic look](../studio/assets/male/athletic.webp). The catalog images confirm the face, camera and pose. |
| Female Regular `VELL_Female_Body_Master_v1.png` | [Original 1360 × 2048 master](../studio/assets/masters/VELL_Female_Body_Master_v1.png). SHA-256 `e1711f71353ef27e7cfd7b8237b3e1241220ece3f6ba008a29a274ab7bc2376f`. |
| Female catalog | The eight original looks and their sources are listed in [the female catalog](../studio/characters.js). Use Denim Maxi and Lilac Run to check identity, framing and the original lighting. |

## Image-edit prompts

For each row, attach the corresponding experimental master, then use the shared prompt followed by that row’s physique direction. Mask the edit region below the jaw, feathering only enough to blend skin at the neckline. Keep the protected face and hair pixels from the reference in the final export. Generate each shape independently.

> Create one photorealistic full-body reference plate for VELL Studio from the attached character reference. Preserve this adult character’s exact face, hair, skin tone, expression, frontal camera, lens, lighting, scale, head position, stance, hand orientation and ground plane. Rebuild realistic anatomy below the jaw using the physique direction below. Keep the arms relaxed, with visible separation from the torso, and preserve natural fingers, wrists, knees and ankles. Use plain opaque close-fitting matte neutral athletic basics, with a sleeveless top and fitted mid-thigh shorts so the joint contours and lower legs are easy to see. Keep the reference footwear shape and floor contact. Return the full figure on a transparent 1360 × 2048 sRGB RGBA canvas, with clean antialiased edges and empty alpha between limbs. Include a single person and a single instance of each limb, with no text, props, background or baked floor shadow.

| Output | Input reference | Append to shared prompt |
| --- | --- | --- |
| `male-slim-v1.png` | Male Athletic | Give the character naturally slender shoulders, torso, hips and limbs, with proportionate joints and understated musculature. |
| `male-regular-v1.png` | Male Athletic | Give the character a medium frame with balanced shoulders and hips, moderate torso depth and naturally proportioned limbs. |
| `male-broad-v1.png` | Male Athletic | Give the character a broader chest, waist and pelvis with fuller upper arms and thighs. Preserve natural joint proportions and observable arm separation. |
| `female-slim-v1.png` | Female Regular | Give the character a slimmer frame through the ribcage, waist, hips and limbs, preserving natural body proportions. |
| `female-athletic-v1.png` | Female Regular | Give the character an athletic frame with stronger shoulder definition, a naturally proportioned torso and more defined thigh and calf musculature. |
| `female-broad-v1.png` | Female Regular | Give the character a broader ribcage and pelvis with fuller upper arms and thighs. Keep the silhouette anatomically natural and the hand position readable. |

## Calibration delivery

1. Record rig ID, asset version, reference filename and SHA-256, export SHA-256, dimensions, source rights and orientation. Retain the source render and final RGBA export.
2. Measure landmarks independently on each export. Record unscaled pixel coordinates from the top left, with left and right described from the viewer’s perspective. Include neck base, collar sides, shoulder tips, armpits, elbows, wrists, waist sides, hips, crotch, knees and ankles.
3. Supply aligned grayscale masks for protected face and hair, neck, torso, each arm and hand, each leg and footwear. Document the front-to-back order at hands, cuffs, waist and hems. Preserve alpha at soft silhouette edges.
4. Inspect the full export at 100% over light and dark backgrounds. Provide a contact sheet and unscaled views of collar, each shoulder, cuffs, waistband, crotch, hands and hems. Compare the original master and the new export at identical scale. Check for identity drift, extra limbs, holes between layers, jagged alpha, generic-looking textures and visible seams.
5. For each rig and intended category, record the garment ID, rig ID, engine version, selected layers, raw source and full-resolution composition. Exercise independent upper and lower replacement, untucked and tucked waist order where supported, deletion and restoration after refresh. Verify the same real garment can be moved to a second calibrated body without another provider call. Inspect the print, collar, arms, waist and hems before marking that combination visually verified.

Apply the same calibration checks to both existing experimental masters. The Athletic catalog shorts reveal the visible waistband only. Their matte cannot establish the hidden waist or provide missing leg anatomy. Acquire reviewed source art for the concealed areas before accepting shorts on that body.
