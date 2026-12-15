// The same deterministic regressions run in Node and real desktop Chromium.
const node=typeof module!=='undefined'&&typeof require==='function';
const assert=node?require('node:assert/strict'):{
 equal(a,b,message){if(a!==b)throw Error((message||'Equality')+': '+a+' !== '+b);},
 ok(value,message){if(!value)throw Error(message||'Assertion failed');}
};
const basket=node?require('../../cartoptimizer/web/basket-planner.js'):globalThis.CartwiseBasket;
const product=(title,store,price)=>({title,store_name:store,store_id:store,regular_price:price,promo_price:null,url:'https://www.digikalajet.com/search/shop?shopId='+store});
const quote=(store,delivery)=>({source:'digikala-visible-checkout',page_kind:'store',store_name:store,store_id:store,page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:delivery},service_fee:{value:0}},notices:[]});
const runOptimizationRegression=async()=>{
 const timings={};
 const items=[{id:'milk',name:'milk',quantity:1},{id:'rice',name:'rice',quantity:1}],stores=Array.from({length:24},(_,i)=>'store'+i);
 const rows=items.map((item,n)=>({id:item.id,products:stores.map((s,k)=>product(item.name+' 1 '+(n?'kg':'L'),s,k===n?100:k===1-n?150:1000+10*k))}));
 const resources={global_store_limit:true,preferred_store_mode:'best'};
 let started=performance.now();
 const result=await basket.solve(items,rows,stores.map(s=>quote(s,20)),{},{},resources);
 timings.stores={ms:performance.now()-started,nodes:result.nodes};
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
 // Exact count reachability: 14 two-packs plus one three-pack, with a
 // minimum order to keep differently priced candidates in the search.
 const packages=node?require('../../cartoptimizer/web/package-size.js'):globalThis.CartwisePackages,tuna={id:'t',name:'تن ماهی',quantity:9};
 const pack=(i,size,price)=>({...product('تن ماهی برند'+i+' 180 گرم بسته '+size+' عددی','a',price),product_id:'p'+i,store_type:'supermarket'});
 const packFee={...quote('a',0),fields:{delivery_fee:{value:0},service_fee:{value:0},minimum_order:{value:1}}};
 async function packRun(item,products){
  let status;const res=await basket.solve([item],[{id:item.id,products}],[packFee],{},{},{repeat_orders:false},()=>false,()=>{},s=>status=s);
  return {total:res.best?.total??null,pieces:res.best?.picks.reduce((n,p)=>n+packages.units(p.product.title)*p.quantity,0)??null,checked:status.checked};
 }
 started=performance.now();
 const mixed=await packRun(tuna,Array.from({length:14},(_,i)=>pack(i,2,100+i)).concat(pack(14,3,140)));
 timings.mixed={ms:performance.now()-started,checked:mixed.checked};
 assert.equal(mixed.total,420);assert.equal(mixed.pieces,9);
 assert.ok(mixed.checked<=1500,'Expected suffix reachability pruning, got '+mixed.checked+' states (previously 4318)');
 for(let seed=1;seed<=24;seed++){
  const q=3+seed%9,ps=Array.from({length:5},(_,k)=>pack(k,2+(seed+k*3)%5,50+(seed*13+k*17)%90));
  let expected=Infinity;
  function enumerate(i,remaining,cost){
   if(remaining===0){expected=Math.min(expected,cost);return;}
   if(i===ps.length)return;
   const size=packages.units(ps[i].title);
   for(let n=0;n*size<=remaining;n++)enumerate(i+1,remaining-n*size,cost+n*ps[i].regular_price);
  }
  enumerate(0,q,0);
  const actual=await packRun({...tuna,quantity:q},ps);
  assert.equal(actual.total,Number.isFinite(expected)?expected:null,'mixed pack oracle '+seed);
  if(actual.total!==null)assert.equal(actual.pieces,q);
 }
 // Repeated orders: separate fees, thresholds and shared promotion stock.
 async function repeated(qs,base,special,stock,fee,min,free,max=3){
  const items=qs.map((quantity,i)=>({id:'x'+i,name:'کالاx'+i,quantity}));
  const rows=items.map((it,i)=>({id:it.id,products:[{...product(it.name,'shop',base[i]+30),product_id:it.id,store_type:'supermarket',promo_price:special[i],amazing:true,post_amazing_price:base[i],post_amazing_verified:true,amazing_remaining:stock[i]}]}));
  const fees={...quote('shop',fee),fields:{delivery_fee:{value:fee},service_fee:{value:0},minimum_order:{value:min},free_delivery_over:{value:free}}};
  let status;const res=await basket.solve(items,rows,[fees],{},{},{global_store_limit:true,max_carts:max,renew_amazing_per_order:true},()=>false,()=>{},s=>status=s);
  return {total:res.best?.total??null,orders:res.best?.order_count??null,checked:status.checked};
 }
 started=performance.now();
 const split=await repeated([4,4,3],[100,110,120],[10,20,30],[2,2,2],15,100,170,4);
 timings.orders={ms:performance.now()-started,checked:split.checked};
 assert.equal(split.total,660);assert.equal(split.orders,3);
 assert.ok(split.checked<=11000,'Expected cross-partition incumbent pruning, got '+split.checked+' states (originally 116578)');
 // Independent enumeration of labelled physical packages and promotion subsets.
 function orderOracle(qs,base,special,stock,fee,min,free,max){
  const units=qs.flatMap((q,i)=>Array(q).fill(i));
  function price(bins){
   let total=Infinity;const used=stock.map(()=>0);
   function alloc(k,sum){
    if(k===bins.length){total=Math.min(total,sum);return;}
    const counts=qs.map((_,i)=>bins[k].filter(x=>x===i).length),sub=counts.reduce((n,q,i)=>n+q*base[i],0),eligible=counts.map((q,i)=>q&&used[i]<stock[i]?i:-1).filter(i=>i>=0);
    const variants=[[],...eligible.map(i=>[i])];
    for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++)variants.push([eligible[i],eligible[j]]);
    for(const v of variants){
     const net=sub-v.reduce((n,i)=>n+base[i]-special[i],0);if(net<min)continue;
     for(const i of v)used[i]++;alloc(k+1,sum+net+(net>=free?0:fee));for(const i of v)used[i]--;
    }
   }
   alloc(0,0);return total;
  }
  const baseline=price([units]);if(!Number.isFinite(baseline))return null;
  let best={total:baseline,orders:1};
  function partition(i,bins){
   if(i===units.length){
    if(bins.length<2)return;const total=price(bins);
    if(total<baseline&&(total<best.total||total===best.total&&bins.length<best.orders))best={total,orders:bins.length};
    return;
   }
   for(let k=0;k<=Math.min(bins.length,max-1);k++){
    const fresh=k===bins.length;if(fresh)bins.push([]);bins[k].push(units[i]);partition(i+1,bins);bins[k].pop();if(fresh)bins.pop();
   }
  }
  partition(0,[]);return best;
 }
 for(let seed=1;seed<=24;seed++){
  const args=[[2+seed%2,1+seed%3,1],[80,90,100],[10+seed%17,20,30],[1+seed%3,1+seed%2,1],seed%5*12,seed%3*35,100+seed%4*30,3];
  const expected=orderOracle(...args),actual=await repeated(...args);
  assert.equal(actual.total,expected?.total??null,'order oracle '+seed);
  assert.equal(actual.orders,expected?.orders??null,'order count oracle '+seed);
 }
 // Independently enumerate every superset and eligible bundle, including
 // mixed-merchant bundles, to verify every conditional lower bound.
 for(let seed=1;seed<=20;seed++){
  const m=4,size=1<<m,fees=Array.from({length:m},(_,i)=>(seed+i*17)%31);
  const rows=Array.from({length:5},(_,i)=>Array.from({length:9},(_,j)=>({
   mask:1+(seed*13+i*7+j*3)%(size-1),floor:1+(seed*11+i*23+j*17)%100
  })));
  const bounds=await basket.merchantMaskBound(rows,fees);
  for(let i=0;i<=rows.length;i++)for(let prefix=0;prefix<size;prefix++){
   let expected=Infinity;
   for(let mask=0;mask<size;mask++)if((mask&prefix)===prefix){
    let value=fees.reduce((sum,fee,j)=>sum+((mask&(1<<j))?fee:0),0);
    for(const line of rows.slice(i))value+=line.reduce((min,b)=>(b.mask&mask)===b.mask?Math.min(min,b.floor):min,Infinity);
    expected=Math.min(expected,value);
   }
   assert.equal(bounds[i][prefix],expected,'merchant mask oracle '+seed+'/'+i+'/'+prefix);
  }
 }
 // Seven lines, six shops, with missing service charges in every shop.
 // The catalogue is large enough to use the merchant-mask fallback.
 // The independent oracle enumerates shop assignments and bills only
 // known charges; the finance minimum is flat for every possible order.
 const incompleteItems=Array.from({length:7},(_,i)=>({id:'missing'+i,name:'کالا'+String.fromCharCode(97+i),quantity:1,department:'supermarket'}));
 const incompleteStores=Array.from({length:6},(_,i)=>'missing-shop'+i);
 const incompleteRows=incompleteItems.map((it,i)=>({id:it.id,products:incompleteStores.map((s,k)=>({...product(it.name+' 500 گرم',s,200000+(i*19+k*17+i*k*13)%31*10000),store_type:'supermarket'}))}));
 const incompleteQuotes=incompleteStores.map((s,k)=>({...quote(s,10000+k*1000),store_type:'supermarket',fields:{delivery_fee:{value:10000+k*1000}}}));
 let expectedIncomplete=Infinity;
 for(let mask=1;mask<(1<<incompleteStores.length);mask++){
  let total=0;for(let k=0;k<incompleteStores.length;k++)if(mask&(1<<k))total+=310000+k*1000;
  for(const row of incompleteRows)total+=Math.min(...row.products.filter((_,k)=>mask&(1<<k)).map(p=>p.regular_price));
  expectedIncomplete=Math.min(expectedIncomplete,total);
 }
 const focusResources={global_store_limit:true,preferred_store_mode:'best',optimizer_focus_mode:'best',optimizer_defer_larger:true,payment_mode:'installments'};
 let incompleteStatus;const methods=new Set();
 const incomplete=await basket.solve(incompleteItems,incompleteRows,incompleteQuotes,{},{},focusResources,()=>false,()=>{},s=>{incompleteStatus=s;methods.add(s.proof_method);});
 assert.equal(incomplete.best.total,expectedIncomplete,'Incomplete-fee known-amount oracle');
 assert.ok(incomplete.best.unknown_fees>0,'Missing charges must remain unknown');
 assert.ok(methods.has('merchant-mask-bound'),'Expected exact merchant-mask relaxation');
 assert.ok(incomplete.nodes<20000,'Incomplete-fee pruning visited '+incomplete.nodes+' nodes');
 assert.ok(incompleteStatus.proof_method!=='certified','Missing fees must not be certified as a final payable amount');
 // A more expensive fully priced basket must still outrank a cheaper
 // unknown-fee basket, and may not be pruned on the cheaper amount.
 const knownItems=[{id:'one',name:'شیر',quantity:1},{id:'two',name:'رب',quantity:1},{id:'three',name:'خامه',quantity:1}];
 const knownRows=knownItems.map(it=>({id:it.id,products:[product(it.name+' 500 گرم','unknown',100),product(it.name+' 500 گرم','known',1000)]}));
 const known=await basket.solve(knownItems,knownRows,[{...quote('unknown',10),fields:{delivery_fee:{value:10}}},quote('known',10)],{},{},{...focusResources,payment_mode:'cash'});
 assert.equal(known.best.total,3010);assert.equal(known.best.unknown_fees,0);
 timings.incomplete={nodes:incomplete.nodes,mask_pruned:incompleteStatus.merchant_mask_pruned};
 console.log('Merchant-mask oracle, incomplete-fee exact pruning and fully priced priority passed');
 console.log('Exact basket pruning: three benchmarks and 128 oracle comparisons passed');
 return timings;
};
if(node)runOptimizationRegression().then(timings=>console.log(JSON.stringify(timings))).catch(e=>{console.error(e);process.exit(1)});
else globalThis.runOptimizationRegression=runOptimizationRegression;
