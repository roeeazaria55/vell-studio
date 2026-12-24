"""Fit source classification and style preference are independent.
No 2D source photo is interpreted as a physical size; no pixel reshaping.
"""
import json
from pathlib import Path
FIT_TYPES={
 'slim':'close ease; not skin-tight',
 'natural_athletic':'moderately close chest; natural shoulder seams; authentic length',
 'regular':'natural moderate ease',
 'relaxed':'looser cut with original ease',
 'oversized':'intentionally wide according to product design',
 'sports':'preserve sports cut; do not infer exact physical fit',
 'unknown':'insufficient evidence; preserve source, review intent'
}
ALIASES={'slim fit':'slim','natural athletic fit':'natural_athletic','athletic fit':'natural_athletic','regular fit':'regular','classic fit':'regular','relaxed fit':'relaxed','oversized':'oversized','oversize fit':'oversized','sports fit':'sports'}
def contract(source_label,confidence='low',evidence=None,owner_preference=None):
 if source_label not in FIT_TYPES:source_label='unknown';confidence='low'
 if owner_preference not in FIT_TYPES or owner_preference=='unknown':owner_preference=None
 # Preserve established product cut even when user preference is incompatible.
 conflict=bool(owner_preference and source_label!='unknown' and source_label!=owner_preference)
 effective=source_label if source_label!='unknown' else owner_preference or 'unknown'
 return dict(schema='vell-fit-v2',sourceFit=source_label,sourceConfidence=confidence,evidence=evidence,ownerStylePreference=owner_preference,styleConflict=conflict,requiresReview=source_label=='unknown' or conflict or confidence!='high',requestedVisualStyle=effective,physicalMeasurements=None,pixelWarpAllowed=False,fitDescription=FIT_TYPES[effective],policy='Preference is not proof of product sizing. Preserve established product cut; unknown requires review; no fit by warping.')
def classify(descriptor,category,preference=None):
 d=(descriptor or '').casefold()
 hits={k for a,k in ALIASES.items() if a in d}
 if len(hits)==1:return contract(next(iter(hits)),'high','Explicit product descriptor',preference)
 if len(hits)>1:return contract('unknown','low','Conflicting product descriptors',preference)
 if category=='sports':return contract('sports','medium','Archived sports product category, not exact ease',preference)
 return contract('unknown','low','No explicit source fit evidence; image alone insufficient',preference)
def main():
 prior=json.load(open('../tend/fit.json'))
 new=json.load(open('../tendgen/fit-v2.json'))
 result={}
 for name,v in prior['items'].items():
  c=v['contract'];pref='natural_athletic' if name.startswith('Unit150') or name=='R5' else None
  result[name]={'contract':contract(c['sourceLabel'],c['confidence'],c['evidence'],pref),'measurement':v['measurement']}
 result['Unit150FitV2']={'contract':contract('unknown','low','Draped source photo; owner preference only','natural_athletic'),'measurement':new['measurement']}
 tests=[
 ('slim fit',None,None,'slim',False),
 ('natural athletic fit',None,None,'natural_athletic',False),
 ('regular fit',None,None,'regular',False),
 ('relaxed fit',None,None,'relaxed',False),
 ('oversized cotton',None,'natural_athletic','oversized',True),
 ('', 'sports','natural_athletic','sports',True),
 ('',None,'natural_athletic','natural_athletic',False),
 ('regular fit oversized',None,None,'unknown',False)]
 audits=[]
 for d,cat,pref,expected,conflict in tests:
  r=classify(d,cat,pref);ok=r['requestedVisualStyle']==expected and r['styleConflict']==conflict and not r['pixelWarpAllowed'];assert ok
  audits.append(dict(descriptor=d,category=cat,preference=pref,expected=expected,passed=ok,result=r))
 out={'schema':'vell-fit-contract-v2','fitTypes':FIT_TYPES,'items':result,'comparison':new['comparison'],'tests':audits,'note':'R5 & all existing fit measures use mask-derived 2D proxies. E4 does not change cloth support or regenerate fit. Natural Athletic is a requested style, not an inferred manufacturer sizing label.'}
 Path('fit-v2.json').write_text(json.dumps(out,indent=2,ensure_ascii=False))
 print('Fit policy tests',len(audits),'/',len(audits))
if __name__=='__main__':main()
