"""E3: improve low-opacity bright-background spill at supported outer edges.
No item id, manual mask, shape warp, or new pixels. Never edit cloth interior,
anatomy overlays or protected pixels. E2 reused; fail closed on ambiguity.
"""
import sys,json,gzip,hashlib
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from PIL import Image
sys.path.insert(0,str(Path('../tend').resolve()))
from edge_matte import refine as e2_refine
BAND=3
def refine(source,cloth,module,protected,e2=None):
    g=cloth.astype(bool);prot=protected.astype(bool);rgb=source.astype(np.float32)
    if e2 is None:_,e2,_=e2_refine(source,g,module,prot)
    bg=np.median(np.concatenate([rgb[:,:20].reshape(-1,3),rgb[:,-20:].reshape(-1,3)]),axis=0)
    # Connected background outside garment; no inference of a background pixel based on darkness alone.
    tol=18.;eligible=(np.linalg.norm(rgb-bg,axis=2)<=tol)&~g
    seed=np.zeros(g.shape,bool);seed[:,0]=eligible[:,0];seed[:,-1]=eligible[:,-1];seed[0]=eligible[0];seed[-1]=eligible[-1]
    ext=nd.binary_propagation(seed,mask=eligible)
    if not ext.any():return e2.copy(),{'abstain':'no exterior seed','changed_vs_e2':0}
    d=nd.distance_transform_edt(g); db,bi=nd.distance_transform_edt(~ext,return_indices=True)
    core=g&(d>BAND)
    if not core.any():return e2.copy(),{'abstain':'no reliable foreground core','changed_vs_e2':0}
    _,fi=nd.distance_transform_edt(~core,return_indices=True)
    med=nd.median_filter(rgb,size=(3,3,1))
    ring=g&(d<=BAND)&(db<=BAND+1)&~prot&(module[:,:,3]==255)
    y,x=np.where(ring);c=rgb[y,x];b=med[bi[0,y,x],bi[1,y,x]];f=med[fi[0,y,x],fi[1,y,x]]
    v=f-b;contrast=np.linalg.norm(v,axis=1)
    a=np.sum((c-b)*v,axis=1)/np.maximum(np.sum(v*v,axis=1),1.)
    ac=np.clip(a,0,1);res=np.linalg.norm(c-(b+ac[:,None]*v),axis=1)
    # Require a bright contaminant, darker local cloth, and the image evidence of a simple mixture.
    # Dark and near-equal backgrounds abstain (10D E2 retained).
    valid=(contrast>=85)&((b-f).mean(1)>=45)&(np.linalg.norm(b-bg,axis=1)<=18)&(a>=-.035)&(a<=.90)&(res<=10.)
    # Never undo earlier changes for weak proposals; only refine a still opaque E2 pixel or
    # the low-alpha numerical singularity. At low alpha, use measured local foreground
    # colour with conservative min alpha of 1/255, not background RGB or inpainting.
    valid &= (e2[y,x,3]==255)|(a<.12)
    aa=np.maximum(ac,1/255)
    recovered=(c-(1-aa[:,None])*b)/aa[:,None]
    low=(ac<.10)
    good=(np.linalg.norm(recovered-f,axis=1)<=45)&(recovered.min(1)>=-2)&(recovered.max(1)<=257)
    local=(res<=5)&(ac<.18)  # regularized small-alpha estimate, tightly supported
    accept=valid&(good|low&(res<=5)|local)
    out=e2.copy();yy,xx=y[accept],x[accept];aa2=np.rint(aa[accept]*255).clip(1,255).astype(np.uint8)
    use_local=low[accept]|~good[accept]
    colors=recovered[accept].copy();colors[use_local]=f[accept][use_local]
    out[yy,xx,:3]=np.rint(colors).clip(0,255).astype(np.uint8);out[yy,xx,3]=aa2
    changed=np.any(out!=e2,axis=2)
    assert np.array_equal(out[:,:,3]>0,module[:,:,3]>0)
    assert not (changed&(~g|prot|(d>BAND))).any()
    # Same inspection pixels for E0/E2/E3, not cherry-picked changed pixels.
    # Metric is proxy: near-neutral, bright premultiplied edge signal on black within
    # bright-background/dark-cloth exterior edge; no independent annotation.
    sig=np.zeros(g.shape,bool);sig[y,x]=(contrast>=85)&((b-f).mean(1)>=45)
    def bright(l):
      prem=l[:,:,:3].astype(float)*l[:,:,3:4]/255
      return int(np.sum(sig&(prem.mean(2)>80)))
    def lum(l):return float((l[sig,:3].astype(float)*l[sig,3:4]/255).mean()) if sig.any() else None
    exact=((np.linalg.norm(rgb-bg,axis=2)<=10)&g)
    report=dict(ring=int(ring.sum()),bright_background_supported_band=int(sig.sum()),changed_vs_e2=int(changed.sum()),
      near_zero_alpha_pixels=int((changed&(out[:,:,3]<=5)).sum()),removed_support_pixels=0,added_support_pixels=0,
      protected_pixels_changed=0,interior_pixels_changed=0,anatomy_pixels_changed=0,
      max_distance_inside_mask=float(d[changed].max()) if changed.any() else 0,
      alpha_equiv_area_reduced_vs_e2=float((e2[:,:,3].astype(float)-out[:,:,3]).sum()/255),
      bg_like_inside_cloth=int(exact.sum()),bg_like_inside_ring=int((exact&ring).sum()),
      bright_edge_pixels_E0=bright(module),bright_edge_pixels_E2=bright(e2),bright_edge_pixels_E3=bright(out),
      supported_band_black_luminance_E0=lum(module),supported_band_black_luminance_E2=lum(e2),supported_band_black_luminance_E3=lum(out),
      ambiguous_untouched=int(sig.sum()-changed.sum()))
    return out,report
def img(p,m):return np.array(Image.open(p).convert(m))
def synthetic():
    # Predeclared independent ground truth: antialiased circles/diagonal with varying
    # foreground/background colours; include conservative over-inclusion, contrast failure.
    yy,xx=np.indices((192,192));z=np.sqrt((xx-96)**2+(yy-96)**2); results=[]
    for k,(bg,fg,over) in enumerate([(205,25,0),(205,25,1),(235,72,1),(0,220,0),(0,25,1),(140,128,1),(200,30,2),(205,80,0)]):
      alpha=np.clip(57.5-z,0,1);g=z<57.5+over
      # grayscale fabric includes gentle high-frequency natural variation.
      f=np.clip(fg+3*np.sin(xx*.14)+2*np.sin(yy*.24),0,255)
      obs=np.rint(alpha*f+(1-alpha)*bg).astype(np.uint8)
      src=np.repeat(obs[:,:,None],3,axis=2);orig=np.dstack([src,(g*255).astype(np.uint8)])
      _,e2,_=e2_refine(src,g,orig,np.zeros_like(g));e3,r=refine(src,g,orig,np.zeros_like(g),e2)
      edge=g&(alpha<1)
      gt0=alpha*f;gt1=gt0+(1-alpha)*255
      errors={}
      for name,a in [('E0',orig),('E2',e2),('E3',e3)]:
        comp=a[:,:,0].astype(float)*a[:,:,3]/255
        w=comp+(1-a[:,:,3].astype(float)/255)*255
        errors[name]={'blackMAE':float(np.abs(comp[edge]-gt0[edge]).mean()),'whiteMAE':float(np.abs(w[edge]-gt1[edge]).mean())}
      results.append(dict(fixture=k,bg=bg,fg=fg,overmask=over,results=errors,report=r))
    return results
def main():
    prot=img('../tenb/dist/protected.png','L')>127
    paths=[Path('../tenb/dist')/str(i) for i in range(4)]+[Path('../tenctest/gray/dist/3'),Path('../tendgen/dist/3')]
    synth=synthetic();data=[]
    for i,p in enumerate(paths):
      a=img(p/'aligned.png','RGB');g=img(p/'AR2cloth.png','L')>127;m=img(p/'AR2.png','RGBA')
      e2=img((Path('../tend/assets')/str(i)/'E2.png') if i<5 else p/'E2.png','RGBA')
      # Separate background-like color counts for cloth/patch, and body occlusion.
      pa=img(p/'AR2patch.png','L');oc=img(p/'AR2hide.png','L')>0
      bg=np.median(a[:,:20],axis=(0,1));dist=np.linalg.norm(a.astype(float)-bg,axis=2)
      layer,rep=refine(a,g,m,prot,e2)
      out=Path('assets')/str(i);out.mkdir(parents=True,exist_ok=True)
      Image.fromarray(layer).save(out/'E3.png');(out/'E3.bin').write_bytes(gzip.compress(layer.tobytes(),mtime=0))
      diff=np.any(e2!=layer,axis=2);Image.fromarray((diff*255).astype('uint8')).save(out/'difference.png')
      rep.update(asset=i,patch_pixels=int((pa>0).sum()),patch_near_bg=int(((pa>0)&(dist<=10)).sum()),occlusion_pixels=int(oc.sum()),algorithmSHA256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest());data.append(rep)
      print(i,rep,flush=True)
    Path('edge.json').write_text(json.dumps({'synthetic':synth,'assets':data},indent=2))
if __name__=='__main__':main()
