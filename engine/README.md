# VELL Engine

The server uses a shared Web Request/Response handler. It exposes GET and OPTIONS at `/api/health`. The allowed browser origin defaults to `https://roeeazaria55.github.io` and can be overridden by the server binding `VELL_ALLOWED_ORIGIN`.

## Run locally

Node 20 or later, with no external dependencies.

```sh
cd engine
npm test
npm start
```

```sh
curl -i -H 'Origin: https://roeeazaria55.github.io' http://127.0.0.1:3000/api/health
```

## Run the original studio with test garments

Run `node engine/fixture-server.mjs` from the repository root and open `/preview` on port 3000.
In the studio, choose **Body → Male → Outfits → My Wardrobe**. Scan or upload a photo, select the top type, and confirm the test. Top and trouser selections are independent.
The three fixtures are registered to the original male scans. The tank fixture uses a tee as an undershirt.
The fixture server has no image API route. The browser keeps the source and compiled asset in IndexedDB.

## Deploy to Sites

Use `engine/` as the Sites deployment root. Run `npm run build` with the Studio source and its assets present. The build detects a Studio tree beside the engine files in a standalone Sites checkout or at the parent of `engine/` in the GitHub checkout. The deployment archive contains `.openai/hosting.json`, `dist/server/index.js`, and the full `drizzle/` migration directory, including `meta/_journal.json`. The Worker receives runtime bindings through its `env` argument.

### Rehearse the wardrobe migration

`npm test` runs the migration rehearsal on Node with `node:sqlite` available. It installs the original migration history in a temporary database, seeds representative pre-upgrade records, takes a consistent SQLite backup, and applies `0011_personal_bottom_slot.sql`. It checks the old outfit, wardrobe, Library, and paid-trial records, exercises the upgraded wardrobe route with a legacy R2 fixture, and restores the backup into a second database before reapplying the migration. Both databases and all test records are local fixtures.

For a hosted rehearsal, use a separate private Sites project with a distinct project ID and newly provisioned `DB` and `BUCKET` bindings. Use catalog controls or consented test assets. Leave the image API key and paid dispatch settings absent. Push to that project's source repository, build the archive from the exact pushed commit, and deploy to the private project's `/preview`. Sites applies the migrations in the archive before activating the Worker. Verify that the new project's `wardrobe_outfits` exposes the nullable `bottom` column and that the live project still has its prior deployment and bindings. An owner-only project can verify signed-in versus signed-out access. A hosted two-account test also needs a permitted second signed-in identity on the test project.

### Release and recovery

Migration 0011 adds a nullable column and keeps the existing top and preset fields readable by the previous Worker. Verify the D1 recovery point and corresponding R2 backup in the production environment before activating the upgraded Worker against real data. The SQLite backup rehearsal covers temporary SQLite databases.

A prior Worker can provide a code rollback before the new Worker accepts wardrobe writes. After the new Worker accepts writes, preserve the additive schema and use a compatible Worker that can read the current storage generations and personal bottoms. Sites code rollback preserves database and object bindings and their current state. Coordinate a production data restore separately if needed because reverting a database snapshot also reverts later writes.

Owner-private Sites require platform authentication. A browser on the public GitHub Pages site needs an anonymously reachable health endpoint for a credential-free cross-origin request. The `Origin` header is used for CORS and does not authenticate callers.

## Sites compiler trial

The worker uses the existing Sites-only `OPENAI_API_KEY` and owner email. It requires an owner session, a same-origin POST, per-item consent, `VELL_TRIAL_MODE=single-test`, and `VELL_ENABLE_PAID_EDITS=approved`. Leave the paid switch unset until the paid verification is authorized. The compiler reservation migration permits one permanent compiler dispatch across the deployment's D1 database, including ambiguous provider failures. Identical requests reuse a stored R2 result. The reservation is not deleted or automatically retried.

The Images Edits request uses GPT Image 1.5, one transparent portrait PNG, medium quality and high input fidelity. The provider request has a 180-second deadline. Request IDs and checkpoints identify the original upload, dispatch, provider response and durable result. The browser converts the result to a 1360 × 2048 RGBA upper-body layer and stores it with the reference registration and quality status.

## Future Vercel deployment

Select `engine/` as the Vercel project root. Mount `handle(request, env)` from `handler.mjs` in a Vercel function at `/api/health`, passing server environment bindings from the selected runtime. Use the same CORS and response tests against that deployment. `server.mjs` is a standalone Node runner. The Sites Worker build and manifest are specific to Sites.

## Access and request limits

The deployed health route accepts credential-free requests from the Pages origin. The same-origin Sites session endpoint at `GET /api/session` uses the authenticated identity injected by Sites dispatch. To start sign-in, navigate to `/signin-with-chatgpt?return_to=%2Fapi%2Fsession` on the engine origin. Session responses omit user identifiers. Set `VELL_ALLOWED_USER_IDS` to an explicit, comma-separated allowlist to authorize access for future engine operations. With no allowlist, the session reports `engineAccess: false`. The Node adapter ignores Sites identity headers.

The Worker enforces a fixed one-minute window, with 60 health requests per ingress IP and 20 session requests per authenticated user. Counters are bounded and local to each Worker isolate. These limits protect the foundation endpoints and reset on isolate replacement. Before enabling billable operations, add a shared atomic quota and a spend cap across replicas, and enforce authorization at each operation.
