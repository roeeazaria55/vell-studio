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
  // Continuous native contours. Preserve the original alpha along both
  // wrists and fingers instead of splitting the anatomy at the waistband.
  const skin=new Path2D(
    'M0 0H1360V306H747L754 320 Q760 336 733 356 Q680 390 627 356 Q603 336 604 320L610 306H0Z '+
    'M320 590 Q444 613 488 608 Q498 618 498 633 C484 720 462 850 444 937 Q436 988 453 1020 L464 1060V1210H320Z '+
    'M1045 590 Q925 613 868 608 Q858 618 858 633 C872 720 892 850 904 937 Q911 985 888 1020 L881 1060L879 1118L879 1140V1210H1045Z');
  const lower=new Path2D('M0 0H1360V945H900V1010L881 1060L879 1118L906 1140V1210H1360V2048H0V1210H458V1130H464V1060L450 1020V945H0Z');
  const version='directfit-7.1c.2';
  const anchors=Object.freeze({center:680,neckY:372,neckRadius:70,cuffY:627,hemRadius:205,
    protectedFace:[570,50,216,230],wrists:[[370,955,60,228],[923,955,53,228]],print:[544,426,272,169]});
  const masters=new WeakMap();
  function anatomyMaster(body){
    if(masters.has(body))return masters.get(body);
    const m=surface();
    m.clip(skin);
    m.drawImage(body,0,0);
    // Shoulders and upper arms hidden in the original scan are unknown.
    // Never extend skin above the measured cuff line.
    const plate=m.canvas;
    masters.set(body,plate);
    return plate;
  }
  function drawAnatomy(ctx,body,front){
    const y=front?950:0;
    ctx.drawImage(anatomyMaster(body),0,y,W,front?260:950,0,y,W,front?260:950);
  }
  function measure(opaque,band){
    const {center:c,neckY,neckRadius,cuffY,hemRadius}=anchors;
    const range=(from,to,step,fn)=>{
      for(let n=from;step>0?n<=to:n>=to;n+=step)if(fn(n))return n;
      throw Error('Missing fabric landmark: unsupported silhouette');
    };
    const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
    const rim=range(310,407,1,y=>opaque(c,y)&&opaque(c,y+1));
    const top=range(300,rim-1,1,y=>opaque(c-65,y)||opaque(c+65,y)||opaque(c-82,y)||opaque(c+82,y));
    const radius=(y,s)=>range(0,153,1,d=>opaque(c+s*d,y));
    const opening=t=>[-1,1].map(s=>radius(Math.round(top+(rim-top)*t),s));
    const mouth=opening(.18),inner=opening(.72);
    const taper=(inner[0]+inner[1])/(mouth[0]+mouth[1]);
    const collar=band?'folded':taper<.60?'v':'crew';
    const sides=[-1,1].map((s,i)=>{
      const edge=y=>range(330,80,-1,d=>opaque(c+s*d,y));
      const shoulder=edge(405),chest=edge(740);
      const cuff=median([.78,.82,.86].map(t=>range(780,450,-1,y=>opaque(c+s*Math.round(298*t),y))));
      const waist=median([945,955,965].map(edge));
      const drop=Math.max(0,cuffY-cuff),flare=hemRadius-waist;
      const neck=Math.max(0,mouth[i]-neckRadius);
      if(drop>60||Math.abs(flare)>26||Math.abs(neck)>22||shoulder<207||shoulder>300||
         chest<142||chest>225||Math.abs(rim-neckY)>24||cuff>735)
        throw Error('Registration exceeds shoulder, cuff, collar or waist limits');
      return {shoulder,chest,cuff,waist,drop,flare,neck,sleeveLength:cuff-405};
    });
    const hem=range(1099,880,-1,y=>opaque(c,y));
    return {collar,taper,rim,depth:rim-top,hem,sides,
      normalized:{shoulderSpan:(sides[0].shoulder+sides[1].shoulder)/W,
        collarDepth:(rim-top)/(hem-top),length:(hem-top)/H,cut:sides.map(s=>s.waist/s.chest)}};
  }
  // Fit only the perimeter around the measured short sleeves. Inverse
  // mapping leaves chest graphics at their original sampling coordinates.
  function drape(top,master){
    // Measure the clearance along the whole opening against ORIGINAL skin.
    // Move only the rim inward. Never expand the model to fill a gap.
    const lift=Math.max(0,top.geometry.rim-top.geometry.depth-314);
    if(lift>16)throw Error('Collar exceeds vertical correction limit');
    top.geometry.lift=lift;
    const throat=master.getContext('2d').getImageData(560,318,240,55).data;
    const shift=[-1,1].map((side,index)=>{
      let required=top.geometry.sides[index].neck;
      for(let y=320;y<366;y++){
        let edge=0,rim=0;
        while(edge<100&&throat[((y-318)*240+120+side*edge)*4+3]>180)edge++;
        while(rim<116&&!top.opaque(680+side*rim,y))rim++;
        if(rim>=116)continue;
        const weight=easeNeck(y,edge);
        if(weight>.45)required=Math.max(required,Math.ceil((rim-edge+1)/weight));
      }
      if(required>22)throw Error('Collar clearance exceeds bounded neck correction');
      return required;
    });
    top.geometry.neckCorrection=shift;
    function easeNeck(y,d){return Math.min(1,(415-y)/65)*Math.min(1,d/43)}

    const ctx=surface();
    ctx.drawImage(top.ctx.canvas,0,0);
    const frame=ctx.getImageData(350,300,660,710),dst=frame.data,src=dst.slice();
    const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    for(let y=301;y<1009;y++)for(let x=351;x<1009;x++){
      const d=Math.abs(x-680),side=Math.sign(x-680);
      const neck=Math.max(0,easeNeck(y,d))*ease((150-d)/52);
      const sleeve=ease((d-148)/50)*ease((y-416)/184)*ease((770-y)/130);
      const hem=ease((y-805)/170)*ease((d-110)/75);
      const m=top.geometry.sides[side<0?0:1];
      const u=x-350+side*(neck*shift[side<0?0:1]-hem*m.flare-sleeve*ease((235-d)/40)*Math.min(7,m.drop/3));

      const v=y-300-sleeve*m.drop-hem*4+lift*ease((375-y)/60)*ease((185-d)/90);
      if(u===x-350&&v===y-300)continue;
      const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
      const p=(j*660+i)*4,q=((y-300)*660+x-350)*4;
      for(let k=0;k<4;k++)dst[q+k]=(1-b)*((1-a)*src[p+k]+a*src[p+4+k])+b*((1-a)*src[p+2640+k]+a*src[p+2644+k]);
    }
    ctx.putImageData(frame,350,300);
    if(top.geometry.collar==='folded'){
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
    let band=false,registration;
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
    if(kind==='shirt'&&(width!==W||height!==H)){
      const selected=({shirt:'tee',long:'hoodie'})[profile]||profile;
      const fitted=await GarmentCompiler.fitFabric(fabric?await png(ctx):raw,selected);
      registration=fitted.registration;
      band=Boolean(registration.backBand);
      const aligned=await createImageBitmap(fitted.blob);
      try{ctx.imageSmoothingEnabled=false;ctx.globalCompositeOperation='copy';ctx.drawImage(aligned,0,0)}
      finally{aligned.close();ctx.globalCompositeOperation='source-over'}
      trace.push('fabric_fit');
    }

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
    const geometry=shirt?measure(opaque,band):null;
    trace.push('registration_passed');
    // Registration is provisional until the composite passes its protected regions.
    return {rig,kind,contract,registration,geometry,garmentOnly:true,ctx,opaque,trace,quality:trace.at(-1),anchors,scale,blob:await png(ctx)};
  }
  const checks=new WeakMap();
  async function digest(blob){
    const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function diagnostics(blob,cache='miss'){
    const check=checks.get(blob);
    if(!check)return {path:'legacy / unverified',cache};
    return {...check,assetHash:await digest(check.asset),asset:undefined,compositeHash:await digest(blob),
      cache,engine:version,revision:document.documentElement.dataset.revision,rig,path:'DirectFit / untucked',dimensions:[W,H]};
  }
  function validate(ctx,body,cloth){
    // Predeclared ROIs. Count all opaque pixels, including both wrist interiors.
    const master=anatomyMaster(body).getContext('2d');
    const fabric=cloth.getContext('2d');
    const metrics={};
    for(const [name,rect,source] of [['face',anchors.protectedFace,master],
      ['left',anchors.wrists[0],master],['right',anchors.wrists[1],master],['print',anchors.print,fabric]]){
      const a=source.getImageData(...rect).data,b=ctx.getImageData(...rect).data;
      let count=0,bad=0;
      for(let p=0;p<a.length;p+=4){
        if(a[p+3]<240)continue;
        count++;
        if([0,1,2,3].some(k=>Math.abs(a[p+k]-b[p+k])>2))bad++;
      }
      if(count<rect[2]*rect[3]*.35||bad>count*.001)throw Error('Protected region changed: '+name);
      metrics[name]={count,bad};
    }
    // Require continuous coverage down the actual neck and both arms.
    for(const [name,x,y,w,h] of [['neck',641,280,74,40],['opening',608,320,144,75],['leftArm',403,546,49,145],['rightArm',902,546,49,145]]){
      const alpha=ctx.getImageData(x,y,w,h).data;
      let gaps=0;
      for(let i=3;i<alpha.length;i+=4)if(alpha[i]<160)gaps++;
      metrics[name]={gaps};
      if(gaps>w*h*.002)throw Error("Anatomy gap: "+name+" "+gaps);
    }
    return metrics;
  }
  async function compose(top,bottom,mode='untucked'){
    const personal=typeof bottom!=='string';
    if(!top?.contract?.passed||(personal&&!bottom?.contract?.passed)||mode!=='untucked'||top?.kind!=='shirt'||top.rig!==rig||
      (personal?(bottom.rig!==rig||bottom.kind!=='trousers'):!Object.hasOwn(waist,bottom)))throw Error('Unsupported combination');
    let minimumOverlap=Infinity;
    for(let x=500;x<=850;x++){
      let overlap=0;
      for(let row=personal?850:boundary(bottom,x)-2;row<=1100;row++){
        if(top.opaque(x,row)&&(!personal||bottom.opaque(x,row)))overlap++;
      }
      minimumOverlap=Math.min(overlap,minimumOverlap);
      if(overlap<4)throw Error('Incompatible waistband');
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
      ctx.clip(lower);
      ctx.drawImage(await catalog(bottom),0,0);
      ctx.restore();
    }
    drawAnatomy(ctx,body,false);
    const cloth=drape(top,anatomyMaster(body));
    // Cast only onto existing skin and pants. Keep external alpha clean.
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    ctx.shadowColor='rgba(32,15,8,.36)';
    ctx.shadowBlur=12;ctx.shadowOffsetY=7;
    ctx.drawImage(cloth,0,0);
    ctx.restore();
    ctx.drawImage(cloth,0,0);
    drawAnatomy(ctx,body,true);
    const metrics=validate(ctx,body,cloth);
    metrics.minimumOverlap=minimumOverlap;
    const blob=await png(ctx);
    checks.set(blob,{asset:top.blob,registration:top.registration,geometry:top.geometry,metrics,
      status:'visual_review_pending',trace:[...top.trace,'technical_validation_passed','visual_review_pending'],bottom:personal?'personal':bottom});
    return blob;
  }
  async function composeRegistered(layer,bottom,personal){
    const top=await register(layer.blob,'shirt',null,'tee');
    if(layer.registration?.backBand)top.geometry.collar='folded';
    top.blob=layer.blob;
    top.registration=layer.registration;
    const pants=personal?await register(personal.blob,'trousers'):bottom;
    return compose(top,pants);
  }
  return {version,diagnostics,digest,anchors,register,compose,composeRegistered,catalog,rig};
})();
