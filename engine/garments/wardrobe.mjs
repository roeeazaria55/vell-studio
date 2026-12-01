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
  if(request.method==="GET"&&!id){
    const [items,outfit,studio]=await Promise.all([sql("SELECT id,name,kind,created,metadata FROM wardrobe_items WHERE owner=? AND "+ready+" ORDER BY created DESC",owner).all(),sql("SELECT top AS topId,trousers FROM wardrobe_outfits WHERE owner=?",owner).first(),sql("SELECT selection,library FROM wardrobe_studio WHERE owner=?",owner).first()]);
    return reply(200,{selection:JSON.parse(studio?.selection||"null"),library:JSON.parse(studio?.library||"[]"),account:owner,items:items.results.map(row=>({...row,metadata:JSON.parse(row.metadata)})),outfit:outfit||{topId:null,trousers:null}});
  }
  if(id){
    const row=await sql("SELECT id,metadata FROM wardrobe_items WHERE owner=? AND id=?",owner,id).first();
    if(!row)return reply(404,{error:"Item unavailable"});
    if(request.method==="GET"&&["source","processed","layer"].includes(part)){
      if((JSON.parse(row.metadata).storageState||"ready")!=="ready")return reply(404,{error:"Item unavailable"});
      const obj=await env.BUCKET.get(key(id,part));
      if(!obj)return reply(404,{error:"Image missing"});
      return new Response(obj.body,{headers:{"Content-Type":obj.httpMetadata?.contentType||"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    if(request.method==="DELETE"){
      await env.DB.batch([sql("UPDATE wardrobe_outfits SET top=NULL WHERE owner=? AND top=?",owner,id),sql("UPDATE wardrobe_items SET metadata=json_set(metadata,'$.storageState','deleting') WHERE owner=? AND id=?",owner,id)]);
      await env.BUCKET.delete(["source","processed","layer"].map(p=>key(id,p)));
      await sql("DELETE FROM wardrobe_items WHERE owner=? AND id=?",owner,id).run();
      return reply(200,{deleted:true});
    }
  }
  if(request.method==="PATCH"&&!id){
    const input=await request.json();
    if(Object.hasOwn(input,"selection")||Object.hasOwn(input,"library")){
      const selection=input.selection, library=input.library;
      if(selection&&(!["catalog","wardrobe"].includes(selection.source)||!["male","female"].includes(selection.characterId)||!Number.isInteger(selection.look)||selection.look<0||selection.look>7))return reply(400,{error:"Invalid selection"});
      if(library&&(!Array.isArray(library)||library.length>20||JSON.stringify(library).length>350000))return reply(400,{error:"Library is full"});
      await sql("INSERT INTO wardrobe_studio VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET selection=COALESCE(excluded.selection,selection),library=COALESCE(excluded.library,library)",owner,selection?JSON.stringify(selection):null,library?JSON.stringify(library):null).run();
      return reply(200,{saved:true});
    }
    if(Object.hasOwn(input,"topId")){
      if(Object.hasOwn(input,"trousers")&&!["denim","night","street"].includes(input.trousers))return reply(400,{error:"Invalid trousers"});
      if(input.topId!==null&&typeof input.topId!=="string")return reply(400,{error:"Invalid top"});
      const updated=await sql("INSERT INTO wardrobe_outfits(owner,top,trousers) SELECT ?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM wardrobe_items WHERE owner=? AND id=? AND "+ready+") ON CONFLICT(owner) DO UPDATE SET top=excluded.top,trousers=COALESCE(excluded.trousers,trousers) RETURNING owner",owner,input.topId,input.trousers||null,input.topId,owner,input.topId).first();
      if(!updated)return reply(404,{error:"Item unavailable"});
    }else if(["denim","night","street"].includes(input.trousers)){
      await sql("INSERT INTO wardrobe_outfits(owner,trousers) VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET trousers=excluded.trousers",owner,input.trousers).run();
    }else return reply(400,{error:"Invalid outfit"});
    return reply(200,{saved:true});
  }
  if(request.method==="POST"&&!id){
    const length=Number(request.headers.get("content-length"));
    if(!length||length>25*1024*1024)return reply(413,{error:"Images exceed the wardrobe limit"});
    const data=await request.formData(), name=data.get("name"),kind=data.get("kind");
    if(typeof name!=="string"||!name.trim()||name.length>80||!["shirt","tank","sweatshirt"].includes(kind))return reply(400,{error:"Invalid garment"});
    const metadata=data.get("metadata")||"{}";
    if(typeof metadata!=="string"||metadata.length>8000)return reply(400,{error:"Invalid garment metadata"});
    try{if(!JSON.parse(metadata)||typeof JSON.parse(metadata)!=="object")throw Error()}catch{return reply(400,{error:"Invalid garment metadata"})}
    const parts=["source","processed","layer"];
    for(const p of parts){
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
    const previous=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND json_extract(metadata,'$.layerDigest') IS NULL",owner).all();
    for(const row of previous.results){
      const stored=await env.BUCKET.get(key(row.id,'layer'));
      if(!stored)continue;
      const bytes=await new Response(stored.body).arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
      await sql("UPDATE wardrobe_items SET metadata=json_set(metadata,'$.layerDigest',?) WHERE owner=? AND id=?",digest,owner,row.id).run();
      if(digest===hex)return reply(200,{id:row.id});
    }
    const existing=await sql("SELECT id FROM wardrobe_items WHERE owner=? AND " + ready + " AND json_extract(metadata,'$.layerDigest')=?",owner,hex).first();
    if(existing)return reply(200,{id:existing.id});
    const created=Date.now();
    await sql("INSERT OR IGNORE INTO wardrobe_items VALUES (?,?,?,?,?,?)",owner,newId,name.trim(),kind,created,JSON.stringify({...JSON.parse(metadata),layerDigest:hex,storageState:"pending"})).run();
    for(const p of parts){
      const f=data.get(p);
      await env.BUCKET.put(key(newId,p),f.stream(),{httpMetadata:{contentType:f.type}});
    }
    for(const p of parts){
      const stored=env.BUCKET.head?await env.BUCKET.head(key(newId,p)):await env.BUCKET.get(key(newId,p));
      if(!stored)return reply(503,{error:"Upload incomplete. Retry to finish saving."});
    }
    await sql("UPDATE wardrobe_items SET metadata=json_set(metadata,'$.storageState','ready') WHERE owner=? AND id=? AND json_extract(metadata,'$.storageState')='pending'",owner,newId).run();
    return reply(201,{id:newId});
  }
  return reply(405,{error:"Unsupported wardrobe request"});
}
