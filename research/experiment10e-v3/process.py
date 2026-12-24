"""Re-run frozen research pipeline on new raw output, respecting registration thresholds."""
import sys,json,cv2 as cv,numpy as np
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path('../tend').resolve()))
sys.path.insert(0,str(Path('../tene').resolve()))
import registration as reg
import auto09b_adaptive as seg
p=Path('dist')
base=reg.native(p/'input.png')
raw=reg.native(p/'A.png')
edit=reg.load(p/'upperMask.png')[:,6:697,3]<128
u=reg.measure(base,raw,edit,'upper',False)
m=reg.measure(base,raw,edit,'upper',True)
report={'originalStyleAudit':u,'maskedAudit':m}
try:
 original=seg.register(base,raw,json.loads((p/'rig.json').read_text()),edit)
 report['exactOriginalGatePassed']=True
except ValueError as e:
 original=None; report['exactOriginalGatePassed']=False;report['originalRejectReason']=str(e)
report['registrationResearchOnly']=not report['exactOriginalGatePassed']
Path('registration.json').write_text(json.dumps(report,indent=2))
print('Registration:',report['exactOriginalGatePassed'],m['passGate'],m.get('robustCandidate'),m.get('holdout'),flush=True)
if original is None and not m.get('robustCandidate'):
 print('REJECT: no reliable registration. Not creating asset.',flush=True);sys.exit(2)
# For fair comparison use same masked registrar as 10C if independently validated;
# otherwise exact original registration if it passes. Keep original rejection visible.
if m.get('robustCandidate'):
 M=np.asarray(m['matrix'])
 bg=np.median(raw[100:1400,:70].reshape(-1,3),axis=0)
 aligned=cv.warpAffine(raw,M,(691,1536),borderValue=tuple(float(x) for x in bg))
 r=dict(points=m['points'],matrix=m['matrix'],after=m['fitError']+m['holdout'],holdout=m['holdout'],maskedResearch=True,originalGatePassed=report['exactOriginalGatePassed'])
 seg.register=lambda *a,**k:(aligned,r)
else:seg.register=lambda *a,**k:original
seg.build(3,'A','source.jpg')
if not report['exactOriginalGatePassed']:
 for k in ['M1','M2','M3']:
  f=p/'3'/f'{k}.json';j=json.loads(f.read_text());j['quality']['issues']=list(dict.fromkeys(j['quality']['issues']+['frozen-registration-rejected']));j['quality']['status']='reject';j['diagnosticOnly']=True;f.write_text(json.dumps(j,indent=2))
import automatic_r5_adaptive as ar
ar.build(3)
from edge_matte import refine
from edge_v4 import refine as refine4
from fit_contract import measure
from scipy import ndimage as nd
import gzip
def load(n,mode):return np.array(Image.open(p/'3'/n).convert(mode))
a=load('aligned.png','RGB');g=load('AR2cloth.png','L')>127
old=load('AR2.png','RGBA');prot=np.array(Image.open(p/'protected.png').convert('L'))>127
e1,e2,e=refine(a,g,old,prot)
e4,e4report=refine4(a,g,old,prot,e2)
for k,im in [('E1',e1),('E2',e2),('E4',e4)]:
 Image.fromarray(im).save(p/'3'/f'{k}.png');(p/'3'/f'{k}.bin').write_bytes(gzip.compress(im.tobytes(),mtime=0))
Path('edge.json').write_text(json.dumps(e,indent=2))
Path('edge-v4.json').write_text(json.dumps(e4report,indent=2))
metrics=measure(g,a)
prior=json.loads(Path('../tend/fit.json').read_text())
r5=prior['items']['R5']['measurement'];gray=prior['items']['Unit150Gray']['measurement']
v2=json.loads(Path('../tendgen/fit-v2.json').read_text())['measurement']
fields=['shoulderWidth','chestWidth','waistWidth','centerLength','area','collarCenterY','hemCenterY','chestEaseWidth','waistEaseWidth']
comparison={k:{'R5':r5[k],'10C':gray[k],'10D-v2':v2[k],'10E-v3':metrics[k],'absGapBefore':abs(v2[k]-r5[k]),'absGapAfter':abs(metrics[k]-r5[k])} for k in fields}
Path('fit-v3.json').write_text(json.dumps({'measurement':metrics,'comparison':comparison,'sourceFit':prior['items']['Unit150Gray']['contract'],'warning':'2D mask proxies; no real sizing or visual acceptance guarantee.'},indent=2))
print('Fit:',json.dumps(comparison,indent=2),flush=True)
print('Edge E4:',json.dumps(e4report,indent=2),flush=True)
