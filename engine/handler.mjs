// Portable Web Request/Response handler. No paid operations in this phase.
const DEFAULT_ORIGIN = "https://roeeazaria55.github.io";
function response(status, data, origin, extra = {}) {
  const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin", ...extra};
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(data), {status,headers});
}
export async function handle(request, env = {}) {
  const origin = request.headers.get("Origin");
  const allowedOrigin = env.VELL_ALLOWED_ORIGIN || DEFAULT_ORIGIN;
  if (origin && origin !== allowedOrigin) return response(403,{error:"origin_not_allowed"});
  const cors = origin === allowedOrigin ? origin : null;
  const path = new URL(request.url).pathname;
  if (path !== "/api/health") return response(404,{error:"not_found"},cors);
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{"Vary":"Origin","Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Max-Age":"600"}});
  if (request.method !== "GET") return response(405,{error:"method_not_allowed"},cors,{"Allow":"GET, OPTIONS"});
  return response(200,{service:"vell-engine",phase:"foundation",status:"ok",imageGeneration:false},cors);
}
export default {fetch:handle};
