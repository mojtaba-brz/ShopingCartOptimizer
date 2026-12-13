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
 assert.equal(result.best.order_count,1,'Unknown per-order charges cannot establish a saving');
 assert.ok(result.best.unknown_fees);
 const missing=rows.map(r=>({...r,products:r.products.map(p=>({...p,post_amazing_price:null,post_amazing_verified:false}))}));
 result=await solve(items,missing,[quote(5)]);
 assert.equal(result.best.order_count,1,'An unknown unsplit price cannot establish a saving');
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
 assert.equal(new Set(result.best.picks.map(p=>p.product.product_id)).size,6);
 console.log('Repeated-order entitlement, known-fee and automatic/manual policy checks passed');
})().catch(error=>{console.error(error);process.exit(1);});
