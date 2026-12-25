import json,cv2 as cv,numpy as np
from pathlib import Path
from PIL import Image
import compiler as c
D=c.ROOT/'shorts/evidence';r=[]
for name,dx,dy,s in [('blue-twill',7,-10,1.0),('highcontrast-pattern',-8,12,.98),('light-denim',8,-13,1.025)]:
 p=D/name;raw=np.array(Image.open(p/'raw.png'));bg='black' if name=='light-denim' else 'gray'
 native=raw[:,6:697];B=np.median(native[:,:50].reshape(-1,3),0);M=np.array([[s,0,dx],[0,s,dy]])
 a=cv.warpAffine(native,M,(691,1536),borderValue=tuple(map(float,B)));raw[:,6:697]=a
 o=D/('transform-'+name);o.mkdir(exist_ok=True);Image.fromarray(raw).save(o/'raw.png')
 result=c.run(p/'fixture-product.jpg',o/'raw.png',bg,o/'compiled')
 g=np.array(Image.open(o/'compiled/garment-mask.png'))>127 if (o/'compiled/garment-mask.png').exists() else np.zeros(c.GRID,bool);truth=np.array(Image.open(p/'truth.png'))>127;iou=float((g&truth).sum()/max(1,(g|truth).sum()))
 r.append(dict(case=name,expected='visual_review',result=result['quality'],iou=iou,registration=result.get('registration',{}).get('robustCandidate',False)))
 print(r[-1],flush=True)
# Independently wrong geometry and wrong class must continue to reject.
p=D/'blue-twill';raw=np.array(Image.open(p/'raw.png'));base=raw[:,6:697].copy()
for name,shift,scale in [('large-shift',145,1.0),('large-scale',0,1.18)]:
 o=D/name;o.mkdir(exist_ok=True);a=raw.copy();a[:,6:697]=cv.warpAffine(base,np.array([[scale,0,shift],[0,scale,0]]),(691,1536),borderValue=(199,199,199));Image.fromarray(a).save(o/'raw.png')
 result=c.run(p/'fixture-product.jpg',o/'raw.png','gray',o/'compiled');r.append(dict(case=name,expected='reject',result=result['quality']));print(r[-1],flush=True)
(D/'robustness.json').write_text(json.dumps(r,indent=2))
