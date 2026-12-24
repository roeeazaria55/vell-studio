// User-guided recovery only. Uses observed source RGB. Never accesses R5.
function recover(base,px,py,kind,radius=18){
 if(!['fabric','background'].includes(kind))throw Error('mark kind')
 px=Math.round(px);py=Math.round(py)
 if(px<0||px>=W||py<390||py>=850)throw Error('tap an upper garment edge')
 const start=py*W+px,old=base.cloth,source=base.rgb,w=W
 if(base.front[start])throw Error('protected area')
 const rowMin=Math.max(390,py-radius),rowMax=Math.min(849,py+radius)
 const colMin=Math.max(1,px-radius),colMax=Math.min(w-2,px+radius)
 const target=kind==='fabric'?255:0
 const layer=base.layer.slice(),cloth=base.cloth.slice(),hide=base.hide.slice()
 function edgeAt(x,y){
  for(let dy=-5;dy<=5;dy+=2)for(let dx=-5;dx<=5;dx+=2){
   let p=(y+dy)*w+x+dx
   if(p>=0&&p<old.length&&old[p]!==old[y*w+x])return true
  }return false
 }
 function eligible(x,y){
  if(x<colMin||x>colMax||y<rowMin||y>rowMax||((x-px)**2+(y-py)**2)>radius*radius)return false
  let p=y*w+x
  if(base.front[p]||old[p]===target||(!base.uncertain[p]&&!edgeAt(x,y)))return false
  let d=0
  for(let c=0;c<3;c++)d=Math.max(d,Math.abs(source[3*p+c]-source[3*start+c]))
  return d<=28
 }
 // A tap may lie just next to the boundary. Seek a nearby applicable seed, no unbounded flood.
 let seed=null,best=1e9
 for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++)if(dx*dx+dy*dy<best&&eligible(px+dx,py+dy)){seed=[px+dx,py+dy];best=dx*dx+dy*dy}
 if(!seed)throw Error('no uncertain edge near tap')
 let queue=[seed],seen=new Set([seed[1]*w+seed[0]]),changed=[]
 for(let k=0;k<queue.length;k++){
  let [x,y]=queue[k],p=y*w+x
  if(!eligible(x,y))continue
  changed.push(p)
  for(let [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){let u=x+dx,v=y+dy,q=v*w+u;if(!seen.has(q)&&eligible(u,v)){seen.add(q);queue.push([u,v])}}
 }
 if(!changed.length)throw Error('no boundary change')
 if(target===255&&!changed.some(p=>old[p-1]||old[p+1]||old[p-w]||old[p+w]))throw Error('repair disconnected from garment')
 for(let p of changed){
  cloth[p]=target
  for(let c=0;c<3;c++)layer[4*p+c]=target?source[3*p+c]:0
  layer[4*p+3]=target
  if(target)hide[p]=0
  // Marked background removes base only on the uncertain exterior of the body.
  else if(base.body[p]&&Math.max(source[p*3],source[p*3+1],source[p*3+2])<=7&&Math.abs(p%w-345)>49&&Math.floor(p/w)<575)hide[p]=255
  else hide[p]=0
 }
 return {...base,layer,hide,cloth,changed:changed.length,assist:{px,py,kind,radius}}
}
if(typeof module!=='undefined')module.exports={recover}
