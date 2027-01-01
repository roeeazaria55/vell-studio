"""Connects approved, exact Site request to the frozen compiler. No retries.
Paid action requires exact owner approval stored in D1 and --execute.
Runner can resume raw/compile only after the one reservation. All secret files mode 0600.
"""
import argparse, urllib.request, urllib.error, urllib.parse, json, os, hashlib, base64, sys, time, io, tempfile, email
from email import policy
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'v21/compiler/universal'))
from universal_compiler import compile_saved, classify
BASE='https://vell-private-beta-21.modestlace8.chatgpt.site'
KEY_FILE=ROOT/'site21/.env.local'
SHA=lambda b:hashlib.sha256(b).hexdigest()
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*a,**k):return None
opener=urllib.request.build_opener(NoRedirect)
def wire(url,headers,method='GET',data=None,maxbytes=20_000_000,timeout=65):
 req=urllib.request.Request(url,headers=headers,method=method,data=data)
 with opener.open(req,timeout=timeout) as r:
  result=r.read(maxbytes+1)
  if len(result)>maxbytes:raise ValueError('response-too-large')
  return result
def atomic(path,data):
 tmp=path.with_name(path.name+'.tmp')
 with open(tmp,'wb') as f:os.chmod(tmp,0o600);f.write(data);f.flush();os.fsync(f.fileno())
 os.replace(tmp,path)
def json_write(path,doc):atomic(path,json.dumps(doc,indent=2).encode())
class Site:
 def __init__(self,token,id):self.token=token;self.id=id;self.execution=None
 def call(self,action,method='GET',body=None,headers=None,binary=False,**args):
  h={'OAI-Sites-Authorization':'Bearer '+self.token,'X-VELL-Bridge':'24',**(headers or {})}
  if self.execution:h['X-VELL-Execution']=self.execution
  if isinstance(body,dict):body=json.dumps(body).encode();h['Content-Type']='application/json'
  p=urllib.parse.urlencode({'id':self.id,'action':action,**args})
  result=wire(BASE+'/service/execution?'+p,h,method,body)
  return result if binary else json.loads(result)
 def job(self):
  return json.loads(wire(BASE+'/api/intake?id='+self.id,{'OAI-Sites-Authorization':'Bearer '+self.token}))['job']
def verify_request(row,source,body):
 p=json.loads(row['preflight_json']);assert row['state']=='Approved - Awaiting Runner' and row['kind']=='חולצה'
 assert SHA(source)==row['source_sha']==p['sourceSHA256']
 assert SHA(body)==row['request_sha']==p['requestSHA256']
 assert p['model']=='gpt-image-2.6-sunburst' and p['rig']=='vell-reference-03-v1'
 assert p['attemptLimit']==1 and p['generationCalls']==0 and p['retries']==0 and p['requiresExplicitOwnerApproval']
 assert p['estimateUSD']<=row['cost_cap_microusd']/1e6<=.10
 with Image.open(io.BytesIO(source)) as im:
  im.load();assert im.format=='JPEG' and min(im.size)>=320 and max(im.size)<=1600
 # Inspect exact multipart fields and reference bytes. No regenerated request.
 msg=email.message_from_bytes(('Content-Type: '+p['contentType']+'\r\nMIME-Version: 1.0\r\n\r\n').encode()+body,policy=policy.default)
 fields={};files={}
 for part in msg.iter_parts():
  name=part.get_param('name',header='content-disposition'); fn=part.get_filename()
  payload=part.get_payload(decode=True)
  if fn:files[fn]=payload
  else:
   assert name not in fields
   fields[name]=payload.decode()
 assert fields['model']==p['model'] and fields['n']=='1' and fields['size']=='704x1536' and fields['quality']=='medium' and fields['background']=='opaque' and fields['output_format']=='png'
 assert files['product.jpg']==source
 ref=ROOT/'v21/compiler/engine/reference'
 assert files['input.png']==(ref/('input-gray.png' if p['background']=='gray' else 'input.png')).read_bytes()
 assert files['upperMask.png']==(ref/'upperMask.png').read_bytes()
 assert 'short-sleeve T-shirt' in fields['prompt'] and 'Preserve identity' in fields['prompt']
 return p
def compile_result(site,out):
 row=site.job()
 if row['state'] in ['Quality Review','Ready','Failed - Quality Gate','Failed - Visual Review']:
  return {'state':row['state'],'issues':row.get('error')}
 assert row['raw_sha'] and row['state'] in ['Raw Saved','Compiling']
 raw=out/'raw.png'
 if not raw.exists():atomic(raw,site.call('raw',binary=True))
 assert SHA(raw.read_bytes())==row['raw_sha']
 site.call('compile-claim','POST',b'')
 dest=out/'compile'
 if dest.exists() and not (dest/'universal-result.json').exists():
  dest.rename(out/('compile-interrupted-'+str(time.time_ns())))
 if not dest.exists():
  a=compile_saved(out/'product.jpg',raw,'tee',json.loads(row['preflight_json'])['background'],dest,row['source_sha'],row['raw_sha'])
 else:a=json.loads((dest/'universal-result.json').read_text())
 if a.get('state')=='blocked':
  dest.rename(out/('compile-blocked-'+str(time.time_ns())))
  # Keep output available for a future local recovery; no new AI.
 adapter=dest/'compiled/result.json'
 r=json.loads(adapter.read_text()) if adapter.exists() else None
 if a['state']=='visual_review':
  for n in ['layer','occlusion']:
   fn=n+'.bin';b=(dest/'compiled'/fn).read_bytes();assert SHA(b)==a['verifiedFiles'][n]
   q=site.call('artifact','POST',b,{'X-VELL-SHA':SHA(b)},name=fn);assert q['sha']==SHA(b)
 final=site.call('finish','POST',{'audit':a,'adapter':r})
 return {'state':final['job']['state'],'issues':a.get('issues'),'rawSHA256':row['raw_sha'],'files':a.get('verifiedFiles')}
def main():
 os.umask(0o077)
 ap=argparse.ArgumentParser();ap.add_argument('--id',required=True);ap.add_argument('--execute',action='store_true');ap.add_argument('--resume',action='store_true');a=ap.parse_args()
 if a.execute and a.resume:ap.error('choose execute or resume')
 assert len(a.id)==64 and all(x in '0123456789abcdef' for x in a.id)
 site=Site(sys.stdin.readline().strip(),a.id);out=ROOT/'v24/state'/a.id;out.mkdir(parents=True,exist_ok=True,mode=0o700)
 if a.resume:
  site.execution=(out/'execution-token').read_text().strip()
  row=site.job()
  if row['state']=='Processing' and (out/'raw.png').exists():
   usage=json.loads((out/'usage.json').read_text());h={'X-VELL-SHA':SHA((out/'raw.png').read_bytes())}
   if usage.get('estimatedMicroUSD') is not None:h['X-VELL-Cost']=str(usage['estimatedMicroUSD'])
   site.call('raw-save','POST',(out/'raw.png').read_bytes(),h)
  print(json.dumps(compile_result(site,out),ensure_ascii=False),flush=True);return
 row=site.job();source=site.call('approved-source',binary=True);body=site.call('approved-request',binary=True);m=verify_request(row,source,body)
 import cv2,numpy,scipy
 from importlib.metadata import version
 for line in (ROOT/'v21/compiler/universal/requirements.txt').read_text().splitlines():
  n,v=line.split('==');assert version(n)==v
 atomic(out/'product.jpg',source);atomic(out/'body.multipart',body)
 # Only output safe metadata. No attempt consumed on preflight.
 print(json.dumps({'state':'validated-approval','sourceSHA256':row['source_sha'],'requestSHA256':row['request_sha'],'approvedMaxUSD':row['cost_cap_microusd']/1e6,'estimateUSD':m['estimateUSD'],'opencv':cv2.__version__,'generationCalls':0}),flush=True)
 if not a.execute:return
 key=KEY_FILE.read_text().strip().split('=',1)[1]
 assert key.startswith('sk-')
 # Access check never generates an image. Exact request isn't sent until reservation.
 wire('https://api.openai.com/v1/models/'+m['model'],{'Authorization':'Bearer '+key},timeout=20)
 marker=out/'dispatch-marker.json'
 fd=os.open(marker,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w') as f:json.dump({'state':'reserve-before-send','requestSHA256':row['request_sha'],'time':time.time()},f);f.flush();os.fsync(f.fileno())
 reservation=site.call('reserve','POST',{'sourceSHA256':row['source_sha'],'requestSHA256':row['request_sha'],'costCapMicrousd':row['cost_cap_microusd'],'confirm':'one-attempt-no-retry'})
 site.execution=reservation['token'];atomic(out/'execution-token',site.execution.encode())
 json_write(marker,{'state':'reserved-no-retry','requestSHA256':row['request_sha'],'time':time.time()})
 print(json.dumps({'state':'processing','reservedAttempt':1,'neverRetry':True}),flush=True)
 t=time.monotonic()
 try:
  data=wire('https://api.openai.com/v1/images/edits',{'Authorization':'Bearer '+key,'Content-Type':m['contentType'],'Idempotency-Key':row['request_sha']},'POST',body,timeout=235)
  doc=json.loads(data);raw=base64.b64decode(doc['data'][0]['b64_json'],validate=True)
  atomic(out/'raw.png',raw)
  u=doc.get('usage') or {};i=u.get('input_tokens_details') or {};cost=(8*i.get('image_tokens',0)+5*i.get('text_tokens',0)+30*u.get('output_tokens',0)) if i else None
  usage={'state':'raw-saved','generationCalls':1,'usage':u,'estimatedMicroUSD':cost,'seconds':time.monotonic()-t,'rawSHA256':SHA(raw)}
  json_write(out/'usage.json',usage);json_write(marker,usage)
 except Exception as e:
  code='provider-rejected' if isinstance(e,urllib.error.HTTPError) else 'provider-result-uncertain'
  json_write(marker,{'state':code,'generationCallsAttempted':1,'httpStatus':getattr(e,'code',None),'errorType':type(e).__name__,'neverRetry':True})
  site.call('provider-error','POST',{'error':code})
  print(json.dumps({'state':code,'httpStatus':getattr(e,'code',None),'neverRetry':True}),flush=True);return
 headers={'X-VELL-SHA':SHA(raw)}
 if cost is not None:headers['X-VELL-Cost']=str(cost)
 saved=site.call('raw-save','POST',raw,headers);print(json.dumps({'state':saved['job']['state'],'rawSHA256':SHA(raw),'estimatedUSD':cost/1e6 if cost is not None else None,'generationCalls':1}),flush=True)
 if saved['job']['state']=='Raw Saved':
  # If usage reveals an over-cap estimate, retain raw and require further review.
  if cost is not None and cost>row['cost_cap_microusd']:
   print(json.dumps({'state':'raw-saved-cost-above-cap','neverRetry':True}),flush=True);return
  print(json.dumps(compile_result(site,out),ensure_ascii=False),flush=True)
if __name__=='__main__':
 try:main()
 except Exception as e:
  print(json.dumps({'state':'runner-blocked','errorType':type(e).__name__,'httpStatus':getattr(e,'code',None),'neverRetryAfterReservation':True}),flush=True);sys.exit(1)
