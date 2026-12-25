from pathlib import Path
import json
from PIL import Image
import numpy as np
import compiler as c
E=c.ROOT/'waist/evidence';rows=[]
for name,bg,expect,truth in [('transform-blue-twill','gray','visual_review','blue-twill'),('transform-highcontrast-pattern','gray','visual_review','highcontrast-pattern'),('transform-light-denim','black','visual_review','light-denim'),('large-shift','gray','reject','blue-twill'),('large-scale','gray','reject','blue-twill')]:
 p=c.ROOT/'shorts/evidence'/name;d=E/name;raw=p/'raw.png';src=c.ROOT/'shorts/evidence'/truth/'fixture-product.jpg'
 result=c.run(src,raw,bg,d);q=result['quality'];iou=None
 if (d/'garment-mask.png').exists():
  g=np.array(Image.open(d/'garment-mask.png'))>127;t=np.array(Image.open(c.ROOT/'shorts/evidence'/truth/'truth.png'))>127;iou=float((g&t).sum()/max(1,(g|t).sum()))
 rows.append(dict(name=name,expected=expect,result=q,maskIoU=iou,correct=q['status']==expect and (iou is None or expect=='reject' or iou>=.96)))
 print(rows[-1],flush=True)
(E/'transforms.json').write_text(json.dumps(rows,indent=2))
