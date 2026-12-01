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

  return {wearable,categories,read,save,remove,toggle,setTrousers};
})();
