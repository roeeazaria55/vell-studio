"""Experimental conservative, exterior-only RGB decontamination; no shape warp.
Only pixels already in cloth support within 3px of its boundary may change.
All source assets stay immutable. R5 is never an input.
"""
from pathlib import Path
import json,hashlib,gzip
import numpy as np
from scipy import ndimage as nd
from PIL import Image
BAND=3
MIN_CONTRAST=65.
MAX_RESIDUAL=15.
def refine(source,cloth,module,protected):
    rgb=source.astype(np.float32); g=cloth.astype(bool); ma=module.copy()
    bg=np.median(np.concatenate([rgb[:,:20].reshape(-1,3),rgb[:,-20:].reshape(-1,3)]),axis=0)
    # Only exterior-connected pixels consistent with the observed background.
    b0=(np.linalg.norm(rgb-bg,axis=2)<=18)&~g
    seeds=np.zeros(g.shape,bool);seeds[:,0]=b0[:,0];seeds[:,-1]=b0[:,-1];seeds[0]=b0[0];seeds[-1]=b0[-1]
    b=nd.binary_propagation(seeds,mask=b0)
    dist=nd.distance_transform_edt(g)
    d_bg=nd.distance_transform_edt(~b)
    inner=g&(dist>BAND)
    _,ii=nd.distance_transform_edt(~inner,return_indices=True)
    ring=g&(dist<=BAND)&(d_bg<=BAND+1)&~protected&(ma[:,:,3]==255)
    y,x=np.where(ring)
    c=rgb[y,x]; f=rgb[ii[0,y,x],ii[1,y,x]]; v=f-bg
    contrast=np.linalg.norm(v,axis=1)
    a=np.sum((c-bg)*v,axis=1)/np.maximum(1,np.sum(v*v,axis=1))
    residual=np.linalg.norm(c-(bg+a[:,None]*v),axis=1)
    valid=(contrast>=MIN_CONTRAST)&(residual<=MAX_RESIDUAL)&(a>=.045)&(a<=.94)
    y,x=y[valid],x[valid];a=a[valid];f=f[valid];c=c[valid]
    # If numerical colour recovery would be implausible, abstain.
    aa=np.maximum(a,.08)
    rec=(c-(1-aa[:,None])*bg)/aa[:,None]
    good=(np.linalg.norm(rec-f,axis=1)<=40)&(rec.min(axis=1)>=-2)&(rec.max(axis=1)<=257)
    y,x=y[good],x[good];a=aa[good];rec=rec[good]
    e1=ma.copy();e2=ma.copy()
    e1[y,x,3]=e2[y,x,3]=np.rint(a*255).astype('uint8')
    e2[y,x,:3]=np.rint(rec).clip(0,255).astype('uint8')
    changed=np.any(e2!=ma,axis=2); valid_color=changed&(np.any(e2[:,:,:3]!=ma[:,:,:3],axis=2))
    assert not np.any(changed&(~g|protected|(dist>BAND)))
    assert np.array_equal(e2[:,:,3]>0,ma[:,:,3]>0)
    report=dict(backgroundRGB=bg.tolist(),edge_candidates=int(ring.sum()),changed_pixels=int(changed.sum()),changed_rgb=int(valid_color.sum()),max_distance_inside_mask=float(dist[changed].max()) if changed.any() else 0,removed_support_pixels=0,added_support_pixels=0,protected_pixels_changed=0,interior_pixels_changed=0,alpha_equiv_area_reduced=round(float((ma[:,:,3].astype(float)-e2[:,:,3]).sum()/255),2),median_selected_alpha=float(np.median(a)) if len(a) else None,abstained=int(ring.sum()-changed.sum()))
    if changed.any():
      base=ma[changed,:3].astype(float)*ma[changed,3:4]/255
      for name,layer in [('E1',e1),('E2',e2)]:
        new=layer[changed,:3].astype(float)*layer[changed,3:4]/255
        report[name+'_black_edge_luminance_mean']=round(float(new.mean()),3)
      report['E0_black_edge_luminance_mean']=round(float(base.mean()),3)
    return e1,e2,report
def read(p,mode):return np.array(Image.open(p).convert(mode))
def main():
    # Deterministic ground truth (anti-aliased circular edge) on black/gray/white.
    yy,xx=np.indices((192,192));dist=np.sqrt((xx-96)**2+(yy-96)**2)
    a=np.clip(57.5-dist,0,1);g=a>0;rep=[]
    for base,fg in [(205,25),(0,220),(235,72),(0,25)]:
      source=np.rint(a[:,:,None]*np.array([fg]*3)+(1-a[:,:,None])*base).astype('uint8')
      m=np.dstack([source,(g*255).astype('uint8')]);e1,e2,r=refine(source,g,m,np.zeros_like(g))
      gt=a*np.float32(fg);edge=g&(a<1)
      for name,img in [('E0',m),('E1',e1),('E2',e2)]:
        pred=img[:,:,0].astype(float)*img[:,:,3]/255
        r[name+'_black_MAE_vs_truth']=round(float(np.abs(pred[edge]-gt[edge]).mean()),3)
      r['fixture']=[base,fg];rep.append(r)
    data=[];protected=read('../tenb/dist/protected.png','L')>127
    for i,p in enumerate([Path('../tenb/dist')/str(i) for i in range(4)]+[Path('../tenctest/gray/dist/3')]):
      source=read(p/'aligned.png','RGB');cloth=read(p/'AR2cloth.png','L')>127;module=read(p/'AR2.png','RGBA')
      e1,e2,r=refine(source,cloth,module,protected);out=Path('assets')/str(i);out.mkdir(parents=True,exist_ok=True)
      for name,img in [('E1',e1),('E2',e2)]:
        Image.fromarray(img).save(out/(name+'.png'))
        (out/(name+'.bin')).write_bytes(gzip.compress(img.tobytes(),mtime=0))
      delta=np.any(e2!=module,axis=2)
      Image.fromarray((delta*255).astype('uint8')).save(out/'difference.png')
      r.update(asset=i,algorithmSHA256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest())
      data.append(r)
    Path('edge.json').write_text(json.dumps(dict(synthetic=rep,assets=data),indent=2))
    print(json.dumps(dict(synthetic=[{k:r[k] for k in ['fixture','E0_black_MAE_vs_truth','E1_black_MAE_vs_truth','E2_black_MAE_vs_truth']} for r in rep],assets=data),indent=2))
if __name__=='__main__':main()
