/* Large deterministic benchmark: same offers and costs for all worker counts.
 * Ordinary offers with known fixed fees, 3 stores per department, 5 SKUs per
 * store and line. The independent oracle enumerates store subsets only. */
(function(root){
 'use strict';
 function fixture(n,single=false){
  const departments=single?['supermarket']:['supermarket','produce','bakery','pastry'];
  const items=[],rows=[],quotes=[],expectedByDept=new Map();
  const stamp=new Date().toISOString();
  for(let i=0;i<n;i++){
   const dept=departments[i%departments.length],name='sample'+String.fromCharCode(97+Math.floor(i/26))+String.fromCharCode(97+i%26),id='line'+i;
   const costs=[0,1,2].map(k=>1000+17*i+((k+3-Math.floor(i/departments.length)%3)%3)*190);
   items.push({id,name,quantity:1,department:dept});
   rows.push({id,products:costs.flatMap((price,k)=>Array.from({length:5},(_,sku)=>({
    title:name+' brand'+String.fromCharCode(97+sku)+' 1 kg',product_id:id+'-'+k+'-'+sku,
    store_id:dept+'-'+k,store_name:dept+' shop '+k,store_type:dept,
    regular_price:price+sku*13,promo_price:null
   })))});
   if(!expectedByDept.has(dept))expectedByDept.set(dept,[]);
   expectedByDept.get(dept).push(costs);
  }
  for(const dept of departments)for(let k=0;k<3;k++)quotes.push({
   source:'digikala-visible-checkout',page_kind:'store',store_id:dept+'-'+k,
   store_name:dept+' shop '+k,store_type:dept,page_url:'https://www.digikalajet.com/search/shop',
   captured_at:stamp,fields:{delivery_fee:{value:40+15*k},service_fee:{value:10}},notices:[]
  });
  // Independent exact fixed-fee minimization by enumerating each of the
  // seven nonempty store subsets, then combining under the global cap.
  let dp=new Map([[0,0]]);
  for(const costs of expectedByDept.values()){
   const next=new Map();
   for(let mask=1;mask<8;mask++){
    const stores=[0,1,2].filter(k=>mask&(1<<k));
    const total=costs.reduce((sum,line)=>sum+Math.min(...stores.map(k=>line[k])),0)+stores.reduce((sum,k)=>sum+50+15*k,0);
    for(const [count,value] of dp){
     const key=count+stores.length;next.set(key,Math.min(next.get(key)??Infinity,value+total));
    }
   }
   dp=next;
  }
  const cap=k=>{const values=[...dp].filter(([n])=>n<=k).map(([,v])=>v);return values.length?Math.min(...values):null;};
  return {name:single?n+' supermarket items':n+' mixed-department items',n,offers:n*15,departments:departments.length,
   args:[items,rows,quotes,{},{},{global_store_limit:true,repeat_orders:false,preferred_store_mode:'best'}],
   expected:{best:cap(Infinity),single:cap(1),two:cap(2),three:cap(3)}};
 }
 function verify(result,scenario){
  for(const [mode,cost] of Object.entries(scenario.expected)){
   if((result[mode]?.total??null)!==cost)throw Error(scenario.name+' '+mode+': expected '+cost+', got '+result[mode]?.total);
   if(cost!==null&&(!result[mode].complete||result[mode].unknown_fees))throw Error('Incomplete or unpriced result');
  }
  if(result.best.picks.length!==scenario.n)throw Error('Missing items');
 }
 async function measure(solver,scenario,mode,rounds=3){
  const worker=mode!=='serial',args=scenario.args.slice();args[5]={...args[5],...(worker?{optimizer_workers:mode}:{})};
  const times=[];let nodes,checked,parallelEvents=0;
  for(let run=-1;run<rounds;run++){
   let final,parallel=0;
   const start=performance.now();
   const result=await (worker?solver.solveInWorker:solver.solve)(...args,()=>false,()=>{},s=>{final=s;if(s.parallel_group)parallel++;});
   const elapsed=performance.now()-start;
   verify(result,scenario);
   if(nodes!==undefined&&(nodes!==result.nodes||checked!==final.checked))throw Error('Non-deterministic work count');
   nodes=result.nodes;checked=final.checked;
   if(run>=0){times.push(elapsed);parallelEvents+=parallel;}
  }
  times.sort((a,b)=>a-b);
  return {mode,median_ms:times[Math.floor(times.length/2)],min_ms:times[0],max_ms:times[times.length-1],times_ms:times,nodes,checked,parallel_events:parallelEvents,cost:scenario.expected.best};
 }
 root.CartwiseLargeBenchmark={fixture,verify,measure};
})(globalThis);
