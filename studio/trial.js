'use strict';
let trialPending=false;
async function tryOnTop(item){
  if(trialPending)return;
  const access=document.documentElement.dataset.trial;
  if(access==='signin'){location.assign('/signin-with-chatgpt?return_to=%2Fpreview');return}
  if(access!=='owner'){toast('This account does not have trial access');return}
  if(!await confirmTrial(item))return;
  if(trialPending)return;
  const token=lookToken,model=character(),index=S.look;
  const toastHost=$('toast');
  trialPending=true;
  clearTimeout(toastTimer);
  $('toastText').textContent='Preparing your try-on…';
  toastHost.classList.add('on');
  let url;
  try{
    const form=new FormData();
    for(const [name,value] of Object.entries({stage:'try-on',category:'tops',consent:'yes',modelId:model.id,lookIndex:String(index)}))form.set(name,value);
    form.set('garment',item.source);
    const response=await fetch('/api/garments/edit',{method:'POST',body:form});
    if(!response.ok){const {error}=await response.json();throw Error(error)}
    const bitmap=await createImageBitmap(await response.blob());
    const canvas=document.createElement('canvas');canvas.width=1360;canvas.height=2048;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0,1360,2048);bitmap.close();
    const pixels=ctx.getImageData(0,0,1360,2048).data;
    let top=2048,bottom=-1,headX=0,headCount=0;
    for(let y=0;y<2048;y+=2){
      let count=0,sum=0;
      for(let x=0;x<1360;x+=2)if(pixels[(1360*y+x)*4+3]>128){count++;sum+=x}
      if(count>4){top=Math.min(top,y);bottom=y;if(y<top+100){headX+=sum;headCount+=count}}
    }
    if(bottom-top<1000||!headCount||pixels[3]>128||pixels[pixels.length-1]>128)throw Error('The returned image could not be aligned');
    const frame=document.createElement('canvas');frame.width=1360;frame.height=2048;
    const scale=(2026-28)/(bottom-top);
    frame.getContext('2d').drawImage(canvas,680-headX/headCount*scale,28-top*scale,1360*scale,2048*scale);
    url=URL.createObjectURL(await new Promise(resolve=>frame.toBlob(resolve,'image/png')));
    const decoded=new Image();decoded.src=url;await decoded.decode();
    await wipeInProgress;
    if(token!==lookToken||model!==character()||index!==S.look){toast('Look changed. Select Try on again to load the saved result.');return}
    const layer=fig(index,model);
    layer.dataset.key='trial:'+item.id;
    layer.dataset.blob=url;
    layer.style.backgroundImage='url("'+url+'")';layer.style.setProperty('--asset',layer.style.backgroundImage);
    installFigure(layer);url=null;
    if(mobile.matches)openSheet('');
    toast('Try-on ready');
  }catch(error){toast('Try-on unavailable · '+error.message)}
  finally{if(url)URL.revokeObjectURL(url);trialPending=false}
}

function confirmTrial(item){
  const dialog=document.createElement('dialog');
  dialog.className='trialConfirm';
  dialog.innerHTML='<form method="dialog"><h3>Try on this top?</h3><img alt="Selected top"><p>Send this photo and the current VELL character to OpenAI for one paid try-on.</p><button class="opt" value="cancel" autofocus>Cancel</button> <button class="opt" value="send">Send to OpenAI</button></form>';
  const url=URL.createObjectURL(item.source);
  dialog.querySelector('img').src=url;
  document.body.append(dialog);dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>{
    const confirmed=dialog.returnValue==='send';
    URL.revokeObjectURL(url);dialog.remove();resolve(confirmed);
  },{once:true}));
}
