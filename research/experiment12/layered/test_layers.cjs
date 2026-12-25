const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),crypto=require('crypto'),{performance}=require('perf_hooks'),assert=require('assert/strict');
const E='layered/evidence',dir='../live-site/assets',load=p=>new Uint8Array(zlib.gunzipSync(fs.readFileSync(p))),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const {W,H,N,files,mix,composeSlots,LAYER_CONTRACT,lowerOwnership}=vm.runInNewContext(fs.readFileSync('../live-site/web/engine.js','utf8')+';({W,H,N,files,mix,composeSlots,LAYER_CONTRACT,lowerOwnership})',{Uint8Array,Uint8ClampedArray});
const legacy=vm.runInNewContext(fs.readFileSync('layered/legacy-engine.js','utf8')+';mix',{Uint8Array,Uint8ClampedArray});
const mem=Object.fromEntries(files.map(k=>[k,load(dir+'/'+k+'.bin')]));
const upper=['levis-white','adidas-black','bayern','unit150'].map(x=>dir+'/garments/'+x).concat('engine/jobs/15b09fca-2367-4d22-bfa1-e80dfa3880bc/compiled');
const lower=['levis505','naoki','cargo'].map(x=>dir+'/garments/'+x).concat('waist/denim-replay');
const read=p=>({layer:load(p+'/layer.bin'),occ:load(p+'/occlusion.bin')});
const us=upper.map(read),ls=lower.map(read),assets=[...us,...ls].flatMap(x=>[x.layer,x.occ]),before=assets.map(hash);
const src=mem['master.webp'],front=mem['front.png'],prot=load('fixtures/protected.png.bin');
const stage=(a,b)=>({...mem,'Ideal.png':a.layer,'teeOcc.png':a.occ,'auto.png':b.layer,'autoOcc.png':b.occ});
let matrix=[],expected={},times=[],mismatches=0,protectedErrors=0,outsideOwnerDiff=0;
for(let i=0;i<us.length;i++)for(let j=0;j<ls.length;j++){
 const own=lowerOwnership(mem,ls[j].layer),m=stage(us[i],ls[j]),old=legacy(m,1),now=mix(m,1);let visible=0,changed=0,empty=0,partial=0,protectedHere=0,outside=0;
 for(let p=0,k=0;p<N;p++,k+=4){
  const diff=old[k]!==now[k]||old[k+1]!==now[k+1]||old[k+2]!==now[k+2]||old[k+3]!==now[k+3];
  if(diff){changed++;if(!own[p])outside++;if(now[k+3]===0)empty++;else if(now[k+3]<255)partial++}
  if(own[p]&&mem['bodyAlpha.png'][p]&&!us[i].occ[p]&&!ls[j].occ[p]&&us[i].layer[k+3]<255&&ls[j].layer[k+3]<255&&!front[p])visible++;
  if((front[p]||prot[p])&&(now[k]!==src[k]||now[k+1]!==src[k+1]||now[k+2]!==src[k+2]))protectedHere++;
 }
 outsideOwnerDiff+=outside;protectedErrors+=protectedHere;
 matrix.push({upper:i,lower:j,baseVisibleBefore:visible,baseContributionAfter:0,changed,empty,partial,protectedHere,outside});
 expected[i+':'+j]=hash(now);fs.writeFileSync(E+'/'+i+'-'+j+'-before.rgba',old);fs.writeFileSync(E+'/'+i+'-'+j+'-after.rgba',now);
}
assert.equal(outsideOwnerDiff,0);assert.equal(protectedErrors,0);
for(let k=0;k<1000;k++){let i=k%us.length,j=Math.floor(k/us.length)%ls.length,t=performance.now(),a=mix(stage(us[i],ls[j]),1);times.push(performance.now()-t);if(hash(a)!==expected[i+':'+j])mismatches++}
times.sort((a,b)=>a-b);assert.equal(mismatches,0);assert.ok(assets.every((a,i)=>hash(a)===before[i]));
const tests=[];function test(name,fn){fn();tests.push(name)}
const mk=(slot,type)=>({meta:{contract:LAYER_CONTRACT,rig:'vell-reference-03-v1',slot,type,quality:'visual_review',manualEdits:0,pairIndependent:true,...(slot==='outer'?{underlayIndependent:true,shellOnly:true}:{})},layer:new Uint8Array(4*N),occ:new Uint8Array(N),...(slot==='outer'?{underOcclusion:new Uint8Array(N)}:{})});
const paint=(a,p,rgba)=>a.layer.set(rgba,4*p);
let arm=-1,hand=-1,face=-1,center=510*W+345,side=515*W+275;
for(let p=0;p<N;p++){if(arm<0&&front[p]&&!mem['handFront.png'][p]&&!mem['fixedIdentity.png'][p])arm=p;if(hand<0&&mem['handFront.png'][p])hand=p;if(face<0&&mem['fixedIdentity.png'][p]&&p<400*W)face=p}
const lowerFake=mk('lower','pants');lowerFake.layer=ls[0].layer.slice();lowerFake.occ=ls[0].occ.slice();for(let p=0;p<N;p++)if(mem['fixedIdentity.png'][p]){lowerFake.layer.fill(0,4*p,4*p+4);lowerFake.occ[p]=0;}const shirt=mk('upper','tee'),sweat=mk('upper','sweatshirt'),coat=mk('outer','open-jacket');
paint(shirt,center,[33,88,212,255]);paint(shirt,side,[33,88,212,255]);paint(sweat,arm,[140,11,54,255]);paint(coat,side,[12,19,25,255]);paint(coat,arm,[12,19,25,255]);
assert.ok(arm>=0&&hand>=0&&face>=0);
const rgba=(a,p)=>Array.from(a.slice(p*4,p*4+4));
test('long sleeve covers previously restored forearm',()=>assert.deepEqual(rgba(composeSlots(mem,{lower:lowerFake,upper:sweat}),arm),[140,11,54,255]));
test('open shell retains selected undershirt through opening',()=>{const r=composeSlots(mem,{lower:lowerFake,upper:shirt,outer:coat});assert.deepEqual(rgba(r,center),[33,88,212,255]);assert.deepEqual(rgba(r,side),[12,19,25,255]);assert.deepEqual(rgba(r,arm),[12,19,25,255])});
test('hands and face preserve exact master RGB',()=>{const r=composeSlots(mem,{lower:lowerFake,upper:sweat});for(const p of [hand,face])assert.deepEqual(rgba(r,p).slice(0,3),rgba(src,p).slice(0,3))});
test('reject unverified shell or foreign undershirt',()=>{coat.meta.underlayIndependent=false;assert.throws(()=>composeSlots(mem,{lower:lowerFake,upper:shirt,outer:coat}));coat.meta.underlayIndependent=true});
test('reject contaminated protected hand',()=>{paint(sweat,hand,[255,0,0,255]);assert.throws(()=>composeSlots(mem,{lower:lowerFake,upper:sweat}));paint(sweat,hand,[0,0,0,0])});
test('reject missing rig ownership',()=>assert.throws(()=>mix({...stage(us[0],ls[0]),'baseShorts.png':undefined},1)));
const report={matrix,combinations:matrix.length,switches:1000,p95Ms:times[949],medianMs:times[500],maxMs:times[999],mismatches,protectedErrors,outsideOwnerDiff,unchangedAssets:true,syntheticLayerTests:tests,realLongSleeveItems:0,aiCalls:0,note:'CPU locally; owner visual approval required; synthetic layer fixtures are not outerwear validation.'};fs.writeFileSync(E+'/composition.json',JSON.stringify(report,null,2));console.log(JSON.stringify({p95:report.p95Ms,combinations:matrix.length,protectedErrors,outsideOwnerDiff,tests,levis:matrix.filter(x=>x.lower===0)},null,2))
