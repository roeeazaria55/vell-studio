const fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),vm=require('vm'),{performance}=require('perf_hooks');
const out='site/dist',base='../tenb/dist',gray='../tenctest/gray/dist/3';
fs.mkdirSync(out,{recursive:true});const copy=(p,q)=>{fs.mkdirSync(require('path').dirname(q),{recursive:true});fs.copyFileSync(p,q)};
const engine=fs.readFileSync(base+'/engine.js','utf8'), api=vm.runInNewContext(engine+';({W,H,N,files,mix})',{Uint8ClampedArray,Uint8Array});const {W,H,N,files,mix}=api;
const load=p=>new Uint8Array(zlib.gunzipSync(fs.readFileSync(p))),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
copy(base+'/engine.js',out+'/engine.js');
let mem={};for(let f of files){copy(base+'/'+f+'.bin',out+'/'+f+'.bin');mem[f]=load(out+'/'+f+'.bin')}
let top=[],baseline=[];for(let i=0;i<5;i++){let src=i===4?gray:base+'/'+i;
 for(let f of ['AR2.bin','AR2hide.bin','aligned.png'])copy(src+'/'+f,out+'/upper/'+i+'/'+f);
 copy('assets/'+i+'/E2.bin',out+'/upper/'+i+'/E2.bin');
 copy('assets/'+i+'/E1.bin',out+'/upper/'+i+'/E1.bin');
 baseline.push([load(src+'/AR2.bin'),load(src+'/AR2hide.bin')]);top.push([load('assets/'+i+'/E2.bin'),baseline[i][1]]);
}
for(let f of ['layer.bin','occlusion.bin'])copy(base+'/D/'+f,out+'/r5/'+f)
let pants=[[mem['auto.png'],mem['autoOcc.png']]];
for(let d of ['newlower','blindlower']){for(let f of ['layer.bin','occlusion.bin'])copy(base+'/'+d+'/'+f,out+'/'+d+'/'+f);pants.push([load(base+'/'+d+'/layer.bin'),load(base+'/'+d+'/occlusion.bin')])}
copy('fit.json',out+'/fit.json');copy('edge.json',out+'/edge.json');copy(base+'/A.png',out+'/raw-A.png');
let protect=load(base+'/protected.png.bin');let ref=[load(base+'/D/layer.bin'),load(base+'/D/occlusion.bin')];
function render(t,l){let [u,h]=t,[p,o]=pants[l];return mix({...mem,'Ideal.png':u,'teeOcc.png':h,'auto.png':p,'autoOcc.png':o},1)}
const assetBytes=[...top.flat(),...baseline.flat(),...pants.flat(),...Object.values(mem),...ref];let before=assetBytes.map(hash);
let frames=[],expected={},totalProtected=0,changedProtected=0;
fs.mkdirSync('frames',{recursive:true});
for(let i=0;i<5;i++)for(let l=0;l<3;l++){let r=render(top[i],l),b=render(baseline[i],l),diff=0,pr=0;for(let j=0;j<N;j++){let k=4*j;if(protect[j]){totalProtected++;if(r[k]!==b[k]||r[k+1]!==b[k+1]||r[k+2]!==b[k+2]||r[k+3]!==b[k+3])pr++}if(r[k]!==b[k]||r[k+1]!==b[k+1]||r[k+2]!==b[k+2]||r[k+3]!==b[k+3])diff++}
 changedProtected+=pr;expected[i+':'+l]=hash(r);frames.push({i,l,sha256:expected[i+':'+l],pixelsChangedVsBaseline:diff,protectedChangedVsBaseline:pr});fs.writeFileSync('frames/'+i+'-'+l+'.rgba',r);if(i===4)fs.writeFileSync('frames/base-'+i+'-'+l+'.rgba',b);}
for(let l=0;l<3;l++)fs.writeFileSync('frames/r5-'+l+'.rgba',render(ref,l));
const times=[];let nondeterministic=0;for(let j=0;j<504;j++){const i=j%4,l=Math.floor(j/4)%3;let t=performance.now(),r=render(top[i],l);times.push(performance.now()-t);if(hash(r)!==expected[i+':'+l])nondeterministic++}
const sorted=times.sort((a,b)=>a-b),after=assetBytes.map(hash);const report={hardware:require('os').cpus()[0].model,node:process.version,scope:'offline frozen JS compositing, excluding network and display; browser benchmark separately',switches:times.length,combosHistorical:12,grayExtra:3,medianMs:sorted[Math.floor(times.length/2)],p95Ms:sorted[Math.ceil(times.length*.95)-1],maxMs:sorted.at(-1),nondeterministic,assetHashesUnchanged:before.every((h,i)=>h===after[i]),protectedComparisons:totalProtected,changedProtected,aiCalls:0,networkCalls:0,frames,assetHashes:before};
fs.writeFileSync('assembly.json',JSON.stringify(report,null,2));fs.writeFileSync(out+'/assembly.json',JSON.stringify(report));console.log(JSON.stringify({...report,frames:undefined,assetHashes:undefined}));
