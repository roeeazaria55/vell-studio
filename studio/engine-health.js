'use strict';

(async function checkEngineHealth(){
  const status=document.documentElement.dataset;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),5000);
  status.engineHealth='checking';
  try{
    const response=await fetch('https://vell-engine.modestlace8.chatgpt.site/api/health',{
      credentials:'omit',
      cache:'no-store',
      signal:controller.signal
    });
    if(!response.ok)throw new Error('Engine health unavailable');
    const health=await response.json();
    status.engineHealth=health.service==='vell-engine'&&health.status==='ok'?'ok':'unavailable';
  }catch(error){
    status.engineHealth='unavailable';
  }finally{
    clearTimeout(timeout);
  }
})();
