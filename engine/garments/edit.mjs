// Called only by the Sites Worker after identity and allowlist checks.
const MODEL = "gpt-image-2.6-sunburst";
const prompts = {
  product: "Edit the supplied photograph of a shirt or tank top into a transparent catalog cutout. Keep the actual fabric color, seams, drape, neckline, shape, print and logo. Use subtle realistic fabric volume. Remove the surroundings, person and hanger.",
  "try-on": "Edit reference one, the full-length VELL character. Replace only the top with the exact shirt or tank top from reference two. Preserve the face, hair, pose, hands, anatomy, all other clothes, footwear, lighting, camera, margins and foot baseline. Preserve logos, color, cloth texture, neckline and seams. Return the whole character on transparent alpha."
};
const json = (status, data) => Response.json(data, {status, headers:{"Cache-Control":"no-store"}});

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
    const refs = {male:"https://roeeazaria55.github.io/vell-studio/studio/assets/male/denim.webp",female:"https://images.higgs.ai/?default=1&output=webp&url="+encodeURIComponent("https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261112_034542_a6430ecf-9862-412c-8ef6-5745115bd78c.png")+"&w=1360&q=85"};
    const id = form.get("modelId");
    if (!Object.hasOwn(refs,id)) return json(400,{error:"unknown_character"});
    const reference = await fetch(refs[id]);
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
  const previous = await env.DB.prepare("SELECT result_key FROM garment_trial_calls WHERE user_id=? AND input_digest=? AND stage=?").bind(userId,key,stage).first();
  if (previous) {
    if (!previous.result_key) return json(409,{error:"already_reserved"});
    const object = await env.BUCKET.get(previous.result_key);
    return object ? new Response(object.body,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}}) : json(503,{error:"result_unavailable"});
  }

  // Single SQL statement serializes competing writers. The SQL trigger supplies the permanent ten-call ceiling.
  const started = Date.now();
  const row = await env.DB.prepare("INSERT OR IGNORE INTO garment_trial_calls(user_id,input_digest,stage,started_ms) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM garment_trial_calls)<1 RETURNING id").bind(userId,key,stage,started).first();
  if (!row) return json(429,{error:"single_test_used"});
  const payload = new FormData();
  for (const file of files) payload.append("image[]",file);
  for (const [field,value] of Object.entries({model:MODEL,prompt:prompts[stage],n:"1",background:"transparent",output_format:"png",size:stage==="product"?"1024x1024":"1024x1536"})) payload.set(field,value);
  await env.BUCKET.put(key+"/original",files.at(-1).stream());
  const response = await fetch("https://api.openai.com/v1/images/edits",{
    method:"POST",redirect:"error",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY},body:payload
  });
  if (!response.ok) return json(502,{error:"image_provider_failed"});
  const result = await response.json();
  const image = Uint8Array.from(atob(result.data[0].b64_json),c=>c.charCodeAt(0));
  const resultKey = key+"/result.png";
  await env.BUCKET.put(resultKey,image);
  await env.DB.prepare("UPDATE garment_trial_calls SET finished_ms=?,result_key=?,usage_json=? WHERE id=?").bind(Date.now(),resultKey,JSON.stringify(result.usage||null),row.id).run();
  return new Response(image,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}});
}
