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

test("session requires Sites identity and grants engine access only on the allowlist", async () => {
  const {createHandler} = await import("./handler.mjs");
  const sites = createHandler({sites:true});
  const anonymous = req("/api/session", "GET", null);
  const member = new Request("https://engine.example/api/session", {
    headers:{"oai-authenticated-user-id":"member"}
  });
  assert.equal((await sites(anonymous)).status, 401);
  assert.equal((await handle(member)).status, 401);
  assert.deepEqual(await (await sites(member)).json(), {authenticated:true,engineAccess:false});
  assert.deepEqual(await (await sites(member, {VELL_ALLOWED_USER_IDS:"owner, member"})).json(),
    {authenticated:true,engineAccess:true});
  assert.equal((await sites(req("/api/session"))).status, 403);
});

test("rate limits are independent per session and reset with Retry-After", async () => {
  const {createHandler} = await import("./handler.mjs");
  let time = 59_000;
  const sites = createHandler({sites:true, now:()=>time});
  const session = id => new Request("https://engine.example/api/session", {
    headers:{"oai-authenticated-user-id":id}
  });
  for (let i = 0; i < 20; i++) assert.equal((await sites(session("one"))).status, 200);
  const blocked = await sites(session("one"));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Retry-After"), "1");
  assert.equal((await sites(session("two"))).status, 200);
  time += 1_000;
  assert.equal((await sites(session("one"))).status, 200);
});

test("health rate limit preserves CORS and bounds counter storage", async () => {
  const {createHandler} = await import("./handler.mjs");
  const sites = createHandler({sites:true, maxKeys:1});
  const health = ip => new Request("https://engine.example/api/health", {
    headers:{Origin:origin,"CF-Connecting-IP":ip}
  });
  for (let i = 0; i < 60; i++) assert.equal((await sites(health("192.0.2.1"))).status, 200);
  const blocked = await sites(health("192.0.2.1"));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal((await sites(health("192.0.2.2"))).status, 429);
});

test("garment compiler requires trusted owner, same origin and an explicit paid switch", async () => {
  const {createHandler} = await import("./handler.mjs");
  const sites = createHandler({sites:true});
  const env = {VELL_TRIAL_OWNER_EMAIL:"owner@example.test",VELL_TRIAL_MODE:"single-test",
    OPENAI_API_KEY:"test-only-sentinel",DB:{},BUCKET:{}};
  const upload = (email,origin,consent="yes",photo=new File(["bad"],"test.png",{type:"image/png"})) => {
    const form = new FormData();
    form.set("stage","compile");
    form.set("modelId","male");
  form.set("model","gpt-image-2.6-sunburst");
    form.set("category","shirt");
    form.set("consent",consent);
    form.set("garment",photo);
    return new Request("https://engine.example/api/garments/edit", {method:"POST",body:form,
      headers:{Origin:origin,"Content-Length":"1024","oai-authenticated-user-id":"owner",
        "oai-authenticated-user-email":email}});
  };
  const owner = "owner@example.test", same = "https://engine.example";
  assert.equal((await handle(upload(owner,same),env)).status,401);
  assert.equal((await sites(upload("other@example.test",same),env)).status,401);
  assert.equal((await sites(upload(owner,"https://other.test"),env)).status,403);
  const disabled = await sites(upload(owner,same),env);
  assert.equal(disabled.status,503);
  assert.equal((await disabled.json()).error,"trial_disabled");
  assert.ok(disabled.headers.get("X-Request-Id"));
  env.VELL_ENABLE_PAID_EDITS="approved";
  assert.equal((await sites(upload(owner,same,"no"),env)).status,400);
  const invalid = await sites(upload(owner,same),env);
  assert.equal(invalid.status,400);
  assert.equal((await invalid.json()).error,"unsupported_photo");
});

test("recovery reads the owner's saved images without dispatching an edit",async()=>{
  const {createHandler}=await import("./handler.mjs");
  const sites=createHandler({sites:true});
  const reads=[];
  const env={
    VELL_TRIAL_OWNER_EMAIL:"owner@example.test",
    DB:{prepare:sql=>{
      assert.match(sql,/operation='compiler'.*user_id=\?/);
      return {bind:id=>({first:async()=>{
        assert.equal(id,"owner");
        return {result_key:"input/result.png",input_digest:"input"};
      }})};
    }},
    BUCKET:{get:async key=>{
      reads.push(key);
      return {body:new Uint8Array([1,2]),httpMetadata:{contentType:"image/jpeg"}};
    }}
  };
  const owner={"oai-authenticated-user-email":"owner@example.test","oai-authenticated-user-id":"owner"};
  const get=(part,headers={})=>new Request("https://engine.example/api/garments/recovery?image="+part,{headers});
  assert.equal((await sites(get("result"),env)).status,401);
  const result=await sites(get("result",owner),env);
  assert.equal(result.status,200);
  assert.equal(result.headers.get("content-type"),"image/png");
  assert.equal((await sites(get("original",owner),env)).headers.get("content-type"),"image/jpeg");
  assert.deepEqual(reads,["input/result.png","input/original"]);
});

test("quality lab requires a Sites owner session",async()=>{
  const {createHandler}=await import("./handler.mjs");
  const sites=createHandler({sites:true});
  const url="https://engine.example/quality-lab";
  const env={VELL_TRIAL_OWNER_EMAIL:"owner@example.test"};
  const anonymous=await sites(new Request(url),env);
  assert.equal(anonymous.status,302);
  assert.match(anonymous.headers.get("location"),/return_to=%2Fquality-lab/);
  const other=await sites(new Request(url,{headers:{"oai-authenticated-user-id":"another","oai-authenticated-user-email":"other@example.test"}}),env);
  assert.equal(other.status,403);
});

test("experiment dispatch remains locked and does not touch the provider",async()=>{
  const {qualityExperiment}=await import("./garments/edit.mjs");
  const id="b".repeat(64),url="https://engine.example/api/garments/experiment?action=dispatch&id="+id;
  const request=()=>new Request(url,{method:"POST",headers:{Origin:"https://engine.example"}});
  const env={DB:{prepare:()=>({bind:()=>({first:()=>({id,profile:"tee"})})})}};
  assert.equal((await qualityExperiment(request(),env,null)).status,403);
  assert.equal((await qualityExperiment(request(),env,"owner")).status,423);
});


test("sign-out cancels stale wardrobe reads and prevents a previous layer from being returned", async () => {
  const {runInNewContext} = await import("node:vm");
  const {readFile} = await import("node:fs/promises");
  const source = await readFile(new URL("../studio/garment-engine.js", import.meta.url), "utf8");
  const dataset = {trial: "owner"};
  const requests = [];
  const engine = runInNewContext(source + "\nGarmentEngine", {
    DirectFit:{version:"test"},
    document: {documentElement: {dataset}},
    performance, URLSearchParams, GarmentCompiler: {mark() {}}, indexedDB: {open() {throw Error("unavailable")}},
    fetch(url) {return new Promise(resolve => requests.push({url, resolve}))}
  });
  const complete = (request, account) => request.resolve(Response.json({account, items: [], outfit: {}}));
  const initial = engine.read("male");
  complete(requests.shift(), "first");
  await initial;

  const oldLayer = engine.layer({id: "item", account: "first", compiled: {}});
  await new Promise(resolve => setImmediate(resolve));
  const assetRequest = requests.shift();
  assert.match(assetRequest.url, /part=layer/);
  engine.invalidate();
  const oldRead = engine.read("female");
  const staleRequest = requests.shift();
  dataset.trial = "signin";
  assert.equal((await engine.read("male")).items.length, 0);
  dataset.trial = "owner";
  const newRead = engine.read("female");
  complete(requests.shift(), "second");
  assert.equal((await newRead).account, "second");

  complete(staleRequest, "first");
  await assert.rejects(oldRead, /session changed/);
  assetRequest.resolve(new Response(new Blob(["fixture layer"])));
  await assert.rejects(oldLayer, /account changed/);
  assert.equal((await engine.read("male")).account, "second");
  assert.equal(requests.length, 0);
});

test("saved looks append atomically per account, survive reopening and tolerate a repeated submission", async t => {
  let DatabaseSync;
  try {({DatabaseSync} = await import("node:sqlite"))}
  catch {return t.skip("SQLite integration requires Node with node:sqlite")}
  const {personalWardrobe} = await import("./garments/wardrobe.mjs");
  const {readFile, mkdtemp, rm} = await import("node:fs/promises");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "vell-library-"));
  const path = join(dir, "wardrobe.sqlite");
  let db = new DatabaseSync(path);
  t.after(async () => {db.close(); await rm(dir, {recursive: true})});
  db.exec(await readFile(new URL("./drizzle/0005_outfit_studio.sql", import.meta.url), "utf8"));
  const DB = {prepare(statement) {
    return {bind(...values) {
      return {first: async () => db.prepare(statement).get(...values),
        run: async () => db.prepare(statement).run(...values)};
    }};
  }};
  const request = (owner, body) => personalWardrobe(new Request("https://fixture.invalid/api/wardrobe", {
    method: "PATCH", headers: {Origin: "https://fixture.invalid"}, body: JSON.stringify(body)
  }), {DB}, owner);
  const look = i => ({savedLookId: crypto.randomUUID(), characterId: "female", look: i % 8});
  const first = look(0), second = look(1);
  const legacy = {characterId: "male", look: 2};
  await request("fixture-a", {library: [legacy]});
  await Promise.all([first,second].map(appendLook => request("fixture-a", {appendLook})));
  db.close();
  db = new DatabaseSync(path);
  const restored = (await (await request("fixture-a", {appendLook: first})).json()).library;
  assert.equal(restored.length, 3);
  assert.deepEqual(restored[0], legacy);
  assert.deepEqual(new Set(restored.slice(1).map(v => v.savedLookId)), new Set([first.savedLookId, second.savedLookId]));
  assert.deepEqual((await (await request("fixture-b", {appendLook: second})).json()).library, [second]);
  for (let i = 3; i < 20; i++) assert.equal((await request("fixture-a", {appendLook: look(i)})).status, 200);
  assert.equal((await request("fixture-a", {appendLook: look(20)})).status, 400);
  assert.equal((await (await request("fixture-a", {appendLook: second})).json()).library.length, 20);
});

test("saved female tee preview rejects misplaced layers before fetching the body", async () => {
  const {readFile} = await import("node:fs/promises");
  const {runInNewContext} = await import("node:vm");
  const source = await readFile(new URL("../studio/female-saved-fit.js", import.meta.url), "utf8");
  const pixels = new Uint8ClampedArray(1360 * 2048 * 4);
  for(let y=385;y<820;y++)for(let x=485;x<890;x++)pixels[4*(y*1360+x)+3]=255;
  const layer = new Blob(["synthetic registered layer"]), body = new Blob(["body"]);
  const calls = [], closed = [];
  const ctx = {drawImage(bitmap){calls.push([bitmap.label,this.globalCompositeOperation])},
    getImageData(){return {data:pixels}}};
  const canvas = {getContext(){return ctx},toBlob(done){done(new Blob(["render"]))}};
  const fit = runInNewContext(source+"; FemaleSavedFit", {
    document:{createElement(){return canvas}},
    async createImageBitmap(blob){
      const label=blob===layer?"layer":"body";
      return {label,width:1360,height:2048,close(){closed.push(label)}};
    },
    async fetch(path,options){
      assert.equal(options,undefined);
      assert.equal(path,"/studio/assets/masters/VELL_Female_Body_Master_v1.png");
      calls.push(["fetch body"]);return new Response(body);
    }
  });
  pixels[3]=1;
  await assert.rejects(fit.compose(layer), /calibrated shirt region/);
  assert.deepEqual(calls,[["layer",undefined]]);
  pixels[3]=0;
  assert.equal(await (await fit.compose(layer)).text(),"render");
  assert.deepEqual(calls.slice(1),[["layer",undefined],["fetch body"],["body","destination-over"]]);
  assert.deepEqual(closed,["layer","body","layer"]);
  pixels.fill(0);
  assert.throws(()=>fit.validate(pixels),/does not cover/);
});

test("Studio Keep retries only unconfirmed stages and equips the reviewed trousers", async () => {
  const {readFile} = await import("node:fs/promises");
  const {runInNewContext} = await import("node:vm");
  const script=await readFile(new URL("../studio/wardrobe.js",import.meta.url),"utf8");
  const start=script.indexOf("  async function finishScan("),end=script.indexOf("  async function submit(",start);
  assert.ok(start>=0&&end>start);
  const nodes=new Map(), calls=[];
  const candidate={id:"case",name:"Tee",compiled:{blob:new Blob(["shirt"]),kind:"shirt"},
    comparison:new Blob(["look"]),trousers:"street"};
  const state={scanCandidate:candidate,busy:false,FormData,byId(id){
    if(!nodes.has(id))nodes.set(id,{});return nodes.get(id);
  }, setBusy(value){state.busy=value}, async scanRequest(){calls.push("review");return true},
    checked(response){return response},GarmentEngine:{async adoptReview(){
      calls.push("adopt");if(calls.filter(c=>c==="adopt").length===1)throw Error("Offline");return "stored";
    }},async equip(outfit,verified){
      calls.push("equip");
      assert.equal(outfit.topId,"stored");assert.equal(outfit.trousers,"street");
      assert.equal(verified.blob,candidate.comparison);
      if(calls.filter(c=>c==="equip").length===1)throw Error("Display interrupted");
    },resetEditor(){calls.push("reset")}};
  const keep=runInNewContext(script.slice(start,end)+"\nfinishScan",state);
  await keep(true);
  assert.equal(state.scanCandidate,candidate);
  await keep(true);
  assert.match(nodes.get("scanReviewStatus").textContent,/Saved to wardrobe/);
  await keep(true);
  assert.deepEqual(calls,["review","adopt","adopt","equip","equip","reset"]);
  assert.equal(state.scanCandidate,null);
});

test("a new Studio session can finish a reviewed save after a lost response without new assets", async t => {
  let DatabaseSync;
  try {({DatabaseSync}=await import("node:sqlite"))} catch{return t.skip("Requires node:sqlite")}
  const {personalWardrobe}=await import("./garments/wardrobe.mjs");
  const {readFile}=await import("node:fs/promises");
  const {runInNewContext}=await import("node:vm");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("CREATE TABLE quality_experiment(owner TEXT,id TEXT,review_json TEXT,profile TEXT,retry_of TEXT)");
  db.exec(await readFile(new URL("./drizzle/0004_personal_wardrobe.sql",import.meta.url),"utf8"));
  const id="1".repeat(64), digest="a".repeat(64);
  db.prepare("INSERT INTO quality_experiment VALUES(?,?,?,?,NULL)").run("user-a",id,JSON.stringify({decision:"passed",layerDigest:digest}),"tee");
  const env={DB:{prepare(q){return {bind(...args){return {first:async()=>db.prepare(q).get(...args),run:async()=>db.prepare(q).run(...args)}}}}},
    BUCKET:{async head(){return {size:100}}}};
  const adopt=(who,name)=>personalWardrobe(new Request("https://fixture.invalid/api/wardrobe?action=adopt-review",{
    method:"POST",headers:{Origin:"https://fixture.invalid"},body:JSON.stringify({caseId:id,name})}),env,who);
  const lost=await adopt("user-a","My tee");
  assert.equal(lost.status,201);
  const stored=(await lost.json()).id;
  assert.equal((await adopt("user-b","My tee")).status,409);
  const js=await readFile(new URL("../studio/wardrobe.js",import.meta.url),"utf8");
  const start=js.indexOf("    byId('retryStoredScan').onclick=async");
  const end=js.indexOf("    byId('openGarmentCamera')",start);
  assert.ok(start>=0&&end>start);
  const button={},outfits=[];
  const ctx={busy:false,scanDraft:{id,name:"My tee",kind:"shirt",savedReview:{trousers:"street"}},
    byId:key=>key==="retryStoredScan"?button:{value:key==="garmentKind"?"shirt":"My tee"},
    setBusy(){},resetEditor(){},dialog:{close(){}},message:msg=>assert.fail(msg),
    GarmentEngine:{async adoptReview(caseId,name){assert.equal(caseId,id);
      const response=await adopt("user-a",name);assert.equal(response.status,200);return (await response.json()).id}},
    async equip(look){outfits.push([look.topId,look.trousers])}};
  runInNewContext(js.slice(start,end),ctx);
  await button.onclick();
  assert.deepEqual(outfits,[[stored,"street"]]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wardrobe_items").get().n,1);
});

test("saved female fit reads only the ready garment's calibrated slot",async()=>{
  const {personalWardrobe}=await import("./garments/wardrobe.mjs");
  const {createHash,randomUUID}=await import("node:crypto");
  const id=randomUUID(),owner=createHash("sha256").update("qa").digest("hex");
  const reads=[];
  let metadata="{}";
  const env={DB:{prepare:()=>({bind:(account,item)=>({first:async()=>
    account===owner&&item===id?{metadata}:null})})},
    BUCKET:{get:async key=>{reads.push(key);return {body:"catalog fixture"}}}};
  const read=(who,version="mesh-v1")=>personalWardrobe(new Request(
    "https://studio.invalid/api/wardrobe?id="+id+"&part=fit&rigId=female-regular-v1&engineVersion="+version),env,who);
  const result=await read("qa");
  assert.equal(result.status,200);
  assert.equal(await result.text(),"catalog fixture");
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.equal((await read("other-qa")).status,404);
  assert.equal((await read("qa","unknown")).status,400);
  metadata=JSON.stringify({storageState:"deleting"});
  assert.equal((await read("qa")).status,404);
  assert.deepEqual(reads,["wardrobe/"+owner+"/"+id+"/fits/female-regular-v1/mesh-v1.png"]);
});

test("concurrent wardrobe uploads publish a complete set and delete only that garment's assets", async t => {
  let DatabaseSync;
  try {({DatabaseSync}=await import("node:sqlite"))} catch{return t.skip("Requires node:sqlite")}
  const {readFile}=await import("node:fs/promises");
  const {personalWardrobe}=await import("./garments/wardrobe.mjs");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec(await readFile(new URL("./drizzle/0004_personal_wardrobe.sql",import.meta.url),"utf8"));
  db.exec(await readFile(new URL("./drizzle/0011_personal_bottom_slot.sql",import.meta.url),"utf8"));
  const objects=new Map();
  const env={DB:{prepare(query){
    return {bind(...args){
      const statement=db.prepare(query);
      return {first:async()=>statement.get(...args),all:async()=>({results:statement.all(...args)}),run:async()=>statement.run(...args)};
    }};
  }},BUCKET:{
    async get(key){return objects.get(key)},
    async put(key,stream,options){
      const body=await new Response(stream).arrayBuffer();
      objects.set(key,{body,...options});
      return {size:body.byteLength};
    },
    async delete(keys){for(const key of keys)objects.delete(key)}
  }};
  const layer=new Uint8Array(26),header=new DataView(layer.buffer);
  header.setUint32(0,0x89504e47);header.setUint32(16,1360);header.setUint32(20,2048);header.setUint8(25,6);
  const origin="https://fixture.invalid",route=origin+"/api/wardrobe";
  const save=name=>{
    const data=new FormData();
    data.set("name",name);data.set("kind","shirt");
    for(const part of ["source","processed","layer"])data.set(part,new File([part==="layer"?layer:name+part],part+".png",{type:"image/png"}));
    return personalWardrobe(new Request(route,{method:"POST",headers:{Origin:origin,"Content-Length":"1000"},body:data}),env,"user-a");
  };
  const first=await Promise.all([save("First"),save("Second")]);
  assert.deepEqual(first.map(res=>res.status).sort(),[200,201]);
  const itemIds=await Promise.all(first.map(async res=>(await res.json()).id));
  assert.equal(itemIds[0],itemIds[1]);
  const id=itemIds[0],record=db.prepare("SELECT owner,name,metadata FROM wardrobe_items").get();
  assert.equal(objects.size,3);
  for(const part of ["source","processed"]){
    const image=await personalWardrobe(new Request(route+"?id="+id+"&part="+part),env,"user-a");
    assert.equal(await image.text(),record.name+part);
  }
  const {storageGeneration}=JSON.parse(record.metadata);
  const key="wardrobe/"+record.owner+"/"+id+"/uploads/"+storageGeneration+"/fits/female-regular-v1/mesh-v1.png";
  objects.set(key,{body:"synthetic fit"});
  const url=route+"?id="+id;
  const deletion=()=>personalWardrobe(new Request(url,{method:"DELETE",headers:{Origin:origin}}),env,"user-a");
  const deleteObjects=env.BUCKET.delete;
  env.BUCKET.delete=async()=>{throw Error("Offline")};
  assert.equal((await deletion()).status,503);
  assert.equal((await save("Retry")).status,409);
  env.BUCKET.delete=deleteObjects;
  assert.equal((await deletion()).status,200);
  assert.equal(objects.size,0);
  assert.equal((await save("Retry")).status,201);
  assert.equal(objects.size,3);
  assert.ok([...objects.keys()].every(path=>!path.includes(storageGeneration)));
  const obsolete=await personalWardrobe(new Request(url+"&part=source&generation="+storageGeneration),env,"user-a");
  assert.equal(obsolete.status,404);
});

test("personal outfit saves slot choices and body state together while preserving existing presets",async t=>{
  let DatabaseSync;
  try{({DatabaseSync}=await import("node:sqlite"))}catch{return t.skip("Requires node:sqlite")}
  const {readFile}=await import("node:fs/promises");
  const {personalWardrobe}=await import("./garments/wardrobe.mjs");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for(const migration of ["0004_personal_wardrobe","0005_outfit_studio"])
    db.exec(await readFile(new URL("./drizzle/"+migration+".sql",import.meta.url),"utf8"));
  const identity="owner",other="other",owner=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity));
  const account=Buffer.from(owner).toString("hex");
  const topId=crypto.randomUUID();
  db.prepare("INSERT INTO wardrobe_outfits VALUES(?,?,?)").run(account,topId,"night");
  db.prepare("INSERT INTO wardrobe_items VALUES(?,?,?,?,?,?)").run(account,topId,"Tee","shirt",1,"{}");
  db.exec(await readFile(new URL("./drizzle/0011_personal_bottom_slot.sql",import.meta.url),"utf8"));
  const objects=new Map();
  const env={DB:{
    prepare(query){return {bind(...args){
      const statement=db.prepare(query);
      return {query,args,first:async()=>statement.get(...args),all:async()=>({results:statement.all(...args)}),run:async()=>statement.run(...args)};
    }}},
    async batch(statements){
      db.exec("BEGIN");
      try{
        const result=statements.map(({query,args})=>({results:db.prepare(query).all(...args)}));
        db.exec("COMMIT");
        return result;
      }catch(error){db.exec("ROLLBACK");throw error}
    }
  },BUCKET:{
    async put(key,stream,options){
      const body=await new Response(stream).arrayBuffer();
      objects.set(key,{body,...options});
      return {size:body.byteLength};
    },
    async get(key){return objects.get(key)},
    async delete(keys){for(const key of keys)objects.delete(key)}
  }};
  const origin="https://fixture.invalid",route=origin+"/api/wardrobe";
  const send=(method="GET",query="",body,who=identity)=>personalWardrobe(new Request(route+query,{
    method,headers:{Origin:origin,"Content-Length":"1000"},body:body instanceof FormData?body:body&&JSON.stringify(body)
  }),env,who);
  const layer=new Uint8Array(26),header=new DataView(layer.buffer);
  header.setUint32(0,0x89504e47);header.setUint32(16,1360);header.setUint32(20,2048);header.setUint8(25,6);
  const form=new FormData();
  form.set("name","Personal trousers");
  form.set("kind","trousers");
  form.set("source",new File(["source fixture"],"source.png",{type:"image/png"}));
  form.set("layer",new File([layer],"layer.png",{type:"image/png"}));
  const upload=await send("POST","",form);
  assert.equal(upload.status,201);
  const {id:bottomId}=await upload.json(),query="?id="+bottomId;
  assert.equal(objects.size,2);
  const source=await send("GET",query+"&part=source");
  const processed=await send("GET",query+"&part=processed");
  assert.equal(await processed.text(),await source.text());
  form.set("kind","shirt");
  assert.equal((await send("POST","",form)).status,400);
  form.set("metadata",JSON.stringify({registration:{fitMethod:"fabric-v1"}}));
  layer[9]=1;
  form.set("layer",new File([layer],"layer.png",{type:"image/png"}));
  const localTee=await send("POST","",form);
  assert.equal(localTee.status,201);
  const {id:localTeeId}=await localTee.json();
  assert.equal((await (await send("GET","?id="+localTeeId+"&part=processed")).text()),"source fixture");
  assert.equal((await send("DELETE","?id="+localTeeId)).status,200);
  const selection={source:"wardrobe",characterId:"male",look:2,build:"Athletic",height:188};
  assert.equal((await send("PATCH","",{bottomId,selection},other)).status,404);
  assert.equal((await send("PATCH","",{topId:bottomId,selection})).status,404);
  assert.equal((await send("PATCH","",{bottomId:topId,selection})).status,404);
  assert.equal((await send("PATCH","",{bottomId,selection:{...selection,height:201}})).status,400);
  assert.equal((await send()).status,200);
  assert.equal((await (await send()).json()).selection,null);
  assert.equal((await send("PATCH","",{bottomId,selection})).status,200);
  let restored=await (await send()).json();
  assert.deepEqual(restored.selection,selection);
  assert.deepEqual(restored.outfit,{topId,bottomId,trousers:"night"});
  const catalog={source:"catalog",characterId:"female",look:4,build:"Regular",height:168};
  assert.equal((await send("PATCH","",{selection:catalog})).status,200);
  restored=await (await send()).json();
  assert.deepEqual(restored.selection,catalog);
  assert.deepEqual(restored.outfit,{topId,bottomId,trousers:"night"});
  assert.equal((await send("DELETE",query)).status,200);
  restored=await (await send()).json();
  assert.deepEqual(restored.outfit,{topId,bottomId:null,trousers:"night"});
  assert.deepEqual(restored.selection,catalog);
  assert.equal(objects.size,0);
});

test("Studio queues body and outfit changes in order with the body active at selection time",async()=>{
  const {readFile}=await import("node:fs/promises");
  const {runInNewContext}=await import("node:vm");
  const source=await readFile(new URL("../studio/app.js",import.meta.url),"utf8");
  const start=source.indexOf("function hasWardrobeOutfit("),end=source.indexOf("let wipeInProgress",start);
  assert.ok(start>=0&&end>start);
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  const calls=[],errors=[],dataset={trial:"owner"},S={characterId:"male",look:2,activeSource:"wardrobe",build:"Athletic",height:185};
  const controller=runInNewContext(source.slice(start,end)+"\nOutfitController",{
    inspecting:false,S,document:{documentElement:{dataset}},toast:error=>errors.push(error),
    GarmentEngine:{async studio(patch){
      calls.push(JSON.parse(JSON.stringify(patch)));
      if(calls.length===1)await gate;
    }}
  });
  const topId=crypto.randomUUID(),bottomId=crypto.randomUUID();
  const first=controller.persist({source:"wardrobe",characterId:"male",look:2},{topId,bottomId});
  Object.assign(S,{characterId:"female",look:4,build:"Regular",height:168});
  const second=controller.persist({source:"catalog",characterId:"female",look:4});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[{topId,bottomId,selection:{source:"wardrobe",characterId:"male",look:2,build:"Athletic",height:185}}]);
  release();
  await Promise.all([first,second]);
  assert.deepEqual(calls[1],{selection:{source:"catalog",characterId:"female",look:4,build:"Regular",height:168}});
  assert.deepEqual(errors,[]);
  dataset.trial="signin";
  await controller.persist({source:"catalog",characterId:"female",look:3});
  assert.equal(calls.length,2);
});

test("stored quality evidence requires owner and case ownership before reading the bucket",async()=>{
  const {createHandler}=await import("./handler.mjs");
  const sites=createHandler({sites:true}),id="a".repeat(64),unknown="b".repeat(64);
  const reads=[];
  const env={
    VELL_TRIAL_OWNER_EMAIL:"owner@example.test",
    DB:{prepare:sql=>{
      assert.match(sql,/quality_experiment WHERE owner=\? AND id=\?/);
      return {bind:(owner,caseId)=>({first:async()=>owner==="owner"&&caseId===id?{id,mime:"image/jpeg"}:null})};
    }},
    BUCKET:{get:async key=>{
      reads.push(key);
      return key.endsWith("/result")?{body:new Uint8Array([137,80,78,71])}:null;
    }}
  };
  const request=(caseId,action,identity,email)=>new Request(
    "https://engine.example/api/garments/experiment?"+new URLSearchParams({id:caseId,action}),
    {headers:identity?{"oai-authenticated-user-id":identity,"oai-authenticated-user-email":email}:{}});
  assert.equal((await sites(request(id,"result"),env)).status,403);
  assert.equal((await sites(request(id,"result","other","other@example.test"),env)).status,403);
  assert.equal((await sites(request(unknown,"result","owner","owner@example.test"),env)).status,404);
  assert.deepEqual(reads,[]);
  const result=await sites(request(id,"result","owner","owner@example.test"),env);
  assert.equal(result.status,200);
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())],[137,80,78,71]);
  assert.equal((await sites(request(id,"original","owner","owner@example.test"),env)).status,404);
  assert.deepEqual(reads,["quality/owner/"+id+"/result","quality/owner/"+id+"/original"]);
});
