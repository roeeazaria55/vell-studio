"""Evaluate product-photo support without fitting to the manual D reference."""
import io,json,hashlib,time,zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
start=time.process_time()
z=zipfile.ZipFile('../VELL-09B.zip')
def image(name):return Image.open(io.BytesIO(z.read('dist/'+name)))
def trim(mask):
    yy,xx=np.nonzero(mask)
    return xx.min(),yy.min(),xx.max()+1,yy.max()+1
rows=[]
for j,name in enumerate(['product.jpg','JV7197.jpg','bayern.jpg','source.jpg']):
    data=z.read('dist/'+name)
    assert hashlib.sha256(data).hexdigest()==json.loads(z.read(f'dist/{j}/M1.json'))['garment']
    src=image(name).convert('RGB');src.thumbnail((512,512));rgb=np.asarray(src).astype(float)
    # Establish a studio-backdrop precondition before attempting registration.
    strips=np.concatenate((rgb[:,0],rgb[:,-1],rgb[0],rgb[-1]))
    bg=np.median(strips,axis=0)
    err=np.linalg.norm(strips-bg,axis=1)
    row={'id':j,'paired':True,'rim_p95':float(np.percentile(err,95))}
    if np.percentile(err,95)>20 or bg.mean()<180:
        row['decision']='unreliable backdrop or cropped source';rows.append(row);continue
    objects,n=nd.label(np.linalg.norm(rgb-bg,axis=2)>18)
    silhouette=nd.binary_fill_holes(objects==np.argmax(np.bincount(objects.ravel())[1:])+1)
    sx,sy,ex,ey=trim(silhouette)
    if sx==0 or sy==0 or ex==src.width or ey==src.height:
        row['decision']='foreground reaches image edge';rows.append(row);continue
    base=np.asarray(image(f'{j}/alpha.png'))>0
    # Fit vertical extent and torso width only. The sleeve is held out.
    dx,dy,fx,fy=trim(base)
    def torso(mask,lo,hi):
        yy,xx=np.where(mask[lo:hi])
        return np.percentile(xx,[2,98])
    a=torso(silhouette,int(sy+.62*(ey-sy)),int(sy+.83*(ey-sy)))
    b=torso(base,int(dy+.62*(fy-dy)),int(dy+.83*(fy-dy)))
    y,x=np.indices(base.shape)
    source_x=a[0]+(x-b[0])*np.ptp(a)/np.ptp(b)
    source_y=sy+(y-dy)*(ey-sy)/(fy-dy)
    registered=nd.map_coordinates(silhouette.astype('uint8'),[source_y,source_x],order=0)>0
    # Compare observed outer sleeve endpoints against the transformed source.
    def edges(m,r):
        cols=np.flatnonzero(m[r]);return np.array([cols.min(),cols.max()]) if len(cols) else np.array([np.nan,np.nan])
    sleeve_rows=np.arange(int(dy+.15*(fy-dy)),int(dy+.44*(fy-dy)))
    errors=np.abs(np.array([edges(registered,r)-edges(base,r) for r in sleeve_rows]))
    row.update(sleeve_endpoint_median_px=float(np.nanmedian(errors)),sleeve_endpoint_p95_px=float(np.nanpercentile(errors,95)),decision='geometry diagnostic only')
    rows.append(row)
# Independent labels near the observed fold: reference cloth missing in best
# candidate vs close exterior of both the manual garment and fixed body.
rgb=np.asarray(image('3/aligned.png'));ref=np.asarray(image('D/alpha.png'))>0
body=np.asarray(image('bodyAlpha.png'))>0
out=np.fromfile('../contour/layer-3.rgba',np.uint8).reshape(*ref.shape,4)[...,3]>0
y,x=np.indices(ref.shape);roi=(x>405)&(x<485)&(y>=520)&(y<620)
pos=rgb[roi&ref&~out];neg=rgb[roi&~ref&~body&(nd.distance_transform_edt(~ref)<=6)]
from collections import Counter
p=Counter(map(tuple,pos));n=Counter(map(tuple,neg))
overlap=sum(min(p[k]/len(pos),n[k]/len(neg)) for k in p)
result={'sources':rows,'fold':{'positive_count':len(pos),'exterior_count':len(neg),'positive_rgb_also_seen_in_exterior':sum(p[k] for k in p if k in n),'equal_prior_empirical_rgb_error_floor':overlap/2},'cpu_seconds':time.process_time()-start}
print(result);Path('pair-results.json').write_text(json.dumps(result,indent=2))
