"""Prepare-only: no API, no credential access, no dispatch path."""
from pathlib import Path
import json,hashlib
p=Path('../tendgen/request/preflight.json')
prev=json.loads(p.read_text())
before=prev['fields'].copy()
old=prev['fieldChanges']['prompt']['addedClause']
new=("For this try-on use a natural regular athletic fit, not oversized and not slim or compression-tight. "
"Preserve the authentic product cut: a modest amount of ease across the chest, a relaxed but neat sleeve opening, and natural shoulder seams at the wearer's shoulder points. "
"Let the fabric follow the torso with soft gravity-driven folds and a modest gap at the waist; do not pull the garment taut, taper it excessively, or shorten it. "
"Keep the original full T-shirt body length and natural untucked hem reaching the upper hip and overlapping the waistband, never a cropped or tucked silhouette. "
"Keep the original sleeve length and collar shape, print, exact Hebrew lettering, original artwork proportions, colour and texture. "
"Do not change the fixed anatomy, camera, scale, lighting or existing uniform neutral light-gray background to achieve fit.")
assert before['prompt'].count(old)==1
after=before.copy();after['prompt']=before['prompt'].replace(old,new)
assert all(before[k]==after[k] for k in before if k!='prompt')
root=Path('../tendgen/request')
for file,h in prev['files'].items():assert hashlib.sha256((root/file).read_bytes()).hexdigest()==h
out=dict(state='prepared-not-authorized-not-dispatched',apiCalls=0,attemptLimitAfterApproval=1,retries=0,estimateUSD=.043,previousActualEstimatedUSD=.042212,model=before['model'],parentRequestSHA256=prev['bodySHA256'],changedFields=['prompt'],files=prev['files'],oldFitClause=old,newFitClause=new,fields=after,requiresNewOwnerApproval=True,referencePolicy='R5 is evaluation-only; no manual masks or newly generated images as inputs')
Path('generation-v3-preflight.json').write_text(json.dumps(out,indent=2))
print('Verified exact 10D-v2 input hashes and unchanged non-prompt fields; no request sent.')
