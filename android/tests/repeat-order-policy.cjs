const assert=require('node:assert/strict');
const basket=require('../../cartoptimizer/web/basket-planner.js');
const cmp=require('../../cartoptimizer/web/comparison.js');
const item=(id,quantity=1)=>({id,name:'کالا'+id,quantity});
const offer=(id,price=10,extra={})=>({title:'کالا'+id,product_id:id,store_id:'shop',store_name:'فروشگاه',store_type:'supermarket',regular_price:100,promo_price:price,amazing:true,post_amazing_price:80,post_amazing_verified:true,...extra});
const quote=(fee=0)=>({source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_id:'shop',store_name:'فروشگاه',store_type:'supermarket',fields:{delivery_fee:{value:fee},service_fee:{value:0}},notices:[]});
const settings={state_limit:80000,solve_ms:800,global_store_limit:true,max_carts:6,renew_amazing_per_order:true};
const solve=(items,rows,quotes=[quote()],selection={})=>basket.solve(items,rows,quotes,selection,{},settings);
(async()=>{
 const repeated=item('a',3),singleRows=[{id:'a',products:[offer('a')]}];
 let result=await solve([repeated],singleRows,[quote(80)]);
 assert.equal(result.best.order_count,1);
 assert.equal(result.best.total,250);
 assert.equal(result.best.picks[0].amazing_quantity,1,'One SKU can receive only one entitlement within an order');
 const items=['a','b','c','d'].map(id=>item(id));
 const rows=items.map(i=>({id:i.id,products:[offer(i.id)]}));
 result=await solve(items,rows,[quote(5)]);
 for(const mode of ['best','single','two','three']){
  assert.equal(result[mode].order_count,2);
  assert.equal(result[mode].total,50);
  assert.equal(new Set(result[mode].carts.flatMap(c=>c.picks.filter(p=>p.amazing_quantity).map(p=>p.product.product_id))).size,4);
 }
 result=await solve(items,rows,[]);
 assert.equal(result.best.order_count,2,'A lower known amount may be shown provisionally');
 assert.equal(result.best.total,40);
 assert.equal(result.best.unknown_fees,2);
 assert.equal(result.bounded,true);assert.equal(result.repeat_unproven,true);
 assert.ok(result.best.carts.every(c=>c.service_fee===null&&c.delivery_fee===null&&!c.verified&&c.amazing_used===2));
 const missing=rows.map(r=>({...r,products:r.products.map(p=>({...p,post_amazing_price:null,post_amazing_verified:false}))}));
 result=await solve(items,missing,[quote(5)]);
 assert.equal(result.best,null,'Unknown product prices are excluded');
 const key=cmp.options(repeated,singleRows[0].products)[0].key;
 const pinned=await solve([repeated],singleRows,[quote()],{a:key});
 const automatic=await solve([repeated],singleRows);
 assert.equal(automatic.best.total,pinned.best.total);

 // Synthetic version of the reported three Pepsi and three Coca-Cola basket.
 // Prices are in rials. Each qualifying pair costs 180,000 toman with fees.
 const sodaItems=[{id:'pepsi',name:'پپسی',quantity:3},{id:'coke',name:'کوکا کولا',quantity:3}];
 const sodaRows=sodaItems.map((line,i)=>({
  id:line.id,
  products:[0,1,2].map(n=>offer(line.id+'-'+n,700000,{
   title:line.name,
   regular_price:1600000,
   post_amazing_price:i===0?1450000:1425000
  }))
 }));
 const sodaFees=[quote(300000)];
 sodaFees[0].fields.service_fee.value=100000;
 const sameSkus=sodaRows.map(row=>({...row,products:row.products.slice(0,1)}));
 result=await solve(sodaItems,sameSkus,sodaFees);
 for(const mode of ['best','single','two','three']){
  assert.equal(result[mode].total,5400000);
  assert.equal(result[mode].order_count,3);
  assert.ok(result[mode].carts.every(cart=>cart.known_total===1800000&&cart.amazing_used===2&&!cart.verified));
 }
 const stockLimited=sameSkus.map(row=>({...row,products:row.products.map(p=>({...p,amazing_remaining:1}))}));
 result=await solve(sodaItems,stockLimited,sodaFees);
 assert.equal(result.best.total,7550000);
 assert.equal(result.best.order_count,1);

 result=await solve(sodaItems,sodaRows,sodaFees);
 assert.equal(result.best.total,5400000);
 assert.equal(result.best.store_count,1);
 assert.equal(result.best.order_count,3);
 for(const cart of result.best.carts){
  assert.equal(cart.known_total,1800000);
  assert.equal(cart.amazing_used,2);
  assert.deepEqual(cart.picks.map(p=>[p.item_id,p.quantity]).sort(),[['coke',1],['pepsi',1]]);
 }
 assert.ok(result.best.carts.every(c=>new Set(c.picks.filter(p=>p.amazing_quantity).map(p=>p.product.product_id)).size===2));

 // Use the reported line prices and package sizes. The ordinary 1.5 L Coke
 // price and the complete fee breakdown are fixture assumptions.
 const screenshotRows=[
  {id:'pepsi',products:[offer('pepsi-small',561000,{
   title:'نوشابه کولا پپسی - 1.5 لیتر',regular_price:1500000,post_amazing_price:1221000
  })]},
  {id:'coke',products:[
   offer('coke-small',561000,{title:'نوشابه کولا کوکاکولا - 1.5 لیتر',regular_price:1500000,post_amazing_price:1221000}),
   offer('coke-large',null,{title:'نوشابه کوکا کوکاکولا 2.25 لیتر',regular_price:1650000,amazing:false})
  ]}
 ];
 const installments={...settings,payment_mode:'installments'};
 const fullQuote=quote(386000);
 const partialQuote={...fullQuote,fields:{delivery_fee:fullQuote.fields.delivery_fee}};
 result=await basket.solve(sodaItems,screenshotRows,[partialQuote],{},{},installments);
 // Three provisional orders, each with two discounts, observed delivery
 // and minimum finance; every missing service charge stays unknown.
 assert.equal(result.best.total,5424000);
 assert.equal(result.best.order_count,3);
 assert.equal(result.best.unknown_fees,3);
 assert.equal(result.bounded,true);assert.equal(result.repeat_unproven,true);
 assert.ok(result.best.carts.every(c=>c.service_fee===null&&!c.verified&&c.amazing_used===2&&c.extra_fees.installment_fee===300000));

 result=await basket.solve(sodaItems,screenshotRows,[fullQuote],{},{},installments);
 assert.equal(result.best.total,5424000);
 assert.equal(result.best.unknown_fees,0);
 assert.equal(result.best.order_count,3);
 assert.ok(result.best.carts.every(cart=>cart.known_total===1808000&&cart.extra_fees.installment_fee===300000));
 console.log('Repeated-order entitlement, known-fee and automatic/manual policy checks passed');
})().catch(error=>{console.error(error);process.exit(1);});
