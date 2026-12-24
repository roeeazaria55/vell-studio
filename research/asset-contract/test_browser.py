import functools,http.server,json,threading,time
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory='dist'))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True)
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    def enter():
        page=ctx.new_page();page.goto(url);page.get_by_text('Saved appearance and fit review').click();page.wait_for_function('window.document.querySelector("#status").textContent==="Ready"')
        return page
    p=enter()
    for j in range(4):
        p.select_option('#items',index=j);p.locator('#wear').click()
        assert 'unavailable' in p.locator('#status').inner_text()
        assert p.evaluate("shown.kind==='whole' && stage.width===originals.get(shown.appearance).width")
    p.locator('#keep').click();p.close();p=enter()
    assert p.evaluate("shown.item===3 && shown.kind==='whole'")
    p.select_option('#items',index=4);p.select_option('#pants',index=2);p.click('#wear');p.click('#keep');p.close();p=enter()
    assert p.evaluate("shown.item===4 && shown.kind==='mix' && shown.lower===2")
    negative=p.evaluate("""()=>{
       const checks=[];
       for(const field of ['rig','version','layer','source','appearance','scope']){
        const prev=manifest.fit[field];manifest.fit[field]='unverified';
        checks.push(!allowed(4,0));manifest.fit[field]=prev;
       }
       for(const field of ['reference','geometry','protected']){
        manifest.fit.checks[field]=false;checks.push(!allowed(4,0));manifest.fit.checks[field]=true;
       }
       checks.push(!allowed(4,99));
       return checks;
    }""")
    assert all(negative)
    req=[];p.on('request',lambda r:req.append(r.url))
    result=p.evaluate("""async()=>{
     const times=[],hashes={},rgba=(id)=>cache.get(manifest.base[id]);let examined=0;
     for(let n=0;n<504;n++){let l=n%3,start=performance.now();pants.selectedIndex=l;wear.click();
     await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);times.push(performance.now()-start);
     if(shown.kind!=='mix'||shown.lower!==l)throw Error('Selection mismatch');
     let dst=stage.getContext('2d').getImageData(0,0,W,H).data;
     let hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',dst))).join(',');
     if(hashes[l] && hash!==hashes[l])throw Error('Replay mismatch');hashes[l]=hash;
     if(n<3){const body=rgba('bodyAlpha.png'),front=rgba('front.png'),master=rgba('master.webp');
     // Compare native bytes before canvas premultiply rounding for partial coverage.
     const m=Object.fromEntries(Object.entries(manifest.base).map(([k,v])=>[k,cache.get(v)]));
     const lower=manifest.lowers[l];Object.assign(m,{'Ideal.png':cache.get(manifest.fit.layer),'teeOcc.png':cache.get(manifest.fit.occlusion),'auto.png':cache.get(lower.layer),'autoOcc.png':cache.get(lower.occlusion)});
     const out=mix(m,1);for(let p=0;p<N;p++)if(body[p] && (p<390*W||front[p])){
     for(let c=0;c<4;c++){let want=c===3?body[p]:master[4*p+c];if(out[4*p+c]!==want || (body[p]===255&&dst[4*p+c]!==want))throw Error('Protected pixel mismatch')}examined++}
     }}
     return {times,examined,distinct:new Set(Object.values(hashes)).size}
    }""")
    switch_requests=len(req)
    assert result['distinct']==3 and switch_requests==0
    p.evaluate("localStorage.setItem(key,JSON.stringify({...shown,version:'stale'}))");p.reload();p.wait_for_function("document.querySelector('#status').textContent==='Ready'");assert p.evaluate("shown.kind==='whole'")
    p.select_option('#items',index=3);p.screenshot(path='mobile-review.png')
    times=result.pop('times');result.update(switches=len(times),p95=float(np.percentile(times,95)),median=float(np.median(times)),switch_requests=switch_requests,reload_requests=len(req)-switch_requests,invalid_receipts_blocked=len(negative),whole_reload=True,mix_reload=True,stale_fit_blocked=True)
    print(result);Path('results.json').write_text(json.dumps(result,indent=2));browser.close()
server.shutdown()
