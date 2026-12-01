'use strict';
const lab=id=>document.getElementById(id);
const profile=lab('profile'),trousers=lab('trousers'),plates=lab('plates');
const retained=[];
let loaded;
for(const [id,p] of Object.entries(GarmentCompiler.profiles))profile.add(new Option(p.name+' · '+p.status,id));
for(const [id,name] of Object.entries(GarmentCompiler.bottoms))trousers.add(new Option(name,id));
profile.value='polo';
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
  const button=document.querySelector('main > form button');
  if(button.disabled)return;
  button.disabled=true;lab('labStatus').textContent='Loading and registering…';
  try{
    loaded||=await Promise.all([GarmentCompiler.storedImage('original'),GarmentCompiler.storedImage('result')]);
    const [source,raw]=loaded,selected=GarmentCompiler.profiles[profile.value];
    const [legacy,next]=await Promise.all([GarmentCompiler.processStored(raw,'shirt'),GarmentCompiler.processStored(raw,selected.kind,profile.value)]);
    const [before,after,guide]=await Promise.all([GarmentCompiler.compose(legacy,trousers.value),GarmentCompiler.compose(next,trousers.value),overlay(next)]);
    retained.splice(0).forEach(url=>URL.revokeObjectURL(url));plates.replaceChildren();
    panel('Source garment',source);panel('Raw OpenAI output',raw);
    panel('Processed layer',next.blob);panel('Registration landmarks and occlusion outline',guide);
    panel('Before · legacy registration',before);panel('After · profiled registration',after);
    lab('diagnostics').textContent=JSON.stringify(next.registration,null,2);
    lab('labStatus').textContent='Preview ready. Open a panel to inspect its full resolution.';
  }catch(error){lab('labStatus').textContent=error.message}
  finally{button.disabled=false}
}
document.querySelector('form').addEventListener('submit',run);
run();
