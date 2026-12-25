const W=691,H=1536,N=W*H,files=['master.webp','bodyAlpha.png','front.png','teeOcc.png','auto.png','autoOcc.png','Ideal.png','frontShoe.png','cuffAlpha.png','contact.png','edge.png','baseShorts.png','baseLegs.png','fixedIdentity.png','handFront.png']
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
// Claim the original clothing AND the portion of anatomy meant to be
// covered by the selected hem. Determine the hem from each independent
// garment's alpha support; never infer or redraw skin behind a garment.
const lowerOwnershipCache=new WeakMap();
function lowerOwnership(mem,pants){
 const base=mem['baseShorts.png'],legs=mem['baseLegs.png'];
 if(!base||base.length!==N||!legs||legs.length!==N)throw Error('missing rig clothing ownership');
 if(lowerOwnershipCache.has(pants))return lowerOwnershipCache.get(pants);
 const cuff=[-1,-1],mid=Math.floor(W/2);
 for(let y=0;y<H;y++){
  const count=[0,0];
  for(let x=0;x<W;x++)if(pants[4*(y*W+x)+3]>=128)count[x<mid?0:1]++;
  for(let k=0;k<2;k++)if(count[k]>=10)cuff[k]=y;
 }
 if(Math.min(...cuff)<0||Math.abs(cuff[0]-cuff[1])>100)throw Error('lower hem evidence insufficient');
 const out=new Uint8Array(base);
 // Keep an uncertainty band at the hems; no invented pixels, and preserve
 // shoes/hands from the rig. Only the visible base leg ownership is removed.
 for(let p=0;p<N;p++)if(legs[p]&&Math.floor(p/W)<=cuff[p%W<mid?0:1]-12)out[p]=255;
 lowerOwnershipCache.set(pants,out);return out;
}
function mix(mem,s,upper=true,lower=true){
 const src=mem['master.webp'],body=mem['bodyAlpha.png'],front=mem['front.png'],top=mem['Ideal.png'],pants=mem['auto.png'],oc=mem['autoOcc.png'],hide=mem['teeOcc.png'],foot=mem['frontShoe.png'],edge=mem['edge.png'],alpha=mem['cuffAlpha.png'],contact=mem['contact.png']
 const owner=lower?lowerOwnership(mem,pants):null;
 const out=new Uint8ClampedArray(4*N)
 for(let p=0,i=0;p<N;p++,i+=4){
 let a=lower?(s===2?alpha[p]:pants[i+3]):0
 if(body[p]&&!(upper&&hide[p])&&!(lower&&(oc[p]||owner[p]))){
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

// Experimental new-category contract. Not used by the existing tee/long-pants
// compiler. Assets must pass sleeve/socket and protected-region validation
// outside this renderer before being marked compatible.
const LAYER_CONTRACT='vell-layered-v1-research';
function composeSlots(mem,{lower,upper,outer=null}){
 if(!lower||!upper)throw Error('lower and upper assets required');
 const verify=(asset,slot,types)=>{
  if(asset?.meta?.contract!==LAYER_CONTRACT||asset.meta.rig!=='vell-reference-03-v1'||asset.meta.slot!==slot||!types.includes(asset.meta.type)||asset.meta.quality!=='visual_review'||asset.meta.manualEdits!==0||asset.meta.pairIndependent!==true||
    asset.layer?.length!==4*N||asset.occ?.length!==N)throw Error('unverified layer contract: '+slot);
  if(slot==='outer'&&(asset.meta.underlayIndependent!==true||asset.meta.shellOnly!==true||asset.underOcclusion?.length!==N))throw Error('outer layer requires independent shell and underlay occlusion');
 };
 verify(lower,'lower',['pants','shorts']);verify(upper,'upper',['tee','sweatshirt','closed-jacket']);if(outer)verify(outer,'outer',['open-jacket','open-coat']);
 const src=mem['master.webp'],body=mem['bodyAlpha.png'],owner=lowerOwnership(mem,lower.layer),front=mem['front.png'],identity=mem['fixedIdentity.png'],hands=mem['handFront.png'],foot=mem['frontShoe.png'];
 if(![owner,identity,hands,front,foot].every(a=>a?.length===N))throw Error('incomplete rig ownership');
 const sleeve=upper.meta.type!=='tee'||!!outer;
 const out=new Uint8ClampedArray(4*N);
 for(let p=0,i=0;p<N;p++,i+=4){
  if(identity[p]&&(upper.layer[i+3]||upper.occ[p]||lower.layer[i+3]||lower.occ[p]||outer?.layer[i+3]||outer?.occ[p]||outer?.underOcclusion[p]))throw Error('protected identity contamination');
  if(body[p]&&!owner[p]&&!lower.occ[p]&&!upper.occ[p]&&!outer?.occ[p]){out[i]=src[i];out[i+1]=src[i+1];out[i+2]=src[i+2];out[i+3]=body[p]}
  if(!foot[p])composite(out,i,lower.layer,lower.layer[i+3]);
  composite(out,i,upper.layer,upper.layer[i+3]);
  if(outer){if(outer.underOcclusion[p]){out[i]=out[i+1]=out[i+2]=out[i+3]=0}
   composite(out,i,outer.layer,outer.layer[i+3]);}
  if(identity[p]||(sleeve?hands[p]:front[p])){out[i]=src[i];out[i+1]=src[i+1];out[i+2]=src[i+2];out[i+3]=body[p]}
 }
 return out;
}
