"""Future approved runner; no dispatch without explicit job-bound approval.
Uses owner-private Site service access, one atomic reservation before one POST.
Do not run --execute without the owner's specific approval of job and budget.
Keys belong to environment / secret store, not command-line args or logs.
"""
import os,sys,json,urllib.request,urllib.error,time,hashlib,base64,argparse,subprocess
from pathlib import Path
from prepare_request import prepare
ROOT=Path(__file__).resolve().parent
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*a,**k):return None
openr=urllib.request.build_opener(NoRedirect)
def wire(url,method='GET',data=None,headers=None,timeout=180):
 req=urllib.request.Request(url,data=data,method=method,headers=headers or {})
 with openr.open(req,timeout=timeout) as r:return r.read()
def service(path,method='GET',data=None):
 headers={'X-VELL-Runner':os.environ['VELL_RUNNER_KEY'],'OAI-Sites-Authorization':'Bearer '+os.environ['VELL_SITE_TOKEN']}
 if isinstance(data,dict):data=json.dumps(data).encode();headers['Content-Type']='application/json'
 return wire(os.environ['VELL_SITE_URL'].rstrip('/')+path,method,data,headers)
def jservice(path,method='GET',data=None):return json.loads(service(path,method,data))
def fallback(meta,issues,state='uncertain'):
 return {'engine':'vell-wardrobe-v1.0-rc1','rig':'vell-reference-03-v1','category':meta['category'],'sourceSHA256':meta['sourceSHA256'],'quality':{'status':'reject','issues':issues}}
def main():
 p=argparse.ArgumentParser();p.add_argument('--list',action='store_true');p.add_argument('--prepare',action='store_true');p.add_argument('--execute',action='store_true');p.add_argument('--job');p.add_argument('--approval-file')
 a=p.parse_args()
 if a.list:print(json.dumps(jservice('/service/state'),ensure_ascii=False));return
 if not a.job or a.prepare==a.execute:p.error('select --prepare or --execute and exact job')
 state=jservice('/service/state');job=next((x for x in state['jobs'] if x['id']==a.job),None)
 if not job or job['state']!='staged' or job['attempt']!=0:raise SystemExit('Job is not eligible; do not retry.')
 out=ROOT/'jobs'/a.job;out.mkdir(exist_ok=True);source=out/'product.jpg'
 if not source.exists():source.write_bytes(service('/service/job/'+a.job+'/photo'))
 if hashlib.sha256(source.read_bytes()).hexdigest()!=job['sha']:raise SystemExit('Photo hash mismatch')
 req=out/'request'
 if not req.exists():prepare(source,job['category'],job['fit'],job['color'],req)
 m=json.loads((req/'preflight.json').read_text());body=(req/'body.multipart').read_bytes()
 if hashlib.sha256(body).hexdigest()!=m['bodySHA256'] or m['sourceSHA256']!=job['sha']:raise SystemExit('Preflight mismatch')
 if a.prepare:print(json.dumps(m,ensure_ascii=False));return
 # This file must be created by the active agent only after explicit owner approval in conversation.
 if not a.approval_file:raise SystemExit('No explicit owner approval file.')
 approval=json.loads(Path(a.approval_file).read_text())
 if approval.get('job')!=a.job or approval.get('sha')!=job['sha'] or approval.get('bodySHA256')!=m['bodySHA256'] or approval.get('explicitOwnerApproval') is not True or not .043<=float(approval.get('approvedMaxUSD',0))<=.10:raise SystemExit('Approval does not match exact job, prompt, and budget.')
 key=os.environ.get('OPENAI_API_KEY')
 if not key:raise SystemExit('API key not configured; no reservation made.')
 marker=out/'reservation.json';fd=os.open(marker,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
 with os.fdopen(fd,'w') as f:json.dump({'job':a.job,'bodySHA256':m['bodySHA256'],'state':'reserved-before-send','time':time.time()},f);f.flush();os.fsync(f.fileno())
 reservation=jservice('/service/reserve','POST',{'id':a.job,'sha':job['sha'],'approvedMaxUSD':approval['approvedMaxUSD'],'explicitOwnerApproval':True})
 if not reservation.get('ok'):raise SystemExit('Reservation rejected; no provider request.')
 cost=None
 try:
  start=time.monotonic()
  data=wire('https://api.openai.com/v1/images/edits','POST',body,{'Authorization':'Bearer '+key,'Content-Type':m['contentType'],'Idempotency-Key':m['bodySHA256']})
  doc=json.loads(data);u=doc.get('usage') or {};i=u.get('input_tokens_details') or {};cost=(8*i.get('image_tokens',0)+5*i.get('text_tokens',0)+30*u.get('output_tokens',0))/1e6 if i else None
  raw=base64.b64decode(doc['data'][0]['b64_json'],validate=True);(out/'raw.png').write_bytes(raw)
  (out/'usage.json').write_text(json.dumps({'usage':u,'estimatedUSD':cost,'seconds':time.monotonic()-start,'calls':1,'rawSHA256':hashlib.sha256(raw).hexdigest()},indent=2))
 except Exception as e:
  report=fallback(m,['provider-failed-or-response-uncertain',type(e).__name__]);(out/'provider-error.json').write_text(json.dumps(report));jservice('/service/finish','POST',{'id':a.job,'report':report,'result':'uncertain','cost':cost});return
 process=out/'compiled'
 subprocess.run([sys.executable,str(ROOT/'compile.py'),'--category',job['category'],'--source',str(source),'--raw',str(out/'raw.png'),'--background',m['background'],'--out',str(process),'--descriptor',job['fit'].replace('_',' ')+' fit'],check=True)
 report=json.loads((process/'result.json').read_text())
 result=report['quality']['status']
 # All bytes preserved locally even if post-processing/deployment fails. No API retry.
 service('/service/job/'+a.job+'/raw.png','PUT',(out/'raw.png').read_bytes())
 if result=='visual_review':
  for f in ['layer.bin','occlusion.bin']:service('/service/job/'+a.job+'/'+f,'PUT',(process/f).read_bytes())
 jservice('/service/finish','POST',{'id':a.job,'report':report,'result':result,'cost':cost})
 print(json.dumps({'job':a.job,'result':result,'costEstimateUSD':cost,'calls':1,'issues':report['quality']['issues']}))
if __name__=='__main__':main()
