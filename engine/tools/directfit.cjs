const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    const errors=[],api=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url().includes('/api/')||r.url().includes('openai.com'))api.push(r.url())});
    await page.goto('http://localhost:3000/quality-lab?directfit=1');
    const report=await page.evaluate(async()=>{
      const img=await DirectFit.catalog('denim');
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      canvas.width=1360;canvas.height=2048;
      // Catalog fixture segmentation only. Keep the tee's original coordinates.
      ctx.clip(new Path2D('M597 313 Q675 429 762 313 L970 383 1000 586 854 613 874 958 Q675 992 471 958 L505 613 363 586 385 379Z'));
      ctx.drawImage(img,0,0);
      const raw=await new Promise(resolve=>canvas.toBlob(resolve));
      const bundle=await QualityBundle.prepare([{name:'source.png',blob:raw},{name:'result.png',blob:raw}],{model:'catalog-control'});
      const broken=new Uint8Array(await bundle.arrayBuffer());broken[60]^=1;
      try{await QualityBundle.read(new Blob([broken]));throw Error('Accepted corruption')}
      catch(e){if(!e.message.includes('Corrupt'))throw e}
      const files=new DataTransfer();
      files.items.add(new File([bundle],'control.zip'));lab('dfZip').files=files.files;
      await lab('dfReplay').onclick();
      const top=await DirectFit.register(raw,'shirt');
      const original=ctx.getImageData(530,460,300,350).data;
      const current=top.ctx.getImageData(530,460,300,350).data;
      if(original.some((v,i)=>v!==current[i]))throw Error('Chest pixels changed');
      const full=await (await fetch(img.src)).blob();
      for(const op of [()=>DirectFit.register(full,'shirt'),()=>DirectFit.compose(top,'night','tucked'),
        ()=>DirectFit.compose({...top,opaque:()=>false},'street'),()=>DirectFit.compose({...top,rig:'other'},'denim')]){
        let rejected=false;
        try{await op()}catch{rejected=true}
        if(!rejected)throw Error('Negative fixture passed');
      }
      return JSON.parse(lab('dfStatus').textContent);
    });
    console.log(report,errors,api);
    assert.equal(report.quality,'visual_review_pending');
    assert.deepEqual(errors,[]);assert.deepEqual(api,[]);
    const download=page.waitForEvent('download');
    await page.evaluate(()=>lab('dfExport').click());
    await (await download).saveAs('/tmp/directfit.zip');
    assert.equal(await page.locator('#dfGallery img[alt^="direct-"]').count(),2);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
