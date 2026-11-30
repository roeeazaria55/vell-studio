import test from "node:test";
import assert from "node:assert/strict";
import {handle} from "./handler.mjs";
const origin = "https://roeeazaria55.github.io";
const req = (path,method="GET",o=origin)=>new Request("https://engine.example"+path,{method,headers:o?{Origin:o}:{}});
test("health and allowed CORS",async()=>{
  const r=await handle(req("/api/health"));assert.equal(r.status,200);
  assert.equal(r.headers.get("access-control-allow-origin"),origin);
  assert.deepEqual(await r.json(),{service:"vell-engine",phase:"foundation",status:"ok",imageGeneration:false});
});
test("reject untrusted origin",async()=>assert.equal((await handle(req("/api/health","GET","https://other.example"))).status,403));
test("no render endpoint or paid operations",async()=>assert.equal((await handle(req("/api/render-look","POST"))).status,404));
test("method restriction",async()=>assert.equal((await handle(req("/api/health","POST"))).status,405));
test("preflight",async()=>assert.equal((await handle(req("/api/health","OPTIONS"))).status,204));
test("health without Origin",async()=>assert.equal((await handle(req("/api/health","GET",null))).status,200));

test("Worker export receives runtime bindings without exposing the key", async () => {
  const {default: worker} = await import("./handler.mjs");
  const origin = "https://studio.example";
  const env = {VELL_ALLOWED_ORIGIN: origin, OPENAI_API_KEY: "test-only-sentinel"};
  const preflight = await worker.fetch(req("/api/health", "OPTIONS", origin), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, OPTIONS");
  const health = await worker.fetch(req("/api/health", "GET", origin), env);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await health.json(), {
    service: "vell-engine", phase: "foundation", status: "ok", imageGeneration: false
  });
  assert.equal((await worker.fetch(req("/api/health"), env)).status, 403);
});
