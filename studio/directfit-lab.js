'use strict';

if(new URLSearchParams(location.search).get('directfit')==='1'){
  lab('directfit').hidden=false;
  const gallery=lab('dfGallery'),status=lab('dfStatus'),save=lab('dfExport');
  const urls=[];
  const pair={},review=lab('dfReview'),checks=[...review.querySelectorAll('[type=checkbox]')];
  function show(label,blob){
    const box=document.createElement('figure'),img=new Image();
    box.textContent=label;
    img.alt=label;img.style.cssText='width:100%;height:auto;object-fit:contain';
    img.src=URL.createObjectURL(blob);urls.push(img.src);
    box.append(img);gallery.append(box);
  }
  async function crops(blob,entries){
    const image=await createImageBitmap(blob);
    try{
      for(const [name,x,y,w,h] of [
        ['collar',530,260,300,180],['shoulders',350,320,660,210],['logo',450,430,460,320],
        ['hands',330,940,700,285],['waist',410,855,540,235],['hem',410,935,540,140]
      ]){
        const canvas=document.createElement('canvas');
        canvas.width=w;canvas.height=h;
        canvas.getContext('2d').drawImage(image,x,y,w,h,0,0,w,h);
        const crop=await new Promise(resolve=>canvas.toBlob(resolve));
        show(name,crop);addImage(entries,name,crop);
      }
    }finally{image.close()}
  }
  lab('dfReplay').onclick=async()=>{
    lab('dfReplay').disabled=true;
    save.disabled=true;save.onclick=null;
    review.disabled=true;
    for(const check of checks)check.checked=false;
    lab('dfReason').value='';
    gallery.replaceChildren();
    for(const url of urls.splice(0))URL.revokeObjectURL(url);
    status.textContent='Processing locally…';
    const start=performance.now(),entries=[],kind=lab('dfKind').value;
    const report={engine:DirectFit.version,rig:DirectFit.rig,category:kind,providerCalls:0,quality:'rejected',failures:{}};
    delete pair[kind];
    function add(name,blob){
      if(blob){addImage(entries,name,blob);show(name,blob)}
    }
    try{
      const zip=lab('dfZip').files[0],id=lab('caseSelect').value;
      const data=zip?await QualityBundle.read(zip):await readStored(id).then(([source,result])=>({source,result,meta:storedMetadata(id)}));
      const {source,result:raw,meta}=data,fabric=lab('dfMask').files[0]||data.fabric;
      Object.assign(report,{model:meta.model??null,promptVersion:meta.promptVersion??null,usage:meta.usage??null,
        providerRequestId:meta.providerRequestId??null,caseId:meta.caseId??null,ownerId:null,
        sourceHash:source?await QualityBundle.digest(await source.arrayBuffer()):null,outputHash:await QualityBundle.digest(await raw.arrayBuffer())});
      add('source',source);add('result',raw);add('fabric',fabric);
      add('rig',await (await fetch((await DirectFit.catalog('base')).src)).blob());
      const selected=kind==='shirt'?(meta.profile||'tee'):kind;
      report.contract=await compareContract(raw,selected);
      const layer=await DirectFit.register(raw,kind,fabric,selected);
      add('registered-layer',layer.blob);add('alpha-mask',await alphaMask(layer.blob));
      Object.assign(report,{assetId:await QualityBundle.digest(await layer.blob.arrayBuffer()),anchors:layer.anchors,
        occlusion:{mode:'untucked',hands:'foreground'},trace:layer.trace,quality:layer.quality,scale:layer.scale});
      pair[kind]={...layer,assetId:report.assetId};
      report.compositions=[];
      let first=true;
      for(const key of [...(kind==='shirt'?Object.keys(GarmentCompiler.bottoms):[]),...(pair.shirt&&pair.trousers?['personal']:[])]){
        try{
          const result=await DirectFit.compose(pair.shirt,key==='personal'?pair.trousers:key);
          add('direct-'+key,result);
          report.compositions.push({fit:await DirectFit.diagnostics(result),shirt:pair.shirt.assetId,trousers:key==='personal'?pair.trousers.assetId:key});
          if(first){first=false;await crops(result,entries)}
        }catch(e){report.failures[key]=e.message}
      }
    }catch(e){report.failures[kind]=e.message}
    finally{
      if(Object.keys(report.failures).length){
        report.quality='rejected';
        report.trace=[...(report.trace||[]),'rejected'];
      }else if(report.compositions?.length){
        report.trace=[...report.trace,'technical_validation_passed','visual_review_pending'];
        report.quality='visual_review_pending';
      }
      report.localMs=Math.round(performance.now()-start);
      status.textContent=JSON.stringify(report,null,2);
      review.disabled=report.quality!=='visual_review_pending';
      lab('dfApprove').disabled=!report.sourceHash||!report.compositions?.length;
      function decide(accepted){
        const reason=lab('dfReason').value.trim();
        if(accepted&&(!checks.every(check=>check.checked)||reason)){
          status.textContent='Check all criteria and clear the failure category before approval.';return;
        }
        if(!accepted&&!reason){status.textContent='Enter the failure category.';return}
        report.quality=accepted?'visual_approved':'rejected';
        report.trace.push(report.quality);
        if(!accepted){report.failures.visual=reason;delete pair[kind]}
        review.disabled=true;
        status.textContent=JSON.stringify(report,null,2);
      }
      lab('dfApprove').onclick=()=>decide(true);
      lab('dfReject').onclick=()=>decide(false);
      save.disabled=!report.outputHash;
      save.onclick=async()=>{
        try{download(await QualityBundle.prepare(entries,report),'vell-directfit.zip')}
        catch(e){status.textContent=e.message}
      };
      lab('dfReplay').disabled=false;
    }
  };
}
