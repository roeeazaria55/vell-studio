'use strict';

const QualityBundle=(()=>{
  const encoder=new TextEncoder();
  const crcTable=Uint32Array.from({length:256},(_,index)=>{
    let value=index;
    for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
    return value>>>0;
  });
  function crc32(bytes){
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    return (crc^0xffffffff)>>>0;
  }

  // Stored ZIP entries preserve the original image bytes and avoid recompressing PNG/JPEG.
  async function archive(entries){
    const contents=[],directory=[];
    let offset=0,directorySize=0;
    for(const {name,blob} of entries){
      if(!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(name))throw Error('Invalid evidence filename.');
      const filename=encoder.encode(name),body=new Uint8Array(await blob.arrayBuffer());
      const checksum=crc32(body);
      const local=new DataView(new ArrayBuffer(30));
      local.setUint32(0,0x04034b50,true);
      local.setUint16(4,20,true);
      local.setUint16(12,33,true);
      local.setUint32(14,checksum,true);
      local.setUint32(18,body.length,true);
      local.setUint32(22,body.length,true);
      local.setUint16(26,filename.length,true);
      const entry=new DataView(new ArrayBuffer(46));
      entry.setUint32(0,0x02014b50,true);
      entry.setUint16(4,20,true);
      entry.setUint16(6,20,true);
      entry.setUint16(14,33,true);
      entry.setUint32(16,checksum,true);
      entry.setUint32(20,body.length,true);
      entry.setUint32(24,body.length,true);
      entry.setUint16(28,filename.length,true);
      entry.setUint32(42,offset,true);
      contents.push(local.buffer,filename,body);
      directory.push(entry.buffer,filename);
      offset+=30+filename.length+body.length;
      directorySize+=46+filename.length;
    }
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);
    end.setUint16(8,entries.length,true);
    end.setUint16(10,entries.length,true);
    end.setUint32(12,directorySize,true);
    end.setUint32(16,offset,true);
    return new Blob([...contents,...directory,end.buffer],{type:'application/zip'});
  }

  async function prepare(evidence,metadata){
    if(evidence.reduce((sum,entry)=>sum+entry.blob.size,0)>80*1024*1024)
      throw Error('Evidence exceeds the 80 MB download limit.');
    const files=[];
    for(const {name,blob} of evidence){
      const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
      const sha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
      files.push({name,type:blob.type,size:blob.size,sha256});
    }
    const manifest=new Blob([JSON.stringify({format:'vell-qa-bundle-v1',...metadata,files},null,2)+'\n'],{type:'application/json'});
    return archive([...evidence,{name:'manifest.json',blob:manifest}]);
  }
  // Only our bounded store-only ZIP dialect. Never extract paths or render HTML.
  async function read(zip){
    if(zip.size>81*1024*1024)throw Error('Bundle too large');
    const data=new DataView(await zip.arrayBuffer()),entries=new Map();
    let offset=0;
    while(data.getUint32(offset,true)===0x04034b50){
      const size=data.getUint32(offset+18,true),length=data.getUint16(offset+26,true);
      const start=offset+30+length;
      if(entries.size>=64||data.getUint32(offset+6,true)||data.getUint16(offset+28,true)||
         start+size>zip.size||size!==data.getUint32(offset+22,true))throw Error('Unsupported ZIP entry');
      const name=new TextDecoder().decode(new Uint8Array(data.buffer,offset+30,length));
      if(!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(name)||entries.has(name))throw Error('Invalid evidence name');
      const bytes=new Uint8Array(data.buffer,start,size);
      if(crc32(bytes)!==data.getUint32(offset+14,true))throw Error('Corrupt evidence');
      entries.set(name,bytes);
      offset=start+size;
    }
    const manifest=entries.get('manifest.json');
    if(!manifest||manifest.length>100000||data.getUint32(offset,true)!==0x02014b50)throw Error('Missing bundle manifest');
    const meta=JSON.parse(new TextDecoder().decode(manifest)),images={};
    if(meta.format!=='vell-qa-bundle-v1'||meta.files.length!==entries.size-1)throw Error('Unsupported evidence format');
    entries.delete('manifest.json');
    for(const {name,type,size,sha256} of meta.files){
      const bytes=entries.get(name);
      if(!bytes||bytes.length!==size||await digest(bytes)!==sha256)throw Error('Evidence hash mismatch');
      entries.delete(name);
      const role=/^(source|result|fabric)\.(png|webp|jpg)$/.exec(name)?.[1];
      if(role){
        if(images[role]||!['image/png','image/jpeg','image/webp'].includes(type))throw Error('Invalid image entry');
        images[role]=new Blob([bytes],{type});
      }
    }
    if(!images.result)throw Error('Missing provider result');
    return {...images,meta};
  }
  async function digest(bytes){
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  }
  return {prepare,read,digest};
})();
