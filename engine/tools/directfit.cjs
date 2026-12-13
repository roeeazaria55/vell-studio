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
      const render=await createImageBitmap(await DirectFit.compose(top,'denim'));
      const read=(image,x,y,w,h)=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const pen=c.getContext('2d');
        pen.drawImage(image,-x,-y);
        return pen.getImageData(0,0,w,h).data;
      };
      for(const [key,...area] of [['base',0,0,1360,290],['base',373,1030,64,125],['denim',470,1250,420,765],['denim',472,1100,10,60]]){
        const before=read(await DirectFit.catalog(key),...area),after=read(render,...area);
        const changed=before.filter((v,i)=>v!==after[i]);
        if(changed.length)throw Error('Changed '+changed.length+' channels in protected patch '+area);
      }
      render.close();
      const pants=document.createElement('canvas');
      pants.width=1360;pants.height=2048;
      const pen=pants.getContext('2d');
      pen.drawImage(await DirectFit.catalog('night'),460,946,440,954,460,946,440,954);
      const lower=await DirectFit.register(await new Promise(resolve=>pants.toBlob(resolve)),'trousers');
      const paired=await createImageBitmap(await DirectFit.compose(top,lower));
      const leg=read(pants,515,1270,80,530);
      if(read(paired,515,1270,80,530).some((v,i)=>v!==leg[i]))throw Error('Trouser leg moved');
      paired.close();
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
    assert.deepEqual(report.failures,{street:'Incompatible waistband'});
    assert.equal(report.quality,'visual_review_pending');
    assert.deepEqual(errors,[]);assert.deepEqual(api,[]);
    await page.evaluate(()=>{
      lab('dfReason').value='Sleeve gap in control';
      lab('dfReject').click();
    });
    assert.equal(JSON.parse(await page.locator('#dfStatus').textContent()).quality,'rejected');
    const download=page.waitForEvent('download');
    await page.evaluate(()=>lab('dfExport').click());
    await (await download).saveAs('/tmp/directfit.zip');
    assert.equal(await page.locator('#dfGallery img[alt^="direct-"]').count(),2);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
