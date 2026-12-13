const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js'),cmp=require('../../cartoptimizer/web/comparison.js');
const offer=(title,price,id,extra={})=>({title,regular_price:price,promo_price:null,product_id:id,store_name:'shop',store_id:'s',store_type:'supermarket',...extra});
const quote=()=>({source:'digikala-visible-checkout',page_kind:'store',store_name:'shop',store_id:'s',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:386000},service_fee:{value:0}},notices:[]});
(async()=>{
 const items=[{id:'p',name:'pepsi',quantity:1},{id:'c',name:'coca cola',quantity:1}];
 const rows=items.map((i,n)=>({id:i.id,products:[offer(i.name+' 300 ml',n?550000:500000,i.id+'small'),offer(i.name+' 1.5 L',1221000,i.id+'large',{promo_price:561000,amazing:true,post_amazing_price:1221000,post_amazing_verified:true})]}));
 const run=await basket.solve(items,rows,[quote()],{},{},{solve_ms:800,payment_mode:'installments',selected_stores:['supermarket|id:s']});
 for(const mode of ['best','single','two','three','selected']){
  assert.equal(run[mode].total,1808000,mode);
  assert.equal(run[mode].carts[0].subtotal,1122000,mode);
  assert.ok(run[mode].picks.every(p=>p.total===1500&&p.quantity===1&&p.effective_unit_price===374000),mode);
 }
 const small=cmp.options(items[0],rows[0].products).find(p=>p.product_id==='psmall');
 const manual=await basket.solve(items,rows,[quote()],{p:small.key},{},{solve_ms:800});
 assert.equal(manual.best.picks.find(p=>p.item_id==='p').product.product_id,'psmall','Manual choices remain locked');
 const unknown=offer('pepsi 1.5 L',1221000,'unknown',{promo_price:561000,amazing:true,post_amazing_verified:false,regular_verified:false});
 const demand=[{...items[0],quantity:3}],unknownRows=[{id:'p',products:[unknown]}];
 assert.equal((await basket.solve(demand,unknownRows,[quote()])).best,null,'Unknown fallback price cannot be used');
 const knownAlternative=offer('pepsi 1.5 L',900000,'known');
 const fallback=await basket.solve(demand,[{id:'p',products:[unknown,knownAlternative]}],[quote()]);
 assert.ok(fallback.best&&!fallback.best.price_unknown,'Known allocations survive when an unknown option is excluded');
 // When neither basket improves every line, compare their actual bills.
 // Reversing line order must not change the result.
 const options=items.map((i,n)=>({id:i.id,products:[offer(i.name+' 1 L',n?120:50,i.id+'a'),{...offer(i.name+' 1 L',n?60:100,i.id+'b'),store_id:'b',store_name:'other'}]}));
 const qb={...quote(),store_id:'b',store_name:'other'};
 const fees=[quote(),qb].map(q=>({...q,fields:{delivery_fee:{value:0},service_fee:{value:0}}}));
 for(const list of [items,[...items].reverse()]){const r=await basket.solve(list,options,fees,{},{},{solve_ms:800});assert.equal(r.single.total,160);assert.equal(r.best.total,110);}
 console.log('Per-line unit dominance, actual payable tie-break, 300ml/1.5L regression, selected stores and manual locks passed');
})().catch(e=>{console.error(e);process.exit(1)});
