export async function personalWardrobe(request,env,identity){
  const reply=(status,data)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!identity)return reply(401,{error:"Sign in to open your personal wardrobe"});
  const url=new URL(request.url);
  if(request.method!=="GET"&&request.headers.get("Origin")!==url.origin)return reply(403,{error:"Origin denied"});
  const owner=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity))),b=>b.toString(16).padStart(2,"0")).join("");
  const id=url.searchParams.get("id"), part=url.searchParams.get("part");
  const sql=(query,...params)=>env.DB.prepare(query).bind(...params);
  if(id&&!/^[a-f0-9-]{36}$/.test(id))return reply(400,{error:"Invalid item"});
  const ready="COALESCE(json_extract(metadata,'$.storageState'),'ready')='ready'";
  const key=(id,part)=>'wardrobe/'+owner+'/'+id+'/'+part;
  const imageParts=["source","processed","layer"];
  const trouserPresets=["denim","night","street"];
  const outfitSlots={topId:{column:"top",kinds:["shirt","tank","sweatshirt"]},bottomId:{column:"bottom",kinds:["trousers"]}};
  const fitPart="fits/female-regular-v1/mesh-v1.png";
  const storedKey=(id,metadata,part)=>key(id,metadata.storageGeneration?"uploads/"+metadata.storageGeneration+"/"+part:part);
  if(request.method==="GET"&&!id){
    const [items,{results:[outfit]},{results:[studio]}]=await env.DB.batch([
      sql("SELECT id,name,kind,created,metadata FROM wardrobe_items WHERE owner=? AND "+ready+" ORDER BY created DESC",owner),
      sql("SELECT top AS topId,bottom AS bottomId,trousers FROM wardrobe_outfits WHERE owner=?",owner),
      sql("SELECT selection,library FROM wardrobe_studio WHERE owner=?",owner)
    ]);
    return reply(200,{selection:JSON.parse(studio?.selection||"null"),library:JSON.parse(studio?.library||"[]"),account:owner,items:items.results.map(row=>({...row,metadata:JSON.parse(row.metadata)})),outfit:outfit||{topId:null,bottomId:null,trousers:null}});
  }
  if(id&&!part&&request.method==="PATCH"){
    const input=await request.json().catch(()=>null);
    const name=typeof input?.name==="string"?input.name.trim():"";
    const category=input?.displayCategory;
    if(!name||name.length>80||!["tops","bottoms","outerwear","shoes","accessories"].includes(category))return reply(400,{error:"Invalid wardrobe details"});
    const changed=await sql("UPDATE wardrobe_items SET name=?,metadata=json_set(metadata,'$.displayCategory',?) WHERE owner=? AND id=? AND "+ready+" RETURNING id",name,category,owner,id).first();
    return changed?reply(200,{id:changed.id}):reply(404,{error:"Item unavailable"});
  }
  if(id){
    const row=await sql("SELECT id,metadata FROM wardrobe_items WHERE owner=? AND id=?",owner,id).first();
    if(!row)return reply(404,{error:"Item unavailable"});
    const metadata=JSON.parse(row.metadata);
    const expectedGeneration=url.searchParams.get("generation");
    if(request.method==="GET"&&expectedGeneration&&expectedGeneration!==metadata.storageGeneration)
      return reply(404,{error:"Item changed. Refresh the wardrobe."});
    if(request.method==="GET"&&part==="fit"){
      if(url.searchParams.get("rigId")!=="female-regular-v1"||url.searchParams.get("engineVersion")!=="mesh-v1")return reply(400,{error:"Unsupported fit slot"});
      if((metadata.storageState||"ready")!=="ready")return reply(404,{error:"Item unavailable"});
      const fit=await env.BUCKET.get(storedKey(id,metadata,fitPart));
      return fit?new Response(fit.body,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}}):reply(404,{error:"Fit unavailable"});
    }
    if(request.method==="GET"&&imageParts.includes(part)){
      if((metadata.storageState||"ready")!=="ready")return reply(404,{error:"Item unavailable"});
      const reference=metadata.reviewAssets?.[part];
      const ownPrefix="quality/"+encodeURIComponent(identity)+"/";
      if(reference&&(!reference.startsWith(ownPrefix)||!/^[a-f0-9]{64}\/(original|result|layer\/[a-f0-9]{64})$/.test(reference.slice(ownPrefix.length))))return reply(404,{error:"Image missing"});
      const storagePart=part==="processed"&&metadata.processedIsSource===true?"source":part;
      const obj=await env.BUCKET.get(reference||storedKey(id,metadata,storagePart));
      if(!obj)return reply(404,{error:"Image missing"});
      return new Response(obj.body,{headers:{"Content-Type":obj.httpMetadata?.contentType||"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    if(request.method==="DELETE"&&!part){
      const deleting=await sql(`UPDATE wardrobe_items SET metadata=json_set(metadata,'$.storageState','deleting',
        '$.deletionToken',COALESCE(json_extract(metadata,'$.deletionToken'),?))
        WHERE owner=? AND id=? AND json_extract(metadata,'$.storageGeneration') IS ?
        AND (`+ready+` OR json_extract(metadata,'$.storageState')='deleting') RETURNING metadata`,
      crypto.randomUUID(),owner,id,metadata.storageGeneration||null).first();
      if(!deleting)return reply(409,{error:"Item changed. Refresh the wardrobe and retry."});
      const {deletionToken}=JSON.parse(deleting.metadata);
      const deletingItem="owner=? AND id=? AND json_extract(metadata,'$.deletionToken')=?";
      await sql(`UPDATE wardrobe_outfits SET top=CASE WHEN top=? THEN NULL ELSE top END,
        bottom=CASE WHEN bottom=? THEN NULL ELSE bottom END
        WHERE owner=? AND (top=? OR bottom=?) AND EXISTS(SELECT 1 FROM wardrobe_items WHERE `+deletingItem+")",
      id,id,owner,id,id,owner,id,deletionToken).run();
      try{
        await env.BUCKET.delete([...imageParts,fitPart].map(part=>storedKey(id,metadata,part)));
      }catch{
        return reply(503,{error:"Deletion incomplete. Retry to finish deleting."});
      }
      await sql("DELETE FROM wardrobe_items WHERE "+deletingItem,owner,id,deletionToken).run();
      return reply(200,{deleted:true});
    }
  }
  if(request.method==="PATCH"&&!id){
    const input=await request.json().catch(()=>null);
    if(!input||typeof input!=="object"||Array.isArray(input))return reply(400,{error:"Invalid wardrobe update"});
    if(Object.hasOwn(input,"appendLook")){
      const look=input.appendLook;
      if(!look||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(look.savedLookId)||!["male","female"].includes(look.characterId)||
        !Number.isInteger(look.look)||look.look<0||look.look>7)return reply(400,{error:"Invalid saved look"});
      const value=JSON.stringify(look);
      if(value.length+2>350000)return reply(400,{error:"Library is full"});
      const updated=await sql(`INSERT INTO wardrobe_studio(owner,library) VALUES (?,json_array(json(?)))
        ON CONFLICT(owner) DO UPDATE SET library=json_insert(COALESCE(library,'[]'),'$[#]',json(?))
        WHERE json_array_length(COALESCE(library,'[]'))<20
          AND length(json_insert(COALESCE(library,'[]'),'$[#]',json(?)))<=350000
          AND NOT EXISTS (SELECT 1 FROM json_each(library) WHERE json_extract(value,'$.savedLookId')=?)
        RETURNING library`,owner,value,value,value,look.savedLookId).first();
      const row=updated||await sql("SELECT library FROM wardrobe_studio WHERE owner=?",owner).first();
      const library=JSON.parse(row?.library||"[]");
      if(!updated&&!library.some(saved=>saved?.savedLookId===look.savedLookId))return reply(400,{error:"Library is full"});
      return reply(200,{library});
    }
    const selection=input.selection,library=input.library;
    if(selection!=null&&(!["catalog","wardrobe"].includes(selection.source)||!["male","female"].includes(selection.characterId)||!Number.isInteger(selection.look)||selection.look<0||selection.look>7||
      (Object.hasOwn(selection,"build")&&!["Slim","Regular","Athletic","Broad"].includes(selection.build))||
      (Object.hasOwn(selection,"height")&&(!Number.isInteger(selection.height)||selection.height<150||selection.height>200))))return reply(400,{error:"Invalid selection"});
    if(library!=null&&(!Array.isArray(library)||library.length>20||JSON.stringify(library).length>350000))return reply(400,{error:"Library is full"});
    const selectionJson=selection?JSON.stringify(Object.fromEntries(
      ["source","characterId","look","build","height"].filter(key=>Object.hasOwn(selection,key)).map(key=>[key,selection[key]])
    )):null;
    const patchSlots=Object.entries(outfitSlots).filter(([slot])=>Object.hasOwn(input,slot));
    const hasTrousers=Object.hasOwn(input,"trousers");
    if(hasTrousers&&!trouserPresets.includes(input.trousers))return reply(400,{error:"Invalid trousers"});
    const validItems=[],validArgs=[];
    for(const [slot,{kinds}] of patchSlots){
      const value=input[slot];
      if(value===null)continue;
      if(typeof value!=="string"||!/^[a-f0-9-]{36}$/.test(value))return reply(400,{error:"Invalid garment"});
      validItems.push("EXISTS(SELECT 1 FROM wardrobe_items WHERE owner=? AND id=? AND kind IN ("+kinds.map(()=>"?").join(",")+") AND "+ready+")");
      validArgs.push(owner,value,...kinds);
    }
    const guard=validItems.join(" AND ")||"1";
    const columns=patchSlots.map(([,slot])=>slot.column), values=patchSlots.map(([slot])=>input[slot]);
    if(hasTrousers){columns.push("trousers");values.push(input.trousers)}
    const outfitStatement=columns.length?sql(`INSERT INTO wardrobe_outfits(owner,${columns.join(",")})
      SELECT ?,${columns.map(()=>"?").join(",")} WHERE ${guard}
      ON CONFLICT(owner) DO UPDATE SET ${columns.map(column=>column+"=excluded."+column).join(",")} RETURNING owner`,
    owner,...values,...validArgs):null;
    const studioStatement=Object.hasOwn(input,"selection")||Object.hasOwn(input,"library")?sql(`INSERT INTO wardrobe_studio(owner,selection,library)
      SELECT ?,?,? WHERE ${guard}
      ON CONFLICT(owner) DO UPDATE SET selection=COALESCE(excluded.selection,selection),library=COALESCE(excluded.library,library)`,
    owner,selectionJson,library?JSON.stringify(library):null,...validArgs):null;
    if(outfitStatement&&studioStatement){
      const [outfitResult]=await env.DB.batch([outfitStatement,studioStatement]);
      if(!outfitResult.results.length)return reply(404,{error:"Item unavailable"});
    }else if(outfitStatement){
      if(!await outfitStatement.first())return reply(404,{error:"Item unavailable"});
    }else if(studioStatement)await studioStatement.run();
    else return reply(400,{error:"Invalid outfit"});
    return reply(200,{saved:true});
  }
  if(request.method==="POST"&&!id&&url.searchParams.get("action")==="adopt-review"){
    const data=await request.json().catch(()=>null);
    if(!data||!/^[a-f0-9]{64}$/.test(data.caseId)||typeof data.name!=="string"||!data.name.trim()||data.name.length>80)return reply(400,{error:"Invalid review or name"});
    const trial=await sql("SELECT * FROM quality_experiment WHERE owner=? AND id=?",identity,data.caseId).first();
    const review=JSON.parse(trial?.review_json||"null");
    if(review?.decision!=="passed"||!/^[a-f0-9]{64}$/.test(review.layerDigest||""))return reply(409,{error:"A verified fitted layer is required"});
    let source=trial;
    const seen=new Set();
    while(source.retry_of){
      if(seen.has(source.id))return reply(409,{error:"Invalid review history"});
      seen.add(source.id);
      source=await sql("SELECT id,retry_of FROM quality_experiment WHERE owner=? AND id=?",identity,source.retry_of).first();
      if(!source)return reply(409,{error:"Original review source unavailable"});
    }
    const prefix=id=>"quality/"+encodeURIComponent(identity)+"/"+id+"/";
    const reviewAssets={source:prefix(source.id)+"original",processed:prefix(trial.id)+"result",layer:prefix(trial.id)+"layer/"+review.layerDigest};
    if((await Promise.all(Object.values(reviewAssets).map(k=>env.BUCKET.head(k)))).some(item=>!item))return reply(409,{error:"Review images are missing"});
    const profile=trial.corrected_profile||trial.profile;
    const kind={tee:"shirt",jersey:"shirt",polo:"shirt",tank:"tank",hoodie:"sweatshirt"}[profile];
    if(!kind||(review.kind&&review.kind!==kind))return reply(400,{error:"Unsupported reviewed garment"});
    const hex=review.layerDigest.slice(0,32);
    const newId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
    const existing=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND "+ready+" AND (id=? OR json_extract(metadata,'$.layerDigest')=?)",owner,newId,hex).first();
    if(existing)return reply(200,{id:existing.id});
    const metadata={storageState:"ready",storageGeneration:crypto.randomUUID(),layerDigest:hex,reviewAssets,registration:review.registration};
    await sql("INSERT OR IGNORE INTO wardrobe_items VALUES (?,?,?,?,?,?)",owner,newId,data.name.trim(),kind,Date.now(),JSON.stringify(metadata)).run();
    const item=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND id=? AND "+ready,owner,newId).first();
    return item?reply(201,{id:item.id}):reply(409,{error:"A previous save still needs attention"});
  }
  if(request.method==="POST"&&!id){
    const length=Number(request.headers.get("content-length"));
    if(!length||length>25*1024*1024)return reply(413,{error:"Images exceed the wardrobe limit"});
    const data=await request.formData(), name=data.get("name"),kind=data.get("kind");
    if(typeof name!=="string"||!name.trim()||name.length>80||!["shirt","tank","sweatshirt","trousers"].includes(kind))return reply(400,{error:"Invalid garment"});
    const metadata=data.get("metadata")||"{}";
    if(typeof metadata!=="string"||metadata.length>8000)return reply(400,{error:"Invalid garment metadata"});
    let suppliedMetadata;
    try{
      suppliedMetadata=JSON.parse(metadata);
      if(!suppliedMetadata||typeof suppliedMetadata!=="object"||Array.isArray(suppliedMetadata))throw Error();
    }catch{return reply(400,{error:"Invalid garment metadata"})}
    delete suppliedMetadata.reviewAssets;
    delete suppliedMetadata.deletionToken;
    delete suppliedMetadata.processedIsSource;
    const localCutout=kind==="trousers"||(kind==="shirt"&&suppliedMetadata.registration?.fitMethod==="fabric-v1");
    const processedIsSource=localCutout&&!data.has("processed");
    const uploadParts=processedIsSource?["source","layer"]:imageParts;
    for(const p of uploadParts){
      const file=data.get(p);
      if(!(file instanceof File)||!file.size||!["image/png","image/webp","image/jpeg"].includes(file.type))return reply(400,{error:"Unsupported garment image"});
    }
    const header=new DataView(await data.get("layer").slice(0,26).arrayBuffer());
    if(header.byteLength<26||header.getUint32(0)!==0x89504e47||header.getUint32(16)!==1360||header.getUint32(20)!==2048||header.getUint8(25)!==6)return reply(400,{error:"A registered RGBA layer is required"});
    const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",await data.get("layer").arrayBuffer()));
    const hex=Array.from(hash.slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
    const newId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
    const prior=await sql("SELECT metadata FROM wardrobe_items WHERE owner=? AND id=?",owner,newId).first();
    const storageState=prior&&JSON.parse(prior.metadata).storageState;
    if(prior&&(!storageState||storageState==="ready"))return reply(200,{id:newId});
    if(storageState==="deleting")return reply(409,{error:"Finish deleting this garment before uploading it again"});
    // Recognize cloud items saved before content-derived IDs were introduced.
    const previous=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND "+ready+" AND json_extract(metadata,'$.layerDigest') IS NULL",owner).all();
    for(const row of previous.results){
      const stored=await env.BUCKET.get(key(row.id,'layer'));
      if(!stored)continue;
      const bytes=await new Response(stored.body).arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
      const legacy=await sql("UPDATE wardrobe_items SET metadata=json_set(metadata,'$.layerDigest',?) WHERE owner=? AND id=? AND "+ready+" RETURNING id",digest,owner,row.id).first();
      if(legacy&&digest===hex)return reply(200,{id:row.id});
    }
    const existing=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND " + ready + " AND json_extract(metadata,'$.layerDigest')=?",owner,hex).first();
    if(existing)return reply(200,{id:existing.id});
    // Concurrent submissions must never overwrite pieces of another submission.
    const assets={...suppliedMetadata,layerDigest:hex,storageGeneration:crypto.randomUUID(),storageState:"ready"};
    if(processedIsSource)assets.processedIsSource=true;
    const objectKeys=uploadParts.map(part=>storedKey(newId,assets,part));
    const discard=()=>env.BUCKET.delete(objectKeys).catch(()=>{});
    const uploads=await Promise.allSettled(uploadParts.map(async(part,index)=>{
      const file=data.get(part);
      return env.BUCKET.put(objectKeys[index],file.stream(),{httpMetadata:{contentType:file.type}});
    }));
    if(uploads.some(result=>result.status==="rejected"||!result.value)){
      await discard();
      return reply(503,{error:"Upload incomplete. Retry to finish saving."});
    }
    const saved=await sql(`INSERT INTO wardrobe_items VALUES (?,?,?,?,?,?)
      ON CONFLICT(owner,id) DO UPDATE SET name=excluded.name,kind=excluded.kind,metadata=excluded.metadata
      WHERE json_extract(wardrobe_items.metadata,'$.storageState')='pending' RETURNING id`,
    owner,newId,name.trim(),kind,Date.now(),JSON.stringify(assets)).first();
    if(saved)return reply(201,{id:saved.id});
    await discard();
    const winner=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND id=? AND "+ready,owner,newId).first();
    return winner?reply(200,{id:winner.id}):reply(409,{error:"Item changed. Refresh the wardrobe and retry."});
  }
  return reply(405,{error:"Unsupported wardrobe request"});
}
