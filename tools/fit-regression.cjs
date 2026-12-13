const {createCanvas,Path2D,ImageData,Image}=require('@napi-rs/canvas'),fs=require('fs'),vm=require('vm');
async function loadImage(v){const {data,info}=await require("sharp")(v).ensureAlpha().raw().toBuffer({resolveWithObject:true});const c=createCanvas(info.width,info.height);c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data),info.width,info.height),0,0);return c}
globalThis.Path2D=Path2D;
globalThis.document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')],{type:'image/png'}));return c},documentElement:{dataset:{}}};
globalThis.createImageBitmap=async b=>{const img=await loadImage(Buffer.from(await b.arrayBuffer()));img.close=()=>{};return img};
globalThis.Image=class {set src(v){this.path=v.replace(/^\//,'')} async decode(){this.img=await loadImage(this.path);return this.img}};
for(const name of ['garment-only','garment-compiler','directfit'])vm.runInThisContext(fs.readFileSync('studio/'+name+'.js','utf8').replace('await result.decode();','return await result.decode();').replace('img.decode().then(()=>img)','img.decode()'));
// Run from repository root with @napi-rs/canvas and sharp on NODE_PATH.
// Supply the private evidence directory, with France-71.png in v49/.
// No network, no upload, no mutation of stored garments.
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(process.argv[2]),asset='studio/assets/';
const input=f=>new Blob([fs.readFileSync(f)]);
const save=async(name,b)=>fs.writeFileSync(path.join(root,name+'.png'),Buffer.from(await b.arrayBuffer()));
function fixture(collar,cuff){
  const c=createCanvas(1024,1536),g=c.getContext('2d');
  g.fillStyle='#235480';
  g.fill(new Path2D('M430 240 '+collar+' L594 240 L787 308 L856 '+cuff+
    ' l-130 28 -17 -65 35 510 H280 l35 -510 -17 65 -130 -28 69 '+(308-cuff)+' Z'));
  g.fillStyle='#efe6dc';g.fillRect(385,435,254,28);
  return new Blob([c.toBuffer('image/png')]);
}
async function run(){
  const cases=[
    ['Maccabi',input(asset+'contract/maccabi.png'),'tee'],
    ['France',input(path.join(root,'v49/France-71.png')),'jersey'],
    ['FranceOld',input(asset+'contract/france.png'),'jersey'],
    ['Catalog',input(asset+'male/denim.webp'),'tee'],
    ['RigFixture',input(asset+'male/directfit-shirt.webp'),'tee'],
    ['Round',fixture('C430 345 594 345 594 240',545),'tee'],
    ['Deep',fixture('L512 406',545),'tee'],
    ['Short',fixture('L512 329',428),'tee']
  ];
  for(const name of fs.readdirSync(root).filter(n=>/^stored-[a-z0-9]+\.png$/.test(n)))
    cases.push([name.slice(0,-4),input(path.join(root,name)),'tee']);
  const results=[];
  for(const [name,raw,profile] of cases){
    const row={name,hash:await DirectFit.digest(raw),visual:'pending',renders:{}};
    results.push(row);
    try{
      if(['Round','Deep','Short'].includes(name))await save(name+'-raw',raw);
      row.contract=await GarmentContract.check(raw,profile);
      GarmentContract.requirePass(row.contract);
      const layer=await GarmentCompiler.processStored(raw,'shirt',profile);
      await save(name+'-layer',layer.blob);
      const direct=await DirectFit.register(raw,'shirt',null,profile);
      for(const b of ['denim','night','street']){
        try{
          const lab=await GarmentCompiler.compose(layer,b);
          const key=[row.hash,b].join('/'),states=[];
          const render=()=>GarmentCompiler.composite(key,async()=>layer,b,null,state=>states.push(state));
          const studio=await render(),cached=await render();
          const alt=await DirectFit.compose(direct,b);
          const info=await DirectFit.diagnostics(lab);
          row.renders[b]={...info,studio:await DirectFit.digest(studio),direct:await DirectFit.digest(alt),states};
          await save(name+'-'+b,lab);
          const file=path.join(root,'v49',name+'-'+b+'.png');
          if(fs.existsSync(file)){
            const pixels=async bytes=>require('sharp')(bytes).ensureAlpha().raw().toBuffer();
            const old=await pixels(file),current=await pixels(Buffer.from(await lab.arrayBuffer()));
            let union=0,both=0,protectedChanges=0;
            for(let i=3;i<old.length;i+=4){
              const x=(i>>2)%1360,y=Math.floor((i>>2)/1360);
              union+=+(old[i]>128||current[i]>128);both+=+(old[i]>128&&current[i]>128);
              if(y<290||y>=1010||y>700&&(x<445||x>915)){
                for(let k=0;k<4;k++)if(Math.abs(old[i-k]-current[i-k])>2){protectedChanges++;break}
              }
            }
            const iou=both/union;
            row.renders[b].baseline={iou,protectedChanges};
            assert(iou>.965&&protectedChanges===0,'v49 protected pixels or silhouette regressed');
          }
          assert.deepEqual(states,['miss','hit']);assert.equal(studio,cached);
          assert.equal(info.compositeHash,row.renders[b].studio);
          assert.equal(info.compositeHash,row.renders[b].direct);
        }catch(e){row.renders[b]={...row.renders[b],failure:e.message}}
      }
    }catch(e){row.failure=e.message}
    row.passed=!row.failure&&Object.values(row.renders).length===3&&Object.values(row.renders).every(v=>!v.failure);
    console.log(name,row.passed,row.failure||row.renders.denim?.failure?.slice(0,130)||'');
    fs.writeFileSync(path.join(root,'benchmark.json'),JSON.stringify(results,null,2));
  }
  assert(results[0].passed&&results[1].passed);
  assert(!results[2].passed&&!results[3].passed);
  assert(results[5].passed&&!results[6].passed&&!results[7].passed);
}
run().catch(e=>{console.error(e);process.exitCode=1});
