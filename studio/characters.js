'use strict';
const Characters=(()=>{
const CDN='https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/';
const H=(file,w)=>'https://images.higgs.ai/?default=1&output=webp&url='+encodeURIComponent(CDN+file)+'&w='+w+'&q=85';
const femaleLooks=[
['Denim Maxi','everyday','hf_20261112_034542_a6430ecf-9862-412c-8ef6-5745115bd78c.png',{tops:[['Ribbed crop tank','Charcoal',38]],bottoms:[['Washed denim maxi skirt','Light wash',96]],shoes:[['Knee-high leather boots','Black',210]],acc:[['Leather belt','Black',42],['Gold hoops','14k',64]]}],
['Cloud Set','everyday','hf_20261112_034738_73282737-acc8-41e9-a822-96c663e27b6c.png',{tops:[['Half-zip sweatshirt','Oat',74]],bottoms:[['Wide sweatpants','Oat',68]],shoes:[['Chunky sneakers','White',120]],acc:[['Gold hoops','14k',64]]}],
['Library Knit','everyday','hf_20261112_034742_9a8a92fd-79ae-4163-9ffa-14ae2a68717f.png',{tops:[['Cable-knit cardigan','Cream',112],['Cotton tee','White',24]],bottoms:[['Pleated wide trousers','Heather grey',98]],shoes:[['Penny loafers','Brown',150]]}],
['Lilac Run','athletic','hf_20261112_034735_4e352e03-ad2b-44d1-9fcf-4b5b9454dc55.png',{tops:[['Zip training jacket','Lilac',88],['Sports crop top','Lilac',44]],bottoms:[['High-rise leggings','Lilac',72]],shoes:[['Running sneakers','White',140]]}],
['Satin Night','sleep','hf_20261112_034738_aeb8ea57-6399-4f3c-b54a-4a57d0bd971e.png',{tops:[['Satin pyjama shirt','Powder blue',66]],bottoms:[['Satin pyjama trousers','Powder blue',58]],shoes:[['Fluffy slippers','Ivory',34]]}],
['Night Suit','formal','hf_20261112_034736_aace5c5f-8c14-4b00-83ba-744dbad2e337.png',{tops:[['Oversized blazer','Black',240],['Silk camisole','Ivory',82]],bottoms:[['Straight suit trousers','Black',160]],shoes:[['Pointed heels','Black',190]]}],
['Sage Slip','party','hf_20261112_034735_3d9fb69e-b4e0-49f7-a2d4-e592bd616c27.png',{full:[['Satin slip midi dress','Sage',180]],shoes:[['Strappy sandals','Silver',130]],acc:[['Fine chain necklace','Silver',56]]}],
['Bomber Cargo','street','hf_20261112_034740_3e3c5ad7-689b-46a2-8e09-c7d36a569b9c.png',{tops:[['Leather bomber','Black',260],['Crop tee','White',22]],bottoms:[['Parachute cargo pants','Khaki',94]],shoes:[['Platform sneakers','Black',150]]}]];
const femaleIdentities=[['Han Seo-yeon',23,'Seoul',14],['Kim Ha-eun',22,'Busan',17],['Yoon Ji-woo',25,'Seoul',12],['Park Min-ji',24,'Incheon',13],['Lee Soo-ah',21,'Daegu',15]];
const femaleGroups=[['tops','TOPS',60,24],['bottoms','BOTTOMS',38,47],['full','FULL BODY',60,38],['shoes','SHOES',40,95],['acc','ACCESSORIES',56,14]];

const female={
  id:'female', label:'Female', baseHeight:168, baseBuild:'Regular', seed:'VL-0423-KR',
  looks:femaleLooks, identities:femaleIdentities, groups:femaleGroups,
  hair:'Black · high bun', pronouns:['her','she','her'],
  face:{width:1360,height:2048,x:500,y:46,size:360},
  asset:H
};
const malePack=globalThis.VellMalePack;
const male={
  id:'male', label:'Male', baseHeight:185, baseBuild:'Athletic', seed:'VL-0525-KR',
  identities:[['Han Ji-ho',25,'Seoul',14],['Kim Min-jun',24,'Busan',17],['Lee Seo-jun',26,'Seoul',12]],
  hair:'Black · centre part', pronouns:['his','he','him'],
  ...malePack
};
const registry={female,male};
const images=new Map();
function available(character){
  return Boolean(character?.looks?.length && character.face && character.groups && character.asset);
}
function get(id){
  return Object.hasOwn(registry,id)&&available(registry[id])?registry[id]:female;
}
function url(character,index,width){
  return character.asset(character.looks[index][2],width);
}
function decode(character,index){
  const src=url(character,index,1000);
  if(!images.has(src)){
    const image=new Image();
    image.src=src;
    images.set(src,image.decode().catch(error=>{images.delete(src);throw error}));
  }
  return images.get(src);
}
function warm(character){
  const connection=navigator.connection;
  if(connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType)||
    (navigator.deviceMemory>0&&navigator.deviceMemory<=2))return;
  for(const index of character.looks.keys())decode(character,index).catch(()=>{});
}
return {female,male,get,available,url,decode,warm,background:width=>H('hf_20261112_034551_6394b127-5366-40a8-9c82-3c416f1161f1.png',width)};
})();
