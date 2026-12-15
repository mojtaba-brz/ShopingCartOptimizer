const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const special=(title,id,price,base,store='a')=>({title,product_id:id,store_name:store,store_id:store,store_type:'supermarket',regular_price:base,promo_price:price,amazing:true,post_amazing_price:base,post_amazing_verified:true});
const quote=(store,delivery)=>({source:'digikala-visible-checkout',page_kind:'store',store_name:store,store_id:store,store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:delivery}},unknown_fields:['service_fee'],notices:[]});
(async()=>{
 const items=[{id:'p',name:'پپسی',quantity:3},{id:'c',name:'کوکا کولا',quantity:3},{id:'m',name:'شیر پر چرب',quantity:1},{id:'b',name:'کره حیوانی 100 گرم',quantity:1},{id:'f',name:'خامه',quantity:1}];
 // Reported current/promotion prices. Unreported fallback prices for the
 // full-fat milk and Sorena cream are fixture assumptions, not retailer evidence.
 const rows=[
  {id:'p',products:[special('نوشابه پپسی 1.5 لیتر','p',561000,1221000)]},
  {id:'c',products:[special('نوشابه کوکاکولا 1.5 لیتر','c',561000,1221000)]},
  {id:'m',products:[special('شیر پر چرب پگاه 1 لیتر','m',903700,2000000)]},
  {id:'b',products:[special('کره حیوانی هراز 100 گرم','b100',304600,1020000)]},
  {id:'f',products:[special('خامه عسل میهن 100 گرم','fa',22500,720000),special('خامه عسلی پاک 100 گرم','fs',45000,720000,'s')]}
 ];
 const fees=[quote('a',386000),quote('s',390500)],settings={global_store_limit:true,max_carts:6,payment_mode:'installments'};
 const result=await basket.solve(items,rows,fees,{},{},settings);
 assert.equal(result.best.total,8000800);assert.equal(result.best.store_count,1);assert.equal(result.best.order_count,4);
 assert.ok(result.best.picks.every(p=>p.product.store_id==='a'),'No separately shipped cream when existing orders are cheaper');
 rows[3].products.push(special('کره حیوانی هراز 50 گرم','b50',10980,549000));
 const priorAvailable=await basket.solve(items,rows,fees,{},{},settings);
 assert.equal(priorAvailable.best.total,7744160);assert.equal(priorAvailable.best.store_count,1);assert.equal(priorAvailable.best.order_count,5);
 console.log('Isolated cream regression: four-order 800080 toman or five-order 774416 toman with prior 50g butter; all known fees and quotas included');
})().catch(e=>{console.error(e);process.exit(1)});
