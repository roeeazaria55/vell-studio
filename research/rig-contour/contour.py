"""Repair concave cuff gaps only when rig, opposite panel and independent parser agree."""
from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
import json
import sys
import time
import numpy as np
from PIL import Image
from scipy import ndimage as nd

def repair(mask, semantic, rig, body, front):
    landmarks=rig['landmarks']
    shoulders=np.array(landmarks['shoulder'])
    pits=np.array(landmarks['armpit'])
    width=shoulders[1,0]-shoulders[0,0]
    y,x=np.indices(mask.shape)
    axis=np.interp(y,[shoulders[0,1],pits[0,1]],[shoulders[:,0].mean(),pits[:,0].mean()])
    reflected=np.rint(2*axis-x).astype(int).clip(0,mask.shape[1]-1)
    across=mask[y,reflected]
    # A local notch must have observed cloth on either side. This disallows
    # outward growth along a single straight side or unsupported sleeve tip.
    radius=max(1,round(width*.045))
    closed=np.zeros_like(mask)
    for angle in np.linspace(0,np.pi,8,endpoint=False):
        line=np.zeros((2*radius+1,2*radius+1),bool)
        steps=np.linspace(-radius,radius,4*radius+1)
        line[np.rint(radius+steps*np.sin(angle)).astype(int),np.rint(radius+steps*np.cos(angle)).astype(int)]=True
        closed |= nd.binary_closing(mask,structure=line)
    panel=(y>=shoulders[:,1].mean()) & (y<landmarks['waist'][0][1]) & (abs(x-axis)>=np.diff(pits[:,0])[0]*.42)
    additions=~mask & semantic & across & closed & panel & body & ~front
    return mask|additions

def main():
    archive,parser=sys.argv[1:]
    with ZipFile(archive) as z:
        def img(name):return np.asarray(Image.open(BytesIO(z.read('dist/'+name+'.png'))))
        rig=json.loads(z.read('dist/rig.json'));body=img('bodyAlpha')>0;front=img('front')>0
        report=[]
        for j in range(4):
            start=time.process_time()
            m=img(f'{j}/alpha')>0
            semantic=np.fromfile(Path(parser)/f'layer-{j}.rgba',np.uint8).reshape(*m.shape,4)[...,3]>0
            result=repair(m,semantic,rig,body,front)
            np.dstack((img(f'{j}/aligned'),result.astype('uint8')*255)).tofile(f'layer-{j}.rgba')
            row={'shirt':j,'added':int((result&~m).sum()),'cpu_seconds':time.process_time()-start}
            if j==3:
                target=img('D/alpha')>0
                row.update(extra=int((result&~target).sum()),missing=int((target&~result).sum()))
            report.append(row)
        print(json.dumps(report));Path('results.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
