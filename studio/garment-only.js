'use strict';

// The registered male base contains an undershirt. Keep its skin, including
// antialiased silhouette pixels, outside the fabric coverage.
const FixedGarmentRig=(()=>{
  const width=1360,height=2048;
  const anatomyHeight=Math.ceil(320*height/542);
  const hands=new Path2D('M90 259 H125 V324 H90 Z M235 259 H271 V324 H235 Z');
  const mattes=new WeakMap();
  function anatomyFor(body){
    if(mattes.has(body))return mattes.get(body);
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
    mattes.set(body,canvas);
    return canvas;
  }
  function draw(ctx,body,pass){
    const matte=anatomyFor(body),drawHeight=anatomyHeight*542/height;
    if(pass==='hands'){
      ctx.save();
      ctx.clip(hands);
      ctx.drawImage(matte,0,0,360,drawHeight);
      ctx.restore();
    }else{
      ctx.drawImage(matte,0,0,360,drawHeight);
    }
  }
  return {draw};
})();
