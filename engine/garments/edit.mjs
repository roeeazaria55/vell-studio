// Called only by the Sites Worker after identity and allowlist checks.
const MODEL = "gpt-image-1.5";
const TIMEOUT_MS = 180_000;
const compilerKinds = new Set(["tank","shirt","sweatshirt"]);
const prompts = {
  product: "Edit the supplied photograph of a shirt or tank top into a transparent catalog cutout. Keep the actual fabric color, seams, drape, neckline, shape, print and logo. Use subtle realistic fabric volume. Remove the surroundings, person and hanger.",
  "try-on": "Edit reference one, the full-length VELL character. Replace only the top with the exact shirt or tank top from reference two. Preserve the face, hair, pose, hands, anatomy, all other clothes, footwear, lighting, camera, margins and foot baseline. Preserve logos, color, cloth texture, neckline and seams. Return the whole character on transparent alpha."
};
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

export async function editGarment(request, env, userId, requestId = crypto.randomUUID(), referenceImage) {
  if (!userId) return json(401,{error:"sign_in_required"});
  if (request.method !== "POST") return json(405,{error:"post_required"});
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json(403,{error:"origin_not_allowed"});
  if (!env.DB || !env.BUCKET || !env.OPENAI_API_KEY || env.VELL_TRIAL_MODE !== "single-test" || env.VELL_ENABLE_PAID_EDITS !== "approved")
    return json(503,{error:"trial_disabled"});

  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 8*1024*1024) return json(413,{error:"image_size"});
  const form = await request.formData();
  const stage = form.get("stage");
  const category = form.get("category"), compile = stage === "compile";
  if (!(compile ? compilerKinds.has(category) : Object.hasOwn(prompts,stage) && category === "tops") || form.get("consent") !== "yes")
    return json(400,{error:"invalid_trial_input"});
  const photo=form.get("garment"), source=await photoBytes(photo);
  if(!source)return json(400,{error:"unsupported_photo"});
  const files = [photo];
  if (compile || stage === "try-on") {
    const refs = /* studio-references */ {};
    const id = form.get("modelId"), look = Number(form.get("lookIndex"));
    const path = compile ? (id === "male" && "studio/assets/male/base.webp") : Object.hasOwn(refs,id) && Number.isInteger(look) && refs[id][look];
    if (!path) return json(400,{error:"unknown_character"});
    const bundled=referenceImage?.("/"+path);
    const reference=bundled||await fetch(new URL(path,"https://roeeazaria55.github.io/vell-studio/"),{
      signal:AbortSignal.timeout(12_000),redirect:"error"
    }).then(response=>response.ok?response.arrayBuffer():null);
    if(!reference)return json(503,{error:"reference_unavailable"});
    files.unshift(new File([reference], "character.webp",{type:"image/webp"}));
  }
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    b=>b.toString(16).padStart(2,"0")).join("");
  const hashes = await Promise.all(files.map(file=>file.arrayBuffer().then(digest)));
  const prompt = compile
    ? `Use image one as the exact pose and framing reference. Fit the ${category} in image two to that body in place, matching fabric, seams, print and color. Return the fitted garment along with the visible neck, arms and hands from image one. Include the garment sleeves and lowered hood if present. Keep the same frame and pixel registration as image one. Do not crop or recenter. Remove the head, trousers, shoes and scenery, including skin below the hem except for the hands. All pixels outside the dressed upper body must be transparent. The neck opening is centered at 50% width, around 16% frame height. Match the reference shoulders and waist. Preserve the visible neck, exposed arms, hands and shoulder shape exactly where the garment leaves them exposed.`
    : prompts[stage];
  const databaseStage = compile ? "try-on" : stage;
  const key = await digest(new TextEncoder().encode(JSON.stringify([userId,MODEL,prompt,hashes])));
  const previous = await env.DB.prepare("SELECT * FROM garment_trial_calls WHERE user_id=? AND input_digest=? AND stage=?").bind(userId,key,databaseStage).first();
  if (previous) {
    const path=previous.result_key || await inspectStored(env,previous);
    if(path){
      const object=await env.BUCKET.get(path);
      if(object)return new Response(object.body,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}});
    }
    const running=["pending","processing"].includes(previous.state)&&Date.now()-previous.started_ms<=15*60_000;
    return json(409,{error:running?"Your image is processing. Check again shortly.":"No saved result was found. The trial is paused. A new paid attempt requires approval."});
  }

  // Single SQL statement serializes competing writers. The SQL trigger supplies the permanent ten-call ceiling.
  const started = Date.now();
  const row = compile
    ? await env.DB.prepare("INSERT OR IGNORE INTO garment_trial_calls(user_id,input_digest,stage,started_ms,operation) VALUES (?,?,?,?,'compiler') RETURNING id").bind(userId,key,databaseStage,started).first()
    : await env.DB.prepare("INSERT OR IGNORE INTO garment_trial_calls(user_id,input_digest,stage,started_ms) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM garment_trial_calls)<1 RETURNING id").bind(userId,key,databaseStage,started).first();
  if (!row) return json(429,{error:"single_test_used"});
  let checkpoint="saving_original", providerRequestId=null;
  const log=(level,fields)=>console[level]("VELL garment edit",{
    requestId,reservation:row.id,stage,model:MODEL,checkpoint,ms:Date.now()-started,providerRequestId,...fields
  });
  log("info");
  try {
  const payload = new FormData();
  for (const file of files) payload.append("image[]",file);
  for (const [field,value] of Object.entries({model:MODEL,prompt,n:"1",quality:"medium",input_fidelity:"high",background:"transparent",output_format:"png",size:stage==="product"?"1024x1024":"1024x1536"})) payload.set(field,value);
  await env.BUCKET.put(key+"/original",source,{httpMetadata:{contentType:photo.type}});
  checkpoint="dispatch_attempted";
  await env.DB.prepare("UPDATE garment_trial_calls SET state='processing',checkpoint=? WHERE id=?").bind(checkpoint,row.id).run();
  log("info");
  const response = await fetch("https://api.openai.com/v1/images/edits",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(TIMEOUT_MS),
    headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"X-Client-Request-Id":requestId},body:payload
  });
  checkpoint="provider_http_"+response.status;
  providerRequestId=response.headers.get("x-request-id");
  await env.DB.prepare("UPDATE garment_trial_calls SET checkpoint=?,provider_request_id=? WHERE id=?").bind(checkpoint,providerRequestId,row.id).run();
  if(!response.ok){
    const providerError=await response.json().catch(()=>null);
    const candidate=providerError?.error?.code;
    log("warn",{status:response.status,code:typeof candidate==="string"&&/^[a-z0-9_]{1,80}$/i.test(candidate)?candidate:null});
    throw new Error("Provider rejected image edit");
  }
  const result = await response.json();
  const image = Uint8Array.from(atob(result.data[0].b64_json),c=>c.charCodeAt(0));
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
    return json(503,{error:"The image could not be completed. Check again to recover any saved image. No automatic retry will be sent.",requestId});
  }
}
