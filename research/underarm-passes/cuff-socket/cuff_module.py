"""Local dressed cuff socket from independent hem extrapolation on both banks."""
from pathlib import Path
from zipfile import ZipFile
import json,io,time
import numpy as np
from PIL import Image
from scipy.ndimage import median_filter
z=ZipFile('../VELL-09B.zip')
def img(name):return np.array(Image.open(io.BytesIO(z.read('dist/'+name+'.png'))))
rig=json.loads(z.read('dist/rig.json'))['landmarks']
pits=np.array(rig['armpit'])
scale=np.ptp(np.array(rig['shoulder'])[:,0])
report=[]
for j in range(4):
    start=time.process_time()
    mask=img(f'{j}/alpha')>0
    rgb=img(f'{j}/aligned')
    y,x=np.indices(mask.shape)
    # A dressed module carries the native dark fold between two fabric banks
    # only above the local sleeve hem. Infer both banks independently from
    # observations on the same arm. Retain the wrist/torso opening below.
    hem=np.max(np.where(mask,y,-1),axis=0)
    step=max(2,round(scale*.035))
    hem=median_filter(hem,size=step|1)
    cols=np.arange(mask.shape[1])
    end=np.minimum(hem[np.maximum(cols-step,0)],hem[np.minimum(cols+step,len(cols)-1)])
    left=np.maximum.accumulate(np.where(mask,x,-10000),axis=1)
    right=np.minimum.accumulate(np.where(mask,x,10000)[:,::-1],axis=1)[:,::-1]
    supported=(right-left<=2*step+1)&(y<end)&(abs(y-pits[0,1])<scale*.43)
    supported &= np.min(abs(x[...,None]-pits[:,0]),axis=2)<scale*.2
    supported &= ~(img('front')>0)
    # Avoid treating a hole in a broad sleeve panel as a socket: require
    # distinct sleeve and torso termination on opposing banks.
    supported &= abs(hem[np.maximum(cols-step,0)]-hem[np.minimum(cols+step,len(cols)-1)])>scale*.22
    out=mask|supported
    np.dstack([rgb,out.astype('uint8')*255]).tofile(f'layer-{j}.rgba')
    row={'shirt':j,'added':int((out&~mask).sum()),'cpu_seconds':time.process_time()-start}
    if j==3:
        truth=img('D/alpha')>0
        row.update(extra=int((out&~truth).sum()),missing=int((truth&~out).sum()))
    report.append(row)
Path('results.json').write_text(json.dumps(report,indent=2));print(report)
