"""Experiment 11C candidate: automatic waist-socket recovery, independent of product ID.
Reuses the exact frozen registration/E4/S1. No provider IO. Input raw RGB
never changed, global similarity only. Conservative rejection on ambiguous
skin/fabric, missing master shorts, unknown exterior or category mismatch.
"""
import sys,json,hashlib,gzip,time,argparse
from pathlib import Path
from PIL import Image
import numpy as np,cv2 as cv
from scipy import ndimage as nd
ROOT=Path(__file__).resolve().parents[1]; ENG=ROOT/'engine'; REF=ENG/'reference'
sys.path.insert(0,str(ENG))
import registration as reg
from edge_matte import refine as e2
from edge_v4 import refine as e4
cv.setNumThreads(1)
GRID=(1536,691)
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def image(p):return np.array(Image.open(p))
def m(n):return image(REF/(n+'.png'))>127
S=m('shorts');BODY=m('bodyAlpha');FRONT=m('front');PROT=FRONT|m('protected')
Y,X=np.indices(GRID)
BASE_EDIT=image(REF/'lowerMask.png')[:,6:697,3]<128
DOMAIN=nd.binary_dilation(S,iterations=60)&(Y>=622)&(Y<=1010)&~PROT
# The lower socket permits modestly longer/wider short-leg styles while not
# touching the upper body or shoes. Category limit is relative to fixed rig.
DOMAIN|=(Y>=750)&(Y<=1010)&(X>=208)&(X<=483)&~PROT
EDIT=BASE_EDIT&(Y<=1010)
def connected(q,seeds):
 lab,n=nd.label(q);ids=np.unique(lab[seeds&q]);ids=ids[ids!=0]
 return np.isin(lab,ids)
def background(a):
 lateral=np.concatenate((a[100:1400,:65].reshape(-1,3),a[100:1400,-65:].reshape(-1,3)))
 bg=np.median(lateral,axis=0)
 spread=np.abs(lateral.astype(float)-bg).max(1)
 tol=float(np.clip(np.percentile(spread,98)+3,6,22))
 diff=np.abs(a.astype(float)-bg).max(2)
 seed=np.zeros(GRID,bool);seed[:,:2]=True;seed[:,-2:]=True;seed[:2]=True;seed[-2:]=True
 return bg,tol,diff,seed
def segment(a,base):
 bg,tol,diff,seed=background(a)
 # Reference distributions from unaffected exposed anatomy (not from target).
 lab=cv.cvtColor(a,cv.COLOR_RGB2LAB).astype(float)
 labbase=cv.cvtColor(base,cv.COLOR_RGB2LAB).astype(float)
 skinseed=nd.binary_erosion(BODY,iterations=5)&(Y>=1030)&(Y<1135)&~PROT
 samples=lab[skinseed,1:];med=np.median(samples,axis=0)
 lo=np.percentile(samples,2,axis=0);hi=np.percentile(samples,98,axis=0)
 # Skin range estimate extends modestly for upper-thigh lighting; ambiguity
 # is measured with an independently parameterized stricter classification.
 chroma=lab[:,:,1:]
 def skin(k):
  color=((chroma>=lo-k)&(chroma<=hi+k)).all(2)
  # High positive red/yellow chroma distinguishes skin from neutral backdrop.
  color&=(chroma[:,:,0]>130)&(chroma[:,:,1]>133)&(lab[:,:,0]>28)
  same=BODY&~S&(np.abs(a.astype(float)-base).max(2)<18)
  return color|same
 waist_seed=nd.binary_erosion(S,iterations=20)&(Y>=700)&(Y<=755)
 # Alignment interpolation can turn the exposed leg's antialiased skin/bg
 # boundary into a thin false fabric strand. Test a local mixture against
 # independently confirmed skin AND the real backdrop, near the unchanged
 # rig silhouette only. Do not touch internal cloth or master shorts.
 confirmed=skin(2)&BODY&~S
 ds,inds=nd.distance_transform_edt(~confirmed,return_indices=True)
 near=a[inds[0],inds[1]].astype(float);bgv=bg.reshape(1,1,3)
 v=near-bgv;w=a.astype(float)-bgv
 alpha=(w*v).sum(2)/np.maximum((v*v).sum(2),1)
 residual=np.linalg.norm(w-alpha[:,:,None]*v,axis=2)
 rigedge=nd.binary_dilation(BODY,iterations=4)&~nd.binary_erosion(BODY,iterations=4)
 skin_blend=(ds<=4)&rigedge&~S&(alpha>=-.03)&(alpha<=1.03)&(residual<=8)&(np.abs(a.astype(float)-base).max(2)<=55)
 def extract(k,dt):
  bgclose=diff<=max(3,tol+dt)
  ext=connected(bgclose,seed) | (bgclose&~BODY)
  # Enclosed arm/body gaps: unchanged source outside master silhouette is
  # independent background evidence, unlike color-only removal inside cloth.
  ext|=(np.abs(a.astype(float)-base).max(2)<6)&~BODY&~S
  # On neutral backdrop, enclosed areas identical to background can belong to
  # patterned cloth. Keep those contiguous with a waist-connected garment.
  sk=skin(k)
  domain=DOMAIN&~ext&~sk&~skin_blend
  g=connected(domain,waist_seed)
  # Tiny enclosed holes only, never fill holes adjoining exterior, skin, or
  # protected hands. Keeps near-neutral interior pattern intact.
  holes=nd.binary_fill_holes(g)&~g&~ext&~sk&~PROT
  labels,n=nd.label(holes);sz=np.bincount(labels.ravel())
  if n:g|=(labels>0)&(sz[labels]<=12)
  return g,ext,sk
 g,bgext,sk=extract(4,0);h,_,sk2=extract(2,2)
 inter=(g&h).sum();union=(g|h).sum();iou=float(inter/max(1,union))
 # Only confident exposed skin directly connected to the leg anatomy may
 # replace old shorts pixels in a shorter style. Keep RGB source untouched.
 leg_seed=(Y>=880)&(Y<=1120)&BODY&~S&skin(2)
 raw_skin=connected(skin(2)&~bgext&~PROT,leg_seed)
 leg_patch=S&~g&raw_skin&~PROT
 # A lower waistline may uncover torso instead of lower-leg skin. Use the
 # master's top edge per column as a rig-relative socket (not a fixed
 # garment contour). Only a bounded strip connected to unaffected torso,
 # with matching local chroma and lightness, may replace old shorts.
 has=S.any(0);top=np.where(has,np.argmax(S,axis=0),1536)
 depth=Y-top[None,:]
 strict=skin(2)&~bgext&~PROT
 torso_seed=BODY&~S&strict&has[None,:]&(depth>=-36)&(depth<=-8)
 # Derive reference from observed unaffected torso, not a fabric sample.
 local_lab=np.full((691,3),np.nan)
 for x in np.flatnonzero(has):
  mask=torso_seed[:,max(0,x-4):min(691,x+5)]
  v=lab[:,max(0,x-4):min(691,x+5)][mask]
  if len(v)>=12:local_lab[x]=np.median(v,axis=0)
 local_delta=np.abs(lab-local_lab[None,:,:])
 local_agree=(local_delta[:,:,0]<=35)&(local_delta[:,:,1:]<=8).all(2)
 corridor=strict&has[None,:]&(depth>=-45)&(depth<=24)&(BODY|S)&local_agree
 torso_connected=connected(corridor,torso_seed)
 waist_patch=S&~g&~leg_patch&torso_connected&(depth>=0)&(depth<=24)&~PROT
 patch=leg_patch|waist_patch
 hidden=S&~g&bgext&~PROT
 uncertain=S&~g&~patch&~hidden&~PROT
 # No body pixels may disappear outside replaced old shorts. No long style.
 yy,xx=np.where(g)
 bound=nd.binary_dilation(DOMAIN,iterations=1)&~DOMAIN&~PROT
 crop=bool((g&(Y>=1008)).any() or (nd.binary_dilation(g,iterations=1)&bound&(Y>650)&(Y<1008)).sum()>22)
 changed=np.abs(a.astype(float)-base).max(2)>20
 issues=[]
 for name,fail in [
 ('unstable-semantic-boundary',iou<.97),('shorts-area',not 23500<=g.sum()<=100000),
 ('missing-master-shorts',uncertain.sum()>80),('occlusion',hidden.sum()>4500),
 ('excessive-generated-anatomy',patch.sum()>6500),('excessive-waist-anatomy',waist_patch.sum()>2500),('category-or-socket-crop',crop),
 ('protected-pixel-contamination',bool(((g|patch|hidden)&PROT).any())),
 ('no-garment-change',int((g&changed&S).sum())<.40*int(S.sum())),
 ('waist-anchor-coverage',int((g&waist_seed).sum())<.85*int(waist_seed.sum())),
 ('one-leg-missing',len(xx)==0 or min(int((g&(X<345)&(Y>=790)).sum()),int((g&(X>=345)&(Y>=790)).sum()))<1800),
 ('anatomy-skin-color-outlier',bool(not (132<=med[0]<=155 and 137<=med[1]<=165)))
 ]:
  if fail:issues.append(name)
 q=dict(stability=iou,area=int(g.sum()),anatomyPatch=int(patch.sum()),waistAnatomyPatch=int(waist_patch.sum()),legAnatomyPatch=int(leg_patch.sum()),hidden=int(hidden.sum()),uncertain=int(uncertain.sum()),changedClothPixels=int((g&changed&S).sum()),backgroundMedian=bg.tolist(),bgTolerance=tol,skinChromaMedian=med.tolist(),crop=crop,issues=issues,bbox=[int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1)] if len(xx) else None)
 return g,patch,hidden,uncertain,q
def save(p,a):Image.fromarray(a).save(p)
def binfile(p,a):p.write_bytes(gzip.compress(a.tobytes(),mtime=0))
def run(source,raw,bg,out):
 t=time.monotonic();source,raw,out=map(lambda p:Path(p).resolve(),[source,raw,out]);out.mkdir(parents=True,exist_ok=False)
 meta=dict(engine='vell-wardrobe-v1.0-rc1',compilerVariant='vell-short-waist-v1.0-rc2',category='lower',subtype='shorts',rig='vell-reference-03-v1',model='gpt-image-2.6-sunburst',sourceSHA256=sha(source),rawSHA256=sha(raw),background=bg,manualEdits=0,generationCalls=0,dependsOnOtherGarment=False)
 def finish(issues,**k):
  meta.update(k);meta['quality']=dict(status='reject' if issues else 'visual_review',issues=issues);meta['processingSeconds']=time.monotonic()-t;meta['files']={p.name:sha(p) for p in out.iterdir() if p.is_file() and p.name!='result.json'};(out/'result.json').write_text(json.dumps(meta,indent=2));return meta
 try:
  a=reg.native(raw);base=reg.native(REF/('input-gray.png' if bg=='gray' else 'input.png'))
  r=reg.measure(base,a,EDIT,'lower',True);(out/'registration.json').write_text(json.dumps(r,indent=2))
  if not r.get('robustCandidate'):return finish(['registration-unreliable'],registration=r)
  M=np.array(r['matrix']);border=np.median(a[100:1400,:65].reshape(-1,3),axis=0)
  aligned=cv.warpAffine(a,M,(691,1536),borderValue=tuple(float(v) for v in border));save(out/'aligned.png',aligned)
  g,patch,hidden,uncertain,q=segment(aligned,base)
  layer=np.dstack((aligned*(g|patch)[:,:,None],(g|patch).astype('uint8')*255))
  _,e,e2report=e2(aligned,g,layer,PROT)
  result,edge=e4(aligned,g,layer,PROT,e)
  issues=q['issues'].copy()
  if ((result[:,:,3]>0)&PROT).any() or (hidden&PROT).any():issues.append('protected-pixel-contamination')
  if any(edge.get(k,0) for k in ('protected_pixels_changed','interior_pixels_changed','added_support_pixels','removed_support_pixels')):issues.append('edge-preservation')
  for n,b in [('garment-mask',g),('anatomy-mask',patch),('occlusion',hidden),('uncertainty',uncertain)]:save(out/(n+'.png'),b.astype('uint8')*255)
  save(out/'layer.png',result);binfile(out/'layer.bin',result);binfile(out/'occlusion.bin',hidden.astype('uint8')*255)
  return finish(sorted(set(issues)),registration=r,segmentation=q,edge=edge)
 except Exception as e:return finish(['compiler-exception'],error=type(e).__name__+': '+str(e)[:300])
if __name__=='__main__':
 p=argparse.ArgumentParser()
 for n in ['source','raw','background','out']:p.add_argument('--'+n,required=True)
 a=p.parse_args();r=run(a.source,a.raw,a.background,a.out);print(json.dumps({'quality':r['quality'],'segmentation':r.get('segmentation'),'error':r.get('error')}))
