# VELL Engine — foundation
This branch adds a standalone, portable HTTP service without changing the published studio.
Node 20+:
```sh
node --test engine/handler.test.mjs
node engine/server.mjs
```
Health: GET /api/health. Expected: {"service":"vell-engine","phase":"foundation","status":"ok","imageGeneration":false}.
The Web Request/Response handler can also be mounted on compatible runtimes; confirm the host supports a public HTTPS backend route and requests from GitHub Pages before deployment. For Sites, use a server-side route calling handle(request, env) if supported; do not treat a static site as an API server.
CORS permits the VELL GitHub Pages origin by default, configurable via VELL_ALLOWED_ORIGIN. This is NOT authentication. There are intentionally no billable endpoints, uploads, keys, or calls to OpenAI yet. Before enabling those, implement authenticated private testing, rate limits, a hard server-side spend/request cap, validation and consent. Store OPENAI_API_KEY exclusively as a server runtime secret, never in GitHub or browser JS. Do not expose secrets or readiness details publicly.
The next phase is a single authenticated tops-only image-edit experiment. Do not connect the public studio to a paid endpoint until these controls pass tests.
