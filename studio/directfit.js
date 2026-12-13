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
  const anatomy=new Path2D('M0 0H1360V950H0Z M320 950H444L463 1040V1210H320Z M914 950H1045V1210H877L881 1010Z');
  // Continuous native contours. Preserve the original alpha along both
  // wrists and fingers instead of splitting the anatomy at the waistband.
  const skin=new Path2D(
    'M0 0H1360V306H752 Q743 375 678 372 Q614 375 606 306H0Z '+
    'M320 590 Q444 613 488 608 Q498 618 498 633 C484 720 462 850 444 937 Q436 988 453 1020 L464 1060V1210H320Z '+
    'M1045 590 Q925 613 868 608 Q858 618 858 633 C872 720 892 850 904 937 Q911 985 888 1020 L881 1060L879 1118L879 1140V1210H1045Z');
  const lower=new Path2D('M0 0H1360V945H900V1010L881 1060L879 1118L906 1140V1210H1360V2048H0V1210H458V1130H464V1060L450 1020V945H0Z');
  function drawAnatomy(ctx,body,handsOnly,fitted){
    ctx.save();
    if(!fitted)ctx.clip(FixedGarmentRig.registeredSkin);
    ctx.clip(fitted?skin:anatomy);
    const y=handsOnly?950:0;
    ctx.drawImage(body,0,y,W,handsOnly?260:950,0,y,W,handsOnly?260:950);
    ctx.restore();
  }
  // Fit only the perimeter of the two measured short sleeves. Inverse
  // mapping leaves chest graphics at their original sampling coordinates.
  function drape(top){
    const ctx=surface();
    ctx.drawImage(top.ctx.canvas,0,0);
    const frame=ctx.getImageData(350,300,660,710),dst=frame.data,src=dst.slice();
    const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    for(let y=301;y<1009;y++)for(let x=351;x<1009;x++){
      const d=Math.abs(x-680),side=Math.sign(x-680);
      const neck=ease((415-y)/80)*ease((150-d)/52)*ease(d/58);
      const sleeve=ease((d-148)/50)*ease((y-416)/184)*ease((770-y)/130);
      const hem=ease((y-805)/170)*ease((d-110)/75);
      const u=x-350+side*(neck*(top.folded?3:13)-hem*(top.folded?13:6)-sleeve*ease((235-d)/40)*7);
      const v=y-300-sleeve*(top.folded?2:32)-hem*4;
      if(u===x-350&&v===y-300)continue;
      const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
      const p=(j*660+i)*4,q=((y-300)*660+x-350)*4;
      for(let k=0;k<4;k++)dst[q+k]=(1-b)*((1-a)*src[p+k]+a*src[p+4+k])+b*((1-a)*src[p+2640+k]+a*src[p+2644+k]);
    }
    ctx.putImageData(frame,350,300);
    if(top.folded){
      // Occlude the two rear trim tips behind the lateral neck silhouette.
      ctx.globalCompositeOperation='destination-out';
      ctx.fill(new Path2D('M616 304H741Q749 322 735 333Q680 352 624 333Q611 322 616 304Z'));
    }
    return ctx.canvas;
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
    let folded=false,vNeck=false;
    const trace=['raw_received'],ctx=surface(),bitmap=await createImageBitmap(raw);
    const {width,height}=bitmap,scale=H/height;
    try{
      if(width<1024||height<1536||height>4096||Math.abs(width*scale-W)>8)throw Error('Registration needs full portrait frame');
      if(scale===1&&width===W)ctx.imageSmoothingEnabled=false;
      else ctx.imageSmoothingQuality="high";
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
      const selected=({shirt:'tee',long:'hoodie'})[profile]||profile;
      const fitted=await GarmentCompiler.fitFabric(fabric?await png(ctx):raw,selected);
      folded=Boolean(fitted.registration.backBand);
      vNeck=isVNeck(fitted);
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
    return {rig,kind,contract,folded,vNeck,garmentOnly:true,ctx,opaque,trace,quality:trace.at(-1),anchors,scale,blob:await png(ctx)};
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
    const fitted=top.folded||top.vNeck;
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
      if(fitted)ctx.clip(lower);
      ctx.drawImage(await catalog(bottom),0,0);
      ctx.restore();
    }
    if(fitted)drawAnatomy(ctx,body,false,true);
    const cloth=fitted?drape(top):top.ctx.canvas;
    // Cast only onto existing skin and pants. Keep external alpha clean.
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    ctx.shadowColor=fitted?'rgba(32,15,8,.36)':'rgba(0,0,0,.18)';
    ctx.shadowBlur=fitted?12:9;ctx.shadowOffsetY=fitted?7:5;
    ctx.drawImage(cloth,0,0);
    ctx.restore();
    if(!fitted)drawAnatomy(ctx,body,false,false);
    ctx.drawImage(cloth,0,0);
    drawAnatomy(ctx,body,true,fitted);
    return png(ctx);
  }
  async function composeRegistered(layer,bottom){
    const top=await register(layer.blob,'shirt',null,layer.registration.backBand?'jersey':'tee');
    return compose({...top,folded:Boolean(layer.registration.backBand),vNeck:!layer.registration.backBand},bottom);
  }
  function isVNeck(layer){
    const r=layer.registration;
    // Allow antialias rounding differences between canvas decoders.
    const [l,t,right,b]=r?.sourceBounds||[];
    return r?.fitMethod==='fabric-v1'&&!r.offsetX&&!r.offsetY&&r.shoulderWidth===100&&
      Math.abs(r.neckline-354)<=2&&Math.abs(r.shoulderRow-437)<=2&&
      Math.max(Math.abs(l-171),Math.abs(t-249),Math.abs(right-853),Math.abs(b-1067))<=2;
  }
  return {isVNeck,register,compose,composeRegistered,catalog,rig};
})();
