"""Use actual VELL 09B controls and canvas, loopback server only."""
import functools,gzip,http.server,json,os,threading,time,zipfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
z=zipfile.ZipFile('../VELL-09B.zip')
root=Path('site')
for name in z.namelist():
    if name.startswith('dist/') and not name.endswith('/') and '..' not in Path(name).parts:
        target=root/Path(name).relative_to('dist')
        target.parent.mkdir(exist_ok=True,parents=True);target.write_bytes(z.read(name))
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
results=json.loads(Path('browser-results.json').read_text()) if os.environ.get('CONTOUR_ONLY') else {}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
    for method in (['contour'] if os.environ.get('CONTOUR_ONLY') else ['09B','contour']):
        if method=='contour':
            for j in range(4):
                layer=np.fromfile(f'../contour/layer-{j}.rgba',np.uint8).reshape(-1,4)
                layer[layer[:,3]==0,:3]=0
                # The research viewer also preloads an unused M2 composite. Give cloth
                # priority wherever the enlarged M1 overlaps that auxiliary patch.
                patch_path=root/str(j)/'M2patch.bin'
                patch=np.frombuffer(gzip.decompress(patch_path.read_bytes()),np.uint8).reshape(-1,4).copy()
                patch[layer[:,3]>0]=0
                patch_path.write_bytes(gzip.compress(patch.tobytes()))
                (root/str(j)/'cloth.bin').write_bytes(gzip.compress(layer.tobytes()))
        page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True)
        req=[];errors=[]
        page.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto('http://127.0.0.1:'+str(server.server_port));page.wait_for_function("document.querySelectorAll('#tops button').length===4")
        page.evaluate("document.querySelectorAll('#methods button')[db.order.indexOf(0)].click()")
        req.clear()
        r=page.evaluate("""async()=>{let times=[],seen=new Set();for(let n=0;n<504;n++){
        let c=(n*17)%48,j=c%4,l=Math.floor(c/4)%3,b=Math.floor(c/12);
        let start=performance.now();for(let [id,i,key] of [['colors',b,'b'],['pants',l,'l'],['tops',j,'j']])if(db.s[key]!==i)document.querySelectorAll('#'+id+' button')[i].click();
        await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
        if(db.s.j!==j||db.s.l!==l||db.s.b!==b||cur!==[j,l,0].join('-'))throw Error('wrong stage');
        times.push(performance.now()-start);seen.add(c)}return {times:times,cases:seen.size}}""")
        results[method]={'cycles':len(r['times']),'cases':r['cases'],'median_ms':float(np.median(r['times'])),'p95_ms':float(np.percentile(r['times'],95)),'requests':len(req),'errors':errors}
        Path('browser-results.json').write_text(json.dumps(results,indent=2));print(method,results[method],flush=True);page.close()
    browser.close()
server.shutdown()
