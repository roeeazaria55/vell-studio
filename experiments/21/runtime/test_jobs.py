import tempfile,io,sqlite3
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from jobs import Jobs
def jpg():
 b=io.BytesIO();Image.new('RGB',(400,400),'white').save(b,'JPEG');return b.getvalue()
def raw():
 b=io.BytesIO();Image.new('RGB',(704,1536),'gray').save(b,'PNG');return b.getvalue()
def rejects(f):
 try:f()
 except (ValueError,OSError):return True
 return False
with tempfile.TemporaryDirectory() as d:
 q=Jobs(d);b=jpg();i=q.stage(b,'tee')
 assert q.stage(b,'tee')==i and q.get(i)['state']=='Awaiting Confirmation'
 assert rejects(lambda:q.stage(b[:50]+b[-2:],'tee'))
 assert rejects(lambda:q.stage(b,'shoes'))
 assert q.cancel(i) and not q.cancel(i)
 i=q.stage(b,'pants');q.approve_exact(i,b'exact request',43000)
 assert q.reserve_test_only(i) and not q.reserve_test_only(i)
 q=Jobs(d);q.recover();assert q.get(i)['state']=='Failed' and q.get(i)['error']=='dispatch-uncertain' and not q.retry_local(i)
 i=q.stage(b,'shorts');q.replay(i,raw());q.move(i,'Raw Saved','Compiling')
 q=Jobs(d);q.recover();assert q.get(i)['state']=='Raw Saved'
 q.compile(i,lambda *args: {'state':'reject','issues':['segmentation']});assert q.get(i)['state']=='Failed';assert q.retry_local(i)
 assert q.get(i)['raw'] and q.object(q.get(i)['raw']).exists()
 j=q.stage(b,'zip-hoodie');q.approve_exact(j,b'exact second request',43000)
 def reserve(_):return Jobs(d).reserve_test_only(j)
 with ThreadPoolExecutor(8) as ex:assert sum(ex.map(reserve,range(30)))==1
 assert q.db.execute("select count(*) from events where id=? and new='Processing'",(j,)).fetchone()[0]==1
 print('PASS duplicate intake, corrupt input, unsupported category, cancellation, uncertain dispatch quarantine, local recovery, raw retention, atomic reservation under 30 contenders; no provider calls')
