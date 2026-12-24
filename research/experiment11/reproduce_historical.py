"""Replay only the saved raw inputs; compare independent archived layer hashes.
No API access. Working directory is this research package.
"""
import json,sys,subprocess,hashlib
from pathlib import Path
root=Path(__file__).resolve().parent
data=json.loads((root/'historical/index.json').read_text())
qa=[]
for item in data:
 if not item['job']:continue
 raw=root/item['raw'];source=root/item['source'];arch=root/'engine/jobs'/item['job']
 dest=root/'replayed'/item['name']
 assert hashlib.sha256(raw.read_bytes()).hexdigest()==item['rawSHA256']
 assert hashlib.sha256(source.read_bytes()).hexdigest()==item['sourceSHA256']
 subprocess.run([sys.executable,str(root/'engine/compile.py'),'--category',item['category'],'--source',str(source),'--raw',str(raw),'--background',item['background'],'--out',str(dest)],check=True)
 report=json.loads((dest/'result.json').read_text())
 ok=report['quality']['status']=='visual_review' and all((arch/n).read_bytes()==(dest/n).read_bytes() for n in ['layer.bin','occlusion.bin'])
 qa.append({'name':item['name'],'technicalPass':ok,'issues':report['quality']['issues']})
 print(qa[-1],flush=True)
(root/'reports/reproduction.json').write_text(json.dumps(qa,indent=2))
assert all(x['technicalPass'] for x in qa)
