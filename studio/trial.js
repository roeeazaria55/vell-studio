'use strict';

async function confirmCompilation(source){
  const dialog=document.createElement('dialog');
  dialog.className='trialConfirm';
  dialog.innerHTML='<form method="dialog"><h3>Compile this top?</h3><img alt="Selected top"><p></p><button class="opt" value="cancel" autofocus>Cancel</button> <button class="opt" value="send"></button></form>';
  const fixture=GarmentCompiler.preview();
  dialog.querySelector('p').textContent=fixture
    ? 'Use a registered sample for this category. Your photo stays in this browser.'
    : 'Send this garment photo and the VELL reference to gpt-image-2.6-sunburst. Estimated cost: $0.16 USD. This uses your one paid image edit.';
  dialog.querySelector('[value=send]').textContent=fixture?'Process test garment':'Confirm paid edit';
  const url=URL.createObjectURL(source);
  dialog.querySelector('img').src=url;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>{
    const confirmed=dialog.returnValue==='send';
    URL.revokeObjectURL(url);
    dialog.remove();
    resolve(confirmed);
  },{once:true}));
}
