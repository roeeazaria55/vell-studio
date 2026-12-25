"""Ground-truth synthetic fixture benchmark and saved-raw rejection cases.
Never presented as generated shorts or new-item generalization. Zero API.
"""
import sys,json,time
from pathlib import Path
from PIL import Image
import cv2 as cv,numpy as np
from scipy import ndimage as nd
import compiler as c
root=Path(__file__).resolve().parents[1];D=root/'shorts/evidence';D.mkdir(exist_ok=True)
Y,X=c.Y,c.X;S=c.S
def inputs(bg):return c.reg.native(c.REF/('input-gray.png' if bg=='gray' else 'input.png'))
# Color/texture independence across several unrelated synthetic materials.
fixtures=[('light-denim', 'black','standard',(125,157,187)),('blue-twill','gray','standard',(35,75,145)),('dark-solid','gray','standard',(22,24,28)),('light-solid','gray','standard',(236,230,219)),('highcontrast-pattern','gray','standard',(35,100,160)),('extended-hem','gray','longer',(85,100,135)),('shorter-hem','gray','shorter',(55,98,125)),('dark-black-bg','black','standard',(8,9,10)),('skin-tone-ambiguous','gray','standard',(147,115,90)),('unchanged','gray','standard',None)]
results=[]
for name,bg,shape,color in fixtures:
 base=inputs(bg);a=base.copy();g=S.copy()
 if shape=='longer':
  for x in range(g.shape[1]):
   yy=np.where(S[:,x])[0]
   if len(yy) and yy[-1]>805:g[yy[-1]+1:min(yy[-1]+40,925),x]=True
 if shape=='shorter':
  # Synthetic exposed skin and narrower old-shorts hem. Use only shifted
  # existing lower leg pixels for ground-truth simulation (not product output).
  g=S&(Y<825)
  old=S&~g;fromy=np.minimum(Y+46,1535);a[old]=base[fromy[old],X[old]]
 if color is not None:
  lum=base.astype(float).mean(2);delta=np.clip((lum-np.median(lum[S]))*.24,-20,20)
  rgb=np.broadcast_to(np.array(color,dtype=float),(1536,691,3)).copy()
  if name=='highcontrast-pattern':
   rgb[(X//24+Y//31)%2==0]=(225,230,233);rgb[(X//24+Y//31)%2==1]=(18,23,32)
  a[g]=np.clip(rgb+delta[:,:,None],0,255).astype('uint8')[g]
 got,patch,occ,unc,q=c.segment(a,base);iou=float((got&g).sum()/max(1,(got|g).sum()))
 ok=q['issues']==[]
 d={'name':name,'background':bg,'shape':shape,'expected':'reject' if name in ('dark-black-bg','skin-tone-ambiguous','unchanged') else 'visual_review','quality':q,'maskIoU':iou,'extra':int((got&~g).sum()),'missing':int((g&~got).sum()),'pass':ok}
 if ok:
  d['gateCorrect']=d['expected']=='visual_review' and iou>=.96
 else:d['gateCorrect']=d['expected']=='reject'
 results.append(d);print(name,'issues',q['issues'],'IoU',round(iou,4),'extra',d['extra'],'missing',d['missing'],'stable',round(q['stability'],4),flush=True)
 # Full grid saved for independent replay and visual review
 full=np.array(Image.open(c.REF/('input-gray.png' if bg=='gray' else 'input.png')));full[:,6:697]=a
 p=D/name;p.mkdir(exist_ok=True);Image.fromarray(full).save(p/'raw.png');Image.fromarray(g.astype('uint8')*255).save(p/'truth.png');Image.fromarray(got.astype('uint8')*255).save(p/'predicted.png')
# Long lower raw samples should never be silently reclassified as shorts.
for item in json.loads((root/'historical/index.json').read_text()):
 if item['category']!='lower':continue
 base=inputs(item['background']);a=c.reg.native(root/item['raw']);r=c.reg.measure(base,a,c.EDIT,'lower',True)
 if r.get('robustCandidate'):
  M=np.array(r['matrix']);a=cv.warpAffine(a,M,(691,1536));_,_,_,_,q=c.segment(a,base);reject=bool(q['issues'])
 else:q={'issues':['registration-unreliable']};reject=True
 results.append({'name':'historical-long-'+item['name'],'expected':'reject','quality':q,'gateCorrect':reject});print('historical long',item['name'],q['issues'],flush=True)
(D/'validation.json').write_text(json.dumps(results,indent=2))
print('correct',sum(x['gateCorrect'] for x in results),'/',len(results))
