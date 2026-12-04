// From the repository root: node engine/tools/wardrobe-waist.cjs (Node 24, Playwright Chromium).
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {createHash, randomUUID} = require('node:crypto');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

async function run() {
  const root = path.resolve(__dirname,'../..');
  const {personalWardrobe} = await import(path.join(root,'engine/garments/wardrobe.mjs'));
  const db = new DatabaseSync(':memory:');
  for (const migration of ['0004_personal_wardrobe.sql', '0005_outfit_studio.sql'])
    db.exec(await readFile(path.join(root,'engine/drizzle', migration), 'utf8'));
  const identity = 'isolated-qa';
  const owner = createHash('sha256').update(identity).digest('hex');
  const id = randomUUID();
  db.prepare('INSERT INTO wardrobe_items VALUES (?,?,?,?,?,?)').run(owner,id,'QA catalog plate','shirt',1,'{}');
  db.prepare('INSERT INTO wardrobe_outfits VALUES (?,?,?)').run(owner,id,'street');
  db.prepare('INSERT INTO wardrobe_studio VALUES (?,?,?)').run(owner,JSON.stringify({source:'wardrobe',characterId:'male',look:0}),'[]');
  let plate;
  const env = {DB:{prepare(sql){return {bind(...args){
    const stmt = db.prepare(sql);
    return {first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),run:async()=>stmt.run(...args)};
  }}}}, BUCKET:{get:async key=>key==='wardrobe/'+owner+'/'+id+'/layer'?{body:plate}:null}};
  const unexpected = [];
  const server = createServer(async (req,res)=>{
    try {
      const url = new URL(req.url,'http://'+req.headers.host);
      if(url.pathname==='/api/wardrobe'){
        const chunks=[];
        for await(const chunk of req) chunks.push(chunk);
        const response=await personalWardrobe(new Request(url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}),env,identity);
        res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if(url.pathname.startsWith('/api/')) unexpected.push(url.pathname);
      const file=url.pathname==='/preview'?'index.html':url.pathname.slice(1);
      if(file!=='index.html'&&!file.startsWith('studio/'))return res.writeHead(404).end();
      let bytes=await readFile(path.join(root,file));
      if(file==='index.html')bytes=Buffer.from(bytes.toString().replace('<html lang="en">','<html lang="en" data-trial="owner">'));
      res.writeHead(200,{'Content-Type':({js:'text/javascript',css:'text/css',html:'text/html',webp:'image/webp'})[file.split('.').pop()]||'application/octet-stream'}).end(bytes);
    }catch(e){res.writeHead(500).end(String(e))}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let baseline; const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    const portable=process.env.CHROMIUM_MODULE ? (await import(process.env.CHROMIUM_MODULE)).default : null;
    browser=await chromium.launch({executablePath:portable ? await portable.executablePath() : process.env.CHROMIUM_PATH,args:portable?.args.filter(a=>a!=='--single-process')});
    // Controlled hem for the layer-order test, derived from public catalog pixels.
    const setup=await browser.newPage();
    const denim=await readFile(path.join(root,'studio/assets/male/denim.webp'));
    const png=await setup.evaluate(async data=>{
      const img=new Image();img.src='data:image/webp;base64,'+data;await img.decode();
      const c=document.createElement('canvas');c.width=1360;c.height=2048;
      c.getContext('2d').drawImage(img,0,0,1360,960,0,0,1360,960);
      return c.toDataURL('image/png').split(',')[1];
    },denim.toString('base64'));
    plate=Buffer.from(png,'base64');await setup.close();
    for(const mode of ['open then reload','fresh session']){
      const context=await browser.newContext();
      await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      const page=await context.newPage();
      await page.goto(origin+'/preview');
      for(const action of mode==='fresh session'?['open']:['open','reload']){
        if(action==='reload')await page.reload();
        try{await page.waitForFunction(expected=>{
          const fig=document.querySelector('#figs')?.lastElementChild;
          const img=fig?.querySelector('img');
          const shown=OutfitController.displayedOutfit?.wardrobeOutfit;
          return fig?.dataset.wornId===expected&&img?.complete&&img.naturalWidth===1360&&img.naturalHeight===2048&&shown?.topId===expected&&shown.trousers==='street';
        },id,{timeout:30000})}catch(e){console.error(await page.locator('#tryLog').textContent());throw e}
        const result=await page.evaluate(async id=>{
          const grab=im=>{
            const c=document.createElement('canvas');c.width=1360;c.height=2048;
            const x=c.getContext('2d');x.drawImage(im,0,0,1360,2048);
            return x.getImageData(610,930,140,70).data;
          };
          const shown=grab(document.querySelector('#figs').lastElementChild.querySelector('img'));
          const data=await GarmentEngine.read('male'),item=data.items.find(i=>i.id===id);
          const layer=await GarmentEngine.layer(item);
          const top=grab(await createImageBitmap(layer.blob));
          const denim=grab(await createImageBitmap(await GarmentCompiler.compose(layer,'denim')));
          let topEqual=0,opaque=0,lowerChanged=0,lowerOpaque=0;
          for(let p=0;p<140*70;p++){
            const i=p*4;
            if(p<140*29&&top[i+3]>=250){opaque++;if([0,1,2,3].every(k=>Math.abs(top[i+k]-shown[i+k])<=4))topEqual++}
            if(p>=140*32&&top[i+3]===0&&shown[i+3]>=250){lowerOpaque++;if([0,1,2].some(k=>Math.abs(shown[i+k]-denim[i+k])>2))lowerChanged++}
          }
          return {topEqual,opaque,lowerChanged,lowerOpaque,hash:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',shown)),b=>b.toString(16).padStart(2,'0')).join('')};
        },id);
        console.log(result);assert.ok(result.opaque>3000);assert.equal(result.opaque,result.topEqual);assert.ok(result.lowerChanged>1000);
        if(baseline)assert.equal(result.hash,baseline);else baseline=result.hash;
        console.log(mode,action,'rendered saved item with Cargo before interaction');
      }
      await context.close();
    }
    assert.deepEqual(unexpected,[]);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wardrobe_items').get().n,1);
  }finally{await browser?.close();server.closeAllConnections();server.close();db.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
