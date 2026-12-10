// Run after fit-female-catalog-tee.py: node engine/tools/check-female-layer.cjs OUTPUT_DIRECTORY
// Tests the production compositor with catalog artwork only.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

async function main(){
  const output=process.argv[2];
  assert.ok(output,'Provide the catalog fit output directory');
  const root=path.resolve(__dirname,'../..');
  const portable=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
  const browser=await chromium.launch({args:portable?.args,executablePath:portable?await portable.executablePath():process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    const master='/studio/assets/masters/VELL_Female_Body_Master_v1.png';
    const files=new Map([[master,path.join(root,master)],['/layer.png',path.join(output,'athletic-tee-layer.png')],['/reference.png',path.join(output,'female-regular-catalog-tee.png')]]);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      assert.equal(url.origin,'http://fixture.invalid');
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<title>Catalog composition QA</title>'});
      assert.ok(files.has(url.pathname),url.pathname);
      return route.fulfill({path:files.get(url.pathname)});
    });
    await page.goto('http://fixture.invalid');
    await page.addScriptTag({content:await fs.readFile(path.join(root,'studio/female-saved-fit.js'),'utf8')});
    const result=await page.evaluate(async master=>{
      const blob=async url=>(await fetch(url)).blob();
      const pixels=async source=>{
        const frame=await createImageBitmap(source);
        const c=document.createElement('canvas');c.width=frame.width;c.height=frame.height;
        const ctx=c.getContext('2d');ctx.drawImage(frame,0,0);frame.close();
        return ctx.getImageData(0,0,c.width,c.height).data;
      };
      const layer=await blob('/layer.png');
      const [actual,body,rgba,reference]=await Promise.all([FemaleSavedFit.compose(layer).then(pixels),blob(master).then(pixels),pixels(layer),blob('/reference.png').then(pixels)]);
      let changedOutside=0,changedFace=0,changedShirt=0,largeReferenceDifferences=0;
      for(let i=0;i<actual.length;i+=4){
        let differs=false,delta=0;
        for(let k=0;k<4;k++){differs||=actual[i+k]!==body[i+k];delta=Math.max(delta,Math.abs(actual[i+k]-reference[i+k]))}
        if(differs&&rgba[i+3]===0)changedOutside++;
        if(differs&&i<368*1360*4)changedFace++;
        if(differs&&rgba[i+3]>0)changedShirt++;
        if(delta>2)largeReferenceDifferences++;
      }
      return {changedOutside,changedFace,changedShirt,largeReferenceDifferences};
    },master);
    console.log(result);
    assert.equal(result.changedOutside,0);assert.equal(result.changedFace,0);
    assert.ok(result.changedShirt>150000);assert.ok(result.largeReferenceDifferences<200);
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
