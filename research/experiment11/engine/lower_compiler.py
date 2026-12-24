import cv2 as c,numpy as np,hashlib,json,sys,pathlib,time,gzip
from PIL import Image
P=pathlib.Path
c.setNumThreads(1)
sha=lambda p:hashlib.sha256(P(p).read_bytes()).hexdigest()
def read(n):return np.array(Image.open('dist/'+n+'.png'))
def mask(n):return read(n)>127
def compile_item(cat,source,raw,out,extra_protected=None):
 t=time.monotonic()
 assert cat in ('upper','lower')
 U=cat=='upper'
 a=np.array(Image.open(raw).convert('RGB'))
 assert a.shape==(1536,704,3)
 a=a[:,6:697].copy()
 base=read('input')[:,6:697,:3]
 y,x=np.indices(a.shape[:2])
 body=mask('bodyAlpha')
 front=mask('front')|mask('protected')
 if extra_protected is not None:front|=extra_protected
 edit=read(cat+'Mask')[:,6:697,3]<128
 zone=c.dilate(edit.astype('uint8'),np.ones((181,81),'uint8'))>0
 d=c.absdiff(a,base).max(2)
 lateral=np.concatenate([a[100:1400,:70].reshape(-1,3),a[100:1400,-70:].reshape(-1,3)])
 center=np.median(lateral,axis=0)
 if center.max()<25:
  dark=a.max(2)<max(7,np.percentile(a[:,:80],99)+3)
  _,cc=c.connectedComponents(dark.astype('uint8'))
  bg=dark&np.isin(cc,np.unique(cc[:,0]))
 else:
  from scipy import ndimage as nd
  spread=np.abs(lateral.astype(float)-center).max(1)
  tol=float(np.clip(np.percentile(spread,99)+3,7,25))
  close=np.abs(a.astype(float)-center).max(2)<=tol
  cc,_=nd.label(close)
  bg=(cc>0)&np.isin(cc,np.unique(np.r_[cc[0],cc[-1],cc[:,0],cc[:,-1]]))
 domain=zone&~bg&~front&(y>=(399 if U else 608))&(y<(835 if U else 1220))
 def extract(k):
  c.setRNGSeed(10+k)
  seed=((abs(x-345)<54-k*10)&(y>460)&(y<683)) if U else ((abs(abs(x-345)-68)<18-5*k)&(y>701)&(y<1130))
  m=np.where(domain,np.where((d>24+k*8)&edit,3,2),0).astype('uint8')
  m[seed&domain]=1
  if not (m==1).any():return m==1
  c.grabCut(a,m,None,None,None,4,c.GC_INIT_WITH_MASK)
  _,lab=c.connectedComponents(m%2)
  return (lab>0)&np.isin(lab,np.unique(lab[seed]))
 g,h=extract(0),extract(1)
 iou=lambda a,b:float((a&b).sum()/max(1,(a|b).sum()))
 dist=c.distanceTransform((~g).astype('uint8'),c.DIST_L2,5)
 safe=((y>415)&(y<535)&(abs(x-345)>52)) if U else mask('shorts')
 missing=body&bg&safe&~front&~g
 occ=missing&(dist<=18)
 unknown=missing&~occ
 skin=body&g&(d<12)
 issues=[]
 for name,fail in [('unstable',iou(g,h)<.97),('area',not 39000<g.sum()<160000),('missing',unknown.sum()>80),('occlusion',occ.sum()>4500),('unchanged body contamination',skin.sum()>g.sum()*.04),('alignment',(d[body&(y<380)]>65).mean()>.2),('crop',np.any(g&((y==(834 if U else 1219))))) ]:
  if fail:issues.append(name)
 out=P(out);out.mkdir(exist_ok=True,parents=True)
 alpha=g.astype('uint8')*255
 layer=np.dstack([a*g[...,None],alpha])
 for n,v in dict(layer=layer,alpha=alpha,occlusion=occ,unknown=unknown,possibleSkin=skin,covered=g&body).items():
  if v.dtype==bool:v=v.astype('uint8')*255
  Image.fromarray(v).save(out/(n+'.png'))
  if n in ['layer','occlusion']:(out/(n+'.bin')).write_bytes(gzip.compress(v.tobytes(),mtime=0))
 contours=[v.reshape(-1,2).tolist() for v in c.findContours(alpha,c.RETR_EXTERNAL,c.CHAIN_APPROX_SIMPLE)[0]]
 line=[[int(i),int(np.where(g[:,i])[0][-1 if U else 0])] for i in np.where(g.any(0))[0]]
 meta=dict(id=sha(raw)[:20],category=cat,rig='vell-reference-03-v1',source=sha(source),raw=sha(raw),contours=contours,interface=line,anchors='rig.json',socket=['socket.json','shoe.json'],depth='body/lower except S1 front/upper/foreground',fit='unknown',lighting='unmeasured',model='gpt-image-2.6-sunburst',prompt='06b-'+cat,compatible='same rig only',hashes={p.name:sha(p) for p in out.glob('*.png')})
 q=dict(stability=iou(g,h),hidden=int(occ.sum()),covered=int((body&g).sum()),unknown=int(unknown.sum()),possibleSkin=int(skin.sum()),issues=issues,status='reject' if issues else 'visual review required',seconds=time.monotonic()-t)
 (out/'asset.json').write_text(json.dumps(dict(meta,quality=q)))
 return g,q
if __name__=='__main__':
 if len(sys.argv)>1:print(compile_item(*sys.argv[1:])[1])
 else:
  for cat,src,r,ref in [('upper','product.jpg','G2','Ideal'),('lower','jeans.jpg','raw','auto')]:
   g,q=compile_item(cat,'dist/'+src,'dist/'+r+'.png','dist/'+cat)
   b=read(ref)[:,:,3]>127
   print(cat,q,(g&b).sum()/(g|b).sum(),int((b&~g).sum()),int((g&~b).sum()))
