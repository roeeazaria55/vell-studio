"""Persistent, single-worker local compiler service. Run under a supervisor.
The Site is not connected to this process. No paid provider client is present.
"""
from jobs import Jobs,sha
from pathlib import Path
import argparse,sys,time,json,shutil
P=Path(__file__).resolve().parents[1];sys.path.insert(0,str(P/'compiler/universal'))
from universal_compiler import compile_saved,prepare
p=argparse.ArgumentParser();p.add_argument('--state',type=Path,required=True);p.add_argument('command',choices=['stage','replay','prepare','worker','status']);p.add_argument('--source',type=Path);p.add_argument('--kind');p.add_argument('--background',default='gray');p.add_argument('--raw',type=Path);p.add_argument('--id');p.add_argument('--once',action='store_true');a=p.parse_args()
q=Jobs(a.state)
if a.command=='stage':print(q.stage(a.source.read_bytes(),a.kind,a.background))
elif a.command=='replay':print(json.dumps(q.replay(a.id,a.raw.read_bytes()),indent=2))
elif a.command=='status':print(json.dumps([dict(r) for r in q.db.execute('select * from jobs order by created')],indent=2))
elif a.command=='prepare':
 r=q.get(a.id)
 if r['state']!='Awaiting Confirmation':raise ValueError('wrong state')
 out=q.root/'requests'/a.id
 if out.exists():raise ValueError('existing immutable preflight; inspect rather than replace')
 res=prepare(q.object(r['source']),r['kind'],out)
 if res.get('state')=='prepared-not-sent':
  wire=(out/'body.multipart').read_bytes()
  assert sha(wire)==res['bodySHA256'];q.put(wire)
 print(json.dumps(res,indent=2))
elif a.command=='worker':
 with q.worker_lock():
  q.recover()
  while True:
   for r in q.db.execute("select id from jobs where state='Raw Saved' order by created").fetchall():
    print(json.dumps(q.compile(r['id'],compile_saved)),flush=True)
   if a.once:break
   time.sleep(2)
