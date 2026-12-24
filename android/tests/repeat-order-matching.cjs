const assert=require('node:assert/strict');
const auto=require('../../cartoptimizer/web/auto-planner.js');
const comparison=require('../../cartoptimizer/web/comparison.js');
const basket=require('../../cartoptimizer/web/basket-planner.js');
const offer=(title,id,extra={})=>({title,product_id:id,store_name:'فروشگاه',store_id:'s',store_type:'supermarket',regular_price:1000000,promo_price:null,url:'https://www.digikalajet.com/search/shop?shopId=s',...extra});
for(const [name,wrong,right] of [
 ['رب','ترشی مخلوط با رب گوجه فرنگی 570گرمی','رب گوجه فرنگی 800 گرم'],
 ['تخم مرغ','شامپو تخم مرغی','تخم مرغ بسته 6 عددی'],
 ['تخم مرغ','سفیده تخم مرغ مایع تلاونگ','تخم مرغ بسته 6 عددی'],
 ['تخم‌مرغ','سفیده تخم‌مرغ پاستوریزه 500 گرم','تخم مرغ سفید بسته 6 عددی'],
 ['تخم مرغ','زرده تخم مرغ مایع','تخم مرغ تازه بسته 6 عددی'],
 ['تخم مرغ','پودر تخم مرغ کامل','تخم مرغ بسته 6 عددی'],
 ['تخم مرغ','تخم مرغ کامل مایع','تخم مرغ بسته 6 عددی']
]){
 const item={id:'a',name,quantity:6},rows=[offer(wrong,'wrong',{name_approved:true}),offer(right,'right')];
 assert.equal(auto.hardMismatch(name,wrong),true);
 assert.equal(auto.potentiallyRelevant(name,wrong),false);
 assert.deepEqual(auto.rank(item,rows).map(p=>p.product_id),['right']);
 assert.deepEqual(comparison.options(item,rows).map(p=>p.product_id),['right']);
}
assert.equal(auto.matches('شامپو تخم مرغی','شامپو تخم مرغی 250 میلی لیتر'),true);
assert.equal(auto.matches('ترشی','ترشی مخلوط با رب گوجه فرنگی 570گرمی'),true);
assert.equal(auto.matches('تخم مرغ','تخم مرغ سفید 6 عددی'),true);
assert.equal(auto.matches('سفیده تخم مرغ','سفیده تخم مرغ مایع تلاونگ'),true);
assert.equal(auto.matches('زرده تخم مرغ','زرده تخم مرغ مایع'),true);
assert.equal(auto.matches('تخم مرغ مایع','تخم مرغ کامل مایع'),true);
assert.equal(auto.matches('تخم مرغ مایع','سفیده تخم مرغ مایع تلاونگ'),false);
(async()=>{
 const egg={id:'egg',name:'تخم مرغ',quantity:1};
 const derivative=offer('سفیده تخم مرغ مایع تلاونگ','white',{regular_price:1,name_approved:true});
 const whole=offer('تخم مرغ سفید','whole',{regular_price:100});
 for(const rows of [[derivative,whole],[derivative]]){
  const got=await basket.solve([egg],[{id:egg.id,products:rows}],[],{},{},{repeat_orders:false});
  if(rows.length===2){assert.equal(got.best?.picks[0]?.product.product_id,'whole');assert.equal(got.best.total,100);}
  else{assert.equal(got.best,null);assert.ok(got.unresolved.includes(egg.id));}
 }
 const items=[{id:'milk',name:'شیر',quantity:6,department:'supermarket'}];
 const products=['کاله','میهن'].map((brand,i)=>offer('شیر '+brand+' 1 لیتر','p'+i,{promo_price:400000,amazing:true,post_amazing_price:1000000,post_amazing_verified:true,amazing_remaining:6}));
 const rows=[{id:'milk',products}],quote={source:'digikala-visible-checkout',page_kind:'store',store_id:'s',store_name:'فروشگاه',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:100000}},notices:[]};
 for(const mode of ['best','single'])for(const [label,q,extra,expected,orders,unknown,bounded] of [
  ['unknown',quote,{},2700000,3,3,true],
  ['known',{...quote,fields:{...quote.fields,service_fee:{value:10000}}},{},2730000,3,0,false],
  ['disabled',quote,{repeat_orders:false},4900000,1,1,false]
 ]){
  let status;const got=await basket.solve(items,rows,[q],{},{},{global_store_limit:true,optimizer_focus_mode:mode,preferred_store_mode:mode,payment_mode:'cash',renew_amazing_per_order:true,max_carts:6,...extra},()=>false,()=>{},s=>status=s);
  const p=got[mode];assert.ok(p?.complete,label);assert.equal(p.total,expected,label);assert.equal(p.store_count,1);assert.equal(p.order_count,orders);assert.equal(p.unknown_fees,unknown);assert.equal(got.bounded,bounded);
  assert.equal(p.picks.reduce((n,x)=>n+x.quantity,0),6);assert.equal(p.picks.reduce((n,x)=>n+x.amazing_quantity,0),orders*2);
  if(bounded){assert.equal(got.repeat_unproven,true);assert.equal(got.proven_modes,undefined);assert.equal(status.phase,'repeat-orders-provisional');}
 }
 console.log('PASS: ingredient mismatch and repeated orders with known, unknown and disabled fees');
})().catch(error=>{console.error(error);process.exit(1)});
