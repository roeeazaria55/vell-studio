"""Build a private offline route from the frozen 09B archive. No provider access."""
import base64,gzip,hashlib,json,sys,zipfile
from pathlib import Path
from io import BytesIO
from PIL import Image
z=zipfile.ZipFile(sys.argv[1])
assert hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest()=='1d68c23ab50cd2ea8310ff8b56ad6fdd2d8cf1374016228a241b0713ace3bf7d'
objects={}
def put(path,compressed=False):
    b=z.read('dist/'+path)
    h=hashlib.sha256(b).hexdigest()
    objects[h]=dict(bytes=base64.b64encode(b).decode(),gzip=compressed)
    return h
base={k:put(k+'.bin',True) for k in ['master.webp','bodyAlpha.png','front.png','teeOcc.png','auto.png','autoOcc.png','Ideal.png','frontShoe.png','cuffAlpha.png','contact.png','edge.png']}
rig=put('rig.json');version='09B-S1';cloth=put('D/cloth.bin',True);occ=put('D/occlusion.bin',True)
looks=[dict(title=n,source=put(s),appearance=put(a)) for n,s,a in [
 ("Levi’s White","product.jpg","G2.png"),("Adidas Black","JV7197.jpg","newupper/raw.png"),("Bayern Munich","bayern.jpg","blindupper/raw.png"),("Unit 150","source.jpg","A.png")]]
looks.append(dict(looks[-1],title='Manual D · isolated QA fixture'))
garment=dict(source=looks[-1]['source'],appearance=looks[-1]['appearance'],layer=cloth,provenance='08B manual D cloth only')
lowers=[dict(name=n,layer=put(p+'.bin',True),occlusion=put(q+'.bin',True)) for n,p,q in [('505','auto.png','autoOcc.png'),('NAOKI','newlower/layer','newlower/occlusion'),('Cargo','blindlower/layer','blindlower/occlusion')]]
fit=dict(**garment,rig=rig,version=version,occlusion=occ,scope='isolated-QA',allowedLowers=lowers,checks=dict(reference=True,geometry=True,protected=True),ownerAccepted=False)
fit_id=hashlib.sha256(json.dumps(fit,sort_keys=True,separators=(',',':')).encode()).hexdigest()
looks[-1]['fitId']=fit_id
looks[-1]['scope']='isolated-QA'
manifest=dict(fitId=fit_id,base=base,rig=rig,version=version,looks=looks,garment=garment,fit=fit,lowers=lowers,objects=objects)
template=Path('route.html').read_text()
Path('dist/asset-contract.html').write_text(template.replace('/*ENGINE*/',z.read('dist/engine.js').decode()).replace('/*MANIFEST*/',json.dumps(manifest)))
p=Path('dist/index.html');html=z.read('dist/index.html').decode()
p.write_text(html.replace('</aside>','<p><a href="asset-contract.html">Saved appearance and fit review</a></p></aside>'))
print('Raw modes',[(l['title'],Image.open(BytesIO(base64.b64decode(objects[l['appearance']]['bytes']))).mode) for l in looks[:4]])
