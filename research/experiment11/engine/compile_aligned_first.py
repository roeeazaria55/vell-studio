"""VELL Wardrobe Engine v1.0 research candidate. No network. Replays raw only.
CLI: python compile.py --category upper|lower --source product.jpg --raw raw.png --background black|gray --out jobdir
The output is never accepted automatically: owner visual review after all machine gates.
"""
import argparse,json,os,sys,shutil,hashlib,gzip,time
from pathlib import Path
from PIL import Image
import cv2 as cv
import numpy as np
from scipy import ndimage as nd
ROOT=Path(__file__).resolve().parent
REF=ROOT/'reference'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def save_json(p,o):Path(p).write_text(json.dumps(o,indent=2,ensure_ascii=False))
def write_rgba(p,a):Image.fromarray(a).save(p);p.with_suffix('.bin').write_bytes(gzip.compress(a.tobytes(),mtime=0))
def run(category,source,raw,bg,out,descriptor='',preference=None):
 source,raw,out=map(lambda p:Path(p).resolve(),[source,raw,out])
 out.mkdir(parents=True,exist_ok=False)
 t=time.perf_counter()
 meta={'engine':'vell-wardrobe-v1.0-rc1','category':category,'rig':'vell-reference-03-v1','model':'gpt-image-2.6-sunburst','sourceSHA256':sha(source),'rawSHA256':sha(raw),'background':bg,'generationCalls':0,'dependsOnOtherGarment':False,'manualEdits':0,'inference':'2D estimated'}
 def finish(issues,**kw):
  meta.update(**kw);meta['quality']={'status':'reject' if issues else 'visual_review','issues':issues};meta['processingSeconds']=time.perf_counter()-t
  meta['files']={p.name:sha(p) for p in out.glob('*') if p.is_file() and p.name!='result.json'}
  save_json(out/'result.json',meta);return meta
 try:
  with Image.open(raw) as im:
   if im.size!=(704,1536):return finish(['wrong-output-grid'])
   im.convert('RGB').save(out/'raw.png')
  d=out/'dist';d.mkdir()
  for n in ['upperMask.png','lowerMask.png','bodyAlpha.png','front.png','protected.png','rig.json','shorts.png','socket.json','shoe.json']:shutil.copyfile(REF/n,d/n)
  shutil.copyfile(REF/('input-gray.png' if bg=='gray' else 'input.png'),d/'input.png')
  shutil.copyfile(out/'raw.png',d/'A.png');shutil.copyfile(source,d/'source.jpg')
  os.chdir(out)
  import registration as reg
  base=reg.native(d/'input.png');a=reg.native(d/'A.png')
  edit=reg.load(d/(category+'Mask.png'))[:,6:697,3]<128
  report=reg.measure(base,a,edit,category,True);save_json(out/'registration.json',report)
  if not report.get('robustCandidate'):return finish(['registration-unreliable'])
  # No relaxed thresholds; holdout and leave-one-out tests are mandatory.
  M=np.array(report['matrix']);border=np.median(a[100:1400,:70].reshape(-1,3),axis=0)
  aligned=cv.warpAffine(a,M,(691,1536),borderValue=tuple(float(x) for x in border))
  Image.fromarray(aligned).save(out/'aligned.png')
  prot=np.array(Image.open(d/'protected.png').convert('L'))>127
  front=np.array(Image.open(d/'front.png').convert('L'))>127
  prot|=front
  import fit_contract_v2 as fits
  fit=fits.classify(descriptor,category,preference)
  if category=='upper':
   import auto09b_adaptive as seg
   seg.register=lambda *a,**k:(aligned,dict(matrix=report['matrix'],points=report['points'],after=report['fitError']+report['holdout'],holdout=report['holdout'],maskedResearch=True))
   seg.build(0,'A','source.jpg')
   import automatic_r5_adaptive as ar
   q=ar.build(0)['AR2'];p=d/'0';issues=q['issues'][:]
   g=np.array(Image.open(p/'AR2cloth.png'))>127
   old=np.array(Image.open(p/'AR2.png').convert('RGBA'))
   hide=np.array(Image.open(p/'AR2hide.png').convert('L'))
   from fit_contract import measure
   try:fit['observed2D']=measure(g,aligned)
   except Exception:issues.append('fit-measurement-unreliable')
  else:
   from lower_compiler import compile_item
   padded=np.pad(aligned,((0,0),(6,7),(0,0)),mode='edge');Image.fromarray(padded).save(d/'aligned-full.png')
   p=d/'lower';g,q=compile_item('lower',str(d/'source.jpg'),str(d/'aligned-full.png'),str(p))
   issues=q['issues'][:];old=np.array(Image.open(p/'layer.png').convert('RGBA'));hide=np.array(Image.open(p/'occlusion.png').convert('L'))
   yy,xx=np.where(g)
   if len(xx):fit['observed2D']={'area':int(g.sum()),'bbox':[int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1)],'physicalMeasurements':None}
  from edge_matte import refine as e2
  from edge_v4 import refine as e4
  _,edge,ereport=e2(aligned,g,old,prot)
  layer,e4report=e4(aligned,g,old,prot,edge)
  save_json(out/'edge.json',{'E2':ereport,'E4':e4report})
  if np.any(layer[prot,3]) or np.any(hide[prot]):issues.append('protected-pixel-contamination')
  if e4report.get('protected_pixels_changed',0) or e4report.get('interior_pixels_changed',0) or e4report.get('added_support_pixels',0) or e4report.get('removed_support_pixels',0):issues.append('edge-preservation')
  write_rgba(out/'layer.png',layer)
  Image.fromarray(hide).save(out/'occlusion.png');(out/'occlusion.bin').write_bytes(gzip.compress(hide.tobytes(),mtime=0))
  Image.fromarray(g.astype('uint8')*255).save(out/'garment-mask.png')
  for n in ['AR2uncertain.png','unknown.png']:
   if (p/n).exists():shutil.copyfile(p/n,out/'uncertainty.png')
  return finish(sorted(set(issues)),fit=fit,registration=report,segmentation=q,edge=e4report)
 except Exception as e:
  return finish(['compiler-exception'],error=type(e).__name__+': '+str(e)[:300])
if __name__=='__main__':
 a=argparse.ArgumentParser()
 for k in ['category','source','raw','background','out']:a.add_argument('--'+k,required=True)
 a.add_argument('--descriptor',default='');a.add_argument('--preference')
 x=a.parse_args()
 if x.category not in ['upper','lower'] or x.background not in ['black','gray']:a.error('unsupported category/background')
 result=run(x.category,x.source,x.raw,x.background,x.out,x.descriptor,x.preference)
 print(json.dumps({'quality':result['quality'],'seconds':result['processingSeconds'],'error':result.get('error')},ensure_ascii=False))
