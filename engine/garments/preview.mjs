export function preview(request, allowed) {
  const signedIn = Boolean(request.headers.get("oai-authenticated-user-id"));
  const page = `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VELL · ניסוי הלבשה</title><style>
*{box-sizing:border-box}body{margin:auto;max-width:560px;padding:20px;background:#29282c;color:white;font:16px system-ui}main{background:#ffffff12;border:1px solid #ffffff45;border-radius:22px;padding:18px}h1{font-size:24px}button,a,select,input{font:inherit}button,a,select{display:inline-block;background:#48464b;color:white;border:1px solid #ffffff66;border-radius:12px;padding:12px;margin:4px}button:disabled{opacity:.45}img{max-width:100%;max-height:45vh;object-fit:contain}#figure{background:#aaa9aa;width:100%}label{display:block;margin:14px 0}#note{min-height:1.4em}</style>
<main><strong dir="ltr">VELL</strong><h1>ניסוי הלבשה · חולצות וגופיות</h1>
${allowed ? `<label>דמות <select id="character"><option value="male">Male · Everyday Denim</option><option value="female">Female · Denim Maxi</option></select></label><img id="figure" alt="דמות VELL">
<div><button id="camera">צילום בגד</button><button id="gallery">בחירה מהגלריה</button></div><input id="file" type="file" accept="image/png,image/jpeg,image/webp" hidden><img id="photo" hidden alt="הבגד שנבחר">
<label><input id="consent" type="checkbox"> אני מאשר/ת לשלוח את תמונת הבגד ואת דמות VELL ל־OpenAI לקריאת הלבשה אחת בתשלום ולשמור את התוצאה בניסוי הפרטי.</label>
<button id="send" disabled>יצירת הלבשה אחת</button><p id="note" role="status"></p>
<script>
const el=id=>document.getElementById(id);
const refs={male:'https://roeeazaria55.github.io/vell-studio/studio/assets/male/denim.webp',female:'https://images.higgs.ai/?default=1&output=webp&url='+encodeURIComponent('https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261112_034542_a6430ecf-9862-412c-8ef6-5745115bd78c.png')+'&w=1360&q=85'};
function ref(){el('figure').src=refs[el('character').value]}ref();el('character').onchange=ref;
for(const mode of ['camera','gallery'])el(mode).onclick=()=>{if(mode==='camera')el('file').setAttribute('capture','environment');else el('file').removeAttribute('capture');el('file').click()};
function ready(){el('send').disabled=!el('file').files.length||!el('consent').checked}
el('file').onchange=()=>{const f=el('file').files[0];if(!f)return;el('photo').src=URL.createObjectURL(f);el('photo').hidden=false;el('consent').checked=false;ready()};el('consent').onchange=ready;
el('send').onclick=async()=>{const b=el('send');b.disabled=true;el('note').textContent='מעבד את הבגד…';try{
const f=new FormData();f.set('garment',el('file').files[0]);f.set('modelId',el('character').value);f.set('stage','try-on');f.set('category','tops');f.set('consent','yes');
const r=await fetch('/api/garments/edit',{method:'POST',body:f});if(!r.ok)throw Error((await r.json()).error);el('figure').src=URL.createObjectURL(await r.blob());el('note').textContent='התקבלה תוצאת ההלבשה';}catch(e){el('note').textContent='בקשת הניסוי: '+e.message}finally{ready()}};
</script>` : signedIn ? '<p>החשבון המחובר אינו מורשה לניסוי.</p>' : '<a href="/signin-with-chatgpt?return_to=%2Fpreview" target="_top">כניסה עם ChatGPT</a>'}</main></html>`;
  return new Response(page,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"}});
}
