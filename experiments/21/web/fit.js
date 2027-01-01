// All coordinates are 2D estimates on the reference rig.
function fit(inner,outer,type,rig){
 const {shoulder,armpit,wrist,neck,waist}=rig.landmarks
 const exposure=new Uint8Array(N),counts={side:0,neck:0,hem:0,other:0,opening:0,covered:0}, widths=[]
 const occ=new Uint8Array(outer.occ)
 let conflict=0
 for(let y=0;y<H;y++){
 let row=0
 for(let x=0;x<W;x++){
 let k=y*W+x,i=k*4+3
 if(!inner.layer[i])continue
 if(outer.layer[i]===255){occ[k]=255;counts.covered++;continue}
 if(outer.opening[k]){counts.opening++;continue}
 if(outer.layer[i]||outer.occ[k])continue
 let side=(x<Math.min(shoulder[0][0],armpit[0][0])||x>Math.max(shoulder[1][0],armpit[1][0]))&&y>=shoulder[0][1]&&y<=wrist[0][1]
 let key=side?'side':y<shoulder[0][1]?'neck':y>=waist[0][1]?'hem':'other'
 counts[key]++;exposure[k]=side?255:100;if(side)row++
 }
 if(row)widths.push([y,row])
 }
 const compatible=type==='tee'&&counts.opening>0&&counts.side===0
 return {contract:{version:'LF-v1',inner:type,outer:'open-jacket',anchors:rig.landmarks,units:'estimated 2D px',envelopes:'layer alpha',allowed:'opening; neck/hood and hem require review',counts,widths,confidence:compatible?'reference-only':'uncertain',decision:compatible?'retain approved renderer':'hold for review'},exposure,occ}
}
// V2 diagnosis retains the approved renderer, never modifies garment bytes.
function fitV2(inner,outer,type,rig){
 const r=fit(inner,outer,type,rig),cut=rig.landmarks.wrist[0][1]-22,mask=r.exposure;
 let sleeve=0,cuff=0,maxWidth=0,run=0,longest=0,left=0,right=0;
 for(let y=rig.landmarks.shoulder[0][1];y<=rig.landmarks.wrist[0][1];y++){
  let n=0;
  for(let x=0;x<W;x++)if(mask[y*W+x]===255){if(y>=cut)cuff++;else {sleeve++;n++;x<W/2?left++:right++;}}
  maxWidth=Math.max(maxWidth,n);run=n>=3?run+1:0;longest=Math.max(longest,run)
 }
 // A safety flag, not proof of fit. A few boundary pixels may be matting,
 // sustained wide protrusion outside the sleeve envelope is incompatible.
 const substantive=longest>=12&&sleeve>=100;
 return {...r,diagnosis:{version:'LF-v2',sleeve,cuff,maxWidth,longest,left,right,substantive,decision:substantive?'incompatible-sleeve-envelope':'visual-review',noPixelsChanged:true,physicalFitEstablished:false}}
}
