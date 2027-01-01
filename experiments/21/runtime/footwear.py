"""Low-top shoe extraction research only. Input must be aligned to reference grid.
An actual generated footwear edit is needed for validation; no image generation here.
"""
import numpy as np, hashlib, gzip, json
from scipy import ndimage as nd
from pathlib import Path
from PIL import Image
W,H=691,1536
def extract(aligned,base,rig_shoe,landmarks,bg=(192,192,192)):
    if aligned.shape!=(H,W,3) or base.shape!=aligned.shape:raise ValueError('grid')
    # Compare unchanged anatomical regions, not shoe points. At this point the
    # registration transform must already have been validated independently.
    y,x=np.indices((H,W)); safe=(y<1150)
    delta=np.max(np.abs(aligned.astype(int)-base.astype(int)),axis=2)
    if np.mean(delta[safe]>25)>.012:return {'state':'reject','reason':'protected-regions'},None
    shoe=np.array(rig_shoe)>0
    yy,xx=np.where(shoe)
    if len(yy)<100:return {'state':'reject','reason':'shoe-reference'},None
    # A tightly bounded low-top workspace; cannot establish height of boots.
    ymin,ymax=yy.min()-12,yy.max()+18
    dist=np.max(np.abs(aligned.astype(int)-np.array(bg)),axis=2)
    foreground=dist>18
    allowed=(y>=ymin)&(y<=ymax)&(x>=xx.min()-30)&(x<=xx.max()+30)
    mask=np.zeros((H,W),bool);anchors=[]
    for side,(cx,cy) in enumerate(landmarks):
        region=allowed&((x<W//2) if side==0 else (x>=W//2))
        labels,n=nd.label(foreground&region);count=np.bincount(labels.ravel());count[0]=0
        if not count.max():return {'state':'reject','reason':'missing-shoe'},None
        label=count.argmax();component=labels==label;cnt=int(component.sum())
        ys,xs=np.where(component)
        if cnt<300 or cnt>10000 or ys.max()>=ymax or xs.min()<=xx.min()-30 or xs.max()>=xx.max()+30:return {'state':'reject','reason':'unsupported-shape-or-crop'},None
        if abs(float(xs.mean())-cx)>45 or abs(float(ys.max())-float(yy.max()))>30:return {'state':'reject','reason':'anchor-displacement'},None
        if (foreground&region&~component).sum()>max(100,cnt*.08):return {'state':'reject','reason':'ambiguous-components'},None
        # No invented ankle or forced erasure: if new silhouette fails to cover
        # original footwear, renderer must not expose a missing foot.
        original=shoe&region
        if (original&~component).sum()>max(30,original.sum()*.03):return {'state':'reject','reason':'uncovered-original-footwear'},None
        mask|=component;anchors.append({'centerX':round(float(xs.mean()),2),'bottomY':int(ys.max()),'pixels':cnt})
    rgba=np.zeros((H,W,4),np.uint8);rgba[mask,:3]=aligned[mask];rgba[mask,3]=255
    return {'state':'visual_review','validatedOn':'synthetic-only until real saved footwear raw','rig':'vell-reference-03-v1','anchors':anchors,'maskSHA256':hashlib.sha256(mask.astype('uint8').tobytes()).hexdigest(),'layerSHA256':hashlib.sha256(rgba.tobytes()).hexdigest(),'contactShadow':'not validated','requiresRealFootwear':True},(rgba,mask.astype('uint8')*255)
if __name__=='__main__':
    r=Path(__file__).resolve().parents[1]; rig=json.loads((r/'web/rig.json').read_text())
    # Independent, procedural shoe shapes, not recolored rig pixels.
    # Use a neutral synthetic aligned scene and rectangular/elliptical references.
    base=np.full((H,W,3),192,np.uint8);y,x=np.indices((H,W));ref=np.zeros((H,W),bool);scene=base.copy()
    for cx,cy in rig['landmarks']['shoe']:
        old=((x-cx)/24)**2+((y-cy)/11)**2<=1
        new=((x-cx)/29)**2+((y-cy)/13)**2<=1
        ref|=old;scene[new]=[45,66,92];scene[new&(y>cy+5)]=[230,228,220];scene[new&(y<cy)&(abs(x-cx)%7==0)]=[217,217,215]
    out,asset=extract(scene,base,ref,rig['landmarks']['shoe']);assert out['state']=='visual_review',out
    assert np.array_equal(asset[0][asset[1]>0,:3],scene[asset[1]>0])
    bad=scene.copy();bad[:,345:]=192
    rejected,_=extract(bad,base,ref,rig['landmarks']['shoe']);assert rejected['state']=='reject'
    bad=scene.copy();bad[:300]=20
    identity,_=extract(bad,base,ref,rig['landmarks']['shoe']);assert identity['state']=='reject'
    out.update({'missingPairRejected':rejected,'protectedChangeRejected':identity,'originalRgbPreserved':True})
    (r/'footwear21.json').write_text(json.dumps(out,indent=2));print(out)
