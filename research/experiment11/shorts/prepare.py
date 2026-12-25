"""Frozen category-specific request, no network. Independent of product ID.
Only shorts are accepted; unknown fit preserves original product cut.
"""
import hashlib,json,uuid,argparse,sys
from pathlib import Path
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[1];REF=ROOT/'engine/reference'
sys.path.insert(0,str(ROOT/'engine'))
from prepare_request import BASE_FIELDS
from fit_contract_v2 import contract,FIT_TYPES
sha=lambda b:hashlib.sha256(b).hexdigest()
def prepare(source,category,declared_fit='unknown',color='unknown',out=None):
 if category!='lower':raise ValueError('shorts subtype is only lower')
 source=Path(source).resolve();out=Path(out).resolve();out.mkdir(parents=True,exist_ok=False)
 with Image.open(source) as im:
  if im.format!='JPEG' or min(im.size)<320 or max(im.size)>1600:raise ValueError('expected normalized JPEG')
  im.verify()
 fit=contract(declared_fit,'medium' if declared_fit!='unknown' else 'low','owner-declared fit; no physical size inference' if declared_fit!='unknown' else 'fit unknown — preserve source')
 bg='black' if color=='light' else 'gray'
 backdrop='black' if bg=='black' else 'uniform neutral light-gray'
 # Short edit area ends at the knee envelope; preserve untouched lower legs.
 # Exact same static mask for all shorts; never derive from product ID.
 mask=np.array(Image.open(REF/'lowerMask.png').convert('RGBA'))
 mask[1011:,:,3]=255
 mp=out/'shortMask.png';Image.fromarray(mask).save(mp)
 prompt=f'Edit image 1 in place. Dress this exact adult model in only the SHORTS (short pants) shown in image 2. They are SHORTS, not full-length trousers; do not extend their legs downwards or turn them into trousers. Ignore every unrelated object, surrounding fabric, and background in image 2; reproduce the pictured shorts, front silhouette, fabric, color, pattern and printed artwork, waist, waistband, rise, drawstrings, pockets, stitching and hems. Preserve the real visible garment length and authentic cut. Do not create new patterns or alter product details. Fit description: {FIT_TYPES[fit["requestedVisualStyle"]]}. Natural drape and folds without altering anatomy. Replace only the original shorts. Preserve all originally exposed skin and keep the same identity, torso, face, neck, hair, arms, hands, feet, legs below the garment, shoes, pose, lighting, camera, scale, coordinates and {backdrop} background. If the pictured shorts reveal a small area formerly covered by the original shorts, show the same person’s consistent skin in that area, with a natural garment boundary; no new accessories. Keep hands in front. Restrict edits to the short-garment edit mask. Output one complete photorealistic dressed full frame.'
 b='VELL11B'+uuid.uuid4().hex;parts=[];files={}
 for key,filename,p,mime in [('image[]','input.png',REF/('input-gray.png' if bg=='gray' else 'input.png'),'image/png'),('image[]','product.jpg',source,'image/jpeg'),('mask','shortMask.png',mp,'image/png')]:
  d=p.read_bytes();files[filename]=sha(d);parts.extend([f'--{b}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),d,b'\r\n'])
 fields=BASE_FIELDS|{'prompt':prompt}
 for k,v in fields.items():parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
 parts.append(f'--{b}--\r\n'.encode());body=b''.join(parts);(out/'body.multipart').write_bytes(body)
 meta=dict(state='prepared-not-sent',category='lower',subtype='shorts',compilerVariant='vell-short-lower-v1.0-rc1',sourceSHA256=files['product.jpg'],fit=fit,background=bg,fields=fields,files=files,bodySHA256=sha(body),contentType=f'multipart/form-data; boundary={b}',attemptLimit=1,retries=0,estimateUSD=.043,requiresExplicitOwnerApproval=True)
 (out/'preflight.json').write_text(json.dumps(meta,indent=2));return meta
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--out',required=True);p.add_argument('--fit',default='unknown');p.add_argument('--color',default='unknown');a=p.parse_args();print(json.dumps(prepare(a.source,'lower',a.fit,a.color,a.out),indent=2))
