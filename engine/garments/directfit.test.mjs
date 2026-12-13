import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildExperimentMultipart} from "./edit.mjs";
const texture=path=>readFileSync(new URL("../.."+path,import.meta.url));
const env={BUCKET:{get:async key=>new Blob([texture("/studio/assets/male/"+key+".webp")])}};
const build=(architecture,profile="tee",key="denim")=>buildExperimentMultipart(env,{profile,mime:"image/webp"},key,texture,architecture);
test("rig first, content-addressed requests and separate masked pilot",async()=>{
  const a=await build("direct-a"),b=await build("direct-b");
  assert.equal(a.fingerprint,(await build("direct-a")).fingerprint);
  for(const x of [b,await build("direct-a","jeans"),await build("direct-a","tee","street"),await build("legacy")])
    assert.notEqual(x.fingerprint,a.fingerprint);
  assert.deepEqual(a.body.getAll("image[]").map(f=>f.name),["reference.webp","garment.webp"]);
  assert.equal(a.body.has("background"),false);
  assert.equal(b.body.get("mask").type,"image/webp");
  assert.match(a.fields.prompt,/only fitted fabric/);
  await assert.rejects(build("direct-a","hoodie"));
  await assert.rejects(build("unknown"));
});

test("dry-run fingerprint cannot be spent as legacy approval",async()=>{
  const {qualityExperiment}=await import("./edit.mjs");
  const id="b".repeat(64),url="https://engine.example/api/garments/experiment?id="+id+"&action=";
  const fixture={OPENAI_API_KEY:"test",BUCKET:{get:()=>env.BUCKET.get("denim")},
    DB:{prepare:sql=>({bind:()=>({first:()=>sql.includes("approved_ms")?{approved_ms:1}:{id,profile:"tee",mime:"image/webp"}})})}};
  const run=request=>qualityExperiment(request,fixture,"owner",texture);
  const proof=await (await run(new Request(url+"preflight&architecture=direct-b"))).json();
  assert.equal(proof.dryRunOnly,true);
  assert.equal(proof.fingerprint,(await build("direct-b")).fingerprint);
  for(const [architecture,status] of [["direct-b",423],["legacy",409]]){
    const request=new Request(url+"dispatch",{method:"POST",headers:{Origin:"https://engine.example"},
      body:JSON.stringify({confirmation:"I approve one paid image edit",ceilingCents:50,model:proof.fields.model,architecture,fingerprint:proof.fingerprint})});
    assert.equal((await run(request)).status,status);
  }
});
