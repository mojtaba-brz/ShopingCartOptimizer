/* Realistic synthetic Persian retail catalogue; not live retailer prices. */
(function(root){
 'use strict';
 const definitions=[
  ['milk','شیر کم چرب 1 لیتر','شیر کم چرب','1 لیتر','supermarket',1,620000],
  ['oil','روغن مایع 1 لیتر','روغن مایع','1 لیتر','supermarket',1,1250000],
  ['rice','برنج 1 کیلوگرم','برنج','1 کیلوگرم','supermarket',1,1850000],
  ['egg','تخم مرغ','تخم مرغ','بسته 6 عددی','supermarket',6,520000],
  ['yogurt','ماست','ماست','900 گرم','supermarket',1,780000],
  ['tuna','تن ماهی','تن ماهی','180 گرم','supermarket',2,890000],
  ['cola','پپسی مکس','پپسی مکس','1.5 لیتر','supermarket',1,430000],
  ['tea','چای','چای','500 گرم','supermarket',1,1490000],
  ['apple','سیب','سیب','1 کیلوگرم','produce',1,720000],
  ['tomato','گوجه','گوجه','1 کیلوگرم','produce',1,580000],
  ['bread','نان','نان','500 گرم','bakery',1,310000],
  ['walnut','گردو','گردو','500 گرم','pastry',1,1620000]
 ];
 function fixture(single=false){
  const defs=single?definitions.slice(0,8):definitions,items=[],rows=[],quotes=[];
  const stamp=new Date().toISOString();
  const brands=['کاله','میهن','پگاه','هراز','پاک','رامک','صباح','چوپان'];
  for(const [i,[id,name,term,size,dept,quantity,base]] of defs.entries()){
   items.push({id,name,quantity,department:dept});
   const products=[];
   for(let store=0;store<2;store++){
    const merchant=dept+'-'+store;
    function product(title,price,sku,extra={}){
     return {title,product_id:id+'-'+store+'-'+sku,store_id:merchant,store_name:'فروشگاه '+merchant,store_type:dept,
      regular_price:price,promo_price:null,url:'https://www.digikalajet.com/search/shop?shopId='+merchant,...extra};
    }
    const price=base+(store===i%2?0:Math.round(base*0.11));
    for(let k=0;k<8;k++)products.push(product(term+' '+brands[k]+' '+size,price+k*12000,'b'+k));
    products.push(product(term+' اقتصادی '+size,price+80000,'ordinary',{promo_price:price-15000}));
    if(id==='tuna'||id==='cola')products.push(product(term+' ویژه '+size,price+120000,'promo',{
     amazing:true,promo_price:price-100000,post_amazing_price:price,
     post_amazing_verified:true,amazing_remaining:1
    }));
    if(id==='tuna'&&store===0)products.push(product(term+' بسته 2 عددی 180 گرم',price*2-30000,'multipack'));
    if(id==='milk')products.push(product('شیر کم چرب '+brands[store]+' 1000 گرم',price-10000,'mass'));
    if(id==='oil')products.push(product('روغن مایع '+brands[store]+' 1000 گرم',price-10000,'mass'));
    if(id==='yogurt')products.push(product('ماست '+brands[store]+' 1 کیلوگرم',price+50000,'larger'));
    if(id==='cola')products.push(product('نوشابه پپسی زیرو 1.5 لیتر',price+10000,'alias'));
    if(id==='egg')products.push(product('تخم مرغ شانسی شکلاتی 6 عددی',10000,'novelty'));
    products.push(product(term+' ناموجود '+size,10000,'out',{has_stock:false}));
    products.push(product('شامپو کودک 500 میلی لیتر',90000,'irrelevant'));
   }
   rows.push({id,products});
  }
  for(const dept of new Set(items.map(i=>i.department)))for(let k=0;k<2;k++){
   const merchant=dept+'-'+k;
   quotes.push({source:'digikala-visible-checkout',page_kind:'store',store_id:merchant,store_name:'فروشگاه '+merchant,
    store_type:dept,page_url:'https://www.digikalajet.com/search/shop',captured_at:stamp,
    fields:{delivery_fee:{value:95000+k*30000},service_fee:{value:12000},packaging_fee:{value:9000}},notices:[]});
  }
  return {name:single?'Supermarket-only':'Mixed retail departments',items:items.length,offers:rows.reduce((n,r)=>n+r.products.length,0),
   args:[items,rows,quotes,{},{},{global_store_limit:true,max_carts:3,renew_amazing_per_order:true,payment_mode:'installments',preferred_store_mode:'best'}]};
 }
 function projection(result){
  return Object.fromEntries(['best','single','two','three','selected'].map(mode=>[mode,result[mode]?{
   total:result[mode].total,orders:result[mode].order_count,stores:result[mode].store_count,
   complete:result[mode].complete,unknown:result[mode].unknown_fees,price_unknown:result[mode].price_unknown
  }:null]));
 }
 function verify(result,scenario,expected){
  if(!result.best?.complete||result.best.unknown_fees||result.best.price_unknown||result.unresolved.length)throw Error('Incomplete realistic fixture');
  const actual=projection(result);
  if(expected&&JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Realistic fixture mismatch '+JSON.stringify({expected,actual}));
  for(const item of scenario.args[0]){
   if(!result.best.picks.some(p=>p.item_id===item.id))throw Error('Missing '+item.id);
   if(item.id==='egg'&&result.best.picks.some(p=>p.item_id==='egg'&&/شانسی/.test(p.product.title)))throw Error('Novelty egg included');
  }
  return actual;
 }
 async function measure(solver,scenario,mode='serial',rounds=5,expected=null,reuse=false){
  const args=scenario.args.slice();args[5]={...args[5],...(mode==='serial'?{}:{optimizer_workers:mode,optimizer_reuse_worker:reuse})};
  const times=[];let actual,status,result;
  for(let i=-1;i<rounds;i++){
   const start=performance.now();
   result=await (mode==='serial'?solver.solve:solver.solveInWorker)(...args,()=>false,()=>{},s=>status=s);
   const elapsed=performance.now()-start;
   actual=verify(result,scenario,expected||actual);
   if(i>=0)times.push(elapsed);
  }
  times.sort((a,b)=>a-b);
  return {mode,reuse,median_ms:times[Math.floor(times.length/2)],times_ms:times,nodes:result.nodes,checked:status.checked,
   preparation_hits:status.preparation_hits??null,preparation_misses:status.preparation_misses??null,projection:actual};
 }
 function edit(scenario){
  const args=scenario.args.slice();args[0]=args[0].map(i=>i.id==='tea'?{...i,quantity:2}:i);
  return {...scenario,name:scenario.name+' (tea quantity changed)',args};
 }
 root.CartwiseRealisticBenchmark={fixture,projection,verify,measure,edit};
})(globalThis);
