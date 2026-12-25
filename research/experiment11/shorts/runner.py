"""Shorts candidate runner. Only explicit, exact job-bound approval may dispatch.
Reuse verified experiment 11 service protocol. No automatic paid retries.
"""
import os,sys,json,hashlib,base64,time,subprocess,argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];ENG=ROOT/'engine'
sys.path.insert(0,str(ENG))
# import frozen service client by explicit path to avoid module name collision.
import importlib.util
spec=importlib.util.spec_from_file_location('frozen_service',ENG/'runner.py');service_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(service_module)
service=service_module.service;jservice=service_module.jservice;wire=service_module.wire
sys.path.insert(0,str(ROOT/'shorts'))
from prepare import prepare
def main():
 p=argparse.ArgumentParser();p.add_argument('--prepare',action='store_true');p.add_argument('--execute',action='store_true');p.add_argument('--job',required=True);p.add_argument('--approval-file');a=p.parse_args()
 if a.prepare==a.execute:p.error('select prepare or execute')
 state=jservice('/service/state');job=next((x for x in state['jobs'] if x['id']==a.job),None)
 if not job or job['category']!='lower' or job['state']!='staged' or job['attempt']!=0:raise SystemExit('Job not eligible; do not retry.')
 out=ENG/'jobs'/a.job;out.mkdir(exist_ok=True);source=out/'product.jpg'
 if not source.exists():source.write_bytes(service('/service/job/'+a.job+'/photo'))
 if hashlib.sha256(source.read_bytes()).hexdigest()!=job['sha']:raise SystemExit('Photo SHA mismatch')
 req=out/'shorts-request'
 if not req.exists():prepare(source,'lower',job['fit'],job['color'],req)
 m=json.loads((req/'preflight.json').read_text());body=(req/'body.multipart').read_bytes()
 if m.get('subtype')!='shorts' or hashlib.sha256(body).hexdigest()!=m['bodySHA256'] or m['sourceSHA256']!=job['sha']:raise SystemExit('Preflight invalid')
 if a.prepare:print(json.dumps(m,ensure_ascii=False));return
 if not a.approval_file:raise SystemExit('Missing explicit owner approval')
 approved=json.loads(Path(a.approval_file).read_text())
 if approved.get('job')!=a.job or approved.get('sha')!=job['sha'] or approved.get('bodySHA256')!=m['bodySHA256'] or approved.get('explicitOwnerApproval') is not True or not .043<=float(approved.get('approvedMaxUSD',0))<=.10:raise SystemExit('Approval mismatch')
 key=os.environ.get('OPENAI_API_KEY')
 if not key:raise SystemExit('Key not configured; no attempt reserved')
 marker=out/'reservation.json';fd=os.open(marker,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
 with os.fdopen(fd,'w') as f:json.dump({'job':a.job,'bodySHA256':m['bodySHA256'],'state':'reserved-before-send','time':time.time()},f);f.flush();os.fsync(f.fileno())
 reservation=jservice('/service/reserve','POST',{'id':a.job,'sha':job['sha'],'approvedMaxUSD':approved['approvedMaxUSD'],'explicitOwnerApproval':True})
 if not reservation.get('ok'):raise SystemExit('Reservation refused; no provider call')
 cost=None
 try:
  t=time.monotonic();doc=json.loads(wire('https://api.openai.com/v1/images/edits','POST',body,{'Authorization':'Bearer '+key,'Content-Type':m['contentType'],'Idempotency-Key':m['bodySHA256']}))
  usage=doc.get('usage') or {};i=usage.get('input_tokens_details') or {};cost=(8*i.get('image_tokens',0)+5*i.get('text_tokens',0)+30*usage.get('output_tokens',0))/1e6 if i else None
  raw=base64.b64decode(doc['data'][0]['b64_json'],validate=True);(out/'raw.png').write_bytes(raw);(out/'usage.json').write_text(json.dumps({'usage':usage,'estimatedUSD':cost,'seconds':time.monotonic()-t,'calls':1,'rawSHA256':hashlib.sha256(raw).hexdigest()},indent=2))
 except Exception as e:
  report=service_module.fallback(m,['provider-failed-or-response-uncertain',type(e).__name__]);(out/'provider-error.json').write_text(json.dumps(report));jservice('/service/finish','POST',{'id':a.job,'report':report,'result':'uncertain','cost':cost});return
 process=out/'shorts-compiled'
 subprocess.run([sys.executable,str(ROOT/'shorts/compiler.py'),'--source',str(source),'--raw',str(out/'raw.png'),'--background',m['background'],'--out',str(process)],check=True)
 report=json.loads((process/'result.json').read_text());result=report['quality']['status']
 service('/service/job/'+a.job+'/raw.png','PUT',(out/'raw.png').read_bytes())
 if result=='visual_review':
  for f in ['layer.bin','occlusion.bin']:service('/service/job/'+a.job+'/'+f,'PUT',(process/f).read_bytes())
 final=jservice('/service/finish','POST',{'id':a.job,'report':report,'result':result,'cost':cost})
 print(json.dumps({'job':a.job,'result':result,'costEstimateUSD':cost,'calls':1,'issues':report['quality']['issues'],'published':final.get('ok',False)}))
if __name__=='__main__':main()
