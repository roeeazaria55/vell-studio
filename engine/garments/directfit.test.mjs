import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildExperimentMultipart} from "./edit.mjs";
const texture=path=>readFileSync(new URL("../.."+path,import.meta.url));
const env={BUCKET:{get:async key=>new Blob([texture("/studio/assets/male/"+key+".webp")])}};
const build=(architecture,profile="tee",key="denim")=>buildExperimentMultipart(env,{profile,mime:"image/webp"},key,texture,architecture);
test("one versioned fabric payload with ordered images and transparent PNG",async()=>{
  const a=await build();
  assert.equal(a.version,"garment-only-v2");
  assert.equal(a.fingerprint,(await build("garment-only")).fingerprint);
  for(const profile of ["tee","tank","hoodie","polo","jersey","jeans"]){
    const x=await build(undefined,profile);
    assert.match(x.fields.prompt,/Return only the garment itself/);
    assert.equal(x.body.get("background"),"transparent");
    assert.equal(x.body.has("mask"),false);
    assert.deepEqual(x.body.getAll("image[]").map(f=>f.name),["reference.webp","garment.webp"]);
    if(profile!=="tee")assert.notEqual(x.fingerprint,a.fingerprint);
  }
  assert.notEqual((await build(undefined,"tee","street")).fingerprint,a.fingerprint);
  for(const old of ["legacy","direct-a","direct-b","unknown"])await assert.rejects(build(old));
});

test("approval binds actual multipart fields and bytes before reservation",async t=>{
  const {qualityExperiment,editGarment}=await import("./edit.mjs");
  const id="b".repeat(64),url="https://engine.example/api/garments/experiment?id="+id+"&action=";
  let sent,reservations=0,source="denim";
  const fixture={OPENAI_API_KEY:"test",VELL_ENABLE_PAID_EDITS:"approved",VELL_TRIAL_MODE:"single-test",
    BUCKET:{get:()=>env.BUCKET.get(source),put:async()=>{}},
    DB:{prepare:sql=>({bind:()=>({run:async()=>{},first:()=>{
      if(sql.includes("COUNT(*) AS total"))return {total:0,trial:0};
      if(sql.includes("approved_ms"))return {approved_ms:1};
      if(sql.includes("RETURNING"))reservations++;
      return {id,profile:"tee",mime:"image/webp"};
    }})})}};
  const run=request=>qualityExperiment(request,fixture,"owner",texture);
  const mock=t.mock.method(globalThis,"fetch",async(path,options)=>{
    if(path.endsWith("/models"))return Response.json({data:[{id:"gpt-image-2.6-sunburst"}]});
    sent=options.body;
    return Response.json({data:[{b64_json:"iVBORw0KGgo="}]});
  });
  const proof=await (await run(new Request(url+"preflight"))).json();
  assert.equal(proof.dryRunOnly,false);
  const approval={confirmation:"I approve one paid image edit",ceilingCents:50,model:proof.fields.model,
    architecture:proof.architecture,fingerprint:proof.fingerprint};
  const dispatch=changes=>run(new Request(url+"dispatch",{method:"POST",headers:{Origin:"https://engine.example"},
    body:JSON.stringify({...approval,...changes})}));
  const form=new FormData();
  for(const [k,v] of Object.entries({stage:"compile",category:"shirt",modelId:"male",model:approval.model,consent:"yes",preflight:"yes"}))form.set(k,v);
  form.set("garment",await env.BUCKET.get("denim"),"source.webp");
  form.set("garment",new Blob([form.get("garment")],{type:"image/webp"}),"source.webp");
  const compile=()=>editGarment(new Request(url,{method:"POST",body:form,headers:{Origin:"https://engine.example","Content-Length":"1024"}}),fixture,"owner","test",texture);
  assert.equal((await (await compile()).json()).fingerprint,approval.fingerprint);
  form.delete("preflight");
  assert.equal((await compile()).status,409);
  assert.equal((await dispatch({architecture:"legacy"})).status,423);
  assert.equal((await dispatch({fingerprint:"stale"})).status,409);
  source="street";
  assert.equal((await dispatch()).status,409);
  assert.equal(mock.mock.callCount(),0);assert.equal(reservations,0);
  source="denim";
  assert.equal((await dispatch()).status,200);
  assert.equal(reservations,1);
  assert.deepEqual(Object.fromEntries([...sent].filter(([k])=>k!=="image[]")),proof.fields);
  const expected=(await build()).body.getAll("image[]");
  for(const [i,file] of sent.getAll("image[]").entries()){
    assert.equal(file.name,expected[i].name);
    assert.deepEqual(await file.arrayBuffer(),await expected[i].arrayBuffer());
  }
});

test("France checks the stored original only and respects exhausted trial before provider lookup",async t=>{
  const {qualityExperiment}=await import("./edit.mjs");
  const mock=t.mock.method(globalThis,"fetch",()=>{throw Error("Unexpected provider access")});
  const image=texture("/studio/assets/male/denim.webp");
  let duplicate=false;
  const fixture={OPENAI_API_KEY:"test",BUCKET:{get:async key=>{
    const file=new Blob([duplicate||key==="old"?texture("/studio/assets/contract/france.png"):image]);
    return Object.assign(file,{httpMetadata:{contentType:"image/webp"}});
  }},DB:{prepare:sql=>({bind:()=>({first:()=>sql.includes("COUNT(*) AS total")?{total:6,trial:3}:
    sql.includes("approved_ms")?{approved_ms:1}:sql.includes("input_digest")?{input_digest:"stored",result_key:"old"}:{profile:"jersey",mime:"image/webp"}})})}};
  const run=(action,init)=>qualityExperiment(new Request("https://example.org/?action="+action,init),fixture,"owner",texture);
  const proof=await (await run("france-preflight")).json();
  assert.equal(proof.quota.remaining,0);
  assert.equal(proof.dispatched,false);
  assert.equal(proof.fingerprint,(await build(undefined,"jersey")).fingerprint);
  const request={method:"POST",headers:{Origin:"https://example.org"},body:JSON.stringify({confirmation:"I approve one paid image edit",model:proof.fields.model,ceilingCents:50,architecture:proof.architecture,fingerprint:proof.fingerprint})};
  assert.equal((await run("dispatch&id="+proof.sourceHash,request)).status,423);
  duplicate=true;
  assert.equal((await run("france-preflight")).status,422);
  assert.equal(mock.mock.callCount(),0);
});

test("France grant is bound to the payload and spent once even in a race",async t=>{
  const {qualityExperiment}=await import("./edit.mjs");
  const {DatabaseSync}=await import("node:sqlite");
  const db=new DatabaseSync(":memory:");
  const proof=await build(undefined,"jersey"),id=proof.images[1][2];
  db.exec("CREATE TABLE quality_experiment(owner,id,profile,mime,retry_of,reserved,completed,model,prompt,first_trial,dispatch_json,ceiling_cents,provider_id,usage_json,failure);CREATE TABLE first_garment_trial(owner,budget_cents,approved_ms);INSERT INTO first_garment_trial VALUES('owner',150,1);CREATE TABLE garment_trial_calls(id,user_id,operation,state,input_digest,result_key);INSERT INTO garment_trial_calls VALUES(2,'owner','compiler','completed','src','old')");
  db.prepare("INSERT INTO quality_experiment(owner,id,profile,mime) VALUES('owner',?,'jersey','image/webp')").run(id);
  let edits=0,stored=0;
  const fixture={OPENAI_API_KEY:"mock",VELL_FRANCE_GRANT:{source:id,fingerprint:proof.fingerprint,cents:50},
    DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})})},
    BUCKET:{get:async key=>Object.assign(await env.BUCKET.get(key==="old"?"street":"denim"),{httpMetadata:{contentType:"image/webp"}}),
      put:async()=>{stored++}}};
  t.mock.method(globalThis,"fetch",async url=>{
    if(url.endsWith("/models"))return Response.json({data:[{id:proof.fields.model}]});
    edits++;return Response.json({data:[{b64_json:"iVBORw0KGgo="}]});
  });
  const run=()=>qualityExperiment(new Request("https://example.org/?action=dispatch&id="+id,{method:"POST",headers:{Origin:"https://example.org"},body:JSON.stringify({confirmation:"I approve one paid image edit",ceilingCents:50,model:proof.fields.model,architecture:proof.architecture,fingerprint:proof.fingerprint})}),fixture,"owner",texture);
  const results=await Promise.all([run(),run()]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  assert.equal((await run()).status,409);
  assert.equal(edits,1);assert.equal(stored,1);
  db.close();
});

test("folded jersey requires a clear aperture beneath trim and rejects solid caps",async()=>{
  const vm=await import("node:vm");
  const gate=vm.runInNewContext(readFileSync(new URL("../../studio/garment-only.js",import.meta.url),"utf8")+";GarmentContract",{Path2D:class {}});
  const width=500,height=600,data=new Uint8ClampedArray(width*height*4);
  function box(x,y,w,h,rgba){
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.set(rgba,(j*width+i)*4);
  }
  const inspect=()=>gate.inspect({width,height,data},"jersey");
  box(50,100,400,130,[0,30,155,255]);box(140,200,220,350,[0,30,155,255]);
  box(200,50,100,60,[0,30,155,255]);box(200,50,100,25,[225,225,225,255]);box(200,75,100,7,[160,6,6,255]);
  box(205,82,90,40,[0,0,0,0]);
  assert.ok(inspect().passed&&inspect().backBand);
  box(205,82,90,40,[100,100,100,255]);
  assert.ok(inspect().failures.includes("mannequin neck cap"));
  box(205,82,90,40,[0,0,0,0]);box(200,75,100,7,[130,130,130,255]);
  assert.equal(inspect().passed,false);
});
