// The build supplies the studio directly from the preview branch's index.html and studio/.
const studioFiles = /* studio-files */ {};
export function preview(request,allowed){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/studio/assets/male/') && /^\/studio\/assets\/male\/[a-z-]+\.webp$/.test(path))
    return Response.redirect("https://roeeazaria55.github.io/vell-studio"+path,302);
  const file=path==='/preview'?'/index.html':path;
  if(!Object.hasOwn(studioFiles,file))return new Response(null,{status:404});
  const type=file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/javascript';
  let body=studioFiles[file];
  if(file==='/index.html')body=body.replace('<html lang="en">','<html lang="en" data-trial="'+(allowed?'owner':request.headers.get('oai-authenticated-user-id')?'denied':'signin')+'">');
  return new Response(body,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
