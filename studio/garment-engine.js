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

  function wearable(item,id){
    return item.category==='tops'&&id==='male'&&item.compiled?.characterId===id&&
      item.compiled.quality==='passed'&&item.compiled.blob instanceof Blob&&item.compiled.compositionChecked===true;
  }
  async function save({id,name,category,source,compiled}){
    if(category!=='tops'||compiled?.quality!=='passed'||compiled.characterId!=='male')throw Error('A processed VELL top is required.');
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
      throw Error(body?.error||'Wardrobe request failed ('+response.status+')');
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
  async function cached(account,id,part){
    const key=[account,id,part],db=await cacheDB().catch(()=>null);
    const hit=db&&await new Promise(resolve=>{
      const r=db.transaction('assets').objectStore('assets').get(key);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);
    });
    if(hit)return hit;
    const blob=await (await api('?id='+encodeURIComponent(id)+'&part='+part)).blob();
    if(db)db.transaction('assets','readwrite').objectStore('assets').put(blob,key);
    return blob;
  }
  async function cloudRead(characterId){
    if(document.documentElement.dataset.trial==='signin')return {items:[],outfit:emptyOutfit(characterId)};
    const manifest=await (await api()).json();
    const items=await Promise.all(manifest.items.map(async row=>{
      const [source,processed,blob]=await Promise.all(['source','processed','layer'].map(p=>cached(manifest.account,row.id,p)));
      const cut=row.kind==='sweatshirt'?{y:253,left:121,right:235,hand:319}:{y:254,left:122,right:233,hand:319};
      return {...row,source,category:'tops',updatedAt:row.created,compiled:{anchors:row.metadata?.anchors,registration:row.metadata?.registration,occlusion:row.metadata?.occlusion,kind:row.kind,characterId:'male',rig:'vell-male-athletic-v1',quality:'passed',compositionChecked:true,upperPlate:true,cut,processed,blob}};
    }));
    return {items,outfit:{...emptyOutfit(characterId),...(characterId==='male'?manifest.outfit:{})}};
  }
  async function cloudSave({name,source,compiled}){
    if(compiled?.quality!=='passed'||compiled.characterId!=='male')throw Error('A processed top is required');
    const frame=await createImageBitmap(await GarmentCompiler.compose(compiled,'denim'));
    const valid=frame.width===1360&&frame.height===2048;frame.close();
    if(!valid)throw Error('Composition check failed');
    const form=new FormData();
    for(const [key,value] of Object.entries({name,metadata:JSON.stringify({anchors:compiled.anchors,occlusion:compiled.occlusion,registration:compiled.registration}),kind:compiled.kind,source,processed:compiled.processed,layer:compiled.blob}))form.set(key,value);
    return (await (await api('',{method:'POST',body:form})).json()).id;
  }
  async function changeOutfit(patch){
    await api('',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});
  }
  if(hosted)return {wearable,categories,read:cloudRead,save:cloudSave,remove:id=>api('?id='+encodeURIComponent(id),{method:'DELETE'}),
    setTop:(_character,id)=>changeOutfit({topId:id}),setTrousers:(_character,trousers)=>changeOutfit({trousers}),
    localItems:async()=>(await read('male')).items.filter(item=>item.compiled?.quality==='passed'),
    importItem:async item=>{await cloudSave(item);await remove(item.id)}};
  async function setTop(characterId,id){
    await transact('readwrite',(_garments,outfits)=>{
      const req=outfits.get(characterId);req.onsuccess=()=>outfits.put({...req.result||emptyOutfit(characterId),topId:id});
    });
  }
  return {wearable,categories,read,save,remove,toggle,setTop,setTrousers};
})();
