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
    // A human-verification challenge applies to the shared retailer context.
    const affected=failure==='challenge'?store.load().filter(x=>!x.paused&&x.context===w.context):[w];
    for(const x of affected){store.attempt(x.id,failure);if(failure==='challenge')store.pause(x.id,true);}
   }else{
    const payload=JSON.parse(result);
    // Reuse a completed basket search for compatible due product watches.
    // Only the primary watch may invoke the basket solver in this job.
    const targets=[w,...store.load().filter(x=>x.id!==w.id&&x.kind==='product'&&x.context===w.context&&store.due(x)&&obs.inputs(x,payload))];
    for(const x of targets){
     const current=await obs.observe(x,payload);
     if(!current)store.attempt(x.id,'incomplete');
     else{
      const decision=store.record(x.id,current);
      if(decision?.alert){store.delivered(x.id,current,Date.now(),decision);alert=true;}
     }
    }
   }
   this.result={snapshot:next,alert};
  }catch(error){this.result={error:String(error.message||error)};}
  finally{running=false;}
  return true;
 }};
})();
