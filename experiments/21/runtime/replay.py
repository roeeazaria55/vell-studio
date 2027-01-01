from pathlib import Path
import sys,json,time
from jobs import Jobs,sha
P=Path(__file__).resolve().parents[1]; ROOT=P/'compiler'
sys.path.insert(0,str(ROOT/'universal'))
from universal_compiler import compile_saved
q=Jobs(P/'run21')
cases=[]
for a in json.loads((ROOT/'historical/index.json').read_text()):
 if a['job']:
  cases.append((a['name'],ROOT/a['source'],ROOT/a['raw'],'tee' if a['category']=='upper' else 'pants',a['background'],ROOT/'engine/jobs'/a['job'],a['sourceSHA256'],a['rawSHA256'],'original'))
x=ROOT/'historical'
a=json.loads((ROOT/'waist/denim-replay/result.json').read_text())
cases.append(('denim-shorts',x/'denim-product.jpg',x/'denim-raw.png','shorts','gray',ROOT/'waist/denim-replay',a['sourceSHA256'],a['rawSHA256'],'original'))
for name,folder,kind,approved in [('closed-zip-hoodie','preflight-gootz','zip-hoodie','compiled-rc2b'),('open-jacket','preflight-open','open-jacket','compiled-rc5')]:
 p=ROOT/'outerwear'/folder
 metadata=json.loads((p/'preflight.json').read_text())
 ref=json.loads((p/approved/'result.json').read_text())
 cases.append((name,p/'product-clean.png',p/'raw.png',kind,'gray',p/approved,metadata['source']['cleanSHA256'],ref['rawSHA256'],'archived prepared crop; original full upload unavailable'))
reports=[]
with q.worker_lock():
 q.recover()
 for name,source,raw,kind,bg,ref,sh,rh,provenance in cases:
  start=time.monotonic()
  assert sha(source.read_bytes())==sh,(name,'source')
  assert sha(raw.read_bytes())==rh,(name,'raw')
  i=q.stage(source.read_bytes(),kind,bg);q.replay(i,raw.read_bytes());r=q.compile(i,compile_saved)
  dest=q.root/'candidates'/i/'compiled'
  names=['layer.bin','occlusion.bin']+(['opening.bin'] if kind=='open-jacket' else [])
  matches={f:(dest/f).is_file() and sha((dest/f).read_bytes())==sha((ref/f).read_bytes()) for f in names}
  x={'name':name,'job':i,'state':r['state'],'sameLayerBytes':matches,'sourceProvenance':provenance,'rawSHA256':rh,'sourceSHA256':sh,'error':r['error'],'seconds':round(time.monotonic()-start,2)}
  print(json.dumps(x),flush=True);reports.append(x)
  (P/'replay21.json').write_text(json.dumps(reports,indent=2))
