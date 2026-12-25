import json,subprocess,sys,hashlib,time
from pathlib import Path
from PIL import Image
import numpy as np
import compiler as c
D=c.ROOT/'shorts/evidence';results=json.loads((D/'validation.json').read_text());q=[]
# No previous real input photo used for calibration. Fixture product is the
# synthetic visible fabric only, a placeholder hash for offline module tests.
for f in results:
 p=D/f['name']
 if not p.exists():continue
 raw=p/'raw.png';src=p/'fixture-product.jpg'
 if not src.exists():Image.open(raw).crop((230,665,460,860)).save(src,quality=95)
 out=p/'compiled'
 if out.exists():raise RuntimeError('preserve prior results')
 r=c.run(src,raw,f['background'],out)
 mask=np.array(Image.open(out/'garment-mask.png'))>127 if (out/'garment-mask.png').exists() else np.zeros(c.GRID,bool)
 truth=np.array(Image.open(p/'truth.png'))>127
 iou=float((mask&truth).sum()/max(1,(mask|truth).sum()))
 q.append({'name':f['name'],'expected':f['expected'],'result':r['quality'],'maskIoU':iou,'seconds':r['processingSeconds'],'registrationPassed':r.get('registration',{}).get('robustCandidate',False),'note':'synthetic, not real output'})
 print(f['name'],r['quality'],round(iou,4),flush=True)
(D/'full-validation.json').write_text(json.dumps(q,indent=2))
