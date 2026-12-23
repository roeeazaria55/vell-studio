"""Generate private contact sheets and verify protected visible master pixels."""
from pathlib import Path
from zipfile import ZipFile
import gzip,io,json,base64
import numpy as np
from PIL import Image,ImageDraw
from hashlib import sha256
z=ZipFile('../VELL-09B.zip')
def img(name):return Image.open(io.BytesIO(z.read('dist/'+name+'.png')))
def buffer(name):return np.frombuffer(gzip.decompress(z.read('dist/'+name+'.bin')),np.uint8)
body=buffer('bodyAlpha.png').reshape(1536,691)
master=buffer('master.webp').reshape(1536,691,4)
region=(buffer('front.png').reshape(body.shape)>0)
region[:390]|=body[:390]>0
region &= body>0
grid=Image.new('RGB',(12*74,4*190)); detail=Image.new('RGB',(4*250,4*135))
frames=[]
for k in range(12):
    j=k//3
    out=np.fromfile(f'case-{k}.rgba',np.uint8).reshape(1536,691,4)
    assert np.array_equal(out[region,:3],master[region,:3])
    assert np.array_equal(out[region,3],body[region])
    im=Image.fromarray(out).crop((145,250,545,1290))
    f=io.BytesIO();im.save(f,'WEBP',lossless=True);frames.append(base64.b64encode(f.getvalue()).decode())
    for h,col in enumerate(['black','white','gray','#e390b7']):
        bg=Image.new('RGB',im.size,col)
        if h==3:
            d=ImageDraw.Draw(bg)
            for y in range(-400,1100,64):d.polygon([(0,y),(400,y+400),(400,y+432),(0,y+32)],fill='#519eaf')
        bg.paste(im,mask=im.getchannel('A'))
        grid.paste(bg.resize((74,190)),(k*74,h*190))
    if k%3==0:
        rgb=img(f'{j}/aligned').convert('RGB')
        def cloth(alpha):
            base=Image.new('RGB',rgb.size,'#aaaaaa');base.paste(rgb,mask=alpha);return base
        alpha=Image.fromarray(np.fromfile(f'layer-{j}.rgba',np.uint8).reshape(1536,691,4)[...,3])
        for c,p in enumerate([rgb,cloth(img(f'{j}/alpha')),cloth(alpha),Image.fromarray(out)]):
            detail.paste(p.crop((175,455,515,640)).resize((250,135)),(250*c,135*j))
grid.save('matrix.jpg');detail.save('underarms.jpg',quality=95)
def embed(p):return base64.b64encode(Path(p).read_bytes()).decode()
html='''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>VELL contour review</title><h2>VELL · research review</h2><select id="shirt"></select><select id="pants"></select><select id="bg"></select><p><img id="figure" style="height:65vh;max-width:100%;object-fit:contain"></p><p>Aligned source / 09B cloth / candidate cloth / candidate outfit</p><img style="width:100%" src="data:image/jpeg;base64,DETAIL"><script>const frames=FRAMES;for(const [el,values] of [[shirt,['Levis White','Adidas Black','Bayern Munich','Unit 150']],[pants,['Levis 505','NAOKI Beige','Black Cargo']],[bg,['Black','White','Gray','Colorful']]]) for(const label of values)el.add(new Option(label));function show(){figure.src='data:image/webp;base64,'+frames[3*shirt.selectedIndex+pants.selectedIndex];figure.style.background=['black','white','gray','repeating-linear-gradient(45deg,#e390b7 0 32px,#519eaf 32px 64px)'][bg.selectedIndex]}document.onchange=show;show()</script>'''
Path('VELL-contour-review.html').write_text(html.replace('DETAIL',embed('underarms.jpg')).replace('FRAMES',json.dumps(frames)))
print('protected visible pixels per case',region.sum(),'A/D hashes',[(name,sha256(z.read('dist/'+name+'.png')).hexdigest()) for name in ['A','D/alpha','D/layer']])
