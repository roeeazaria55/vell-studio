import {personalWardrobe} from "./garments/wardrobe.mjs";
import {preview,studioTexture} from "./garments/preview.mjs";
import {editGarment,reconcileLegacy,compilerReadiness,recoverGarment,qualityExperiment,imageModelStatus} from "./garments/edit.mjs";
const DEFAULT_ORIGIN = "https://roeeazaria55.github.io";
const WINDOW_MS = 60_000;

function response(status, data, origin, extra = {}) {
  const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin", ...extra};
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(data), {status,headers});
}

export function createRateLimiter({now = Date.now, maxKeys = 4096} = {}) {
  const counts = new Map();
  let activeWindow = -1;
  return (key, limit) => {
    const time = now();
    const window = Math.floor(time / WINDOW_MS);
    if (window !== activeWindow) {
      counts.clear();
      activeWindow = window;
    }
    const count = counts.get(key) || 0;
    if (count >= limit || (!count && counts.size >= maxKeys)) {
      return Math.ceil(((window + 1) * WINDOW_MS - time) / 1000);
    }
    counts.set(key, count + 1);
    return 0;
  };
}

export function createHandler({sites = false, now, maxKeys} = {}) {
  const healthLimit = createRateLimiter({now, maxKeys});
  const sessionLimit = createRateLimiter({now, maxKeys});

  return async (request, env = {}) => {
    const origin = request.headers.get("Origin");
    const url = new URL(request.url);
    const allowedOrigin = env.VELL_ALLOWED_ORIGIN || DEFAULT_ORIGIN;

    if(url.pathname==="/api/wardrobe")return personalWardrobe(request,env,sites&&request.headers.get("oai-authenticated-user-id"));
    const trialOwner = Boolean(sites && request.headers.get("oai-authenticated-user-id") && env.VELL_TRIAL_OWNER_EMAIL && request.headers.get("oai-authenticated-user-email")?.toLowerCase() === env.VELL_TRIAL_OWNER_EMAIL.toLowerCase());
    if(sites&&url.pathname==="/api/garments/model"&&request.method==="GET"){
      const wait=healthLimit("garment-model",15);
      if(wait)return response(429,{error:"rate_limited"},null,{"Retry-After":String(wait)});
      return imageModelStatus(env);
    }
    if(sites&&url.pathname==="/api/garments/experiment"){
      return qualityExperiment(request,env,trialOwner&&request.headers.get("oai-authenticated-user-id"),studioTexture);
    }
    if(url.pathname==="/quality-lab"){
      if(!sites||request.method!=="GET")return new Response(null,{status:404});
      if(!request.headers.get("oai-authenticated-user-id"))return Response.redirect(new URL("/signin-with-chatgpt?return_to=%2Fquality-lab",url),302);
      if(!trialOwner)return new Response("Private quality lab",{status:403});
      return preview(request,true);
    }
    if ((url.pathname === "/preview" || url.pathname.startsWith("/studio/")) && request.method === "GET") {
      if(url.pathname==="/preview" && env.DB && env.BUCKET) await reconcileLegacy(env).catch(()=>console.error("Legacy storage inspection unavailable"));
      return preview(request, trialOwner);
    }
    if (sites&&url.pathname === "/api/garments/readiness") return compilerReadiness(request,env,trialOwner);
    if (sites&&url.pathname === "/api/garments/recovery"){
      return recoverGarment(request,env,trialOwner&&request.headers.get("oai-authenticated-user-id"));
    }
    if (url.pathname === "/api/garments/edit") {
      const requestId=crypto.randomUUID(), started=Date.now();
      try {
        const result=await editGarment(request, env, trialOwner && request.headers.get("oai-authenticated-user-id"),requestId,studioTexture);
        result.headers.set("X-Request-Id",requestId);
        if(result.status>=400)console.warn("VELL garment request",{requestId,status:result.status,ms:Date.now()-started});
        return result;
      } catch(error) {
        console.error("VELL garment request failed",{requestId,type:error?.name,ms:Date.now()-started});
        return response(503, {error:"garment_processing_unavailable",requestId},null,{"X-Request-Id":requestId});
      }
    }
    if (url.pathname === "/api/session") {
      if (origin && origin !== url.origin) return response(403, {error:"origin_not_allowed"});
      if (request.method !== "GET") return response(405, {error:"method_not_allowed"}, null, {Allow:"GET"});

      // Sites dispatch supplies identity. The standalone Node adapter never trusts these headers.
      const userId = sites && request.headers.get("oai-authenticated-user-id");
      if (!userId) return response(401, {error:"sign_in_required"});
      const retry = sessionLimit(userId, 20);
      if (retry) return response(429, {error:"rate_limited"}, null, {"Retry-After":String(retry)});
      const allowedUsers = (env.VELL_ALLOWED_USER_IDS || "").split(",").map(id => id.trim());
      return response(200, {authenticated:true, engineAccess:allowedUsers.includes(userId)});
    }

    if (origin && origin !== allowedOrigin) return response(403, {error:"origin_not_allowed"});
    const cors = origin === allowedOrigin ? origin : null;
    if (url.pathname !== "/api/health") return response(404, {error:"not_found"}, cors);
    if (request.method !== "GET" && request.method !== "OPTIONS") {
      return response(405, {error:"method_not_allowed"}, cors, {Allow:"GET, OPTIONS"});
    }

    // Use Cloudflare's ingress IP, never an arbitrary forwarded header supplied to Node.
    const key = (sites && request.headers.get("CF-Connecting-IP")) || "shared";
    const retry = healthLimit(key, 60);
    if (retry) return response(429, {error:"rate_limited"}, cors, {"Retry-After":String(retry)});
    if (request.method === "OPTIONS") {
      return new Response(null, {status:204, headers:{
        "Vary":"Origin","Access-Control-Allow-Origin":allowedOrigin,
        "Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Max-Age":"600"
      }});
    }
    return response(200, {service:"vell-engine",phase:"foundation",status:"ok",imageGeneration:false}, cors);
  };
}

export const handle = createHandler();
export default {fetch:createHandler({sites:true})};
