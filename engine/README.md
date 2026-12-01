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

Use `engine/` as the standalone Sites source root. Run `npm run build` from that directory to produce the Worker module at `dist/server/index.js`. The deployment archive contains `.openai/hosting.json` and `dist/server/index.js`. The Worker receives runtime bindings through its `env` argument.

Owner-private Sites require platform authentication. A browser on the public GitHub Pages site needs an anonymously reachable health endpoint for a credential-free cross-origin request. The `Origin` header is used for CORS and does not authenticate callers.

## Sites compiler trial

The worker uses the existing Sites-only `OPENAI_API_KEY` and owner email. It requires an owner session, a same-origin POST, per-item consent, `VELL_TRIAL_MODE=single-test`, and `VELL_ENABLE_PAID_EDITS=approved`. Leave the paid switch unset until the paid verification is authorized. The compiler reservation migration permits one permanent compiler dispatch across the deployment's D1 database, including ambiguous provider failures. Identical requests reuse a stored R2 result. The reservation is not deleted or automatically retried.

The Images Edits request uses GPT Image 1.5, one transparent portrait PNG, medium quality and high input fidelity. The provider request has a 180-second deadline. Request IDs and checkpoints identify the original upload, dispatch, provider response and durable result. The browser converts the result to a 1360 × 2048 RGBA upper-body layer and stores it with the reference registration and quality status.

## Future Vercel deployment

Select `engine/` as the Vercel project root. Mount `handle(request, env)` from `handler.mjs` in a Vercel function at `/api/health`, passing server environment bindings from the selected runtime. Use the same CORS and response tests against that deployment. `server.mjs` is a standalone Node runner. The Sites Worker build and manifest are specific to Sites.

## Access and request limits

The deployed health route accepts credential-free requests from the Pages origin. The same-origin Sites session endpoint at `GET /api/session` uses the authenticated identity injected by Sites dispatch. To start sign-in, navigate to `/signin-with-chatgpt?return_to=%2Fapi%2Fsession` on the engine origin. Session responses omit user identifiers. Set `VELL_ALLOWED_USER_IDS` to an explicit, comma-separated allowlist to authorize access for future engine operations. With no allowlist, the session reports `engineAccess: false`. The Node adapter ignores Sites identity headers.

The Worker enforces a fixed one-minute window, with 60 health requests per ingress IP and 20 session requests per authenticated user. Counters are bounded and local to each Worker isolate. These limits protect the foundation endpoints and reset on isolate replacement. Before enabling billable operations, add a shared atomic quota and a spend cap across replicas, and enforce authorization at each operation.
