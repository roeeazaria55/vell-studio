"""VELL 16 isolated compiler prototype. Never calls provider or publishes assets.
One intake -> type evidence -> optional frozen preflight -> frozen local adapter
-> independent structural audit. User review remains mandatory.
"""
import argparse, hashlib, json, subprocess, sys, time, gzip, re, importlib.util
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT=Path(__file__).resolve().parents[1]
REF=ROOT/'engine/reference'
TYPES={'tee':('upper','tee'),'pants':('lower','pants'),'shorts':('lower','shorts'),
       'zip-hoodie':('upper','sweatshirt'),'open-jacket':('outer','open-jacket')}
UNVERIFIED={'sweatshirt','hoodie','closed-jacket','long-coat','shoes'}
ALIASES={'tee':'tee','t-shirt':'tee','short sleeve':'tee','חולצה קצרה':'tee','pants':'pants','trousers':'pants','long pants':'pants','מכנסיים ארוכים':'pants','shorts':'shorts','מכנסיים קצרים':'shorts','zip-hoodie':'zip-hoodie','zip hoodie':'zip-hoodie','open-jacket':'open-jacket','open jacket':'open-jacket','מעיל פתוח':'open-jacket','sweatshirt':'sweatshirt','hoodie':'hoodie','closed-jacket':'closed-jacket','closed jacket':'closed-jacket','מעיל סגור':'closed-jacket','shoes':'shoes','נעליים':'shoes'}
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()

def silhouette(source):
    """Conservative geometric suggestion for a single flat product on a near-uniform
    background. Not semantic human parsing. Open/closed/long-sleeve ambiguity abstains."""
    with Image.open(source) as im:
        if min(im.size)<80 or max(im.size)>10000: return {'kind':None,'reason':'unsupported-size'}
        im=im.convert('RGB'); im.thumbnail((400,400)); a=np.asarray(im,dtype=np.float32)
    h,w=a.shape[:2]; b=max(2,min(h,w)//35)
    border=np.concatenate([a[:b].reshape(-1,3),a[-b:].reshape(-1,3),a[:,:b].reshape(-1,3),a[:,-b:].reshape(-1,3)])
    bg=np.median(border,axis=0); noise=float(np.percentile(np.max(np.abs(border-bg),axis=1),90))
    if noise>16 or bg.min()<130:return {'kind':None,'reason':'nonuniform-or-dark-background','borderNoise':noise}
    dist=np.max(np.abs(a-bg),axis=2); mask=dist>max(10,noise+6)
    mask=nd.binary_closing(mask,iterations=2); lab,n=nd.label(mask)
    counts=np.bincount(lab.ravel());counts[0]=0
    if not counts.max() or counts.max()<mask.sum()*.85:return {'kind':None,'reason':'multiple-or-fragmented-objects'}
    m=nd.binary_fill_holes(lab==counts.argmax()); ys,xs=np.where(m)
    if min(xs.min(),ys.min(),w-1-xs.max(),h-1-ys.max())<2:return {'kind':None,'reason':'crop-or-border-contact'}
    m=m[ys.min():ys.max()+1,xs.min():xs.max()+1];hh,ww=m.shape
    if hh*ww<.13*h*w or m.mean()<.30:return {'kind':None,'reason':'insufficient-silhouette'}
    def row_runs(row): return [(s[0].start,s[0].stop) for s in nd.find_objects(nd.label(row)[0]) if s is not None]
    # Two separated legs in a majority of bottom rows, with each occupying
    # at least 12% of width. No exact physical sizing inferred.
    split=[]; spans=[]
    for row in m[int(hh*.58):int(hh*.89)]:
        runs=row_runs(row); split.append(len(runs)==2 and all((r[1]-r[0])>=.12*ww for r in runs) and (runs[1][0]-runs[0][1])>=.035*ww)
        spans.append(row.sum()/ww)
    two=float(np.mean(split)) if split else 0
    ratio=hh/ww
    upper=float(np.percentile(m[int(.18*hh):int(.46*hh)].sum(1),85)/ww)
    bottom=float(np.median(m[int(.65*hh):int(.88*hh)].sum(1))/ww)
    # Short sleeves are suggested only when a broad shoulder/sleeve zone
    # narrows to a central torso, not when a long sleeve reaches the hem.
    sleeve_tail=float(np.mean(m[int(.66*hh):int(.84*hh),:max(1,int(.12*ww))]))
    sleeve_tail=max(sleeve_tail,float(np.mean(m[int(.66*hh):int(.84*hh),int(.88*ww):])))
    kind=None
    if two>=.70 and ratio>=1.42:kind='pants'
    elif two>=.78 and .60<=ratio<=1.17:kind='shorts'
    elif two<=.08 and .78<=ratio<=1.40 and upper-bottom>=.12 and .43<=bottom<=.82 and sleeve_tail<.10:kind='tee'
    return {'kind':kind,'confidence':'suggestion-only' if kind else 'low','reason':'single-product geometric evidence' if kind else 'ambiguous shape','heightWidth':round(ratio,3),'twoLegRows':round(two,3),'upperSpan':round(upper,3),'lowerSpan':round(bottom,3),'sleeveTail':round(sleeve_tail,3)}

def classify(source,declared=None,descriptor=''):
    image=silhouette(source)
    declared=ALIASES.get((declared or '').casefold().strip(),declared)
    # Explicit descriptor is metadata, not visual proof. Avoid matching "pants" inside "short pants".
    desc=(descriptor or '').casefold().strip()
    tagged=ALIASES.get(desc)
    if declared and tagged and declared!=tagged:return {'state':'needs_confirmation','reason':'conflicting-metadata','image':image}
    kind=declared or tagged
    if kind and image['kind'] and kind!=image['kind'] and kind in {'pants','shorts','tee'}:
        return {'state':'needs_confirmation','reason':'source-shape-conflicts-with-declared-type','declared':kind,'image':image}
    if not kind:return {'state':'needs_confirmation','suggestedType':image['kind'],'reason':'confirm inferred type before generation','image':image}
    if kind not in TYPES:return {'state':'unsupported','requestedType':kind,'reason':'unvalidated-category','image':image}
    slot,typ=TYPES[kind]
    return {'state':'routable','kind':kind,'slot':slot,'assetType':typ,'image':image,'evidence':'declared category; geometric evidence does not establish fit'}

def shell_call(script,args,timeout=150):
    r=subprocess.run([sys.executable,str(script),*map(str,args)],cwd=ROOT,timeout=timeout,capture_output=True,text=True)
    if r.returncode:raise RuntimeError('adapter exit '+str(r.returncode)+': '+r.stderr[-350:])
    return r

def prepare(source,declared,output,descriptor='',fit='unknown',color='unknown'):
    """Preflight only; no dispatcher or authorization to spend."""
    route=classify(source,declared,descriptor)
    if route['state']!='routable':return route
    out=Path(output).resolve();source=Path(source).resolve(); kind=route['kind']
    if kind in {'tee','pants','shorts'}:
        script=ROOT/('shorts/prepare.py' if kind=='shorts' else 'engine/prepare_request.py')
        args=['--source',source,'--out',out,'--fit',fit,'--color',color]
        if kind!='shorts':args+=['--category',route['slot']]
        shell_call(script,args)
    elif kind=='zip-hoodie':
        shell_call(ROOT/'outerwear/prepare_outer.py',['--source',source,'--out',out,'--kind',kind,'--fit',fit])
    else:
        # Existing prepare_open.py CLI includes its source hash, verified by that adapter.
        shell_call(ROOT/'outerwear/prepare_open.py',['--source',source,'--out',out,'--sha',sha(source)])
    q=json.loads((out/'preflight.json').read_text())
    if q['bodySHA256']!=sha(out/'body.multipart'):raise ValueError('preflight body hash')
    return {'state':'prepared-not-sent','route':route,'sourceSHA256':sha(source),'bodySHA256':q['bodySHA256'],'requiresExplicitOwnerApproval':True,'generationCalls':0,'estimateUSD':q.get('estimateUSD'),'preflight':q}

def audit(dest,route,report,source_hash,raw_hash):
    qual=report.get('quality',{}); status=qual if isinstance(qual,str) else qual.get('status')
    issues=list(report.get('issues',[]) if isinstance(qual,str) else qual.get('issues',[]))
    if status!='visual_review' or issues:return {'state':'reject','issues':issues or ['adapter-did-not-pass']}
    if report.get('rig')!='vell-reference-03-v1' or report.get('rawSHA256')!=raw_hash or report.get('sourceSHA256')!=source_hash:issues.append('provenance-mismatch')
    if report.get('manualEdits')!=0 or report.get('generationCalls')!=0:issues.append('nonlocal-or-manual')
    if not report.get('registration',{}).get('robustCandidate'):issues.append('registration-gate')
    w,h=691,1536; n=w*h; names=['layer','occlusion']+(['opening'] if route['slot']=='outer' else [])
    arrays={}; additional_identity_overlap=None
    for name in names:
        p=dest/(name+'.bin')
        expected=n*(4 if name=='layer' else 1)
        if not p.is_file() or report.get('files',{}).get(p.name)!=sha(p):issues.append('missing-or-changed-'+name);continue
        try:
            with gzip.open(p,'rb') as f:data=f.read(expected+1)
            if len(data)!=expected:raise ValueError('incorrect size')
            arrays[name]=np.frombuffer(data,np.uint8).reshape(h,w,4) if name=='layer' else np.frombuffer(data,np.uint8).reshape(h,w)
        except Exception:issues.append('invalid-'+name)
    if len(arrays)==len(names):
        layer=arrays['layer'];alpha=layer[:,:,3]>0;occ=arrays['occlusion']>0
        identity_name='longIdentity.png' if route['kind'] in {'zip-hoodie','open-jacket'} else 'fixedIdentity.png'
        identity=np.frombuffer(gzip.decompress((ROOT.parent/'live-site/assets'/(identity_name+'.bin')).read_bytes()),np.uint8).reshape(h,w)>0
        # Apply the actual frozen category gate; fixedIdentity additionally covers
        # pixels restored by the compositor, not all of which are forbidden
        # inside legacy assets. Report the overlap without masking it.
        if route['kind'] not in {'zip-hoodie','open-jacket'}:
            old=np.asarray(Image.open(REF/'protected.png').convert('L'))>127
            old|=np.asarray(Image.open(REF/'front.png').convert('L'))>127
            additional_identity_overlap=int(((alpha|occ)&identity&~old).sum())
            identity=old
        if (alpha&identity).any() or (occ&identity).any():issues.append('protected-pixel-contamination')
        if not alpha.any():issues.append('empty-layer')
        if route['slot']=='outer':
            opening=arrays['opening']>0
            if not opening.any() or (opening&alpha).any() or report.get('shellOnly') is not True or report.get('underlayIndependent') is not True:issues.append('invalid-independent-opening')
    return {'state':'reject' if issues else 'visual_review','issues':sorted(set(issues)),'approved':False,'requiresOwnerVisualReview':True,'additionalRendererIdentityOverlapPixels':additional_identity_overlap,'verifiedFiles':{k:sha(dest/(k+'.bin')) for k in arrays}}

def compile_saved(source,raw,declared,bg,out,expected_source=None,expected_raw=None,descriptor=''):
    source,raw,out=map(lambda p:Path(p).resolve(),[source,raw,out]);t=time.monotonic()
    out.mkdir(parents=True,exist_ok=False)
    sh,rh=sha(source),sha(raw); route=classify(source,declared,descriptor)
    result={'schema':'vell-universal-compiler-v1-research','sourceSHA256':sh,'rawSHA256':rh,'route':route,'generationCalls':0,'paidAttemptsUsed':0,'accepted':False}
    def finish(a):
        result.update(a,processingSeconds=time.monotonic()-t);(out/'universal-result.json').write_text(json.dumps(result,indent=2));return result
    if (expected_source and sh!=expected_source) or (expected_raw and rh!=expected_raw):return finish({'state':'reject','issues':['input-hash-mismatch']})
    if route['state']!='routable':return finish({'state':route['state'],'issues':[route['reason']]})
    with Image.open(raw) as im:
        if im.size!=(704,1536):return finish({'state':'reject','issues':['wrong-output-grid']})
    if bg not in {'black','gray'} or (route['kind'] in {'zip-hoodie','open-jacket'} and bg!='gray'):return finish({'state':'reject','issues':['unsupported-background-for-route']})
    kind=route['kind'];dest=out/'compiled'
    # Dependency failure is infrastructure, not a garment failure. Abstain
    # explicitly before attempting the legacy adapter. Do not lower its gate.
    if kind!='open-jacket' and importlib.util.find_spec('cv2') is None:
        return finish({'state':'blocked','issues':['missing-runtime-dependency:opencv-python-headless'],'nextAction':'restore compatible frozen OpenCV environment; replay same raw without an AI call'})

    try:
        if kind in {'tee','pants'}:shell_call(ROOT/'engine/compile.py',['--category',route['slot'],'--source',source,'--raw',raw,'--background',bg,'--out',dest,'--descriptor',descriptor])
        elif kind=='shorts':shell_call(ROOT/'waist/compiler.py',['--source',source,'--raw',raw,'--background',bg,'--out',dest])
        elif kind=='zip-hoodie':
            # Frozen long sleeve adapter does not expose a CLI; run in a distinct process.
            cmd='import sys;from pathlib import Path;sys.path.insert(0,sys.argv[1]);from closed_upper_rc2 import compile_raw;compile_raw(Path(sys.argv[2]),Path(sys.argv[3]),sys.argv[4])'
            r=subprocess.run([sys.executable,'-c',cmd,str(ROOT/'outerwear'),str(raw),str(dest),sh],cwd=ROOT,timeout=150,capture_output=True,text=True)
            if r.returncode:raise RuntimeError('closed adapter failed: '+r.stderr[-350:])
        else:shell_call(ROOT/'experiment15/compile_open_v15.py',['--raw',raw,'--source-sha',sh,'--out',dest])
        report=json.loads((dest/'result.json').read_text())
        result['adapterReportSHA256']=sha(dest/'result.json')
        return finish(audit(dest,route,report,sh,rh))
    except Exception as e:return finish({'state':'reject','issues':['compiler-exception'],'error':type(e).__name__+': '+str(e)[:350]})

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('mode',choices=['classify','prepare','compile']);p.add_argument('--source',required=True);p.add_argument('--kind');p.add_argument('--raw');p.add_argument('--background',default='gray');p.add_argument('--out');p.add_argument('--expected-source');p.add_argument('--expected-raw');p.add_argument('--descriptor',default='')
    a=p.parse_args()
    if a.mode=='classify':r=classify(a.source,a.kind,a.descriptor)
    elif a.mode=='prepare':r=prepare(a.source,a.kind,a.out,a.descriptor)
    else:r=compile_saved(a.source,a.raw,a.kind,a.background,a.out,a.expected_source,a.expected_raw,a.descriptor)
    print(json.dumps(r,indent=2))
