from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import base64, hashlib, json, os
import argparse
root=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description="Evaluate frozen garment input through the browser compositor.")
parser.add_argument("photo_directory",type=Path)
parser.add_argument("run",choices=("baseline","perimeter","corners","hybrid"))
parser.add_argument("--manifest",type=Path,default=Path(__file__).with_name("garment-photos.json"))
options=parser.parse_args()
manifest=json.loads(options.manifest.read_text())
dest=options.photo_directory.resolve()
run=options.run
preparation={row["id"]:row for row in json.loads((dest/"hybrid-preparation.json").read_text())} if run=="hybrid" else {}
if run=='hybrid' and set(preparation)!={row['id'] for row in manifest['cases']}:
    raise ValueError('Preparation results do not match this benchmark manifest.')
report=[]
types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
 page=browser.new_page()
 api=[]
 def route(r):
  url=urlsplit(r.request.url)
  if url.netloc!='fixture.test':return r.abort()
  if url.path.startswith('/api/'):
   api.append(url.path)
   return r.fulfill(status=404)
  if url.path.startswith('/photo/'):file=dest/url.path.rsplit('/',1)[1]
  else:file=root/('quality-lab.html' if url.path=='/quality-lab' else url.path[1:])
  if not file.is_file():return r.fulfill(status=404)
  if url.path=='/quality-lab':return r.fulfill(body=file.read_text().replace('<html lang="en">','<html lang="en" data-lab="local">'),content_type='text/html')
  return r.fulfill(path=str(file),content_type=types.get(file.suffix,'application/octet-stream'))
 page.route('**/*',route)
 page.goto('https://fixture.test/quality-lab')
 for row in manifest['cases']:
  if hashlib.sha256((dest/row['file']).read_bytes()).hexdigest()!=row['sha256']:
   raise ValueError(f"Unexpected source bytes for {row['file']}")
  prepared=preparation.get(row['id'])
  if prepared and not prepared['prepared']:
   report.append({**row,**prepared,'accepted':False,'stage':'preparation'})
   continue
  result=page.evaluate("""async ({kind,file,id,run})=>{
    const png=await(await fetch('/photo/'+(run!=='baseline'?({corners:'corners-',hybrid:'hybrid-'}[run]||'segmented-')+id+'.png':file))).blob();
    const start=performance.now();
    let stage='fit';
    try{
      const layer=await (kind==='top'?GarmentCompiler.fitFabric(png,'tee'):GarmentCompiler.fitTrousers(png));
      const fitMs=performance.now()-start;
      stage='composition';
      const frame=await GarmentCompiler.compose(kind==='top'?layer:null,'denim',kind==='bottom'?layer:undefined);
      const data=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(frame)});
      return {accepted:true,fitMs,data,registration:layer.registration};
    }catch(error){return {accepted:false,stage,code:error.fitCode||null,rejection:error.message,fitMs:performance.now()-start}}
  }""",{**row,'run':run})
  if result.get('data'):
   name=f"render-{run}-{row['id']}.png"
   (dest/name).write_bytes(base64.b64decode(result.pop('data')))
   result['render']=name
  report.append({**row,**(prepared or {}),**result})
 assert not api,api
 browser.close()
(dest/f'{run}-results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
for split in dict.fromkeys(row['partition'] for row in report):
 for kind in ('top','bottom'):
  batch=[row for row in report if row['partition']==split and row['kind']==kind]
  print(split,kind,'prepared',sum(row.get('prepared',False) for row in batch),'composed',sum(row['accepted'] for row in batch),'of',len(batch))
