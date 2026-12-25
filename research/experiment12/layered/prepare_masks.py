"""Derive rig-level ownership, not per garment. Do not synthesize anatomy."""
from pathlib import Path
from PIL import Image
import hashlib,gzip,json
import numpy as np
from scipy import ndimage as nd
R=Path(__file__).resolve().parents[1]; ref=R/'engine/reference'; out=R.parent/'live-site/assets'
load=lambda n:np.array(Image.open(ref/(n+'.png')).convert('L'))
body=load('bodyAlpha');front=load('front');protected=load('protected')>127;shorts=load('shorts')>127
assert not np.any(shorts & (front>0))
# Conservative shared trim of the original shorts' antialiased fringe. 
# Include only near-neutral body pixels adjoining the existing garment mask.
master=np.frombuffer(gzip.decompress((out/'master.webp.bin').read_bytes()),np.uint8).reshape(1536,691,4)
a=master[:,:,:3].astype(int)
chroma=a.max(2)-a.min(2)
ring=nd.binary_dilation(shorts,iterations=2)&~shorts&(body>0)&(chroma<=22)&~protected&~(front>0)
owner=(shorts|ring)&(body>0)
# Estimated wrist line using actual rig metadata. The transition is provisional;
# no real long-sleeve asset can enter wardrobe until independently validated.
rig=json.loads((ref/'rig.json').read_text());ys,xs=np.indices(body.shape);wrist=rig['landmarks']['wrist']
hands=(front>0)&(ys>=np.where(xs<345,wrist[0][1],wrist[1][1])-4)
# face/hair and shoes from the fixed protected mask, retain all original hand pixels.
# Old protected map includes other anatomy; never lower the historical gate.
shoeFront=np.frombuffer(gzip.decompress((out/'frontShoe.png.bin').read_bytes()),np.uint8).reshape(body.shape)>0
neckY=min(y for x,y in rig['landmarks']['neck'])
identity=((body>0)&(ys<neckY-8))|protected|shoeFront|hands
legs=(body>0)&(ys>np.where(front>0)[0].max())&~owner&~protected&~shoeFront&~(front>0)
stats={}
for n,v in [('baseShorts.png',owner),('baseLegs.png',legs),('fixedIdentity.png',identity),('handFront.png',hands)]:
 data=gzip.compress((v.astype(np.uint8)*255).tobytes(),mtime=0);(out/(n+'.bin')).write_bytes(data)
 stats[n]={'count':int(v.sum()),'sha256':hashlib.sha256(data).hexdigest()}
stats.update(originalShorts=int(shorts.sum()),fringe=int(ring.sum()),protectedIntersection=int((owner&protected).sum()),identityProvisionalForSleeves=True)
(R/'layered/evidence/rig-ownership.json').write_text(json.dumps(stats,indent=2));print(stats)
