// Isolated UI regression. Catalog responses here are QA substitutes for testing decode timing only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {readFile}=require('node:fs/promises');

async function run(){
  const root=path.resolve(__dirname,'../..');
  const portable=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
  const browser=await chromium.launch({executablePath:portable?await portable.executablePath():process.env.CHROMIUM_PATH,args:portable?.args});
  try{
    const page=await browser.newPage();
    const fixture=await readFile(path.join(root,'studio/assets/male/denim.webp'));
    let fail=true,release,started;
    const slow=new Promise(resolve=>{started=resolve});
    const gate=new Promise(resolve=>{release=resolve});
    const providers=[];
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname.startsWith('/api/')&&url.pathname!=='/api/health')providers.push(url.pathname);
      if(url.hostname==='studio.invalid'){
        const file=url.pathname==='/preview'?'index.html':url.pathname.slice(1);
        if(file!=='index.html'&&!file.startsWith('studio/'))return route.abort();
        return route.fulfill({path:path.join(root,file)});
      }
      if(url.hostname==='images.higgs.ai'){
        const file=url.searchParams.get('url')||'';
        if(file.includes('73282737')&&url.searchParams.get('w')==='1000'&&fail)return route.abort();
        if(file.includes('9ffa')&&url.searchParams.get('w')==='1000'){started();await gate}
        return route.fulfill({contentType:'image/webp',body:fixture});
      }
      return route.abort();
    });
    await page.goto('http://studio.invalid/preview',{waitUntil:'domcontentloaded'});
    const button=i=>page.locator('button.look[data-look="'+i+'"]');
    const check=async i=>{
      await page.waitForFunction(i=>S.look===i&&document.querySelector('#figs').lastElementChild.dataset.key===lookKey(i,character())&&document.querySelector('button.look[aria-pressed="true"]')?.dataset.look===String(i),i);
    };
    await button(1).click();
    await page.getByText('Look could not load. Select it to retry.').waitFor();
    await check(0);
    fail=false;await button(1).click();await check(1);
    await button(2).click();await slow;await button(3).click();await check(3);release();
    await page.waitForLoadState('networkidle');await check(3);
    assert.equal(await button(2).getAttribute('aria-pressed'),'false');
    assert.deepEqual(providers,[]);
    console.log('Decode failure, same-card retry and out-of-order completion passed');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
