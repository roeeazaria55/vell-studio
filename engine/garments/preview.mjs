// The build supplies the studio directly from the preview branch's index.html and studio/.
const studioFiles = /* studio-files */ {};
const studioTextures = /* studio-textures */ {};
export function studioTexture(path){
  if(Object.hasOwn(studioTextures,path)){
    return Uint8Array.from(atob(studioTextures[path]),c=>c.charCodeAt(0));
  }
  return null;
}
export function preview(request,allowed){
  const path=new URL(request.url).pathname;
  if(path.startsWith("/studio/assets/contract/")&&!allowed)return new Response(null,{status:403});
  if(Object.hasOwn(studioTextures,path)){
    const bytes=studioTexture(path);
    return new Response(bytes,{headers:{"Content-Type":path.endsWith(".png")?"image/png":"image/webp","Cache-Control":"private, max-age=3600","X-Content-Type-Options":"nosniff"}});
  }
  const file=path==='/preview'?'/index.html':path==='/quality-lab'?'/quality-lab.html':path;
  if(!Object.hasOwn(studioFiles,file))return new Response(null,{status:404});
  const type=file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/javascript';
  let body=studioFiles[file];
  if(file==='/index.html'||file==='/quality-lab.html')body=body.replace('<html lang="en">','<html lang="en" data-trial="'+(allowed?'owner':request.headers.get('oai-authenticated-user-id')?'denied':'signin')+'">');
  return new Response(body,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
