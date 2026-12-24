'use strict';
const $=id=>document.getElementById(id), canvas=$('figure'),ctx=canvas.getContext('2d'),buffer=document.createElement('canvas');buffer.width=W;buffer.height=H;const bc=buffer.getContext('2d');
const COLORS=['#08090a','#ededeb','#777b81','#516789'];
const BASE=[
 {id:'levis-white',name:'Levi’s White',category:'upper',meta:'ייחוס היסטורי'},
 {id:'adidas-black',name:'Adidas Black',category:'upper',meta:'ייחוס היסטורי'},
 {id:'bayern',name:'Bayern Munich',category:'upper',meta:'ייחוס היסטורי'},
 {id:'unit150',name:'יחידה 150',category:'upper',meta:'10E v3 · אושר חזותית'},
 {id:'levis505',name:'Levi’s 505',category:'lower',meta:'נכס ייחוס שמור'},
 {id:'naoki',name:'NAOKI Beige',category:'lower',meta:'נכס ייחוס שמור'},
 {id:'cargo',name:'Black Cargo',category:'lower',meta:'נכס ייחוס שמור'}
];
let s={upper:'unit150',lower:'levis505',background:COLORS[0],zoom:false},history=[],future=[],tab='upper',mem=null,cache=new Map(),catalog=[...BASE],jobData=[],favorites=[],serverState,photoBlob=null,photoURL=null,busy=false,frameKey='';
const saved=localStorage.getItem('vell11-selection');if(saved)try{Object.assign(s,JSON.parse(saved))}catch{}
const esc=x=>String(x??'');
async function api(path,opts){let r=await fetch(path,{cache:'no-store',...opts});let d=await r.json();if(!r.ok){let e=Error(d.error||('HTTP '+r.status));e.data=d;throw e}return d}
function post(path,data){return api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})}
function button(label,fn,cls=''){const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls;b.onclick=fn;return b}
function setStatus(t){$('loadError').textContent=t;$('loadError').hidden=!t}
function asset(id){return catalog.find(x=>x.id===id)}
async function loadAsset(x){
 if(cache.has(x.id))return cache.get(x.id);
 const base=x.job?'/api/job/'+x.id+'/':'/garments/'+x.id+'/';
 const load=async(n,length,expected)=>{let r=await fetch(base+n);if(!r.ok)throw Error('נכס לא זמין: '+x.name);let z=await r.arrayBuffer();
  if(expected&&crypto.subtle){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',z)),x=>x.toString(16).padStart(2,'0')).join('');if(h!==expected)throw Error('חתימת נכס שגויה')}
  let a=new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());if(a.length!==length)throw Error('מידות נכס שגויות');return a};
 const [layer,occ]=await Promise.all([load('layer.bin',4*N,x.layer_sha),load('occlusion.bin',N,x.occ_sha)]);const a={layer,occ};cache.set(x.id,a);return a;
}
function saveSelection(){try{localStorage.setItem('vell11-selection',JSON.stringify(s))}catch{}}
function apply(p,record=true){if(record){history.push({...s});if(history.length>100)history.shift();future=[]}s={...s,...p};saveSelection();render();paint()}
function paint(){
 if(!mem||!cache.has(s.upper)||!cache.has(s.lower))return;
 const key=s.upper+':'+s.lower;if(key!==frameKey){let a=cache.get(s.upper),b=cache.get(s.lower);
  const r=mix({...mem,'Ideal.png':a.layer,'teeOcc.png':a.occ,'auto.png':b.layer,'autoOcc.png':b.occ},1);
  bc.putImageData(new ImageData(r,W,H),0,0);frameKey=key;}
 const d=Math.min(2,devicePixelRatio||1),cw=Math.max(1,Math.round(canvas.clientWidth*d)),ch=Math.max(1,Math.round(canvas.clientHeight*d));
 canvas.width=cw;canvas.height=ch;ctx.clearRect(0,0,cw,ch);
 const region=s.zoom?[160,375,380,440]:[145,245,400,1070];let scale=Math.min(cw/region[2],ch/region[3])*(s.zoom?.92:.88);
 ctx.drawImage(buffer,(cw-region[2]*scale)/2-region[0]*scale,(ch-region[3]*scale)/2-region[1]*scale,W*scale,H*scale);
 $('stage').style.background=s.background;
}
async function selectItem(x){try{await loadAsset(x);apply({[x.category]:x.id})}catch(e){setStatus(e.message)}}
function render(){
 let a=asset(s.upper),b=asset(s.lower);$('selection').textContent=(a?.name||'חולצה')+' · '+(b?.name||'מכנסיים');$('zoom').textContent=s.zoom?'−':'＋';$('undo').disabled=!history.length;$('redo').disabled=!future.length;
 $('upperTab').classList.toggle('active',tab==='upper');$('lowerTab').classList.toggle('active',tab==='lower');$('favTab').classList.toggle('active',tab==='fav');
 // Pending visual review is viewable but not counted as accepted wardrobe inventory.
 let accepted=catalog.filter(x=>!x.review),upper=accepted.filter(x=>x.category==='upper').length,lower=accepted.filter(x=>x.category==='lower').length;
 $('count').textContent=accepted.length;$('upperCount').textContent=upper;$('lowerCount').textContent=lower;
 $('backgrounds').replaceChildren(...COLORS.map((c,i)=>{let z=button('',()=>apply({background:c}),s.background===c?'active':'');z.style.background=c;z.ariaLabel=['שחור','לבן','אפור','כחול'][i];return z}));
 $('items').replaceChildren();
 if(tab==='fav'){
  if(!favorites.length){let p=document.createElement('p');p.textContent='עדיין אין תלבושות שמורות.';$('items').append(p);}
  for(let f of favorites){let card=document.createElement('div');card.className='favorite-card';let open=button((asset(f.upper_id)?.name||'פריט לא זמין')+' + '+(asset(f.lower_id)?.name||'פריט לא זמין'),()=>{if(asset(f.upper_id)&&asset(f.lower_id))apply({upper:f.upper_id,lower:f.lower_id,background:f.background});else setStatus('פריט אחד מהתלבושת הוסר')});open.disabled=!asset(f.upper_id)||!asset(f.lower_id);card.append(open,button('הסר',async()=>{try{await api('/api/favorites',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:f.id})});await refresh()}catch(e){setStatus(e.message)}}));$('items').append(card)}
 }else{
  for(let x of catalog.filter(q=>q.category===tab&&!q.review)){
   let z=button('',()=>selectItem(x),'garment '+(s[tab]===x.id?'selected':'')),im=document.createElement('img');im.alt=x.name;im.src=x.job?'/api/job/'+x.id+'/photo':'/thumb/'+x.id+'.webp';let title=document.createElement('span');title.textContent=x.name;let meta=document.createElement('small');meta.textContent=x.meta;z.append(im,title,meta);$('items').append(z);
  }
  let add=button('',()=>{openUpload();$('category').value=tab},'add-card');let plus=document.createElement('b');plus.textContent='+';let label=document.createElement('span');label.textContent='פריט חדש';add.append(plus,label);$('items').append(add)
 }
 $('favorite').disabled=!!(a?.review||b?.review);
}
const states={staged:'ממתין לאישור עיבוד בשיחה',reserved:'ניסיון שמור · אסור לשגר שוב',processing:'בעיבוד',visual_review:'עבר בדיקה טכנית · ממתין לאישור חזותי',accepted:'נשמר בארון',rejected:'נפסל בבקרת איכות',uncertain:'מצב העיבוד אינו ודאי · אין ניסיון חוזר'};
function renderJobs(){
 $('jobs').replaceChildren();
 if(!jobData.length){let p=document.createElement('p');p.className='hint';p.textContent='הוסף חולצה אחת ושני זוגות מכנסיים חדשים. עדיין לא נשלחה תמונה לעיבוד.';$('jobs').append(p)}
 for(let x of jobData){let z=document.createElement('article');z.className='job';let im=document.createElement('img');im.src='/api/job/'+x.id+'/photo';im.alt=x.name;let info=document.createElement('div'),title=document.createElement('strong');title.textContent=x.name;let p=document.createElement('p');p.textContent=states[x.state]||x.state;info.append(title,p);
  if(x.state==='staged'){let v=document.createElement('p');v.textContent='קלט שמור · '+x.width+'×'+x.height+' · $0 עד אישור';info.append(v)}
  if(x.report?.quality?.issues?.length){let q=document.createElement('p');q.className='error';q.textContent='סיבת פסילה: '+x.report.quality.issues.join(', ');info.append(q)}
  if(x.state==='visual_review'){info.append(button('הצג על הדוגמן',()=>selectItem(asset(x.id))),button('אשר חזותית',async()=>{try{await post('/api/job/'+x.id+'/review',{decision:'accepted'});await refresh()}catch(e){setStatus(e.message)}}),button('פסול',async()=>{try{await post('/api/job/'+x.id+'/review',{decision:'rejected'});await refresh()}catch(e){setStatus(e.message)}}))}
  if(!['reserved','processing'].includes(x.state))info.append(button('הסר',async()=>{try{await post('/api/job/'+x.id+'/remove',{});await refresh()}catch(e){setStatus(e.message)}}));
  z.append(im,info);$('jobs').append(z)
 }
}
async function refresh(){try{serverState=await api('/api/state');jobData=serverState.jobs;favorites=serverState.favorites;
 catalog=[...BASE,...jobData.filter(j=>['accepted','visual_review'].includes(j.state)).map(j=>({...j,job:true,review:j.state==='visual_review',meta:j.state==='accepted'?'נכס עצמאי מאושר':'תצוגת בדיקה'}))];
 await Promise.all(catalog.map(loadAsset));if(!asset(s.upper))s.upper='unit150';if(!asset(s.lower))s.lower='levis505';
 $('remaining').textContent=serverState.remaining;[...$('progress').children].forEach((x,i)=>x.classList.toggle('used',i<serverState.used));
 render();renderJobs();paint();setStatus('');
}catch(e){setStatus('לא ניתן לטעון את מצב הארון מהשרת: '+e.message+'. הנכסים ההיסטוריים נשארו זמינים.');render();paint()}}
async function showRemoved(){let d=$('removedList');if(!d.hidden){d.hidden=true;return}try{let rows=await api('/api/removed');d.replaceChildren();for(let r of rows){let p=document.createElement('p');p.textContent=r.name+' ';p.append(button('שחזר',async()=>{try{await post('/api/job/'+r.id+'/restore',{});d.hidden=true;await refresh()}catch(e){setStatus(e.message)}}));d.append(p)}if(!rows.length)d.textContent='אין פריטים שהוסרו.';d.hidden=false}catch(e){setStatus(e.message)}}
function openUpload(){$('upload').showModal()}
async function choosePhoto(file){
 photoBlob=null;$('submitPhoto').disabled=true;$('formStatus').textContent='';$('photoPreview').hidden=true;$('photoPlaceholder').hidden=false;
 if(!file)return;if(file.size>30_000_000){$('formStatus').textContent='התמונה גדולה מדי. בחר תמונה עד 30MB.';return}
 try{let im=await createImageBitmap(file,{imageOrientation:'from-image'});let w=im.width,h=im.height;if(Math.min(w,h)<320){im.close();throw Error('התמונה קטנה מדי (לפחות 320 פיקסלים בכל צד)')}
  let scale=Math.min(1,1600/Math.max(w,h));if(Math.min(w,h)*scale<320){im.close();throw Error('יחס תמונה קיצוני מדי')}
  let c=document.createElement('canvas');c.width=Math.round(w*scale);c.height=Math.round(h*scale);let cc=c.getContext('2d');cc.fillStyle='#fff';cc.fillRect(0,0,c.width,c.height);cc.drawImage(im,0,0,c.width,c.height);im.close();
  const blob=q=>new Promise(res=>c.toBlob(res,'image/jpeg',q));let b=await blob(.95);if(b.size>2_000_000)b=await blob(.9);if(b.size>2_000_000)throw Error('לא ניתן לשמור את התמונה באיכות טובה מתחת ל־2MB');
  photoBlob=b;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(b);$('photoPreview').src=photoURL;$('photoPreview').hidden=false;$('photoPlaceholder').hidden=true;
  $('photoMeta').textContent=c.width+'×'+c.height+' · '+Math.round(b.size/1024)+'KB · ללא חיתוך וללא מטא־דאטה; אין זיהוי אוטומטי מהימן של סוג הגזרה מתמונה בלבד.';
  $('submitPhoto').disabled=false;
 }catch(e){$('formStatus').textContent='לא ניתן להשתמש בקובץ: '+e.message}
}
$('stageForm').onsubmit=async e=>{e.preventDefault();if(busy||!photoBlob)return;busy=true;$('submitPhoto').disabled=true;$('formStatus').textContent='שומר תמונה בארון הפרטי… אין קריאת AI.';
 try{let f=new FormData();f.set('photo',photoBlob,'garment.jpg');for(let k of ['name','category','fit','color'])f.set(k,$(k).value);let r=await api('/api/stage',{method:'POST',body:f});$('formStatus').textContent='נשמר. חזור לשיחת VELL ובקש לעבד את הפריטים לאחר אישור העלות.';photoBlob=null;await refresh();$('upload').close();$('stageForm').reset();$('photoPreview').hidden=true;$('photoPlaceholder').hidden=false}
 catch(e){$('formStatus').textContent=e.data?.duplicate?'תמונה זו כבר נשמרה. לא נוצלה קריאה נוספת.':e.message+' · ניתן לרענן ולבדוק אם התמונה נשמרה לפני שליחה חוזרת.'}finally{busy=false;$('submitPhoto').disabled=!photoBlob}};
$('openUpload').onclick=openUpload;$('closeUpload').onclick=()=>{if(!busy)$('upload').close()};$('gallery').onchange=e=>choosePhoto(e.target.files[0]);$('camera').onchange=e=>choosePhoto(e.target.files[0]);$('refresh').onclick=refresh;$('removed').onclick=showRemoved;
$('upperTab').onclick=()=>{tab='upper';render()};$('lowerTab').onclick=()=>{tab='lower';render()};$('favTab').onclick=()=>{tab='fav';render()};
$('undo').onclick=()=>{if(history.length){future.push({...s});apply(history.pop(),false)}};$('redo').onclick=()=>{if(future.length){history.push({...s});apply(future.pop(),false)}};$('zoom').onclick=()=>apply({zoom:!s.zoom});
$('random').onclick=()=>{let u=catalog.filter(x=>x.category==='upper'&&!x.review),l=catalog.filter(x=>x.category==='lower'&&!x.review);apply({upper:u[Math.floor(Math.random()*u.length)].id,lower:l[Math.floor(Math.random()*l.length)].id})};
$('favorite').onclick=async()=>{try{await post('/api/favorites',{upper:s.upper,lower:s.lower,background:s.background});await refresh();$('favorite').textContent='♥ נשמר';setTimeout(()=>$('favorite').textContent='♡ שמור',1800)}catch(e){setStatus(e.message)}};
window.addEventListener('resize',paint);window.addEventListener('online',refresh);
(async()=>{try{mem=await init();let r=await fetch('/catalog.json');let info=await r.json();for(let x of BASE)Object.assign(x,info.items[x.id]||{});await Promise.all(BASE.map(loadAsset));await refresh();$('qa').textContent=info.qa;render();paint()}catch(e){setStatus('טעינת נכסי הארון נכשלה: '+e.message)}})();
