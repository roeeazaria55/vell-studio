"""Prepare one fixed-provider request; no network. Frozen before new photos."""
import argparse,json,hashlib,uuid
from pathlib import Path
from PIL import Image
from fit_contract_v2 import classify,contract,FIT_TYPES
ROOT=Path(__file__).resolve().parent;REF=ROOT/'reference'
sha=lambda b:hashlib.sha256(b).hexdigest()
BASE_FIELDS={'model':'gpt-image-2.6-sunburst','n':'1','quality':'medium','complexity':'high','size':'704x1536','background':'opaque','output_format':'png'}
def prepare(source,category,declared_fit='unknown',color='unknown',out=None):
 source=Path(source).resolve();out=Path(out).resolve();out.mkdir(parents=True,exist_ok=False)
 with Image.open(source) as im:
  if im.format!='JPEG' or min(im.size)<320 or max(im.size)>1600:raise ValueError('expected phone-normalized JPEG 320–1600px')
  im.verify()
 # Source cut remains authoritative. User-declared fit is metadata, not inferred sizing.
 fit=contract(declared_fit,'medium' if declared_fit!='unknown' else 'low','owner-declared fit; 2D image does not establish physical sizing' if declared_fit!='unknown' else 'no reliable fit label')
 bg='black' if color=='light' else 'gray'
 backdrop='black' if bg=='black' else 'uniform neutral light-gray'
 if category=='upper':
  garment='a short-sleeve T-shirt'
  details='Respect its intended ease, shoulder seam, sleeve length, neckline, print, lettering, artwork and natural untucked hem. Leave shorts and shoes unchanged except where overlapped by fabric. Keep the authentic full garment length; do not crop or tuck it.'
 elif category=='lower':
  garment='long pants'
  details='Preserve the product waist rise, waist closure, leg width, leg length, pockets, seams, print, texture, natural drape and cuffs. Keep the original shoes and all upper-body pixels unchanged except where the garment overlaps the allowed edit zone. Do not shorten the legs or alter the shoes.'
 else:raise ValueError('unsupported category')
 fit_clause=FIT_TYPES[fit['requestedVisualStyle']]
 prompt=f'Edit image 1 in place. Dress this exact adult model in only the product shown in image 2, {garment}. {details} Reproduce exact product color, texture, details, lettering and cut. Preserve original sizing appearance; requested fit description: {fit_clause}. Fit fabric to fixed anatomy with realistic gravity, folds and matching studio light. Preserve identity, hair, face, neck, proportions, pose, hands, feet, camera, scale, coordinates and {backdrop} background. Keep hands in front. Do not reshape the wearer, add accessories, change the background or invent details. Restrict edits to the transparent mask area. Output one complete photorealistic dressed full frame.'
 b='VELL11'+uuid.uuid4().hex;parts=[];files={}
 for key,filename,p,mime in [('image[]','input.png',REF/('input-gray.png' if bg=='gray' else 'input.png'),'image/png'),('image[]','product.jpg',source,'image/jpeg'),('mask',category+'Mask.png',REF/(category+'Mask.png'),'image/png')]:
  data=p.read_bytes();files[filename]=sha(data)
  parts.extend([f'--{b}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),data,b'\r\n'])
 fields=BASE_FIELDS|{'prompt':prompt}
 for k,v in fields.items():parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
 parts.append(f'--{b}--\r\n'.encode());wire=b''.join(parts);(out/'body.multipart').write_bytes(wire)
 meta={'state':'prepared-not-sent','category':category,'sourceSHA256':files['product.jpg'],'fit':fit,'background':bg,'fields':fields,'files':files,'bodySHA256':sha(wire),'contentType':f'multipart/form-data; boundary={b}','attemptLimit':1,'retries':0,'estimateUSD':.043,'requiresExplicitOwnerApproval':True}
 (out/'preflight.json').write_text(json.dumps(meta,indent=2));return meta
if __name__=='__main__':
 p=argparse.ArgumentParser()
 for k in ['source','category','out']:p.add_argument('--'+k,required=True)
 p.add_argument('--fit',default='unknown');p.add_argument('--color',default='unknown')
 a=p.parse_args();print(json.dumps(prepare(a.source,a.category,a.fit,a.color,a.out),indent=2))
