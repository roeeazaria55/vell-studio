'use strict';

// The registered male base contains an undershirt. Keep its skin, including
// antialiased silhouette pixels, outside the fabric coverage.
const FixedGarmentRig=(()=>{
  const width=1360,height=2048;
  const anatomyHeight=Math.ceil(320*height/542);
  const hands=new Path2D('M90 259 H125 V324 H90 Z M235 259 H271 V324 H235 Z');
  const mattes=new WeakMap(),registeredMattes=new WeakMap();
  // Coords are measured on the fixed male base scan. The inner borders exclude
  // the old shirt with an explicit neck and arm separation; source alpha still
  // supplies the exterior contour.
  const registeredSkin=new Path2D(
    'M0 0H1360V308H759 Q754 342 732 356 Q708 373 677 372 Q645 372 622 356 Q598 339 592 308 H0Z '+
    'M325 569 Q425 613 503 609 C495 660 484 696 477 730 C468 790 454 849 436 900 '+
    'C429 925 428 963 433 995 L480 1070 V1210 H320Z '+
    'M1035 569 Q959 604 854 609 C864 660 875 695 881 731 C887 781 902 846 917 901 '+
    'C924 928 924 966 913 1002 L880 1090 V1210 H1045Z'
  );
  function anatomyFor(body,registered){
    const cache=registered?registeredMattes:mattes;
    if(cache.has(body))return cache.get(body);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=anatomyHeight;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(body,0,0,width,height);
    const frame=ctx.getImageData(0,0,width,anatomyHeight),pixels=frame.data;
    for(let y=Math.ceil(82*height/542);y<anatomyHeight;y++){
      const fy=y*542/height;
      const neckRow=fy<104,armRow=fy>150&&fy<320;
      for(let x=0;x<width;x++){
        const i=(y*width+x)*4;
        if(!pixels[i+3])continue;
        const fx=x*360/width;
        const neck=neckRow&&fx>149&&fx<211;
        const arm=armRow&&(fx>86&&fx<135||fx>223&&fx<274);
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        const skin=r-b>18&&r-g>6&&g-b>4;
        if(!(skin&&(neck||arm)))pixels[i+3]=0;
      }
    }
    ctx.putImageData(frame,0,0);
    if(registered){
      // A full-size mask is required for destination-in to clear the exterior.
      const mask=document.createElement('canvas');mask.width=width;mask.height=anatomyHeight;
      mask.getContext('2d').fill(registeredSkin);
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
      mask.width=0;
    }
    cache.set(body,canvas);
    return canvas;
  }
  function draw(ctx,body,pass,registered=false){
    const matte=anatomyFor(body,registered&&pass!=='hands'),drawHeight=anatomyHeight*542/height;
    if(pass==='hands'){
      ctx.save();
      ctx.clip(hands);
      ctx.drawImage(matte,0,0,360,drawHeight);
      ctx.restore();
    }else{
      ctx.drawImage(matte,0,0,360,drawHeight);
    }
  }
  return {draw,registeredSkin};
})();

// Inspect the unmasked provider image. Geometry is relative to the visible
// silhouette, independent of the separate fixed-rig registration checks.
const GarmentContract=(()=>{
  function inspect({data,width:w,height:h},profile='tee'){
    let l=w,r=-1,t=h,b=-1,edge=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const a=data[(y*w+x)*4+3];
      if(a>32&&(x<2||y<2||x>=w-2||y>=h-2))edge++;
      if(a<96)continue;
      l=Math.min(x,l);r=Math.max(x,r);t=Math.min(y,t);b=Math.max(y,b);
    }
    const failures=[],bounds=[l,t,r-l+1,b-t+1],lower=profile==='trousers';
    if(r-l<32||b-t<32)return {passed:false,failures:['empty layer']};
    if(edge>w+h)failures.push('opaque background');
    // Sample normalized regions. Hue alone cannot distinguish tan fabric
    // from skin, so only test exposed anatomy zones.
    function region(x0,y0,x1,y1){
      let n=0,alpha=0,skin=0,gray=0;
      for(let y=Math.floor(t+(b-t)*y0);y<t+(b-t)*y1;y++)
        for(let x=Math.floor(l+(r-l)*x0);x<l+(r-l)*x1;x++){
          n++;
          const i=(y*w+x)*4;
          if(data[i+3]<48)continue;
          alpha++;
          const R=data[i],G=data[i+1],B=data[i+2];
          if(R>52&&R>G+7&&G>B+4&&B>R*.32&&G>R*.49)skin++;
          if(Math.max(R,G,B)-Math.min(R,G,B)<25)gray++;
        }
      return {fill:alpha/n,skin:skin/n,gray:gray/n};
    }
    // A folded sports collar can have a back band ABOVE a true alpha hole.
    // Require a broad light textile band, a contrasting bound seam and a
    // contiguous empty aperture below. A solid neutral neck cap still fails.
    let backBand=null;
    if(profile==='jersey'||profile==='polo'){
      const mid=Math.round((l+r)/2),span=r-l,depth=b-t;
      let white=0,seam=0;
      for(let y=t;y<t+depth*.09;y++){
        let bright=0,trim=0;
        for(let x=mid-Math.floor(span*.07);x<=mid+Math.floor(span*.07);x++){
          const i=(y*w+x)*4;
          if(data[i+3]<200)continue;
          const [red,green,blue]=[data[i],data[i+1],data[i+2]];
          if(Math.min(red,green,blue)>172&&Math.abs(red-blue)<40)bright++;
          if(red>65&&red>green*2&&red>blue*2)trim++;
        }
        if(bright>span*.115)white++;
        if(white>depth*.012&&trim>span*.10)seam++;
        if(seam<depth*.004||data[(y*w+mid)*4+3]>10)continue;
        const clear=(x,row)=>data[(row*w+x)*4+3]<16;
        let left=mid,right=mid;
        const row=y+Math.round(depth*.008);
        while(left>l&&clear(left-1,row))left--;
        while(right<r&&clear(right+1,row))right++;
        if(right-left<span*.15||right-left>span*.29)continue;
        const offset=(row-t)/depth;
        if(region(.45,offset,.55,offset+.04).fill<.01){
          backBand={left,right,row};break;
        }
      }
    }
    const collar=backBand?region(.46,(backBand.row-t)/(b-t),.54,(backBand.row-t)/(b-t)+.04):region(.464,0,.536,.05);
    if(!lower&&collar.fill>.15)failures.push('opaque collar opening');
    if(!lower&&collar.gray>.15)failures.push('mannequin neck cap');
    let arms=false,hands=false,skin=!lower&&collar.skin>.08;
    const long=['hoodie','jacket','long','sweatshirt'].includes(profile);
    for(const side of [0,1]){
      const outer=(a,z,inset=.12)=>side?region(1-inset,a,1,z):region(0,a,inset,z);
      const upper=outer(.52,.69),forearm=outer(.69,.84),hand=outer(.86,.99,.145);
      if(lower){
        if(outer(0,.26).skin>.16){skin=true;hands=true}
        continue;
      }
      if(profile==='tank'){
        // A sleeveless torso reaches both silhouette edges. Look for
        // separate appendages instead of counting the side seams as arms.
        const gap=side?region(.76,.52,.85,.84):region(.15,.52,.24,.84);
        arms ||= gap.fill<.45&&upper.fill>.2;
        hands ||= gap.fill<.45&&hand.fill>.2;
        skin ||= gap.fill<.45&&forearm.skin>.12;
        continue;
      }
      if(!long&&(upper.fill>.12||forearm.fill>.12))failures.push((side?'right':'left')+' below-sleeve opacity');
      arms ||= !long&&upper.fill>.12&&forearm.fill>.12 || forearm.skin>.12;
      hands ||= hand.fill>.12&&(!long||hand.skin>.08||region(.38,.93,.62,.99).fill<.1);
      skin ||= hand.skin>.08||forearm.skin>.12||(!long&&upper.skin>.12);
    }
    if(skin)failures.push('skin-like region');
    if(arms)failures.push('arm-like geometry');
    if(hands)failures.push('hand-like geometry');
    return {passed:!failures.length,failures,arms,hands,skin,bounds,backBand};
  }
  function requirePass(result){
    if(!result.passed)throw Error('fails garment-only contract · '+result.failures.join(', '));
    return result;
  }
  async function check(blob,profile){
    const img=await createImageBitmap(blob),canvas=document.createElement('canvas');
    try{
      const w=canvas.width=img.width,h=canvas.height=img.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      return inspect(ctx.getImageData(0,0,w,h),profile);
    }finally{img.close();canvas.width=0}
  }
  function approve(proof,cost){
    if(!proof.validated||proof.dispatched||proof.dryRunOnly||proof.architecture!=='garment-only'||!proof.fingerprint)
      throw Error('Repeat garment-only preflight');
    return confirm([cost,proof.version,JSON.stringify(proof.fields),JSON.stringify(proof.images),
      'SHA-256 '+proof.fingerprint,'Pose only from image 1. Require isolated fabric, clear openings, no skin or limbs, registered fit and visual fidelity.'].join('\n'));
  }
  return {inspect,requirePass,check,approve};
})();
