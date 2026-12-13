// Run on a local Quality Lab (data-lab="local"). No provider or API calls.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:1080,height:710}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname!=='localhost'||url.pathname.startsWith('/api/')){
        errors.push(url.pathname);return route.abort();
      }
      if(url.pathname==='/quality-lab'){
        const html=fs.readFileSync(path.resolve(__dirname,'../../quality-lab.html'),'utf8');
        return route.fulfill({contentType:'text/html',body:html.replace('<html lang="en">','<html lang="en" data-lab="local">')});
      }
      if(!url.pathname.startsWith('/studio/'))return route.abort();
      return route.fulfill({path:path.resolve(__dirname,'../..'+url.pathname)});
    });
    await page.goto('http://localhost:3000/quality-lab?directfit=1');
    const result=await page.evaluate(async()=>{
      const read=async key=>(await fetch('/studio/assets/contract/'+key+'.png')).blob();
      const good=await read('maccabi'),bad=await read('france');
      const rejected=await compareContract(bad,'tee');
      for(const attempt of [()=>DirectFit.register(bad,'shirt',good),()=>GarmentCompiler.processStored(bad,'shirt')]){
        try{await attempt();throw Error('Accepted France')}
        catch(e){if(!e.message.includes('fails garment-only contract'))throw e}
      }
      const layer=await GarmentCompiler.processStored(good,'shirt');
      const top=await DirectFit.register(good,'shirt');
      const direct=await DirectFit.compose(top,'denim');
      for(const choice of ['street','night'])await DirectFit.compose(top,choice);
      if(!direct.size||!layer.garmentOnly||layer.upperPlate)throw Error('Invalid fabric output');
      const gallery=document.createElement('div');
      const checks=[];
      for(const key of ['denim','night','street']){
        const render=await GarmentCompiler.compose(layer,key);
        checks.push(passedFrameCheck(await inspectRender(render,await originalFace())));
        const img=new Image();img.src=URL.createObjectURL(render);await img.decode();
        img.width=360;gallery.append(img);
      }
      const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1536;
      const ctx=canvas.getContext('2d'),img=await createImageBitmap(good);
      for(const [label,color,x,y,w,h] of [['opaque background','white',0,0,1024,1536],
        ['mannequin neck cap','gray',461,248,90,65],['arm-like geometry','blue',185,590,70,355],
        ['hand-like geometry','gray',190,970,80,90]]){
        ctx.clearRect(0,0,1024,1536);ctx.drawImage(img,0,0);
        ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
        const test=GarmentContract.inspect(ctx.getImageData(0,0,1024,1536));
        if(!test.failures.includes(label))throw Error('Missed '+label);
      }
      img.close();
      document.body.replaceChildren(gallery);document.body.style='margin:0;padding:0;max-width:none';
      gallery.style='display:flex;width:1080px';
      return {accepted:top.contract,rejected,checks};
    });
    console.log(result);
    assert.equal(result.accepted.passed,true);
    assert.ok(result.rejected.arms&&result.rejected.hands&&result.rejected.skin);
    assert.ok(result.rejected.failures.includes('mannequin neck cap'));
    assert.deepEqual(result.checks,[true,true,true]);
    assert.deepEqual(errors,[]);
    if(process.env.EVIDENCE)await page.locator('body > div').screenshot({path:process.env.EVIDENCE});
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
