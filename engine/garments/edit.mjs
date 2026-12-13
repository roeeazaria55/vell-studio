// Called only by the Sites Worker after identity and allowlist checks.
const MODEL = "gpt-image-2.6-sunburst";
const imageEditOptions={model:MODEL,n:"1",quality:"medium",background:"transparent",output_format:"png",size:"1024x1536"};
const estimateCents=16; // Historical reference token count repriced at Sunburst rates.
const retiredModel=model=>/^gpt-image-1(?:[.-]|$)/.test(model)||model==="chatgpt-image-latest";
const TIMEOUT_MS = 180_000;
const compilerKinds = new Set(["tank","shirt","sweatshirt"]);
const json = (status, data) => Response.json(data, {status, headers:{"Cache-Control":"no-store"}});

// Reconcile from durable objects only; this function cannot call an image provider.
async function inspectStored(env,row){
  const path=row.input_digest+"/result.png";
  const result=await env.BUCKET.head(path);
  if(result){
    await env.DB.prepare("UPDATE garment_trial_calls SET state='completed',checkpoint='stored',result_key=?,finished_ms=COALESCE(finished_ms,?) WHERE id=?").bind(path,Date.now(),row.id).run();
    return path;
  }
  if(row.checkpoint==="legacy_unchecked"){
    const original=await env.BUCKET.head(row.input_digest+"/original");
    const checkpoint=original?"legacy_after_original":"legacy_before_original";
    await env.DB.prepare("UPDATE garment_trial_calls SET checkpoint=?,finished_ms=? WHERE id=? AND checkpoint='legacy_unchecked'").bind(checkpoint,Date.now(),row.id).run();
  }else if(["pending","processing"].includes(row.state)&&Date.now()-row.started_ms>15*60_000){
    await env.DB.prepare("UPDATE garment_trial_calls SET state='failed',finished_ms=? WHERE id=? AND state IN ('pending','processing')").bind(Date.now(),row.id).run();
  }
  return null;
}

export async function reconcileLegacy(env){
  const row=await env.DB.prepare("SELECT * FROM garment_trial_calls WHERE checkpoint='legacy_unchecked' LIMIT 1").first();
  if(row)await inspectStored(env,row);
}

async function photoBytes(file){
  if(!(file instanceof File)||!file.size||file.size>7*1024*1024)return null;
  const data=new Uint8Array(await file.arrayBuffer());
  const ascii=(from,to)=>String.fromCharCode(...data.subarray(from,to));
  const matches={
    "image/jpeg":data[0]===255&&data[1]===216&&data[2]===255,
    "image/png":data[0]===137&&ascii(1,8)==="PNG\r\n\x1a\n",
    "image/webp":ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP"
  };
  return matches[file.type]?data:null;
}

const safeField = value => typeof value==="string" && /^[a-z0-9_.[\]-]{1,120}$/i.test(value) ? value : null;
const providerHeaders = (env, requestId) => ({
  Authorization:"Bearer "+env.OPENAI_API_KEY.trim(),"X-Client-Request-Id":requestId
});

function safeTransportError(error,env){
  const secret=env.OPENAI_API_KEY?.trim();
  let message=String(error?.message||error?.name||"Unknown connection error");
  if(secret)message=message.replaceAll(secret,"[redacted]");
  return message.replace(/sk-[a-z0-9_-]+/gi,"[redacted]")
    .replace(/[a-z0-9_-]{28,}/gi,"[redacted]").slice(0,220);
}

function getModel(env,requestId){
  return providerFetch("/v1/models",{method:"GET",headers:providerHeaders(env,requestId)},12_000);
}
function listed(response,body){
  return response.ok&&!retiredModel(MODEL)&&Array.isArray(body?.data)&&body.data.some(entry=>entry.id===MODEL);
}
let modelStatus;
export async function imageModelStatus(env){
  if(!env.OPENAI_API_KEY)return json(503,{model:MODEL,available:false});
  if(!modelStatus||modelStatus.until<Date.now()){
    modelStatus={until:Date.now()+30000,pending:getModel(env,crypto.randomUUID()).then(({response,body})=>({
      model:MODEL,available:listed(response,body),upstreamStatus:response.status
    })).catch(()=>({model:MODEL,available:false}))};
  }
  const status=await modelStatus.pending;
  return json(status.available?200:503,status);
}

async function providerFetch(path,options,timeout){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(new DOMException("OpenAI request timed out","TimeoutError")),timeout);
  try{
    const response=await fetch("https://api.openai.com"+path,{...options,signal:controller.signal,redirect:"manual"});
    const body=await response.json().catch(error=>{
      if(controller.signal.aborted)throw controller.signal.reason;
      if(response.ok)throw error;
      return null;
    });
    return {response,body};
  }catch(error){
    if(controller.signal.aborted)throw controller.signal.reason;
    throw error;
  }finally{clearTimeout(timer)}
}

function providerDiagnostics(response,body){
  return {status:response.status,code:safeField(body?.error?.code),type:safeField(body?.error?.type),
    param:safeField(body?.error?.param),providerRequestId:safeField(response.headers.get("x-request-id"))};
}

export async function compilerReadiness(request,env,owner){
  const token=request.headers.get("X-Vell-Readiness");
  if(!owner&&(!env.VELL_READINESS_TOKEN||token!==env.VELL_READINESS_TOKEN))return json(401,{error:"sign_in_required"});
  if(request.method!=="GET")return json(405,{error:"get_required"});
  if(!env.OPENAI_API_KEY||!env.DB||!env.BUCKET)return json(503,{error:"sites_bindings_missing"});
  const requestId=crypto.randomUUID();
  const [openAI,database,storage]=await Promise.allSettled([
    Promise.resolve().then(()=>getModel(env,requestId)),
    Promise.resolve().then(()=>env.DB.prepare("SELECT SUM(operation='legacy') AS legacy, SUM(operation='compiler') AS compiler FROM garment_trial_calls").first()),
    Promise.resolve().then(()=>env.BUCKET.head("vell-compiler-readiness"))
  ]);
  const result={model:MODEL,requestId,
    paidTrialEnabled:env.VELL_ENABLE_PAID_EDITS==="approved"&&env.VELL_TRIAL_MODE==="single-test",
    databaseReady:database.status==="fulfilled"&&Boolean(database.value),
    storageReady:storage.status==="fulfilled"};
  if(result.databaseReady){
    result.legacyReservations=database.value.legacy||0;
    result.compilerReservations=database.value.compiler||0;
  }
  if(openAI.status==="fulfilled"){
    const {response,body}=openAI.value;
    result.modelAvailable=listed(response,body);
    result.openAIStatus=response.status;
    const diagnostics=providerDiagnostics(response,body);
    result.providerRequestId=diagnostics.providerRequestId;
    if(!response.ok){result.code=diagnostics.code;result.type=diagnostics.type}
  }else{
    result.modelAvailable=false;
    result.openAIError=safeTransportError(openAI.reason,env);
  }
  for(const [name,check] of [["openAI",openAI],["database",database],["storage",storage]]){
    if(check.status==="rejected")console.error("VELL compiler readiness check failed",{requestId,step:name,type:check.reason?.name});
  }
  console.info("VELL compiler readiness",result);
  return json(result.modelAvailable&&result.databaseReady&&result.storageReady?200:503,result);
}

export async function recoverGarment(request,env,ownerId){
  if(request.method!=="GET")return json(405,{error:"get_required"});
  const part=new URL(request.url).searchParams.get("image")||"result";
  if(!ownerId)return json(401,{error:"sign_in_required"});
  if(part!=="original"&&part!=="result")return json(400,{error:"invalid_image"});
  const row=await env.DB.prepare("SELECT input_digest,result_key FROM garment_trial_calls WHERE operation='compiler' AND state='completed' AND user_id=? ORDER BY id DESC LIMIT 1").bind(ownerId).first();
  if(!row?.result_key)return json(404,{error:"No completed garment is available"});
  const object=await env.BUCKET.get(part==="result"?row.result_key:row.input_digest+"/original");
  if(!object)return json(404,{error:"The saved image is missing from storage"});
  return new Response(object.body,{headers:{
    "Content-Type":part==="result"?"image/png":object.httpMetadata?.contentType||"application/octet-stream",
    "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"
  }});
}

export async function editGarment(request, env, userId, requestId = crypto.randomUUID(), referenceImage) {
  if (!userId) return json(401,{error:"sign_in_required"});
  if (request.method !== "POST") return json(405,{error:"post_required"});
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json(403,{error:"origin_not_allowed"});
  if (!env.DB || !env.BUCKET || !env.OPENAI_API_KEY || env.VELL_TRIAL_MODE !== "single-test" || env.VELL_ENABLE_PAID_EDITS !== "approved")
    return json(503,{error:"trial_disabled"});

  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 8*1024*1024) return json(413,{error:"image_size"});
  const form = await request.formData();
  const category=form.get("category");
  if(form.get("stage")!=="compile" || !compilerKinds.has(category) || form.get("consent")!=="yes")
    return json(400,{error:"invalid_trial_input"});
  if(form.get("model")!==MODEL||retiredModel(MODEL))return json(409,{error:"Confirm the active image model before processing"});
  if(form.get("modelId")!=="male")return json(400,{error:"unknown_character"});
  const photo=form.get("garment"), source=await photoBytes(photo);
  if(!source)return json(400,{error:"unsupported_photo"});
  const reference=referenceImage?.("/studio/assets/male/base.webp");
  if(!reference)return json(503,{error:"reference_unavailable"});
  const profile={shirt:"tee",tank:"tank",sweatshirt:"hoodie"}[category];
  const {body:payload,fields,images,version,fingerprint,architecture}=await garmentRequest(profile,reference,source,photo.type);
  if(form.get("preflight")==="yes")return json(200,{validated:true,dispatched:false,fields,images,version,fingerprint,architecture});
  if(form.get("fingerprint")!==fingerprint)return json(409,{error:"Repeat garment-only approval"});
  const databaseStage = "try-on";
  const key=await requestDigest(new TextEncoder().encode(JSON.stringify([userId,fingerprint])));
  const previous = await env.DB.prepare("SELECT * FROM garment_trial_calls WHERE user_id=? AND input_digest=? AND stage=?").bind(userId,key,databaseStage).first();
  if (previous) {
    const path=previous.result_key || await inspectStored(env,previous);
    if(path){
      const object=await env.BUCKET.get(path);
      if(object)return new Response(object.body,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}});
    }
    const running=["pending","processing"].includes(previous.state)&&Date.now()-previous.started_ms<=15*60_000;
    if(previous.failure_json)return json(502,{error:"OpenAI rejected the image edit",requestId,...JSON.parse(previous.failure_json)});
    return json(409,{checkpoint:previous.checkpoint,providerRequestId:previous.provider_request_id,error:running?"Your image is processing. Check again shortly.":"No saved result was found. The trial is paused. A new paid attempt requires approval."});
  }

  try{
    const {response,body}=await getModel(env,requestId);
    if(!listed(response,body)){
      const diagnostics=providerDiagnostics(response,body);
      console.warn("VELL compiler model check failed",{requestId,...diagnostics});
      return json(503,{error:"OpenAI model availability could not be verified",requestId,...diagnostics});
    }
  }catch(error){
    const reason=safeTransportError(error,env);
    console.error("VELL compiler model connection failed",{requestId,reason});
    return json(503,{error:"Sites could not check the OpenAI model: "+reason,requestId});
  }

  // Single SQL statement serializes competing writers. The SQL trigger supplies the permanent ten-call ceiling.
  const started = Date.now();
  const row=await env.DB.prepare("INSERT OR IGNORE INTO garment_trial_calls(user_id,input_digest,stage,started_ms,operation) VALUES (?,?,?,?,'compiler') RETURNING id").bind(userId,key,databaseStage,started).first();
  if (!row) return json(429,{error:"single_test_used"});
  let checkpoint="saving_original", providerRequestId=null;
  const log=(level,fields)=>console[level]("VELL garment edit",{
    requestId,reservation:row.id,stage:"compile",model:MODEL,checkpoint,ms:Date.now()-started,providerRequestId,...fields
  });
  log("info");
  try {
  await env.BUCKET.put(key+"/original",source,{httpMetadata:{contentType:photo.type}});
  checkpoint="dispatch_attempted";
  await env.DB.prepare("UPDATE garment_trial_calls SET state='processing',checkpoint=? WHERE id=?").bind(checkpoint,row.id).run();
  log("info");
  const {response,body:result}=await providerFetch("/v1/images/edits",{
    method:"POST",headers:providerHeaders(env,requestId),body:payload
  },TIMEOUT_MS);
  checkpoint="provider_http_"+response.status;
  providerRequestId=response.headers.get("x-request-id");
  await env.DB.prepare("UPDATE garment_trial_calls SET checkpoint=?,provider_request_id=? WHERE id=?").bind(checkpoint,providerRequestId,row.id).run();
  if(!response.ok){
    const diagnostics=providerDiagnostics(response,result);
    log("warn",diagnostics);
    await env.DB.prepare("UPDATE garment_trial_calls SET state='failed',finished_ms=?,failure_json=? WHERE id=?")
      .bind(Date.now(),JSON.stringify(diagnostics),row.id).run();
    return json(502,{error:"OpenAI rejected the image edit",requestId,...diagnostics});
  }
  checkpoint="decoding_provider_image";
  const image = Uint8Array.from(atob(result.data[0].b64_json),c=>c.charCodeAt(0));
  if(image[0]!==137||image[1]!==80||image[2]!==78||image[3]!==71)throw new Error("Provider output was not PNG");
  const resultKey = key+"/result.png";
  checkpoint="saving_result";
  await env.BUCKET.put(resultKey,image);
  await env.DB.prepare("UPDATE garment_trial_calls SET state='completed',checkpoint='stored',finished_ms=?,result_key=?,usage_json=? WHERE id=?").bind(Date.now(),resultKey,JSON.stringify(result.usage||null),row.id).run();
  checkpoint="stored";
  log("info");
  return new Response(image,{headers:{"Content-Type":"image/png","Cache-Control":"no-store","X-Request-Id":requestId}});
  }catch(error){
    log("error",{type:error?.name||"Error"});
    await env.DB.prepare("UPDATE garment_trial_calls SET state='failed',checkpoint=?,finished_ms=? WHERE id=? AND state!='completed'").bind(checkpoint,Date.now(),row.id).run()
      .catch(()=>log("error",{type:"checkpoint_write_failed"}));
    const errorByStep={
      saving_original:"Sites could not save the original photo",
      dispatch_attempted:error?.name==="TimeoutError"?"OpenAI did not respond within 180 seconds":"The connection to OpenAI ended before a response",
      decoding_provider_image:"OpenAI returned a response without a valid PNG",
      saving_result:"Sites could not finish saving the processed image"
    };
    return json(503,{error:errorByStep[checkpoint]||"Sites could not record the provider response",checkpoint,providerRequestId,requestId});
  }
}

const experimentProfiles={tee:"crew-neck T-shirt",polo:"polo",tank:"tank top",hoodie:"hoodie",jacket:"jacket"};
const experimentConfirmation="I approve one paid image edit";
const firstTrialProfiles=new Set(["tee","tank","hoodie","jersey"]);
const firstTrialBudget=150,firstTrialCeiling=50;
const firstTrialConfirmation="I approve the first garment trial";
async function experimentPricing(env,owner,query){
  const approval=await query("SELECT approved_ms FROM first_garment_trial WHERE owner=? AND budget_cents=?",owner,firstTrialBudget).first();
  const available=Boolean(env.OPENAI_API_KEY)&&env.VELL_EXPERIMENT_DISPATCH!=="disabled";
  return {model:MODEL,estimateCents,available,enabled:available&&Boolean(approval?.approved_ms),
    budget:firstTrialBudget,ceiling:firstTrialCeiling,callLimit:3,totalLimit:5,profiles:[...firstTrialProfiles]};
}

const garmentVersion="garment-only-v2";
const directTemplates={
  ...experimentProfiles, tank:"tank top, preserve straps and empty armholes",
  tee:"crew-neck T-shirt, preserve rib collar and short sleeve openings",
  jersey:"football jersey, preserve badge, sponsor lettering and mesh",
  polo:"polo shirt, preserve folded collar and button placket",
  long:"long-sleeve shirt, preserve cuffs and sleeve length",
  hoodie:"hoodie, preserve hood volume and drawstrings",
  jeans:"jeans, preserve denim wash, leg taper and ankle openings",
  tailored:"tailored trousers, preserve pleats, crease and break",
  cargo:"cargo trousers, preserve pocket placement and leg volume"
};
function directPrompt(profile){
  if(!Object.hasOwn(directTemplates,profile))throw Error("Unsupported garment profile");
  const lower=["jeans","tailored","cargo"].includes(profile);
  return [
    "You are a precision garment reconstruction engine for VELL.",
    "Image 1 defines target character proportions, pose, scale, camera and full canvas registration. Use it for geometry only.",
    "Image 2 defines the exact garment identity. Reconstruct the "+directTemplates[profile]+" to fit Image 1 in place.",
    "Return only the garment itself. Preserve exact color, fabric, texture, seams, stitching, graphics, lettering, logo placement, silhouette and intended fit.",
    "Exclude all body and mannequin parts including head, face, hair, neck, skin, shoulders, arms, hands, torso, legs and feet.",
    "Exclude "+(lower?"tops":"trousers")+", other garments, shoes, background, packaging, price tags, hangers and scenery.",
    "All non-garment pixels must be transparent. No matte or mannequin filler.",
    lower?"Keep waist and ankle openings clear.":"Preserve collar structure and sleeve shape. Keep collar, armholes and sleeve openings transparent with no neck cap or body filling.",
    "Do not crop, recenter, redesign or beautify. Prioritize garment fidelity and clean garment-only output over artistic interpretation."
  ].join(" ");
}
async function requestDigest(bytes){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function buildExperimentMultipart(env,row,sourceKey,texture,architecture="garment-only"){
  if(architecture!=="garment-only")throw Error("Retired output contract");
  const source=await env.BUCKET.get(sourceKey),ref=texture?.("/studio/assets/male/base.webp");
  if(!source||!ref)throw Error("Source image or pose reference is unavailable");
  return garmentRequest(row.profile,ref,await source.arrayBuffer(),row.mime);
}
async function garmentRequest(profile,ref,bytes,mime){
  const architecture="garment-only",version=garmentVersion;
  const suffix={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[mime];
  if(!suffix)throw Error("The source image format is unsupported");
  const garment=new File([bytes],"garment."+suffix,{type:mime});
  const reference=new File([ref],"reference.webp",{type:"image/webp"});
  if(!await photoBytes(garment)||!await photoBytes(reference))throw Error("Image bytes do not match the declared formats");
  const fields={...imageEditOptions,prompt:directPrompt(profile)};
  const body=new FormData();
  for(const file of [reference,garment])body.append("image[]",file);
  for(const [name,value] of Object.entries(fields))body.set(name,value);
  const images=await Promise.all([...body.values()].filter(v=>v instanceof File).map(async f=>[f.name,f.type,await requestDigest(await f.arrayBuffer())]));
  const fingerprint=await requestDigest(new TextEncoder().encode(JSON.stringify([architecture,version,profile,"vell-male-athletic-v1",fields,images])));
  return {body,fields,fingerprint,architecture,version,images};
}

function definitiveRetry(row){
  if(!row.first_trial||!row.reserved||!row.completed||row.failure!=="Provider HTTP 400")return false;
  const details=JSON.parse(row.dispatch_json||"null");
  if(row.retry_of)return retiredModel(row.model)&&details?.phase==="provider_response"&&details.status===400&&details.param==="model";
  return !details||(details.phase==="provider_response"&&details.status===400);
}

export async function qualityExperiment(request,env,owner,texture){
  if(!owner)return json(403,{error:"Owner sign-in is required"});
  const url=new URL(request.url),action=url.searchParams.get("action");
  let id=url.searchParams.get("id");
  if(request.method!=="GET"&&request.headers.get("Origin")!==url.origin)return json(403,{error:"Origin denied"});
  const query=(sql,...values)=>env.DB.prepare(sql).bind(...values);

  const prefix=key=>"quality/"+encodeURIComponent(owner)+"/"+key+"/";
  const quota=async()=>{
    const used=await query("SELECT COUNT(*) AS total, COALESCE(SUM(first_trial),0) AS trial FROM quality_experiment WHERE reserved IS NOT NULL").first();
    return {used:used.trial,remaining:Math.max(0,Math.min(3-used.trial,5-used.total))};
  };
  // Separate owner authorization. No general trial slots are reopened.
  const franceGrant=env.VELL_FRANCE_GRANT;
  const approvedFrance=(hash,fingerprint)=>franceGrant?.source===hash&&
    franceGrant?.fingerprint===fingerprint&&franceGrant?.cents===50;
  // Pin the original upload, never the generated France reference or the newest scan.
  async function franceSource(){
    const record=await query("SELECT input_digest,result_key FROM garment_trial_calls WHERE id=2 AND user_id=? AND operation='compiler' AND state='completed'",owner).first();
    if(!record?.input_digest||!record.result_key)throw Error("France benchmark unavailable");
    const key=record.input_digest+"/original";
    const [original,old]=await Promise.all([env.BUCKET.get(key),env.BUCKET.get(record.result_key)]);
    if(!original||!old)throw Error("Missing France source or comparison");
    const bytes=await original.arrayBuffer(),hash=await requestDigest(bytes);
    if(hash===await requestDigest(await old.arrayBuffer())||hash===await requestDigest(texture("/studio/assets/contract/france.png")))
      throw Error("A generated result cannot be the France source");
    return {bytes,hash,mime:original.httpMetadata?.contentType};
  }
  if(request.method==="GET"&&action==="france-preflight"){
    try{
      const {bytes,hash,mime}=await franceSource();
      if(url.searchParams.get("source")===hash)return new Response(bytes,{headers:{"Content-Type":mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
      const {fields,images,version,architecture,fingerprint}=await garmentRequest("jersey",texture("/studio/assets/male/base.webp"),bytes,mime);
      const extra=approvedFrance(hash,fingerprint)&&!await query("SELECT id FROM quality_experiment WHERE id=? AND reserved IS NOT NULL",hash).first();
      return json(200,{extraFranceSlot:extra,profile:"jersey",validated:true,dispatched:false,dryRunOnly:true,sourceHash:hash,fields,images,version,architecture,fingerprint,quota:await quota()});
    }catch{return json(422,{error:"Cannot verify the original France upload. No edit sent."})}
  }
  if(request.method==="GET"&&action==="status"&&!id){
    const latest=await query("SELECT id FROM quality_experiment WHERE owner=? ORDER BY COALESCE(reserved,created) DESC, created DESC, id DESC LIMIT 1",owner).first();
    if(!latest)return json(200,{id:null,quota:await quota(),retryBlockReason:"No scan has been uploaded."});
    id=latest.id;
  }
  if(request.method==="GET"&&!id){
    const rows=await query("SELECT * FROM quality_experiment WHERE owner=? ORDER BY created DESC",owner).all();
    return json(200,{cases:rows.results.map(row=>({...row,profile:row.corrected_profile||row.profile})),pricing:await experimentPricing(env,owner,query),quota:await quota()});
  }
  if(request.method==="POST"&&action==="activate"){
    const pricing=await experimentPricing(env,owner,query);
    if(!pricing.available)return json(423,{error:"The provider is unavailable or the trial is disabled"});
    const approval=await request.json().catch(()=>null);
    if(approval?.confirmation!==firstTrialConfirmation||approval.budgetCents!==firstTrialBudget)
      return json(400,{error:"Approve the displayed total reservation ceiling"});
    await query("INSERT OR IGNORE INTO first_garment_trial VALUES (?,?,?)",owner,Date.now(),firstTrialBudget).run();
    return json(200,{activated:true});
  }
  if(request.method==="POST"&&action==="stage"){
    const length=Number(request.headers.get("content-length"));
    if(!length||length>8*1024*1024)return json(413,{error:"Source image is too large"});
    const data=await request.formData(),profile=data.get("profile"),file=data.get("garment");
    if(!firstTrialProfiles.has(profile))return json(400,{error:"Choose T-shirt, Jersey, Tank top or Hoodie for this trial"});
    const bytes=await photoBytes(file);
    if(!bytes)return json(400,{error:"Expected a PNG, WebP or JPEG"});
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
    if(profile==="jersey"){
      try{
        const original=await franceSource();
        if(key!==original.hash||file.type!==original.mime)throw Error();
      }catch{return json(422,{error:"Only the verified France original is eligible for this pilot"})}
    }
    await env.BUCKET.put(prefix(key)+"original",bytes,{httpMetadata:{contentType:file.type}});
    await query("INSERT OR IGNORE INTO quality_experiment(owner,id,profile,mime,created) VALUES (?,?,?,?,?)",owner,key,profile,file.type,Date.now()).run();
    return json(200,{id:key});
  }
  if(!/^[a-f0-9]{64}$/.test(id||""))return json(400,{error:"Invalid experiment case"});
  const row=await query("SELECT * FROM quality_experiment WHERE owner=? AND id=?",owner,id).first();
  if(!row)return json(404,{error:"Experiment case not found"});
  row.profile=row.corrected_profile||row.profile;
  let original=row;
  const visited=new Set();
  while(original.retry_of){
    if(visited.has(original.id))return json(409,{error:"Retry history contains a cycle"});
    visited.add(original.id);
    const parent=await query("SELECT id,retry_of FROM quality_experiment WHERE owner=? AND id=?",owner,original.retry_of).first();
    if(!parent)return json(409,{error:"Original case unavailable"});
    original=parent;
  }
  const key=prefix(id),sourceKey=prefix(original.id)+"original";
  if(request.method==="GET"&&action==="preflight"){
    try{
      const {body,fields,fingerprint,architecture,version}=await buildExperimentMultipart(env,row,sourceKey,texture,url.searchParams.get("architecture")??"garment-only");
      const envelope=new Request("https://api.openai.com/v1/images/edits",{method:"POST",body});
      const contentType=envelope.headers.get("content-type");
      if(!/^multipart\/form-data; boundary=/.test(contentType))throw Error("Missing multipart boundary");
      const decoded=await envelope.formData(),files=decoded.getAll("image[]"),original=body.getAll("image[]");
      if(files.length!==2||Object.entries(fields).some(([name,value])=>decoded.get(name)!==value))throw Error("Multipart validation failed");
      for(const [index,file] of files.entries()){
        if(!(file instanceof File)||file.name!==original[index].name||file.type!==original[index].type||await requestDigest(await file.arrayBuffer())!==await requestDigest(await original[index].arrayBuffer())||!await photoBytes(file))throw Error("Multipart image validation failed");
      }
      return json(200,{validated:true,dispatched:false,fingerprint,architecture,version,dryRunOnly:!firstTrialProfiles.has(row.profile),contentType,images:files.map(file=>({name:file.name,type:file.type,size:file.size})),fields});
    }catch(error){return json(422,{error:safeTransportError(error,env)})}
  }
  if(request.method==="POST"&&action==="prepare-retry"){
    const eligibility=await quota();
    if(!definitiveRetry(row)||!eligibility.remaining||await env.BUCKET.head(key+"result"))return json(409,{error:"This case cannot be retried"});
    if(!await env.BUCKET.head(sourceKey))return json(409,{error:"The original garment is no longer available"});
    const child=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("explicit-retry:"+id))),x=>x.toString(16).padStart(2,"0")).join("");
    await query("INSERT OR IGNORE INTO quality_experiment(owner,id,profile,mime,created,retry_of) VALUES (?,?,?,?,?,?)",owner,child,row.profile,row.mime,Date.now(),id).run();
    return json(200,{id:child});
  }
  if(request.method==="GET"&&action==="status"){
    const rawReady=Boolean(await env.BUCKET.head(key+"result"));
    const uncertain=Boolean(row.reserved&&!row.completed&&Date.now()-row.reserved>240000);
    const review=JSON.parse(row.review_json||"null");
    const state=rawReady?(review?.decision==="passed"?"Completed":"Result ready"):
      row.failure||row.completed||uncertain?"Failed":row.reserved?"Processing":"Awaiting approval";
    const budget=await quota();
    const pending=Boolean(row.retry_of&&!row.reserved);
    const predecessor=pending?await query("SELECT * FROM quality_experiment WHERE owner=? AND id=?",owner,row.retry_of).first():null;
    const retry=definitiveRetry(row)&&!rawReady?await query("SELECT reserved FROM quality_experiment WHERE owner=? AND retry_of=?",owner,id).first():null;
    let retryBlockReason=null;
    if(!budget.remaining)retryBlockReason="No trial calls remain.";
    else if(rawReady)retryBlockReason="A saved result is available for free reprocessing.";
    else if(uncertain||row.reserved&&!row.completed)retryBlockReason="The provider outcome is still pending or unconfirmed.";
    else if(retry?.reserved)retryBlockReason="A later retry already used a reservation. Check the latest scan.";
    else if(!(pending?predecessor&&definitiveRetry(predecessor):definitiveRetry(row)))retryBlockReason=row.reserved?"The provider failure does not qualify for another retry.":"This upload is awaiting its first approval.";
    else if(pending&&await env.BUCKET.head(prefix(row.retry_of)+"result"))retryBlockReason="The previous attempt already has a saved result.";
    else if(!await env.BUCKET.head(sourceKey))retryBlockReason="The original garment image is missing from R2.";
    else if(!(await experimentPricing(env,owner,query)).enabled)retryBlockReason="The owner trial is disabled or the provider key is unavailable.";
    const savedReview=rawReady&&review?.decision==="passed"&&/^[a-f0-9]{64}$/.test(review.layerDigest)
      ?{name:typeof review.name==="string"?review.name.slice(0,80):null,
        trousers:["denim","street","night"].includes(review.trousers)?review.trousers:"denim"}:null;
    return json(200,{id,profile:row.profile,state,rawReady,savedReview,uncertain,canRetry:!pending&&!retryBlockReason,
      retryPending:pending&&!retryBlockReason,retryBlockReason,model:MODEL,reserved:Boolean(row.reserved),
      failure:row.failure||(uncertain?"The provider result is unconfirmed. No additional call will be sent.":null),
      diagnostics:JSON.parse(row.dispatch_json||"null"),quota:budget});
  }
  if(request.method==="GET"&&["original","result","layer","comparison"].includes(action)){
    const reviewedLayer=action==="layer"?JSON.parse(row.review_json||"null")?.layerDigest:null;
    const object=await env.BUCKET.get(action==="original"?sourceKey:reviewedLayer?key+"layer/"+reviewedLayer:key+action);
    if(!object)return json(404,{error:"Image not stored"});
    return new Response(object.body,{headers:{"Content-Type":action==="original"?row.mime:"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  if(request.method!=="POST")return json(405,{error:"Unsupported method"});
  if(action==="review"){
    const length=Number(request.headers.get("content-length"));
    if(!length||length>20*1024*1024)return json(413,{error:"Review is too large"});
    if(!await env.BUCKET.head(key+"result"))return json(409,{error:"Raw result is not stored"});
    const form=await request.formData(),report=form.get("report");
    if(typeof report!=="string"||report.length>10000)return json(400,{error:"Invalid review"});
    let review;
    try{review=JSON.parse(report)}catch{return json(400,{error:"Invalid review"})}
    if(!review||!["passed","failed"].includes(review.decision))return json(400,{error:"Invalid quality decision"});
    if(review.decision==="passed"){
      if(review.contract?.passed!==true||review.contract.failures?.length!==0||review.registration?.fitMethod!=="fabric-v1")
        return json(400,{error:"Passing garment-only evidence is required"});
      for(const part of ["layer","comparison"]){
        const blob=form.get(part);
        if(!blob||blob.type!=="image/png"||!await photoBytes(blob))return json(400,{error:"Missing quality evidence"});
        if(part==="layer"){
          const bytes=await blob.arrayBuffer();
          const frame=new DataView(bytes);
          if(frame.byteLength<26||frame.getUint32(16)!==1360||frame.getUint32(20)!==2048||frame.getUint8(25)!==6)return json(400,{error:"A registered RGBA layer is required"});
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),byte=>byte.toString(16).padStart(2,"0")).join("");
          review.layerDigest=digest;
          const layerKey=key+"layer/"+digest;
          if(!await env.BUCKET.head(layerKey))await env.BUCKET.put(layerKey,bytes);
        }else await env.BUCKET.put(key+part,blob.stream());
      }
    }
    await query("UPDATE quality_experiment SET review_json=? WHERE owner=? AND id=?",JSON.stringify(review),owner,id).run();
    return json(200,{saved:true});
  }
  if(action!=="dispatch")return json(405,{error:"Unsupported operation"});
  if(!firstTrialProfiles.has(row.profile))return json(400,{error:"This profile is outside the first trial"});
  const pricing=await experimentPricing(env,owner,query);
  if(!pricing.enabled)return json(423,{error:"Paid experiment is locked"});
  const approval=await request.json();
  if(approval?.confirmation!==experimentConfirmation||approval.ceilingCents!==pricing.ceiling||approval.model!==MODEL||retiredModel(MODEL))
    return json(400,{error:"Explicit approval of the current case ceiling is required"});
  const extra=row.profile==="jersey"&&approvedFrance(id,approval.fingerprint)&&pricing.ceiling===50;
  if(!extra&&!(await quota()).remaining)return json(423,{error:"Trial quota exhausted. No request sent."});
  if(row.profile==="jersey"){
    if(row.retry_of||row.reserved)return json(409,{error:"No repeat France edit"});
    try{
      const original=await franceSource();
      if(id!==original.hash||row.mime!==original.mime)throw Error();
    }catch{return json(409,{error:"Recheck the France source"})}
  }
  if(row.retry_of){
    const previous=await query("SELECT * FROM quality_experiment WHERE owner=? AND id=?",owner,row.retry_of).first();
    if(!previous||!definitiveRetry(previous)||await env.BUCKET.head(prefix(row.retry_of)+"result"))return json(409,{error:"The original attempt is not eligible for retry"});
  }
  if(approval.architecture!=="garment-only")return json(423,{error:"Retired output contract"});
  let payload;
  try{payload=await buildExperimentMultipart(env,row,sourceKey,texture,approval.architecture)}
  catch(error){return json(422,{error:safeTransportError(error,env)})}
  if(row.profile==="jersey"&&payload.images[1][2]!==id)return json(409,{error:"France image changed"});
  if(payload.fingerprint!==approval.fingerprint)return json(409,{error:"Repeat preflight for this request"});
  const {body,fields}=payload;
  try{
    const {response,body:models}=await getModel(env,crypto.randomUUID());
    if(!listed(response,models))return json(503,{error:"The approved image model is unavailable. No trial call was reserved."});
  }catch{return json(503,{error:"Model availability could not be verified. No trial call was reserved."});}
  const started=Date.now();
  // Reserve before the network call. A failed or ambiguous dispatch consumes the reservation.
  const reserved=extra?await query(`UPDATE quality_experiment SET reserved=?,ceiling_cents=50,model=?,prompt=?,first_trial=0,dispatch_json=?
    WHERE owner=? AND id=? AND profile='jersey' AND retry_of IS NULL AND reserved IS NULL AND completed IS NULL
    AND NOT EXISTS(SELECT 1 FROM quality_experiment WHERE id=? AND reserved IS NOT NULL)
    RETURNING id`,started,MODEL,fields.prompt,JSON.stringify({phase:"reserved",fingerprint:payload.fingerprint}),owner,id,id).first():
    await query(`UPDATE OR IGNORE quality_experiment SET reserved=?,ceiling_cents=?,model=?,prompt=?,first_trial=1
    WHERE owner=? AND id=? AND reserved IS NULL AND
    (SELECT COUNT(*) FROM quality_experiment WHERE reserved IS NOT NULL)<5 AND
    (SELECT COUNT(*) FROM quality_experiment WHERE first_trial=1 AND reserved IS NOT NULL)<3 AND
    EXISTS(SELECT 1 FROM first_garment_trial WHERE owner=? AND budget_cents=?) AND
    (SELECT COALESCE(SUM(ceiling_cents),0) FROM quality_experiment WHERE first_trial=1 AND reserved IS NOT NULL)+?<=?
    RETURNING id`,started,pricing.ceiling,MODEL,fields.prompt,owner,id,owner,pricing.budget,pricing.ceiling,pricing.budget).first();
  if(!reserved)return json(409,{error:"Case or profile already dispatched, or experiment quota exhausted"});
  const requestId=crypto.randomUUID();
  let phase="provider_dispatch",diagnostics={clientRequestId:requestId,version:payload.version,fingerprint:payload.fingerprint};
  try{
    const {response,body:result}=await providerFetch("/v1/images/edits",{method:"POST",headers:providerHeaders(env,requestId),body},TIMEOUT_MS);
    diagnostics={...diagnostics,...providerDiagnostics(response,result)};
    phase="provider_response";
    if(!response.ok&&result?.error?.message)diagnostics.message=safeTransportError(Error(result.error.message),env);
    if(!response.ok)throw Error("Provider HTTP "+response.status);
    const png=Uint8Array.from(atob(result.data[0].b64_json),c=>c.charCodeAt(0));
    if(png[0]!==137||png[1]!==80||png[2]!==78||png[3]!==71)throw Error("Provider output was not PNG");
    phase="raw_storage";
    await env.BUCKET.put(key+"result",png);
    phase="recording_result";
    await query("UPDATE quality_experiment SET completed=?,provider_id=?,usage_json=?,failure=NULL,dispatch_json=? WHERE owner=? AND id=?",Date.now(),diagnostics.providerRequestId,JSON.stringify(result.usage||null),JSON.stringify({...diagnostics,phase:"stored"}),owner,id).run();
    return json(200,{stored:true});
  }catch(error){
    const reason=safeTransportError(error,env);
    const failure=phase==="raw_storage"?"Provider output received, but raw storage failed":phase==="recording_result"?"Raw output stored, but the case record could not be updated":reason;
    diagnostics={...diagnostics,phase};
    await query("UPDATE quality_experiment SET completed=?,failure=?,provider_id=?,dispatch_json=? WHERE owner=? AND id=?",Date.now(),failure,diagnostics.providerRequestId||null,JSON.stringify(diagnostics),owner,id).run();
    console.warn("VELL experiment failed",{id,phase,...diagnostics});
    return json(502,{error:failure,diagnostics});
  }
}
