from PIL import Image,ImageDraw
import numpy as np
from pathlib import Path
from scipy import ndimage as nd
import json
E=Path(__file__).parent/'evidence'; W,H=691,1536
def load(i,j,v):return np.frombuffer((E/f'{i}-{j}-{v}.rgba').read_bytes(),np.uint8).reshape(H,W,4)
def holes(a):
 b=a[:,:,3]<128; l,n=nd.label(b); ext=np.unique(np.r_[l[0],l[-1],l[:,0],l[:,-1]]);return b&~np.isin(l,ext)
report=[]
for i in range(5):
 for j in range(4):
  a,b=load(i,j,'before'),load(i,j,'after'); u=holes(b)&~holes(a); lab,n=nd.label(u); counts=np.bincount(lab.ravel())[1:]; area=int(u.sum())
  report.append(dict(upper=i,lower=j,newEnclosedPixels=area,componentsOver9=int((counts>9).sum()),maxComponent=int(counts.max()) if len(counts) else 0))
print(json.dumps(report,indent=2))
(E/'hole-audit.json').write_text(json.dumps(report,indent=2))
def bg_crop(a,bg,box):
 p=Image.new('RGBA',(W,H),bg);p.alpha_composite(Image.fromarray(a));return p.convert('RGB').crop(box)
# Actual screenshot pair, comparison close-up; include four backgrounds.
box=(175,575,520,1060); width,height=box[2]-box[0],box[3]-box[1]
s=Image.new('RGB',(width*2,height*4+32),'#181a1e');d=ImageDraw.Draw(s);d.text((8,8),'Before: base shorts visible',fill='white');d.text((width+8,8),'After: owned garment removed',fill='white')
for k,bg in enumerate(['#08090a','#ededeb','#777b81','#516789']):
 for v,n in enumerate(['before','after']):s.paste(bg_crop(load(3,0,n),bg,box),(v*width,32+k*height))
s.save(E/'screenshot-pair.jpg',quality=94)
# Whole corrected matrix on 4 backgrounds, contact sheet for private quality review.
for k,bg in enumerate(['#08090a','#ededeb','#777b81','#516789']):
 canvas=Image.new('RGB',(5*140,4*325),bg)
 for j in range(4):
  for i in range(5):
   z=bg_crop(load(i,j,'after'),bg,(145,245,550,1315));z.thumbnail((140,325))
   canvas.paste(z,(i*140,j*325))
 canvas.save(E/f'matrix-after-{k}.jpg',quality=94)
