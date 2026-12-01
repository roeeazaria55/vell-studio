'use strict';

const planForm=document.getElementById('experimentPlan');
const cases=Object.entries(GarmentCompiler.profiles);
for(const [id,profile] of cases){
  const label=document.createElement('label');
  label.textContent=profile.name+' ceiling (USD)';
  const input=document.createElement('input');
  input.type='number';input.min='0';input.step='.01';input.value='0';input.name=id;
  label.append(input);planForm.prepend(label);
}
planForm.addEventListener('submit',event=>{
  event.preventDefault();
  const fields=new FormData(planForm),budget=Math.round(Number(fields.get('budget'))*100);
  const rows=cases.map(([id,profile])=>({
    profile:profile.name,limitCents:Math.round(Number(fields.get(id))*100),
    sourceImageKey:null,prompt:null,model:null,requestId:null,processingMs:null,
    usage:null,actualCost:null,rawOutputKey:null,layerKey:null,qualityDecision:null,failureReason:null,
    approval:null
  }));
  const status=document.getElementById('planStatus');
  if(!Number.isSafeInteger(budget)||budget<0||rows.some(row=>!Number.isSafeInteger(row.limitCents)||row.limitCents<0)||rows.reduce((a,row)=>a+row.limitCents,0)>budget){
    status.textContent='Case ceilings must fit within the total budget.';
    return;
  }
  status.textContent='Planning only. Each approval is unset.';
  document.getElementById('planOutput').value=JSON.stringify({currency:'USD',budgetCents:budget,dispatch:'disabled',cases:rows},null,2);
});
