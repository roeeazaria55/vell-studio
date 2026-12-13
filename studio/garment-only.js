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
