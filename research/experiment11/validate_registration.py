"""Independent rehearsal; no network, no API. Same frozen thresholds plus LOO."""
import sys,json,time
from pathlib import Path
import cv2 as cv,numpy as np
sys.path.insert(0,str(Path('engine').resolve()))
import registration as r
R=Path('engine/reference')
base=r.native(R/'input.png');gray=r.native(R/'input-gray.png')
hist=[(i['name'],i['category'],Path(i['raw']),R/('input-gray.png' if i['background']=='gray' else 'input.png')) for i in json.loads(Path('historical/index.json').read_text())]
def edit(cat):return r.load(R/(cat+'Mask.png'))[:,6:697,3]<128
def test(name,cat,b,a,expected,forward=None):
 t=time.perf_counter();m=r.measure(b,a,edit(cat),cat,True);o=r.measure(b,a,edit(cat),cat,False)
 passed=bool(m.get('robustCandidate'))
 err=None
 if forward is not None and m.get('matrix'):
  pts=np.array(m['points'])[:,:2];f=np.array(forward);p=pts@f[:,:2].T+f[:,2];M=np.array(m['matrix']);err=float(np.linalg.norm(p@M[:,:2].T+M[:,2]-pts,axis=1).max())
 ok=passed==expected and (not passed or err is None or err<=5)
 d=dict(name=name,category=cat,expected=expected,passMasked=passed,passUnmasked=o['passGate'],correct=ok,trueError=err,masked=m,unmasked=o,seconds=time.perf_counter()-t)
 print(name,cat,'expected',expected,'masked',passed,'old proxy',o['passGate'],'truth',err,'correct',ok,flush=True);return d
def warp(a,s,dx,dy):return cv.warpAffine(a,np.array([[s,0,dx],[0,s,dy]],float),(691,1536),borderValue=(199,199,199))
h=[];syn=[]
for name,cat,a,b in hist:h.append(test(name,cat,r.native(b),r.native(a),True))
for cat in ['upper','lower']:
 for i,(s,dx,dy) in enumerate([(1,0,0),(.97,8,17),(1.035,-6,-22),(1,16,-24),(.94,11,42)]):
  M=[[s,0,dx],[0,s,dy]];syn.append(test('valid '+str(i),cat,base,warp(gray,s,dx,dy),True,M))
 for name,s,dx,dy in [('outside scale',1.15,-30,-60),('too small',.85,45,75),('outside search',1,130,125)]:
  syn.append(test(name,cat,base,warp(gray,s,dx,dy),False))
 rot=cv.getRotationMatrix2D((345,775),7,1)
 syn.append(test('rotation',cat,base,cv.warpAffine(gray,rot,(691,1536),borderValue=(199,199,199)),False))
 a=gray.copy();a[265:375,291:400]=199;syn.append(test('face missing',cat,base,a,False))
 pts=r.upper if cat=='upper' else r.lower
 a=gray.copy()
 for _,X,Y,w,h1 in pts[5:]:a[Y-h1//2-10:Y+h1//2+10,X-w//2-10:X+w//2+10]=199
 syn.append(test('holdouts missing',cat,base,a,False))
 a=gray.copy()
 for _,X,Y,w,h1 in pts[1:3]:a[Y-h1//2-12:Y+h1//2+12,X-w//2-12:X+w//2+12]=199
 syn.append(test('both arms/hands missing',cat,base,a,False))
 a=gray.copy();a[1050:]=warp(gray,1,35,45)[1050:];syn.append(test('lower body displaced',cat,base,a,False))
out=dict(historical=h,synthetic=syn,summary=dict(historicalPass=sum(i['correct'] for i in h),historicalTotal=len(h),validPass=sum(i['correct'] for i in syn if i['expected']),validTotal=sum(i['expected'] for i in syn),negativeRejected=sum(i['correct'] for i in syn if not i['expected']),negativeTotal=sum(not i['expected'] for i in syn),negativeAcceptedOriginalProxy=sum(i['passUnmasked'] for i in syn if not i['expected'])))
Path('reports/registration.json').write_text(json.dumps(out,indent=2));print(out['summary'],flush=True)
