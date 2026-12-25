"""Offline research regression. Synthetic labels are ground truth; the
actual denim image is a development replay, not independent validation."""
from pathlib import Path
import json,sys,time
from PIL import Image
import numpy as np,cv2 as cv
import compiler as c
R=c.ROOT;E=R/'waist/evidence';E.mkdir(exist_ok=True)
S=c.S;Y,X=c.Y,c.X
results=[]
def check(name,raw,bg,truth,expected,patch_truth=None):
 p=E/name;p.mkdir(exist_ok=True)
 a=raw[:,6:697];base=c.reg.native(c.REF/('input-gray.png' if bg=='gray' else 'input.png'))
 g,patch,occ,u,q=c.segment(a,base);iou=float((g&truth).sum()/max(1,(g|truth).sum()))
 passed=not q['issues']
 r=dict(name=name,expected=expected,passed=passed,maskIoU=iou,quality=q)
 if patch_truth is not None:
  r.update(patchRecall=float((patch&patch_truth).sum()/max(1,patch_truth.sum())),incorrectPatch=int((patch&~patch_truth).sum()))
 print(name,passed,round(iou,4),q['uncertain'],q['waistAnatomyPatch'],q['issues'],flush=True)
 if expected=='pass':r['correct']=passed and iou>=.96 and (patch_truth is None or r['incorrectPatch']<=80)
 elif expected=='reject':r['correct']=not passed
 else:r['correct']=None
 results.append(r)
 for n,v in [('raw',raw),('truth',truth.astype('uint8')*255),('predicted',g.astype('uint8')*255),('patch',patch.astype('uint8')*255),('uncertain',u.astype('uint8')*255)]:Image.fromarray(v).save(p/(n+'.png'))
# Frozen prior cases, without recalibration.
for name in ['light-denim','blue-twill','dark-solid','light-solid','highcontrast-pattern','extended-hem','shorter-hem','dark-black-bg','skin-tone-ambiguous','unchanged']:
 p=R/'shorts/evidence'/name;bg='black' if name in ('light-denim','dark-black-bg') else 'gray'
 expected='pass' if name in ['light-denim','blue-twill','dark-solid','light-solid','highcontrast-pattern','extended-hem'] else 'reject'
 check('prior-'+name,np.array(Image.open(p/'raw.png')),bg,np.array(Image.open(p/'truth.png'))>127,expected)
# Holdout fixtures, different waistband drops and fabrics. New exposed strip
# is simulated using the unchanged original skin immediately above waist.
# No actual user garment is drawn or used to build fixtures.
has=S.any(0);top=np.where(has,np.argmax(S,0),1536)
depth=Y-top[None,:]
for name,bg,lift,col in [('waist-drop-4','gray',4,(38,75,138)),('waist-drop-12','black',12,(173,195,219)),('waist-drop-20','gray',20,(35,43,61)),('waist-drop-35-reject','gray',35,(56,75,100)),('waist-ambiguous-fabric','gray',14,(170,130,103))]:
 path=c.REF/('input-gray.png' if bg=='gray' else 'input.png');full=np.array(Image.open(path));base=full[:,6:697].copy();a=base.copy()
 g=S&(depth>=lift)
 old=S&~g
 # Reuse actual torso pixels in these explicitly synthetic fixtures.
 # Sample near the old waistband; at outer edges source may be backdrop.
 fromy=np.maximum(Y-lift-3,0);a[old]=base[fromy[old],X[old]]
 lum=base.astype(float).mean(2);delta=np.clip((lum-np.median(lum[S]))*.24,-20,20)
 rgb=np.broadcast_to(np.array(col,dtype=float),a.shape).copy()
 a[g]=np.clip(rgb+delta[:,:,None],0,255).astype('uint8')[g]
 full[:,6:697]=a
 # Deliberately reject beyond safe 24 px / 2500-pixel socket or flesh-like
 # cloth. The three smaller offsets are independent positive cases.
 check(name,full,bg,g,'reject' if 'reject' in name or 'ambiguous' in name else 'pass',old)
# True historical long garments, reject; use same registration as earlier.
for i in json.loads((R/'historical/index.json').read_text()):
 if i['category']!='lower':continue
 raw=c.reg.native(R/i['raw']);base=c.reg.native(c.REF/('input-gray.png' if i['background']=='gray' else 'input.png'));r=c.reg.measure(base,raw,c.EDIT,'lower',True)
 if r.get('robustCandidate'):
  a=cv.warpAffine(raw,np.array(r['matrix']),(691,1536));_,_,_,_,q=c.segment(a,base);reject=bool(q['issues'])
 else:q={'issues':['registration-unreliable']};reject=True
 results.append(dict(name='historical-'+i['name'],expected='reject',correct=reject,quality=q));print('historical',i['name'],q['issues'],flush=True)
(E/'validation.json').write_text(json.dumps(results,indent=2))
print('correct',sum(x['correct'] is True for x in results),'/',len(results),flush=True)
