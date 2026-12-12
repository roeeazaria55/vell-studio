from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import base64, hashlib, json, os, sys
root=Path(__file__).resolve().parents[2]
manifest=json.loads(Path(__file__).with_name('garment-photos.json').read_text())
if len(sys.argv)!=3 or sys.argv[2] not in ('baseline','perimeter','corners'):
    raise SystemExit('Usage: python engine/benchmark/run.py PHOTO_DIRECTORY baseline|perimeter|corners')
dest=Path(sys.argv[1]).resolve()
run=sys.argv[2]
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
  assert hashlib.sha256((dest/row['file']).read_bytes()).hexdigest()==row['sha256']
  result=page.evaluate("""async ({kind,file,flatPhoto,id,run})=>{
    const png=await(await fetch('/photo/'+(flatPhoto?(run==='corners'?'corners-':'segmented-')+id+'.png':file))).blob();
    const start=performance.now();
    try{
      const layer=await (kind==='top'?GarmentCompiler.fitFabric(png,'tee',{flatPhoto,id,run}):GarmentCompiler.fitTrousers(png));
      const fitMs=performance.now()-start;
      const frame=await GarmentCompiler.compose(kind==='top'?layer:null,'denim',kind==='bottom'?layer:undefined);
      const data=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(frame)});
      return {accepted:true,fitMs,data,registration:layer.registration};
    }catch(error){return {accepted:false,rejection:error.message,fitMs:performance.now()-start}}
  }""",{**row,'flatPhoto':run!='baseline','run':run})
  if result.get('data'):
   name=f"{run}-{row['id']}.png"
   (dest/name).write_bytes(base64.b64decode(result.pop('data')))
   result['render']=name
  report.append({**row,**result})
 assert not api,api
 browser.close()
(dest/f'{run}-results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
for split in ('development','validation'):
 for kind in ('top','bottom'):
  batch=[row for row in report if row['partition']==split and row['kind']==kind]
  print(split,kind,sum(row['accepted'] for row in batch),'/',len(batch))
