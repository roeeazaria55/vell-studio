"""Fuse the bracketed matte with the frozen contour candidate, audit and render passes."""
from pathlib import Path
import io,json,zipfile
import numpy as np
from PIL import Image, ImageDraw
z=zipfile.ZipFile('../VELL-09B.zip')
def im(name):return np.array(Image.open(io.BytesIO(z.read('dist/'+name+'.png'))))
def rgba(path):return np.fromfile(path,np.uint8).reshape(1536,691,4)
for j in range(4):
    top=rgba(f'../contour/layer-{j}.rgba')
    out=rgba(f'../slit/layer-{j}.rgba')
    out[...,3]=np.maximum(top[...,3],out[...,3])
    out.tofile(f'layer-{j}.rgba')
ref=im('D/alpha')>0
candidate=out[...,3]>=128
print('union extra/missing',int((candidate&~ref).sum()),int((~candidate&ref).sum()))
master=np.array(Image.open(io.BytesIO(z.read('dist/master.webp'))).convert('RGB'))
body=im('bodyAlpha')
front=im('front')>0
occ=im('3/occ')>0
raw=im('3/aligned')
y,x=np.indices(body.shape)
missing=ref & (top[...,3]==0)
box=(398,510,485,628)
report={}
sheet=Image.new('RGB',(4*174,2*259),'white');d=ImageDraw.Draw(sheet)
def panel(n,label,rgb,alpha):
    a=Image.fromarray(rgb).convert('RGB')
    base=Image.new('RGB',a.size,'#9ca6ae')
    base.paste(a,mask=Image.fromarray(alpha.astype('uint8')))
    sheet.paste(base.crop(box).resize((174,236),Image.Resampling.NEAREST),((n%4)*174,(n//4)*259+20))
    d.text(((n%4)*174+5,(n//4)*259+3),label,fill='black')
full=np.full(body.shape,255,np.uint8)
panel(0,'aligned source',raw,full)
panel(1,'fixed body',master,body)
panel(2,'body after shirt occlusion',master,body*~occ)
panel(3,'front protected',master,body*front)
panel(4,'contour shirt',raw,top[...,3])
panel(5,'manual D cloth',raw,255*ref)
final=rgba('../contour/case-9.rgba')
panel(6,'contour outfit',final[...,:3],final[...,3])
panel(7,'candidate shirt',raw,out[...,3])
sheet.save('passes.png')
for key,roi in [('right', (x>405)&(y>=520)&(y<620)),('left',(x<285)&(y>=520)&(y<620))]:
    q=missing&roi
    report[key]={'missing':int(q.sum()),'transparent_output':int((q&(final[...,3]==0)).sum()),'outside_body':int((q&(body==0)).sum()),'body_hidden':int((q&(body>0)&occ).sum()),'front_intersections':int((q&front).sum()),'median_raw_rgb':np.median(raw[q],axis=0).tolist()}
report['union']={'extra':int((candidate&~ref).sum()),'missing':int((~candidate&ref).sum())}
Path('audit.json').write_text(json.dumps(report,indent=2))
