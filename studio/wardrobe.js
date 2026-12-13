'use strict';

const Wardrobe=(()=>{
  const byId=id=>document.getElementById(id);
  const {categories}=GarmentEngine;
  const edges=['Left','Right','Top','Bottom'];
  let host,dialog,form,video,preview,characterId,group='tops',snapshot;
  let listUrls=[],readVersion=0,editorVersion=0,mediaVersion=0;
  let itemId,photo,previewUrl,stream,busy=false,decoding=false,confirmDelete=false;

  let scanDraft,scanCandidate,retryCase;
  const ownerScan=()=>document.documentElement.dataset.trial==='owner';

  function showLooks(){setMode(false)}
  function setMode(wardrobe){
    host.hidden=!wardrobe;
    byId('catalogLooks').hidden=wardrobe;
    byId('lookCount').hidden=wardrobe;
    byId('showLooks').setAttribute('aria-pressed',String(!wardrobe));
    byId('showWardrobe').setAttribute('aria-pressed',String(wardrobe));
    saveMode();
    if(wardrobe)refresh();
    else{
      ++readVersion;
      clearCards();
    }
  }
  function saveMode(){
    try{
      if(host.hidden)localStorage.setItem('vell.wardrobe.character',characterId+'-closed');
      else localStorage.setItem('vell.wardrobe.character',characterId);
    }catch{}
  }
  function setCharacter(id,label){
    characterId=id;
    byId('wardrobeCharacter').textContent=label;
    byId('wardrobeTrousers').hidden=id!=='male';
    byId('scanGarment').disabled=id!=='male';
    byId('recoverGarment').hidden=document.documentElement.dataset.trial!=='owner';
    saveMode();if(!host.hidden)refresh();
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
      if(snapshot?.outfit.characterId===characterId)status('Syncing…');
      const data=await GarmentEngine.read(characterId);
      if(version!==readVersion)return;
      for(const item of data.items){
        if(item.category==='tops'&&item.compiled?.quality==='passed'&&!item.compiled.compositionChecked){
          try{
            await GarmentEngine.save({...item});
            item.compiled.compositionChecked=true;
          }catch{}
        }
      }
      if(version!==readVersion)return;
      const importButton=byId('importWardrobe');
      if(GarmentEngine.localItems&&document.documentElement.dataset.trial!=='signin'){
        importButton.hidden=!(await GarmentEngine.localItems().catch(()=>[])).length;
      }
      snapshot=data;
      render();
    }catch(error){
      if(version!==readVersion)return;
      status('Failed to sync · '+error.message);
    }
  }
  function render(){
    const {items,outfit}=snapshot;
    for(const button of byId('wardrobeTrousers').children){
      button.setAttribute('aria-pressed',String(!outfit.bottomId&&button.dataset.trousers===(outfit.trousers||'denim')));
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
    const visible=items.filter(item=>item.category===group&&GarmentEngine.wearable(item,'male'));
    status(visible.length?'Ready':'No '+categories[group][0].toLowerCase()+' saved.');
    for(const item of visible){
      const slot=categories[item.category][1];
      const selected=item.category==='accessories'?outfit[slot].includes(item.id):outfit[slot]===item.id;
      const card=document.createElement('article');
      card.className='garmentCard';
      const select=document.createElement('button');
      select.type='button';
      select.dataset.garment=item.id;
      const shown=byId('figs').lastElementChild;
      select.setAttribute('aria-pressed',String(selected&&shown?.dataset.wornId===item.id&&!shown.classList.contains('in')));
      const img=document.createElement('img');
      img.alt='';
      img.loading='lazy';
      if(item.account)img.src='/api/wardrobe?id='+encodeURIComponent(item.id)+'&part=processed';
      else{img.src=URL.createObjectURL(item.compiled?.processed||item.source);listUrls.push(img.src)}
      img.onerror=()=>{img.hidden=true};
      const name=document.createElement('span');
      name.textContent=item.name+(item.displayCategory?' · '+(categories[item.displayCategory]?.[0]||''):'')+(item.compiled?.quality==='fixture'?' · Test sample':'');
      select.append(img,name);
      const action=document.createElement('button');
      action.type='button';action.textContent='TRY ON';
      action.onclick=select.onclick=()=>toggle(item,false);

      const edit=document.createElement('button');
      edit.type='button';
      bindDelete(edit,item);
      card.append(select,action);
      if(selected){
        const off=document.createElement('button');off.type='button';off.textContent='TAKE OFF';
        off.onclick=()=>toggle(item,true);card.append(off);
      }
      if(ownerScan()&&characterId==='female'&&S.build==='Regular'&&item.kind==='shirt'&&GarmentEngine.fit){
        const preview=document.createElement('button');
        preview.type='button';preview.textContent='Preview saved female fit';
        preview.onclick=async()=>{
          const version=readVersion;
          preview.disabled=true;
          try{
            const layer=await GarmentEngine.fit(item,'female-regular-v1','mesh-v1');
            if(version!==readVersion||characterId!=='female'||S.build!=='Regular')return;
            const blob=await FemaleSavedFit.compose(layer);
            if(version!==readVersion||characterId!=='female'||S.build!=='Regular')return;
            if(await showLook(S.look,{previewBlob:blob,name:item.name,experimentalFit:true}))status('Experimental fit preview');
          }catch(error){
            if(version===readVersion)status(error.status===404?'No saved fit for this body':error.message);
          }finally{preview.disabled=false}
        };
        card.append(preview);
      }
      addEditor(card,item);
      card.append(edit);
      byId('wardrobeItems').append(card);
      if(focused?.garment===item.id)select.focus({preventScroll:true});
    }
    const legacy=items.filter(item=>!GarmentEngine.wearable(item,'male'));
    if(legacy.length){
      const archive=document.createElement('details'),title=document.createElement('summary');
      title.textContent='Previous uploads · '+legacy.length;archive.append(title);
      for(const item of legacy){
        const row=document.createElement('p'),del=document.createElement('button');
        row.append(document.createTextNode(item.name+' '));bindDelete(del,item);addEditor(row,item);
        row.append(del);archive.append(row);
      }
      byId('wardrobeItems').append(archive);
    }
  }
  function addEditor(card,item){
    const edit=document.createElement('button');
    edit.type='button';edit.textContent='Edit details';
    edit.onclick=()=>{
      edit.hidden=true;
      const form=document.createElement('form');
      form.className='wardrobeEditor';
      form.innerHTML='<label>Name<input name="name" required maxlength="80"></label><label>Wardrobe category<select name="category"></select></label><button type="submit">Save details</button><button type="button">Cancel</button><output role="status"></output>';
      const name=form.elements.namedItem('name'),category=form.elements.namedItem('category');
      name.value=item.name;
      for(const [key,[label]] of Object.entries(categories))category.add(new Option(label,key));
      category.value=item.displayCategory||item.category;
      const close=()=>{form.remove();edit.hidden=false;edit.focus()};
      form.querySelector('[type=button]').onclick=close;
      form.onsubmit=async event=>{
        event.preventDefault();
        const save=form.querySelector('[type=submit]');
        if(save.disabled)return;
        save.disabled=true;
        try{await GarmentEngine.editDetails(item,name.value,category.value);await refresh();toast('Wardrobe details saved')}
        catch(error){form.querySelector('output').textContent=error.message;save.disabled=false}
      };
      card.append(form);name.focus();
    };
    card.append(edit);
  }
  function bindDelete(button,item){
    button.type='button';button.textContent='Delete';button.setAttribute('aria-label','Delete '+item.name);
    button.onclick=async()=>{
      if(!window.confirm('Delete '+item.name+' from your wardrobe?'))return;
      try{await GarmentEngine.remove(item.id);await showLook(S.look);await refresh();}
      catch{status('Could not delete the garment.')}
    };
  }

  let lastImage=null;
  const log=[];
  function trace(message,failed=false){
    log.push(new Date().toLocaleTimeString()+' · '+message);
    if(log.length>12)log.shift();
    byId('tryLog').textContent=log.join('\n');
    if(failed){byId('tryDiagnostics').open=true;setMode(true);if(mobile.matches)openSheet('edit')}
  }
  function composite(blob){
    const url=URL.createObjectURL(blob);
    if(lastImage)URL.revokeObjectURL(lastImage);
    lastImage=url;
    const link=byId('tryImage');link.href=url;link.hidden=false;
    return url;
  }
  let rendering=false,queued,afterScan;
  async function equip(patch,verified,{persist=true,commitHistory=true}={}){
    if(rendering){queued={...queued,...patch};afterScan=null;return;}
    rendering=true;
    status('Wearing…');
    try{
      const model=characterId,data=await GarmentEngine.read(model);
      const outfit={...data.outfit,...patch};
      if(outfit.topId&&!data.items.some(item=>item.id===outfit.topId&&GarmentEngine.wearable(item,model)))throw Error('Wearable layer is unavailable');
      if(!await showLook(S.look,{items:data.items,outfit,verified})||model!==characterId)throw Error('The scan was interrupted. Select the garment again.');
      if(persist&&GarmentEngine.saveOutfit)await OutfitController.persist({source:'wardrobe',characterId:model,look:S.look},patch);
      else if(persist){
        if(Object.hasOwn(patch,'topId'))await GarmentEngine.setTop(model,patch.topId);
        if(Object.hasOwn(patch,'bottomId'))await GarmentEngine.setBottom(model,patch.bottomId);
        if(Object.hasOwn(patch,'trousers'))await GarmentEngine.setTrousers(model,patch.trousers);
        OutfitController.persist({source:'wardrobe',characterId:model,look:S.look});
      }
      S.activeSource='wardrobe';
      S.wardrobeSnapshot={topId:outfit.topId,bottomId:outfit.bottomId,trousers:outfit.trousers||'denim'};
      if(commitHistory)commit();
      await refresh();
    }catch(error){trace(error.message,true);throw error}
    finally{
      rendering=false;
      const next=queued, callback=afterScan;queued=null;afterScan=null;
      if(callback)callback();
      else if(next&&characterId==='male')equip(next).catch(error=>toast(error.message));
    }
  }
  async function toggle(item,selected){
    try{
      if(characterId!=='male')pickCharacter('male');
      setMode(false);if(mobile.matches)openSheet('');
      trace(selected?'Taking off garment':'Trying on '+item.id);
      await equip({[categories[item.category][1]]:selected?null:item.id});
      trace('Outfit saved');
    }
    catch(error){status(error.message);toast(error.message)}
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
    preview.style.clipPath='';
    byId('garmentCrop').hidden=true;
    preview.hidden=true;
    byId('garmentMedia').hidden=video.hidden;
  }
  function cropEdges(){return edges.map(edge=>Number(byId('crop'+edge).value))}
  function resetCrop(){
    for(const edge of edges)byId('crop'+edge).value=0;
    preview.style.clipPath='';
  }
  function updateCrop(event){
    const i=edges.findIndex(edge=>event.target.id==='crop'+edge);
    const values=cropEdges();
    if(values[i]+values[i^1]>90)event.target.value=90-values[i^1];
    const [left,right,top,bottom]=cropEdges();
    preview.style.clipPath=`inset(${top}% ${right}% ${bottom}% ${left}%)`;
  }
  async function cropPhoto(source){
    const [left,right,top,bottom]=cropEdges();
    if(!(left||right||top||bottom))return source;
    const bitmap=await createImageBitmap(source);
    try{
      const x=Math.round(bitmap.width*left/100),y=Math.round(bitmap.height*top/100);
      const w=Math.max(1,bitmap.width-x-Math.round(bitmap.width*right/100));
      const h=Math.max(1,bitmap.height-y-Math.round(bitmap.height*bottom/100));
      const scale=Math.min(1,2048/Math.max(w,h)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      canvas.getContext('2d').drawImage(bitmap,x,y,w,h,0,0,canvas.width,canvas.height);
      const data=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
      if(!data)throw Error('The crop could not be prepared');
      return new File([data],'garment-crop.jpg',{type:'image/jpeg'});
    }finally{bitmap.close()}
  }
  function message(text){byId('garmentMessage').textContent=text}
  function setBusy(active){
    busy=active;
    form.setAttribute('aria-busy',String(active));
    byId('retryStoredScan').disabled=active;
    byId('retryPaidScan').disabled=active;
    byId('checkScanStatus').disabled=active;
    for(const id of ['saveGarment','deleteGarment','closeGarment','openGarmentCamera',
      'pickGarmentGallery','nativeGarmentCamera','takeGarmentPhoto','garmentName','garmentCategory','garmentKind','localTop']){
      byId(id).disabled=active;
    }
    for(const edge of edges)byId('crop'+edge).disabled=active;
    byId('saveGarment').disabled=active||decoding||!video.hidden||(!itemId&&!photo);
  }
  function resetEditor(){
    ++editorVersion;
    stopCamera();
    clearPreview();
    form.reset();
    resetCrop();
    byId('garmentCrop').open=false;
    itemId=null;
    photo=null;
    scanDraft=null;retryCase=null;
    byId('retryPaidScan').hidden=true;
    byId('retryStoredScan').hidden=true;
    byId('checkScanStatus').hidden=!ownerScan();
    byId('scanQuota').hidden=true;
    byId('scanRetryReason').hidden=true;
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
    const trousers=byId('garmentCategory').value==='bottoms';
    const localTop=visible&&byId('garmentKind').value==='shirt';
    byId('localTopChoice').hidden=!localTop;
    if(!localTop)byId('localTop').checked=false;
    const local=trousers||byId('localTop').checked;
    byId('trousersInputNote').hidden=!trousers;
    byId('garmentCrop').hidden=local||!previewUrl;
    if(local){
      resetCrop();
      for(const id of ['retryStoredScan','retryPaidScan','checkScanStatus','scanQuota','scanRetryReason'])byId(id).hidden=true;
    }else byId('checkScanStatus').hidden=!ownerScan();
  }
  function openEditor(item){
    resetEditor();
    if(scanCandidate)return;
    byId('saveGarment').textContent=ownerScan()&&!item?'Process garment':'Add to wardrobe';
    byId('garmentTitle').textContent=item?'Edit garment':'Scan garment';
    byId('garmentCategory').value=item?.category||group;
    byId('garmentKind').value=item?.category==='tops'?item.compiled?.kind||'shirt':'shirt';
    showKind();
    if(item){
      itemId=item.id;
      byId('garmentName').value=item.name;
      byId('deleteGarment').hidden=false;
    }
    setBusy(false);
    dialog.showModal();
    if(!item&&ownerScan())restoreScanStatus().catch(error=>{if(dialog.open&&!scanDraft)message(error.message)});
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
      if(replace){
        photo=source;scanDraft=null;retryCase=null;byId('retryPaidScan').hidden=true;byId('retryStoredScan').hidden=true;
        resetCrop();byId('garmentCrop').hidden=byId('garmentCategory').value==='bottoms'||byId('localTop').checked;
        const filename=(source.name||'').toLowerCase();
        if(/hoodie|hooded|sweatshirt/.test(filename))byId('garmentKind').value='sweatshirt';
        else if(/tank|sleeveless|singlet/.test(filename))byId('garmentKind').value='tank';
        else if(/shirt|tee/.test(filename))byId('garmentKind').value='shirt';
      }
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
  async function scanRequest(action='',id='',body){
    const options=body?{method:'POST',body}:{};
    if(typeof body==='string')options.headers={'Content-Type':'application/json'};
    return fetch('/api/garments/experiment?'+new URLSearchParams({action,id}),options);
  }
  async function checked(response){
    if(!response.ok){
      const payload=await response.json().catch(()=>null);
      throw Error([payload?.error||'The scan could not continue.',payload?.diagnostics?.message,payload?.diagnostics?.providerRequestId].filter(Boolean).join(' · '));
    }
    return response;
  }
  function showQuota(quota){
    const element=byId('scanQuota');
    element.hidden=false;
    element.textContent=quota.remaining+' of 3 trial calls remaining';
  }
  function showRetryState(state){
    showQuota(state.quota);
    byId('retryStoredScan').textContent='Reprocess saved result';
    byId('retryStoredScan').hidden=!state.rawReady;
    retryCase=state.canRetry||state.retryPending?state:null;
    byId('retryPaidScan').hidden=!retryCase;
    const reason=byId('scanRetryReason');
    reason.textContent=retryCase?GarmentCompiler.profiles[state.profile].name+' · '+state.model:state.retryBlockReason||'';
    reason.hidden=!reason.textContent;
  }
  async function scanStatus(id){
    const state=await (await checked(await scanRequest('status',id))).json();
    showRetryState(state);
    message([state.state,state.failure,state.diagnostics?.message,state.diagnostics?.providerRequestId].filter(Boolean).join(' · '));
    return state;
  }
  let statusRefresh=0;
  async function restoreScanStatus(){
    if(byId('garmentCategory').value!=='tops'||byId('localTop').checked)return;
    const version=editorVersion,request=++statusRefresh;
    const current=()=>version===editorVersion&&request===statusRefresh&&dialog.open&&!busy&&byId('garmentCategory').value==='tops'&&!byId('localTop').checked;
    const state=await (await checked(await scanRequest('status'))).json();
    if(!current())return;
    showRetryState(state);
    if(!state.id){message(state.retryBlockReason);return;}
    message(['Last scan',state.id.slice(0,8),state.state,state.failure,state.diagnostics?.message].filter(Boolean).join(' · '));
    const kind={tee:'shirt',jersey:'shirt',tank:'tank',hoodie:'sweatshirt'}[state.profile];
    if(!photo&&state.savedReview&&kind){
      const name=state.savedReview.name||GarmentCompiler.profiles[state.profile].name;
      byId('garmentKind').value=kind;
      byId('garmentName').value=name;
      scanDraft={id:state.id,kind,name,savedReview:state.savedReview};
      byId('retryStoredScan').textContent='Finish saving reviewed garment';
      message('A fitted garment is ready. Resume with the saved layer.');
      return;
    }
    if(kind&&!photo)byId('garmentKind').value=kind;
    if(!photo&&(state.rawReady||!state.reserved&&!state.retryPending)){
      const original=await checked(await scanRequest('original',state.id));
      const source=await original.blob();
      if(!current()||photo||!kind)return;
      if(!state.reserved)await showPhoto(new File([source],'staged-garment',{type:source.type}));
      if(!current())return;
      byId('garmentKind').value=kind;
      byId('garmentName').value=GarmentCompiler.profiles[state.profile].name;
      scanDraft={id:state.id,source,kind,name:byId('garmentName').value};
      showRetryState(state);
    }
  }
  async function paidRetry(){
    if(busy||!retryCase)return;
    const previous=retryCase;
    setBusy(true);
    try{
      message('Checking the saved images and multipart request…');
      const proof=await (await checked(await scanRequest('preflight',previous.id))).json();
      if(!proof.validated||proof.dispatched)throw Error('Request validation failed.');
      const source=await (await checked(await scanRequest('original',previous.id))).blob();
      const decoded=await createImageBitmap(source);
      try{if(!decoded.width||!decoded.height)throw Error('The original garment could not be decoded.')}
      finally{decoded.close()}
      const {pricing,quota}=await (await checked(await scanRequest())).json();
      if(!pricing.enabled||!quota.remaining)throw Error('The paid retry is unavailable.');
      if(!GarmentContract.approve(proof,'Use '+pricing.model+' (estimated $'+(pricing.estimateCents/100).toFixed(2)+' USD). The request passed offline validation. Use one of your '+quota.remaining+' remaining calls and reserve $'+(pricing.ceiling/100).toFixed(2)+' USD?'))return;
      const id=previous.retryPending?previous.id:(await (await checked(await scanRequest('prepare-retry',previous.id,JSON.stringify({confirmed:true})))).json()).id;
      const kind={tee:'shirt',jersey:'shirt',tank:'tank',hoodie:'sweatshirt'}[previous.profile];
      scanDraft={id,source,kind,name:byId('garmentName').value.trim()||GarmentCompiler.profiles[previous.profile].name};
      byId('garmentKind').value=kind;
      message('Processing · waiting for the provider…');
      try{await checked(await scanRequest('dispatch',id,JSON.stringify({architecture:proof.architecture,fingerprint:proof.fingerprint,confirmation:'I approve one paid image edit',ceilingCents:pricing.ceiling,model:pricing.model})))}
      catch(error){const state=await scanStatus(id).catch(()=>null);if(!state?.rawReady){if(!state?.reserved)throw error;return}}
      if((await scanStatus(id)).rawReady)await reviewScanResult(await (await checked(await scanRequest('result',id))).blob());
    }catch(error){message(error.message)}
    finally{setBusy(false)}
  }
  async function processScan(source,kind,name){
    const profile={shirt:'tee',tank:'tank',sweatshirt:'hoodie'}[kind];
    message('Uploading garment…');
    const id=await GarmentCompiler.stageExperiment(source,profile);
    scanDraft={id,source,kind,name};
    message('Uploaded');
    const state=await scanStatus(id);
    if(!state.rawReady){
      if(state.reserved)return;
      const {pricing}=await (await checked(await scanRequest())).json();
      if(!state.quota.remaining)throw Error('The trial quota has been used.');
      if(!pricing.available)throw Error('The paid trial is currently unavailable.');
      if(!pricing.enabled){
        const budget=pricing.budget;
        if(!confirm('Activate the owner trial for up to three garments with a $'+(budget/100).toFixed(2)+' USD total reservation?'))return;
        await checked(await scanRequest('activate','',JSON.stringify({confirmation:'I approve the first garment trial',budgetCents:budget})));
      }
      const proof=await (await checked(await scanRequest('preflight',id))).json();
      const ceiling=pricing.ceiling;
      if(!GarmentContract.approve(proof,'Approve '+pricing.model+' (estimated $'+(pricing.estimateCents/100).toFixed(2)+' USD) with a $'+(ceiling/100).toFixed(2)+' USD reservation?'))return;
      message('Processing · waiting for the provider…');
      try{
        await checked(await scanRequest('dispatch',id,JSON.stringify({architecture:proof.architecture,fingerprint:proof.fingerprint,confirmation:'I approve one paid image edit',ceilingCents:ceiling,model:pricing.model})));
      }catch(error){
        const current=await scanStatus(id).catch(()=>null);
        if(!current?.rawReady){if(!current?.reserved)throw error;return;}
      }
      if(!(await scanStatus(id)).rawReady)return;
    }
    await reviewScanResult(await (await checked(await scanRequest('result',id))).blob());
  }
  async function reviewScanResult(raw){
    byId('retryStoredScan').hidden=false;
    message('Fitting · checking transparency and alignment…');
    const draft=scanDraft,profile={shirt:'tee',tank:'tank',sweatshirt:'hoodie'}[draft.kind];
    const compiled=await GarmentCompiler.processStored(raw,draft.kind,profile);
    const required=['neck','leftShoulder','rightShoulder','waist'];
    if(required.some(key=>!compiled.anchors[key]?.every(Number.isFinite)))throw Error('The garment could not be aligned to the model.');
    const compositions={};
    for(const trousers of Object.keys(GarmentCompiler.bottoms)){
      const blob=await GarmentCompiler.compose(compiled,trousers);
      const proof=await createImageBitmap(blob);
      const valid=proof.width===1360&&proof.height===2048;proof.close();
      if(!valid)throw Error('The garment could not be fitted with '+GarmentCompiler.bottoms[trousers]+'.');
      compositions[trousers]=blob;
    }
    const {outfit}=await GarmentEngine.read('male');
    const trousers=outfit.trousers||'denim';
    dialog.close();
    if(mobile.matches)openSheet('');
    try{
      if(!await showLook(S.look,{previewBlob:compositions[trousers],name:draft.name,trousers}))throw Error('The preview scan was interrupted.');
    }catch(error){dialog.showModal();throw error;}
    scanCandidate={...draft,compiled,comparison:compositions[trousers],trousers};
    byId('scanReviewStatus').textContent='Completed · review the garment on your model.';
    byId('acceptScan').textContent='Add to wardrobe';
    byId('rejectScan').textContent='Discard';
    byId('scanReview').hidden=false;
  }
  async function tryLocalGarment(source,name,category){
    const lower=category==='bottoms';
    message('Fitting garment locally…');
    if(!lower&&(source.type!=='image/png'||source.size>7*1024*1024))
      throw Error('Choose a transparent PNG under 7 MB for local shirt fitting.');
    const compiled=await (lower?GarmentCompiler.fitTrousers(source):GarmentCompiler.fitFabric(source,'tee'));
    const {items,outfit}=await GarmentEngine.read('male');
    const complementaryId=lower?outfit.topId:outfit.bottomId;
    const item=items.find(item=>item.id===complementaryId&&GarmentEngine.wearable(item,'male'));
    const companion=item&&(GarmentEngine.layer?await GarmentEngine.layer(item):item.compiled);
    const trousers=outfit.trousers||'denim';
    const comparison=await GarmentCompiler.compose(lower?companion:compiled,trousers,lower?compiled:companion);
    dialog.close();
    if(mobile.matches)openSheet('');
    if(!await showLook(S.look,{previewBlob:comparison,name,trousers})){
      dialog.showModal();
      throw Error('The garment preview was interrupted.');
    }
    scanCandidate={source,name,compiled:{...compiled,compositionChecked:true},localCategory:category,trousers,comparison,companionId:item?.id||null};
    byId('scanReviewStatus').textContent=lower?'Inspect the waist, legs and hems before saving.':'Inspect the collar, shoulders and sleeves before saving.';
    byId('acceptScan').textContent='Add to wardrobe';
    byId('rejectScan').textContent='Discard';
    byId('scanReview').hidden=false;
  }

  async function finishScan(save){
    if(busy||!scanCandidate)return;
    const candidate=scanCandidate;
    setBusy(true);
    byId('acceptScan').disabled=byId('rejectScan').disabled=true;
    try{
      if(save){
        byId('scanReviewStatus').textContent='Saving your garment…';
        if(candidate.localCategory){
          if(!candidate.savedId)candidate.savedId=await GarmentEngine.save({...candidate,category:candidate.localCategory});
          const lower=candidate.localCategory==='bottoms';
          group=candidate.localCategory;
          await equip({[categories[candidate.localCategory][1]]:candidate.savedId},{
            topId:lower?candidate.companionId:candidate.savedId,
            bottomId:lower?candidate.savedId:candidate.companionId,
            trousers:candidate.trousers,blob:candidate.comparison
          });
        }else{
          if(!candidate.reviewStored){
            const body=new FormData();
            body.set('layer',candidate.compiled.blob,'layer.png');
            body.set('comparison',candidate.comparison,'comparison.png');
            body.set('report',JSON.stringify({decision:'passed',name:candidate.name,trousers:candidate.trousers,contract:candidate.compiled.contract,registration:candidate.compiled.registration,kind:candidate.compiled.kind}));
            await checked(await scanRequest('review',candidate.id,body));
            candidate.reviewStored=true;
          }
          if(!candidate.savedId)candidate.savedId=await GarmentEngine.adoptReview(candidate.id,candidate.name);
          await equip({topId:candidate.savedId,trousers:candidate.trousers},{trousers:candidate.trousers,blob:candidate.comparison});
        }
        scanCandidate=null;byId('scanReview').hidden=true;
      }else{
        scanCandidate=null;byId('scanReview').hidden=true;setBusy(false);
        const callback=afterScan;afterScan=null;
        if(callback)callback();else await showLook(S.look);
      }
      resetEditor();
    }catch(error){
      if(scanCandidate?.savedId){
        byId('acceptScan').textContent='Retry try-on';
        byId('rejectScan').textContent='Close';
        byId('scanReviewStatus').textContent='Saved to wardrobe. Try-on failed: '+error.message;
      }else if(scanCandidate)byId('scanReviewStatus').textContent=error.message;
      else toast(error.message);
    }finally{setBusy(false);byId('acceptScan').disabled=byId('rejectScan').disabled=false}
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
      if(photo&&characterId==='male'&&(category==='bottoms'||byId('localTop').checked)){
        await tryLocalGarment(photo,name,category);
        return;
      }
      if(photo&&category==='tops'&&characterId==='male'){
        const cropped=await cropPhoto(photo);
        const kind=byId('garmentKind').value;
        if(ownerScan()){
          await processScan(cropped,kind,name);
          return;
        }
        if(document.documentElement.dataset.trial&&!GarmentCompiler.preview())throw Error('Only the signed-in owner can process a trial garment.');
        if(!await confirmCompilation(cropped))return;
        message('Processing garment…');
        compiled=await GarmentCompiler.compile(cropped,byId('garmentKind').value);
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

  async function recoverSaved(){
    const recovery=document.createElement('dialog');
    recovery.className='trialConfirm';
    recovery.innerHTML='<form id="recoveryForm"><h2>Saved OpenAI result</h2><img alt="Saved OpenAI garment"><p><a href="/api/garments/recovery" target="_blank" rel="noopener">Open original result</a></p><label>Item name <input name="item" maxlength="80" value="Recovered garment" required></label><label>Top type <select name="kind"></select></label><p role="status"></p><button type="button" class="opt">Close</button> <button class="opt" type="submit" disabled>Reprocess and save</button></form>';
    const image=recovery.querySelector('img'),controls=recovery.querySelector('form'),resultStatus=recovery.querySelector('[role=status]');
    const save=recovery.querySelector('[type=submit]');
    for(const [key,label] of Object.entries(GarmentCompiler.tops))controls.elements.kind.add(new Option(label,key));
    controls.elements.kind.value='shirt';
    recovery.querySelector('[type=button]').onclick=()=>recovery.close();
    let url;
    recovery.addEventListener('close',()=>{
      if(url)URL.revokeObjectURL(url);
      recovery.remove();
    },{once:true});
    document.body.append(recovery);
    recovery.showModal();
    resultStatus.textContent='Loading saved image…';
    try{
      const processed=await GarmentCompiler.storedImage('result');
      if(!recovery.open)return;
      url=URL.createObjectURL(processed);
      image.src=url;
      resultStatus.textContent='Reprocessing uses the saved image and runs locally.';
      save.disabled=false;
      controls.onsubmit=async event=>{
        event.preventDefault();
        if(save.disabled)return;
        save.disabled=true;
        resultStatus.textContent='Checking registration and transparency…';
        try{
          const [source,compiled]=await Promise.all([
            GarmentCompiler.storedImage('original'),GarmentCompiler.processStored(processed,controls.elements.kind.value)
          ]);
          if(!recovery.open)return;
          const id=await GarmentEngine.save({name:controls.elements.namedItem('item').value,category:'tops',source,compiled});
          if(!id)throw Error('Could not save the recovered garment');
          group='tops';
          if(characterId!=='male')pickCharacter('male');
          await equip({topId:id});
          recovery.close();
          if(mobile.matches)openSheet('');
          await showLook(S.look);
          await refresh();
          toast('Recovered garment saved');
        }catch(error){resultStatus.textContent=error.message;save.disabled=false}
      };
    }catch(error){resultStatus.textContent=error.message}
  }

  function init(id,label){
    host=byId('wardrobe');
    dialog=byId('garmentDialog');
    form=byId('garmentForm');
    video=byId('garmentVideo');
    preview=byId('garmentPreview');
    setCharacter(id,label);
    if(GarmentCompiler.preview())host.querySelector('.wardrobeNote').textContent='Test garments use registered samples. Photos stay in this browser.';
    for(const [category,[label]] of Object.entries(categories).filter(([key])=>key==='tops'||key==='bottoms')){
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
          await equip({trousers:key,bottomId:null});
        }catch(error){status(error.message);toast(error.message)}
      };
      byId('wardrobeTrousers').append(button);
    }
    for(const [key,label] of Object.entries(GarmentCompiler.tops))byId('garmentKind').add(new Option(label,key));
    byId('garmentCategory').onchange=byId('garmentKind').onchange=byId('localTop').onchange=showKind;
    byId('showLooks').onclick=showLooks;
    byId('showWardrobe').onclick=()=>setMode(true);
    byId('wardrobeLogin').hidden=document.documentElement.dataset.trial!=='signin';
    byId('importWardrobe').onclick=async event=>{
      if(!confirm('Move validated tops from this browser into your signed-in account?'))return;
      event.currentTarget.disabled=true;
      try{for(const item of await GarmentEngine.localItems())await GarmentEngine.importItem(item);await refresh()}
      catch(error){status(error.message)}
      finally{byId('importWardrobe').disabled=false}
    };
    byId('copyTryReport').onclick=async()=>{
      const report=JSON.stringify({userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight],deviceMemory:navigator.deviceMemory,log,timings:GarmentCompiler.metrics},null,2);
      const output=byId('tryReport');output.hidden=false;output.value=report;
      try{await navigator.clipboard.writeText(report);toast('Diagnostics copied')}catch{output.select()}
    };
    byId('scanGarment').onclick=()=>openEditor();
    byId('recoverGarment').onclick=recoverSaved;
    for(const edge of edges)byId('crop'+edge).oninput=updateCrop;
    byId('closeGarment').onclick=closeEditor;
    byId('acceptScan').onclick=()=>finishScan(true);
    byId('rejectScan').onclick=()=>finishScan(false);
    byId('retryPaidScan').onclick=paidRetry;
    byId('checkScanStatus').onclick=()=>restoreScanStatus().catch(error=>message(error.message));
    byId('retryStoredScan').onclick=async()=>{
      if(busy||!scanDraft)return;
      setBusy(true);
      try{
        scanDraft={...scanDraft,kind:byId('garmentKind').value,name:byId('garmentName').value.trim()||scanDraft.name};
        if(scanDraft.savedReview){
          const id=await GarmentEngine.adoptReview(scanDraft.id,scanDraft.name);
          dialog.close();
          try{
            await equip({topId:id,trousers:scanDraft.savedReview.trousers});
          }catch(error){dialog.showModal();throw error}
          resetEditor();
          return;
        }
        if(!(await scanStatus(scanDraft.id)).rawReady)return;
        const result=await checked(await scanRequest('result',scanDraft.id));
        await reviewScanResult(await result.blob());
      }catch(error){message('Failed to fit the saved result. '+error.message)}
      finally{setBusy(false);}
    };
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
    async function sync(){
      if(rendering||document.hidden)return;
      GarmentEngine.invalidate?.();
      await showLook(S.look);
      await refresh();
    }
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',()=>{stopCamera();if(!busy)setBusy(false)});
  }

  return {restore:(outfit,options)=>equip({topId:outfit.topId,bottomId:outfit.bottomId||null,trousers:outfit.trousers||'denim'},null,{commitHistory:false,...options}),trace,composite,afterScan:callback=>{afterScan=callback;queued=null},busy:()=>rendering||busy||Boolean(scanCandidate),init,setCharacter,showLooks,showWardrobe:()=>setMode(true),isOpen:()=>!host.hidden};
})();
