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
