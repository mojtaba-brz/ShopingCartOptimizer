// Exhaustive small-catalogue reference: product choices, package partitions,
// promotion placement, per-order fees and the two independent objectives.
const assert=require('node:assert/strict');
const basket=require('../../cartoptimizer/web/basket-planner.js');
const cmp=require('../../cartoptimizer/web/comparison.js');
const quote=fee=>({source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_id:'s',store_name:'shop',store_type:'supermarket',fields:{delivery_fee:{value:fee},service_fee:{value:0}},notices:[]});

function reference(items,rows,fee){
 let winner=null,unit=null;
 function better(a,b,key){return !b||a[key]<b[key]-1e-9||Math.abs(a[key]-b[key])<1e-9&&a.total<b.total;}
 function price(chosen,bins){
  let best=null;
  function promos(i,slots,costs){
   if(i===chosen.length){
    const goods=costs.reduce((a,b)=>a+b,0),total=goods+fee*bins.length,score=costs.reduce((sum,c,n)=>sum+c/items[chosen[n].line].quantity,0),v={total,score,objective:score+fee*bins.length};
    if(!best||total<best.total||total===best.total&&score<best.score)best=v;
    return;
   }
   const {p,quantity}=chosen[i],base=p.amazing?p.post_amazing_price:p.promo_price??p.regular_price;
   function allocate(order,discounts){
    if(order===bins.length){costs[i]=base*quantity-discounts*(base-(p.promo_price??base));promos(i+1,slots,costs);return;}
    allocate(order+1,discounts);
    if(p.amazing&&bins[order].includes(i)&&slots[order]<2){
     slots[order]++;
     allocate(order+1,discounts+1);
     slots[order]--;
    }
   }
   allocate(0,0);
  }
  promos(0,bins.map(()=>0),[]);return best;
 }
 function evaluate(chosen){
  const units=chosen.flatMap((part,i)=>Array(part.quantity).fill(i)),base=price(chosen,[units]);let fixed=base;
  function partition(i,bins){
   if(i===units.length){if(bins.length<2)return;const v=price(chosen,bins);if(v.total<base.total&&(v.total<fixed.total||v.total===fixed.total&&v.score<fixed.score))fixed=v;return;}
   for(let j=0;j<=Math.min(bins.length,2);j++){const fresh=j===bins.length;if(fresh)bins.push([]);bins[j].push(units[i]);partition(i+1,bins);bins[j].pop();if(fresh)bins.pop();}
  }
  partition(0,[]);if(better(fixed,winner,'objective'))winner=fixed;if(better(fixed,unit,'score'))unit=fixed;
 }
 function products(i,chosen){if(i===items.length){evaluate(chosen);return;}for(let q=0;q<=items[i].quantity;q++){const parts=rows[i].products.map((p,n)=>({p,line:i,quantity:n===0?q:items[i].quantity-q})).filter(x=>x.quantity);products(i+1,[...chosen,...parts]);}}
 products(0,[]);return {winner,unit};
}
(async()=>{
 for(let seed=0;seed<8;seed++){
  const items=[0,1,2].map(n=>({id:'i'+n,name:'item'+n,quantity:n===0&&seed%2?2:1}));
  const rows=items.map((item,n)=>({id:item.id,products:[
   {title:item.name,product_id:'special'+n,store_id:'s',store_name:'shop',store_type:'supermarket',regular_price:120+n*10,promo_price:10+seed*3+n*5,amazing:true,post_amazing_price:90+n*10,post_amazing_verified:true},
   {title:item.name,product_id:'ordinary'+n,store_id:'s',store_name:'shop',store_type:'supermarket',regular_price:65+((seed+n)*11)%45,promo_price:null,amazing:false}
  ]}));
  const fee=seed%3*8,expected=reference(items,rows,fee),actual=await basket.solve(items,rows,[quote(fee)],{},{},{state_limit:80000,solve_ms:800,global_store_limit:true,max_carts:3});
  assert.ok(!actual.bounded,'Reference case must be fully explored');
  for(const mode of ['best','single','two','three'])assert.ok(Math.abs(actual[mode].optimization_score-expected.winner.objective)<1e-9,`objective seed ${seed} ${mode}: ${actual[mode].optimization_score} vs ${expected.winner.objective}`);
  assert.ok(Math.abs(actual.unit.unit_score-expected.unit.score)<1e-9,`unit objective seed ${seed}`);
  for(const p of rows[0].products){const key=cmp.options(items[0],rows[0].products).find(x=>x.product_id===p.product_id).key,manual=await basket.solve(items,rows,[quote(fee)],{[items[0].id]:key},{},{state_limit:80000,solve_ms:800,global_store_limit:true,max_carts:3});assert.ok(actual.best.optimization_score<=manual.best.optimization_score+1e-9,`automatic/manual seed ${seed}`);}
 }
 console.log('Exhaustive product choices, package partitions, distinct promotions, fees and automatic/manual objectives passed');
})().catch(error=>{console.error(error);process.exit(1);});
