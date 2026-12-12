const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const item=(id,name)=>({id,name,quantity:1}),product=(title,store,price)=>({title,store_name:store,store_id:store,regular_price:price,promo_price:null,url:'https://www.digikalajet.com/search/shop?shopId='+store});
const quote=(store,delivery=200,extra={})=>({source:'digikala-visible-checkout',page_kind:'store',store_name:store,store_id:store,page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:delivery},service_fee:{value:0},...extra},notices:[]});
(async()=>{
 const items=[item('m','شیر 1 لیتر'),item('b','نان 1 کیلوگرم')],results=[{id:'m',products:[product('شیر 1 لیتر','a',50),product('شیر 1 لیتر','b',130)]},{id:'b',products:[product('نان 1 کیلوگرم','a',1000),product('نان 1 کیلوگرم','b',100)]}];
 const first=await basket.solve(items,results,[quote('a'),quote('b')]);
 assert.equal(first.best.total,430);assert.equal(first.best.carts.length,1);assert.equal(first.single.total,430);assert.equal(first.best.unknown_fees,0);
 assert.equal(first.unit.carts.length,2);assert.equal(first.unit.total,550);
 for(const mode of ['best','single','two','three'])assert.equal(first[mode].total,430,mode);
 const sameItem=[item('x','شیر 1 لیتر')],sameRows=[{id:'x',products:[product('شیر 1 لیتر','a',100),product('شیر 1 لیتر','b',110)]}];
 const shipping=await basket.solve(sameItem,sameRows,[quote('a',40),quote('b',10)],{},{},{selected_stores:['supermarket|id:a','supermarket|id:b']});
 for(const mode of ['best','single','two','three','selected']){assert.equal(shipping[mode].total,120,mode);assert.equal(shipping[mode].picks[0].product.store_id,'b');}
 assert.equal(shipping.unit.total,140,'Individual product unit-price ranking is preserved');
 const allFees=await basket.solve(sameItem,sameRows,[quote('a',0,{service_fee:{value:5},packaging_fee:{value:7},processing_fee:{value:8},tax_fee:{value:10}}),quote('b',0)]);
 for(const mode of ['best','single','two','three'])assert.equal(allFees[mode].total,110,mode+' includes all observed charges');
 const incomplete=await basket.solve(sameItem,sameRows,[quote('b',10)]);
 assert.equal(incomplete.best.total,120);assert.equal(incomplete.best.unknown_fees,0,'Unknown delivery is not a confirmed saving');
 const missingTax={...quote('a',0),unknown_fields:['tax_fee']};
 const uncertain=await basket.solve(sameItem,sameRows,[missingTax]);assert.equal(uncertain.unit.carts[0].extra_fees.tax_fee,null);assert.ok(uncertain.unit.unknown_fees);
 const unknown=await basket.solve(items,results,[]);assert.ok(unknown.best.unknown_fees>0);assert.equal(unknown.best.carts[0].delivery_fee,null);
 // Store fee observations have a seven-day lifetime; cart observations have a separate shorter lifetime.
 const recent=quote('a');recent.captured_at=new Date(Date.now()-3600000).toISOString();
 const recentPlan=await basket.solve(items,results,[recent]);assert.equal(recentPlan.best.unknown_fees,0);assert.equal(recentPlan.best.carts[0].delivery_fee,200);
 const stale=quote('a');stale.captured_at=new Date(Date.now()-8*86400000).toISOString();
 const expired=await basket.solve(items,results,[stale]);assert.ok(expired.best.unknown_fees);assert.ok(expired.best.carts.every(c=>c.delivery_fee===null),'Expired store fees must not contribute to payable totals');
 const many=Array.from({length:35},(_,n)=>product('شیر 1 لیتر نمونه '+n,'a',n===34?10:1000));
 assert.equal((await basket.solve([items[0]],[{id:'m',products:many}],[quote('a',0)])).best.total,10,'No top-20 truncation');
 const four=[item('a','شیر'),item('b','نان'),item('c','پنیر'),item('d','ماست')],separate=four.map(i=>({id:i.id,products:[product(i.name,i.id,100)]}));
 assert.equal((await basket.solve(four,separate,[],{},{},{workers:1,max_carts:3})).best,null);
 const adaptive=await basket.solve(four,separate,[],{},{},{workers:2,max_carts:4});assert.equal(adaptive.best.carts.length,4);
 assert.equal((await basket.solve(four,separate,[],{},{},{workers:1,max_carts:4})).best.carts.length,4,'Reducing search concurrency preserves the optimizer store budget');
 assert.equal((await basket.solve(four,separate,[],{},{},{workers:2,max_carts:4,auto_expand:false})).best,null);
 // New global cap spans departments, and unlimited has no hardware merchant cap.
 const globalItems=[{...item('x','شیر 1 لیتر'),department:'supermarket'},{...item('y','شیرینی 1 کیلوگرم'),department:'pastry'}];
 const globalRows=[{id:'x',products:[{...product('شیر 1 لیتر','a',100),store_type:'supermarket'}]},{id:'y',products:[{...product('شیرینی 1 کیلوگرم','b',100),store_type:'pastry'}]}];
 const globalPlan=await basket.solve(globalItems,globalRows,[],{},{},{global_store_limit:true,solve_ms:800});
 assert.equal(globalPlan.single,null);assert.equal(globalPlan.two.store_count,2);assert.equal(globalPlan.best.store_count,2);
 const seven=Array.from({length:7},(_,i)=>({...item('u'+i,'شیر'),department:'supermarket'}));
 const sevenRows=seven.map(i=>({id:i.id,products:[product('شیر 1 لیتر',i.id,100)]}));
 const unlimited=await basket.solve(seven,sevenRows,[],{},{},{global_store_limit:true,max_carts:3,preferred_store_mode:'best',solve_ms:800});
 assert.equal(unlimited.best.store_count,7);assert.equal(unlimited.best.complete,true);assert.equal(unlimited.three,null);
 const minimum=await basket.solve([items[0]],[{id:'m',products:[product('شیر 1 لیتر کم','a',50),product('شیر 1 لیتر کافی','a',150)]}],[quote('a',20,{minimum_order:{value:100}})]);assert.equal(minimum.best.total,170);
 // Independent enumeration: merchant assignment + separately charged store fees.
 for(let seed=1;seed<=15;seed++){
  const is=[item('m','شیر'),item('b','نان'),item('c','پنیر')],rs=is.map((i,n)=>({id:i.id,products:['a','b','c'].map((store,k)=>product(i.name,store,10+(seed*17+n*13+k*29)%100))}));
  const winners=new Map();for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let c=0;c<3;c++){const picks=[a,b,c],stores=new Set(picks),key=[...stores].sort().join(',');const cost=picks.reduce((sum,k,n)=>sum+rs[n].products[k].regular_price,0)+stores.size*30,score=picks.reduce((sum,k,n)=>sum+rs[n].products[k].regular_price,0),old=winners.get(key);if(!old||score<old.score-1e-9||Math.abs(score-old.score)<1e-9&&cost<old.cost)winners.set(key,{cost,score});}const expected=Math.min(...[...winners.values()].map(v=>v.cost));
  const got=await basket.solve(is,rs,['a','b','c'].map(s=>quote(s,30)),{},{},{state_limit:80000,solve_ms:800});assert.equal(got.best.total,expected);assert.equal(got.three.total,expected);
 }
 const large=Array.from({length:15},(_,n)=>item('item'+n,'کالا'+n)),largeRows=large.map((i,n)=>({id:i.id,products:[product(i.name,'unique'+n,1),product(i.name,n<8?'sharedA':'sharedB',2)]}));
 const cover=await basket.solve(large,largeRows,[],{},{},{state_limit:1000,solve_ms:50});assert.ok(cover.best);assert.ok(cover.best.carts.length<=3,'Shared-store seed prevents a false no-plan result');
 const free=await basket.solve(items,results,[quote('a',200,{free_delivery_over:{value:1000}}),quote('b',200,{free_delivery_over:{value:200}})]);assert.equal(free.single.carts[0].delivery_fee,0);assert.equal(free.best.total,230);
 // Product/package choice within the same merchant is always unit-price-first.
 const sized=await basket.solve([item('r','برنج 1 کیلوگرم')],[{id:'r',products:[product('برنج 1 کیلوگرم','a',100),product('برنج 2 کیلوگرم','a',150)]}],[quote('a',20)]);
 for(const mode of ['best','single','two','three']){assert.equal(sized[mode].picks[0].total,2000,mode);assert.equal(sized[mode].total,170,mode);}assert.equal(sized.unit.picks[0].total,2000);assert.equal(sized.unit.total,170);
 // The cheaper small pack cannot displace the unit-price winner within a store;
 // however a competing store's complete basket can beat that winner on fees.
 const sizeRows=[{id:'r',products:[product('برنج 1 کیلوگرم','a',100),product('برنج 2 کیلوگرم','a',150),product('برنج 1 کیلوگرم','b',160)]}];
 const sizeItems=[item('r','برنج 1 کیلوگرم')];
 let byStore=await basket.solve(sizeItems,sizeRows,[quote('a',20),quote('b',30)]);assert.equal(byStore.best.total,170);assert.equal(byStore.best.picks[0].total,2000);
 byStore=await basket.solve(sizeItems,sizeRows,[quote('a',80),quote('b',10)]);assert.equal(byStore.best.total,230);assert.equal(byStore.best.picks[0].product.store_id,'a');assert.equal(byStore.unit.picks[0].total,2000);
 // Regression: a smaller sticker price must not beat cheaper milk per litre.
 const milkRows=[{id:'m',products:[product('شیر 2 لیتر','a',1000000),product('شیر 200 میلی لیتر','b',400000)]}];
 const milk=[item('m','شیر')];
 for(const [fee,store,score] of [[0,'a',500000],[1499999,'a',1999999],[1500001,'b',2000000]]){
  const got=await basket.solve(milk,milkRows,[quote('a',fee),quote('b',0)],{},{},{selected_stores:['supermarket|id:a','supermarket|id:b']});
  assert.equal(got.unit.unit_score,500000);assert.equal(got.unit.picks[0].product.store_id,'a');
  for(const mode of ['best','single','two','three','selected']){assert.equal(got[mode].picks[0].product.store_id,store,mode);assert.equal(got[mode].optimization_score,score,mode);}
 }
 // Absolute unit-price sums must not turn into equal relative-price ratios.
 const ratioItems=[item('m','شیر'),item('r','برنج 1 کیلوگرم')],ratioRows=[{id:'m',products:[product('شیر 1 لیتر','a',500000),product('شیر 1 لیتر','b',1000000)]},{id:'r',products:[product('برنج 1 کیلوگرم','a',2000000),product('برنج 1 کیلوگرم','b',1300000)]}];
 const ratio=await basket.solve(ratioItems,ratioRows,[quote('a',0),quote('b',0)]);
 assert.equal(ratio.single.picks[0].product.store_id,'b');assert.equal(ratio.single.unit_score,2300000);assert.equal(ratio.unit.unit_score,1800000);
 // The fee-adjusted winner can differ from the unit-only winner at the same merchant.
 const threshold=await basket.solve(milk,[{id:'m',products:[product('شیر 1 لیتر','a',500000),product('شیر 2 لیتر','a',1200000)]}],[quote('a',200000,{free_delivery_over:{value:1000000}})]);
 assert.equal(threshold.unit.unit_score,500000);assert.equal(threshold.best.unit_score,600000);assert.equal(threshold.best.optimization_score,600000);assert.equal(threshold.best.total,1200000);
 // Preserve requested consumer pieces across different package sizes.
 const demand=[{id:'t',name:'دستمال کاغذی',quantity:3}],tissues=[{id:'t',products:[product('دستمال کاغذی 200 برگ بسته 10 عددی','a',100),product('دستمال کاغذی 200 برگ بسته 3 عددی','a',500),product('دستمال کاغذی 200 برگ','b',200)]}];
 for(const mode of ['best','single','two','three']){const v=(await basket.solve(demand,tissues))[mode];assert.equal(v.picks[0].consumer_total,3);assert.match(v.picks[0].product.title,/3 عددی/);}
 await assert.rejects(basket.solve(items,results,[],{},{},{},()=>true),/cancelled/);
 console.log('Multi-store fees, whole quantities, >20 candidates, minimum orders, hardware expansion and independent assignment oracle passed');
})().catch(e=>{console.error(e);process.exit(1)});
