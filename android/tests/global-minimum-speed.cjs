const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const product=(title,store,price)=>({title,store_name:store,store_id:store,regular_price:price,promo_price:null,url:'https://www.digikalajet.com/search/shop?shopId='+store});
const quote=(store,delivery)=>({source:'digikala-visible-checkout',page_kind:'store',store_name:store,store_id:store,page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:delivery},service_fee:{value:0}},notices:[]});
(async()=>{
 const items=[{id:'milk',name:'milk',quantity:1},{id:'rice',name:'rice',quantity:1}],stores=Array.from({length:24},(_,i)=>'store'+i);
 const rows=items.map((item,n)=>({id:item.id,products:stores.map((s,k)=>product(item.name+' 1 '+(n?'kg':'L'),s,k===n?100:k===1-n?150:1000+10*k))}));
 const resources={global_store_limit:true,preferred_store_mode:'best'};
 const result=await basket.solve(items,rows,stores.map(s=>quote(s,20)),{},{},resources);
 assert.equal(result.best.total,240);assert.equal(result.single.total,270);assert.equal(result.two.total,240);assert.equal(result.best.unknown_fees,0);
 // Deterministic work budget: the old solver visited 601 basket nodes.
 assert.ok(result.nodes<=100,'Expected cardinality pruning, got '+result.nodes+' basket nodes');
 for(let seed=1;seed<=20;seed++){
  const small=stores.slice(0,4),its=[...items,{id:'tea',name:'tea',quantity:1}];
  const rs=its.map((i,n)=>({id:i.id,products:small.filter((_,k)=>(seed+n+k)%7!==0).map((s,k)=>product(i.name+' 1 '+(n===0?'L':'kg'),s,10+(seed*13+n*23+k*17)%90))}));
  const qs=small.map((s,k)=>quote(s,10+k*5)),expected=[Infinity,Infinity,Infinity,Infinity];
  // Independent exhaustive enumeration with store fees, no planner internals.
  for(const p of rs[0].products)for(const q of rs[1].products)for(const r of rs[2].products){
   const ss=new Set([p.store_id,q.store_id,r.store_id]),total=p.regular_price+q.regular_price+r.regular_price+[...ss].reduce((n,s)=>n+10+small.indexOf(s)*5,0);
   for(let cap=ss.size;cap<=3;cap++)expected[cap]=Math.min(expected[cap],total);
  }
  const got=await basket.solve(its,rs,qs,{},{},resources);
  for(const [mode,cap] of [['single',1],['two',2],['three',3],['best',3]])assert.equal(got[mode]?.total??Infinity,expected[cap],seed+' '+mode);
 }
 console.log('Exact basket cardinality pruning: benchmark and 80 oracle comparisons passed');
})().catch(e=>{console.error(e);process.exit(1)});
