const W=691,H=1536,N=W*H,files=['master.webp','bodyAlpha.png','front.png','teeOcc.png','auto.png','autoOcc.png','Ideal.png','frontShoe.png','cuffAlpha.png','contact.png','edge.png']
async function init(){
 return Object.fromEntries(await Promise.all(files.map(async f=>{
 let r=await fetch(f+'.bin');if(!r.ok)throw Error(f)
 return [f,new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())]
 })))
}
function composite(dst,i,src,a,gain=1){
 if(!a)return
 if(a===255&&gain===1){for(let c=0;c<3;c++)dst[i+c]=src[i+c];dst[i+3]=255;return}
 let back=dst[i+3]*(1-a/255),v=a+back
 for(let c=0;c<3;c++)dst[i+c]=(src[i+c]*gain*a+dst[i+c]*back)/v
 dst[i+3]=v
}
function mix(mem,s,upper=true,lower=true){
 const src=mem['master.webp'],body=mem['bodyAlpha.png'],front=mem['front.png'],top=mem['Ideal.png'],pants=mem['auto.png'],oc=mem['autoOcc.png'],hide=mem['teeOcc.png'],foot=mem['frontShoe.png'],edge=mem['edge.png'],alpha=mem['cuffAlpha.png'],contact=mem['contact.png']
 const out=new Uint8ClampedArray(4*N)
 for(let p=0,i=0;p<N;p++,i+=4){
 let a=lower?(s===2?alpha[p]:pants[i+3]):0
 if(body[p]&&!(upper&&hide[p])&&!(lower&&oc[p])){
 let k=(s===2&&lower)?1-contact[p]/255:1
 for(let c=0;c<3;c++)out[i+c]=src[i+c]*k
 out[i+3]=body[p]}
 if(a&&!(s===1&&foot[p])){
 if(pants[i+3])composite(out,i,pants,a)
 else composite(out,i,edge,a)
 }
 if(upper&&top[i+3])composite(out,i,top,top[i+3])
 if(front[p]){for(let c=0;c<3;c++)out[i+c]=src[i+c];out[i+3]=body[p]}
 }
 return out
}
function dress(mem,u,l){
 const m={...mem}
 for(const [v,k,o] of [[u,'Ideal.png','teeOcc.png'],[l,'auto.png','autoOcc.png']]){
 if(v&&v!==true){if(v.meta.rig!=='vell-reference-03-v1'||v.meta.quality.status==='reject'||v.meta.category!==(k==='Ideal.png'?'upper':'lower')||v.layer.length!==N*4||v.occlusion.length!==N)throw Error('incompatible')
 m[k]=v.layer;m[o]=v.occlusion}}
 return mix(m,1,!!u,!!l)
}
