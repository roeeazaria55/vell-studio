"""Research-only foreground-masked NCC. Existing registration remains rejected.
Fit thresholds unchanged. On failure return *diagnostic* similarity only,
never pass gate. No product-specific values; rig anchor windows from 09B.
"""
from pathlib import Path
import cv2 as c,numpy as np,json
from PIL import Image
from scipy import ndimage as nd
c.setNumThreads(1)
def analyze(folder):
 root=Path(folder)/'dist'
 load=lambda n: np.array(Image.open(root/(n+'.png')))
 base=load('input')[:,6:697,:3].copy();raw=load('A')[:,6:697,:3].copy()
 edit=load('upperMask')[:,6:697,3]<128
 body=load('bodyAlpha')>127
 support=nd.binary_erosion(body,iterations=2)
 pts=[]
 for X,Y,w,h in [(345,320,84,88),(204,781,40,85),(482,781,40,85),(264,1231,70,86),(415,1231,70,86),(270,924,64,80),(401,924,64,80)]:
  sl=np.s_[Y-h//2:Y+h//2,X-w//2:X+w//2]
  a=base[sl];m=support[sl].astype('uint8')*255
  search=raw[Y-150:Y+110,X-90:X+90]
  def test(s):
   p=c.resize(a,None,fx=s,fy=s)
   t=c.resize(m,(p.shape[1],p.shape[0]),interpolation=c.INTER_NEAREST)
   q=c.matchTemplate(search,p,c.TM_CCOEFF_NORMED,mask=t)
   q=np.nan_to_num(q,nan=-1,posinf=-1,neginf=-1)
   _,v,_,(u,t)=c.minMaxLoc(q)
   return v,X-90+u+p.shape[1]/2,Y-150+t+p.shape[0]/2,float(s)
  v,u,t,s=max(map(test,np.arange(.9,1.11,.01)))
  pts.append([X,Y,u,t,v if not edit[sl].any() else 0,s])
 p=np.array(pts);ok=p[:,4]>.84;use=ok&(np.arange(7)<5)
 # Only original fit anchors, not validation knees, contribute to accepted transform.
 def fit(f):
  m=p[f,:2];r=p[f,2:4];z=r-r.mean(0)
  scale=(z*(m-m.mean(0))).sum()/(z*z).sum()
  return [np.eye(2,3),np.c_[np.eye(2),(m-r).mean(0)],np.c_[np.eye(2)*scale,m.mean(0)-scale*r.mean(0)]]
 def err(A):return np.linalg.norm(p[:,2:4]@A[:,:2].T+A[:,2]-p[:,:2],axis=1)
 can_fit=use.sum()>=4 and ok[0] and ok[5:].all()
 f=use if can_fit else np.arange(7)<5
 models=fit(f)
 losses=[np.mean(err(A)[f]) for A in models]
 M=next(A for A,l in zip(models,losses) if l<=min(losses)+.55)
 e=err(M);valid=bool(can_fit and max(e[ok])<=10 and np.mean(e[-2:])<=7 and abs(M[0,0]-1)<=.09)
 out=dict(points=pts,confidence_threshold=.84,valid_fit=int(use.sum()),matrix=M.tolist(),after=e.tolist(),meanFitErrors=losses,holdout=e[-2:].tolist(),alternativePass=valid,existingGateReject=True if folder=='gray' else False,diagnosticOnly=not valid or folder=='gray',method='foreground-only template NCC; uniform scale/translation')
 print(folder,json.dumps(out,indent=2))
 lateral=raw[100:1400,:70];bg=tuple(np.median(lateral.reshape(-1,3),axis=0))
 aligned=c.warpAffine(raw,M,(691,1536),borderValue=bg)
 Path(folder,'reg-alternative.json').write_text(json.dumps(out,indent=2))
 return aligned,out
if __name__=='__main__':
 for folder in ['black','gray']:analyze(folder)
