// Called only by the Sites Worker after identity and allowlist checks.
const MODEL = "gpt-image-1.5";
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
  return providerFetch("/v1/models/"+MODEL,{headers:providerHeaders(env,requestId)},12_000);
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
    result.modelAvailable=response.ok&&body?.id===MODEL;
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
  const token=request.headers.get("X-Vell-Recovery");
  const diagnostic=part==="result"&&env.VELL_RECOVERY_TOKEN&&token===env.VELL_RECOVERY_TOKEN;
  if(!ownerId&&!diagnostic)return json(401,{error:"sign_in_required"});
  if(part!=="original"&&part!=="result")return json(400,{error:"invalid_image"});
  const query="SELECT input_digest,result_key FROM garment_trial_calls WHERE operation='compiler' AND state='completed'";
  const row=ownerId
    ? await env.DB.prepare(query+" AND user_id=? ORDER BY id DESC LIMIT 1").bind(ownerId).first()
    : await env.DB.prepare(query+" ORDER BY id DESC LIMIT 1").first();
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
  if(form.get("modelId")!=="male")return json(400,{error:"unknown_character"});
  const photo=form.get("garment"), source=await photoBytes(photo);
  if(!source)return json(400,{error:"unsupported_photo"});
  const reference=referenceImage?.("/studio/assets/male/base.webp");
  if(!reference)return json(503,{error:"reference_unavailable"});
  const files=[new File([reference],"character.webp",{type:"image/webp"}),photo];
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    b=>b.toString(16).padStart(2,"0")).join("");
  const hashes = await Promise.all(files.map(file=>file.arrayBuffer().then(digest)));
  const prompt = `Use image one as the exact pose and framing reference. Fit the ${category} in image two to that body in place, matching fabric, seams, print and color. Return the fitted garment along with the visible neck, arms and hands from image one. Include the garment sleeves and lowered hood if present. Keep the same frame and pixel registration as image one. Do not crop or recenter. Remove the head, trousers, shoes and scenery, including skin below the hem except for the hands. All pixels outside the dressed upper body must be transparent. The neck opening is centered at 50% width, around 16% frame height. Match the reference shoulders and waist. Preserve the visible neck, exposed arms, hands and shoulder shape exactly where the garment leaves them exposed.`;
  const databaseStage = "try-on";
  const key = await digest(new TextEncoder().encode(JSON.stringify([userId,MODEL,prompt,hashes])));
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
    if(!response.ok||body?.id!==MODEL){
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
  const payload = new FormData();
  for (const file of files) payload.append("image[]",file);
  for (const [field,value] of Object.entries({model:MODEL,prompt,n:"1",quality:"medium",input_fidelity:"high",background:"transparent",output_format:"png",size:"1024x1536"})) payload.set(field,value);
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
