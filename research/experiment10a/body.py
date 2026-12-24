"""Research only. Run from private 10A kit root with compiler.py, numpy, Pillow and scipy. Owner review pending."""
from compiler import *
from scipy import ndimage as nd
y,x=np.indices((1536,691));r=abs(x-345)
body=read('bodyAlpha')>0
front=mask('front')
rig=json.load(open('dist/rig.json'))['landmarks']
neck=rig['neck'][0][1];wrist=rig['wrist'][0][1]
def save(name,v):
 Image.fromarray(v).save('dist/'+name+'.png')
 P('dist/'+name+'.bin').write_bytes(gzip.compress(v.tobytes(),mtime=0))
def build(j):
 q=str(j)+'/';a=read(q+'aligned');g=mask(q+'alpha')
 v=a.max(2);R,G,B=a.astype(float).transpose(2,0,1)
 # Upper silhouette by external support, preserving enclosed shadows at cuffs.
 upper=(y>=neck-10)&(y<610)
 lit=(v>5)&upper
 support=nd.binary_fill_holes(nd.maximum_filter(lit,size=(5,7)))
 support=nd.minimum_filter(support,size=(5,7))
 skin=(R>38)&(R>G*1.06)&(G>B)&(r>100)
 arms=skin&body&(y>=580)&(y<wrist)
 extent=(support&upper&((y<575)|skin)&((y>405)|(r<48)|g))|arms
 extent&=nd.maximum_filter(g|body,size=9)
 # Preserve the fitted outer contour. Keep the entire cuff interior when it borders skin.
 cuff=nd.maximum_filter(g,size=17)&nd.maximum_filter(skin,size=15)&body&(y>492)&(y<625)
 extent=(extent&(skin|g))|(cuff&(v>3))|(skin&body&(y>=390)&(y<575))
 # shared rig connections
 for k,end in enumerate([604,666,wrist]):
  for mode in (['','rawEdge','noHide','hard'] if k==1 else ['']):
   maskU=extent.copy()
   if mode=='rawEdge':maskU&=v>5
   fade=np.clip((y-390)/14,0,1)*np.clip((end-y)/32,0,1)
   if mode=='hard':fade=((y>=390)&(y<end)).astype(float)
   alpha=np.where(g,255,np.rint(255*maskU*fade)).astype('uint8')
   hide=body&~g&upper&(r>47)&((y<555)|((y<end-32)&~maskU&(v<6)))
   hide&=(alpha==0)&((y<505)|((y<550)&(r<111)))
   if mode=='noHide':hide[:]=False
   name=q+'U'+str(k+1)+mode
   save(name,np.dstack((a*(alpha>0)[:,:,None],alpha)))
   save(name+'hide',hide.astype('uint8')*255)
for j in range(4):build(j)
