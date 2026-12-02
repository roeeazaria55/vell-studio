'use strict';

// Registration is in the existing 360 × 542 pose coordinate system.
const FixedGarmentRig=(()=>{
  const anatomy=new Path2D('M92 0 H267 V74 L200 85 Q190 101 179 101 Q166 101 156 85 L92 74 Z M101 158 L132 161 L127 205 L121 248 L124 264 L125 324 H89 V270 L94 225 L97 188 Z M228 161 L258 158 L264 184 L267 222 L271 270 V324 H235 L238 265 L234 245 L231 206 Z');
  const hands=new Path2D('M90 259 H125 V324 H90 Z M235 259 H271 V324 H235 Z');
  function draw(ctx,body,pass){
    ctx.save();
    ctx.clip(pass==='hands'?hands:anatomy);
    ctx.drawImage(body,0,0,360,542);
    ctx.restore();
  }
  async function extract(layer){
    if(layer.kind!=='shirt')throw Error('Fixed-rig extraction is calibrated for short sleeves only');
    const bitmap=await createImageBitmap(layer.blob);
    const canvas=document.createElement('canvas');
    canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    try{ctx.drawImage(bitmap,0,0)}finally{bitmap.close()}
    const frame=ctx.getImageData(0,0,canvas.width,canvas.height),bytes=frame.data;
    let removed=0,kept=0;
    for(let y=0;y<canvas.height;y++){
      const fy=y*542/canvas.height;
      for(let x=0;x<canvas.width;x++){
        const i=(y*canvas.width+x)*4;
        if(!bytes[i+3])continue;
        const fx=x*360/canvas.width;
        const [r,g,b]=[bytes[i],bytes[i+1],bytes[i+2]];
        // Protect the torso artwork. Inspect flesh hues only near the collar and outside the side seams.
        const collar=fy<112&&fx>151&&fx<207;
        const sleeveEdge=fy>150&&(fx<133||fx>227);
        const warm=r>g+9&&g>b+7&&r-b>25&&b>r*.34&&g>r*.59;
        if(fy>layer.cut.y+2||warm&&(collar||sleeveEdge)){
          removed++;bytes[i+3]=0;
        }else kept++;
      }
    }
    if(kept<100000)throw Error('Too little fabric could be isolated for the fixed rig');
    ctx.putImageData(frame,0,0);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve));
    if(!blob)throw Error('Garment layer could not be encoded');
    canvas.width=0;
    return {...layer,blob,garmentOnly:true,upperPlate:false,registration:{...layer.registration,
      experimental:'Fixed short-sleeve rig',fabricPixels:kept,removedPixels:removed}};
  }
  return {draw,extract};
})();
