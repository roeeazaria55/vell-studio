'use strict';
const lab=id=>document.getElementById(id);
const profile=lab('profile'),trousers=lab('trousers'),plates=lab('plates');
const retained=[];
const localOnly=document.documentElement.dataset.lab==='local';
let reviewed,localEvidence,upload,uploadUrl,pricing={enabled:false},remaining=0,caseRows=[];
const fullFrame={width:1360,height:2048};
const facePatch={x:590,y:100,width:180,height:170};
const faceThresholds={minAlpha:240,rgbTolerance:1};
const comparison=lab('comparison'),comparisonStage=lab('comparisonStage');
const comparisonBefore=lab('comparisonBefore'),comparisonAfter=lab('comparisonAfter');
const comparisonWipe=lab('comparisonWipe'),comparisonZoom=lab('comparisonZoom'),comparisonRegion=lab('comparisonRegion');
let comparisonAnchors={},faceReference;
for(const [id,p] of Object.entries(GarmentCompiler.profiles))profile.add(new Option(p.name+' · '+p.status,id));
for(const [id,name] of Object.entries(GarmentCompiler.bottoms))trousers.add(new Option(name,id));
profile.value='polo';
const fabricMode=lab('fixedRig'),adjustment=lab('fabricAdjustment');
const fabricControls=['fabricX','fabricY','fabricWidth'].map(lab);
const fabricSettings=()=>fabricControls.map(input=>input.value).join(',');
fabricMode.onchange=()=>{adjustment.hidden=!fabricMode.checked};
const storedCases=new Map();
function panel(label,blob){
  const url=URL.createObjectURL(blob);
  retained.push(url);
  const figure=document.createElement('figure'),caption=document.createElement('figcaption');
  caption.textContent=label;
  const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';
  const image=new Image();image.alt=label+' · open full size';image.src=url;
  link.append(image);figure.append(link,caption);plates.append(figure);
  return url;
}
const captureHints={
  'background-variation':'Retake on a plain contrasting surface in diffuse light, or use a prepared transparent cutout.',
  'missing-alpha':'Select the transparent garment cutout as the result and keep the unmodified photo as the source.',
  'mask-size':'Show one complete garment with a margin around every edge.',
  'incomplete-outline':'Include both cuffs and the full hem. Check that the mask preserves the full print.',
  'collar-landmarks':'Keep the neckline visible and the shoulders spread evenly. A filled-in collar may need a different fit.',
  'stretch-limit':'Photograph from directly above with the garment straight. This silhouette may exceed the current rig limits.',
  'coverage':'Inspect the mask around the collar and torso before retrying. The current fit cannot cover that area safely.',
  'face-occlusion':'Keep the neckline and shoulders clear in the cutout. The current placement reaches protected anatomy.'
};
function clearEvidence(){
  lab('captureHint').hidden=true;lab('captureHint').textContent='';
  comparison.hidden=true;
  comparisonBefore.removeAttribute('src');comparisonAfter.removeAttribute('src');
  retained.splice(0).forEach(url=>URL.revokeObjectURL(url));plates.replaceChildren();
  lab('diagnostics').textContent='';lab('measurementStatus').textContent='';
  lab('downloadReport').disabled=true;lab('exportReview').disabled=true;
  lab('reviewExportStatus').textContent='';
}
function showRegion(){
  const region=comparisonRegion.value,viewport=lab('comparisonScroll');
  if(region!=='full')comparisonZoom.value='native';
  comparisonStage.toggleAttribute('data-native',comparisonZoom.value==='native');
  const [x,y]=comparisonAnchors[region]||[0,0];
  viewport.scrollTo({left:Math.max(0,x-viewport.clientWidth/2),top:Math.max(0,y-viewport.clientHeight/2)});
}
comparisonZoom.onchange=()=>{
  if(comparisonZoom.value==='fit')comparisonRegion.value='full';
  showRegion();
};
comparisonRegion.onchange=showRegion;
comparisonWipe.oninput=()=>{
  comparisonStage.style.setProperty('--wipe',comparisonWipe.value+'%');
};
function showComparison(before,after,baseline,anchors){
  comparisonAnchors={...anchors,face:[680,185],hems:[680,1880],leftHand:[410,1085],rightHand:[950,1085],collar:anchors.neck};
  comparisonBefore.src=before;
  comparisonAfter.src=after;
  const bottom=GarmentCompiler.bottoms[trousers.value];
  lab('comparisonLabels').textContent=bottom+' · Left: fitted render · Right: '+baseline;
  comparisonWipe.value='50';comparisonWipe.oninput();
  comparisonZoom.value='fit';comparisonRegion.value='full';
  comparison.hidden=false;showRegion();
}
function elapsed(start){return Math.round((performance.now()-start)*10)/10;}
async function inspectLayer(blob){
  const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
  canvas.width=bitmap.width;canvas.height=bitmap.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  try{
    ctx.drawImage(bitmap,0,0);
    const {width,height}=canvas;
    const pixels=ctx.getImageData(0,0,width,height).data;
    let opaque=0,partial=0,left=width,top=height,right=-1,bottom=-1;
    for(let i=3;i<pixels.length;i+=4){
      if(!pixels[i])continue;
      if(pixels[i]<255)partial++;
      else opaque++;
      const p=(i-3)/4,x=p%width,y=Math.floor(p/width);
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    return {width,height,bytes:blob.size,opaque,partial,alphaBounds:right<0?null:[left,top,right,bottom]};
  }finally{bitmap.close();canvas.width=0}
}
async function readFacePatch(blob){
  const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
  const {x,y,width,height}=facePatch;
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  try{
    ctx.drawImage(bitmap,-x,-y);
    return {width:bitmap.width,height:bitmap.height,pixels:ctx.getImageData(0,0,width,height).data};
  }finally{bitmap.close();canvas.width=0}
}
function originalFace(){
  faceReference??=fetch('/studio/assets/male/base.webp').then(async response=>{
    if(!response.ok)throw Error('Original face reference unavailable');
    return (await readFacePatch(await response.blob())).pixels;
  }).catch(error=>{faceReference=undefined;throw error});
  return faceReference;
}
async function inspectRender(blob,reference){
  const {width,height,pixels}=await readFacePatch(blob);
  let comparedVisible=0,changedVisible=0,changedAlpha=0,maxVisibleDelta=0;
  for(let i=0;i<pixels.length;i+=4){
    if(reference[i+3]!==pixels[i+3])changedAlpha++;
    if(reference[i+3]<faceThresholds.minAlpha)continue;
    comparedVisible++;
    const delta=Math.max(Math.abs(pixels[i]-reference[i]),Math.abs(pixels[i+1]-reference[i+1]),Math.abs(pixels[i+2]-reference[i+2]));
    maxVisibleDelta=Math.max(maxVisibleDelta,delta);
    if(delta>faceThresholds.rgbTolerance)changedVisible++;
  }
  return {width,height,bytes:blob.size,fullFrame:width===fullFrame.width&&height===fullFrame.height,
    faceReference:{comparedVisible,changedVisible,changedAlpha,maxVisibleDelta}};
}
function passedFrameCheck({fullFrame,faceReference:face}){
  return fullFrame&&face?.comparedVisible>0&&!face.changedVisible&&!face.changedAlpha;
}
async function overlay(layer){
  const canvas=document.createElement('canvas');canvas.width=1360;canvas.height=2048;
  const ctx=canvas.getContext('2d'),bitmap=await createImageBitmap(layer.blob);
  try{ctx.drawImage(bitmap,0,0)}finally{bitmap.close()}
  ctx.save();ctx.scale(1360/360,2048/542);ctx.strokeStyle='#6fffd6';ctx.lineWidth=1.5;
  ctx.stroke(GarmentCompiler.maskPath({...layer.cut,y:layer.cut.y+2}));ctx.restore();
  ctx.font='22px system-ui';ctx.fillStyle='#6fffd6';
  for(const [label,[x,y]] of Object.entries(layer.anchors)){
    ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#111';ctx.lineWidth=4;ctx.strokeText(label,x+13,y);ctx.fillText(label,x+13,y);
  }
  return new Promise(resolve=>canvas.toBlob(resolve));
}
async function run(event){
  event?.preventDefault();
  const button=document.querySelector('main > form button[type=submit]');
  if(button.disabled)return;
  const inputs=[profile,trousers,...fabricControls,lab('caseSelect'),lab('reviewLocal'),lab('returnStored'),lab('exportStored'),lab('stageCase'),lab('dispatchCase'),lab('fixedRig')];
  inputs.forEach(input=>input.disabled=true);
  button.disabled=true;lab('labStatus').textContent='Loading and registering…';
  const started=performance.now();
  clearEvidence();
  try{
    reviewed=null;lab('qualityReview').hidden=true;lab('visualApproval').checked=false;
    const id=lab('caseSelect').value;
    const local=localEvidence;
    const [source,raw]=local?[local.source,local.raw]:await readStored(id);
    const loadMs=elapsed(started);
    if(source)panel('Source garment',source);
    await compareContract(raw,profile.value);
    panel(local?'Local result or cutout':'Stored provider output',raw);
    const fixed=fabricMode.checked,selected=GarmentCompiler.profiles[profile.value];
    const settings=fabricSettings();
    const fitStart=performance.now(),next=await (fixed?GarmentCompiler.fitFabric(raw,profile.value,{
      offsetX:lab('fabricX').valueAsNumber,offsetY:lab('fabricY').valueAsNumber,
      shoulderWidth:lab('fabricWidth').valueAsNumber,crewNeckContour:local?.crewNeckContour,edgeRefinement:local?.registeredAnatomy
    }):GarmentCompiler.processStored(raw,selected.kind,profile.value));
    const fitMs=elapsed(fitStart);
    const guide=await overlay(next);
    const choices=Object.keys(GarmentCompiler.bottoms);
    const comparisons=new Map(),renders={};
    const reference=await originalFace();
    for(const choice of choices){
      const renderStart=performance.now();
      try{
        const blob=await GarmentCompiler.compose(next,choice);
        const timings={total:elapsed(renderStart),stages:GarmentCompiler.metrics.slice(-3)};
        comparisons.set(choice,blob);
        renders[choice]={...await inspectRender(blob,reference),timings,fit:await DirectFit.diagnostics(blob)};
      }catch(error){
        renders[choice]={error:error.message,timings:{total:elapsed(renderStart)}};
      }
    }
    const after=comparisons.get(trousers.value);
    panel('Processed layer',next.blob);panel('Registration landmarks and occlusion outline',guide);
    let baseline='original catalog',beforeUrl='/studio/assets/male/'+trousers.value+'.webp',baselineError;
    let afterUrl;
    for(const [choice,blob] of comparisons){
      const url=panel((fixed?'After · local fabric fit · ':'After · profiled registration · ')+GarmentCompiler.bottoms[choice],blob);
      if(choice===trousers.value)afterUrl=url;
    }
    if(afterUrl)showComparison(beforeUrl,afterUrl,baseline,next.anchors);
    const report={caseId:local?null:id||null,origin:local?.origin||'owner-stored',profile:profile.value,rigId:next.rig,
      compositor:DirectFit.version,engineVersion:next.registration.fitMethod||'profile-registration-v2',baseline,baselineError,
      timingsMs:{load:loadMs,fit:fitMs,total:0},layer:await inspectLayer(next.blob),registration:next.registration,contract:next.contract,
      faceReferencePatch:{...facePatch,...faceThresholds},renders};
    report.timingsMs.total=elapsed(started);
    reviewed={source,raw,next,after,id,local,guide,comparisons,profile:profile.value,trousers:trousers.value,fixed,settings,report};
    lab('qualityReview').hidden=Boolean(local)||!source||!after||next.quality==='experimental'||(fixed&&!id);
    lab('visualApprovalText').textContent=fixed?'I inspected the full-size fit with all three trousers':'I inspected this garment on the selected trousers';
    const unchanged=Object.values(renders).filter(passedFrameCheck).length;
    lab('measurementStatus').textContent=unchanged+' of '+choices.length+' renders passed dimensions and the original face patch check. Inspect collar, shoulders, hands and waist visually.';
    lab('diagnostics').textContent=JSON.stringify(report,null,2);
    lab('downloadReport').disabled=false;lab('exportReview').disabled=false;
    const failed=Object.values(renders).filter(render=>render.error).length;
    lab('labStatus').textContent=failed?failed+' render(s) failed. See the report for details.':
      'Preview ready. Open a panel to inspect its full resolution.';
  }catch(error){
    lab('labStatus').textContent=error.message;
    const hint=Object.hasOwn(captureHints,error.fitCode)?captureHints[error.fitCode]:null;
    if(hint){
      lab('captureHint').textContent=hint;
      lab('captureHint').hidden=false;
    }
    lab('qualityReview').hidden=Boolean(localEvidence)||!lab('caseSelect').value;
  }
  finally{button.disabled=false;inputs.forEach(input=>input.disabled=false);lab('stageCase').disabled=!upload;lab('reviewLocal').disabled=!lab('localResult').files.length;lab('exportStored').disabled=Boolean(localEvidence)||localOnly;updateApproval()}
}
document.querySelector('main > form').addEventListener('submit',run);
lab('downloadReport').onclick=()=>{
  if(!reviewed?.report)return;
  const blob=new Blob([JSON.stringify(reviewed.report,null,2)+'\n'],{type:'application/json'});
  download(blob,'vell-qa-'+(reviewed.local?'local':reviewed.id||'france-benchmark')+'.json');
};
function download(blob,name){
  const link=document.createElement('a'),url=URL.createObjectURL(blob);
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

async function optionalImage(load){
  try{return await load()}catch(error){if(error.status===404)return null;throw error}
}
async function recovered(part){
  const response=await fetch('/api/garments/recovery?'+new URLSearchParams({image:part}));
  if(!response.ok)throw Object.assign(Error('France benchmark '+part+' unavailable ('+response.status+')'),{status:response.status});
  return response.blob();
}
function readStored(id){
  if(!storedCases.has(id)){
    storedCases.clear();
    const load=part=>id?experiment(part,id).then(response=>response.blob()):recovered(part);
    const request=Promise.all([optionalImage(()=>load('original')),load('result')]).catch(error=>{
      if(storedCases.get(id)===request)storedCases.delete(id);
      throw error;
    });
    storedCases.set(id,request);
  }
  return storedCases.get(id);
}
function addImage(entries,role,blob){
  if(!blob)return;
  const suffix={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[blob.type];
  if(!suffix)throw Error('Unexpected evidence image format.');
  entries.push({name:role+'.'+suffix,blob});
}
async function alphaMask(blob){
  const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
  canvas.width=bitmap.width;canvas.height=bitmap.height;
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0);
    const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<frame.data.length;i+=4){
      frame.data[i]=frame.data[i+1]=frame.data[i+2]=frame.data[i+3];
      frame.data[i+3]=255;
    }
    ctx.putImageData(frame,0,0);
    return await new Promise((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(Error('Could not encode the alpha mask.'))));
  }finally{bitmap.close();canvas.width=0}
}
async function writeEvidence(name,{source,raw,layer,comparison,guide,comparisons,report,metadata}){
  const entries=[];
  addImage(entries,'source',source);
  addImage(entries,'result',raw);
  addImage(entries,'registered-layer',layer);
  if(layer)addImage(entries,'alpha-mask',await alphaMask(layer));
  addImage(entries,'comparison',comparison);
  addImage(entries,'landmarks',guide);
  if(comparisons)for(const [preset,blob] of comparisons)addImage(entries,'outfit-'+preset,blob);
  if(report)entries.push({name:'quality-report.json',blob:new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'})});
  download(await QualityBundle.prepare(entries,{...metadata,missing:[
    !source&&'source',!layer&&'registered-layer',!layer&&'alpha-mask',!comparison&&!comparisons&&'comparison'
  ].filter(Boolean)}),'vell-evidence-'+name+'.zip');
}
function storedMetadata(id){
  const row=caseRows.find(candidate=>candidate.id===id);
  return {caseId:id||null,origin:'owner-stored',profile:row?.profile||'polo',model:row?.model||null,
    promptVersion:row?.dispatch_json?JSON.parse(row.dispatch_json)?.version:null,completedAtMs:row?.completed||null,reservationCents:row?.ceiling_cents??null,actualCostCents:null};
}
lab('exportStored').onclick=async()=>{
  const button=lab('exportStored'),status=lab('exportStatus'),id=lab('caseSelect').value;
  button.disabled=true;status.textContent='Reading stored evidence…';
  try{
    const [[source,raw],layer,comparison]=await Promise.all([
      readStored(id),id?optionalImage(()=>experiment('layer',id).then(r=>r.blob())):null,
      id?optionalImage(()=>experiment('comparison',id).then(r=>r.blob())):null
    ]);
    await writeEvidence(id||'france-benchmark',{source,raw,layer,comparison,metadata:storedMetadata(id)});
    status.textContent=source?'Evidence bundle downloaded.':'Evidence bundle downloaded. The original source is unavailable.';
  }catch(error){status.textContent=error.message}
  finally{button.disabled=Boolean(localEvidence)}
};
lab('exportReview').onclick=async()=>{
  const current=reviewed;
  if(!current?.report)return;
  const status=lab('reviewExportStatus'),button=lab('exportReview');
  status.textContent='Preparing full-resolution evidence…';button.disabled=true;
  try{
    await writeEvidence(current.local?'local':current.id||'france-benchmark',{
      ...current,layer:current.next.blob,metadata:current.local?{origin:current.local.origin}:storedMetadata(current.id)
    });
    if(reviewed===current)status.textContent='Rendered evidence bundle downloaded.';
  }catch(error){if(reviewed===current)status.textContent=error.message}
  finally{if(reviewed===current)button.disabled=false}
};
lab('localResult').onchange=()=>{lab('reviewLocal').disabled=!lab('localResult').files.length};
lab('reviewLocal').onclick=()=>{
  const raw=lab('localResult').files[0],source=lab('localSource').files[0];
  const files=[raw,source].filter(Boolean);
  if(!raw||files.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)){
    lab('localEvidenceStatus').textContent='Choose PNG, JPEG or WebP images of up to 12 MB each.';
    return;
  }
  const annotation=lab('localCollar').value.trim();
  let crewNeckContour;
  if(annotation){
    try{crewNeckContour=JSON.parse(annotation)}catch{
      lab('localEvidenceStatus').textContent='Enter the five collar points as a JSON array.';
      return;
    }
    if(!Array.isArray(crewNeckContour)){
      lab('localEvidenceStatus').textContent='Enter the five collar points as a JSON array.';
      return;
    }
    profile.value='tee';fabricMode.checked=true;fabricMode.onchange();
  }
  localEvidence={source,raw,origin:lab('evidenceOrigin').value,crewNeckContour,
    registeredAnatomy:lab('registeredAnatomy').checked};
  lab('returnStored').hidden=localOnly;
  lab('localEvidenceStatus').textContent='Local evidence selected. Run again to compare different profiles.';
  lab('exportStored').disabled=true;
  document.querySelector('main > form button[type=submit]').disabled=false;
  run();
};
lab('returnStored').onclick=()=>{
  localEvidence=null;lab('returnStored').hidden=true;
  lab('caseSelect').dispatchEvent(new Event('change'));
};


async function experiment(action='',id='',options={}){
  const response=await fetch('/api/garments/experiment?'+new URLSearchParams({action,id}),options);
  if(!response.ok)throw Object.assign(Error((await response.json().catch(()=>null))?.error||'Experiment request failed'),{status:response.status});
  return response;
}
async function listCases(){
  const result=await (await experiment()).json();
  pricing=result.pricing;remaining=result.quota?.remaining||0;caseRows=result.cases;
  const select=lab('caseSelect'),selected=select.value;
  select.replaceChildren(new Option('France jersey benchmark',''));
  for(const row of caseRows){
    const state=row.failure?'Failed':row.completed?'Raw stored':row.reserved?'Reserved':'Staged';
    select.add(new Option(row.profile+' · '+state+' · '+row.id.slice(0,8),row.id));
  }
  select.value=selected;
  lab('trialBudget').textContent=pricing.callLimit?
    remaining+' dispatchable trial calls · '+pricing.model+' · estimated $'+(pricing.estimateCents/100).toFixed(2)+' USD per edit. First trial: '+pricing.callLimit+' of '+pricing.totalLimit+' total calls. Reservation ceiling: $'+(pricing.budget/100).toFixed(2)+' total, $'+(pricing.ceiling/100).toFixed(2)+' per garment.':
    '';
  lab('activateTrial').disabled=!pricing.available||pricing.enabled||!remaining;
  lab('experimentStatus').textContent=pricing.enabled?
    'Reserved ceiling per call: $'+(pricing.ceiling/100).toFixed(2)+' USD. Actual provider billing is unavailable here.':
    'Paid experiment locked. You can stage sources and reprocess stored results.';
  updateApproval();
}
function updateApproval(){
  const row=caseRows.find(row=>row.id===lab('caseSelect').value);
  const allowed=!localEvidence&&!localOnly&&remaining>0&&pricing.enabled&&row&&!row.reserved&&pricing.profiles.includes(row.profile)&&!caseRows.some(other=>other.first_trial&&other.reserved&&other.profile===row.profile);
  lab('paidApproval').hidden=!allowed;
  lab('dispatchCase').disabled=!allowed||!lab('approveCase').checked;
  if(row?.failure)lab('experimentStatus').textContent='Case failed · '+row.failure;
}
const edges=['top','right','bottom','left'].map(edge=>{
  const label=document.createElement('label');label.textContent=edge+' crop ';
  const input=document.createElement('input');input.type='range';input.min=0;input.max=40;input.value=0;
  label.append(input);lab('cropControls').append(label);
  input.oninput=()=>{lab('cropPreview').style.clipPath='inset('+edges.map(c=>c.value+'%').join(' ')+')'};
  return input;
});
lab('labUpload').onchange=()=>{
  if(uploadUrl)URL.revokeObjectURL(uploadUrl);
  upload=lab('labUpload').files[0];
  edges.forEach(input=>{input.value=0});
  lab('cropPreview').style.clipPath='';
  lab('cropPreview').hidden=lab('cropControls').hidden=!upload;
  lab('stageCase').disabled=!upload;
  if(upload){uploadUrl=URL.createObjectURL(upload);lab('cropPreview').src=uploadUrl}
};
lab('stageCase').onclick=async()=>{
  lab('stageCase').disabled=true;
  try{
    const bitmap=await createImageBitmap(upload);
    const [top,right,bottom,left]=edges.map(input=>Number(input.value)/100);
    const w=Math.floor(bitmap.width*(1-left-right)),h=Math.floor(bitmap.height*(1-top-bottom));
    if(w<32||h<32){bitmap.close();throw Error('Crop is too small')}
    const canvas=document.createElement('canvas'),scale=Math.min(1,2048/Math.max(w,h));
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    canvas.getContext('2d').drawImage(bitmap,bitmap.width*left,bitmap.height*top,w,h,0,0,canvas.width,canvas.height);
    bitmap.close();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93));
    const id=await GarmentCompiler.stageExperiment(blob,profile.value);
    await listCases();lab('caseSelect').value=id;lab('caseSelect').dispatchEvent(new Event('change'));
  }catch(error){lab('experimentStatus').textContent=error.message}
  finally{lab('stageCase').disabled=!upload}
};
lab('caseSelect').onchange=()=>{
  localEvidence=null;lab('returnStored').hidden=true;
  lab('approveCase').checked=false;updateApproval();
  const row=caseRows.find(row=>row.id===lab('caseSelect').value);
  if(row){
    profile.value=row.profile;
    fabricMode.checked=true;
  }
  else {profile.value='polo';fabricMode.checked=false;}
  fabricMode.onchange();
  run();
};
lab('approveCase').onchange=updateApproval;
lab('dispatchCase').onclick=async()=>{
  if(lab('dispatchCase').disabled)return;
  const id=lab('caseSelect').value,ceiling=pricing.ceiling;
  lab('approveCase').checked=false;lab('dispatchCase').disabled=true;
  try{
    const proof=await (await experiment('preflight',id)).json();
    if(!GarmentContract.approve(proof,'Approve '+pricing.model+' with a $'+(ceiling/100).toFixed(2)+' USD reservation?'))return;
    const {architecture,fingerprint}=proof;
    lab('experimentStatus').textContent='Waiting for the provider and raw storage…';
    await experiment('dispatch',id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({architecture,fingerprint,confirmation:'I approve one paid image edit',ceilingCents:ceiling,model:pricing.model})});
    await listCases();lab('caseSelect').dispatchEvent(new Event('change'));
  }catch(error){lab('experimentStatus').textContent=error.message}
};
async function saveReview(decision){
  const current=reviewed,id=decision==='passed'?current?.id:lab('caseSelect').value;
  if(localEvidence||localOnly)throw Error('Local evidence is available for inspection and export.');
  if(decision==='passed'&&(!current||!lab('visualApproval').checked))throw Error('Inspect the render and confirm the visual review first');
  if(decision==='passed'&&(current.profile!==profile.value||current.trousers!==trousers.value||current.fixed!==fabricMode.checked||current.settings!==fabricSettings()))throw Error('Reprocess after changing profile or trousers');
  if(decision==='passed'&&current.profile==='jacket')throw Error('Jacket layering remains experimental and is unavailable in the wardrobe');
  const start=performance.now(),body=new FormData(),notes=lab('reviewNotes').value.trim();
  if(decision==='failed'&&!notes)throw Error('Enter the reason for the quality failure');
  if(decision==='failed'&&!id)throw Error('Select an experiment case to record its failure');
  const name=lab('wardrobeName').value.trim();
  if(decision==='passed'&&!name)throw Error('Enter a wardrobe name');
  if(decision==='passed'){
    for(const choice of Object.keys(GarmentCompiler.bottoms)){
      const measured=current.report.renders[choice]||
        await inspectRender(await GarmentCompiler.compose(current.next,choice),await originalFace());
      if(!passedFrameCheck(measured))throw Error('Dimensions or original face check failed for '+GarmentCompiler.bottoms[choice]);
    }
    body.set('layer',current.next.blob,'layer.png');body.set('comparison',current.after,'comparison.png');
  }
  body.set('report',JSON.stringify({decision,notes,profile:current?.profile,contract:current?.next.contract,registration:current?.next.registration,kind:current?.next.kind,trousers:current?.trousers,validationMs:Math.round(performance.now()-start)}));
  if(id)await experiment('review',id,{method:'POST',body});
  if(decision==='passed'){
    if(id)await GarmentEngine.adoptReview(id,name);
    else await GarmentEngine.save({name,source:current.source,compiled:current.next});
  }
}
for(const [id,decision] of [['saveWardrobe','passed'],['rejectReview','failed']]){
  lab(id).onclick=async()=>{
    lab('saveWardrobe').disabled=lab('rejectReview').disabled=true;
    try{await saveReview(decision);lab('reviewStatus').textContent=decision==='passed'?'Saved to your wardrobe. Open VELL and try it on.':'Failure recorded.'}
    catch(error){lab('reviewStatus').textContent=error.message}
    finally{lab('saveWardrobe').disabled=lab('rejectReview').disabled=false}
  };
}
lab('activateTrial').onclick=async()=>{
  const budget=pricing.budget;
  if(!pricing.available||pricing.enabled||!remaining||!confirm('Activate up to three calls with a total reservation ceiling of $'+(budget/100).toFixed(2)+' USD?'))return;
  lab('activateTrial').disabled=true;
  try{
    await experiment('activate','',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'I approve the first garment trial',budgetCents:budget})});
    await listCases();
  }catch(error){lab('experimentStatus').textContent=error.message;lab('activateTrial').disabled=false}
};
if(new URLSearchParams(location.search).get('fit')==='maccabi'){
  lab('storedExperiments').hidden=true;
  profile.value='tee';
  fetch('/studio/assets/contract/maccabi.png').then(r=>{
    if(!r.ok)throw Error('Maccabi fixture unavailable');
    return r.blob();
  }).then(raw=>{
    localEvidence={raw,origin:'Maccabi reference'};
    return run();
  }).catch(error=>{lab('labStatus').textContent=error.message});
}else if(localOnly){
  lab('storedExperiments').hidden=true;
  lab('experimentPlan').closest('details').hidden=true;
  lab('localEvidence').open=true;
  lab('labStatus').textContent='Choose an existing provider output or a garment cutout to start.';
  document.querySelector('main > form button[type=submit]').disabled=true;
}else listCases().then(()=>{
  const id=new URLSearchParams(location.search).get('case');
  if(caseRows.some(row=>row.id===id)){
    lab('caseSelect').value=id;
    lab('caseSelect').dispatchEvent(new Event('change'));
  }else run();
}).catch(error=>{lab('experimentStatus').textContent=error.message;run()});

async function contractPanel(title,blob,kind,column){
  const result=await GarmentContract.check(blob,kind);
  column.replaceChildren();
  const heading=document.createElement('h3');
  heading.textContent=title;column.append(heading);
  const verdict=document.createElement('strong');
  verdict.textContent=(result.passed?'passes':'fails')+' garment-only contract';
  verdict.style.color=result.passed?'#5ad9af':'#ff9478';
  column.append(verdict);
  const note=document.createElement('p');
  note.textContent=['Arms '+(result.arms?'detected':'not detected'),'Hands '+(result.hands?'detected':'not detected'),...result.failures].join(' · ');
  column.append(note);
  if(!result.bounds)return result;
  const [x,y,w,h]=result.bounds,image=await createImageBitmap(blob);
  try{
    for(const [name,u,v,a,b] of [['Outline',0,0,1,1],['Collar',.3,0,.4,.23],
      ['Left sleeve',0,.22,.28,.32],['Right sleeve',.72,.22,.28,.32],
      ['Left side',0,.48,.32,.52],['Right side',.68,.48,.32,.52]]){
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(w*a);canvas.height=Math.ceil(h*b);
      canvas.getContext('2d').drawImage(image,-x-u*w,-y-v*h);
      column.append(name,canvas);
    }
  }finally{image.close()}
  return result;
}
const contractColumns=['Maccabi reference','France failure','New output'].map((title,i)=>{
  const column=document.createElement('section');
  column.textContent=title+' · waiting for image';lab('contractGrid').append(column);
  if(i<2)fetch('/studio/assets/contract/'+(i?'france':'maccabi')+'.png')
    .then(r=>r.blob()).then(blob=>contractPanel(title,blob,'tee',column))
    .catch(()=>column.textContent=title+' unavailable');
  return column;
});
function compareContract(blob,kind){
  return contractPanel('Candidate output',blob,kind,contractColumns[2]);
}
lab('contractFile').onchange=async e=>{
  const file=e.target.files[0];
  if(file)try{await compareContract(file,profile.value)}catch(error){contractColumns[2].textContent=error.message}
};

lab('rawDownload').onclick=async()=>{
  const id=lab('caseSelect').value;
  try{
    const [,raw]=await readStored(id);
    download(raw,'vell-'+(id?.slice(0,10)||'legacy')+'-raw.png');
  }catch(error){lab('exportStatus').textContent=error.message}
};
lab('franceCheck').onclick=async()=>{
  const stage=lab('franceStage'),photo=lab('franceSource'),status=lab('franceProof');
  stage.hidden=true;photo.hidden=true;status.textContent='Checking original upload…';
  try{
    const proof=await (await experiment('france-preflight')).json();
    const source=await (await fetch('/api/garments/experiment?action=france-preflight&source='+proof.sourceHash)).blob();
    if(await QualityBundle.digest(await source.arrayBuffer())!==proof.sourceHash)throw Error('Source verification failed');
    if(photo.src)URL.revokeObjectURL(photo.src);
    photo.src=URL.createObjectURL(source);await photo.decode();photo.hidden=false;
    status.textContent=(proof.quota.remaining?'Verify the original before staging.':'Quota exhausted · read only.')+'\n'+JSON.stringify(proof,null,2);
    if(proof.extraFranceSlot){
      status.textContent='France · one additional approved edit · $0.50 reservation · no retry.\n'+JSON.stringify(proof,null,2);
      stage.textContent='Run approved France edit once';
    }else stage.textContent='Confirm France original & stage only';
    stage.hidden=!proof.extraFranceSlot&&!proof.quota.remaining;
    stage.onclick=async()=>{
      stage.disabled=true;
      try{
        const id=await GarmentCompiler.stageExperiment(source,'jersey');
        const check=await (await experiment('preflight',id)).json();
        if(check.fingerprint!==proof.fingerprint)throw Error('Unexpected staged payload');
        if(proof.extraFranceSlot){
          stage.hidden=true;
          status.textContent='France · waiting for R2 storage. Do not resubmit.';
          await experiment('dispatch',id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
            architecture:check.architecture,fingerprint:check.fingerprint,confirmation:'I approve one paid image edit',ceilingCents:50,model:proof.fields.model
          })});
          status.textContent='Raw PNG stored. Visual review required.';
        }else status.textContent='Source staged. No edit sent.';
        await listCases();lab('caseSelect').value=id;lab('caseSelect').dispatchEvent(new Event('change'));
      }catch(error){status.textContent=error.message}
      finally{stage.disabled=false}
    };
  }catch(error){status.textContent=error.message}
};
