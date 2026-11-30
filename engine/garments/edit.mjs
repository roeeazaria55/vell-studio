// Called only by the Sites Worker after identity and allowlist checks.
const MODEL = "gpt-image-2.6-sunburst";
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

export async function editGarment(request, env, userId) {
  if (!userId) return json(401,{error:"sign_in_required"});
  if (request.method !== "POST") return json(405,{error:"post_required"});
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json(403,{error:"origin_not_allowed"});
  if (env.VELL_TRIAL_MODE !== "single-test" || !env.DB || !env.BUCKET || !env.OPENAI_API_KEY)
    return json(503,{error:"trial_disabled"});

  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 8*1024*1024) return json(413,{error:"image_size"});
  const form = await request.formData();
  const stage = form.get("stage");
  if (!Object.hasOwn(prompts,stage) || form.get("category") !== "tops" || form.get("consent") !== "yes")
    return json(400,{error:"invalid_trial_input"});
  const files = [form.get("garment")];
  if (stage === "try-on") {
    const refs = /* studio-references */ {};
    const id = form.get("modelId"), look = Number(form.get("lookIndex"));
    const path = Object.hasOwn(refs,id) && Number.isInteger(look) && refs[id][look];
    if (!path) return json(400,{error:"unknown_character"});
    const reference = await fetch(new URL(path,"https://roeeazaria55.github.io/vell-studio/"));
    if (!reference.ok) return json(503,{error:"reference_unavailable"});
    files.unshift(new File([await reference.blob()], "character.webp",{type:"image/webp"}));
  }
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    b=>b.toString(16).padStart(2,"0")).join("");
  const hashes = [];
  for (const file of files) {
    if (!(file instanceof File) || !file.size || !["image/png","image/webp","image/jpeg"].includes(file.type))
      return json(400,{error:"unsupported_photo"});
    hashes.push(await digest(await file.arrayBuffer()));
  }
  const key = await digest(new TextEncoder().encode(JSON.stringify([userId,MODEL,prompts[stage],hashes])));
  const previous = await env.DB.prepare("SELECT * FROM garment_trial_calls WHERE user_id=? AND input_digest=? AND stage=?").bind(userId,key,stage).first();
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
  const row = await env.DB.prepare("INSERT OR IGNORE INTO garment_trial_calls(user_id,input_digest,stage,started_ms) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM garment_trial_calls)<1 RETURNING id").bind(userId,key,stage,started).first();
  if (!row) return json(429,{error:"single_test_used"});
  let checkpoint="saving_original";
  try {
  const payload = new FormData();
  for (const file of files) payload.append("image[]",file);
  for (const [field,value] of Object.entries({model:MODEL,prompt:prompts[stage],n:"1",background:"transparent",output_format:"png",size:stage==="product"?"1024x1024":"1024x1536"})) payload.set(field,value);
  await env.BUCKET.put(key+"/original",await files.at(-1).arrayBuffer());
  checkpoint="dispatch_attempted";
  await env.DB.prepare("UPDATE garment_trial_calls SET state='processing',checkpoint=? WHERE id=?").bind(checkpoint,row.id).run();
  const response = await fetch("https://api.openai.com/v1/images/edits",{
    method:"POST",redirect:"error",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY},body:payload
  });
  checkpoint="provider_http_"+response.status;
  await env.DB.prepare("UPDATE garment_trial_calls SET checkpoint=?,provider_request_id=? WHERE id=?").bind(checkpoint,response.headers.get("x-request-id"),row.id).run();
  if(!response.ok)throw new Error("Provider rejected image edit");
  const result = await response.json();
  const image = Uint8Array.from(atob(result.data[0].b64_json),c=>c.charCodeAt(0));
  const resultKey = key+"/result.png";
  checkpoint="saving_result";
  await env.BUCKET.put(resultKey,image);
  await env.DB.prepare("UPDATE garment_trial_calls SET state='completed',checkpoint='stored',finished_ms=?,result_key=?,usage_json=? WHERE id=?").bind(Date.now(),resultKey,JSON.stringify(result.usage||null),row.id).run();
  return new Response(image,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}});
  }catch{
    console.error("Garment edit failed",{reservation:row.id,checkpoint});
    await env.DB.prepare("UPDATE garment_trial_calls SET state='failed',checkpoint=?,finished_ms=? WHERE id=? AND state!='completed'").bind(checkpoint,Date.now(),row.id).run();
    return json(503,{error:"The image could not be completed. Check again to recover any saved image. No automatic retry will be sent."});
  }
}
