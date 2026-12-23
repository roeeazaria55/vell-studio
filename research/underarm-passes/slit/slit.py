"""Bracketed alpha estimate for a narrow underarm notch on a fixed rig."""
import io,json,time,zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import maximum_filter1d, minimum_filter1d

def add_matte(rgb,mask,rig,protected):
    landmarks=rig['landmarks']
    shoulder=np.asarray(landmarks['shoulder']);pit=np.asarray(landmarks['armpit'])
    width=shoulder[1,0]-shoulder[0,0]
    span=int(round(.065*width))
    y,x=np.indices(mask.shape)
    # Find cloth samples that bracket a gap on this scanline.
    left=np.maximum.accumulate(np.where(mask,x,-10000),axis=1)
    right=np.minimum.accumulate(np.where(mask,x,10000)[:,::-1],axis=1)[:,::-1]
    gap=right-left-1
    zone=(np.min(abs(x[...,None]-pit[:,0]),axis=2)<width*.23)&(abs(y-pit[:,1].mean())<width*.45)
    unknown=~mask&zone&~protected&(gap>0)&(gap<=span)
    rows,cols=np.where(unknown)
    # Sample aligned opaque cloth on each bank. The exterior plate is the
    # row's observed lateral background. An ill-conditioned colour line abstains.
    samples=rgb.astype(float)
    fg=(samples[rows,left[unknown]]+samples[rows,right[unknown]])*.5
    bg=np.median(samples[:,:30],axis=1)[rows]
    diff=fg-bg
    norm=(diff*diff).sum(axis=1)
    alpha=np.clip(((samples[unknown]-bg)*diff).sum(axis=1)/np.maximum(norm,1),0,1)
    # Quantization: a two-level RGB vector can carry little opacity information.
    alpha[norm<12]=0
    layer=np.dstack([rgb,mask.astype('uint8')*255])
    layer[rows,cols,3]=np.rint(alpha*255).astype('uint8')
    return layer

def main():
    z=zipfile.ZipFile('../VELL-09B.zip')
    def img(name):return np.array(Image.open(io.BytesIO(z.read('dist/'+name+'.png'))))
    rig=json.loads(z.read('dist/rig.json'))
    front=img('front')>0
    stats=[]
    for j in range(4):
        start=time.process_time()
        m=img(f'{j}/alpha')>0
        out=add_matte(img(f'{j}/aligned'),m,rig,front)
        out.tofile(f'layer-{j}.rgba')
        row={'index':j,'added':int(((out[:,:,3]>=128)&~m).sum()),'cpu_seconds':time.process_time()-start}
        if j==3:
            ref=img('D/alpha')>0
            binary=out[:,:,3]>=128
            row.update(extra=int((binary&~ref).sum()),missing=int((~binary&ref).sum()))
        stats.append(row)
    Path('results.json').write_text(json.dumps(stats,indent=2));print(stats)
if __name__=='__main__':main()
