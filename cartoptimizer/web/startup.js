/* Reveal the shopping interface only after its synchronous setup, locale and fonts. */
(function(){
 'use strict';
 const root=document.documentElement;
 const retry=document.getElementById('startup-retry');
 retry.onclick=()=>location.reload();
 function failed(){
  document.getElementById('startup-error').hidden=false;
  retry.hidden=false;
 }
 async function start(){
  if(!document.body.classList.contains('automatic')||!window.CartwiseAppearance||!window.CartwiseFont||!window.CartwiseI18n?.ready||!window.CartwiseWorkspaceReady||!document.querySelector('.brand-icon svg')||!document.getElementById('search-new')){failed();return;}
  try{
   await Promise.all([window.CartwiseI18n.ready,window.CartwiseWorkspaceReady]);
   if(document.fonts){
    // Load the selected face before revealing; a bounded wait avoids trapping users
    // if a device cannot load a bundled font. CSS retains its normal fallbacks.
    await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,1500))]);
   }
   root.classList.remove('booting');
   root.dataset.uiReady='true';
   window.dispatchEvent(new Event('cartwise:ui-ready'));
  }catch(error){failed();}
 }
 document.addEventListener('DOMContentLoaded',start,{once:true});
})();
