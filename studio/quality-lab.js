'use strict';
const lab=id=>document.getElementById(id);
const profile=lab('profile'),trousers=lab('trousers'),plates=lab('plates');
const retained=[];
let reviewed,upload,uploadUrl,pricing={enabled:false},remaining=0,caseRows=[];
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
  const inputs=[profile,trousers,...fabricControls,lab('caseSelect'),lab('stageCase'),lab('dispatchCase'),lab('fixedRig')];
  inputs.forEach(input=>input.disabled=true);
  button.disabled=true;lab('labStatus').textContent='Loading and registering…';
  try{
    reviewed=null;lab('qualityReview').hidden=true;lab('visualApproval').checked=false;
    const id=lab('caseSelect').value;
    if(!storedCases.has(id)){
      storedCases.clear();
      storedCases.set(id,id?Promise.all([
        experiment('original',id).then(r=>r.blob()).catch(error=>{
          if(error.status===404)return null;
          throw error;
        }),
        experiment('result',id).then(r=>r.blob())
      ]):Promise.all([GarmentCompiler.storedImage('original'),GarmentCompiler.storedImage('result')]));
    }
    const [source,raw]=await storedCases.get(id).catch(error=>{storedCases.delete(id);throw error});
    retained.splice(0).forEach(url=>URL.revokeObjectURL(url));plates.replaceChildren();
    if(source)panel('Source garment',source);
    panel('Stored provider output',raw);
    const fixed=fabricMode.checked,selected=GarmentCompiler.profiles[profile.value];
    const settings=fabricSettings();
    const next=await (fixed?GarmentCompiler.fitFabric(raw,profile.value,{
      offsetX:lab('fabricX').valueAsNumber,offsetY:lab('fabricY').valueAsNumber,
      shoulderWidth:lab('fabricWidth').valueAsNumber
    }):GarmentCompiler.processStored(raw,selected.kind,profile.value));
    const guide=await overlay(next);
    const choices=fixed?Object.keys(GarmentCompiler.bottoms):[trousers.value];
    const comparisons=new Map();
    for(const choice of choices)comparisons.set(choice,await GarmentCompiler.compose(next,choice));
    const after=comparisons.get(trousers.value);
    panel('Processed layer',next.blob);panel('Registration landmarks and occlusion outline',guide);
    try{
      const legacy=await GarmentCompiler.processStored(raw,'shirt');
      panel('Before · legacy registration',await GarmentCompiler.compose(legacy,trousers.value));
    }catch(error){
      if(!fixed)console.info('Legacy comparison unavailable',error.message);
    }
    for(const [choice,comparison] of comparisons)
      panel((fixed?'After · local fabric fit · ':'After · profiled registration · ')+GarmentCompiler.bottoms[choice],comparison);
    reviewed={source,next,after,id,profile:profile.value,trousers:trousers.value,fixed,settings,comparisons};
    lab('qualityReview').hidden=!source||(fixed&&!id);
    lab('visualApprovalText').textContent=fixed?'I inspected the full-size fit with all three trousers':'I inspected this garment on the selected trousers';
    lab('diagnostics').textContent=JSON.stringify(next.registration,null,2);
    lab('labStatus').textContent='Preview ready. Open a panel to inspect its full resolution.';
  }catch(error){lab('labStatus').textContent=error.message;lab('qualityReview').hidden=!lab('caseSelect').value}
  finally{button.disabled=false;inputs.forEach(input=>input.disabled=false);lab('stageCase').disabled=!upload;updateApproval()}
}
document.querySelector('main > form').addEventListener('submit',event=>{
  retained.splice(0).forEach(url=>URL.revokeObjectURL(url));plates.replaceChildren();run(event);
});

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
  const allowed=remaining>0&&pricing.enabled&&row&&!row.reserved&&pricing.profiles.includes(row.profile)&&!caseRows.some(other=>other.first_trial&&other.reserved&&other.profile===row.profile);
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
  lab('approveCase').checked=false;updateApproval();
  const row=caseRows.find(row=>row.id===lab('caseSelect').value);
  if(row){
    profile.value=row.profile;
    fabricMode.checked=row.prompt?.includes('Output only fabric and garment hardware')===true;
  }
  else {profile.value='polo';fabricMode.checked=false;}
  fabricMode.onchange();
  retained.splice(0).forEach(url=>URL.revokeObjectURL(url));plates.replaceChildren();run();
};
lab('approveCase').onchange=updateApproval;
lab('dispatchCase').onclick=async()=>{
  if(lab('dispatchCase').disabled)return;
  const id=lab('caseSelect').value,ceiling=pricing.ceiling;
  if(!confirm('Authorize '+pricing.model+' (estimated $'+(pricing.estimateCents/100).toFixed(2)+' USD) with a $'+(ceiling/100).toFixed(2)+' USD reservation?'))return;
  lab('approveCase').checked=false;lab('dispatchCase').disabled=true;
  lab('experimentStatus').textContent='Waiting for the provider and raw storage…';
  try{
    await experiment('dispatch',id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'I approve one paid image edit',ceilingCents:ceiling,model:pricing.model})});
    await listCases();lab('caseSelect').dispatchEvent(new Event('change'));
  }catch(error){lab('experimentStatus').textContent=error.message}
};
async function saveReview(decision){
  const current=reviewed,id=decision==='passed'?current?.id:lab('caseSelect').value;
  if(decision==='passed'&&(!current||!lab('visualApproval').checked))throw Error('Inspect the render and confirm the visual review first');
  if(decision==='passed'&&(current.profile!==profile.value||current.trousers!==trousers.value||current.fixed!==fabricMode.checked||current.settings!==fabricSettings()))throw Error('Reprocess after changing profile or trousers');
  if(decision==='passed'&&current.profile==='jacket')throw Error('Jacket layering remains experimental and is unavailable in the wardrobe');
  const start=performance.now(),body=new FormData(),notes=lab('reviewNotes').value.trim();
  if(decision==='failed'&&!notes)throw Error('Enter the reason for the quality failure');
  if(decision==='failed'&&!id)throw Error('Select an experiment case to record its failure');
  const name=lab('wardrobeName').value.trim();
  if(decision==='passed'&&!name)throw Error('Enter a wardrobe name');
  if(decision==='passed'){
    for(const trousers of Object.keys(GarmentCompiler.bottoms)){
      const proof=await createImageBitmap(current.comparisons.get(trousers)||await GarmentCompiler.compose(current.next,trousers));
      const valid=proof.width===1360&&proof.height===2048;proof.close();
      if(!valid)throw Error('Composition failed for '+trousers);
    }
    body.set('layer',current.next.blob,'layer.png');body.set('comparison',current.after,'comparison.png');
  }
  body.set('report',JSON.stringify({decision,notes,profile:current?.profile,registration:current?.next.registration,kind:current?.next.kind,trousers:current?.trousers,validationMs:Math.round(performance.now()-start)}));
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
listCases().then(()=>{
  const id=new URLSearchParams(location.search).get('case');
  if(caseRows.some(row=>row.id===id)){
    lab('caseSelect').value=id;
    lab('caseSelect').dispatchEvent(new Event('change'));
  }else run();
}).catch(error=>{lab('experimentStatus').textContent=error.message;run()});
