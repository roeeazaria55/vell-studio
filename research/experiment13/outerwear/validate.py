"""Synthetic evidence only: no real AI output or production acceptance."""
from pathlib import Path
import json,sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import cv2 as cv
from prepare_outer import ROOT,REF,W,H,load,rigmask,edit_mask,prepare_input
from closed_upper import segment
sys.path.insert(0,str(ROOT/'engine'));import registration as reg
out=ROOT/'outerwear/evidence';out.mkdir(exist_ok=True)
base=reg.native(REF/'input-gray.png');edit,_=edit_mask('zip-hoodie');y,x=np.indices((H,W));body=load('bodyAlpha');hands=rigmask('handFront')
# Analytic cloth support built using rig; no actual garment mask or result.
# Synthetic jacket covers the body surface including both forearms and torso.
cloth=nd.binary_dilation(body,iterations=8)&edit&(y>=414)&(y<719)
# Clip torso to simulated hem, sleeves continue to cuffs.
cloth&=((abs(x-W/2)>108)|(y<695))
a=base.copy();a[cloth]=[24,27,32]
r=[]
for name,raw,truth,expected in [('long-sleeves',a,cloth,'review'),('missing-sleeve',np.where((cloth&(x<242)&(y>600))[...,None],base,a),None,'reject'),('unchanged-reference',base,None,'reject')]:
    g,o,u,q=segment(raw,base,'zip-hoodie');actual='reject' if q['issues'] else 'review'
    d={'name':name,'expected':expected,'actual':actual,'segmentation':q}
    if truth is not None:d['maskIoU']=float((truth&g).sum()/max(1,(truth|g).sum()))
    r.append(d)
    Image.fromarray(np.dstack([raw*g[...,None],g.astype(np.uint8)*255])).save(out/(name+'.png'))
# Known geometry, same independent protected templates and same gate.
trans=[]
for scale,dx,dy,expect in [(1,0,0,True),(1,5,-7,True),(.98,-5,8,True),(1.18,0,0,False)]:
    M=np.array([[scale,0,dx],[0,scale,dy]],float)
    shifted=cv.warpAffine(a,M,(W,H),borderValue=tuple(float(x) for x in np.median(base[:,:45].reshape(-1,3),0)))
    q=reg.measure(base,shifted,edit,'upper',True)
    trans.append({'forward':M.tolist(),'expected':expect,'actual':bool(q.get('robustCandidate')),'maxError':q.get('maxError'),'holdout':q.get('holdout')})
rep={'syntheticSegmentation':r,'syntheticRegistration':trans,'segmentationPassed':sum(x['actual']==x['expected'] for x in r),'registrationPassed':sum(x['actual']==x['expected'] for x in trans),'aiCalls':0,'realOutputs':0,'limitations':'synthetic shape is not a photorealistic garment, no generalization claim'}
(out/'validation.json').write_text(json.dumps(rep,indent=2));print(json.dumps(rep,indent=2))
