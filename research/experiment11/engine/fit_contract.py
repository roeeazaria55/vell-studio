"""2D image-coordinate measurements and evidence-based fit metadata; never deform garments."""
import numpy as np,json,hashlib
from pathlib import Path
from PIL import Image,ImageDraw
from scipy import ndimage as nd
R=Path(__file__).resolve().parent/'reference'; G=Path('../tenctest')
rig=json.loads((R/'rig.json').read_text());lm=rig['landmarks'];xaxis=round(np.mean(np.array(lm['neck'])[:,0]))
sw=lm['shoulder'][1][0]-lm['shoulder'][0][0]
def read(p):return np.asarray(Image.open(p))
body=read(R/'bodyAlpha.png')>127
def mask(p):return read(p)>127
def get_span(m,y):
 line=m[y]; lab,n=nd.label(line); root=lab[xaxis]
 if not root:
  near=np.flatnonzero(line)
  if len(near)==0:return None
  k=near[np.argmin(abs(near-xaxis))]
  if abs(k-xaxis)>15:return None
  root=lab[k]
 ix=np.flatnonzero(lab==root);return [int(ix[0]),int(ix[-1])+1]
def band(m,y,r=5):
 spans=[get_span(m,i) for i in range(y-r,y+r+1)];spans=[s for s in spans if s is not None]
 if len(spans)<r:return None
 return np.median(np.array(spans),axis=0).tolist()
def measure(g,src):
 yy,xx=np.where(g);sy=lm['shoulder'][0][1];cy=lm['armpit'][0][1]+24;wy=lm['waist'][0][1]
 chest,waist,shoulder=[band(g,y) for y in [cy,wy,sy]]
 bc,bw=band(body,cy),band(body,wy)
 width=lambda a:None if a is None else round(a[1]-a[0],2)
 mid=g[:,xaxis-6:xaxis+7].sum(1)>=8
 ys=np.flatnonzero(mid);top,hem=int(ys[0]),int(ys[-1])
 sleeve={}
 for side in ['L','R']:
  # Cuff proxy: outer fabric beyond torso envelope near the arm, not seam measurements.
  lim=chest[0]-8 if side=='L' else chest[1]+8
  X=np.indices(g.shape)[1];Y=np.indices(g.shape)[0]
  part=g&(Y>=sy-20)&(Y<cy+38)&((X<lim) if side=='L' else (X>=lim))
  ys2,xs2=np.where(part)
  if len(ys2)>10:
   low=int(np.percentile(ys2,98)); cuff=part[max(low-7,0):low+1]
   widths=cuff.sum(1)
   sleeve[side]=dict(bottomY=low,verticalFromRigShoulder=low-sy,outerSpan=int(xs2.max()-xs2.min()+1),nearCuffOuterWidth=float(np.median(widths)))
  else:sleeve[side]=None
 # Generic high-contrast print proxy in front chest, not OCR/product segmentation.
 # For dark cloth use bright components; for bright cloth/different colors use deviations from median RGB.
 Y,X=np.indices(g.shape);roi=g&(Y>=sy+10)&(Y<=cy-10)&(abs(X-xaxis)<=round(sw*.44))
 base=np.median(src[roi],axis=0)
 contrast=np.max(np.abs(src.astype(float)-base),axis=2)
 bright=(src.min(2)>=130) if base.max()<75 else np.ones(g.shape,bool)
 pr=roi&(contrast>=70)&bright
 lab,_=nd.label(pr);counts=np.bincount(lab.ravel());pr&=counts[lab]>=12
 py,px=np.where(pr);printinfo=None if not len(px) else dict(bbox=[int(px.min()),int(py.min()),int(px.max()+1),int(py.max()+1)],area=int(pr.sum()),centroid=[float(np.mean(px)),float(np.mean(py))],method='contrast components in rig-relative chest ROI; not semantic logo or OCR')
 return dict(area=int(g.sum()),bbox=[int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1)],chestY=cy,chestSpan=chest,chestWidth=width(chest),waistY=wy,waistSpan=waist,waistWidth=width(waist),shoulderY=sy,shoulderSpan=shoulder,shoulderWidth=width(shoulder),collarCenterY=top,hemCenterY=hem,centerLength=hem-top,bodyChestWidth=width(bc),bodyWaistWidth=width(bw),chestEaseWidth=(width(chest)-width(bc)),waistEaseWidth=(width(waist)-width(bw)),chestToRigShoulder=width(chest)/sw,waistToRigShoulder=width(waist)/sw,shoulderToRigShoulder=width(shoulder)/sw,sleeves=sleeve,print=printinfo,geometry='axis-aligned 2D proxies, not physical size or garment seams')
# Fit inference consumes product metadata and declared owner preference, not generated output or manual mask.
def classify_fit(metadata,category,product_photo_quality,preference=None):
 t=metadata.lower();labels={'slim':['slim fit','slim-fit','tailored fit'],'regular':['regular fit','regular-fit','classic fit'],'relaxed':['relaxed fit','loose fit'],'oversized':['oversized','oversize','oversized fit']}
 hits=[k for k,keys in labels.items() if any(x in t for x in keys)]
 if len(hits)==1:label=hits[0];evidence='explicit archived product descriptor';confidence='high'
 elif len(hits)>1:label='unknown';evidence='conflicting descriptors';confidence='low'
 elif category=='sports-jersey':label='sports';evidence='product category, not a measurement of exact ease';confidence='medium'
 else:label='unknown';evidence='2D photograph cannot establish actual garment size or intended ease';confidence='low'
 return dict(sourceLabel=label,confidence=confidence,evidence=evidence,productPhotoQuality=product_photo_quality,ownerPreference=preference,physicalMeasurements=None,requiresConfirmation=label=='unknown',policy='preserve source category and ease; do not force all tops tight; review uncertain fits; no post-warp garment shaping')
def main():
 specs=[('LeviWhite',0,'Classic Logo White','tee','flat isolated product',None),('AdidasBlack',1,'Adicolor Firebird Oversized Trefoil','tee','flat isolated product',None),('Bayern',2,'Bayern Munich Jersey','sports-jersey','flat isolated product',None),('Unit150Black',3,'Unit 150 tee','tee','draped garment with perspective; size and fit unknown','owner liked R5; prefers regular/moderately closer on fixed rig')]
 reports={}
 for name,j,meta,cat,photo,pref in specs:
  a=read(R/str(j)/'aligned.png');g=mask(R/str(j)/'AR2cloth.png')
  reports[name]=dict(contract=classify_fit(meta,cat,photo,pref),measurement=measure(g,a))
 a=read(R/'3/aligned.png');g=mask(R/'D/alpha.png')
 reports['R5']=dict(contract=reports['Unit150Black']['contract'],measurement=measure(g,a),manualEvaluationOnly=True)
 a2=read(G/'gray/dist/3/aligned.png');g2=mask(G/'gray/dist/3/AR2cloth.png')
 reports['Unit150Gray']=dict(contract=reports['Unit150Black']['contract'],measurement=measure(g2,a2))
 m,n=reports['R5']['measurement'],reports['Unit150Gray']['measurement']
 delta={k:dict(R5=m[k],Gray=n[k],delta=round(n[k]-m[k],2),percent=round(100*(n[k]-m[k])/m[k],2) if m[k] else None) for k in ['area','chestWidth','waistWidth','shoulderWidth','centerLength','collarCenterY','hemCenterY','chestEaseWidth','waistEaseWidth']}
 for k in ['L','R']:
  delta['sleeve'+k]={'R5':m['sleeves'][k],'Gray':n['sleeves'][k]}
 delta['print']={'R5':m['print'],'Gray':n['print']}
 result=dict(schema='vell-fit-contract-v1',rig=rig['id'],normalization={'shoulderSpan':sw,'coordinates':'691x1536 canonical aligned raster'},items=reports,comparison=delta,notes=['Only R5 has manual historical annotation; gray geometry differs due to new generation, segmentation uncertainty remains.','Chest span measured at y=578 below rig axilla, waist at y=645; shoulder is external cloth envelope at y=440, not anatomical shoulder seam. Sleeve measures are vertical and horizontal envelope proxies.','R5 is evaluation-only, not inference. Fold naturalness is visual, not a pixel score.'])
 Path('fit.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
 print(json.dumps(delta,indent=2))
 # Visual measurement overlay; no modification of assets.
 out=Image.new('RGB',(920,480),(28,30,33));d=ImageDraw.Draw(out)
 for i,(title,src,met) in enumerate([('R5',read(R/'3/aligned.png'),m),('10C gray',a2,n)]):
  im=Image.fromarray(src);dr=ImageDraw.Draw(im)
  for label,y,span in [('shoulder',met['shoulderY'],met['shoulderSpan']),('chest',met['chestY'],met['chestSpan']),('waist',met['waistY'],met['waistSpan'])]:
   dr.line((span[0],y,span[1],y),fill='#caff85',width=2);dr.text((span[1]+3,y-9),f'{label} {span[1]-span[0]:.0f}',fill='#caff85')
  dr.line((345,met['collarCenterY'],345,met['hemCenterY']),fill='#79d6ff',width=2)
  if met['print']:dr.rectangle(met['print']['bbox'],outline='#fdb758',width=2)
  im=im.crop((145,365,555,795)).resize((440,440));out.paste(im,(i*460,27));d.text((i*460+8,7),title,fill='white')
 Path('evidence').mkdir(exist_ok=True);out.save('evidence/fit-overlay.jpg',quality=94)
if __name__=='__main__':main()
