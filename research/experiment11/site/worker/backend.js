const J=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const now=()=>Date.now();
const LIMIT=3, MAX=2_000_000, GRID=691*1536, ENGINE='vell-wardrobe-v1.0-rc1';
const named=['layer.bin','occlusion.bin','raw.png','report.json'];
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const jsonBody=async req=>{if(Number(req.headers.get('content-length')||0)>400000)throw Error('Invalid request size');return await req.json()};
const job=(env,id)=>env.DB.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first();
async function state(env){let rows=(await env.DB.prepare("SELECT * FROM jobs WHERE state!='deleted' ORDER BY created").all()).results;
 let used=(await env.DB.prepare('SELECT COALESCE(SUM(attempt),0) AS n FROM jobs').first()).n;
 let favorites=(await env.DB.prepare('SELECT * FROM favorites ORDER BY created DESC').all()).results;
 return {engine:ENGINE,slots:LIMIT,used,remaining:LIMIT-used,paidCallsEnabled:false,estimate:0.043,jobs:rows.map(({report,...r})=>({...r,report:report?JSON.parse(report):null})),favorites};
}
function jpegSize(b){if(b.length<16||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return null;
 for(let i=2;i+4<b.length;){if(b[i++]!==255)return null;while(b[i]===255)i++;const m=b[i++];if(m===0xd9||m===0xda)return null;const l=b[i]*256+b[i+1];if(l<2||i+l>b.length)return null;if([192,193,194].includes(m)&&l>=8)return {height:b[i+3]*256+b[i+4],width:b[i+5]*256+b[i+6]};i+=l;}return null;
}
async function stage(req,env){if(Number(req.headers.get('content-length')||0)>MAX+100000)return J({error:'התמונה גדולה מדי'},413);
 const f=await req.formData(),photo=f.get('photo'),cat=f.get('category'),name=String(f.get('name')||'').trim().slice(0,60),fit=String(f.get('fit')||'unknown'),color=String(f.get('color')||'unknown');
 if(!photo||typeof photo.arrayBuffer!=='function'||!['upper','lower'].includes(cat)||!name||!['unknown','slim','natural_athletic','regular','relaxed','oversized','sports'].includes(fit)||!['dark','light','unknown'].includes(color)||photo.size>MAX)return J({error:'בדוק את התמונה ופרטי הבגד'},400);
 const b=await photo.arrayBuffer(),sz=jpegSize(new Uint8Array(b));if(!sz||Math.min(sz.width,sz.height)<320||Math.max(sz.width,sz.height)>1600)return J({error:'יש לבחור תמונה תקינה וברורה (320–1600 פיקסלים)'},400);
 const sha=await hex(b),existing=await env.DB.prepare('SELECT id,state,category FROM jobs WHERE sha=?').bind(sha).first();
 if(existing){if(existing.state==='deleted'&&existing.category===cat){let s=await env.DB.prepare("UPDATE jobs SET state='staged',updated=? WHERE id=? AND attempt=0 AND (SELECT COUNT(*) FROM jobs WHERE category=? AND state!='deleted')<?").bind(now(),existing.id,cat,cat==='upper'?1:2).run();if(s.meta.changes)return J({id:existing.id,duplicate:true,restored:true});}return J({id:existing.id,duplicate:true,state:existing.state},409);}
 const id=crypto.randomUUID();await env.BUCKET.put('photo/'+sha,b,{httpMetadata:{contentType:'image/jpeg'}});
 const q=await env.DB.prepare("INSERT OR IGNORE INTO jobs(id,sha,category,name,fit,color,width,height,bytes,state,created,updated) SELECT ?,?,?,?,?,?,?,?,?, 'staged',?,? WHERE (SELECT COUNT(*) FROM jobs WHERE category=? AND state!='deleted')<?").bind(id,sha,cat,name,fit,color,sz.width,sz.height,b.byteLength,now(),now(),cat,cat==='upper'?1:2).run();
 if(!q.meta.changes)return J({error:'כבר קיימת תמונה במכסה של קטגוריה זו, או שהקובץ כפול. לא בוצעה קריאת AI.'},409);
 return J({id,state:'staged',sha,estimate:0.043},201);
}
async function stream(env,key,contentType){const obj=await env.BUCKET.get(key);return obj?new Response(obj.body,{headers:{'Content-Type':contentType,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}):J({error:'not found'},404)}
async function reserve(env,a){const id=String(a.id||''),hash=String(a.sha||''),max=Number(a.approvedMaxUSD);
 if(a.explicitOwnerApproval!==true||!Number.isFinite(max)||max<.043||max>.10)return {ok:false,error:'Explicit owner approval for one estimated call is required.'};
 const q=await env.DB.prepare("UPDATE jobs SET state='reserved', attempt=1, quote=?, updated=? WHERE id=? AND sha=? AND state='staged' AND attempt=0 AND (SELECT COALESCE(SUM(attempt),0) FROM jobs)<3").bind(max,now(),id,hash).run();
 return {ok:!!q.meta.changes,job:q.meta.changes?await job(env,id):null,error:q.meta.changes?null:'Already reserved, already processed, wrong photo hash or exhausted allocation; never retry.'};
}
async function finish(env,a){const r=await job(env,a.id);if(!r||r.attempt!==1||!['reserved','processing'].includes(r.state))throw Error('job not reserved');
 const report=a.report;if(!report||report.rig!=='vell-reference-03-v1'||report.engine!==ENGINE||report.category!==r.category||report.sourceSHA256!==r.sha||!Array.isArray(report.quality?.issues)||!['visual_review','reject','uncertain'].includes(a.result))throw Error('invalid report');
 let layer=null,occ=null;const wantsReview=a.result==='visual_review';
 if(wantsReview){if(report.quality.status!=='visual_review'||report.quality.issues.length||!report.registration?.robustCandidate)throw Error('gate failed');
  for(const [n,size] of [['layer.bin',4*GRID],['occlusion.bin',GRID]]){let o=await env.BUCKET.get('result/'+r.id+'/'+n);if(!o||o.size>2_500_000)throw Error('missing layer');let b=await o.arrayBuffer(),h=await hex(b);
   let expanded=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();if(expanded.byteLength!==size||report.files[n]!==h)throw Error('layer size/hash mismatch');if(n==='layer.bin')layer=h;else occ=h;
  }
 }
 const status=wantsReview?'visual_review':a.result==='uncertain'?'uncertain':'rejected';
 const cost=typeof a.cost==='number'&&a.cost>=0&&Number.isFinite(a.cost)?a.cost:null;
 const out=await env.DB.prepare("UPDATE jobs SET state=?, updated=?, cost=?, report=?,layer_sha=?,occ_sha=? WHERE id=? AND state IN ('reserved','processing')").bind(status,now(),cost,JSON.stringify(report),layer,occ,r.id).run();
 return {ok:!!out.meta.changes,state:status};
}
async function putArtifact(env,id,name,b){const r=await job(env,id);if(!r||r.attempt!==1||!['reserved','processing'].includes(r.state)||!named.includes(name)||b.byteLength>2_500_000)throw Error('invalid artifact or state');
 await env.BUCKET.put('result/'+id+'/'+name,b);return {ok:true,sha:await hex(b),bytes:b.byteLength};}
function from64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
function to64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
const mcpTools=[
 {name:'list_wardrobe',description:'Read staged photos, processing status, and remaining paid attempts in the owner-private VELL trial. No AI calls.',inputSchema:{type:'object',properties:{}}},
 {name:'read_photo_chunk',description:'Read a staged photo as base64 in chunks for the frozen local compiler. Only for owner-requested VELL processing.',inputSchema:{type:'object',properties:{id:{type:'string'},offset:{type:'integer',minimum:0}},required:['id','offset']}}
];
async function mcp(req,env){let q=await req.json(),result;
 if(q.method==='server/discover')result={supportedVersions:['2026-07-28'],capabilities:{tools:{}}};
 else if(q.method==='tools/list')result={tools:mcpTools};
 else if(q.method==='tools/call'){try{const a=q.params?.arguments||{};let x;
  if(q.params.name==='list_wardrobe')x=await state(env);
  else if(q.params.name==='read_photo_chunk'){const r=await job(env,a.id),off=Number(a.offset);if(!r||r.state==='deleted'||!Number.isSafeInteger(off)||off<0||off>=r.bytes)throw Error('invalid chunk');const length=Math.min(48_000,r.bytes-off),o=await env.BUCKET.get('photo/'+r.sha,{range:{offset:off,length}});if(!o)throw Error('missing photo');x={id:r.id,sha:r.sha,offset:off,next:off+length,total:r.bytes,base64:to64(new Uint8Array(await o.arrayBuffer()))};}
  else throw Error('unknown tool');result={content:[{type:'text',text:JSON.stringify(x)}]};}catch(e){result={isError:true,content:[{type:'text',text:e.message}]}}}
 else return J({jsonrpc:'2.0',id:q.id??null,error:{code:-32601,message:'Method not found'}});
 return J({jsonrpc:'2.0',id:q.id??null,result});
}
async function api(req,env){let u=new URL(req.url),p=u.pathname,m=req.method;
 // The entire app is owner-private at the dispatch layer. Browser mutations additionally require a same-origin request and visitor identity.
 if(p==='/mcp'&&m==='POST')return mcp(req,env);
 if(p.startsWith('/service/')){
  if(!env.VELL_RUNNER_KEY||req.headers.get('X-VELL-Runner')!==env.VELL_RUNNER_KEY)return J({error:'Runner authentication required'},401);
  if(p==='/service/state'&&m==='GET')return J(await state(env));
  if(p==='/service/reserve'&&m==='POST'){const r=await reserve(env,await jsonBody(req));return J(r,r.ok?200:409)}
  if(p==='/service/finish'&&m==='POST')return J(await finish(env,await jsonBody(req)));
  let match=p.match(/^\/service\/job\/([a-f0-9-]{36})\/(photo|layer\.bin|occlusion\.bin|raw\.png|report\.json)$/);
  if(match){let [,id,n]=match;let r=await job(env,id);if(!r)return J({error:'missing job'},404);
   if(m==='GET'&&n==='photo')return stream(env,'photo/'+r.sha,'image/jpeg');
   if(m==='PUT'&&n!=='photo'){if(Number(req.headers.get('content-length')||0)>2500000)return J({error:'size'},413);return J(await putArtifact(env,id,n,await req.arrayBuffer()))}
  }
  return J({error:'not found'},404);
 }
 if(p==='/api/state'&&m==='GET')return J(await state(env));
 if(m!=='GET'&&m!=='HEAD'&&(req.headers.get('Origin')!==u.origin||req.headers.get('Sec-Fetch-Site')==='cross-site'))return J({error:'Invalid origin'},403);
 if(p==='/api/stage'&&m==='POST')return stage(req,env);
 if(p==='/api/favorites'&&m==='POST'){let a=await jsonBody(req);if(!['#08090a','#ededeb','#777b81','#516789'].includes(a.background)||!/^([a-z0-9-]{1,70})$/.test(a.upper)||!/^([a-z0-9-]{1,70})$/.test(a.lower))return J({error:'invalid outfit'},400);
  let id=a.upper+':'+a.lower+':'+a.background;await env.DB.prepare('INSERT OR IGNORE INTO favorites VALUES (?,?,?,?,?)').bind(id,a.upper,a.lower,a.background,now()).run();return J({ok:true})}
 if(p==='/api/favorites'&&m==='DELETE'){let a=await jsonBody(req);await env.DB.prepare('DELETE FROM favorites WHERE id=?').bind(a.id).run();return J({ok:true})}
 let match=p.match(/^\/api\/job\/([a-f0-9-]{36})\/(photo|layer\.bin|occlusion\.bin|review|remove|restore)$/);
 if(match){let [,id,n]=match;let r=await job(env,id);if(!r)return J({error:'not found'},404);
  if(m==='GET'&&n==='photo'&&r.state!=='deleted')return stream(env,'photo/'+r.sha,'image/jpeg');
  if(m==='GET'&&['layer.bin','occlusion.bin'].includes(n)&&['accepted','visual_review'].includes(r.state))return stream(env,'result/'+id+'/'+n,'application/octet-stream');
  if(m==='POST'&&n==='review'){let a=await jsonBody(req);if(r.state!=='visual_review'||!['accepted','rejected'].includes(a.decision))return J({error:'not reviewable'},409);await env.DB.prepare("UPDATE jobs SET state=?,updated=? WHERE id=? AND state='visual_review'").bind(a.decision,now(),id).run();return J({ok:true});}
  if(m==='POST'&&n==='remove'){let q=await env.DB.prepare("UPDATE jobs SET state='deleted',updated=? WHERE id=? AND state NOT IN ('reserved','processing','deleted')").bind(now(),id).run();return J({ok:!!q.meta.changes},q.meta.changes?200:409);}
  // Reversible removal: retain files and paid-attempt record. No refund/retry.
  if(m==='POST'&&n==='restore'){let q=await env.DB.prepare("UPDATE jobs SET state=CASE WHEN layer_sha IS NOT NULL THEN 'visual_review' WHEN attempt=0 THEN 'staged' ELSE 'rejected' END,updated=? WHERE id=? AND state='deleted' AND (SELECT COUNT(*) FROM jobs WHERE category=? AND state!='deleted')<?").bind(now(),id,r.category,r.category==='upper'?1:2).run();return J({ok:!!q.meta.changes},q.meta.changes?200:409);}
 }
 if(p==='/api/removed'&&m==='GET')return J((await env.DB.prepare("SELECT id,name,category,attempt FROM jobs WHERE state='deleted' ORDER BY updated DESC").all()).results);
 return J({error:'not found'},404);
}
