"""Single approved controlled generation; only prompt fit clause changed."""
from pathlib import Path
import hashlib,json
src=Path('../tenctest/request')
r=Path('request')
base=json.loads((src/'preflight.json').read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for f,h in base['files'].items():
 assert sha(r/f)==h, f
cfg=base['fields'].copy()
clause="For this try-on the requested styling is regular, moderately close to the fixed adult torso, not oversized. Keep the shoulder seams near the natural shoulder points and avoid excess width at the upper chest and sleeves; preserve the authentic product cut, neckline, sleeve length and natural hem. Fabric follows the body's contours with moderate natural ease, not stretched or skin-tight. Preserve the print and all exact Hebrew lettering, artwork dimensions relative to the shirt, and original folds and texture. Do not change the anatomy or camera to achieve the fit. Keep the existing uniform neutral light-gray background."
anchor='Fit fabric to the fixed anatomy with realistic gravity, folds and matching studio light.'
assert cfg['prompt'].count(anchor)==1
cfg['prompt']=cfg['prompt'].replace(anchor,anchor+' '+clause)
assert all(cfg[k]==base['fields'][k] for k in cfg if k!='prompt')
b='VELL10Dupper';body=[]
for key,filename,file,mime in [('image[]','input.png','input-gray.png','image/png'),('image[]','product.jpg','product.jpg','image/jpeg'),('mask','upperMask.png','upperMask.png','image/png')]:
 body += [f'--{b}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode(),(r/file).read_bytes(),b'\r\n']
for k,v in cfg.items():
 body += [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()]
body.append(f'--{b}--\r\n'.encode())
wire=b''.join(body);(r/'body.multipart').write_bytes(wire)
meta={**base,'fields':cfg,'fieldChanges':{'prompt':{'old':base['fields']['prompt'],'new':cfg['prompt'],'addedClause':clause}},'bodySHA256':hashlib.sha256(wire).hexdigest(),'contentType':f'multipart/form-data; boundary={b}','parentBodySHA256':base['bodySHA256'],'attemptLimit':1,'retries':0}
(r/'preflight.json').write_text(json.dumps(meta,indent=2))
print('Verified all input hashes and frozen fields. Prompt-only change; one request.')
