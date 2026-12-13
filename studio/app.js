'use strict';
const $=id=>document.getElementById(id), $$=(q,root=document)=>[...root.querySelectorAll(q)], stage=$('stage'), root=document.documentElement;
const grades=[['Daylight','none','transparent'],['Soft Film','contrast(.92) saturate(.85) brightness(1.06)','linear-gradient(180deg, rgba(255,226,214,.35), rgba(180,200,220,.35))'],['Cool Studio','saturate(.9) brightness(1.06) contrast(1.04)','linear-gradient(180deg, rgba(150,190,255,.55), rgba(200,220,255,.3))'],['Blue Hour','brightness(.82) contrast(1.1) saturate(1.1)','linear-gradient(180deg, rgba(70,60,170,.75), rgba(150,90,170,.55))'],['Mono','grayscale(1) contrast(1.12) brightness(1.03)','transparent'],['Golden Hour','saturate(1.1) brightness(1.02)','linear-gradient(180deg, rgba(255,180,90,.6), rgba(255,140,80,.4))']];
const traitNames=['Curious','Bold','Calm','Witty','Romantic','Driven','Playful','Gentle','Creative','Loyal'];
const tuneConfig={Face:{sliders:{Smile:35,Jawline:50,Freckles:10},presets:['Soft','Defined','Natural','Sculpted']},Hair:{sliders:{Volume:60,Shine:70},presets:['High bun','Low bun','Long straight','Bob','Ponytail'],colors:['#14110f','#3b2a20','#6b4a35','#a07c5a','#d9c3a1']},Makeup:{sliders:{Blush:30,'Lip tint':45,Glow:55},presets:['No-makeup','Glass skin','Soft glam','Editorial'],colors:['#e8b4a8','#d98c8c','#b5525e','#8e3c4a']},Accessories:{sliders:{},presets:['Gold hoops','Silver chain','Shoulder bag','Sunglasses','Watch','Hair clip'],multi:true},Tattoos:{sliders:{Opacity:40},presets:['None','Fine line','Floral','Script','Minimal dots']},Details:{sliders:{'Skin texture':70,'Fabric detail':80,'Lighting softness':60},presets:['Studio','Natural','Cinematic']}};
const copy=x=>JSON.parse(JSON.stringify(x));
function radarValues(traits){return Array.from({length:5},(_,i)=>30+([...(traits.join('|')+'#'+i)].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,19+i*97)%65))}
function defaults(character=Characters.female){let traits=['Curious','Creative','Gentle'];return {characterId:character.id,look:0,grade:0,real:75,height:character.baseHeight,build:character.baseBuild,frame:'full',posture:'Relaxed',identity:0,name:character.identities[0][0],seed:character.seed,traits,radar:radarValues(traits),tune:Object.fromEntries(Object.entries(tuneConfig).map(([k,c])=>[k,{preset:c.multi?[]:c.presets[0],color:0,values:copy(c.sliders)}])),favorites:[],cart:[],saved:[]}}
const libraryKey='vell.studio.library',selectionKey='vell.studio.selection';
const fitParams=new URLSearchParams(location.search);
const inspecting=document.documentElement.dataset.trial==='owner'&&fitParams.get('diagnose')==='1';
let restoredWardrobe;
try{restoredWardrobe=localStorage.getItem('vell.wardrobe.character')}catch{}
let S=defaults((inspecting||restoredWardrobe==='male'||restoredWardrobe==='male-closed')?Characters.male:Characters.female),history=[copy(S)],cursor=0,tab='STYLE',side='Outfits',category='all',openGroup=null,filterStart=0,lookToken=0,randomToken=0,toastTimer,storyTimer,shuffleTimer,shuffleAngle=0,randAngle=0,randomBusy=false,saving=false,filterToken=0;
const icons={cart:'<path d="M3 4h2l2.4 11h11.8l2-8H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>',heart:'<path d="M20.8 8.6c0 4.5-8.8 9.6-8.8 9.6S3.2 13.1 3.2 8.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.8 1.9Z"/>',bag:'<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',edit:'<path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>',shuffle:'<path d="M3 6h3c5 0 5 12 10 12h5m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m3-4c1-2 2-4 4-4h4m-4-4 4 4-4 4"/>',cloud:'<path d="M6 18a4 4 0 1 1 .8-7.9 6 6 0 0 1 11.4 1.3A3.4 3.4 0 1 1 18 18Z"/>',face:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.01M16 10h.01M8 15q4 4 8 0"/>',hair:'<path d="M5 15C1 5 8 2 12 2s11 3 7 13M5 15v3m14-3v3M7 8q6 4 12 0M7 12v5m10-5v5"/>',makeup:'<path d="m8 3 5 3-3 6-5-3Z M5 9l5 3-5 9-3-2Z M17 3v6m-3-3h6"/>',body:'<circle cx="12" cy="4" r="2"/><path d="M5 8l7 2 7-2m-7 2v5m0 0-4 7m4-7 4 7"/>',shirt:'<path d="m8 3-5 3-2 5 5 2v8h12v-8l5-2-2-5-5-3q-4 5-8 0Z"/>',acc:'<path d="M12 3 3 10l9 11 9-11-9-7ZM3 10h18M8 10l4 11 4-11"/>',tattoo:'<path d="M3 21c3-6 8-10 17-17-1 8-5 14-12 15l-5 2Zm5-2 5-7"/>',details:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>',random:'<path d="M20 7a9 9 0 0 0-15-2L2 8m0-5v5h5m-3 9a9 9 0 0 0 15 2l3-3m0 5v-5h-5"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',athletic:'<path d="M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12"/>',moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',formal:'<path d="m5 3 5 4 2-2 2 2 5-4 3 18H2L5 3Zm5 4-2 5 4 9 4-9-2-5"/>',dress:'<path d="M8 3v5l-5 13h18L16 8V3m-8 5h8"/>',hoodie:'<path d="M7 8 3 11l-2 9h5l1-5v6h10v-6l1 5h5l-2-9-4-3M7 8a5 5 0 0 1 10 0l-5 5-5-5Zm5 5v5"/>',chevron:'<path d="m6 9 6 6 6-6"/>',undo:'<path d="m9 5-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2"/>',redo:'<path d="m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2"/>',pose:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><circle cx="12" cy="8" r="2"/><path d="M8 16q4-7 8 0"/>',check:'<path d="m5 12 4 4L19 6"/>'};
const ic=n=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${icons[n]||''}</svg>`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const character=()=>Characters.get(S.characterId);
const asset=(index,width,model=character())=>Characters.url(model,index,width);
const lookKey=(index,model=character())=>model.id+':'+index;
const pieceKey=piece=>character().id+':'+piece.join('|');
$('bg').style.backgroundImage=`url("${Characters.background(2400)}")`;
function normalizeSnapshot(snapshot){
  const model=Characters.get(snapshot.characterId);
  const state={...defaults(model),...copy(snapshot),characterId:model.id};
  if(!Number.isInteger(state.look)||!model.looks[state.look])state.look=0;
  state.height=Math.min(Body.max,Math.max(Body.min,Number(state.height)||model.baseHeight));
  if(!model.identities[state.identity])state.identity=0;
  state.build=Body.normalizeBuild(state.build,model.baseBuild);
  state.favorites=state.favorites.map(key=>typeof key==='number'?'female:'+key:key);
  state.cart=state.cart.map(key=>key.includes(':')?key:'female:'+key);
  return state;
}
function pickCharacter(id){
  if(Wardrobe.busy()){Wardrobe.afterScan(()=>pickCharacter(id));return;}
  const model=Characters.get(id);
  if(model.id===S.characterId)return;
  applySnapshot({...defaults(model),grade:S.grade,real:S.real,frame:S.frame,
    favorites:S.favorites,cart:S.cart,saved:S.saved});
  commit();
}
const mobile=matchMedia('(max-width:760px), (max-height:550px) and (pointer:coarse)');
function size(){
  root.style.setProperty('--s',Math.min(innerWidth/1600,innerHeight/900));
  root.style.setProperty('--mobile-model',Math.max(.12,Math.min((innerHeight-190)/750,innerWidth/445)));
  indicators();
}
function openSheet(sheet){
  stage.dataset.sheet=sheet;
  $$('#mobileTools button').forEach(button=>button.setAttribute('aria-expanded',String(button.dataset.sheet===sheet)));
  indicators();
}
function loadLibrary(){
  if(GarmentEngine.studio)return [];
  try{
    const saved=JSON.parse(localStorage.getItem(libraryKey)||'[]');
    if(Array.isArray(saved))return saved.filter(item=>item && typeof item==='object');
  }catch(error){console.warn('VELL library could not be read',error)}
  return [];
}
function persistLibrary(){
  if(GarmentEngine.studio)return;
  try{localStorage.setItem(libraryKey,JSON.stringify(S.saved))}
  catch(error){console.warn('VELL library could not persist',error);toast('Library available for this session only')}
}
let swipe;
function bindMobile(){
  $$('#mobileTools button').forEach(button=>button.onclick=()=>{
    openSheet(stage.dataset.sheet===button.dataset.sheet?'':button.dataset.sheet);
  });
  stage.addEventListener('pointerdown',event=>{
    if(mobile.matches&&event.pointerType==='touch'&&
      !event.target.closest('button,.glass,input,[contenteditable=true]')){
      swipe={id:event.pointerId,x:event.clientX,y:event.clientY};
      stage.setPointerCapture(event.pointerId);
    }
  });
  stage.addEventListener('pointerup',event=>{
    if(swipe?.id!==event.pointerId)return;
    const dx=event.clientX-swipe.x,dy=event.clientY-swipe.y;
    swipe=null;
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3)stepLook(dx<0?1:-1);
  });
  stage.addEventListener('pointercancel',()=>{swipe=null});
}addEventListener('resize',size);addEventListener('pointermove',e=>{let x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;root.style.setProperty('--bx',`${-x*22}px`);root.style.setProperty('--by',`${-y*12}px`);root.style.setProperty('--mx',`${x*10}px`)});
function toast(msg){$('toastText').textContent=msg;$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),1800)}
function commit(){if(JSON.stringify(history[cursor])===JSON.stringify(S))return;history=history.slice(0,cursor+1);history.push(copy(S));cursor=history.length-1;historyButtons();persistLibrary()}
function historyButtons(){$('undo').disabled=cursor===0;$('redo').disabled=cursor===history.length-1}
function travelHistory(d){let next=cursor+d;if(next<0||next>=history.length)return;cursor=next;applySnapshot(history[cursor]);historyButtons();persistLibrary()}
function applySnapshot(snapshot,{persist=true}={}){
  if(Wardrobe.busy()){Wardrobe.afterScan(()=>applySnapshot(snapshot,{persist}));return;}
  const previous=S.characterId;
  S=normalizeSnapshot(snapshot);
  S.activeSource=S.activeSource||'catalog';
  clearInterval(shuffleTimer);
  cancelRandomize();
  openGroup=null;
  if(previous!==S.characterId){
    renderGrid();
    filterCategory('all');
    Wardrobe.setCharacter(character().id,character().label);
  }
  renderAll();
  if(S.activeSource==='wardrobe'&&hasWardrobeOutfit(S.wardrobeSnapshot))Wardrobe.restore(S.wardrobeSnapshot,{persist}).catch(error=>toast(error.message));
  else{
    S.activeSource='catalog';
    const selection=currentSelection();
    showLook(S.look).then(shown=>{if(shown&&persist)OutfitController.persist(selection)});
  }
  if(tab==='STORY')typeStory();
}
function rescan(){if($('figs').lastElementChild?.classList.contains('in'))return;startScan()}
function startScan(){let el=$('scan');el.classList.remove('go');void el.offsetWidth;el.classList.add('go')}
function fig(index,model){
  const el=document.createElement('div');
  const src=`url("${asset(index,1000,model)}")`;
  el.className='fig';
  el.style.backgroundImage=src;
  el.style.setProperty('--asset',src);
  el.dataset.key=lookKey(index,model);
  return el;
}
function hasWardrobeOutfit(outfit){return Boolean(outfit?.topId||outfit?.bottomId||outfit?.trousers)}
function currentSelection(){return {source:S.activeSource||'catalog',characterId:S.characterId,look:S.look}}
const OutfitController={
  requestedOutfit:null,displayedOutfit:null,persistedOutfit:null,
  writes:Promise.resolve(),
  persist(selection,outfit){
    if(inspecting||document.documentElement.dataset.trial==='signin')return;
    const saved={...selection,build:S.build,height:S.height};
    if(!GarmentEngine.studio){
      try{localStorage.setItem(selectionKey,JSON.stringify(saved))}catch{}
      this.persistedOutfit=saved;
      return;
    }
    this.writes=this.writes.catch(()=>{}).then(async()=>{
      await GarmentEngine.studio({...outfit,selection:saved});
      this.persistedOutfit=saved;
    });
    this.writes.catch(error=>toast(error.message));
    return this.writes;
  }
};
let wipeInProgress=Promise.resolve();
async function showLook(index,proposal,onCatalogReady){
  if(!proposal&&Wardrobe.busy())return false;
  const model=character(), token=++lookToken;
  try {
    const started=performance.now();
    let composition;
    const source=onCatalogReady?'catalog':proposal?'wardrobe':S.activeSource||'catalog';
    const selection={source,characterId:model.id,look:index};
    OutfitController.requestedOutfit=selection;
    if(proposal?.previewBlob){
      composition={key:'scan-preview:'+token,blob:proposal.previewBlob};
      selection.wardrobeOutfit={name:proposal.name,trousers:proposal.trousers};
      if(proposal.experimentalFit)selection.experimentalFit=true;
    }else if(model.id==='male'&&source==='wardrobe'){
      const {items,outfit}=proposal||await GarmentEngine.read(model.id);

      const item=items.find(item=>item.id===outfit.topId&&item.category==='tops'&&GarmentEngine.wearable(item,model.id));
      const bottomItem=items.find(item=>item.id===outfit.bottomId&&item.category==='bottoms'&&GarmentEngine.wearable(item,model.id));
      if(outfit.bottomId&&!bottomItem)throw Error('The saved trousers are unavailable');
      selection.wardrobeOutfit={topId:item?.id||null,bottomId:bottomItem?.id||null,trousers:outfit.trousers||'denim',
        version:item?.updatedAt,rig:item?.compiled?.rig,name:item?.name,bottomVersion:bottomItem?.updatedAt,bottomName:bottomItem?.name};
      if(item||bottomItem||outfit.trousers){
        const bottom=outfit.trousers||'denim';
        const cacheKey=trousers=>JSON.stringify([item?.account||bottomItem?.account||'local',model.id,item?.compiled?.rig||'base',
          item?.id,item?.compiled?.storageGeneration||item?.updatedAt,
          bottomItem?.id,bottomItem?.compiled?.storageGeneration||bottomItem?.updatedAt,trousers,DirectFit.version]);
        const key='wardrobe:'+cacheKey(bottom);
        if(token!==lookToken)return;
        if(!proposal&&$('figs').lastElementChild?.dataset.key===key){await wipeInProgress;return token===lookToken&&$('figs').lastElementChild?.dataset.key===key}
        Wardrobe.trace('Loading wearable layer');
        const load=()=>item&&GarmentEngine.layer?GarmentEngine.layer(item):Promise.resolve(item?.compiled);
        const loadBottom=bottomItem?()=>GarmentEngine.layer?GarmentEngine.layer(bottomItem):Promise.resolve(bottomItem.compiled):undefined;
        Wardrobe.trace('Composing '+(bottomItem?.name||bottom));
        const verified=proposal?.verified;
        if(!item?.compiled?.garmentOnly&&verified?.trousers===bottom){
          const sameLayers=Object.hasOwn(verified,'bottomId')
            ?verified.topId===(item?.id||null)&&verified.bottomId===(bottomItem?.id||null):!bottomItem;
          if(sameLayers)GarmentCompiler.remember(cacheKey(bottom),verified.blob);
        }
        composition={key,id:item?.id,blob:await GarmentCompiler.composite(cacheKey(bottom),load,bottom,loadBottom)};
      }
    }
    if(!composition)await Characters.decode(model,index);
    await wipeInProgress;
    if(token!==lookToken)return;
    const key=composition?.key||lookKey(index,model);
    if(!proposal&&$('figs').lastElementChild?.dataset.key===key){onCatalogReady?.(selection);return true;}
    const incoming=fig(index,model);
    if(composition){
      const url=URL.createObjectURL(composition.blob);
      incoming.dataset.blob=url;
      const decodeStart=performance.now();
      const visible=new Image();visible.alt='Current outfit';visible.src=url;
      Wardrobe.trace('Decoding composed PNG');
      try{await visible.decode()}catch(error){URL.revokeObjectURL(url);throw error}
      GarmentCompiler.mark('display decode',decodeStart);
      await wipeInProgress;
      if(token!==lookToken){URL.revokeObjectURL(url);return false;}
      Wardrobe.composite(composition.blob);
      Object.assign(visible.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',objectPosition:'center bottom'});
      incoming.append(visible);
      incoming.dataset.key=key;
      incoming.dataset.wornId=composition.id||'';
      incoming.dataset.outfit=composition.key;
      incoming.style.backgroundImage='none';
      incoming.style.setProperty('--asset','url("'+url+'")');
    }
    GarmentCompiler.mark('render to scan',started);
    Wardrobe.trace('Scanning on stage');
    installFigure(incoming);
    onCatalogReady?.(selection);
    await wipeInProgress;
    const shown=token===lookToken&&incoming===$('figs').lastElementChild;
    if(shown){OutfitController.displayedOutfit=selection;renderLookUI();}
    return shown;
  } catch(error){
    if(token===lookToken){
      console.warn('VELL asset unavailable:',lookKey(index,model),error);
      Wardrobe.trace('Render failed · '+error.message,!onCatalogReady);
      toast(onCatalogReady?'Look could not load. Select it to retry.':'Render failed · '+error.message);
      if(proposal)throw error;
    }
    return;
  }

}
function installFigure(incoming){
  const host=$('figs'),outgoing=host.lastElementChild;
  incoming.classList.add('in');
  outgoing?.classList.add('outgoing');
  host.append(incoming);
  startScan();
  wipeInProgress=new Promise(resolve=>{
    function finish(){
      clearTimeout(timer);
      incoming.removeEventListener('animationend',onEnd);
      outgoing?.remove();
      if(outgoing?.dataset.blob)URL.revokeObjectURL(outgoing.dataset.blob);
      incoming.classList.remove('in');
      resolve();
    }
    function onEnd(event){if(event.animationName==='wipe')finish()}
    const timer=setTimeout(finish,1250);
    incoming.addEventListener('animationend',onEnd);
  });
}
function pickLook(i,save=true){
  if(Wardrobe.busy()){Wardrobe.afterScan(()=>pickLook(i,save));return;}
  if(!character().looks[i])return;
  showLook(i,null,selection=>{
    OutfitController.displayedOutfit=selection;
    S.activeSource='catalog';S.look=i;openGroup=null;
    renderLookUI();
    OutfitController.persist(selection);
    if(save)commit();
  });
}
function faceCrop(el,px){
  const {width,height,x,y,size}=character().face;
  const ratio=px/size;
  el.style.backgroundImage=`url("${asset(S.look,1000)}")`;
  el.style.backgroundSize=`${width*ratio}px ${height*ratio}px`;
  el.style.backgroundPosition=`${-x*ratio}px ${-y*ratio}px`;
}
function renderLookUI(){markLooks();faceCrop($('avatar'),98);renderFilters();renderAccordion();renderHotspots();renderBadges()}
function markLooks(){$$('.look').forEach((b,i)=>{const selected=OutfitController.displayedOutfit?.source!=='wardrobe'&&i===S.look;b.classList.toggle('on',selected);b.classList.toggle('fav',S.favorites.includes(lookKey(i)));b.setAttribute('aria-pressed',String(selected))})}
function fav(i){const key=lookKey(i);let at=S.favorites.indexOf(key);if(at>=0)S.favorites.splice(at,1);else S.favorites.push(key);markLooks();renderBadges();commit()}
function badge(id,n){let el=$(id);if(el.textContent!==String(n)){el.textContent=n;el.classList.remove('bump');void el.offsetWidth;if(n)el.classList.add('bump')}el.classList.toggle('on',n>0)}
function renderBadges(){badge('cartBadge',S.cart.length);badge('heartBadge',S.favorites.length);badge('bagBadge',S.saved.length);$('heartBtn').classList.toggle('liked',S.favorites.includes(lookKey(S.look)))}
function renderAccordion(){
if(OutfitController.displayedOutfit?.source==='wardrobe'){
  const outfit=OutfitController.displayedOutfit.wardrobeOutfit;
  $('accordion').textContent=[outfit?.name,outfit?.bottomName||GarmentCompiler.bottoms[outfit?.trousers]].filter(Boolean).join(' · ');
  return;
}
let pieces=character().looks[S.look][3];$('accordion').innerHTML=character().groups.map(([key,label])=>{let arr=pieces[key]||[];return `<div class="accRow ${openGroup===key?'open':''}" data-group="${key}"><button class="accHead" aria-expanded="${openGroup===key}"><span>${label}<small>· ${arr.length}</small></span>${ic('chevron')}</button><div class="accBody"><div class="accClip">${arr.length?arr.map(([name,col,price],j)=>{let id=pieceKey([name,col,price]),on=S.cart.includes(id);return `<div class="piece"><div class="desc">${esc(name)}<small>${esc(col)}</small></div><span>$${price}</span><button class="round ${on?'inCart':''}" data-piece="${j}" aria-label="${on?'Remove':'Add'} ${esc(name)}">${on?'✓':'+'}</button></div>`}).join(''):'<div class="empty">Nothing in this look</div>'}</div></div></div>`}).join('');$$('.accRow').forEach(row=>{let key=row.dataset.group;row.querySelector('.accHead').onclick=()=>toggleGroup(key);$$('[data-piece]',row).forEach(b=>b.onclick=()=>{let p=pieces[key][+b.dataset.piece],id=pieceKey(p),at=S.cart.indexOf(id);if(at>=0){S.cart.splice(at,1);toast('Removed from cart')}else{S.cart.push(id);toast('Added to cart')}b.classList.toggle('inCart',at<0);b.textContent=at<0?'✓':'+';b.setAttribute('aria-label',`${at<0?'Remove':'Add'} ${p[0]}`);renderBadges();commit()})})}
function toggleGroup(key,force=false){openGroup=force?key:openGroup===key?null:key;$$('.accRow').forEach(row=>{let on=row.dataset.group===openGroup;row.classList.toggle('open',on);row.querySelector('.accHead').setAttribute('aria-expanded',String(on));if(on&&force)setTimeout(()=>row.scrollIntoView({block:'nearest',behavior:'smooth'}),410)})}
function renderHotspots(){if(OutfitController.displayedOutfit?.source==='wardrobe'){$('hotspots').replaceChildren();return}let pieces=character().looks[S.look][3];$('hotspots').innerHTML=character().groups.filter(([k])=>pieces[k]?.length).map(([k,l,x,y])=>{let [n,c,p]=pieces[k][0];return `<button class="spot" data-group="${k}" style="left:${x}%;top:${y}%" aria-label="${esc(n)}"><span class="tip"><b>${esc(n)}</b> · ${esc(c)} · $${p}</span></button>`}).join('');$$('.spot').forEach(b=>b.onclick=()=>{switchTab('STYLE');switchSide('Outfits');Wardrobe.showLooks();if(mobile.matches)openSheet('edit');toggleGroup(b.dataset.group,true)})}
function renderIdentity(){let data=character().identities[S.identity];$('name').textContent=S.name;$('age').textContent=data[1];$('city').textContent=data[2]+', KR';$('temp').textContent=data[3]+'°C';$('dnaRows').innerHTML=[['Seed',S.seed],['Heritage','Korean'],['Age',data[1]],['Eye colour','Dark brown'],['Hair',character().hair]].map(([k,v])=>`<div><span>${k}</span><span>${esc(v)}</span></div>`).join('')}
function shuffleIdentity(scan=false){clearInterval(shuffleTimer);S.identity=(S.identity+1)%character().identities.length;let k=S.identity;S.name=character().identities[k][0];S.seed=`VL-0${400+k*37}-KR`;shuffleAngle+=180;$('shuffle').style.transform=`rotate(${shuffleAngle}deg)`;renderIdentity();let f=0,target=S.name;shuffleTimer=setInterval(()=>{f++;$('name').textContent=f>=14?target:[...target].map((c,i)=>c===' '||c==='-'||i<Math.floor(f*target.length/14)?c:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.random()*26|0]).join('');if(f>=14)clearInterval(shuffleTimer)},32);if(scan)rescan();commit()}
function editName(){let el=$('name');if(el.isContentEditable){el.contentEditable='false';S.name=el.textContent.trim()||S.name;el.textContent=S.name;commit();toast('Name updated')}else{clearInterval(shuffleTimer);el.textContent=S.name;el.contentEditable='true';el.focus();let range=document.createRange();range.selectNodeContents(el);let sel=getSelection();sel.removeAllRanges();sel.addRange(range)}}
const tabs=['DNA','BODY','STYLE','PERSONALITY','STORY'], sides=[['Face','face'],['Hair','hair'],['Makeup','makeup'],['Body','body'],['Outfits','shirt'],['Accessories','acc'],['Tattoos','tattoo'],['Details','details']],cats=[['All','grid'],['Everyday','shirt'],['Athletic','athletic'],['Sleep','moon'],['Formal','formal'],['Party','dress'],['Street','hoodie']];
function indicators(){let tb=$$('#tabs button').find(b=>b.dataset.tab===tab);if(tb){$('tabInd').style.left=tb.offsetLeft+'px';$('tabInd').style.width=tb.offsetWidth+'px'}let sb=$$('#side button').find(b=>b.dataset.side===side);if(sb)$('sideInd').style.top=sb.offsetTop+'px'}
function currentView(){return tab==='STYLE'?(side==='Outfits'?'Outfits':side==='Body'?'Body':'Tune'):tab[0]+tab.slice(1).toLowerCase()}
function updateViews(){let v=currentView();if(v==='Dna')v='DNA';$$('.view').forEach(el=>el.classList.toggle('on',el.id==='v'+v));$$('#tabs button').forEach(b=>{let on=b.dataset.tab===tab;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});$$('#side button').forEach(b=>b.classList.toggle('on',b.dataset.side===side));stage.classList.toggle('other',tab!=='STYLE');if(v==='Tune')renderTune();if(v==='Body')renderBody();if(v==='Personality')renderPersonality();if(v==='Story')typeStory();else clearInterval(storyTimer);indicators()}
function switchTab(t){tab=t;updateViews()}
function switchSide(s){side=s;updateViews()}
function filterCategory(c){category=c;let token=++filterToken;$$('.cat').forEach(b=>b.classList.toggle('on',b.dataset.cat===c));let cards=$$('.look'),matches=cards.filter((b,i)=>c==='all'||character().looks[i][1]===c);$('lookCount').textContent=`${matches.length} ${matches.length===1?'look':'looks'}`;cards.forEach(b=>{b.classList.remove('enter');if(!matches.includes(b))b.classList.add('out')});setTimeout(()=>{if(token!==filterToken)return;cards.forEach(b=>{if(!matches.includes(b))b.style.display='none'});matches.forEach((b,j)=>{b.style.display='';b.classList.remove('out');b.style.animationDelay=j*45+'ms';void b.offsetWidth;b.classList.add('enter')})},300)}
function rangePaint(el){el.style.setProperty('--p',((+el.value-+el.min)/(+el.max-+el.min)*100)+'%')}
function slider(label,value,min=0,max=100,onInput,onCommit){let box=document.createElement('div');box.className='slider';let id='r'+Math.random().toString(36).slice(2);box.innerHTML=`<label for="${id}">${esc(label)}<b>${value}</b></label><input class="range" id="${id}" type="range" min="${min}" max="${max}" value="${value}">`;let el=box.querySelector('input');rangePaint(el);el.oninput=()=>{rangePaint(el);box.querySelector('b').textContent=el.value;onInput(+el.value)};el.onchange=()=>onCommit?.(+el.value);return box}
function options(values,active,handler){let div=document.createElement('div');div.className='opts';values.forEach(v=>{let b=document.createElement('button');b.className='opt'+((Array.isArray(active)?active.includes(v):active===v)?' on':'');b.textContent=v;b.setAttribute('aria-pressed',String(b.classList.contains('on')));b.onclick=()=>handler(v);div.append(b)});return div}
function renderTune(){let config=tuneConfig[side],state=S.tune[side];if(!config)return;let host=$('vTune');host.innerHTML=`<h3>${side.toUpperCase()} <small>changes re-render the model</small></h3>`;if(config.colors){let sw=document.createElement('div');sw.className='swatches';config.colors.forEach((color,j)=>{let b=document.createElement('button');b.className='swatch'+(j===state.color?' on':'');b.style.background=color;b.setAttribute('aria-label',color);b.onclick=()=>{state.color=j;renderTune();rescan();commit()};sw.append(b)});host.append(sw)}if(config.multi){let l=document.createElement('div');l.className='sectionLabel';l.textContent='Add items';host.append(l)}host.append(options(config.presets,state.preset,v=>{if(config.multi){let i=state.preset.indexOf(v);if(i>=0)state.preset.splice(i,1);else state.preset.push(v)}else state.preset=v;renderTune();rescan();toast(`${side}: ${v}`);commit()}));Object.entries(state.values).forEach(([k,v])=>host.append(slider(k,v,0,100,n=>state.values[k]=n,()=>{rescan();commit()})))}
const frames=['full','mid','portrait'],frameLabels=['Full body','Mid shot','Portrait'];
function renderFrame(){$('modelWrap').className=S.frame;$('pose').innerHTML=ic('pose')+({full:'Full',mid:'Mid',portrait:'Portrait'}[S.frame])}
function setFrame(v){S.frame=v;renderFrame();renderBody();commit()}
function applyBody(){
  const {height,width}=Body.scale(S,character());
  root.style.setProperty('--height',height);
  root.style.setProperty('--build',width);
}
function commitBody(){
  commit();
  OutfitController.persist(currentSelection());
}
function renderBody(){
  const model=character();
  const host=$('bodyControls');
  const characterSelector=options(['Female','Male'],model.label,label=>pickCharacter(label.toLowerCase()));
  characterSelector.setAttribute('role','group');
  characterSelector.setAttribute('aria-label','Character');
  const male=characterSelector.lastElementChild;
  male.disabled=!Characters.available(Characters.male);
  if(male.disabled)male.title='Male asset pack awaiting verification';

  const height=slider('Height (cm)',S.height,Body.min,Body.max,value=>{
    S.height=value;
    applyBody();
  },commitBody);
  const build=options(Body.builds,S.build,value=>{
    S.build=value;
    applyBody();
    renderBody();
    commitBody();
  });
  const posture=options(['Relaxed','Confident','Editorial'],S.posture,value=>{
    S.posture=value;
    renderBody();
    rescan();
    commit();
  });
  const framing=options(frameLabels,frameLabels[frames.indexOf(S.frame)],value=>{
    setFrame(frames[frameLabels.indexOf(value)]);
  });
  function label(text){
    const element=document.createElement('div');
    element.className='sectionLabel';
    element.textContent=text;
    return element;
  }
  host.replaceChildren(label('Character'),characterSelector,height,
    label('Build preview'),build,label('Posture'),posture,label('Framing'),framing);
}
let helixT=0;function helix(){let svg=$('helix');if(tab==='DNA'){let a=[],b=[],lines=[],dots=[];for(let i=0;i<26;i++){let x=12+i*11,s=Math.sin(i*.42+helixT),depth=(Math.cos(i*.42+helixT)+1)/2,y1=60+s*38,y2=60-s*38;a.push(`${x},${y1}`);b.push(`${x},${y2}`);lines.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="white" opacity="${.15+depth*.25}"/>`);dots.push(`<circle cx="${x}" cy="${y1}" r="${2+depth*2.4}" fill="white" opacity="${.4+depth*.6}"/><circle cx="${x}" cy="${y2}" r="${2+(1-depth)*2.4}" fill="white" opacity="${.4+(1-depth)*.6}"/>`)}svg.innerHTML=lines.join('')+`<polyline points="${a.join(' ')}" fill="none" stroke="white" opacity=".35"/><polyline points="${b.join(' ')}" fill="none" stroke="white" opacity=".35"/>`+dots.join('');helixT+=.03}requestAnimationFrame(helix)}
function drawRadar(){let axes=['Openness','Energy','Warmth','Focus','Humour'],point=(i,r)=>[125+Math.sin(i*2*Math.PI/5)*r,103-Math.cos(i*2*Math.PI/5)*r],poly=r=>axes.map((_,i)=>point(i,r).join(',')).join(' ');$('radar').innerHTML=[.25,.5,.75,1].map(r=>`<polygon points="${poly(78*r)}" fill="none" stroke="rgba(255,255,255,.28)"/>`).join('')+axes.map((name,i)=>{let [x,y]=point(i,78),[tx,ty]=point(i,95);return `<line x1="125" y1="103" x2="${x}" y2="${y}" stroke="rgba(255,255,255,.28)"/><text x="${tx}" y="${ty+4}" font-size="11" fill="white" text-anchor="${i===1||i===2?'start':i===3||i===4?'end':'middle'}">${name}</text>`}).join('')+`<polygon points="${S.radar.map((v,i)=>point(i,78*v/100).join(',')).join(' ')}" fill="rgba(255,255,255,.28)" stroke="white" stroke-width="1.5"/>`}
function renderPersonality(){let opts=options(traitNames,S.traits,v=>{let i=S.traits.indexOf(v);if(i>=0)S.traits.splice(i,1);else{S.traits.push(v);if(S.traits.length>3)S.traits.shift()}S.radar=radarValues(S.traits);renderPersonality();commit()});$('traitOpts').replaceChildren(...opts.children);drawRadar();$('radarSliders').replaceChildren(...['Openness','Energy'].map((k,i)=>slider(k,S.radar[i],0,100,v=>{S.radar[i]=v;drawRadar()},commit)))}
function typeStory(){clearInterval(storyTimer);let t=S.traits.map(x=>x.toLowerCase()),name=S.name,city=character().identities[S.identity][2],[possessive,subject,object]=character().pronouns;let str=`${name} is ${S.height} cm of ${t[0]||'curious'} energy from ${city}. Mornings start with a long walk along the river in ${possessive} ${character().looks[S.look][0].toLowerCase()} look; friends call ${object} ${t[1]||'creative'} and a little ${t[2]||'gentle'}. ${subject[0].toUpperCase()+subject.slice(1)} collects film cameras, keeps a sketchbook of strangers' outfits, and is saving for a studio of ${possessive} own.`;let i=0;$('bio').textContent='';storyTimer=setInterval(()=>{$('bio').textContent=str.slice(0,i+=2);if(i>=str.length)clearInterval(storyTimer)},22)}
function applyReal(){let v=S.real,k=Math.max(0,(80-v)/80);root.style.setProperty('--real',`saturate(${1+k*.9}) contrast(${1+k*.25}) blur(${k*1.4}px) brightness(${1+k*.05})`);root.style.setProperty('--bg-real',`blur(${k*5}px) saturate(${1+k*.5})`);$('realRange').value=v;rangePaint($('realRange'));$('realVal').textContent=v+'%'}
function applyGrade(){let [,filter,tint]=grades[S.grade];$('grade').style.filter=filter;$('tint').style.background=tint;root.style.setProperty('--grade',filter);root.style.setProperty('--tint',tint)}
function setGrade(i){if(S.grade===i){$('dropdown').classList.remove('open');return}S.grade=i;applyGrade();renderFilters();$('dropdown').classList.remove('open');commit()}
function renderFilters(){$('filterBtn').innerHTML=`${grades[S.grade][0]}${ic('chevron')}`;$('filterMenu').innerHTML=grades.map(([n],i)=>`<button class="${i===S.grade?'on':''}" data-grade="${i}">${n}</button>`).join('');$$('#filterMenu button').forEach(b=>b.onclick=()=>setGrade(+b.dataset.grade));$('thumbs').replaceChildren();for(let j=0;j<5;j++){let i=(filterStart+j)%grades.length,[n,f,t]=grades[i],b=document.createElement('button');b.className='thumb'+(i===S.grade?' on':'');b.title=n;b.setAttribute('aria-label',n);b.innerHTML='<span class="crop"></span><i></i>';let crop=b.querySelector('.crop');faceCrop(crop,64);crop.style.filter=f;b.querySelector('i').style.background=t;b.onclick=()=>setGrade(i);$('thumbs').append(b)}}
function renderSaved(){
  const host=$('savedRow');
  $('savedCount').textContent=S.saved.length+' saved';
  host.replaceChildren();
  if(!S.saved.length){
    const empty=document.createElement('p');
    empty.textContent='Save a look to start your library.';
    host.append(empty);
    return;
  }
  for(const saved of S.saved){
    const model=Characters.get(saved.characterId),look=model.looks[saved.look]||model.looks[0];
    const button=document.createElement('button');
    const thumbnail=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(saved.thumbnail||'')?saved.thumbnail:model.asset(look[2],360);
    button.className='savedCard';
    button.style.backgroundImage=`url("${thumbnail}")`;
    button.style.filter=grades[saved.grade][1];
    button.title=saved.activeSource==='wardrobe'?'Personal outfit':look[0];
    button.setAttribute('aria-label',`Load ${look[0]}`);
    button.onclick=()=>loadSavedLook(saved,model,button).catch(error=>toast(error.message));
    host.append(button);
  }
}
async function loadSavedLook(saved,model,button){
  const snapshot=saved.wardrobeSnapshot;
  if(snapshot?.topId||snapshot?.bottomId){
    const {items}=await GarmentEngine.read(model.id);
    const missing=[[snapshot.topId,snapshot.version],[snapshot.bottomId,snapshot.bottomVersion]].some(([id,version])=>
      id&&!items.some(item=>item.id===id&&(!version||item.updatedAt===version)));
    if(missing){
      button.title='Missing garment';
      toast('Missing garment · choose a replacement and save a new look');
      return;
    }
  }
  const {saved:library,cart,favorites}=S;
  applySnapshot({...saved,saved:library,cart,favorites});
  commit();
  $('lib').classList.remove('open');
}
async function saveLook(){if(OutfitController.displayedOutfit?.experimentalFit){toast('This experimental fit is preview only');return}if(saving||Wardrobe.busy())return;if($('lib').classList.contains('open')){$('lib').classList.remove('open');return}saving=true;$('lib').classList.add('open');let snap=copy(S);delete snap.saved;delete snap.cart;delete snap.favorites;
const shown=$('figs').lastElementChild?.querySelector('img');
if(shown?.naturalWidth&&snap.activeSource==='wardrobe'){
  const thumb=document.createElement('canvas');thumb.width=128;thumb.height=192;
  thumb.getContext('2d').drawImage(shown,0,0,128,192);
  snap.thumbnail=thumb.toDataURL('image/jpeg',.68);
  snap.wardrobeSnapshot=OutfitController.displayedOutfit?.wardrobeOutfit||snap.wardrobeSnapshot;
}
let btn=$('saveBtn');btn.classList.remove('shine');void btn.offsetWidth;btn.classList.add('shine');let flyer=document.createElement('div');flyer.className='flyer';let model=$('modelWrap').getBoundingClientRect(),sr=stage.getBoundingClientRect(),sc=mobile.matches?1:sr.width/1600;Object.assign(flyer.style,{left:(model.left-sr.left)/sc+model.width/sc*.25+'px',top:(model.top-sr.top)/sc+'px',width:model.width/sc*.5+'px',height:model.height/sc+'px',backgroundImage:$('figs').lastElementChild?.style.getPropertyValue('--asset')||`url("${asset(snap.look,1000)}")`,filter:grades[snap.grade][1]});stage.append(flyer);let row=$('savedRow');const bounds=row.getBoundingClientRect();const rowX=(bounds.left-sr.left)/sc,rowY=(bounds.top-sr.top)/sc;let slotX=rowX+Math.min(S.saved.length,Math.max(0,Math.floor(bounds.width/sc/82)-1))*82;requestAnimationFrame(()=>requestAnimationFrame(()=>Object.assign(flyer.style,{left:slotX+'px',top:rowY+'px',width:'72px',height:'104px'})));setTimeout(async()=>{flyer.remove();
  try{
    const library=GarmentEngine.appendLook&&document.documentElement.dataset.trial!=='signin'
      ?await GarmentEngine.appendLook({...snap,savedLookId:crypto.randomUUID()}):[...S.saved,snap];
    S.saved=library;renderSaved();renderBadges();row.scrollLeft=row.scrollWidth;commit();toast('Saved to library');
  }catch(error){toast(error.message)}finally{saving=false}
},860)}
function cancelRandomize(){
  if(!randomBusy)return;
  ++randomToken;
  randomBusy=false;
  $('rand').disabled=false;
  $$('.look').forEach(button=>button.classList.remove('roulette'));
}
function randomize(){if(randomBusy||character().looks.length<2)return;const token=++randomToken;randomBusy=true;$('rand').disabled=true;randAngle+=360;$('rand').querySelector('svg').style.transform=`rotate(${randAngle}deg)`;let pool=$$('.look').filter((b,i)=>category==='all'||character().looks[i][1]===category).map(b=>+b.dataset.look);let candidates=pool.filter(i=>i!==S.look);if(!candidates.length)candidates=character().looks.map((_,i)=>i).filter(i=>i!==S.look);let target=candidates[Math.random()*candidates.length|0],step=0;function spin(){if(token!==randomToken)return;$$('.look').forEach(b=>b.classList.remove('roulette'));if(step>=12){if(!pool.includes(target))filterCategory('all');S.grade=Math.random()*4|0;S.real=55+(Math.random()*45|0);applyGrade();applyReal();pickLook(target);randomBusy=false;$('rand').disabled=false;return}let i=step===11?target:(pool.length?pool[step%pool.length]:target);$$('.look')[i]?.classList.add('roulette');setTimeout(spin,50+step++*8)}spin()}
function renderAll(){renderIdentity();renderLookUI();applyBody();applyReal();applyGrade();renderFrame();renderBody();renderPersonality();if(currentView()==='Tune')renderTune();renderSaved();historyButtons()}
function renderGrid(){
  $('grid').replaceChildren();
  character().looks.forEach(([name,,file],i)=>{
    const button=document.createElement('button');
    button.className='look';
    button.dataset.look=i;
    button.setAttribute('aria-label',name);
    button.innerHTML=`<span class="im"></span><span class="lookTag">${esc(name)}</span><span class="favmark">${ic('heart')}</span>`;
    button.querySelector('.im').style.backgroundImage=`url("${character().asset(file,360)}")`;
    button.onclick=()=>{cancelRandomize();pickLook(i)};
    button.ondblclick=()=>fav(i);
    $('grid').append(button);
  });
}
function stepLook(direction){
  cancelRandomize();
  const count=character().looks.length;
  pickLook((S.look+count+direction)%count);
}
function init(){Wardrobe.init(character().id,character().label);S.saved=loadLibrary();history=[copy(S)];bindMobile();tabs.forEach(t=>{let b=document.createElement('button');b.textContent=t;b.dataset.tab=t;b.onclick=()=>switchTab(t);$('tabs').append(b)});sides.forEach(([s,i])=>{let b=document.createElement('button');b.dataset.side=s;b.innerHTML=ic(i)+s;b.onclick=()=>switchSide(s);$('side').append(b)});cats.forEach(([c,i],j)=>{let b=document.createElement('button');b.className='cat'+(!j?' on':'');b.dataset.cat=c.toLowerCase();b.innerHTML=`<span>${ic(i)}</span>${c}`;b.onclick=()=>filterCategory(b.dataset.cat);$('cats').append(b)});renderGrid();
$('icons').innerHTML=[['cart','Cart'],['heart','Favourites'],['bag','Library'],['more','More']].map(([k,n])=>`<button id="${k}Btn" class="glass" aria-label="${n}">${ic(k)}${k==='more'?'':`<span class="badge" id="${k}Badge">0</span>`}</button>`).join('');$('cartBtn').onclick=()=>{switchTab('STYLE');switchSide('Outfits');Wardrobe.showLooks();if(mobile.matches)openSheet('edit');toast(`${S.cart.length} ${S.cart.length===1?'piece':'pieces'} in cart`)};$('heartBtn').onclick=()=>fav(S.look);$('bagBtn').onclick=()=>$('lib').classList.toggle('open');$('moreBtn').onclick=()=>$('moreMenu').classList.toggle('open');let more=[['Share look','Share is unavailable'],['Export render','Export is unavailable'],['Duplicate','Duplicated as new VELL'],['Settings','Settings saved']];$('moreMenu').innerHTML=more.map(([n])=>`<button>${n}</button>`).join('');$$('#moreMenu button').forEach((b,i)=>b.onclick=()=>{$('moreMenu').classList.remove('open');toast(more[i][1])});$('edit').innerHTML=ic('edit');$('shuffle').innerHTML=ic('shuffle');$('cloud').innerHTML=ic('cloud');$('rand').innerHTML=ic('random')+'Randomize VELL';$('toastIcon').innerHTML=ic('check');$('edit').onclick=editName;$('name').onkeydown=e=>{if(e.key==='Enter'&&$('name').isContentEditable){e.preventDefault();editName()}};$('shuffle').onclick=()=>shuffleIdentity();$('reseed').onclick=()=>shuffleIdentity(true);$('rand').onclick=()=>{Wardrobe.showLooks();randomize()};
$('undo').innerHTML=ic('undo')+'Undo';$('redo').innerHTML=ic('redo')+'Redo';$('reset').innerHTML=ic('random')+'Reset';$('undo').onclick=()=>travelHistory(-1);$('redo').onclick=()=>travelHistory(1);$('pose').onclick=()=>setFrame(frames[(frames.indexOf(S.frame)+1)%frames.length]);$('reset').onclick=()=>{let old=copy(S),base=defaults(character());base.cart=old.cart;base.favorites=old.favorites;base.saved=old.saved;applySnapshot(base);commit();toast('Reset to default')};$('realRange').oninput=()=>{S.real=+$('realRange').value;applyReal()};$('realRange').onchange=commit;$('filterBtn').onclick=()=>$('dropdown').classList.toggle('open');$('nextFilter').onclick=()=>{filterStart=(filterStart+1)%grades.length;renderFilters();$('thumbs').classList.remove('nudge');void $('thumbs').offsetWidth;$('thumbs').classList.add('nudge')};$('saveBtn').onclick=saveLook;$('rewrite').onclick=()=>{let a=[...traitNames];for(let i=a.length-1;i>0;i--){let j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}S.traits=a.slice(0,3);S.radar=radarValues(S.traits);renderPersonality();typeStory();commit()};
document.addEventListener('click',e=>{if(!e.target.closest('#lib,#bagBtn,#saveBtn'))$('lib').classList.remove('open');if(!e.target.closest('#dropdown'))$('dropdown').classList.remove('open');if(!e.target.closest('#moreMenu,#moreBtn'))$('moreMenu').classList.remove('open')});document.addEventListener('keydown',e=>{if($('garmentDialog').open||e.target.isContentEditable||['INPUT','TEXTAREA','SELECT','SUMMARY'].includes(e.target.tagName))return;if(e.key==='Escape'){openSheet('');$('lib').classList.remove('open');$('dropdown').classList.remove('open');$('moreMenu').classList.remove('open')}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travelHistory(e.shiftKey?1:-1)}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepLook(e.key==='ArrowLeft'?-1:1)}});$('figs').append(fig(0,character()));if(restoredWardrobe===character().id)Wardrobe.showWardrobe();renderAll();updateViews();size();addEventListener('load',indicators);requestAnimationFrame(()=>requestAnimationFrame(()=>{stage.dataset.ready=''}));requestAnimationFrame(helix)}
init();
if(inspecting)fitDiagnostic(fitParams);
else if(document.documentElement.dataset.trial!=='signin'){
  const initialToken=lookToken,initialLibrary=S.saved,initialBody=[S.build,S.height];
  GarmentEngine.read('male').then(({outfit,selection,library})=>{
    if(initialToken!==lookToken||Wardrobe.busy()||saving||S.saved!==initialLibrary||S.build!==initialBody[0]||S.height!==initialBody[1]){
      if(library&&!saving&&S.saved===initialLibrary){S.saved=library;renderSaved();renderBadges()}
      return;
    }
    let localSelection;
    if(!GarmentEngine.studio){
      try{localSelection=JSON.parse(localStorage.getItem(selectionKey)||'null')}catch{}
    }
    const saved=selection||localSelection||(hasWardrobeOutfit(outfit)?{source:'wardrobe',characterId:'male',look:0}:null);
    if(saved){
      const model=Characters.get(saved.characterId);
      const restoreWardrobe=saved.source==='wardrobe'&&model.id==='male'&&hasWardrobeOutfit(outfit);
      const wardrobeSnapshot=restoreWardrobe?{topId:outfit.topId,bottomId:outfit.bottomId||null,trousers:outfit.trousers||'denim'}:null;
      applySnapshot({...defaults(model),look:saved.look,activeSource:restoreWardrobe?'wardrobe':'catalog',
        wardrobeSnapshot,build:saved.build??model.baseBuild,height:saved.height??model.baseHeight,
        saved:library||S.saved},{persist:false});
    }
    else if(library){S.saved=library;renderSaved();}
    history=[copy(S)];cursor=0;historyButtons();
  }).catch(error=>Wardrobe.trace(error.message,true));
}

// Owner-only, read-only replay through the normal scanner. No wardrobe writes.
async function fitDiagnostic(params){
  const box=document.createElement('details');
  box.style.cssText='position:fixed;z-index:9999;top:10%;left:2%;max-width:96vw;max-height:65vh;overflow:auto;background:#111e;color:white;padding:9px;font:13px monospace';
  const label=document.createElement('summary'),report=document.createElement('pre');
  label.textContent='DirectFit · loading';
  report.style.whiteSpace='pre-wrap';report.style.overflowWrap='anywhere';
  box.append(label);document.body.append(box);
  try{
    const id=params.get('case'),fixture=params.get('fit')==='maccabi';
    if(!fixture&&!/^[a-f0-9]{64}$/.test(id||''))throw Error('Choose an owner case');
    const request=await fetch(fixture?'/studio/assets/contract/maccabi.png':
      '/api/garments/experiment?action=result&id='+id,{cache:'no-store'});
    if(!request.ok)throw Error('Owner asset unavailable');
    const profile=fixture?'tee':params.get('profile')||'tee';
    const layer=await GarmentCompiler.processStored(await request.blob(),'shirt',profile);
    const hash=await DirectFit.digest(layer.blob);
    let busy=false;
    async function render(bottom){
      if(busy)return;
      busy=true;
      try{
        let cache;
        const blob=await GarmentCompiler.composite(['qa',hash,layer.rig,bottom].join('/'),async()=>layer,bottom,null,v=>cache=v);
        const info=await DirectFit.diagnostics(blob,cache);
        if(!await showLook(S.look,{previewBlob:blob,trousers:bottom,name:'Fit review'}))throw Error('Scan interrupted');
        report.textContent=JSON.stringify({...info,displayScale:Body.scale(S,character())},null,2);
        label.textContent='DirectFit · '+bottom+' · '+cache+' · '+info.compositeHash.slice(0,10);
      }catch(error){label.textContent='Rejected · '+error.message}
      finally{busy=false}
    }
    for(const [key,name] of Object.entries(GarmentCompiler.bottoms)){
      const b=document.createElement('button');b.textContent=name;b.style.cssText='color:white;padding:9px';
      b.onclick=()=>render(key);box.append(b);
    }
    box.append(report);
    await render('denim');
  }catch(error){label.textContent='Rejected · '+error.message}
}
