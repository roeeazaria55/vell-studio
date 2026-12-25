"""No-I/O (network) controlled outerwear request preparation. No paid calls.
Category-specific edit masks; source screenshot crop is automatic and conservative.
"""
import argparse,gzip,hashlib,json,uuid
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT=Path(__file__).resolve().parents[1];REF=ROOT/'engine/reference'
SITE=ROOT.parent/'live-site/assets'
H,W=1536,691
MODEL='gpt-image-2.6-sunburst'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
load=lambda n:np.array(Image.open(REF/(n+'.png')).convert('L'))>127
def rigmask(n):
    return np.frombuffer(gzip.decompress((SITE/(n+'.png.bin')).read_bytes()),np.uint8).reshape(H,W)>0

def prepare_input(path,out):
    """Only remove screenshot chrome when two broad, near-black bars and a
    unique contiguous full-width photographic band are visible. No object crop."""
    a=np.asarray(Image.open(path).convert('RGB')); h,w=a.shape[:2]
    edge=max(4,round(w*.035));v=a.max(axis=2)
    left=np.median(v[:,:edge],axis=1);right=np.median(v[:,-edge:],axis=1)
    band=(left>45)&(right>45)
    # Bridge tiny compression discontinuities, never a bar or notification gap.
    band=nd.binary_closing(band,structure=np.ones(5))
    lab,n=nd.label(band);runs=[]
    for k in range(1,n+1):
        ys=np.flatnonzero(lab==k);runs.append((len(ys),int(ys[0]),int(ys[-1])+1))
    runs.sort(reverse=True); box=[0,0,w,h];reason='original retained'
    if runs:
        length,y0,y1=runs[0];nextlen=runs[1][0] if len(runs)>1 else 0
        upper=v[:max(0,y0-5),:];lower=v[min(h,y1+5):,:]
        # Bars may contain a notification; check edge pixels, not private text.
        before=(np.r_[left[:max(0,y0-5)],right[:max(0,y0-5)]]<22)
        after=(np.r_[left[min(h,y1+5):],right[min(h,y1+5):]]<22)
        if (length>=320 and length>=1.8*max(1,nextlen) and y0>=max(25,.03*h)
            and h-y1>=max(25,.03*h) and before.mean()>.80 and after.mean()>.80
            and .45<length/w<2.2):
            box=[0,y0,w,y1];reason='unique full-width photographic band, black surrounding chrome removed'
    x0,y0,x1,y1=box
    Image.fromarray(a[y0:y1,x0:x1]).save(out,format='PNG')
    b=np.asarray(Image.open(out));assert np.array_equal(b,a[y0:y1,x0:x1])
    return {'sourceSHA256':sha(path),'cleanSHA256':sha(out),'sourceSize':[w,h],'preparedSize':[x1-x0,y1-y0],'cropBox':box,'reason':reason,'decodedRGBUnchanged':True}

# The first trial observes the product in its pictured closed configuration.
# Open outerwear needs a separate calibrated underlayer reference; not supported
# by this closed-upper request, and no unverified shell can enter the closet.
def edit_mask(kind):
    if kind not in ('sweatshirt','hoodie','zip-hoodie','closed-jacket'):
        raise ValueError('open/long shells require separate independent-underlayer protocol')
    rig=json.loads((REF/'rig.json').read_text());y,x=np.indices((H,W))
    neck=min(v[1] for v in rig['landmarks']['neck'])
    waist=max(v[1] for v in rig['landmarks']['waist'])
    wrist=max(v[1] for v in rig['landmarks']['wrist'])
    old=np.asarray(Image.open(REF/'upperMask.png'))[:,6:697,3]<128
    body=load('bodyAlpha');identity=rigmask('fixedIdentity');hands=rigmask('handFront')
    # Shared long-sleeve envelope around allowed body, not a shape target:
    # extended horizontal margins and a wrist cut; torso hem can lie at hip.
    armzone=nd.binary_dilation(body,iterations=34)&(y>=neck-10)&(y<=wrist+2)
    edit=old|armzone
    edit&=(y>=neck-10)&(y<=max(waist+80,wrist+2))
    edit&=~nd.binary_dilation(identity,iterations=3)
    # Preserve all independent historical registration templates byte-for-byte.
    windows=[(345,320,84,88),(204,781,40,85),(482,781,40,85),(264,1231,70,86),(415,1231,70,86),(270,924,64,80),(401,924,64,80)]
    for X,Y,w,h in windows:edit[Y-h//2:Y+h//2,X-w//2:X+w//2]=False
    assert not (edit&identity).any()
    assert not (edit&hands).any()
    fore=load('front')&~hands
    return edit,{'oldEditPixels':int(old.sum()),'editPixels':int(edit.sum()),'newPermittedForearmPixels':int((edit&fore&~old).sum()),'protectedPixelsTouched':int((edit&identity).sum()),'handPixelsTouched':int((edit&hands).sum()),'registrationWindowsTouched':sum(int(edit[Y-h//2:Y+h//2,X-w//2:X+w//2].sum()) for X,Y,w,h in windows),'estimatedWristY':wrist}

def prepare(source,out,kind,declared_fit='unknown'):
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    crop=prepare_input(source,out/'product-clean.png')
    e,stats=edit_mask(kind)
    # Native request canvas, preserving 6-pixel pad and all protected pixels.
    mask=np.full((H,704,4),255,np.uint8);mask[:,6:697,3]=np.where(e,0,255)
    Image.fromarray(mask).save(out/'edit-mask.png')
    base=REF/'input-gray.png'
    fields={'model':MODEL,'n':'1','quality':'medium','complexity':'high','size':'704x1536','background':'opaque','output_format':'png'}
    specific={
      'sweatshirt':'a long-sleeve sweatshirt, with the exact neckline, hem and cuffs shown',
      'hoodie':'a pullover hoodie, hood resting down behind the neck',
      'zip-hoodie':'a zip-front hoodie worn closed as pictured, hood resting down behind the neck, preserving zipper, seam lines, pockets, ribbed cuffs, silhouette and logo',
      'closed-jacket':'a closed long-sleeve jacket, matching its actual fastener and hem'
    }[kind]
    prompt=f'Edit image 1 in place. Dress this exact adult model in only the product shown in image 2: {specific}. Preserve the source product silhouette, fit, proportions, full sleeve length, natural cuff placement and intended hem length, texture, color, print and lettering. Do not turn a naturally relaxed garment into a tight garment or extend a naturally short hem. Keep the face, hair, head, pose, hands, shoes and lower-body geometry as in image 1. Hands must remain exposed at the wrists; forearms may be naturally covered by the long sleeves. Keep the original base shorts unchanged except where overlapped by the product. Do not change the camera, position, scale, studio lighting or uniform neutral light-gray background. Do not add a separate undershirt or accessories. Restrict edits to the transparent mask area and output one full photorealistic dressed frame.'
    fields['prompt']=prompt
    boundary='VELL13'+uuid.uuid4().hex;parts=[];files={}
    for k,name,p,typ in [('image[]','input.png',base,'image/png'),('image[]','product.png',out/'product-clean.png','image/png'),('mask','edit-mask.png',out/'edit-mask.png','image/png')]:
        data=Path(p).read_bytes();files[name]=sha(p);parts.extend([f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{name}"\r\nContent-Type: {typ}\r\n\r\n'.encode(),data,b'\r\n'])
    for k,v in fields.items():parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{boundary}--\r\n'.encode());(out/'body.multipart').write_bytes(b''.join(parts))
    q={'state':'prepared-not-sent','category':'upper','subtype':kind,'rig':'vell-reference-03-v1','registrationProtocol':'unchanged independent upper anchor windows','source':crop,'mask':stats,'files':files,'fields':fields,'fitDeclared':declared_fit,'contentType':'multipart/form-data; boundary='+boundary,'bodySHA256':sha(out/'body.multipart'),'generationCalls':0,'paidAttemptsUsed':0,'estimateUSD':.043,'requiresExplicitOwnerApproval':True,'outerShellValidated':False}
    (out/'preflight.json').write_text(json.dumps(q,indent=2))
    return q
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--out',required=True);p.add_argument('--kind',required=True);p.add_argument('--fit',default='unknown')
    a=p.parse_args();q=prepare(a.source,a.out,a.kind,a.fit);print(json.dumps({k:q[k] for k in ('state','subtype','source','mask','generationCalls','paidAttemptsUsed','estimateUSD')},indent=2))
