"""Evaluate an ONNX human parser locally on immutable VELL 09B aligned RGB."""
import hashlib, io, json, sys, time, zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
import onnxruntime as ort

def load_image(archive,name):
    return np.asarray(Image.open(io.BytesIO(archive.read('dist/'+name+'.png'))))

def scores(mask,reference):
    return {'extra':int((mask&~reference).sum()),'missing':int((~mask&reference).sum()),'iou':float((mask&reference).sum()/(mask|reference).sum())}

def predict(session,rgb,processor):
    resized=Image.fromarray(rgb).resize((processor['size']['width'],processor['size']['height']),Image.Resampling.BILINEAR)
    values=(np.asarray(resized)*processor['rescale_factor']-np.array(processor['image_mean']))/np.array(processor['image_std'])
    logits=session.run(None,{session.get_inputs()[0].name:values.transpose(2,0,1)[None].astype('float32')})[0][0]
    upper=logits[4]
    other=np.max(np.delete(logits,4,axis=0),axis=0)
    return np.asarray(Image.fromarray(upper-other).resize((rgb.shape[1],rgb.shape[0]),Image.Resampling.BILINEAR))

def main():
    options=ort.SessionOptions();options.intra_op_num_threads=2
    model=Path('model.onnx')
    session=ort.InferenceSession(str(model),options,providers=['CPUExecutionProvider'])
    processor=json.loads(Path('processor.json').read_text())
    report={'onnx_sha256':hashlib.sha256(model.read_bytes()).hexdigest(),'cases':[]}
    with zipfile.ZipFile(sys.argv[1]) as archive:
        protected=load_image(archive,'front')>0
        protected[:390]=True
        for j in range(4):
            start=time.monotonic()
            rgb=load_image(archive,f'{j}/aligned')
            baseline=load_image(archive,f'{j}/alpha')>0
            margin=predict(session,rgb,processor)
            # Semantic labels adjudicate uncertain contours. Preserve the opaque core.
            band=ndimage.distance_transform_edt(baseline)+ndimage.distance_transform_edt(~baseline)<=8
            mask=np.where(band & (abs(margin)>1),margin>0,baseline) & ~protected
            np.dstack([rgb,mask.astype('uint8')*255]).tofile(f'layer-{j}.rgba')
            result={'index':j,'reclassified':int((mask!=baseline).sum()),'seconds':time.monotonic()-start}
            if j==3:
                ref=load_image(archive,'D/alpha')>0
                result.update(baseline=scores(baseline,ref),semantic_only=scores(margin>0,ref),fusion=scores(mask,ref))
            report['cases'].append(result)
    Path('semantic.json').write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
if __name__=='__main__':main()
