# VELL Experiment 11C — automatic waist-socket recovery
Development replay of one already-rejected real denim-short item; **not** a blind test or owner-approved outcome. No provider call, no per-item mask or manual edits. Original compiler 11B RC1 unchanged. Keep the 80-pixel uncertainty gate and conservative patch limits.

## Results
- Initial uncertainty 459 → candidate 53; 406 additional pixels assigned to connected local anatomy, not fabric. Exact garment mask SHA-256 unchanged. Garment area 64,894, stability 0.99688. Technical status visual_review. Owner review mandatory.
- Old reference tests and new synthetic tests: 17/18 expected classifications; the synthetic 20px dropped waist was conservatively rejected by the 2,500-pixel maximum waist replacement gate. No threshold relaxation. Three valid transforms passed; two deliberately bad transforms rejected.
- 20 actual modular combinations, five shirts and four lower assets including this candidate; 1,000 deterministic local CPU switches (P95 29.25ms), zero protected/front RGB mismatches or asset digest changes. Four background contact sheet is visual evidence; not a phone benchmark or owner approval.
- Backend in-memory tests: 18 passed, including scoped offline recovery, incorrect hashes/manual edits/gate failure, and no duplicate reservation. Recovery is a separate immutable prefix; the paid result, cost, and prior rejection remain recorded. Site production (owner-private trial only) source commit b4cc192233fb3cae418d99e0fcb8fa1de54cf6e6.
- No extra API cost. One paid upload remains. No change to public VELL production or GitHub main.

## Reproduction
Overlay this archive on the verified VELL-11.zip and VELL-11B-denim-trial.zip + VELL-11B-shorts.zip working tree. Dependencies are the existing engine requirements plus OpenCV. From the combined root use `python waist/compiler.py --help`, `python waist/validate.py`, `python waist/transform_validation.py`, `node waist/regression.cjs`. The regression needs the owner-approved upper asset from the private wardrobe (not committed on GitHub). The site backend tests are local SQLite and mock R2. All user images and layers in this research archive remain private; do not commit them to a public repository.
