const fs=require('fs'),{DatabaseSync}=require('node:sqlite'),assert=require('node:assert/strict');
const {api,jpegDimensions}=new Function(fs.readFileSync(__dirname+'/worker/backend.js')+';return {api,jpegDimensions}')();
const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(__dirname+'/drizzle/0000_jobs.sql','utf8'));const bucket=new Map();
const env={DB:{prepare(s){return {bind(...v){return {first:async()=>sql.prepare(s).get(...v),all:async()=>({results:sql.prepare(s).all(...v)}),run:async()=>sql.prepare(s).run(...v)}},first:async()=>sql.prepare(s).get(),all:async()=>({results:sql.prepare(s).all()})}}},BUCKET:{put:async(k,b)=>bucket.set(k,Buffer.from(b))}};
let test=0;const check=(v)=>{assert(v);test++};const req=(p,body,origin=true)=>api(new Request('https://test.local'+p,body===undefined?{}:{method:'POST',headers:origin?{Origin:'https://test.local'}:{},body}),env);
(async()=>{
 let b=fs.readFileSync(__dirname+'/compiler/historical/denim-product.jpg'); // normalized fixture from actual stored product
 // Use a generated JPEG fixture from test command.
 b=fs.readFileSync(__dirname+'/fixture21.jpg');
 check(jpegDimensions(b));check(!jpegDimensions(b.subarray(0,500)));
 check((await req('/api/intake?kind='+encodeURIComponent('חולצה'),b,false)).status===403);
 let r=await req('/api/intake?kind='+encodeURIComponent('חולצה'),b);check(r.ok);let j=await r.json();check(j.state==='Awaiting Confirmation');
 r=await req('/api/intake?kind='+encodeURIComponent('חולצה'),b);check((await r.json()).id===j.id);check(bucket.size===1);
 check((await req('/api/intake?action=approve&id='+j.id,'')).status===423);
 r=await req('/api/intake?action=cancel&id='+j.id,'');check((await r.json()).state==='Cancelled');
 r=await req('/api/intake?action=restore&id='+j.id,'');check((await r.json()).state==='Awaiting Confirmation');
 let events=await (await req('/api/intake?id='+j.id)).json();check(events.events.length===4);
 let look=[1,0,1,0,0,0,0];const action=(a,v=look)=>req('/api/looks',JSON.stringify({action:a,look:v}));
 check((await action('save')).ok);check((await action('save')).ok);
 check((await (await req('/api/looks')).json()).length===1);
 check((await action('save',[0,0,1,0,0,0,0])).status===422);
 check((await action('delete')).ok);check((await (await req('/api/looks')).json())[0].deleted===1);
 check((await action('restore')).ok);check((await (await req('/api/looks')).json())[0].deleted===0);
 console.log(test+' checks passed; real SQLite migrations, mock D1/R2; no provider');
})().catch(e=>{console.error(e);process.exit(1)})
