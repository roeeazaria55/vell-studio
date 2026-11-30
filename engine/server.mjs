import {createServer} from "node:http";
import {handle} from "./handler.mjs";
const port = Number(process.env.PORT || 3000);
createServer(async (req,res)=>{
  try {
    const request = new Request(new URL(req.url,"http://localhost"),{method:req.method,headers:req.headers});
    const result = await handle(request,process.env);
    res.writeHead(result.status,Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    res.writeHead(500,{"Content-Type":"application/json","Cache-Control":"no-store"});
    res.end(JSON.stringify({error:"internal_error"}));
  }
}).listen(port,"0.0.0.0",()=>console.log("VELL Engine foundation listening on "+port));
