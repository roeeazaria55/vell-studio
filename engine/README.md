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

## Deploy to Sites

Use `engine/` as the standalone Sites source root. Run `npm run build` from that directory to produce the Worker module at `dist/server/index.js`. The deployment archive contains `.openai/hosting.json` and `dist/server/index.js`. The Worker receives runtime bindings through its `env` argument.

Owner-private Sites require platform authentication. A browser on the public GitHub Pages site needs an anonymously reachable health endpoint for a credential-free cross-origin request. The `Origin` header is used for CORS and does not authenticate callers.

## Configure the runtime secret

When enabling future image operations, add `OPENAI_API_KEY` as an encrypted runtime secret in the hosting provider's environment settings for the engine project. Use the exact variable name without a public prefix. On Sites, configure it in the runtime environment variables using the secret option, then deploy with the updated environment revision. On a local Node instance, inject it through the process environment or an ignored local env file. The example file has empty values for secrets.

The current health endpoint works without a key and does not report its presence or call OpenAI.

## Future Vercel deployment

Select `engine/` as the Vercel project root. Mount `handle(request, env)` from `handler.mjs` in a Vercel function at `/api/health`, passing server environment bindings from the selected runtime. Use the same CORS and response tests against that deployment. `server.mjs` is a standalone Node runner. The Sites Worker build and manifest are specific to Sites.
