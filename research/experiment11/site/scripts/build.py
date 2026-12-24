import base64,json,mimetypes,shutil
from pathlib import Path
r=Path(__file__).resolve().parent.parent;dist=r/'dist'
if dist.exists():shutil.rmtree(dist)
(dist/'server').mkdir(parents=True);(dist/'.openai').mkdir()
shutil.copyfile(r/'.openai/hosting.json',dist/'.openai/hosting.json');shutil.copytree(r/'drizzle',dist/'drizzle')
assets={}
for src in [r/'web',r/'assets']:
 for p in src.rglob('*'):
  if not p.is_file():continue
  n='/'+str(p.relative_to(src))
  # Four backgrounds are rendered interactively. Keep two example matrices in hosted bundle; all four in research ZIP.
  if n in ['/reports/matrix-gray.jpg','/reports/matrix-blue.jpg']:continue
  m=mimetypes.guess_type(str(p))[0] or 'application/octet-stream'
  if p.suffix=='.bin':m='application/octet-stream'
  assets[n]=[m,base64.b64encode(p.read_bytes()).decode()]
assets['/']=assets['/index.html']
tail="""
export default {async fetch(req,env){
 const u=new URL(req.url),p=u.pathname;
 try{
  if(p.startsWith('/api/')||p.startsWith('/service/')||p==='/mcp')return await api(req,env);
  const a=ASSETS[p];
  if(!a||!['GET','HEAD'].includes(req.method))return new Response('Not found',{status:404});
  return new Response(req.method==='HEAD'?null:from64(a[1]),{headers:{'Content-Type':a[0]+';'+(a[0].startsWith('text/')?' charset=utf-8':''),'Cache-Control':p.endsWith('.bin')||p.endsWith('.webp')?'private, max-age=86400':'private, no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }catch(e){console.error('VELL request failed',e.name,e.message);return J({error:'הפעולה נכשלה. לא נשלחה קריאת AI מהאתר.'},500)}
}};
"""
# Keep exact assets bytes intact, generated JS contains only files specifically enumerated above.
(dist/'server/index.js').write_text((r/'worker/backend.js').read_text()+'\nconst ASSETS='+json.dumps(assets,separators=(',',':'))+';\n'+tail)
print('Worker bytes:',(dist/'server/index.js').stat().st_size,'assets:',len(assets),'D1 migration:',(dist/'drizzle/0000_wardrobe.sql').exists())
