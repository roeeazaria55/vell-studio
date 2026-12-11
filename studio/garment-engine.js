'use strict';

/** Local wardrobe storage and the data boundary for a future rendering provider. */
const GarmentEngine=(()=>{
  const categories={
    tops:['Tops','topId'], bottoms:['Bottoms','bottomId'],
    outerwear:['Outerwear','outerwearId'], shoes:['Shoes','shoesId'],
    accessories:['Accessories','accessoryIds']
  };
  function emptyOutfit(characterId){
    return {characterId,topId:null,bottomId:null,outerwearId:null,shoesId:null,accessoryIds:[]};
  }

  let connection;
  function open(){
    if(!connection){
      connection=new Promise((resolve,reject)=>{
        const request=indexedDB.open('vell-wardrobe',1);
        request.onupgradeneeded=()=>{
          const db=request.result;
          db.createObjectStore('garments',{keyPath:'id'});
          db.createObjectStore('outfits',{keyPath:'characterId'});
        };
        request.onerror=()=>reject(request.error);
        request.onblocked=()=>reject(new Error('The wardrobe database is open in another tab.'));
        request.onsuccess=()=>{
          const db=request.result;
          db.onversionchange=()=>{db.close();connection=undefined};
          resolve(db);
        };
      }).catch(error=>{connection=undefined;throw error});
    }
    return connection;
  }

  async function transact(mode,run){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['garments','outfits'],mode);
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error||new Error('The wardrobe change could not be saved.'));
      run(tx.objectStore('garments'),tx.objectStore('outfits'),value=>{result=value});
    });
  }

  function read(characterId){
    return transact('readonly',(garments,outfits,finish)=>{
      const items=garments.getAll(), outfit=outfits.get(characterId);
      outfit.onsuccess=()=>finish({
        items:items.result.sort((a,b)=>b.createdAt-a.createdAt),
        outfit:outfit.result||emptyOutfit(characterId)
      });
    });
  }

  function clearReferences(outfits,id,category){
    const slot=categories[category][1];
    const cursor=outfits.openCursor();
    cursor.onsuccess=()=>{
      const row=cursor.result;
      if(!row)return;
      const outfit=row.value;
      if(category==='accessories'){
        if(outfit.accessoryIds.includes(id)){
          outfit.accessoryIds=outfit.accessoryIds.filter(itemId=>itemId!==id);
          row.update(outfit);
        }
      }else if(outfit[slot]===id){
        outfit[slot]=null;
        row.update(outfit);
      }
      row.continue();
    };
  }

  const usableQuality=quality=>quality==='passed'||quality==='fixture'&&GarmentCompiler.preview();
  function wearable(item,id){
    return item.category==='tops'&&id==='male'&&item.compiled?.characterId===id&&
      usableQuality(item.compiled.quality)&&(item.account||item.compiled.blob instanceof Blob)&&item.compiled.compositionChecked===true;
  }
  async function save({id,name,category,source,compiled}){
    if(category!=='tops'||!usableQuality(compiled?.quality)||compiled.characterId!=='male')throw Error('A processed VELL top is required.');
    const result=await GarmentCompiler.compose(compiled,'denim');
    const frame=await createImageBitmap(result);
    const valid=frame.width===1360&&frame.height===2048;
    frame.close();
    if(!valid)throw Error('The top could not be composed on the character.');
    compiled={...compiled,compositionChecked:true};
    const label=name.trim();
    if(!label||!Object.hasOwn(categories,category))return Promise.reject(new Error('Enter a name and category.'));
    return transact('readwrite',(garments,outfits,finish)=>{
      function write(existing){
        if(!existing&&!source){finish(false);return}
        if(existing&&category!==existing.category)clearReferences(outfits,id,existing.category);
        const savedId=existing?.id||crypto.randomUUID();
        garments.put({
          id:savedId,name:label,category,
          source:source||existing.source,compiled:compiled||(!source&&existing?.category===category?existing.compiled:null),updatedAt:Date.now(),createdAt:existing?.createdAt||Date.now()
        });
        finish(savedId);
      }
      if(!id){write();return}
      const request=garments.get(id);
      request.onsuccess=()=>request.result?write(request.result):finish(false);
    });
  }

  function remove(id){
    return transact('readwrite',(garments,outfits)=>{
      const request=garments.get(id);
      request.onsuccess=()=>{
        if(!request.result)return;
        clearReferences(outfits,id,request.result.category);
        garments.delete(id);
      };
    });
  }

  function toggle(characterId,id){
    return transact('readwrite',(garments,outfits)=>{
      const item=garments.get(id), saved=outfits.get(characterId);
      saved.onsuccess=()=>{
        if(!item.result)return;
        const {category}=item.result;
        const outfit=saved.result||emptyOutfit(characterId);
        const slot=categories[category][1];
        if(category==='accessories'){
          outfit[slot]=outfit[slot].includes(id)?outfit[slot].filter(itemId=>itemId!==id):[...outfit[slot],id];
        }else{
          outfit[slot]=outfit[slot]===id?null:id;
        }
        outfits.put(outfit);
      };
    });
  }

  function setTrousers(characterId,trousers){
    return transact('readwrite',(_garments,outfits)=>{
      const request=outfits.get(characterId);
      request.onsuccess=()=>outfits.put({...request.result||emptyOutfit(characterId),trousers});
    });
  }

  const hosted=Boolean(document.documentElement.dataset.trial);
  async function api(query='',options={}){
    const response=await fetch('/api/wardrobe'+query,{...options,cache:'no-store'});
    if(!response.ok){
      const body=await response.json().catch(()=>null);
      throw Object.assign(Error(body?.error||'Wardrobe request failed ('+response.status+')'),{status:response.status});
    }
    return response;
  }
  let cache;
  function cacheDB(){
    return cache||=new Promise((resolve,reject)=>{
      const req=indexedDB.open('vell-personal-cache',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('assets');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  const pendingAssets=new Map();
  let cacheOwner;
  function switchCacheOwner(account){
    if(cacheOwner===account)return;
    cacheOwner=account;
    pendingAssets.clear();
    cacheDB().then(db=>{
      const cursor=db.transaction('assets','readwrite').objectStore('assets').openCursor();
      cursor.onsuccess=()=>{
        const entry=cursor.result;
        if(!entry)return;
        if(entry.key[0]!==cacheOwner)entry.delete();
        entry.continue();
      };
    }).catch(()=>{});
  }
  function asset(item,part){
    const key=JSON.stringify(assetKey(item,part));
    if(!pendingAssets.has(key)){
      const pending=cached(item,part).finally(()=>{if(pendingAssets.get(key)===pending)pendingAssets.delete(key)});
      pendingAssets.set(key,pending);
    }
    return pendingAssets.get(key);
  }
  function assetKey({account,id,compiled},part){
    const path=typeof part==='string'?[part]:['fit',part.rigId,part.engineVersion];
    const generation=compiled?.storageGeneration;
    return generation?[account,id,...path,generation]:[account,id,...path];
  }
  async function cached(item,part){
    const {account,id}=item;
    const key=assetKey(item,part),db=await cacheDB().catch(()=>null);
    const hit=db&&await new Promise(resolve=>{
      const r=db.transaction('assets').objectStore('assets').get(key);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);
    });
    if(!account||account!==cacheOwner)throw Error('The wardrobe account changed');
    if(hit)return hit;
    const query=typeof part==='string'?{part}:{part:'fit',...part};
    if(item.compiled?.storageGeneration)query.generation=item.compiled.storageGeneration;
    const blob=await (await api('?'+new URLSearchParams({id,...query}))).blob();
    if(!account||account!==cacheOwner)throw Error('The wardrobe account changed');
    if(db)db.transaction('assets','readwrite').objectStore('assets').put(blob,key);
    return blob;
  }
  let manifest,pendingManifest,fetchedAt=-Infinity,sessionGeneration=0;
  async function cloudRead(characterId){
    if(document.documentElement.dataset.trial==='signin'){
      sessionGeneration++;
      pendingManifest=null;
      manifest=null;
      fetchedAt=-Infinity;
      switchCacheOwner(null);
      return {items:[],outfit:emptyOutfit(characterId)};
    }
    const generation=sessionGeneration;
    const started=performance.now();
    if(!pendingManifest&&(!manifest||performance.now()-fetchedAt>2500)){
      pendingManifest=api().then(response=>response.json()).then(data=>{
        if(generation!==sessionGeneration)throw Error('The wardrobe session changed');
        switchCacheOwner(data.account);
        manifest=data;fetchedAt=performance.now();return data;
      }).catch(error=>{if(generation===sessionGeneration&&(error.status===401||error.status===403)){manifest=null;switchCacheOwner(null)};throw error}).finally(()=>{if(generation===sessionGeneration)pendingManifest=null});
    }
    let data;
    try{data=pendingManifest?await pendingManifest:manifest}
    catch(error){if(generation!==sessionGeneration||!manifest)throw error;data=manifest;Wardrobe.trace('Sync failed · '+error.message)}
    GarmentCompiler.mark('wardrobe manifest',started);
    const items=data.items.map(row=>{
      const cut=row.kind==='sweatshirt'?{y:253,left:121,right:235,hand:319}:{y:254,left:122,right:233,hand:319};
      return {...row,account:data.account,displayCategory:row.metadata.displayCategory||'tops',category:'tops',updatedAt:row.created,compiled:{...row.metadata,kind:row.kind,characterId:'male',rig:'vell-male-athletic-v1',quality:'passed',compositionChecked:true,garmentOnly:row.metadata.registration?.fitMethod==='fabric-v1',upperPlate:row.metadata.registration?.fitMethod!=='fabric-v1',cut}};
    });
    return {items,selection:data.selection,library:data.library,account:data.account,outfit:{...emptyOutfit(characterId),...(characterId==='male'?data.outfit:{})}};
  }
  async function cloudSave({name,source,compiled}){
    if(compiled?.quality!=='passed'||compiled.characterId!=='male')throw Error('A processed top is required');
    const frame=await createImageBitmap(await GarmentCompiler.compose(compiled,'denim'));
    const valid=frame.width===1360&&frame.height===2048;frame.close();
    if(!valid)throw Error('Composition check failed');
    const form=new FormData();
    for(const [key,value] of Object.entries({name,metadata:JSON.stringify({anchors:compiled.anchors,occlusion:compiled.occlusion,registration:compiled.registration}),kind:compiled.kind,source,processed:compiled.processed,layer:compiled.blob}))form.set(key,value);
    const result=await (await api('',{method:'POST',body:form})).json();
    fetchedAt=-Infinity;
    return result.id;
  }
  async function adoptReview(caseId,name){
    const response=await api('?action=adopt-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseId,name})});
    const result=await response.json();
    fetchedAt=-Infinity;
    return result.id;
  }
  async function appendLook(look){
    const response=await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appendLook:look})});
    const {library}=await response.json();
    fetchedAt=-Infinity;
    return library;
  }
  async function changeOutfit(patch){
    await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});
    if(manifest){
      if(patch.selection)manifest.selection=patch.selection;
      else if(patch.library)manifest.library=patch.library;
      else Object.assign(manifest.outfit,patch);
    }
  }
  function fitSlot(item,rigId,engineVersion){
    if(!item?.account||item.account!==cacheOwner)throw Error('Reload the wardrobe from the current account');
    return {rigId,engineVersion};
  }
  async function editDetails(item,name,displayCategory){
    name=name.trim();
    if(!name||name.length>80||!Object.hasOwn(categories,displayCategory))throw Error('Choose a category and a name of up to 80 characters.');
    if(hosted){
      if(!item.account||item.account!==cacheOwner)throw Error('Reload your wardrobe.');
      try{
        await api('?id='+encodeURIComponent(item.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,displayCategory})});
      }catch(error){
        if(error.status)throw error;
        // A missing response can follow a successful write. Verify from the server, bypassing the manifest cache.
        const current=await api().then(response=>response.json()).catch(()=>null);
        if(!current)throw Error('Save unconfirmed. Reconnect and try again.');
        if(current.account!==item.account)throw Error('Reload your wardrobe.');
        const saved=current.items.find(row=>row.id===item.id);
        if(saved?.name!==name||(saved.metadata.displayCategory||'tops')!==displayCategory)
          throw Error('Changes not saved. Select Save details to retry.');
      }
      fetchedAt=-Infinity;
      return;
    }
    const updated=await transact('readwrite',(garments,outfits,finish)=>{
      const request=garments.get(item.id);
      request.onsuccess=()=>{
        if(!request.result)return;
        garments.put({...request.result,name,displayCategory});
        finish(true);
      };
    });
    if(!updated)throw Error('Item unavailable');
  }
  if(hosted)return {editDetails,fit:(item,rigId,engineVersion)=>asset(item,fitSlot(item,rigId,engineVersion)),appendLook,adoptReview,saveOutfit:changeOutfit,studio:changeOutfit,layer:async item=>({...item.compiled,blob:await asset(item,"layer")}),wearable,categories,read:cloudRead,save:cloudSave,remove:async id=>{await api('?id='+encodeURIComponent(id),{method:'DELETE'});fetchedAt=-Infinity;},invalidate:()=>{fetchedAt=-Infinity},
    setTop:(_character,id)=>changeOutfit({topId:id}),setTrousers:(_character,trousers)=>changeOutfit({trousers}),
    localItems:async()=>(await read('male')).items.filter(item=>item.compiled?.quality==='passed'),
    importItem:async item=>{await cloudSave(item);await remove(item.id)}};
  async function setTop(characterId,id){
    await transact('readwrite',(_garments,outfits)=>{
      const req=outfits.get(characterId);req.onsuccess=()=>outfits.put({...req.result||emptyOutfit(characterId),topId:id});
    });
  }
  return {editDetails,wearable,categories,read,save,remove,toggle,setTop,setTrousers};
})();
