'use strict';

const DirectFit=(()=>{
  const W=1360,H=2048,rig='vell-male-athletic-v1';
  // Catalog top boundaries measured in native pixels (edge, center).
  const waist={denim:[958,974],night:[928,942],street:[969,983]};
  function boundary(key,x){
    const [edge,center]=waist[key];
    return Math.round(center-(center-edge)*((x-675)/193)**2);
  }
  const cache=new Map();
  // Exclude the original trousers alongside the fingertips on this rig only.
  const anatomy=new Path2D('M0 0H1360V950H0Z M320 950H444L463 1040V1210H320Z M914 950H1045V1210H877L881 1010Z');
  function drawAnatomy(ctx,body,handsOnly){
    ctx.save();
    ctx.clip(FixedGarmentRig.registeredSkin);
    ctx.clip(anatomy);
    if(handsOnly)ctx.drawImage(body,0,950,W,270,0,950,W,270);
    else ctx.drawImage(body,0,0,W,950,0,0,W,950);
    ctx.restore();
  }
  function surface(){
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;
    return canvas.getContext('2d',{willReadFrequently:true});
  }
  function catalog(key){
    if(!['base',...Object.keys(waist)].includes(key))throw Error('Unknown rig layer');
    if(!cache.has(key)){
      const img=new Image();
      img.src='/studio/assets/male/'+key+'.webp';
      cache.set(key,img.decode().then(()=>img).catch(e=>{cache.delete(key);throw e}));
    }
    return cache.get(key);
  }
  const png=ctx=>new Promise((resolve,reject)=>ctx.canvas.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed'))));
  async function register(raw,kind,fabric,profile=kind){
    if(!['shirt','trousers'].includes(kind)||raw.size>32*1024*1024)throw Error('Unsupported input');
    const trace=['raw_received'],ctx=surface(),bitmap=await createImageBitmap(raw);
    const {width,height}=bitmap,scale=H/height;
    try{
      if(width<1024||height<1536||height>4096||Math.abs(width*scale-W)>8)throw Error('Registration needs full portrait frame');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(bitmap,(W-width*scale)/2,0,width*scale,H);
      const contract=GarmentContract.inspect(ctx.getImageData(0,0,W,H),kind==='trousers'?kind:profile);
      GarmentContract.requirePass(contract);
      trace.push('garment_only_passed');
      if(fabric){
        const mask=await createImageBitmap(fabric);
        try{
          if(mask.width!==width||mask.height!==height)throw Error('Fabric alpha dimensions differ');
          ctx.globalCompositeOperation='destination-in';
          ctx.drawImage(mask,(W-width*scale)/2,0,width*scale,H);
        }finally{mask.close()}
      }
    }finally{bitmap.close()}
    // A clean provider crop can still be too large for the registered rig.
    // Use the same measured fabric fit as the wardrobe for these portraits.
    if(kind==='shirt'&&width===1024&&height===1536){
      const selected=({shirt:'tee',jersey:'tee',long:'hoodie'})[profile]||profile;
      const fitted=await GarmentCompiler.fitFabric(fabric?await png(ctx):raw,selected);
      const aligned=await createImageBitmap(fitted.blob);
      try{ctx.globalCompositeOperation='copy';ctx.drawImage(aligned,0,0)}
      finally{aligned.close();ctx.globalCompositeOperation='source-over'}
      trace.push('fabric_fit');
    }
    trace.push('registration_passed');
    const frame=ctx.getImageData(0,0,W,H),pixels=frame.data,shirt=kind==='shirt';
    const contract=GarmentContract.requirePass(GarmentContract.inspect(frame,shirt?profile:kind));
    let count=0,invalid=0;
    const opaque=(x,y)=>pixels[(y*W+x)*4+3]>240;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      if(pixels[(y*W+x)*4+3]<16)continue;
      count++;
      if(x<300||x>=1060||y<(shirt?300:820)||y>(shirt?1100:1950)||
        (y>950&&y<1220&&(x<445||x>915)))invalid++;
    }
    const anchors=shirt?[[500,410],[860,410],[680,760]]:[[550,1040],[810,1040],[550,1590],[810,1590]];
    if(invalid||count<100000||anchors.some(([x,y])=>!opaque(x,y)))throw Error('Coverage or protected anatomy failed. Supply isolated fabric alpha.');
    trace.push('technical_validation_passed','visual_review_pending');
    return {rig,kind,contract,garmentOnly:true,ctx,opaque,trace,quality:trace.at(-1),anchors,scale,blob:await png(ctx)};
  }
  async function compose(top,bottom,mode='untucked'){
    const personal=typeof bottom!=='string';
    if(!top?.contract?.passed||(personal&&!bottom?.contract?.passed)||mode!=='untucked'||top?.kind!=='shirt'||top.rig!==rig||
      (personal?(bottom.rig!==rig||bottom.kind!=='trousers'):!Object.hasOwn(waist,bottom)))throw Error('Unsupported combination');
    for(let x=500;x<=850;x+=4){
      let overlap=false;
      for(let row=personal?850:boundary(bottom,x)-2;row<=1100;row++){
        if(top.opaque(x,row)&&(!personal||bottom.opaque(x,row))){overlap=true;break}
      }
      if(!overlap)throw Error('Incompatible waistband');
    }
    const ctx=surface(),body=await catalog('base');
    if(personal){
      const shoes=await catalog('denim');
      ctx.drawImage(shoes,0,1900,W,H-1900,0,1900,W,H-1900);
      ctx.drawImage(bottom.ctx.canvas,0,0);
    }else{
      ctx.save();
      ctx.beginPath();
      for(let x=460;x<=895;x++)ctx.lineTo(x,boundary(bottom,x)-2);
      ctx.lineTo(907,1210);ctx.lineTo(W,1210);ctx.lineTo(W,H);
      ctx.lineTo(0,H);ctx.lineTo(0,1210);ctx.lineTo(448,1210);ctx.clip();
      ctx.drawImage(await catalog(bottom),0,0);
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    ctx.shadowColor='rgba(0,0,0,.18)';ctx.shadowBlur=9;ctx.shadowOffsetY=5;
    ctx.drawImage(top.ctx.canvas,0,0);
    ctx.restore();
    drawAnatomy(ctx,body,false);
    ctx.drawImage(top.ctx.canvas,0,0);
    drawAnatomy(ctx,body,true);
    return png(ctx);
  }
  return {register,compose,catalog,rig};
})();
