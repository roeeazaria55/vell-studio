# VELL 21 — Private Beta research gate (2027-01-01)

Rig vell-reference-03-v1; provider/model gpt-image-2.6-sunburst unchanged.
Isolated owner-only preview: https://vell-private-beta-21.modestlace8.chatgpt.site
Site source commit f9803a9710570e6314a400ec4e61ddf1adf0a0fc. Existing wardrobe and main unchanged.
No API calls, no upload attempt consumed; the previous reported remaining trial count is one.

## Architecture and status

- Python 3.12 pinned compiler (OpenCV, SciPy, Pillow, NumPy) uses recovered frozen adapters, not a replacement renderer.
- jobs.py: persistent SQLite WAL, content-addressed immutable source/raw/reports; committed state transition history; actual decode before local acceptance; conditional claims, crash recovery (local compilation only), uncertain paid dispatch quarantined; visual review separates technical success from approval. No provider client is connected. This is a persistent local runtime, NOT a hosted always-on worker.
- daemon.py: run under a process supervisor on an authorized private machine. It can process saved raw while a browser is closed, but no permanent compute host is connected. No provider call or automated paid retry is implemented/enabled.
- Hosted D1/R2 preview: staged drafts (header-only server verification at this point, full browser decoding first); persistent job events, deduplication, cancel/restore, server saved outfits, owner access gate, no client API key. Paid process routes return HTTP 423. The full local decode and compiler must be connected before any approval can dispatch.
- Full generated raw replay: 10/10 reached Quality Review, every layer/occlusion/opening hash matched recorded layer bytes. For 8 cases original product image; for two outerwear cases the exact archived prepared crop was available but original full screenshot was not. Source provenance for those two differs from the original full upload; the raw and all layer bytes match. No visual approval newly implied.
- Layer Fit v2 classifies actual sustained sleeve exposure: 2813 sleeve + 116 cuff px = 2929 outside the prior envelope; 212 consecutive affected rows at >=3 px, width max 24 px. Other tees 0–7 px, no sustained conflict. Retains all 44 known combinations. The four hoodie/coat combinations remain blocked: the outer envelope does not cover the inner sleeve. No artificial clipping, warping or weakening.
- Footwear research: extracts two distinct synthetic shapes into RGBA, preserves source RGB, rejects missing shoe and protected-region changes. Input alignment prerequisite; no real generated footwear output, no accurate ankle/hem/contact-shadow validation, no production acceptance. Shoe swapping not enabled in preview.
- Bench: 5,000 switches using exact frozen 44 renders, zero mismatches or changed asset hashes; computer P95 26.06ms median 15.95ms max 78.85ms, 237MiB peak RSS. Not phone timing.
- 19 JS backend assertions using SQLite and mock R2/D1; local Python tests cover invalid decoded image, unsupported category, restart, raw preservation, uncertain dispatch and 30 concurrent reservation attempts (exactly one test reservation). No paid callback/network calls. Hosted smoke details in hosted21.json if present.
- 5 frozen preflights prepared without dispatch from archived inputs; exact wire hashes in preflight21.json. Source photos and raw kept only in private research archive; previous auth/approval records and API keys excluded.

## Run

From extracted package root:
```
python -m venv .venv && source .venv/bin/activate
pip install -r compiler/universal/requirements.txt
python runtime/test_jobs.py
python runtime/replay.py
python runtime/footwear.py
node layer21.cjs
node bench.cjs
node test_backend.cjs
python runtime/daemon.py --state ./local-state worker
```
The replay imports saved raw into the **same local Jobs.compile** method used by the daemon. Run the daemon alone per state directory, or use `--once`. For a new local draft: `python runtime/daemon.py --state ./local-state stage --kind tee --source /path/to/input.jpg`. Use `prepare --id ID` to prepare (not send) the exact request, and only a trusted archived raw with `replay --id ID --raw /path/to/raw.png`. The site and local DB currently do not sync; this is the explicit remaining infrastructure blocker.

## Next experiment (approval required)
1. First choose one **fresh shirt in an existing category** (strong recommendation) after connecting persistent compute and verifying post-restart, provider reconciliation, and exact per-item request authorization. One generation approximately $0.043 by historical evidence, cost can vary; no retries without permission. Success: upload to automatically prepared request, provider raw durably stored, compiler automatic, owner visual gate, independent garment, all four appropriate lowers. No developer intervention.
2. Layer-aware open jacket: one trial, same historical indicative cost, maintain real product cut but instruct natural ease over a medium-weight inner layer only when compatible. Success: sustained sleeve conflicts gone without changes to inner/outer source shape, 48/48 regression after owner review. If original garment cannot cover the hoodie, report incompatible, not forced success.
3. Low-top sneaker: one trial, historical indicative same-model/same-size cost ~$0.043 (not verified for footwear); preserve rig and unchanged anchor points outside foot, two shoe outputs, original shoe fully hidden, original product texture, 4 lowers and backgrounds. Do not spend until real preflight and exact cost approved.
There is one trial remaining, not three. Experiments 2 and 3 await separate budget/attempts.

## Economics
Historical one-generation planning rate $0.043 (not a quote, not an authorization). 10/25/50/100/250 items: $0.43/$1.075/$2.15/$4.30/$10.75, excluding failures/retries and extraction costs. Swaps have zero generative cost. Storage grows linearly with assets and raw; actual sizes in economics.json. Compute and storage fees are unknown until authorized persistent host selected. Existing managed Sites Worker offers D1/R2 and JS runtime (128MB isolate), not an attached persistent Python process; do not assume native OpenCV or background jobs work there. Options: existing owner-controlled Linux host with a private authenticated tunnel; a separately approved always-on private compute process; browser/WASM can assist but cannot assure continued work when site closes. No new receiving provider or paid service was added.

## Beta decision
NOT beta-ready: permanent private compute, end-to-end hosted job bridge, full server decode, exact paid dispatcher with per-request approval/quota, actual blind phone upload and visual owner approval remain; footwear real test and layer mismatch remain. Existing 44 outfits kept. The preview is a safe isolated lab, not a claim of full autonomy.
