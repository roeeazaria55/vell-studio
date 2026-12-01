'use strict';

const GarmentCompiler=(()=>{
  const width=1360,height=2048,rig='vell-male-athletic-v1';
  const tops={tank:'Tank',shirt:'Shirt',sweatshirt:'Sweatshirt'};
  const bottoms={denim:'Denim',night:'Tailored',street:'Cargo'};
  // Registration measured on the original scans in the Lab's 360 × 542 frame.
  const cuts={
    denim:{y:254,left:122,right:233,hand:319},
    night:{y:247,left:123,right:232,hand:318},
    street:{y:259,left:121,right:235,hand:319},
    lounge:{y:253,left:121,right:235,hand:319}
  };
  const anchors={neck:[680,330],leftShoulder:[500,355],rightShoulder:[860,355],waist:[680,956]};
  const original=key=>'studio/assets/male/'+key+'.webp';
  const preview=()=>document.documentElement.dataset.compiler==='fixture';
  const surface=()=>{
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    return canvas;
  };
  const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?resolve(blob):reject(Error('Could not encode the garment layer')),'image/png'));
  async function image(source){
    const url=source instanceof Blob?URL.createObjectURL(source):source;
    try{
      const result=new Image();
      result.src=url;
      await result.decode();
      return result;
    }finally{if(source instanceof Blob)URL.revokeObjectURL(url)}
  }
  function upperPath({y,left,right,hand}){
    return new Path2D(`M0 0H360V${y}H0Z M0 ${y}H${left}L${left-2} ${hand}H0Z M${right} ${y}H360V${hand}H${right+2}Z`);
  }
  async function fixture(kind){
    const key=kind==='sweatshirt'?'lounge':'denim';
    const canvas=surface(),ctx=canvas.getContext('2d');
    ctx.scale(width/360,height/542);
    ctx.clip(upperPath(cuts[key]));
    // The fixture tank intentionally uses the original tee as an undershirt.
    ctx.drawImage(await image(original(key)),0,0,360,542);
    ctx.clearRect(0,0,360,82);
    if(kind==='tank'){
      ctx.save();
      ctx.clip(new Path2D('M143 94L154 91Q161 117 180 118Q199 116 207 91L218 94Q214 134 229 153L222 247Q181 258 138 247L131 153Q146 130 143 94Z'));
      ctx.filter='brightness(.29)';
      ctx.drawImage(await image(original('denim')),0,0,360,542);
      ctx.restore();
    }
    return {blob:await png(canvas),cut:cuts[key],upperPlate:true};
  }

  async function extract(processed,kind){
    const source=await image(processed),raster=surface();
    const ctx=raster.getContext('2d',{willReadFrequently:true});
    // Map the requested 2:3 frame without stretching near-square provider failures.
    if(Math.abs(source.width/source.height-2/3)>.02)throw Error('The returned frame has the wrong proportions');
    ctx.drawImage(source,0,0,width,height);
    const pixels=ctx.getImageData(0,0,width,height);
    let opaque=0,unexpected=0,torso=0;
    const cut=kind==='sweatshirt'?cuts.lounge:cuts.denim;
    const bounds=[325,1045,Math.round(cut.hand*height/542)];
    for(let y=0;y<height;y++){
      for(let x=0;x<width;x++){
        const position=(y*width+x)*4+3,alpha=pixels.data[position];
        if(!alpha)continue;
        if(y<300||y>bounds[2]||x<bounds[0]||x>bounds[1]){
          if(alpha>96)unexpected++;
          pixels.data[position]=0;
          continue;
        }
        // Suppress isolated low-alpha fringe and preserve the antialiased contour.
        pixels.data[position]=alpha<24?0:Math.round((alpha-24)*255/231);
        if(alpha>160){
          opaque++;
          if(x>530&&x<830&&y>490&&y<800)torso++;
        }
      }
    }
    if(opaque<95_000||opaque>650_000||torso<50_000||unexpected>opaque*.025)
      throw Error('The garment did not pass alignment and transparency checks');
    ctx.putImageData(pixels,0,0);
    const layer=surface(),output=layer.getContext('2d');
    output.scale(width/360,height/542);
    output.clip(upperPath(cut));
    output.drawImage(raster,0,0,360,542);
    return {blob:await png(layer),cut,upperPlate:true};
  }

  async function compile(source,kind){
    if(!Object.hasOwn(tops,kind))throw Error('Choose a supported top');
    if(preview()){
      const layer=await fixture(kind);
      return {processed:layer.blob,...layer,kind,anchors,characterId:'male',rig,
        occlusion:{headLocked:true,waist:layer.cut.y,handEnd:layer.cut.hand,upper:layer.cut},quality:'fixture'};
    }
    if(document.documentElement.dataset.trial!=='owner')throw Error('Compiler access requires the owner’s Sites session');
    if(source.size>7*1024*1024)throw Error('Choose a JPEG, PNG, or WebP photo under 7 MB');
    const form=new FormData();
    for(const [key,value] of Object.entries({stage:'compile',category:kind,consent:'yes',modelId:'male'}))form.set(key,value);
    form.set('garment',source);
    const response=await fetch('/api/garments/edit',{method:'POST',body:form});
    if(!response.ok){
      const failure=await response.json();
      const status=failure.status?'OpenAI HTTP '+failure.status:null;
      throw Error([failure.error,status,failure.code||failure.type,failure.param,failure.checkpoint,
        failure.providerRequestId||failure.requestId||response.headers.get('X-Request-Id')].filter(Boolean).join(' · '));
    }
    const processed=await response.blob();
    const layer=await extract(processed,kind);
    return {processed,...layer,kind,anchors,characterId:'male',rig,
      occlusion:{headLocked:true,waist:layer.cut.y,handEnd:layer.cut.hand,upper:layer.cut},quality:'passed'};
  }

  async function compose(layer,bottom){
    const target=layer?.cut||cuts.denim,lower=cuts[bottom];
    if(!lower||layer&&layer.rig!==rig)throw Error('This garment frame is incompatible');
    const [pants,body,top]=await Promise.all([
      image(original(bottom)),image(original('base')),layer?image(layer.blob):image(original('denim'))
    ]);
    const canvas=surface(),ctx=canvas.getContext('2d');
    ctx.scale(width/360,height/542);
    const sy=(542-target.y)/(542-lower.y),sx=(target.right-target.left)/(lower.right-lower.left);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(target.left,target.y-2);ctx.lineTo(target.right,target.y-2);
    ctx.lineTo(target.right+4,target.hand);ctx.lineTo(360,target.hand);
    ctx.lineTo(360,542);ctx.lineTo(0,542);ctx.lineTo(0,target.hand);
    ctx.lineTo(target.left-4,target.hand);ctx.closePath();ctx.clip();
    ctx.translate(target.left-sx*lower.left,target.y-sy*lower.y);
    ctx.scale(sx,sy);
    ctx.drawImage(pants,0,0,360,542);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    const shadow=ctx.createLinearGradient(0,target.y-2,0,target.y+9);
    shadow.addColorStop(0,'rgba(20,12,8,.26)');shadow.addColorStop(1,'rgba(20,12,8,0)');
    ctx.fillStyle=shadow;ctx.fillRect(0,target.y-2,360,11);
    ctx.restore();

    ctx.save();
    ctx.clip(upperPath(target));
    if(!layer?.upperPlate){
      ctx.drawImage(layer?body:top,0,0,360,542);
    }
    ctx.restore();
    if(layer)ctx.drawImage(top,0,0,360,542);
    // Always take the original face and hair from the same plate.
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,360,82);ctx.clip();
    ctx.clearRect(0,0,360,82);ctx.drawImage(body,0,0,360,542);
    ctx.restore();
    return png(canvas);
  }

  return {tops,bottoms,preview,compile,compose};
})();
