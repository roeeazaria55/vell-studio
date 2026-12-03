'use strict';

// The stored mesh layer is already registered to female-regular-v1.
// Keep this review separate from the persistent outfit until visual acceptance.
const FemaleSavedFit=(()=>{
  const width=1360,height=2048;
  function validate(pixels){
    if(pixels.length!==width*height*4)throw Error('Unexpected saved-fit dimensions');
    let solid=0,left=width,right=-1,top=height,bottom=-1;
    for(let i=3;i<pixels.length;i+=4){
      if(!pixels[i])continue;
      const p=(i-3)/4,x=p%width,y=Math.floor(p/width);
      if(y<368||y>=920||x<360||x>=1010)throw Error('Saved fit extends beyond the calibrated shirt region');
      if(pixels[i]<128)continue;
      solid++;
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(solid<70000||solid>330000||right-left<300||left>560||right<800||top>450||bottom<700)
      throw Error('Saved fit does not cover the calibrated shirt region');
  }
  async function compose(layer){
    const bitmap=await createImageBitmap(layer);
    const canvas=document.createElement('canvas');
    try{
      if(bitmap.width!==width||bitmap.height!==height)throw Error('Unexpected saved-fit dimensions');
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(bitmap,0,0);
      validate(ctx.getImageData(0,0,width,height).data);
      const response=await fetch('/studio/assets/masters/VELL_Female_Body_Master_v1.png');
      if(!response.ok)throw Error('Female body unavailable');
      const body=await createImageBitmap(await response.blob());
      try{
        if(body.width!==width||body.height!==height)throw Error('Unexpected body dimensions');
        ctx.globalCompositeOperation='destination-over';
        ctx.drawImage(body,0,0);
      }finally{body.close()}
      return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Fit preview unavailable')),'image/png'));
    }finally{bitmap.close();canvas.width=0}
  }
  return {compose,validate};
})();
