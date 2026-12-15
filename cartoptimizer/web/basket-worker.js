/* Dedicated local optimizer worker; no external dependencies or network data. */
'use strict';
importScripts('package-size.js','offer-pricing.js','auto-planner.js','checkout.js','comparison.js','retail-types.js','basket-planner.js');
self.onmessage=async event=>{
 try{
  const args=event.data;
  if(!Array.isArray(args)||args.length!==6)throw Error('Invalid optimizer worker request');
  const result=await self.CartwiseBasket.solve(...args,()=>false,
   value=>self.postMessage({type:'progress',value}),value=>self.postMessage({type:'status',value}));
  self.postMessage({type:'result',value:result});
 }catch(error){self.postMessage({type:'error',value:String(error?.message||error)});}
};
