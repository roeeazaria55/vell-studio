"""Owner-private Site -> frozen local preflight -> private Site durable request.
This runner performs zero generative calls. It has no provider credentials.
It may be run once for an explicit job or as a supervised poller, if an authorized
persistent host is provided. Do not put the Site credential into source or logs.
"""
import argparse, json, os, sys, time, urllib.request, urllib.parse, urllib.error, tempfile, shutil
from pathlib import Path
from jobs import Jobs, decoded, sha
P=Path(__file__).resolve().parents[1]
# V21 compiler is a pinned sibling, not replaced by the bridge.
ROOT=Path(os.environ.get('VELL_COMPILER_ROOT',str(P.parent/'v21'/'compiler'))).resolve()
sys.path.insert(0,str(ROOT/'universal'))
from universal_compiler import prepare
from PIL import Image
from io import BytesIO
URL='https://vell-private-beta-21.modestlace8.chatgpt.site'
KINDS={'חולצה':'tee','מכנסיים':'pants','מכנסיים קצרים':'shorts','קפוצ׳ון עם רוכסן':'zip-hoodie','מעיל פתוח':'open-jacket'}
class Site:
    def __init__(self,token):
        if not token:raise ValueError('missing Site service credential')
        self.token=token
    def call(self,action,method='GET',i=None,lease=None,body=None,headers=None,binary=False):
        params={'action':action}
        if i:params['id']=i
        h={'OAI-Sites-Authorization':'Bearer '+self.token,'X-VELL-Bridge':'22',**(headers or {})}
        if lease:h['X-VELL-Lease']=lease
        req=urllib.request.Request(URL+'/service/runner?'+urllib.parse.urlencode(params),data=body,headers=h,method=method)
        # No redirects: the bearer is scoped to this one Site.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*a,**k):return None
        try:
            with urllib.request.build_opener(NoRedirect()).open(req,timeout=40) as r:
                b=r.read(13_000_001)
                if len(b)>13_000_000:raise ValueError('oversize-response')
                return b if binary else json.loads(b)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f'bridge {action}: HTTP {e.code}') from None
    def heart(self):return self.call('heartbeat','POST',body=b'')
def one(site,queue,i):
    claim=site.call('claim','POST',i,body=b'')
    row,token=claim['job'],claim['claim']
    try:
        b=site.call('source',i=i,lease=token,binary=True)
        if sha(b)!=row['source_sha']:
            site.call('reject','POST',i,token,b'',{'X-VELL-Error':'source-mismatch'})
            return {'id':i,'state':'Needs Review','reason':'source-mismatch'}
        try:
            decoded(b)
            with Image.open(BytesIO(b)) as im:
                if im.format!='JPEG' or min(im.size)<320 or max(im.size)>1600:raise ValueError('invalid normalized JPEG')
                dimensions=list(im.size)
        except Exception:
            site.call('reject','POST',i,token,b'',{'X-VELL-Error':'decode-invalid'})
            return {'id':i,'state':'Needs Review','reason':'decode-invalid'}
        kind=KINDS[row['kind']];local_id=queue.stage(b,kind)
        # Reuse immutable prepared wire bytes across a restart. Never regenerate
        # a request after it has already been written and verified.
        out=queue.root/'site-requests'/i;out.parent.mkdir(parents=True,exist_ok=True)
        if out.exists():
            meta=json.loads((out/'bridge-meta.json').read_text())
        else:
            tmp=Path(tempfile.mkdtemp(prefix='.preflight-',dir=out.parent))
            work=tmp/'request'
            try:
                p=prepare(queue.object(row['source_sha']),kind,work)
                if p.get('state')!='prepared-not-sent':
                    site.call('reject','POST',i,token,b'',{'X-VELL-Error':'needs-review'})
                    return {'id':i,'state':'Needs Review','reason':p.get('reason')}
                x=p['preflight'];wire=(work/'body.multipart').read_bytes()
                assert p['sourceSHA256']==row['source_sha'] and sha(wire)==p['bodySHA256']
                meta={'sourceSHA256':row['source_sha'],'requestSHA256':p['bodySHA256'],
                    'model':'gpt-image-2.6-sunburst','rig':'vell-reference-03-v1','background':x.get('background','gray'),
                    'estimateUSD':float(p['estimateUSD']),'contentType':x['contentType'],
                    'generationCalls':0,'attemptLimit':1,'retries':0,'requiresExplicitOwnerApproval':True}
                (work/'bridge-meta.json').write_text(json.dumps(meta))
                queue.put(wire)
                work.rename(out)
            finally:shutil.rmtree(tmp,ignore_errors=True)
        wire=(out/'body.multipart').read_bytes()
        if meta['sourceSHA256']!=row['source_sha'] or meta['requestSHA256']!=sha(wire):raise ValueError('local request integrity')
        # This is a transfer to the same private Site; not an image API call.
        result=site.call('complete','POST',i,token,wire,{'X-VELL-Preflight':json.dumps(meta,separators=(',',':'))})
        return {'id':i,'localJob':local_id,'state':result['job']['state'],'imageDimensions':dimensions,
                'sourceSHA256':meta['sourceSHA256'],'requestSHA256':meta['requestSHA256'],
                'estimateUSD':meta['estimateUSD'],'generationCalls':0,'requestBytes':len(wire)}
    except Exception as e:
        # Do not convert ambiguous network completion into a second request.
        # Lease expires, later attempts reuse the immutable local request.
        return {'id':i,'state':'bridge-retry-after-lease','error':type(e).__name__+': '+str(e)[:160],'generationCalls':0}
def main():
    p=argparse.ArgumentParser();p.add_argument('--state',required=True,type=Path);p.add_argument('--id');p.add_argument('--loop',action='store_true');p.add_argument('--list',action='store_true')
    a=p.parse_args();site=Site(sys.stdin.readline().strip());q=Jobs(a.state)
    if not (a.id or a.loop or a.list):p.error('explicit --id, --list, or supervised --loop required')
    if a.list:print(json.dumps(site.call('queue'),ensure_ascii=False));return
    with q.worker_lock():
        while True:
            site.heart()
            if a.id:print(json.dumps(one(site,q,a.id),ensure_ascii=False),flush=True);break
            for row in site.call('queue'):
                print(json.dumps(one(site,q,row['id']),ensure_ascii=False),flush=True)
            time.sleep(12)
if __name__=='__main__':main()
