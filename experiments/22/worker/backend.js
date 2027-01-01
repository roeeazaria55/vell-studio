const J=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const kinds=['חולצה','מכנסיים','מכנסיים קצרים','קפוצ׳ון עם רוכסן','מעיל פתוח','סניקרס'];
const LIMIT=2_000_000;
async function bounded(req,cap){
 if(Number(req.headers.get('Content-Length')||0)>cap)throw Error('oversize');
 const reader=req.body?.getReader();if(!reader)throw Error('empty');let chunks=[],n=0;
 for(;;){let {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>cap){await reader.cancel();throw Error('oversize')}chunks.push(value)}
 let b=new Uint8Array(n),p=0;for(const c of chunks){b.set(c,p);p+=c.length}return b;
}
// JPEG header parser: staging is still UNVERIFIED until full server-side
// Pillow decode by persistent compiler; never pretend header is a full decode.
function jpegDimensions(b){
 if(b.length<1000||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return null;
 let i=2;while(i+4<b.length){if(b[i++]!==255)return null;while(b[i]===255)i++;
 let m=b[i++];if(m===0xda||m===0xd9)return null;let len=b[i]*256+b[i+1];if(len<2||i+len>b.length)return null;
 if([0xc0,0xc1,0xc2].includes(m)){if(len<8)return null;let h=b[i+3]*256+b[i+4],w=b[i+5]*256+b[i+6];return Math.min(w,h)>=320&&Math.max(w,h)<=1600?{w,h}:null}i+=len;}return null;
}
const validLook=v=>Array.isArray(v)&&v.length===7&&v.every((n,i)=>Number.isInteger(n)&&n>=0&&n<[6,4,2,1,4,5,4][i])&&!(v[0]===0&&v[2]===1);

const jobId=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const safeColumns='id,source_sha,kind,state,created,updated,validation,request_sha,cost_cap_microusd,raw_sha,error,lease_until,preflight_json';
async function getJob(db,id){return db.prepare('SELECT '+safeColumns+' FROM jobs21 WHERE id=?').bind(id).first()}
const runnerKinds=['חולצה','מכנסיים','מכנסיים קצרים','קפוצ׳ון עם רוכסן','מעיל פתוח'];
// Only the Sites owner-private service boundary may run the compiler bridge.
// Service bearer is consumed by dispatch; a browser visitor has a separate
// platform identity. Never accept browser-origin requests on service routes.
async function runnerApi(req,env,u){
 const db=env.DB,action=u.searchParams.get('action'),id=u.searchParams.get('id');
 if(req.headers.get('oai-authenticated-user-id')||req.headers.get('Origin')||
    req.headers.get('X-VELL-Bridge')!=='22')return J({error:'service-only'},403);
 const now=Date.now();
 if(action==='heartbeat'&&req.method==='POST'){
  await db.prepare("INSERT INTO runner_heartbeat22 VALUES(1,?,'preflight-only') ON CONFLICT(id) DO UPDATE SET seen=excluded.seen,mode=excluded.mode").bind(now).run();
  return J({ok:true,paidDispatch:false});
 }
 if(action==='queue'&&req.method==='GET'){
  return J((await db.prepare("SELECT "+safeColumns+" FROM jobs21 WHERE (state='Awaiting Confirmation' OR (state='Preparing' AND lease_until<?)) ORDER BY created DESC LIMIT 25").bind(now).all()).results.filter(r=>runnerKinds.includes(r.kind)));
 }
 if(!jobId(id))return J({error:'job-id'},400);
 if(action==='claim'&&req.method==='POST'){
  const row=await getJob(db,id);
  if(!row||!runnerKinds.includes(row.kind))return J({error:'unsupported-job'},422);
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
  const lease=await hex(new TextEncoder().encode(token));
  const until=now+180000;
  const result=await db.prepare("UPDATE jobs21 SET state='Preparing',lease_sha=?,lease_until=?,updated=?,error=NULL WHERE id=? AND (state='Awaiting Confirmation' OR (state='Preparing' AND lease_until<?))").bind(lease,until,now,id,now).run();
  const actual=await db.prepare("SELECT state,lease_sha,lease_until FROM jobs21 WHERE id=?").bind(id).first();
  if(actual?.state!=='Preparing'||actual.lease_sha!==lease||actual.lease_until!==until)return J({error:'not-claimable'},409);
  return J({claim:token,leaseUntil:until,job:await getJob(db,id)});
 }
 const token=req.headers.get('X-VELL-Lease');
 if(!jobId(token))return J({error:'lease-required'},403);
 const lease=await hex(new TextEncoder().encode(token));
 const row=await db.prepare("SELECT * FROM jobs21 WHERE id=? AND state='Preparing' AND lease_sha=? AND lease_until>=?").bind(id,lease,now).first();
 if(!row)return J({error:'expired-or-cancelled-lease'},409);
 if(action==='source'&&req.method==='GET'){
  const o=await env.BUCKET.get('input/'+row.source_sha);
  if(!o||o.size>LIMIT)return J({error:'source-missing'},404);
  return new Response(o.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(action==='reject'&&req.method==='POST'){
  // Only preflight problems are accepted; no paid dispatch exists.
  let code=req.headers.get('X-VELL-Error');
  if(!['decode-invalid','needs-review','preflight-error','source-mismatch'].includes(code))return J({error:'error-code'},400);
  const r=await db.prepare("UPDATE jobs21 SET state='Needs Review',error=?,validation='preflight not accepted',lease_sha=NULL,lease_until=NULL,updated=? WHERE id=? AND state='Preparing' AND lease_sha=? AND lease_until>=?").bind(code,Date.now(),id,lease,Date.now()).run();
  const actual=await getJob(db,id);const accepted=actual?.state==='Needs Review'&&actual.error===code;return J({ok:accepted},accepted?200:409);
 }
 if(action==='complete'&&req.method==='POST'){
  let m;try{m=JSON.parse(req.headers.get('X-VELL-Preflight')||'null')}catch{}
  // Exact wire bytes, source digest and fixed model/rig are required.
  if(!m||!jobId(m.requestSHA256)||m.sourceSHA256!==row.source_sha||
    m.model!=='gpt-image-2.6-sunburst'||m.rig!=='vell-reference-03-v1'||
    !['gray','black'].includes(m.background)||m.generationCalls!==0||
    m.attemptLimit!==1||m.retries!==0||m.requiresExplicitOwnerApproval!==true||
    !Number.isFinite(m.estimateUSD)||m.estimateUSD<=0||m.estimateUSD>1||
    !/^multipart\/form-data; boundary=[A-Za-z0-9_-]{8,90}$/.test(m.contentType))return J({error:'invalid-preflight'},422);
  let b;try{b=await bounded(req,12_000_000)}catch{return J({error:'request-too-large'},413)}
  if(await hex(b)!==m.requestSHA256)return J({error:'request-digest'},422);
  const summary={sourceSHA256:m.sourceSHA256,requestSHA256:m.requestSHA256,model:m.model,rig:m.rig,background:m.background,estimateUSD:m.estimateUSD,contentType:m.contentType,generationCalls:0,attemptLimit:1,retries:0,requiresExplicitOwnerApproval:true,preparedAt:Date.now()};
  await env.BUCKET.put('preflight/'+m.requestSHA256,b,{httpMetadata:{contentType:'application/octet-stream'}});
  // Conditional finalize prevents a stale runner from resurrecting a cancelled job.
  const result=await db.prepare("UPDATE jobs21 SET state='Prepared - Awaiting Approval',validation='full image decode and frozen request prepared; no generation',request_sha=?,preflight_json=?,lease_sha=NULL,lease_until=NULL,updated=? WHERE id=? AND state='Preparing' AND lease_sha=? AND lease_until>=?").bind(m.requestSHA256,JSON.stringify(summary),Date.now(),id,lease,Date.now()).run();
  const actual=await getJob(db,id);
  if(actual?.state!=='Prepared - Awaiting Approval'||actual.request_sha!==m.requestSHA256)return J({error:'lease-invalidated'},409);
  return J({job:actual,paidDispatch:false});
 }
 return J({error:'unknown-action'},404);
}
async function api(req,env){
 const u=new URL(req.url),db=env.DB,p=u.pathname,method=req.method;
 // Entire deployed Site is owner-only at Sites access gate. No anonymous/public deployment.
 if(p==='/service/runner')return runnerApi(req,env,u);
 if(p==='/api/health'&&method==='GET'){
  const h=await db.prepare('SELECT seen,mode FROM runner_heartbeat22 WHERE id=1').first();
  return J({version:'22',paidDispatch:false,compilerConnected:!!h&&Date.now()-h.seen<30000,lastRunnerSeen:h?.seen||null,persistentRunnerConfirmed:false,remainingReported:1,preflightBridge:true});
 }
 if(p==='/api/photo'&&method==='GET'){
  const id=u.searchParams.get('id');if(!jobId(id))return J({},400);
  const r=await getJob(db,id);if(!r)return J({},404);
  const o=await env.BUCKET.get('input/'+r.source_sha);if(!o)return J({},404);
  return new Response(o.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(method!=='GET'&&(method!=='POST'||req.headers.get('Origin')!==u.origin))return J({error:'origin'},403);
 if(p==='/api/looks'){
  if(method==='GET')return J((await db.prepare('SELECT * FROM looks21 ORDER BY updated DESC').all()).results);
  let v;try{v=JSON.parse(new TextDecoder().decode(await bounded(req,4096)))}catch{return J({},400)}
  if(!validLook(v.look)||!['save','delete','restore'].includes(v.action))return J({error:'unsupported-look'},422);
  const look=JSON.stringify(v.look),id=await hex(new TextEncoder().encode(look)),t=Date.now();
  if(v.action==='save')await db.prepare('INSERT INTO looks21 VALUES(?,?,0,?) ON CONFLICT(id) DO UPDATE SET deleted=0,updated=excluded.updated').bind(id,look,t).run();
  else await db.prepare('UPDATE looks21 SET deleted=?,updated=? WHERE id=?').bind(v.action==='delete'?1:0,t,id).run();
  return J({id});
 }
 if(p!='/api/intake')return J({},404);
 let id=u.searchParams.get('id'),action=u.searchParams.get('action');
 if(method==='GET'){
  if(id&&/^[a-f0-9]{64}$/.test(id))return J({job:await db.prepare('SELECT '+safeColumns+' FROM jobs21 WHERE id=?').bind(id).first(),events:(await db.prepare('SELECT old_state,new_state,at FROM job_events21 WHERE id=? ORDER BY seq').bind(id).all()).results});
  return J((await db.prepare('SELECT '+safeColumns+' FROM jobs21 ORDER BY created DESC LIMIT 100').all()).results);
 }
 if(action==='approve'||action==='process')return J({error:'העיבוד בתשלום נעול. נדרש מנוע מתמשך ואישור מדויק.'},423);
 if(action==='cancel'||action==='restore'){
  if(!/^[a-f0-9]{64}$/.test(id||''))return J({},400);
  if(action==='cancel')await db.prepare("UPDATE jobs21 SET state='Cancelled',lease_sha=NULL,lease_until=NULL,updated=? WHERE id=? AND state IN ('Awaiting Confirmation','Preparing','Prepared - Awaiting Approval','Needs Review')").bind(Date.now(),id).run();
  else await db.prepare("UPDATE jobs21 SET state=CASE WHEN request_sha IS NOT NULL THEN 'Prepared - Awaiting Approval' ELSE 'Awaiting Confirmation' END,updated=? WHERE id=? AND state='Cancelled'").bind(Date.now(),id).run();
  return J(await getJob(db,id));
 }
 let kind=u.searchParams.get('kind');
 if(!kinds.includes(kind))return J({error:'category'},400);
 let b;try{b=await bounded(req,LIMIT)}catch{return J({error:'image-size'},413)}
 let dims=jpegDimensions(b);if(!dims)return J({error:'image-header'},422);
 const source=await hex(b);id=await hex(new TextEncoder().encode(source+':'+kind));
 let existing=await getJob(db,id);
 if(existing)return J(existing);
 // No more than 25 records in this private beta; replay is not paid.
 let n=await db.prepare('SELECT COUNT(*) AS n FROM jobs21').first();
 if(n.n>=25)return J({error:'draft-limit'},429);
 // Hash-addressed immutable write. Only identical bytes may use this object key.
 await env.BUCKET.put('input/'+source,b,{httpMetadata:{contentType:'image/jpeg'}});
 let t=Date.now();
 await db.prepare("INSERT OR IGNORE INTO jobs21(id,source_sha,kind,state,created,updated,validation,request_sha,cost_cap_microusd,raw_sha,error) VALUES(?,?,?,'Uploaded',?,?,'header-only; decode pending',NULL,NULL,NULL,NULL)").bind(id,source,kind,t,t).run();
 await db.prepare("UPDATE jobs21 SET state='Awaiting Confirmation',updated=? WHERE id=? AND state='Uploaded'").bind(t,id).run();
 return J(await getJob(db,id));
}
