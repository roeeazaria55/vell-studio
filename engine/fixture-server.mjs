import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const types = {html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp'};
const port = Number(process.env.PORT || 3000);
createServer(async (request,response)=>{
  const path = new URL(request.url,'http://localhost').pathname;
  const file = path === '/' || path === '/preview' ? '/index.html' : path==='/quality-lab'?'/quality-lab.html':path;
  if(request.method !== 'GET' || !/^\/(index\.html|quality-lab\.html|studio\/(?:[a-z-]+\.(?:css|js)|assets\/male\/[a-z-]+\.webp))$/.test(file)){
    response.writeHead(404).end();
    return;
  }
  try{
    let content = await readFile(new URL('.'+file,root));
    if(file==='/index.html')content=content.toString().replace('<html lang="en">','<html lang="en" data-compiler="fixture">');
    if(file==='/quality-lab.html')content=content.toString().replace('<html lang="en">','<html lang="en" data-lab="local">');
    response.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    response.end(content);
  }catch{
    response.writeHead(404).end();
  }
}).listen(port,'0.0.0.0',()=>console.log('VELL fixture preview listening on '+port));
