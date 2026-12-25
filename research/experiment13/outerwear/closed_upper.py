"""Conservative closed-long-sleeve research compiler. No network/API calls.
This candidate must NOT be used for open jackets or accepted as validated on
real fabric until a real supplied raw output passes independent visual review.
"""
from pathlib import Path
import sys,json,hashlib,gzip
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import cv2 as cv
from prepare_outer import REF,ROOT,H,W,load,rigmask,edit_mask
sys.path.insert(0,str(ROOT/'engine'))
import registration as reg
from edge_matte import refine as e2
from edge_v4 import refine as e4
cv.setNumThreads(1)
def connected(m,seed):
    lab,n=nd.label(m);i=np.unique(lab[m&seed]);return np.isin(lab,i[i>0])
def bg_mask(a):
    p=np.concatenate([a[100:1400,:45].reshape(-1,3),a[100:1400,-45:].reshape(-1,3)])
    bg=np.median(p,axis=0);tol=float(np.clip(np.percentile(np.abs(p-bg).max(1),99)+3,5,16))
    close=np.abs(a.astype(float)-bg).max(2)<=tol
    return close,bg,tol
def fill_small(g,allowed):
    holes=nd.binary_fill_holes(g)&~g&allowed; lab,n=nd.label(holes);count=np.bincount(lab.ravel());ok=np.flatnonzero((count>0)&(count<=180));return g|np.isin(lab,ok[ok>0])
def segment(aligned,base,kind):
    edit,_=edit_mask(kind);identity=rigmask('fixedIdentity');body=load('bodyAlpha');hands=rigmask('handFront')
    y,x=np.indices((H,W));fore=load('front')&~hands&edit
    close,bg,tol=bg_mask(aligned)
    delta=np.abs(aligned.astype(np.int16)-base.astype(np.int16)).max(2)
    v=aligned.astype(float)
    # Reject likely skin unless independently strong evidence; no color-only
    # reconstruction or background copy. Cautious for skin-like garments.
    skin=(v[:,:,0]>1.12*v[:,:,1])&(v[:,:,1]>1.04*v[:,:,2])&(v[:,:,0]-v[:,:,2]>17)
    seed=(abs(x-W/2)<47)&(y>450)&(y<600)&edit
    def calc(th):
        m=edit&~identity&~close&~skin&(delta>th)
        # Retain only central garment-connected support.
        g=connected(m,seed);return fill_small(g,edit&~identity&~skin)
    g=calc(16);h=calc(23)
    overlap=(g&h).sum()/max(1,(g|h).sum())
    # Source anatomical skin must not reappear beside narrower sleeves:
    # cover it or hide only raw-confirmed air in a contiguous local region.
    d=nd.distance_transform_edt(~g);occ=body&edit&~identity&~g&close&(d<=25)
    u=fore&~(g|occ)
    cuff=[float(((g|occ)&fore&(x<W//2)).sum()/max(1,(fore&(x<W//2)).sum())),float(((g|occ)&fore&(x>=W//2)).sum()/max(1,(fore&(x>=W//2)).sum()))]
    # Local cuff boundary band (rig wrist, max 12px) may contain natural exposed skin.
    u&=y<719
    boundary=nd.binary_dilation(g)&~g
    unexpected=boundary&~edit&~identity
    issues=[]
    for k,b in [('unstable-segmentation',overlap<.97),('implausible-area',not 45_000<g.sum()<210_000),('ambiguous-forearm',int(u.sum())>80),('insufficient-sleeve-coverage',min(cuff)<.85),('protected-contamination',bool((g&identity).any() or (occ&identity).any())),('mask-border-contact',bool((unexpected&(y<717)&(y>405)).any())),('weak-background-contrast',tol>=16)]:
      if b:issues.append(k)
    return g,occ,u,{'area':int(g.sum()),'stability':float(overlap),'uncertainForearmPixels':int(u.sum()),'cuffCoverage':cuff,'backgroundMedian':bg.tolist(),'backgroundTolerance':tol,'issues':issues}
def compile_raw(raw,out,kind,source_hash=None):
    out=Path(out);out.mkdir(exist_ok=True,parents=True)
    base=reg.native(REF/'input-gray.png');a=reg.native(raw);edit,_=edit_mask(kind)
    registration=reg.measure(base,a,edit,'upper',True)
    if not registration.get('robustCandidate'):return {'quality':'reject','issues':['registration-unreliable'],'registration':registration}
    bg=np.median(a[:,:45].reshape(-1,3),axis=0)
    aligned=cv.warpAffine(a,np.array(registration['matrix']),(W,H),borderValue=tuple(float(x) for x in bg))
    g,occ,u,q=segment(aligned,base,kind);identity=rigmask('fixedIdentity')
    original=np.dstack([aligned*g[...,None],g.astype(np.uint8)*255])
    _,er,_=e2(aligned,g,original,identity);layer,edge=e4(aligned,g,original,identity,er)
    issues=q['issues'][:]
    if any(edge.get(k,0) for k in ('protected_pixels_changed','interior_pixels_changed','added_support_pixels','removed_support_pixels')):issues.append('edge-preservation')
    result={'contract':'vell-layered-v1-research','rig':'vell-reference-03-v1','slot':'upper','type':'sweatshirt' if kind in ('sweatshirt','hoodie','zip-hoodie') else 'closed-jacket','subtype':kind,'category':'upper','quality':'reject' if issues else 'visual_review','issues':issues,'registration':registration,'segmentation':q,'edge':edge,'sourceSHA256':source_hash,'rawSHA256':hashlib.sha256(Path(raw).read_bytes()).hexdigest(),'manualEdits':0,'pairIndependent':True,'generationCalls':0}
    for n,v in [('layer',layer),('occlusion',occ.astype(np.uint8)*255),('garment-mask',g.astype(np.uint8)*255),('uncertainty',u.astype(np.uint8)*255),('aligned',aligned)]:
        Image.fromarray(v).save(out/(n+'.png'))
        if n in ('layer','occlusion'):(out/(n+'.bin')).write_bytes(gzip.compress(v.tobytes(),mtime=0))
    result['files']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in out.iterdir() if p.is_file() and p.name!='result.json'}
    (out/'result.json').write_text(json.dumps(result,indent=2));return result
