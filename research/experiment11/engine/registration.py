"""Offline multi-scale registration audit. No change to product quality gates."""
import json,cv2 as cv,numpy as np,hashlib
from scipy import ndimage as nd
from pathlib import Path
from PIL import Image
cv.setNumThreads(1)
R=Path(__file__).resolve().parent/'reference'
G=Path('../tenctest')
def read(path):return np.asarray(Image.open(path))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
load=lambda p:read(p).copy()
def native(p):
 a=load(p);assert a.shape==(1536,704,3);return a[:,6:697].copy()
body=load(R/'bodyAlpha.png')>127
upper=[('face',345,320,84,88),('handL',204,781,40,85),('handR',482,781,40,85),('shoeL',264,1231,70,86),('shoeR',415,1231,70,86),('kneeL',270,924,64,80),('kneeR',401,924,64,80)]
lower=[('face',345,320,84,88),('wristL',200,737,36,44),('wristR',490,737,36,44),('toeL',262,1270,64,44),('toeR',421,1270,64,44),('chest',345,470,80,90),('torso',345,550,80,80)]
def fit(p,idx):
 m=p[idx,:2];r=p[idx,2:4];z=r-r.mean(0)
 sc=(z*(m-m.mean(0))).sum()/(z*z).sum()
 models=[np.eye(2,3),np.c_[np.eye(2),(m-r).mean(0)],np.c_[np.eye(2)*sc,m.mean(0)-sc*r.mean(0)]]
 def error(A):return np.linalg.norm(p[:,2:4]@A[:,:2].T+A[:,2]-p[:,:2],axis=1)
 loss=[np.mean(error(A)[idx]) for A in models]
 M=next(A for A,l in zip(models,loss) if l<=min(loss)+.55)
 return M,error(M),loss
def measure(base,raw,edit,category,masked):
 points=[]
 support=nd.binary_erosion(body,iterations=2)&~edit
 for name,X,Y,w,h in (upper if category=='upper' else lower):
  sl=np.s_[Y-h//2:Y+h//2,X-w//2:X+w//2]
  a=base[sl];m=support[sl].astype('uint8')*255;search=raw[Y-150:Y+110,X-90:X+90]
  if edit[sl].any() or m.sum()<255*300:
   points.append([X,Y,X,Y,0.,1.]);continue
  def match(s):
   q=cv.resize(a,None,fx=s,fy=s)
   if masked:
    t=cv.resize(m,(q.shape[1],q.shape[0]),interpolation=cv.INTER_NEAREST)
    corr=cv.matchTemplate(search,q,cv.TM_CCOEFF_NORMED,mask=t)
   else:corr=cv.matchTemplate(search,q,cv.TM_CCOEFF_NORMED)
   corr=np.nan_to_num(corr,nan=-1,posinf=-1,neginf=-1)
   _,v,_,(u,t)=cv.minMaxLoc(corr)
   return v,X-90+u+q.shape[1]/2,Y-150+t+q.shape[0]/2,float(s)
  v,u,t,s=max(map(match,np.arange(.9,1.11,.01)))
  points.append([X,Y,u,t,v,s])
 p=np.array(points);ok=p[:,4]>.84;idx=ok&(np.arange(7)<5)
 sufficient=idx.sum()>=4 and ok[0] and ok[5:].all()
 if not sufficient:
  return dict(passGate=False,reason='insufficient protected matches',validFit=int(idx.sum()),points=points,names=[k[0] for k in (upper if category=='upper' else lower)])
 M,e,loss=fit(p,idx)
 loo=[]
 for i in np.flatnonzero(idx):
  ii=idx.copy();ii[i]=False
  loo.append(float(fit(p,ii)[1][i]))
 passed=bool(max(e[ok])<=10 and np.mean(e[-2:])<=7 and abs(M[0,0]-1)<=.09)
 robust=passed and max(loo)<=10
 return dict(passGate=passed,robustCandidate=robust,validFit=int(idx.sum()),points=points,names=[k[0] for k in (upper if category=='upper' else lower)],matrix=M.tolist(),fitError=e[:5].tolist(),holdout=e[-2:].tolist(),maxError=float(max(e[ok])),meanFitErrors=loss,leaveOneOut=loo,scale=float(M[0,0]),reason='review required' if robust else 'reject')
def audit():
 files=[('LeviWhite','upper',R/'G2.png',R/'input.png'),('AdidasBlack','upper',R/'newupper/raw.png',R/'input.png'),('Bayern','upper',R/'blindupper/raw.png',R/'input.png'),('Unit150Black','upper',R/'A.png',R/'input.png'),('Unit150Gray','upper',G/'result/raw.png',G/'request/input-gray.png'),('Levi505','lower',R/'raw.png',R/'input.png'),('NAOKI','lower',R/'newlower/raw.png',R/'input.png'),('BlackCargo','lower',R/'blindlower/raw.png',R/'input.png')]
 reports={}
 for name,cat,raw,base in files:
  edit=load(R/(cat+'Mask.png'))[:,6:697,3]<128
  a=native(base);b=native(raw)
  x,y=measure(a,b,edit,cat,False),measure(a,b,edit,cat,True)
  reports[name]=dict(category=cat,rawSHA256=sha(raw),unmasked=x,masked=y,notes='Lower uses category-specific research windows; not the historical lower compiler gate.' if cat=='lower' else 'Upper uses historical 09B windows; original gate unchanged.')
  print(name,'unmasked',x['passGate'],x.get('holdout'),'masked',y['passGate'],y.get('holdout'),'LOO',y.get('leaveOneOut'),flush=True)
  if cat=='upper' and y.get('matrix'):
   # Validate that the registered position is consistent with the archived transform; do not rewarp saved assets.
   if name=='Unit150Gray':old=json.load(open(G/'gray/reg-alternative.json'))['matrix']
   else:old=json.load(open(R/str([f[0] for f in files[:4]].index(name))/'M3.json'))['registration']['matrix']
   p=np.array(y['points'])[:,2:4]
   A,B=np.array(old),np.array(y['matrix'])
   reports[name]['maxArchivedAlignedAnchorDelta']=float(np.linalg.norm(p@A[:,:2].T+A[:,2]-p@B[:,:2].T-B[:,2],axis=1).max())
 # Known geometric transforms of the canonical inputs, no generative calls.
 synth=[]
 for cat in ['upper','lower']:
  edit=load(R/(cat+'Mask.png'))[:,6:697,3]<128
  for bg,baseline in [('black',native(R/'input.png')),('gray',native(G/'request/input-gray.png'))]:
   for scale,dx,dy in [(.98,5.,-12.),(1.,-4.,9.),(1.04,-7.,6.)]:
    forward=np.array([[scale,0,dx],[0,scale,dy]])
    raw=cv.warpAffine(baseline,forward,(691,1536),borderValue=tuple(float(x) for x in np.median(baseline[:,:70].reshape(-1,3),0)))
    q=measure(baseline,raw,edit,cat,True)
    a=np.array(q['points'])[:,:2];trans=a@forward[:,:2].T+forward[:,2]
    err=None
    if q.get('matrix'):
     inv=np.array(q['matrix']);err=np.linalg.norm(trans@inv[:,:2].T+inv[:,2]-a,axis=1).tolist()
    synth.append(dict(category=cat,bg=bg,transform=forward.tolist(),result=q,trueAnchorError=err))
 print('synthetic robust',sum(x['result'].get('robustCandidate',False) for x in synth),'/',len(synth),flush=True)
 Path('registration.json').write_text(json.dumps(dict(historical=reports,synthetic=synth,thresholds=dict(confidence=.84,minFit=4,maxError=10,holdoutMeanMax=7,scaleChangeMax=.09,additionalLOOMax=10)),indent=2))
if __name__=='__main__':audit()
