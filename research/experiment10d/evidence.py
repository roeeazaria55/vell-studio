from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
W,H=691,1536
root=Path('site/dist')
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',17)
def load(name):return Image.frombytes('RGBA',(W,H),Path('frames/'+name+'.rgba').read_bytes())
def bg(img,c): return Image.alpha_composite(Image.new('RGBA',img.size,c),img).convert('RGB')
def label(img,pos,s):ImageDraw.Draw(img).text(pos,s,fill='#e4e4e4',font=font)
names=['Levi White','Adidas Black','Bayern','Unit 150']
for name,c in [('black','#050505'),('white','#f7f7f7'),('gray','#aaaaaa'),('blue','#547caa')]:
    mat=Image.new('RGB',(4*170,3*350),'#17181a')
    for i in range(4):
      for j in range(3):
        im=bg(load(f'{i}-{j}'),c).crop((100,190,590,1400));im.thumbnail((170,318))
        x=i*170;y=j*350
        mat.paste(im,(x+(170-im.width)//2,y));label(mat,(x+5,y+320),names[i]+' '+str(j+1))
    mat.save(root/f'matrix-{name}.jpg',quality=94)
# unretouched pixel crops on contrasting backgrounds
out=Image.new('RGB',(1080,760),'#18191a')
for j,c in enumerate(['#050505','#f7f7f7']):
 for i,n in enumerate(['r5-0','base-4-0','4-0']):
    im=bg(load(n),c).crop((150,390,540,770));im=im.resize((360,350),Image.Resampling.LANCZOS)
    out.paste(im,(i*360,j*380));label(out,(i*360+8,j*380+352),['R5 manual','10C AR2 before','10D E2 after'][i])
out.save(root/'details.jpg',quality=97)
