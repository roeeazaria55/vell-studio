from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
root=Path('site/dist')
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
def f(i,j,b):
 im=Image.frombytes('RGBA',(691,1536),Path(f'frames/{i}-{j}.rgba').read_bytes())
 return Image.alpha_composite(Image.new('RGBA',im.size,b),im).convert('RGB')
for bg,c in [('black','#050505'),('white','#f7f7f7'),('gray','#aaa'),('blue','#547caa')]:
 o=Image.new('RGB',(680,1050),'#151515');d=ImageDraw.Draw(o)
 for idx,i in enumerate([0,1,2,4]):
  for j in range(3):
   a=f(i,j,c).crop((100,190,590,1400));a.thumbnail((170,318))
   o.paste(a,(idx*170+(170-a.width)//2,j*350));d.text((idx*170+4,j*350+320),['Levi White','Adidas Black','Bayern','Unit 150 10E'][idx],font=font,fill='white')
 o.save(root/f'matrix-{bg}.jpg',quality=94)
# True image crop, same geometry; no cosmetic alterations to evidence.
o=Image.new('RGB',(1080,760),'#1a1a1a');d=ImageDraw.Draw(o)
for j,c in enumerate(['#050505','#f7f7f7']):
 for i,k in enumerate([5,7,4]):
  a=f(k,0,c).crop((150,390,540,770)).resize((360,350))
  o.paste(a,(i*360,j*380));d.text((i*360+8,j*380+352),['R5 manual','10D v2 before','10E E4 same fit'][i],font=font,fill='white')
o.save(root/'details.jpg',quality=97)
o=Image.new('RGB',(900,600),'#1a1a1a');d=ImageDraw.Draw(o)
for j,(c,i,k) in enumerate([('#050505',7,4),('#f7f7f7',7,4)]):
 for n,q in enumerate([i,k]):
  im=f(q,0,c).crop((413,550,493,755)).resize((225,565))
  o.paste(im,(j*450+n*225,0));d.text((j*450+n*225+6,573),['Before E4','After E4'][n],font=font,fill='white')
o.save('evidence/side-seam-magnified.jpg',quality=97)
# Gray candidate with all pants, before and after.
o=Image.new('RGB',(900,940),'#1a1a1a');d=ImageDraw.Draw(o)
for j in range(3):
 for i,k in enumerate([6,3,4]):
  im=f(k,j,'#050505').crop((100,190,590,1400));im.thumbnail((300,285));o.paste(im,(i*300+(300-im.width)//2,j*310))
  d.text((i*300+8,j*310+288),['10C E2','10C E4','10D-v2 E4'][i]+' '+['505','NAOKI','Cargo'][j],font=font,fill='white')
o.save('evidence/all-pants-comparison.jpg',quality=95)
