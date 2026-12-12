from pathlib import Path
from PIL import Image, ImageOps
from scipy.ndimage import label, binary_fill_holes, binary_erosion
from scipy.spatial import cKDTree
import json, sys
import numpy as np
if len(sys.argv)!=3 or sys.argv[2] not in ('perimeter','corners'):
    raise SystemExit('Usage: python engine/benchmark/segment.py PHOTO_DIRECTORY perimeter|corners')
root=Path(sys.argv[1]).resolve()
method=sys.argv[2]
cases=json.loads(Path(__file__).with_name('garment-photos.json').read_text())['cases']
for case in cases:
 source=ImageOps.exif_transpose(Image.open(root/case['file'])).convert('RGB')
 source.thumbnail((900,900))
 rgb=np.asarray(source).astype('float32')
 h,w=rgb.shape[:2]
 if method=='corners':
  band=max(3,round(min(w,h)*.065))
  strips=[rgb[y:y+band,x:x+band].reshape(-1,3) for y in (0,h-band) for x in (0,w-band)]
  bins,counts=np.unique(np.round(np.concatenate(strips)/8)*8,axis=0,return_counts=True)
  palette=bins[counts>=max(2,round(band*band*.009))]
  if len(palette)<2: palette=bins
 else:
  band=max(1,round(min(w,h)*.025))
  strips=[rgb[:band].reshape(-1,3),rgb[-band:].reshape(-1,3),rgb[:,:band].reshape(-1,3),rgb[:,-band:].reshape(-1,3)]
  palette=np.unique(np.round(np.concatenate(strips)/8)*8,axis=0)
 distances=cKDTree(palette).query(rgb.reshape(-1,3),k=1)[0].reshape(h,w)
 possible=distances>23
 labels,num=label(possible)
 counts=np.bincount(labels.ravel())
 if len(counts)>1:
  counts[0]=0
  mask=(labels==counts.argmax())
  mask=binary_fill_holes(mask)
  confidence=np.clip((distances-13)/15,0,1)
  # Confidence softens only the extracted edge; do not alter any RGB data.
  core=binary_erosion(mask,iterations=2)
  alpha=np.round(255*np.where(core,1,np.where(mask,confidence,0))).astype('uint8')
 else:
  alpha=np.zeros((h,w),dtype='uint8')
 result=source.convert('RGBA')
 result.putalpha(Image.fromarray(alpha))
 prefix='corners-' if method=='corners' else 'segmented-'
 result.save(root/(prefix+case['id']+'.png'))
