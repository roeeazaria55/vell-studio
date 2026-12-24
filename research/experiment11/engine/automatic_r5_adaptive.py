"""Offline 10B compiler. No manual masks, network or generation in inference."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from sklearn.ensemble import RandomForestClassifier
import cv2 as cv, json, hashlib, gzip, time
from dataclasses import dataclass
cv.setNumThreads(1)
ROOT=Path('dist')
def img(name):return np.asarray(Image.open(ROOT/(name+'.png')))
def mask(name):return img(name)>127
def raw_save(path,a):
 path=ROOT/path
 Image.fromarray(a).save(path.with_suffix('.png'))
 path.with_suffix('.bin').write_bytes(gzip.compress(a.tobytes(),mtime=0))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
body=img('bodyAlpha')>0
front=img('front')>0
y,x=np.indices(body.shape)
rig=json.loads((ROOT/'rig.json').read_text());lm=rig['landmarks']
axis=np.mean(np.array(lm['neck'])[:,0])
r=abs(x-axis);sw=lm['shoulder'][1][0]-lm['shoulder'][0][0]
shoulder=lm['shoulder'][0][1];pit=lm['armpit'][0][1];neck=lm['neck'][0][1];waist=lm['waist'][0][1]
protected=front|(y<390)|(y>=850)
def largest_connected_to(m,base):
 lab,_=nd.label(m,np.ones((3,3)))
 return m&np.isin(lab,np.unique(lab[base&m]))
def disk(n):
 yy,xx=np.mgrid[-n:n+1,-n:n+1];return xx*xx+yy*yy<=n*n
def dilate(m,n):return nd.binary_dilation(m,structure=disk(n))
def outline(g,n=3):return dilate(g,n)&dilate(~g,n)
def bginfo(a):
 lateral=np.concatenate((a[100:1400,:70].reshape(-1,3),a[100:1400,-70:].reshape(-1,3)))
 center=np.median(lateral,axis=0)
 spread=np.abs(lateral.astype(float)-center).max(1)
 threshold=float(np.clip(np.percentile(spread,99)+3,7,25))
 dist=np.abs(a.astype(float)-center).max(2)
 close=dist<=threshold
 lab,n=__import__('scipy').ndimage.label(close)
 border=np.unique(np.concatenate((lab[:,0],lab[:,-1],lab[0],lab[-1])))
 bg=(lab>0)&np.isin(lab,border)
 return bg,dist,threshold,center
def background(a):return bginfo(a)[0]
def skin_rule(a):
 R,G,B=a.astype(float).transpose(2,0,1)
 return (R>42)&(R>G*1.10)&(R<G*1.9)&(G>B*1.04)&(R-B>17)
def classifier(a,g):
 # Recreate the four-class local evidence scheme of 09B on its frozen aligned frame.
 # This is a proxy for Doron's missing neural parser, not a replacement checkpoint.
 b=img('input')[:,6:697,:3].copy()
 edit=img('upperMask')[:,6:697,3]<128
 zone=(nd.distance_transform_edt(~edit)<76)&~front
 R,G,B=a.astype(float).transpose(2,0,1);v=a.max(2);d=cv.absdiff(a,b).max(2)
 bg,bgdist,bgtol,bgcenter=bginfo(a)
 skin=skin_rule(a)
 feats=np.stack([R,G,B,R-G,G-B,v,cv.blur(v,(5,5)),cv.blur(v,(13,13)),d,r,y],2).astype('float32')
 seeds=[bg&zone,skin&(((y>605)&(y<720)&(r>120))|((y<395)&(y>365)&(r<25))), (r<75)&(y>450)&(y<676), (r<85)&(y>805)&(y<835)]
 rng=np.random.default_rng(9)
 train=[feats[s][rng.choice(int(s.sum()),1300)] for s in seeds]
 forest=RandomForestClassifier(n_estimators=32,max_depth=12,random_state=9,n_jobs=1).fit(np.vstack(train),np.repeat(np.arange(4),1300))
 p=np.zeros((*g.shape,4),dtype=np.float32);p[...,0]=1;p[zone]=forest.predict_proba(feats[zone])
 return p
def contour_geometry(g):
 # Exact geometric predicates of the archived Doron contour repair, separated from the missing semantic predicate.
 shoulders=np.array(lm['shoulder']);pits=np.array(lm['armpit'])
 cx=np.interp(y,[shoulders[0,1],pits[0,1]],[shoulders[:,0].mean(),pits[:,0].mean()])
 reflected=np.rint(2*cx-x).astype(int).clip(0,g.shape[1]-1)
 across=g[y,reflected]
 radius=max(1,round(sw*.045))
 closed=np.zeros_like(g)
 for angle in np.linspace(0,np.pi,8,endpoint=False):
  line=np.zeros((2*radius+1,2*radius+1),bool);steps=np.linspace(-radius,radius,4*radius+1)
  line[np.rint(radius+steps*np.sin(angle)).astype(int),np.rint(radius+steps*np.cos(angle)).astype(int)]=True
  closed|=nd.binary_closing(g,structure=line)
 panel=(y>=shoulder)&(y<waist)&(abs(x-cx)>=np.diff(pits[:,0])[0]*.42)
 return ~g&across&closed&panel&~protected
def cuff_banks(g,skin):
 # Find two separate runs of existing cloth on the same row (torso and attached sleeve).
 # Restrict inferred cuff fill to the sleeve band and a small rig-relative gap.
 proposed=np.zeros_like(g);support=np.zeros_like(g,dtype=np.float32)
 mid=int(axis)
 for row in range(shoulder,pit+round(sw*.20)):
  for right in (False,True):
   line=g[row,mid:] if right else g[row,:mid+1][::-1]
   d=np.diff(np.r_[False,line,False].astype(np.int8))
   starts=np.where(d==1)[0];stops=np.where(d==-1)[0]
   if len(starts)<2 or starts[0]>3:continue
   gap=int(starts[1]-stops[0]);bank=int(stops[1]-starts[1])
   if not(0<gap<=round(sw*.075) and bank>=round(sw*.085)):continue
   if not(round(sw*.22)<stops[0]<round(sw*.63)):continue
   lo,hi=(mid+int(stops[0]),mid+int(starts[1])) if right else (mid-int(starts[1])+1,mid-int(stops[0])+1)
   proposed[row,lo:hi]=True
   support[row,lo:hi]=min(1,bank/(sw*.15))
 # Prefer coherent multi-row hypotheses; no isolated repairs.
 labels,n=nd.label(proposed,np.ones((3,3)))
 count=np.bincount(labels.ravel())
 proposed&=count[labels]>=max(12,round(sw*.10))
 proposed&=~skin&~protected
 return proposed,support
def r5_context(a,g):
 bg=background(a);d=nd.distance_transform_edt(~g)
 # Rig-wide reproduction of the R5 patch and occlusion rule, but driven solely by the automatic cloth.
 skin=~bg&(a[:,:,0]>48)&~g&(y>390)&(y<621)&((y<545)|(r>118))
 fade=np.minimum(np.clip((y-392)/12,0,1),np.clip((619-y)/34,0,1))
 patch=(skin&body&~protected)*fade
 occ=body&~g&(y>422)&(y<535)&(d<35)&(bg|(a[:,:,0]<40))&~protected
 return patch,occ
def adaptive_context(a,g,p):
 skin=skin_rule(a)|((p[...,1]>.62)&(a[:,:,0]>42))
 dist=nd.distance_transform_edt(~g)
 # Keep the generated skin at contact surfaces, preserving the fixed lower arms.
 neck_area=(y>=390)&(y<neck+48)&(r<65)
 arm_area=(y>=shoulder)&(y<pit+73)&(r>sw*.37)
 fade=np.minimum(np.clip((y-390)/14,0,1),np.clip((pit+69-y)/37,0,1))
 # Upper arm directly touches the garment and is inside the rig's visible body.
 near=(dist<=32)|((dist<=54)&arm_area)
 patch=skin&body&~g&~protected&near&(neck_area|arm_area)
 weight=fade*np.clip((54-dist)/18,0,1)
 # Don't dissolve dark fabric into skin. Restrict true removal of base to exterior-supported shoulder discrepancies.
 safe=body&~protected&~g&(y>=390)&(y<575)&(r>49)
 occ=safe&(((y<500)|((y<544)&(r<116)))|(background(a)&(dist<26)))
 occ&=(patch*weight<0.01)
 return patch*weight,occ
def build(j):
 start=time.perf_counter()
 a=img(f'{j}/aligned');g0=mask(f'{j}/alpha');p=classifier(a,g0);skin=skin_rule(a)
 geom=contour_geometry(g0)
 local_sem=(p[...,2]>.50)
 # AR1 keeps explicit positive evidence and the body-support restriction, as in Doron's repair.
 contour=geom&local_sem&body&~skin
 banks,strength=cuff_banks(g0,skin)
 # Do not fill a demonstrably contrasting background with copied pixels.
 bg,bgdist,bgtol,bgcenter=bginfo(a)
 core=(r<75)&(y>450)&(y<676)&g0
 well_separated=bool(core.any() and np.median(bgdist[core])>max(35,3*bgtol))
 if well_separated:
  banks&=~bg;contour&=~bg;geom&=~bg
 # AR2 takes coherent sleeve/torso connections as anatomical hypotheses. The dark unknowns
 # are explicitly retained in the uncertainty layer, not asserted as recovered truth.
 g1=g0|contour
 g2=g0|banks
 # AR3 selects high-support repairs, plus agreement with the mirrored geometry. Ambiguous dark fill
 # is allowed for visual research, but the quality result remains review-required.
 near=dilate(g0,3)
 strong=(p[...,2]>.68)&near&~skin
 select=banks&(geom | (strength>=.82)) & (body|geom|strong)
 g3=g1|select
 g3|=geom&strong
 records={}
 for k,g in enumerate([g1,g2,g3],1):
  g=largest_connected_to(g,g0)&~protected
  patch,occ=r5_context(a,g) if k==1 else adaptive_context(a,g,p)
  if k==3:
   # Preserve the original R5-like shading wherever both context estimates support it.
   other,oldocc=r5_context(a,g)
   patch=np.maximum(patch,other)
   occ=(occ|oldocc)&(patch<.01)
  alpha=np.maximum(g*255,np.rint(patch*255)).astype('uint8')
  uncertain=(mask(f'{j}/uncertain')|((geom|banks)&~skin)| (outline(g,2)&(p.max(2)<.62)))&~protected
  # Any proposed RGB equal/near the lateral black raster is ambiguous, regardless of class score.
  uncertain|=(g&~g0)&(bgdist<=bgtol)
  name=f'{j}/AR{k}'
  raw_save(name,np.dstack((a*(alpha>0)[...,None],alpha)))
  raw_save(name+'hide',occ.astype('uint8')*255)
  raw_save(name+'cloth',g.astype('uint8')*255)
  raw_save(name+'uncertain',uncertain.astype('uint8')*255)
  raw_save(name+'patch',np.rint(patch*255).astype('uint8'))
  issues=json.loads((ROOT/f'{j}/M3.json').read_text())['quality']['issues']
  new_ambiguous=int(((g&~g0)&(bgdist<=bgtol)).sum())
  records[f'AR{k}']={'status':'reject' if issues else 'visual review required','issues':issues,'approval':False,'added':int((g&~g0).sum()),'removed':int((g0&~g).sum()),'backgroundLikeAdded':new_ambiguous,'uncertain':int(uncertain.sum()),'anatomyFull':int(((alpha==255)&~g).sum()),'anatomyMixed':int(((alpha>0)&(alpha<255)).sum()),'hidden':int(occ.sum()),'clothRGBSource':'aligned','garmentAsset':sha(ROOT/f'{j}/aligned.png'),'rig':rig['id'],'model':'local RF proxy + rig','dependsOnLower':False}
  # Never build a complete outfit for the swap path.
  assert not (g&protected).any()
  assert not (occ&protected).any()
  assert not (alpha[protected]>0).any()
 records['seconds']=time.perf_counter()-start
 records['geometryCandidates']=int(geom.sum());records['banksCandidates']=int(banks.sum())
 print(j,records,flush=True)
 (ROOT/f'{j}/ar-report.json').write_text(json.dumps(records,indent=2))
 return records
if __name__=='__main__':
 import sys
 for j in ([int(x) for x in sys.argv[1:]] or [3,0,1,2]):build(j)
