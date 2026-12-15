const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const quote={source:'digikala-visible-checkout',page_kind:'store',store_name:'shop',store_id:'s',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:0},service_fee:{value:0}},notices:[]};
const product=(title,id,price)=>({title,product_id:id,regular_price:price,promo_price:null,store_name:'shop',store_id:'s',store_type:'supermarket'});
(async()=>{
 const items=Array.from({length:5},(_,n)=>({id:'i'+n,name:'goods'+n,quantity:1}));
 const rows=items.map(i=>({id:i.id,products:Array.from({length:5},(_,n)=>product(i.name+' 1 L',i.id+'-'+n,100))}));
 const updates=[];let finished=false;
 const final=await basket.solve(items,rows,[quote],{},{},{state_limit:1,solve_ms:1},()=>false,p=>{assert.equal(finished,false);assert.equal(p.searching,true);if(p.best)updates.push(p.best.total);});finished=true;
 assert.ok(final.nodes>1000,'Must explore beyond the former minimum state cap');
 assert.equal(final.bounded,false);assert.equal(final.searching,false);assert.equal(final.best.total,500);
 assert.ok(updates.length);for(let n=1;n<updates.length;n++)assert.ok(updates[n]<=updates[n-1]);
 const varying=rows.map(r=>({...r,products:r.products.map((p,n)=>({...p,regular_price:p.regular_price+n}))}));
 const pruned=await basket.solve(items,varying,[quote]);assert.equal(pruned.best.total,500);assert.ok(pruned.nodes<final.nodes,'A provably dearer branch should be skipped without changing the optimum');
 const realNow=Date.now,epoch=realNow();let clockSteps=0;
 try{Date.now=()=>epoch+(clockSteps++)*1000;const advanced=await basket.solve(items,rows,[quote],{},{},{state_limit:1,solve_ms:1});assert.equal(advanced.best.total,final.best.total);assert.equal(advanced.nodes,final.nodes);assert.ok(advanced.groups[0].elapsed_ms>1);}finally{Date.now=realNow;}
 let stopped=false,incumbent=null;
 await assert.rejects(basket.solve(items,rows,[quote],{},{},{state_limit:1},()=>stopped,p=>{incumbent=p.best;stopped=true;}),/cancelled/);
 assert.ok(incumbent&&incumbent.total===500,'Cancellation keeps a valid published incumbent');
 // A large mixture space must not postpone the first usable basket.
 const many={id:'many',name:'goods',quantity:3},manyRows=[{id:'many',products:Array.from({length:40},(_,n)=>product('goods 1 L','goods-'+n,100+n))}];
 let early=null,checkedBeforeSeed=0,stopping=false;
 await assert.rejects(basket.solve([many],manyRows,[quote],{},{},{},()=>stopping,p=>{if(p.best){early=p.best;stopping=true;}},s=>{checkedBeforeSeed=s.checked;}),/cancelled/);
 assert.equal(early.total,300);assert.equal(early.picks[0].quantity,3);assert.equal(checkedBeforeSeed,0,'Publish before enumerating mixed options');
 const promotions=items.map(i=>({id:i.id,products:[{...product(i.name+' 1 L',i.id,100),promo_price:10,amazing:true,post_amazing_price:100,post_amazing_verified:true}]}));
 const split=await basket.solve(items,promotions,[{...quote,fields:{delivery_fee:{value:5},service_fee:{value:0}}}],{},{},{state_limit:1,max_carts:3,global_store_limit:true});
 assert.equal(split.best.total,65);assert.equal(split.best.order_count,3);assert.equal(split.bounded,false);
 const repeated=items.slice(0,2).map(i=>({...i,quantity:3})),limitedStock=promotions.slice(0,2).map(r=>({...r,products:r.products.map(p=>({...p,amazing_remaining:2}))}));
 const stock=await basket.solve(repeated,limitedStock,[{...quote,fields:{delivery_fee:{value:5},service_fee:{value:0}}}],{},{},{max_carts:3,global_store_limit:true});
 assert.equal(stock.best.total,250);assert.equal(stock.best.order_count,2);assert.ok(stock.best.picks.every(p=>p.amazing_quantity===2));
 const largeList=Array.from({length:7},(_,i)=>({id:'line'+i,name:'goods'+i,quantity:i<2?3:1}));
 const offers=largeList.map((line,i)=>({id:line.id,products:Array.from({length:i<2?13:7},(_,j)=>{
  const p=product(line.name+' 1 L',line.id+'-'+j,10000+j*1000);
  return i<2&&j<2?{...p,amazing:true,promo_price:4000+j*1000,post_amazing_price:p.regular_price,post_amazing_verified:true}:p;
 })}));
 let stats;
 const large=await basket.solve(largeList,offers,[{...quote,fields:{delivery_fee:{value:3000},service_fee:{value:0}}}],{},{},{max_carts:6,global_store_limit:true,payment_mode:'installments'},()=>false,()=>{},s=>stats=s);
 assert.equal(large.best.total,401000);assert.equal(large.best.order_count,1);assert.ok(stats.checked<1000,'Equivalent ordinary packages and unprofitable splits should not multiply the search');
 const threshold=await basket.solve([items[0]],[{id:items[0].id,products:[product('goods0 1 L','cheap',100),product('goods0 1 L','threshold',130)]}], [{...quote,fields:{delivery_fee:{value:60},service_fee:{value:0},free_delivery_over:{value:120}}}]);
 assert.equal(threshold.best.total,130,'A higher package price can save on delivery when a threshold applies');
 console.log('No state/time cutoffs, exhaustive assignments and promotion partitions, live incumbents and cancellation passed');
})().catch(e=>{console.error(e);process.exit(1)});
