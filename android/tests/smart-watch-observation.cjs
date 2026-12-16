'use strict';
const assert=require('node:assert/strict');
const create=require('../../cartoptimizer/web/smart-watch-observation.js');
(async()=>{
 const now=Date.now(),d={coordinates:'35.7|51.4',shipment_type:'on_demand'},item={name:'milk',query:'milk',department:'supermarket',quantity:1};
 const pricing={tiers:p=>p.tiers};
 const comparison={options:(i,rows)=>rows,purchase:(i,p)=>({quantity:i.quantity,effective_unit_price:p.effective,consumer_target:i.quantity,consumer_total:i.quantity,target:null,total:1000})};
 const types={eligible:()=>true,store:()=> 'supermarket',item:i=>i.department};
 const quote={page_kind:'store',captured_at:new Date(now).toISOString()};
 let solverArgs=null,plan={complete:true,unknown_fees:0,price_unknown:0,total:900000,picks:[{item_id:'watch-0',amazing_quantity:0,product:{}}]};
 const basket={solve:async(...args)=>{solverArgs=args;return {best:plan,unresolved:[]};}};
 const obs=create({comparison,pricing,types,basket,checkout:{clean:rows=>rows}});
 const w={key:'product',kind:'product',context:obs.context(d),unit:'ml',items:[item]};
 const p={size:{unit:'ml',value:1000},effective:420000,tiers:{amazing:null,base_verified:true}};
 const result={...d,source:'digikala-automatic',captured_at:new Date(now).toISOString(),requested_items:[{...item,id:'old'}],items:[{id:'old',products:[p]}],checkout_quotes:[quote]};
 const withProduct=product=>({...result,items:[{id:'old',products:[product]}]});
 assert.equal((await obs.observe(w,result,{now})).amount,420000);
 assert.equal(await obs.observe(w,{...result,coordinates:'35.8|51.4'},{now}),null);
 assert.equal(await obs.observe(w,{...result,captured_at:new Date(now-900001).toISOString()},{now}),null);
 assert.equal(await obs.observe(w,{...result,items:[{...result.items[0],warning:'partial'}]},{now}),null);
 assert.equal(await obs.observe(w,{...result,requested_items:[{...item,id:'old',quantity:2}]},{now}),null);
 assert.equal(await obs.observe(w,withProduct({...p,size:{unit:'g',value:1000}}),{now}),null);
 assert.equal(await obs.observe(w,withProduct({...p,size:{unit:'ml',value:1000,assumed:true}}),{now}),null);
 assert.equal(await obs.observe(w,withProduct({...p,has_stock:false}),{now}),null);
 assert.equal(await obs.observe(w,withProduct({...p,tiers:{amazing:400000,base_verified:false},amazing_expires_at:now}),{now}),null);
 assert.equal(await obs.observe(w,withProduct({...p,tiers:{amazing:null,base_verified:false}}),{now}),null);
 const bw={...w,key:'basket',kind:'basket',mode:'best',payment:'installments'};
 assert.equal((await obs.observe(bw,result,{now})).amount,900000);
 assert.deepEqual(solverArgs[3],{});assert.deepEqual(solverArgs[4],{});assert.equal(solverArgs[5].payment_mode,'installments');assert.equal(solverArgs[2].length,1);
 plan={...plan,unknown_fees:1};assert.equal(await obs.observe(bw,result,{now}),null);
 plan={...plan,unknown_fees:0,price_unknown:1};assert.equal(await obs.observe(bw,result,{now}),null);
 plan={...plan,price_unknown:0,picks:[]};assert.equal(await obs.observe(bw,result,{now}),null);
 assert.equal(await obs.observe(bw,result,{now,cancelled:()=>true}),null);
 // Exercise the real shared comparison, promotion and basket engines as well.
 const real=create({
  comparison:require('../../cartoptimizer/web/comparison.js'),
  pricing:require('../../cartoptimizer/web/offer-pricing.js'),
  types:require('../../cartoptimizer/web/retail-types.js'),
  basket:require('../../cartoptimizer/web/basket-planner.js'),
  checkout:require('../../cartoptimizer/web/checkout.js')
 });
 const milk={name:'شیر کم چرب',query:'شیر کم چرب',department:'supermarket',quantity:1};
 const milkOffer={title:'شیر کم چرب ۱ لیتر',regular_price:600000,promo_price:420000,store_name:'shop',store_id:'s',store_type:'supermarket',product_id:'milk',has_stock:true};
 const milkResult={...result,requested_items:[{...milk,id:'milk'}],items:[{id:'milk',products:[milkOffer]}],checkout_quotes:[{source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date(now).toISOString(),store_id:'s',store_name:'shop',store_type:'supermarket',fields:{delivery_fee:{value:30000},service_fee:{value:0}},notices:[]}],resources:{state_limit:80000,solve_ms:800}};
 const mw={...w,items:[milk],context:real.context(d)};
 assert.equal((await real.observe(mw,milkResult,{now})).amount,420000);
 const two={...milk,quantity:2},promo={...milkOffer,amazing:true,post_amazing_price:600000,post_amazing_verified:true,amazing_expires_at:now+60000};
 assert.equal((await real.observe({...mw,items:[two]},{...milkResult,requested_items:[{...two,id:'milk'}],items:[{id:'milk',products:[promo]}]},{now})).amount,510000);
 const basketWatch={...mw,key:'milk-basket',kind:'basket',mode:'best',payment:'cash'};
 assert.equal((await real.observe(basketWatch,milkResult,{now})).amount,450000);
 assert.equal((await real.observe({...basketWatch,payment:'installments'},milkResult,{now})).amount,750000);
 assert.equal(await real.observe(basketWatch,{...milkResult,checkout_quotes:[]},{now}),null);
 console.log('15 watch observation scenarios, isolated planner arguments and 5 real-engine fixtures passed');
})().catch(error=>{console.error(error);process.exit(1);});
