"""No gate changes. Independent stress validation of frozen 10D masked alternative.
Synthetic transformations of the actual fixed rig, no generative calls.
"""
import sys,json,time
from pathlib import Path
import cv2 as cv,numpy as np
sys.path.insert(0,str(Path('../tend').resolve()))
import registration as r
R=Path('../tenb/dist');G=Path('../tenctest/request')
b=r.native(R/'input.png');gray=r.native(G/'input-gray.png')
edit=r.load(R/'upperMask.png')[:,6:697,3]<128
rgba=r.load(R/'bodyAlpha.png');canvas=(691,1536)
def warp(img,M,bg):return cv.warpAffine(img,np.array(M,dtype=float),canvas,borderValue=(bg,bg,bg))
def affine(scale,dx,dy):return [[scale,0,dx],[0,scale,dy]]
tests=[]
def add(name,raw,expect,gt=None,base=b,unmasked=False):
 tests.append(dict(name=name,raw=raw,expected=expect,forward=gt,base=base,alsoUnmasked=unmasked))
add('unchanged black',b,True,affine(1,0,0),unmasked=True)
add('background swap only: black to gray',gray,True,affine(1,0,0),unmasked=True)
for name,M in [('gray translation',affine(1,12,-17)),('gray shrink',affine(.96,5,24)),('gray enlarge',affine(1.04,-8,-26))]:
 add(name,warp(gray,M,199),True,M,unmasked=True)
for name,M in [('invalid 13% enlarge',affine(1.13,-30,-70)),('invalid 14% shrink',affine(.86,40,80)),('wrong position beyond search',affine(1,125,130))]:
 add(name,warp(gray,M,199),False,M)
M=cv.getRotationMatrix2D((345,775),6,1).tolist()
add('rotation 6deg not supported',warp(gray,M,199),False,M)
# Destroy face and displace lower-control region so unrelated support cannot silently pass.
bad=gray.copy();bad[250:390,285:410]=199;add('face absent',bad,False)
bad=gray.copy();bad[875:1000]=199;add('both holdout knees absent',bad,False)
bad=gray.copy();bad[1050:]=warp(gray,affine(1,28,34),199)[1050:];add('lower body dislocated',bad,False)
bad=gray.copy();bad[715:850]=199;add('both hands absent',bad,False)
out=[]
for t in tests:
 start=time.perf_counter();m=r.measure(t['base'],t['raw'],edit,'upper',True);x=None
 if t['alsoUnmasked']:x=r.measure(t['base'],t['raw'],edit,'upper',False)
 passed=bool(m.get('robustCandidate',False))
 err=None
 if m.get('matrix') is not None and t['forward'] is not None:
  f=np.array(t['forward']);a=np.array(m['points'])[:,:2];truth=a@f[:,:2].T+f[:,2];inv=np.array(m['matrix']);err=float(np.linalg.norm(truth@inv[:,:2].T+inv[:,2]-a,axis=1).max())
 # A technically passing transform must also agree with known synthetic ground truth.
 correct=passed==t['expected'] and (not passed or err is None or err<=5.0)
 o={k:v for k,v in t.items() if k not in ['raw','base']};o.update(masked=m,unmasked=x,accepted=passed,truthMaxError=err,correct=correct,seconds=time.perf_counter()-start)
 out.append(o);print(t['name'], 'expected',t['expected'],'passed',passed,'truth',err,'correct',correct,'unmasked',None if x is None else x['passGate'],flush=True)
 Path('registration-stress.json').write_text(json.dumps(out,indent=2))
# Historical audit was run with exactly the same frozen registrar and gate in 10D.
prior=json.load(open('../tend/registration.json'));new=json.load(open('../tendgen/registration.json'))
h=prior['historical'];summary={'source':'10D historical measurements from immutable archived inputs + v2 result; new independent stress cases above','historical_count':len(h)+1,'historical_masked_pass':sum(bool(v['masked'].get('robustCandidate')) for v in h.values())+bool(new['maskedAudit'].get('robustCandidate')),'historical_unmasked_pass':sum(bool(v['unmasked']['passGate']) for v in h.values())+bool(new['exactOriginalGatePassed']),'stress_valid':sum(x['expected'] for x in out),'stress_valid_pass':int(sum(x['correct'] for x in out if x['expected'])),'stress_negative':sum(not x['expected'] for x in out),'stress_negative_rejected':int(sum(x['correct'] for x in out if not x['expected'])),'source_original_gate_unchanged':True}
Path('registration-summary.json').write_text(json.dumps(summary,indent=2));print(summary)
