/* No native bridge and no network access to the retailer in this evaluator. */
(function(){
 'use strict';
 const obs=CartwiseWatchObservation({comparison:CartwiseComparison,pricing:CartwisePricing,types:CartwiseTypes,basket:CartwiseBasket,checkout:CartwiseCheckout});
 let running=false;
 window.CartwiseWatchBackground={result:null,run:async function(raw,id,result,failure){
  if(running)return false;
  running=true;this.result=null;
  try{
   let next=raw;
   const store=CartwiseWatchStore(CartwiseSmartOffers.evaluate,{getItem:()=>next||null,setItem:(key,value)=>{next=value;},removeItem:()=>{next='';}});
   const w=store.load().find(x=>x.id===id&&!x.paused);
   if(!w)throw Error('Missing watch');
   let alert=false;
   if(failure){
    store.attempt(id,failure);
    if(failure==='challenge')store.pause(id,true);
   }else{
    const current=await obs.observe(w,JSON.parse(result));
    if(!current)store.attempt(id,'incomplete');
    else{
     const decision=store.record(id,current);
     if(decision?.alert){store.delivered(id,current);alert=true;}
    }
   }
   this.result={snapshot:next,alert};
  }catch(error){this.result={error:String(error.message||error)};}
  finally{running=false;}
  return true;
 }};
})();
