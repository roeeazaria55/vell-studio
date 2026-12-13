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
  const profiles={
    tee:{name:'T-shirt',status:'experimental',kind:'shirt',sleeve:'short',width:595,seam:.34,hem:'straight',occlusion:'visible forearms'},
    polo:{name:'Polo',status:'France jersey benchmark',kind:'shirt',sleeve:'short',width:595,seam:.34,hem:'natural',occlusion:'visible forearms'},
    tank:{name:'Tank top',status:'experimental',kind:'tank',sleeve:'none',width:595,seam:.29,hem:'natural',occlusion:'open armholes'},
    hoodie:{name:'Hoodie',status:'experimental',kind:'sweatshirt',sleeve:'long',width:620,seam:.36,hem:'banded',occlusion:'cuffs over wrists'},
    jacket:{name:'Jacket',status:'experimental',kind:'sweatshirt',sleeve:'long',width:620,seam:.37,hem:'open front',occlusion:'cuffs over wrists'}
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
    if(source instanceof Blob&&typeof createImageBitmap==='function')return createImageBitmap(source);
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

  function rejectFit(code,message){
    throw Object.assign(Error(message),{fitCode:code});
  }

  function isolate(pixels,w,h){
    const rgba=pixels.data, total=w*h, map=new Uint8Array(total), queue=new Int32Array(total);
    const border=[];
    for(let x=0;x<w;x+=4)border.push(x,(h-1)*w+x);
    for(let y=4;y<h-1;y+=4)border.push(y*w,y*w+w-1);
    const opaqueBorder=border.filter(i=>rgba[i*4+3]>190);
    const flatten=opaqueBorder.length>border.length*.75;
    const walk=(start,from,to)=>{
      let cursor=0,end=1;
      queue[0]=start;
      map[start]=to;
      while(cursor<end){
        const i=queue[cursor++],x=i%w;
        const add=j=>{if(map[j]===from){map[j]=to;queue[end++]=j}};
        if(x>0)add(i-1);
        if(x<w-1)add(i+1);
        if(i>=w)add(i-w);
        if(i<total-w)add(i+w);
      }
      return end;
    };
    if(flatten){
      const rgb=[0,1,2].map(channel=>{
        const values=opaqueBorder.map(i=>rgba[i*4+channel]).sort((a,b)=>a-b);
        return values[Math.floor(values.length/2)];
      });
      const near=(i,tolerance)=>rgb.every((value,c)=>Math.abs(rgba[i*4+c]-value)<=tolerance);
      if(opaqueBorder.filter(i=>near(i,22)).length<opaqueBorder.length*.9)
        rejectFit('background-variation','Quality check failed: the opaque background is not uniform enough to remove safely.');
      for(let i=0;i<total;i++)if(near(i,28)||rgba[i*4+3]<24)map[i]=1;
      for(const seed of border)if(map[seed]===1)walk(seed,1,2);
    }
    for(let i=0;i<total;i++)map[i]=map[i]!==2&&rgba[i*4+3]>100?1:0;
    let largest=0,seed=-1;
    for(let i=0;i<total;i++){
      if(map[i]!==1)continue;
      const count=walk(i,1,2);
      if(count>largest){largest=count;seed=i}
    }
    if(largest<total*.035||largest>total*.73)
      rejectFit('mask-size','Quality check failed: no isolated upper-body silhouette of plausible size.');
    walk(seed,2,3);
    const rows=Array.from({length:h},()=>({left:w,right:-1,count:0}));
    let top=h,bottom=-1,left=w,right=-1;
    for(let i=0;i<total;i++){
      if(map[i]!==3)continue;
      const x=i%w,y=Math.floor(i/w),row=rows[y];
      row.left=Math.min(row.left,x);row.right=Math.max(row.right,x);row.count++;
      top=Math.min(top,y);bottom=Math.max(bottom,y);
      left=Math.min(left,x);right=Math.max(right,x);
    }
    return {map,rows,top,bottom,left,right,background:flatten?'flat background removed':'source alpha'};
  }

  async function restoreNeck(output){
    const left=590,top=310,w=180,h=78;
    const patch=output.getImageData(left,top,w,h);
    const originalCtx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    originalCtx.canvas.width=w;originalCtx.canvas.height=h;
    const neutral=(data,i)=>data[i+3]>90&&Math.max(data[i],data[i+1],data[i+2])<180&&
      Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])<26;
    const center=(x,y)=>(y*w+x)*4;
    // A gray mannequin cap over a dark hollow is different from a rendered neck.
    const cap=center(90,12),hollow=center(90,40);
    if(!neutral(patch.data,cap)||patch.data[cap]<62||
      !neutral(patch.data,hollow)||patch.data[hollow]>40)return false;
    const base=await image(original('base'));
    originalCtx.drawImage(base,612,310,135,49,0,0,w,h);
    const skin=originalCtx.getImageData(0,0,w,h).data;
    for(let y=0;y<h;y++){
      const middle=center(90,y);
      if(!neutral(patch.data,middle))continue;
      let a=90,b=90;
      while(a>0&&neutral(patch.data,center(a-1,y)))a--;
      while(b<w-1&&neutral(patch.data,center(b+1,y)))b++;
      for(let x=a;x<=b;x++){
        const i=center(x,y),mix=Math.min(1,(x-a+1)/3,(b-x+1)/3,(h-y)/7);
        if(skin[i+3]<240)continue;
        for(let c=0;c<3;c++)patch.data[i+c]=Math.round(patch.data[i+c]*(1-mix)+skin[i+c]*mix);
      }
    }
    output.putImageData(patch,left,top);
    return true;
  }

  async function extract(processed,kind,profile){
    const source=await image(processed);
    const raster=document.createElement('canvas'),scale=Math.min(1,1100/Math.max(source.width,source.height));
    const w=raster.width=Math.round(source.width*scale),h=raster.height=Math.round(source.height*scale);
    const ctx=raster.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0,w,h);
    source.close?.();
    const pixels=ctx.getImageData(0,0,w,h);
    const {map,rows,top,bottom,left,right,background}=isolate(pixels,w,h);
    const span=right-left+1,depth=bottom-top+1;
    const neck=rows[top+Math.round(depth*.035)],shoulders=rows[top+Math.round(depth*.20)];
    const center=(neck.left+neck.right)/2,shoulderCenter=(shoulders.left+shoulders.right)/2;
    if(depth<90||span/depth<.42||span/depth>1.68||
       neck.count<5||shoulders.count<span*.48||Math.abs(center-shoulderCenter)>span*.14)
      throw Error('Quality check failed: neck and shoulders cannot be registered to the VELL body.');
    const centerHalf=Math.round(span*.105);
    let hem=bottom;
    for(;hem>top+depth*.49;hem--){
      let body=0;
      for(let x=Math.round(shoulderCenter)-centerHalf;x<=Math.round(shoulderCenter)+centerHalf;x++){
        if(map[hem*w+x]===3)body++;
      }
      if(body>=centerHalf*1.75)break;
    }
    if(hem<=top+depth*.49)
      throw Error('Quality check failed: the garment hem could not be located.');

    // Retain only the main silhouette and its antialiased boundary.
    for(let i=0;i<map.length;i++){
      if(map[i]===3)continue;
      const x=i%w;
      const edge=(x>0&&map[i-1]===3)||(x<w-1&&map[i+1]===3)||map[i-w]===3||map[i+w]===3;
      pixels.data[i*4+3]=edge&&!background.startsWith('flat')?Math.round(pixels.data[i*4+3]*.63):0;
    }
    ctx.putImageData(pixels,0,0);
    const cut=kind==='sweatshirt'?cuts.lounge:cuts.denim;
    const targetNeck=302,targetHem=Math.round(cut.y*height/542)+3;
    const sx=(profile?.width||(kind==='sweatshirt'?620:595))/span, sy=(targetHem-targetNeck)/(hem-top);
    if(sx/sy<.66||sx/sy>1.65)
      throw Error('Quality check failed: the registered silhouette would distort the garment.');
    const x=680-center*sx;
    const lowerScale=Math.min(sy*2.65,(cut.hand*height/542-34-targetHem)/Math.max(1,bottom-hem));
    const layer=surface(),output=layer.getContext('2d',{willReadFrequently:true});
    // Fit the collar/shoulder region separately and keep one mapping across the printed torso.
    const seam=top+(hem-top)*(profile?.seam||.34);
    const shoulderScale=profile?sy*Math.min(1.12,Math.max(.88,sx/sy)):sy;
    const torsoStart=targetNeck+(seam-top)*shoulderScale;
    const torsoScale=(targetHem-torsoStart)/(hem-seam);
    const segments=profile?[[top,seam,targetNeck,shoulderScale],[seam,hem,torsoStart,torsoScale]]:[[0,hem,targetNeck-top*sy,sy]];
    for(const [start,end,y,ratio] of segments)output.drawImage(raster,0,start,w,end-start,x,y,w*sx,(end-start)*ratio);
    if(h>hem)output.drawImage(raster,0,hem,w,h-hem,x,targetHem,w*sx,(h-hem)*lowerScale);

    // Trim torso overlap at the waistband while keeping the registered cuffs and hands.
    output.globalCompositeOperation='destination-in';
    const mask=surface(),maskCtx=mask.getContext('2d');
    maskCtx.scale(width/360,height/542);
    maskCtx.fill(upperPath({...cut,y:cut.y+2}));
    output.drawImage(mask,0,0);
    output.globalCompositeOperation='source-over';
    const neckRestored=await restoreNeck(output);
    const shoulderY=targetNeck+depth*.20*shoulderScale;
    const final=output.getImageData(0,0,width,height).data;
    let torso=0,foreground=0;
    for(let y=310;y<1230;y++){
      for(let x=350;x<1010;x++){
        if(final[(y*width+x)*4+3]<160)continue;
        foreground++;
        if(x>=533&&x<827&&y>=490&&y<900)torso++;
      }
    }
    if(torso<85_000||foreground<180_000||foreground>640_000)
      throw Error(`Quality check failed: insufficient body coverage after registration (torso ${torso}, silhouette ${foreground} pixels).`);
    return {
      blob:await png(layer),cut,upperPlate:true,
      anchors:{neck:[680,targetNeck],leftShoulder:[Math.round(x+shoulders.left*sx),Math.round(shoulderY)],
        rightShoulder:[Math.round(x+shoulders.right*sx),Math.round(shoulderY)],waist:[Math.round(x+shoulderCenter*sx),targetHem],
        chest:[Math.round(x+shoulderCenter*sx),Math.round(torsoStart+(targetHem-torsoStart)*.20)],
        leftElbow:[Math.round(x+left*sx),Math.round(targetHem-(targetHem-torsoStart)*.24)],
        rightElbow:[Math.round(x+right*sx),Math.round(targetHem-(targetHem-torsoStart)*.24)],
        leftHand:[Math.round(x+left*sx),Math.round(targetHem+(bottom-hem)*lowerScale*.80)],
        rightHand:[Math.round(x+right*sx),Math.round(targetHem+(bottom-hem)*lowerScale*.80)]},
      registration:{profile:profile?.name||'Legacy',background,neckRestored,collarScale:shoulderScale,torsoScale,aspectScale:sx/torsoScale,sourceBounds:[left,top,right,bottom],hem,scale:[sx,sy,lowerScale],torso,foreground}
    };
  }

  // The neckline and shoulder fall are measured separately from the printed torso.
  // This path accepts transparent fabric, with anatomy supplied by the local rig.
  async function fitFabric(processed,profileId,{offsetX=0,offsetY=0,shoulderWidth=100,crewNeckContour,edgeRefinement=false}={}){
    const profile=profiles[profileId];
    if(!profile||profile.sleeve!=='short')throw Error('Garment-only fitting is calibrated for short sleeves.');
    if(!Number.isInteger(offsetX)||Math.abs(offsetX)>32||!Number.isInteger(offsetY)||Math.abs(offsetY)>32||
      !Number.isInteger(shoulderWidth)||shoulderWidth<90||shoulderWidth>110)throw Error('Fitting adjustment exceeds the calibrated range.');
    const source=await image(processed),raster=document.createElement('canvas');
    const scale=Math.min(1,2048/Math.max(source.width,source.height));
    const w=raster.width=Math.round(source.width*scale),h=raster.height=Math.round(source.height*scale);
    const ctx=raster.getContext('2d',{willReadFrequently:true});
    try{ctx.drawImage(source,0,0,w,h)}finally{source.close?.()}
    const pixels=ctx.getImageData(0,0,w,h);
    const {map,rows,top,bottom,left,right,background}=isolate(pixels,w,h);
    if(background!=='source alpha')rejectFit('missing-alpha','Garment-only fitting requires transparent source fabric.');
    const depth=bottom-top+1,span=right-left+1;
    const shoulderRow=top+Math.round(depth*.23),shoulder=rows[shoulderRow];
    const center=Math.round((shoulder.left+shoulder.right)/2);
    let neckline=Array.from({length:Math.round(depth*.19)},(_,i)=>top+i)
      .find(y=>map[y*w+center]===3&&map[(y+1)*w+center]===3&&map[(y+2)*w+center]===3);
    let photoCollar;
    if(crewNeckContour!==undefined){
      // Experimental flat-lay only. Five user-supplied points mark the front inner
      // rim, from left attachment through the centre to the right attachment.
      if(profileId!=='tee'||!Array.isArray(crewNeckContour)||crewNeckContour.length!==5||
        !crewNeckContour.every(point=>Array.isArray(point)&&point.length===2&&
          point.every(value=>Number.isFinite(value)&&value>=0&&value<=1)))
        rejectFit('collar-landmarks','Mark five normalized points along the inner rim of a crew neck.');
      photoCollar=crewNeckContour.map(([u,v])=>[Math.round(u*(w-1)),Math.round(v*(h-1))]);
      const [first,,middle,,last]=photoCollar;
      if(photoCollar.some(([x,y],i)=>x<=left||x>=right||y<top||y>=top+depth*.19||
        i>0&&x-photoCollar[i-1][0]<span*.035)||
        center<=first[0]||center>=last[0]||Math.abs(middle[0]-center)>span*.06||
        last[0]-first[0]<span*.14||last[0]-first[0]>span*.4||
        middle[1]-Math.max(first[1],last[1])<depth*.03)
        rejectFit('collar-landmarks','The annotated rim does not match a closed crew-neck opening.');
      const contrast=(x,y)=>{
        let signed=0,count=0;
        for(let dx=-2;dx<=2;dx++){
          const before=((y-2)*w+x+dx)*4,after=((y+2)*w+x+dx)*4;
          if(pixels.data[before+3]<160||pixels.data[after+3]<160)continue;
          signed+=(pixels.data[after]*.2126+pixels.data[after+1]*.7152+pixels.data[after+2]*.0722)-
            (pixels.data[before]*.2126+pixels.data[before+1]*.7152+pixels.data[before+2]*.0722);
          count++;
        }
        return count?Math.abs(signed)/count:0;
      };
      const reach=Math.max(2,Math.round(depth*.008));
      photoCollar=photoCollar.map(([x,y],index)=>{
        if(index===0||index===4)return [x,y];
        let best=y,score=contrast(x,y);
        for(let dy=-reach;dy<=reach;dy++){
          const next=contrast(x,y+dy)-Math.abs(dy)*.65;
          if(next>score){score=next;best=y+dy;}
        }
        return [x,best];
      });
      neckline=photoCollar[2][1];
      if(photoCollar[1][1]<photoCollar[0][1]||photoCollar[3][1]<photoCollar[4][1]||
        neckline<Math.max(photoCollar[1][1],photoCollar[3][1]))
        rejectFit('collar-landmarks','The annotated rim must descend toward the center.');
    }
    if(depth<90||shoulder.count<span*.60||neckline===undefined||
      neckline<top+depth*.035||Math.abs(center-(left+right)/2)>span*.12)
      rejectFit('collar-landmarks','Quality check failed: collar opening and shoulders could not be located.');
    const hemRow=top+Math.round(depth*.91);
    if(rows[hemRow].count<span*.46||bottom>=h-2||left<2||right>=w-2)
      rejectFit('incomplete-outline','Quality check failed: the fabric outline is cropped or incomplete.');

    // Keep the dominant outline and its immediate antialias pixels. Internal holes are preserved.
    for(let i=0;i<map.length;i++){
      if(map[i]===3)continue;
      const x=i%w;
      if(!(x>0&&map[i-1]===3)&&!(x+1<w&&map[i+1]===3)&&map[i-w]!==3&&map[i+w]!==3)
        pixels.data[i*4+3]=0;
    }
    ctx.putImageData(pixels,0,0);
    if(photoCollar){
      // Remove the photographed back panel and label above the visible front rim.
      // Draw a geometric contour rather than recoloring the source fabric.
      const [left,[x1,y1],[x2,y2],[x3,y3],right]=photoCollar;
      const innerControl=([x,y],rimX,rimY)=>[2*rimX-(x+x2)/2,Math.min(y2,2*rimY-(y+y2)/2)];
      ctx.save();
      ctx.globalCompositeOperation='destination-out';
      ctx.beginPath();
      ctx.moveTo(left[0],top-1);ctx.lineTo(...left);
      ctx.quadraticCurveTo(...innerControl(left,x1,y1),x2,y2);
      ctx.quadraticCurveTo(...innerControl(right,x3,y3),...right);
      ctx.lineTo(right[0],top-1);ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const cut=cuts.denim;
    const registeredAnatomy=Boolean(photoCollar&&edgeRefinement);
    const targetNeck=(photoCollar&&!registeredAnatomy?380:372)+offsetY,targetShoulder=494+offsetY,targetHem=Math.round(cut.y*height/542)+8;
    const targetCenter=680+offsetX,torsoScale=(targetHem-targetShoulder)/(bottom+1-shoulderRow);
    const shoulderScale=(targetShoulder-targetNeck)/(shoulderRow-neckline);
    const sx=595/span*shoulderWidth/100;
    const nativeStart=targetNeck-(neckline-top)*shoulderScale;
    const start=registeredAnatomy?Math.max(312,nativeStart):nativeStart;
    const collarScale=(targetNeck-start)/(neckline-top);
    if([collarScale,shoulderScale,torsoScale].some(ratio=>sx/ratio<.60||sx/ratio>1.72))
      rejectFit('stretch-limit','Quality check failed: the required stretch exceeds the fitting limit.');
    const output=surface(),out=output.getContext('2d');
    if(start<312)rejectFit('face-occlusion','Quality check failed: the garment would cover the protected face.');
    const x=targetCenter-center*sx;
    if(registeredAnatomy){
      out.drawImage(raster,0,top,w,neckline-top,x,start,w*sx,targetNeck-start);
      out.drawImage(raster,0,neckline,w,shoulderRow-neckline,x,targetNeck,w*sx,targetShoulder-targetNeck);
    }else out.drawImage(raster,0,top,w,shoulderRow-top,x,start,w*sx,targetShoulder-start);
    out.drawImage(raster,0,shoulderRow,w,bottom+1-shoulderRow,x,targetShoulder,w*sx,targetHem-targetShoulder);
    raster.width=0;
    const torso=out.getImageData(552,480,256,440).data;
    const collar=out.getImageData(targetCenter-5,targetNeck-16,10,10).data;
    let covered=0;
    for(let i=3;i<torso.length;i+=4)covered+=Number(torso[i]>=220);
    if(covered<256*440*.98||collar.some((alpha,i)=>i%4===3&&alpha>30)){
      output.width=0;
      rejectFit('coverage','Quality check failed: the fitted fabric has a torso gap or covers the collar opening.');
    }
    let blob;
    try{blob=await png(output)}finally{output.width=0}
    return {processed,blob,cut,kind:profile.kind,characterId:'male',rig,quality:photoCollar?'experimental':'passed',garmentOnly:true,upperPlate:false,registeredAnatomy,
      anchors:{neck:[targetCenter,targetNeck],leftShoulder:[Math.round(x+shoulder.left*sx),targetShoulder],
        rightShoulder:[Math.round(x+shoulder.right*sx),targetShoulder],waist:[targetCenter,targetHem]},
      registration:{profile:profile.name,fitMethod:registeredAnatomy?'experimental-crew-neck-matte-v2':photoCollar?'experimental-crew-neck-v1':'fabric-v1',sourceBounds:[left,top,right,bottom],neckline,
        ...(photoCollar?{photoCollar}:{}),
        shoulderRow,offsetX,offsetY,shoulderWidth,scale:[sx,shoulderScale,torsoScale]}};
  }

  function largestInteriorGap(map,w,left,top,right,bottom){
    const boxWidth=right-left+3,boxHeight=bottom-top+3;
    const seen=new Uint8Array(boxWidth*boxHeight),queue=new Int32Array(seen.length);
    function enqueue(i){
      if(seen[i])return;
      const x=i%boxWidth,y=Math.floor(i/boxWidth);
      if(map[(top+y-1)*w+left+x-1]===3)return;
      seen[i]=1;queue[end++]=i;
    }
    let end=0;
    function area(start){
      end=0;enqueue(start);
      for(let read=0;read<end;read++){
        const i=queue[read],x=i%boxWidth;
        if(x>0)enqueue(i-1);
        if(x<boxWidth-1)enqueue(i+1);
        if(i>=boxWidth)enqueue(i-boxWidth);
        if(i+boxWidth<seen.length)enqueue(i+boxWidth);
      }
      return end;
    }
    area(0);
    let largest=0;
    for(let i=0;i<seen.length;i++)if(!seen[i])largest=Math.max(largest,area(i));
    return largest;
  }

  async function fitTrousers(photo,{stance=false}={}){
    if(!['image/png','image/jpeg','image/webp'].includes(photo.type)||photo.size>7*1024*1024)
      throw Error('Choose a PNG, JPEG or WebP under 7 MB.');
    const source=await image(photo);
    const raster=document.createElement('canvas');
    const scale=Math.min(1,2048/Math.max(source.width,source.height));
    const w=raster.width=Math.round(source.width*scale),h=raster.height=Math.round(source.height*scale);
    const ctx=raster.getContext('2d',{willReadFrequently:true});
    try{ctx.drawImage(source,0,0,w,h)}finally{source.close?.()}
    const pixels=ctx.getImageData(0,0,w,h);
    const {map,rows,top,bottom,left,right,background}=isolate(pixels,w,h);
    const depth=bottom-top+1,span=right-left+1;
    if(depth<200||!stance&&(depth/span<1.55||depth/span>3.7)||
      top<1||bottom>=h-1||left<1||right>=w-1)
      rejectFit('trousers-outline','Show the complete waistband and two full-length legs against a plain contrasting backdrop.');
    const waistRow=rows[top+Math.round(depth*.045)];
    const center=(waistRow.left+waistRow.right)/2;
    const waistWidth=waistRow.right-waistRow.left+1;
    if(waistRow.count<waistWidth*.92||(stance?depth/waistWidth<1.85||depth/waistWidth>3.7:waistWidth<span*.58))
      rejectFit('waist-landmarks','The waistband must face the camera and remain fully visible.');

    function legPair(y){
      const legs=[];
      for(let x=left;x<=right;x++){
        if(map[y*w+x]!==3)continue;
        const first=x;
        while(x<right&&map[y*w+x+1]===3)x++;
        if(x-first>span*.09)legs.push({x:(first+x)/2,width:x-first+1,left:first,right:x});
      }
      return legs.length===2&&legs[0].x<center&&legs[1].x>center&&legs[1].left-legs[0].right>=span*.022?legs:null;
    }
    const ankle=top+Math.round(depth*.91);
    const splitStart=top+Math.round(depth*.085);
    const splitEnd=top+Math.round(depth*(stance?.51:.57));
    const split=Array.from({length:splitEnd-splitStart},(_,i)=>splitStart+i)
      .find(y=>legPair(y)&&legPair(y+3)&&legPair(y+6));
    if(split===undefined||split>top+depth*.50)
      rejectFit('crotch-landmarks','The crotch and leg separation could not be registered.');

    const knee=stance?split+Math.round((ankle-split)*.52):top+Math.round(depth*.57);
    const knees=legPair(knee),ankles=legPair(ankle);
    if(!knees||!ankles||Math.min(...ankles.map(a=>a.width))/Math.max(...ankles.map(a=>a.width))<.66)
      rejectFit('leg-landmarks','Separate both trouser legs and keep both hems at similar heights.');

    const gap=largestInteriorGap(map,w,left,top,right,bottom);
    if(gap>Math.max(10,span*depth*.00035))rejectFit('interior-mask-holes','The trouser mask contains holes. Try a clearer photo.');

    const target=cuts.denim;
    const sx=(target.right-target.left)*width/360/waistWidth;
    const targetCenter=(target.left+target.right)*width/720;
    const yAnchors=[top,split,knee,bottom+1];
    const belt=target.y-4,hem=509;
    const fork=Math.min(307,Math.max(276,belt+(hem-belt)*(split-top)/depth));
    const fitY=y=>Math.round(y*height/542);
    let fittedY=[belt,fork,396,hem].map(fitY);
    const shoeCenters=[148,207].map(x=>x*width/360);
    const maxLegWidth=Math.max(...[...knees,...ankles].map(leg=>leg.width));
    const legScale=stance?Math.min(sx,(shoeCenters[1]-shoeCenters[0]-20)/maxLegWidth):sx;
    const measure=positions=>positions.slice(1).map((y,i)=>(y-positions[i])/(yAnchors[i+1]-yAnchors[i]));
    const withinStretch=ratio=>ratio>=.55&&ratio<=1.8;
    const ease=t=>t*t*(3-2*t);
    const hipScale=t=>sx+(legScale-sx)*ease(t);
    let seamSlopes;
    function smoothStance(positions){
      const lengths=yAnchors.slice(1).map((y,i)=>y-yAnchors[i]),average=measure(positions);
      const tangent=i=>{
        const left=lengths[i-1],right=lengths[i],a=left+2*right,b=2*left+right;
        return (a+b)/(a/average[i-1]+b/average[i]);
      };
      const slopes=[average[0],tangent(1),tangent(2),average[2]];
      for(let i=0;i<lengths.length;i++){
        const start=slopes[i],end=slopes[i+1],mean=average[i];
        // Check the local derivative across the span, including both joins.
        // Mean scale alone can hide a localized pinch caused by smoothing.
        for(let sample=0;sample<=32;sample++){
          const t=sample/32;
          const vertical=start+t*(6*mean-4*start-2*end+t*(3*start+3*end-6*mean));
          if(!withinStretch((i===0?hipScale(t):legScale)/vertical))return null;
        }
      }
      return slopes;
    }
    if(stance){
      // Keep crotch and knees inside anatomical bands, then select the fit
      // closest to the existing rig anchors with continuous, bounded stretching.
      let best=Infinity;
      for(let hip=276;hip<=322;hip++){
        for(let kneeY=384;kneeY<=408;kneeY++){
          const candidate=[belt,hip,kneeY,hem].map(fitY);
          const distance=(hip-fork)**2+(kneeY-396)**2;
          if(distance>=best)continue;
          const slopes=smoothStance(candidate);
          if(!slopes)continue;
          fittedY=candidate;seamSlopes=slopes;best=distance;
        }
      }
    }
    const scales=measure(fittedY);
    // Blend only the change in vertical scale near each registration joint.
    // The transition matches both adjacent lines and stays between their slopes.
    const mapRow=(row,segment)=>{
      if(stance){
        for(const joint of [1,2]){
          const sourceY=yAnchors[joint];
          const radius=Math.min(12,(sourceY-yAnchors[joint-1])/6,(yAnchors[joint+1]-sourceY)/6);
          const t=row-(sourceY-radius);
          if(t>=0&&t<=2*radius){
            const before=scales[joint-1],after=scales[joint];
            return fittedY[joint]-radius*before+before*t+(after-before)*t*t/(4*radius);
          }
        }
      }
      return fittedY[segment]+(row-yAnchors[segment])*scales[segment];
    };
    const offset=pair=>pair.map((leg,i)=>shoeCenters[i]-(targetCenter+(leg.x-center)*legScale));
    const legOffset=offset(ankles),kneeOffset=offset(knees);
    const shear=Math.max(...kneeOffset.map((value,i)=>Math.max(
      Math.abs(value)/(fittedY[2]-fittedY[1]),Math.abs(legOffset[i]-value)/(fittedY[3]-fittedY[2])
    )));
    if(stance?(background!=='source alpha'||shear>.85||legScale/sx<.58||!seamSlopes):
      Math.max(...legOffset.map(Math.abs))>62||!scales.every(sy=>withinStretch(sx/sy)))
      rejectFit('stance-stretch','This silhouette would need too much stretching or falls outside the shoe positions.');
    function projectStance(row,segment){
      const length=yAnchors[segment+1]-yAnchors[segment],t=(row-yAnchors[segment])/length;
      const y=fittedY[segment],delta=fittedY[segment+1]-y;
      const entry=seamSlopes[segment]*length,exit=seamSlopes[segment+1]*length;
      return Math.round(y+t*(entry+t*(3*delta-2*entry-exit+t*(entry+exit-2*delta))));
    }

    for(let i=0;i<map.length;i++){
      if(map[i]===3)continue;
      const x=i%w;
      const edge=(x>0&&map[i-1]===3)||(x+1<w&&map[i+1]===3)||map[i-w]===3||map[i+w]===3;
      if(!edge||background!=='source alpha')pixels.data[i*4+3]=0;
    }
    ctx.putImageData(pixels,0,0);
    const output=surface(),out=output.getContext('2d');
    const x=targetCenter-center*sx;
    if(stance){
      for(let row=top;row<split;row++){
        const factor=hipScale((row-top)/(split-top));
        const y=projectStance(row,0),next=projectStance(row+1,0);
        if(next>y)out.drawImage(raster,0,row,w,1,targetCenter-center*factor,y,w*factor,next-y);
      }
    }else out.drawImage(raster,0,top,w,split-top,x,fittedY[0],w*sx,fittedY[1]-fittedY[0]);
    // Each lower leg moves gradually toward its own shoe. Preserve the original
    // widths and keep the upper join fixed so the crotch and pockets stay intact.
    const half=Math.round(center);
    for(let segment=1;segment<scales.length;segment++){
      const start=yAnchors[segment],end=yAnchors[segment+1],sy=scales[segment];
      for(let row=start;row<end;row++){
        const y=stance?projectStance(row,segment):Math.round(fittedY[segment]+(row-start)*sy);
        const next=stance?projectStance(row+1,segment):Math.round(fittedY[segment]+(row+1-start)*sy);
        if(next===y)continue;
        if(stance){
          const t=Math.min(1,(row-start)/(Math.min(ankle,end)-start));
          const blend=t*t*(3-2*t);
          for(let side=0;side<2;side++){
            const begin=side?half:0,span=side?w-half:half;
            const shift=segment===1?kneeOffset[side]*blend:kneeOffset[side]+(legOffset[side]-kneeOffset[side])*t;
            const destination=targetCenter+(begin-center)*legScale+shift;
            out.drawImage(raster,begin,row,span,1,destination,y,span*legScale,next-y);
          }
        }else{
          const t=Math.min(1,(row-split)/(ankle-split)),shift=t*t*(3-2*t);
          out.drawImage(raster,0,row,half,1,x+legOffset[0]*shift,y,half*sx,next-y);
          out.drawImage(raster,half,row,w-half,1,x+half*sx+legOffset[1]*shift,y,(w-half)*sx,next-y);
        }
      }
    }
    raster.width=0;
    let blob;
    try{blob=await png(output)}finally{output.width=0}
    const sourceLeg=(pair,y)=>pair.map(a=>[a.x,y]);
    return {blob,processed:photo,cut:target,kind:'trousers',characterId:'male',rig,quality:stance?'benchmark-only':'passed',
      anchors:{waist:[center,top],knees:sourceLeg(knees,knee),ankles:sourceLeg(ankles,ankle)},
      occlusion:{hips:true,legs:true,shoes:'denim'},
      registration:{fitMethod:stance?'trousers-stance-lab-v2':'trousers-v1',background,sourceBounds:[left,top,right,bottom],split,largestInteriorGap:gap,scales:[sx,...scales],legOffset,...(stance?{legScale,kneeOffset,shear,fittedY,seamSlopes}:{})}};
  }

  async function stageExperiment(source,profile){
    const form=new FormData();
    form.set('garment',source,source.name||'garment.jpg');form.set('profile',profile);
    const response=await fetch('/api/garments/experiment?action=stage',{method:'POST',body:form});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Could not stage garment');
    return result.id;
  }

  async function storedImage(part){
    const response=await fetch('/api/garments/recovery?image='+encodeURIComponent(part));
    if(!response.ok){
      const failure=await response.json().catch(()=>null);
      throw Error(failure?.error||'The saved garment could not be loaded');
    }
    return response.blob();
  }

  async function processStored(processed,kind,profileId){
    if(!Object.hasOwn(tops,kind))throw Error('Choose a supported top');
    const profile=profileId?profiles[profileId]:null;
    if(profileId&&!profile)throw Error('Unknown garment profile');
    const layer=await extract(processed,profile?.kind||kind,profile);
    return {processed,...layer,kind,characterId:'male',rig,
      occlusion:{headLocked:true,waist:layer.cut.y,handEnd:layer.cut.hand,upper:layer.cut},quality:'passed'};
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
    for(const [key,value] of Object.entries({stage:'compile',category:kind,consent:'yes',modelId:'male',model:'gpt-image-2.6-sunburst'}))form.set(key,value);
    form.set('garment',source);
    const response=await fetch('/api/garments/edit',{method:'POST',body:form});
    if(!response.ok){
      const failure=await response.json();
      const status=failure.status?'OpenAI HTTP '+failure.status:null;
      throw Error([failure.error,status,failure.code||failure.type,failure.param,failure.checkpoint,
        failure.providerRequestId||failure.requestId||response.headers.get('X-Request-Id')].filter(Boolean).join(' · '));
    }
    return processStored(await response.blob(),kind);
  }

  const baseImages=new Map();
  const composites=new Map();
  const cacheLimit=(navigator.deviceMemory||4)<=2?3:6;
  const metrics=[];
  function mark(stage,start){
    metrics.push({stage,ms:Math.round((performance.now()-start)*10)/10});
    if(metrics.length>80)metrics.shift();
  }
  function forget(cache,key){cache.delete(key)}
  function base(name){
    if(!baseImages.has(name)){
      const pending=image(original(name)).catch(error=>{forget(baseImages,name);throw error});
      baseImages.set(name,pending);
    }
    return baseImages.get(name);
  }
  function remember(key,blob){
    composites.delete(key);
    composites.set(key,Promise.resolve(blob));
    if(composites.size>cacheLimit)composites.delete(composites.keys().next().value);
  }
  async function composite(key,load,bottom,loadBottom){
    const hit=composites.get(key);
    if(hit){composites.delete(key);composites.set(key,hit);return hit}
    const pending=(async()=>{
      const start=performance.now(),[layer,personal]=await Promise.all([load(),loadBottom?.()]);
      mark('layer cache or download',start);
      return compose(layer,bottom,personal);
    })().catch(error=>{if(composites.get(key)===pending)forget(composites,key);throw error});
    composites.set(key,pending);
    if(composites.size>cacheLimit)forget(composites,composites.keys().next().value);
    return pending;
  }
  async function compose(layer,bottom,personal){
    const target=layer?.cut||cuts.denim,rawLower=personal?.cut||cuts[bottom];
    const registered=layer?.registeredAnatomy===true&&layer.quality==='experimental';
    const lower=registered&&rawLower&&!personal?{...rawLower,y:rawLower.y+4}:rawLower;
    if(!lower||layer&&layer.rig!==rig||personal&&(personal.rig!==rig||personal.kind!=='trousers'))
      throw Error('This garment frame is incompatible');
    const decodeStart=performance.now();
    const personalImage=personal?image(personal.blob):null, layerImage=layer?image(layer.blob):null;
    let canvas;
    try{
      const [pants,body,top,shoes]=await Promise.all([
        personalImage||base(bottom),base('base'),layerImage||base('denim'),personal?base('denim'):null
      ]);
      mark('decode',decodeStart);
      const drawStart=performance.now();
      canvas=surface();
      const ctx=canvas.getContext('2d');
      ctx.scale(width/360,height/542);
      const sy=(542-target.y)/(542-lower.y),sx=(target.right-target.left)/(lower.right-lower.left);
      if(personal){
        ctx.save();
        ctx.clip(new Path2D('M120 502H173V542H120Z M185 502H238V542H185Z'));
        ctx.drawImage(shoes,0,0,360,542);
        ctx.restore();
        ctx.save();
        ctx.translate(target.left-sx*lower.left,target.y-sy*lower.y);
        ctx.scale(sx,sy);
        ctx.drawImage(pants,0,0,360,542);
        ctx.restore();
      }else{
        ctx.save();
        ctx.beginPath();
        const waist=registered?target.y:target.y-2;
        ctx.moveTo(target.left,waist);ctx.lineTo(target.right,waist);
        ctx.lineTo(target.right+4,target.hand);ctx.lineTo(360,target.hand);
        ctx.lineTo(360,542);ctx.lineTo(0,542);ctx.lineTo(0,target.hand);
        ctx.lineTo(target.left-4,target.hand);ctx.closePath();ctx.clip();
        ctx.translate(target.left-sx*lower.left,target.y-sy*lower.y);
        ctx.scale(sx,sy);
        ctx.drawImage(pants,0,0,360,542);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation='source-atop';
      const shadow=ctx.createLinearGradient(0,target.y-2,0,target.y+9);
      shadow.addColorStop(0,'rgba(20,12,8,.22)');
      shadow.addColorStop(.45,'rgba(20,12,8,.09)');
      shadow.addColorStop(1,'rgba(20,12,8,0)');
      // The upper plate supplies the hands. Keep the contact shadow within the trousers.
      ctx.fillStyle=shadow;
      ctx.fillRect(target.left,target.y-2,target.right-target.left,11);
      ctx.restore();

      ctx.save();
      ctx.clip(upperPath(target));
      if(layer?.garmentOnly)FixedGarmentRig.draw(ctx,body,'anatomy',registered);
      else if(!layer?.upperPlate){
        ctx.drawImage(layer?body:top,0,0,360,542);
      }
      ctx.restore();
      if(layer)ctx.drawImage(top,0,0,360,542);
      if(layer?.garmentOnly)FixedGarmentRig.draw(ctx,body,'hands');
      // Always take the original face and hair from the same plate.
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,360,82);ctx.clip();
      ctx.clearRect(0,0,360,82);ctx.drawImage(body,0,0,360,542);
      ctx.restore();
      mark('compose',drawStart);
      const encodeStart=performance.now();
      const blob=await png(canvas);
      mark('PNG encode',encodeStart);
      return blob;
    }finally{
      // Closing the temporary layers also covers a different input failing to decode.
      personalImage?.then(bitmap=>bitmap.close?.(),()=>{});
      layerImage?.then(bitmap=>bitmap.close?.(),()=>{});
      if(canvas)canvas.width=0;
    }
  }

  return {remember,stageExperiment,profiles,fitFabric,fitTrousers,maskPath:upperPath,mark,metrics,composite,tops,bottoms,preview,compile,compose,storedImage,processStored};
})();
