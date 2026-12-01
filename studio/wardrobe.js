'use strict';

const Wardrobe=(()=>{
  const byId=id=>document.getElementById(id);
  const {categories}=GarmentEngine;
  let host,dialog,form,video,preview,characterId,group='tops',snapshot;
  let listUrls=[],readVersion=0,editorVersion=0,mediaVersion=0;
  let itemId,photo,previewUrl,stream,busy=false,decoding=false,confirmDelete=false;

  function showLooks(){setMode(false)}
  function setMode(wardrobe){
    host.hidden=!wardrobe;
    byId('catalogLooks').hidden=wardrobe;
    byId('lookCount').hidden=wardrobe;
    byId('showLooks').setAttribute('aria-pressed',String(!wardrobe));
    byId('showWardrobe').setAttribute('aria-pressed',String(wardrobe));
    saveMode();
    showLook(S.look);
    if(wardrobe)refresh();
    else{
      ++readVersion;
      clearCards();
    }
  }
  function saveMode(){
    try{
      if(host.hidden)localStorage.removeItem('vell.wardrobe.character');
      else localStorage.setItem('vell.wardrobe.character',characterId);
    }catch{}
  }
  function setCharacter(id,label){
    characterId=id;
    byId('wardrobeCharacter').textContent=label;
    byId('wardrobeTrousers').hidden=id!=='male';
    if(!host.hidden){saveMode();refresh();}
  }
  function clearCards(){
    for(const url of listUrls)URL.revokeObjectURL(url);
    listUrls=[];
    byId('wardrobeItems').replaceChildren();
  }
  function status(message){byId('wardrobeStatus').textContent=message}

  async function refresh(){
    if(host.hidden)return;
    const version=++readVersion;
    if(snapshot?.outfit.characterId!==characterId){
      clearCards();
      byId('wardrobeSlots').replaceChildren();
      status('Loading wardrobe…');
    }
    try{
      const data=await GarmentEngine.read(characterId);
      if(version!==readVersion)return;
      snapshot=data;
      render();
    }catch(error){
      if(version!==readVersion)return;
      clearCards();
      byId('wardrobeSlots').replaceChildren();
      status('Wardrobe storage is unavailable in this browser.');
    }
  }
  function render(){
    const {items,outfit}=snapshot;
    for(const button of byId('wardrobeTrousers').children){
      button.setAttribute('aria-pressed',String(button.dataset.trousers===(outfit.trousers||'denim')));
    }
    const focused=document.activeElement?.dataset;
    clearCards();
    const slots=byId('wardrobeSlots');
    slots.replaceChildren();
    const names=new Map(items.map(item=>[item.id,item.name]));
    for(const [category,[label,slot]] of Object.entries(categories)){
      const selected=category==='accessories'?outfit[slot]:[outfit[slot]];
      const row=document.createElement('li');
      row.textContent=label+' · '+(selected.map(id=>names.get(id)).filter(Boolean).join(', ')||'—');
      slots.append(row);
    }
    for(const button of byId('wardrobeCategories').children){
      button.setAttribute('aria-pressed',String(button.dataset.category===group));
    }
    const visible=items.filter(item=>item.category===group);
    status(visible.length?'':'No '+categories[group][0].toLowerCase()+' saved.');
    for(const item of visible){
      const slot=categories[item.category][1];
      const selected=item.category==='accessories'?outfit[slot].includes(item.id):outfit[slot]===item.id;
      const card=document.createElement('article');
      card.className='garmentCard';
      const select=document.createElement('button');
      select.type='button';
      select.dataset.garment=item.id;
      select.setAttribute('aria-pressed',String(selected));
      const img=document.createElement('img');
      img.alt='';
      img.loading='lazy';
      img.src=URL.createObjectURL(item.compiled?.processed||item.source);
      listUrls.push(img.src);
      const name=document.createElement('span');
      name.textContent=item.name+(item.compiled?.quality==='fixture'?' · Test sample':'');
      select.append(img,name);
      select.onclick=()=>toggle(item.id);
      const edit=document.createElement('button');
      edit.type='button';
      edit.dataset.editGarment=item.id;
      edit.textContent='Edit';
      edit.setAttribute('aria-label','Edit '+item.name);
      edit.onclick=()=>openEditor(item);
      card.append(select,edit);
      byId('wardrobeItems').append(card);
      if(focused?.garment===item.id)select.focus({preventScroll:true});
    }
  }

  async function toggle(id){
    try{
      const idAtClick=characterId;
      await GarmentEngine.toggle(idAtClick,id);
      if(idAtClick===characterId){
        await showLook(S.look);
        await refresh();
      }
    }catch(error){status('The selection could not be saved. Try again.')}
  }

  function stopCamera(){
    ++mediaVersion;
    decoding=false;
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    video.srcObject=null;
    video.hidden=true;
    byId('takeGarmentPhoto').hidden=true;
    if(previewUrl)preview.hidden=false;
    byId('garmentMedia').hidden=!previewUrl;
  }
  function clearPreview(){
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    previewUrl=null;
    preview.removeAttribute('src');
    preview.hidden=true;
    byId('garmentMedia').hidden=video.hidden;
  }
  function message(text){byId('garmentMessage').textContent=text}
  function setBusy(active){
    busy=active;
    for(const id of ['saveGarment','deleteGarment','closeGarment','openGarmentCamera',
      'pickGarmentGallery','nativeGarmentCamera','takeGarmentPhoto','garmentName','garmentCategory','garmentKind']){
      byId(id).disabled=active;
    }
    byId('saveGarment').disabled=active||decoding||!video.hidden||(!itemId&&!photo);
  }
  function resetEditor(){
    ++editorVersion;
    stopCamera();
    clearPreview();
    form.reset();
    itemId=null;
    photo=null;
    confirmDelete=false;
    byId('deleteGarment').hidden=true;
    byId('deleteGarment').textContent='Delete';
    byId('nativeGarmentCamera').hidden=true;
    byId('openGarmentCamera').textContent='Camera';
    message('');
    setBusy(false);
  }
  function showKind(){
    const visible=characterId==='male'&&byId('garmentCategory').value==='tops';
    byId('garmentKind').hidden=!visible;
    byId('garmentKindLabel').hidden=!visible;
  }
  function openEditor(item){
    resetEditor();
    byId('garmentTitle').textContent=item?'Edit garment':'Scan garment';
    byId('garmentCategory').value=item?.category||group;
    showKind();
    if(item){
      byId('garmentKind').value=item.compiled?.kind||'shirt';
      itemId=item.id;
      byId('garmentName').value=item.name;
      byId('deleteGarment').hidden=false;
    }
    setBusy(false);
    dialog.showModal();
    if(item)showPhoto(item.source,false);
  }
  function closeEditor(){
    if(busy)return;
    resetEditor();
    dialog.close();
  }
  async function showPhoto(source,replace=true){
    if(!source)return;
    stopCamera();
    const current=mediaVersion;
    decoding=true;
    setBusy(false);
    const url=URL.createObjectURL(source);
    const image=new Image();
    image.src=url;
    try{
      await image.decode();
      if(!dialog.open||current!==mediaVersion){URL.revokeObjectURL(url);return}
      clearPreview();
      previewUrl=url;
      preview.src=url;
      preview.hidden=false;
      byId('garmentMedia').hidden=false;
      byId('openGarmentCamera').textContent='Retake photo';
      if(replace)photo=source;
      message('');
    }catch(error){
      URL.revokeObjectURL(url);
      if(current===mediaVersion)message('This image could not be opened. Choose another photo.');
    }finally{
      if(current===mediaVersion){decoding=false;setBusy(false)}
    }
  }
  function openInput(id){
    const input=byId(id);
    input.value='';
    input.click();
  }

  async function startCamera(){
    stopCamera();
    const current=mediaVersion;
    message('Opening camera…');
    try{
      const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(!dialog.open||current!==mediaVersion){camera.getTracks().forEach(track=>track.stop());return}
      stream=camera;
      video.srcObject=camera;
      await video.play();
      if(!dialog.open||current!==mediaVersion)return;
      preview.hidden=true;
      video.hidden=false;
      byId('garmentMedia').hidden=false;
      byId('takeGarmentPhoto').hidden=false;
      setBusy(false);
      message('');
    }catch(error){
      if(current!==mediaVersion)return;
      stopCamera();
      setBusy(false);
      byId('nativeGarmentCamera').hidden=false;
      message('Camera unavailable here. Try device camera or choose from Gallery.');
    }
  }
  function capture(){
    if(!video.videoWidth)return;
    const current=mediaVersion;
    const frame=document.createElement('canvas');
    frame.width=video.videoWidth;
    frame.height=video.videoHeight;
    frame.getContext('2d').drawImage(video,0,0);
    frame.toBlob(blob=>{
      if(current!==mediaVersion||!dialog.open||busy)return;
      if(!blob){message('Photo could not be captured. Try again.');return}
      showPhoto(new File([blob],'garment-'+Date.now()+'.jpg',{type:'image/jpeg'}));
    },'image/jpeg',.94);
  }
  async function submit(event){
    event.preventDefault();
    if(busy||decoding||!video.hidden||(!itemId&&!photo))return;
    const name=byId('garmentName').value.trim(),category=byId('garmentCategory').value;
    if(!name){message('Enter an item name.');byId('garmentName').focus();return}
    stopCamera();
    const version=editorVersion;
    setBusy(true);
    try{
      let compiled;
      if(photo&&category==='tops'&&characterId==='male'){
        if(!await confirmCompilation(photo))return;
        message('Processing garment…');
        compiled=await GarmentCompiler.compile(photo,byId('garmentKind').value);
      }
      if(!await GarmentEngine.save({id:itemId,name,category,source:photo,compiled})){
        message('This garment is no longer in the wardrobe.');
        await refresh();
        return;
      }
      group=category;
      setBusy(false);
      closeEditor();
      await showLook(S.look);
      await refresh();
    }catch(error){message(error.message||'Could not add the garment. Try again.')}
    finally{if(version===editorVersion)setBusy(false)}
  }

  async function remove(){
    if(busy)return;
    if(!confirmDelete){
      confirmDelete=true;
      byId('deleteGarment').textContent='Confirm delete';
      message('This item will be removed from all current outfit selections.');
      return;
    }
    stopCamera();
    const version=editorVersion;
    setBusy(true);
    try{
      await GarmentEngine.remove(itemId);
      setBusy(false);
      closeEditor();
      await showLook(S.look);
      await refresh();
    }catch(error){message('The garment could not be deleted. Try again.')}
    finally{if(version===editorVersion)setBusy(false)}
  }

  function init(id,label){
    host=byId('wardrobe');
    dialog=byId('garmentDialog');
    form=byId('garmentForm');
    video=byId('garmentVideo');
    preview=byId('garmentPreview');
    setCharacter(id,label);
    if(GarmentCompiler.preview())host.querySelector('.wardrobeNote').textContent='Test garments use registered samples. Photos stay in this browser.';
    for(const [category,[label]] of Object.entries(categories)){
      const button=document.createElement('button');
      button.type='button';
      button.className='opt';
      button.textContent=label;
      button.dataset.category=category;
      button.setAttribute('aria-pressed',String(category===group));
      button.onclick=()=>{
        group=category;
        if(snapshot?.outfit.characterId===characterId)render();
      };
      byId('wardrobeCategories').append(button);
      byId('garmentCategory').add(new Option(label,category));
    }
    for(const [key,label] of Object.entries(GarmentCompiler.bottoms)){
      const button=document.createElement('button');
      button.type='button';
      button.className='opt';
      button.dataset.trousers=key;
      button.textContent=label;
      button.onclick=async()=>{
        if(characterId!=='male')return;
        try{
          await GarmentEngine.setTrousers('male',key);
          if(characterId==='male')await showLook(S.look);
          await refresh();
        }catch{status('Could not save the trousers. Try again.')}
      };
      byId('wardrobeTrousers').append(button);
    }
    for(const [key,label] of Object.entries(GarmentCompiler.tops))byId('garmentKind').add(new Option(label,key));
    byId('garmentCategory').onchange=showKind;
    byId('showLooks').onclick=showLooks;
    byId('showWardrobe').onclick=()=>setMode(true);
    byId('scanGarment').onclick=()=>openEditor();
    byId('closeGarment').onclick=closeEditor;
    byId('openGarmentCamera').onclick=startCamera;
    byId('takeGarmentPhoto').onclick=capture;
    byId('pickGarmentGallery').onclick=()=>openInput('garmentGalleryInput');
    byId('nativeGarmentCamera').onclick=()=>openInput('garmentCameraInput');
    for(const id of ['garmentGalleryInput','garmentCameraInput']){
      byId(id).onchange=event=>showPhoto(event.target.files[0]);
    }
    byId('deleteGarment').onclick=remove;
    form.onsubmit=submit;
    dialog.addEventListener('cancel',event=>{event.preventDefault();closeEditor()});
    window.addEventListener('focus',refresh);
    window.addEventListener('pagehide',()=>{stopCamera();if(!busy)setBusy(false)});
  }

  return {init,setCharacter,showLooks,showWardrobe:()=>setMode(true),isOpen:()=>!host.hidden};
})();
