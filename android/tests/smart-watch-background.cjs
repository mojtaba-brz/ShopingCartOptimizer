'use strict';
const assert=require('node:assert/strict');
global.window=globalThis;
global.CartwiseComparison=require('../../cartoptimizer/web/comparison.js');
global.CartwisePricing=require('../../cartoptimizer/web/offer-pricing.js');
global.CartwiseTypes=require('../../cartoptimizer/web/retail-types.js');
global.CartwiseBasket=require('../../cartoptimizer/web/basket-planner.js');
global.CartwiseCheckout=require('../../cartoptimizer/web/checkout.js');
global.CartwiseSmartOffers=require('../../cartoptimizer/web/smart-offers.js');
global.CartwiseWatchStore=require('../../cartoptimizer/web/smart-watch-store.js');
global.CartwiseWatchObservation=require('../../cartoptimizer/web/smart-watch-observation.js');
require('../../cartoptimizer/web/smart-watch-background.js');

(async()=>{
 const now=Date.now(),d={coordinates:'35.75|51.4',shipment_type:'on_demand'},context='["on_demand",[35.75,51.4]]';
 const item={name:'شیر کم چرب',query:'شیر کم چرب',department:'supermarket',quantity:1};
 let raw=null;
 const storage={getItem:()=>raw,setItem:(k,v)=>{raw=v;}};
 const store=CartwiseWatchStore(CartwiseSmartOffers.evaluate,storage);
 const product={kind:'product',context,items:[item],label:'Milk',unit:'ml',target:450000};
 store.add({...product,kind:'basket',label:'Basket',mode:'best',payment:'cash',target:500000},'basket');
 store.add(product,'milk');
 store.add({...product,items:[{...item,quantity:2}],label:'Different quantity'},'other');
 store.add({...product,context:'["on_demand",[35.8,51.4]]',label:'Different address'},'address');
 const payload={...d,source:'digikala-automatic',captured_at:new Date(now).toISOString(),
  requested_items:[{...item,id:'watch-0'}],
  items:[{id:'watch-0',products:[{title:'شیر کم چرب ۱ لیتر',regular_price:600000,promo_price:420000,store_name:'shop',store_id:'s',store_type:'supermarket',product_id:'milk',has_stock:true}]}],
  checkout_quotes:[{source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date(now).toISOString(),store_id:'s',store_name:'shop',store_type:'supermarket',fields:{delivery_fee:{value:30000},service_fee:{value:0}},notices:[]}],
  resources:{state_limit:80000,solve_ms:800}};
 const background=window.CartwiseWatchBackground;
 const old=raw;
 await background.run(raw,'basket',JSON.stringify(payload),'');
 assert.equal(raw,old,'Evaluator must not write live data before native CAS');
 assert.equal(background.result.alert,true);
 raw=background.result.snapshot;
 let rows=store.load();
 assert.equal(rows.find(w=>w.id==='basket').lastAlert.amount,450000);
 assert.equal(rows.find(w=>w.id==='milk').lastAlert.amount,420000,'Compatible product shares basket retrieval');
 const basketAlert=rows.find(w=>w.id==='basket').lastAlert,productAlert=rows.find(w=>w.id==='milk').lastAlert;
 assert.equal(basketAlert.details.orders[0].subtotal,420000);
 assert.equal(basketAlert.details.orders[0].delivery,30000);
 assert.equal(basketAlert.details.orders[0].total,450000);
 assert.equal(productAlert.details.line.title,'شیر کم چرب ۱ لیتر');
 assert.equal(productAlert.details.line.quantity,1);
 assert.equal(productAlert.reason,'target');
 assert.equal(productAlert.observedAt,now);
 assert.ok(productAlert.expiresAt<=now+900000);
 assert.ok(!JSON.stringify(productAlert.details).includes('coordinates'));
 const corrupted=JSON.parse(raw);corrupted.watches[0].lastAlert.details.orders[0].total=1;
 const invalid=CartwiseWatchStore(CartwiseSmartOffers.evaluate,{getItem:()=>JSON.stringify(corrupted)}).load();
 assert.equal(invalid[0].lastAlert.details,null,'Mismatched historical order totals are rejected');
 store.queue('other');assert.equal(store.load().find(w=>w.id==='other').lastAttempt,null);
 assert.equal(rows.find(w=>w.id==='other').history.length,0);
 assert.equal(rows.find(w=>w.id==='address').history.length,0);
 await background.run(raw,'other','{}','challenge');
 assert.equal(background.result.alert,false);
 raw=background.result.snapshot;rows=store.load();
 assert.ok(rows.filter(w=>w.context===context).every(w=>w.paused));
 assert.ok(!rows.find(w=>w.id==='address').paused);
 console.log('Background evaluator: atomic snapshot, actual pricing, compatible product reuse, address isolation and challenge pause passed');
})().catch(e=>{console.error(e);process.exit(1);});
