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
async function api(req,env){
 const u=new URL(req.url),db=env.DB,p=u.pathname,method=req.method;
 // Entire deployed Site is owner-only at Sites access gate. No anonymous/public deployment.
 if(p==='/api/health'&&method==='GET')return J({version:'21',paidDispatch:false,compilerConnected:false,remainingReported:1,stagedOnly:true});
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
  if(id&&/^[a-f0-9]{64}$/.test(id))return J({job:await db.prepare('SELECT * FROM jobs21 WHERE id=?').bind(id).first(),events:(await db.prepare('SELECT old_state,new_state,at FROM job_events21 WHERE id=? ORDER BY seq').bind(id).all()).results});
  return J((await db.prepare('SELECT * FROM jobs21 ORDER BY created DESC LIMIT 100').all()).results);
 }
 if(action==='approve'||action==='process')return J({error:'העיבוד בתשלום נעול. נדרש מנוע מתמשך ואישור מדויק.'},423);
 if(action==='cancel'||action==='restore'){
  if(!/^[a-f0-9]{64}$/.test(id||''))return J({},400);
  const next=action==='cancel'?'Cancelled':'Awaiting Confirmation',old=action==='cancel'?'Awaiting Confirmation':'Cancelled';
  await db.prepare('UPDATE jobs21 SET state=?,updated=? WHERE id=? AND state=?').bind(next,Date.now(),id,old).run();
  return J(await db.prepare('SELECT * FROM jobs21 WHERE id=?').bind(id).first());
 }
 let kind=u.searchParams.get('kind');
 if(!kinds.includes(kind))return J({error:'category'},400);
 let b;try{b=await bounded(req,LIMIT)}catch{return J({error:'image-size'},413)}
 let dims=jpegDimensions(b);if(!dims)return J({error:'image-header'},422);
 const source=await hex(b);id=await hex(new TextEncoder().encode(source+':'+kind));
 let existing=await db.prepare('SELECT * FROM jobs21 WHERE id=?').bind(id).first();
 if(existing)return J(existing);
 // No more than 25 records in this private beta; replay is not paid.
 let n=await db.prepare('SELECT COUNT(*) AS n FROM jobs21').first();
 if(n.n>=25)return J({error:'draft-limit'},429);
 // Hash-addressed immutable write. Only identical bytes may use this object key.
 await env.BUCKET.put('input/'+source,b,{httpMetadata:{contentType:'image/jpeg'}});
 let t=Date.now();
 await db.prepare("INSERT OR IGNORE INTO jobs21 VALUES(?,?,?,'Uploaded',?,?,'header-only; decode pending',NULL,NULL,NULL,NULL)").bind(id,source,kind,t,t).run();
 await db.prepare("UPDATE jobs21 SET state='Awaiting Confirmation',updated=? WHERE id=? AND state='Uploaded'").bind(t,id).run();
 return J(await db.prepare('SELECT * FROM jobs21 WHERE id=?').bind(id).first());
}
