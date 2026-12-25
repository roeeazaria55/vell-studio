const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),crypto=require('crypto'),{performance}=require('perf_hooks');
const dir='site/assets',E='shorts/evidence';
const {files,W,H,N,mix}=vm.runInNewContext(fs.readFileSync('site/web/engine.js','utf8')+';({files,W,H,N,mix})',{Uint8Array,Uint8ClampedArray});
const load=p=>new Uint8Array(zlib.gunzipSync(fs.readFileSync(p))),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const uppers=['levis-white','adidas-black','bayern','unit150'].map(x=>dir+'/garments/'+x).concat('engine/jobs/15b09fca-2367-4d22-bfa1-e80dfa3880bc/compiled');
const shorts=JSON.parse(fs.readFileSync(E+'/full-validation.json')).filter(x=>x.result.status==='visual_review').map(x=>E+'/'+x.name+'/compiled');
const read=p=>[load(p+'/layer.bin'),load(p+'/occlusion.bin')];const us=uppers.map(read),ls=shorts.map(read);
const assets=us.concat(ls).flat(),before=assets.map(hash),mem=Object.fromEntries(files.map(k=>[k,load(dir+'/'+k+'.bin')]));
let errors=0,counts=0,bad=0;const master=mem['master.webp'],front=mem['front.png'],prot=load('fixtures/protected.png.bin');
const expected={},times=[];function render(i,j){return mix({...mem,'Ideal.png':us[i][0],'teeOcc.png':us[i][1],'auto.png':ls[j][0],'autoOcc.png':ls[j][1]},1)}
for(let i=0;i<us.length;i++)for(let j=0;j<ls.length;j++){
 const a=render(i,j);expected[i+':'+j]=hash(a);
 for(let k=0;k<N;k++)if(front[k]||prot[k]){counts++;for(let c=0;c<3;c++)if(a[4*k+c]!==master[4*k+c]){errors++;break}}
 if(i===4)fs.writeFileSync(E+'/preview-'+j+'.rgba',a);
}
for(let k=0;k<500;k++){let i=k%us.length,j=Math.floor(k/us.length)%ls.length,t=performance.now(),a=render(i,j);times.push(performance.now()-t);if(hash(a)!==expected[i+':'+j])bad++}
times.sort((a,b)=>a-b);const r={fixtureCombinations:us.length*ls.length,syntheticLowerCount:ls.length,realUpperCount:us.length,switches:500,p95Ms:times[474],medianMs:times[250],maxMs:times[499],deterministicMismatches:bad,protectedOrFrontCompared:counts,protectedOrFrontRGBErrors:errors,assetHashesUnchanged:before.every((x,i)=>x===hash(assets[i])),aiCalls:0,networkCalls:0,note:'Synthetic fixture lowers only; CPU local, not actual wardrobe or real phone.'};
fs.writeFileSync(E+'/composition.json',JSON.stringify(r,null,2));console.log(r);
