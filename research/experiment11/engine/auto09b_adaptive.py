from compiler import *
clock=time.perf_counter
def bginfo(a):
 lateral=np.concatenate((a[100:1400,:70].reshape(-1,3),a[100:1400,-70:].reshape(-1,3)))
 center=np.median(lateral,axis=0)
 spread=np.abs(lateral.astype(float)-center).max(1)
 threshold=float(np.clip(np.percentile(spread,99)+3,7,25))
 dist=np.abs(a.astype(float)-center).max(2)
 close=dist<=threshold
 lab,n=__import__('scipy').ndimage.label(close)
 border=np.unique(np.concatenate((lab[:,0],lab[:,-1],lab[0],lab[-1])))
 bg=(lab>0)&np.isin(lab,border)
 return bg,dist,threshold,center

def register(base,raw,rig,edit,category='upper'):
 assert category=='upper' and rig['id']=='vell-reference-03-v1'
 pts=[]
 for X,Y,w,h in [(345,320,84,88),(204,781,40,85),(482,781,40,85),(264,1231,70,86),(415,1231,70,86),(270,924,64,80),(401,924,64,80)]:
  sl=np.s_[Y-h//2:Y+h//2,X-w//2:X+w//2]
  def test(s):
   p=c.resize(base[sl],None,fx=s,fy=s)
   _,v,_,(u,t)=c.minMaxLoc(c.matchTemplate(raw[Y-150:Y+110,X-90:X+90],p,c.TM_CCOEFF_NORMED))
   return v,X-90+u+p.shape[1]/2,Y-150+t+p.shape[0]/2
  v,u,t=max(map(test,np.arange(.9,1.11,.01)))
  pts.append([X,Y,u,t,v if not edit[sl].any() else 0])
 p=np.array(pts);ok=p[:,4]>.84;use=ok&(np.arange(7)<5)
 if use.sum()<4 or not ok[0] or not ok[5:].all():raise ValueError(pts)
 m=p[use,:2];r=p[use,2:4];z=r-r.mean(0);s=(z*(m-m.mean(0))).sum()/(z*z).sum()
 models=[np.eye(2,3),np.c_[np.eye(2),(m-r).mean(0)],np.c_[np.eye(2)*s,m.mean(0)-s*r.mean(0)]]
 def err(A):return np.linalg.norm(p[:,2:4]@A[:,:2].T+A[:,2]-p[:,:2],axis=1)
 loss=[np.mean(err(A)[use]) for A in models]
 M=next(A for A,l in zip(models,loss) if l<=min(loss)+.55)
 e=err(M)
 if max(e[ok])>10 or np.mean(e[-2:])>7 or abs(M[0,0]-1)>.09:raise ValueError(e)
 return c.warpAffine(raw,M,tuple(rig['grid']),borderValue=tuple(float(t) for t in bginfo(raw)[3])),dict(points=pts,matrix=M.tolist(),degrees=0,valid=int(use.sum()),confidence=float(min(p[ok,4])),before=err(models[0]).tolist(),after=e.tolist(),holdout=e[-2:].tolist(),meanFitErrors=loss)
def grow(m,k):return c.dilate(m.astype('uint8'),c.getStructuringElement(2,(k,k)))>0
def segment(a,b,body,edit,front):
 y,x=np.indices(body.shape);v=a.max(2);d=c.absdiff(a,b).max(2)
 bg,bgdist,bgtol,bgcenter=bginfo(a)
 zone=(c.distanceTransform((~edit).astype("uint8"),2,5)<76)&~front
 R,G,B=a.astype(float).transpose(2,0,1)
 skin=(R>42)&(R>G*1.10)&(R<G*1.9)&(G>B*1.04)&(R-B>17)
 # Train a four-class pixel classifier from rig priors on this frame alone.
 ax=abs(x-345)
 feats=np.stack([R,G,B,R-G,G-B,v,c.blur(v,(5,5)),c.blur(v,(13,13)),d,ax,y],2).astype('float32')
 seeds=[bg&zone,skin&(((y>605)&(y<720)&(ax>120))|((y<395)&(y>365)&(ax<25))), (ax<75)&(y>450)&(y<676), (ax<85)&(y>805)&(y<835)]
 rng=np.random.default_rng(9)
 train=[feats[s][rng.choice(int(s.sum()),1300)] for s in seeds]
 from sklearn.ensemble import RandomForestClassifier
 forest=RandomForestClassifier(n_estimators=32,max_depth=12,random_state=9,n_jobs=1)
 forest.fit(np.vstack(train),np.repeat(np.arange(4),1300))
 votes=forest.predict_proba(feats[zone])*32
 cls=np.zeros_like(v);cls[zone]=votes.argmax(1)
 confidence=np.ones(v.shape);confidence[zone]=votes.max(1)/32
 skin=skin|((cls==1)&(confidence>.8)&(R>G*1.06)&(G>B))
 def cut(k):
  seed=(abs(x-345)<48-k*9)&(y>455)&(y<650)
  domain=zone&~bg
  m=np.where(domain,np.where((d>22+8*k)&edit,3,2),0).astype('uint8')
  m[seed&domain]=1
  m[skin&~seed&((y<440)|(abs(x-345)>99))]=0
  c.setRNGSeed(44+k);c.grabCut(a,m,None,None,None,4,c.GC_INIT_WITH_MASK)
  _,l=c.connectedComponents(m%2)
  g=(l>0)&np.isin(l,np.unique(l[seed]))
  # Reinstate locally supported fabric only. Remove detached edge components.
  g|=grow(g,9)&domain&(cls==2)&(confidence>.56)&(v>4)&~skin
  g&=~((cls==0)&(confidence>.55)&(bgdist<=bgtol+2)&grow(bg,7))
  g=c.morphologyEx(g.astype("uint8"),c.MORPH_OPEN,c.getStructuringElement(2,(3,3)))>0
  _,l=c.connectedComponents(g.astype('uint8'))
  g=(l>0)&np.isin(l,np.unique(l[seed]))
  _,holes=c.connectedComponents((~g).astype('uint8'))
  g|=(holes>0)&(np.bincount(holes.ravel())[holes]<170)&~bg
  return g
 g,h=cut(0),cut(1)
 dist=c.distanceTransform((~g).astype('uint8'),2,5)
 arm=(abs(x-345)>110)
 safe=body&~front&~g&(y>=390)&(y<575)&(ax>49)
 occ=safe&((y<500)|((y<544)&(ax<116))|(bg&(dist<26)))
 uncertain=(g^h)|(grow(g,5)&grow(~g,5)&(confidence<.6))|(grow(g,7)&grow(~g,7)&(bgdist<=bgtol+3))
 patch=body&skin&~g&~front&((y<450)|arm)
 fade=np.clip((y-390)/15,0,1)*np.clip((626-y)/39,0,1)
 return g,occ,uncertain,patch*fade,dist,dict(stability=float((g&h).sum()/(g|h).sum()),unknown=int((safe&bg&~occ).sum()),unchanged=int((body&g&(d<12)).sum()),alignment=float((d[body&(y<380)]>65).mean()),crop=bool((g&~c.erode(zone.astype('uint8'),np.ones((3,3),'uint8')).astype(bool)).any()))
def build(n,path,source):
 t=clock();base=read('input')[:,6:697,:3].copy();raw=read(path)[:,6:697,:3].copy();rig=json.load(open('dist/rig.json'));edit=read('upperMask')[:,6:697,3]<128;body=read('bodyAlpha')>0;front=mask('front')
 a,reg=register(base,raw,rig,edit);u=clock()
 g,occ,unc,pat,dist,q=segment(a,base,body,edit,front);w=clock()
 print(n,reg['matrix'],reg['after'],q,g.sum(),flush=True)
 root=P('dist')/str(n);root.mkdir(exist_ok=True)
 def save(k,v):
  if v.dtype==bool:v=v.astype('uint8')*255
  Image.fromarray(v).save(root/(k+'.png'))
 def layer(alpha):return np.dstack([a*(alpha>0)[:,:,None],alpha.astype('uint8')])
 save('aligned',a);save('alpha',g);save('uncertain',unc);save('occ',occ);save('cloth',layer(g*255))
 issues=[k for k,f in dict(unstable=q['stability']<.97,area=not 39000<g.sum()<160000,missing=q['unknown']>80,occlusion=occ.sum()>4500,skin=q['unchanged']>.04*g.sum(),alignment=q['alignment']>.2,crop=q['crop']).items() if f]
 common=clock()-w
 for i,f in enumerate([0,np.clip((18-dist)/10,0,1),1],1):
  start=clock();p=(pat*f*255).astype('uint8');key='M'+str(i)
  if i>1:save(key+'patch',layer(p))
  if i==3:save('module',layer(np.maximum(p,g*255)))
  names=['alpha','occ','cloth']+(['M2patch'] if i==2 else ['module','M3patch'] if i==3 else [])
  asset=dict(id=sha('dist/'+path+'.png')[:16]+'09B'+key,garment=sha('dist/'+source),type=key,category='upper',rig=rig['id'],raw=sha('dist/'+path+'.png'),aligned=sha(root/'aligned.png'),registration=reg,files=names,protected=['front.png','head y<390'],anchors=rig['landmarks'],contours=[l.reshape(-1,2).tolist() for l in c.findContours(g.astype('uint8'),0,2)[0]],order='body minus occ / lower S1 / upper / front',socket=['socket.json','shoe.json'],inference='estimated 2D',quality=dict(**q,issues=issues,status='reject' if issues else 'visual review required',uncertain=int(unc.sum())),model='gpt-image-2.6-sunburst',compiler='09B.1',newCost=0,seconds=dict(registration=u-t,segmentation=w-u,packing=common+clock()-start),bytes=sum((root/(k+'.png')).stat().st_size for k in names),anatomy=dict(covered=int((body&g).sum()),hidden=int(occ.sum()),replaced=int((p==255).sum()),mixed=int(((p>0)&(p<255)).sum()),preservedUpperPass=int((body&~g&~occ&(p==0)).sum())))
  (root/(key+'.json')).write_text(json.dumps(asset))
if __name__=='__main__':
 build(3,'A','source.jpg')
 if '--test' in sys.argv:
  for j,(r,s) in enumerate([('G2','product.jpg'),('newupper/raw','JV7197.jpg'),('blindupper/raw','bayern.jpg')]):build(j,r,s)
