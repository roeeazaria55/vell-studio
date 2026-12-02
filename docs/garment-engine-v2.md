# Garment Engine V2

The private Quality Lab loads the original garment and the France jersey output from the authenticated recovery route. It reprocesses the stored output in Canvas and compares both registrations using the same production compositor and trousers assets. The Studio keeps previously saved layers and its existing rendering and scan paths.

The legacy registration removes detached alpha regions, aligns the silhouette, clips the waist and keeps wrist coverage. V2 adds a profile-controlled collar and shoulder zone with a bounded vertical transform. A second zone applies one uniform vertical transform across the printed torso to avoid shearing text and graphics. The original neck patch and body plate supply the face and collar junction. The upper plate still combines fabric and visible skin. Elbow and hand landmarks on its diagnostic overlay are silhouette-based estimates.

| Profile | Intended fit | Validation |
|---|---|---|
| T-shirt | Short sleeve and straight hem | Experimental |
| Polo | Short sleeve with collar zone and natural hem | France collared jersey benchmark only |
| Tank top | Open armhole with no sleeve | Experimental |
| Hoodie | Long sleeve with banded hem | Experimental |
| Jacket | Long sleeve with open front | Experimental |

Profile descriptions record the intended mask and fit. The current implementation still shares the base occlusion path, with separate waist cuts for short and long sleeves. The lab exposes alignment landmarks, counts for torso and foreground coverage, foreground bounds and vertical / horizontal scales. Inspect full resolution images to judge texture, logo, edges and seams.

## Five-garment experiment

Use one real example per profile. Select a plain crew-neck T-shirt, a textured polo, a tank with large armholes, a hoodie with cuffs and a zip jacket with an open front. Use the same reference rig and all three trousers for every example. Record stretched graphics, coverage, halos, sleeve intersections and waist seams before deciding whether a profile is supported.

Keep a manifest with the input image key, profile, immutable prompt and model version, provider request ID, processing time, usage and actual cost where exposed, raw output key, layer key, quality decision and failure reason. Keep failed cases and render them again from the stored result when possible. No request is queued or dispatched by this lab.

Before running a paid case, show the input, model, prompt and requested cost ceiling to the owner. A future paid worker must reject requests that lack a case-specific approval or exceed the remaining budget and atomically record a reservation before dispatch. The legacy one-call trial remains independent. The planning helper records a per-case budget and an unset case-specific approval field. It does not reserve funds or authorize the legacy dispatcher.


## VELL 4.1 controlled experiment

The owner-only experiment route stages cropped inputs in R2 and records cases in D1. A case ID is derived from the source bytes. Its first profile is retained on duplicate staging. Dispatch requires the independent VELL_EXPERIMENT_DISPATCH approval switch, a configured VELL_EXPERIMENT_BUDGET_CENTS balance, a VELL_EXPERIMENT_CASE_CENTS reservation and explicit confirmation for that case. The quota transaction limits the whole experiment to five reserved dispatches and caps the sum of reservations. Provider errors and ambiguous responses retain their reservations. The configured cents are operator-supplied ceilings for reservation accounting. Provider billing is not returned by the image-edit endpoint.

The raw result is written before a successful dispatch response. The lab can reopen a case from R2 without dispatching again. Reviews store the processed layer and comparison render with registration and decision metadata. Owners may send a visually reviewed garment to the existing wardrobe after composition succeeds for all three trousers. Independent jacket layering remains unvalidated.

## VELL 4.2 first trial

Stage a T-shirt, tank top or hoodie from the Quality Lab or the owner's Studio scan dialog. The lab shows the $1.50 total and $0.50 per-case USD reservation ceilings before activation. Activation records consent without dispatching. Each paid edit requires separate confirmation. The first round has three slots, one per profile, within the lifetime limit of five. The two remaining slots are unavailable through this flow. Actual provider charges are not returned by the image edit endpoint. The stage, recovery and review routes can be used while the trial is inactive.

## VELL 5.0 fixed-rig experiment

In the private lab, choose the stored France benchmark or the completed Maccabi case, choose your trousers and enable **Experimental fixed rig / garment only**. Use **Reprocess stored result**. It runs locally on the existing raw result. The fixed plate uses the original base asset for head, neck and arms, a short-sleeve skin exclusion mask on the registered garment, existing trousers shadows and an original-hands foreground pass. The body asset includes a shirt and is not a clean anatomical plate. This is a short-sleeve benchmark. Long sleeves, tanks, independent jackets and fabrics close to skin tones need dedicated masks or geometry. Experimental results cannot replace production wardrobe assets from the lab.

Owner preflight supports `architecture=garment-only` for inspecting the future transparent garment-only prompt. This option generates no image. The production paid request and eligibility rules remain unchanged.

The Studio can adopt a reviewed result by reference. It stores content-addressed layers in R2, verifies source/raw/layer on wardrobe adoption and retains private ownership checks at read time. Adoption sends JSON instead of re-uploading the three existing images. The Studio also seeds the composite cache with the already verified preview. Archived review files remain available after wardrobe deletion.
