/* Exact threshold and mixed-line regression plus interactive proof control. */
(function(root){
 'use strict';
 function item(i,quantity=1){return {id:'l'+i,name:'کالا'+String.fromCharCode(97+i),quantity,department:'supermarket'};}
 function product(it,s,sku,base,saving){
  return {title:it.name+' برند '+sku+' 500 گرم',product_id:it.id+'-'+s+'-'+sku,store_id:'s'+s,
   store_name:'فروشگاه '+s,store_type:'supermarket',regular_price:base+100,promo_price:saving?base-saving:base,
   ...(saving?{amazing:true,post_amazing_price:base,post_amazing_verified:true,amazing_remaining:1}:{})};
 }
 function quote(s,fees){return {source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',
  captured_at:new Date().toISOString(),store_id:'s'+s,store_name:'فروشگاه '+s,store_type:'supermarket',
  fields:Object.fromEntries(Object.entries(fees).map(([k,value])=>[k,{value}])),notices:[]};}
 const resources={global_store_limit:true,repeat_orders:false,preferred_store_mode:'best',
  optimizer_focus_mode:'best',optimizer_defer_larger:true};
 function thresholdFixture(n=6){
  const items=Array.from({length:n},(_,i)=>item(i));
  const rows=items.map((it,i)=>({id:it.id,products:Array.from({length:n*4},(_,j)=>{
   const s=Math.floor(j/4),sku=j%4;return product(it,s,sku,(s===i?0:10000)+200+100*sku,sku<2?100:0);
  })}));
  const quotes=items.map((_,s)=>quote(s,{delivery_fee:500,service_fee:15,minimum_order:251,free_delivery_over:351}));
  // Each line's own merchant offers a 400-rial ordinary product that
  // qualifies for free delivery. All other merchants charge >10,000.
  return {args:[items,rows,quotes,{},{},resources],expected:415*n};
 }
 async function threshold(solver){
  const f=thresholdFixture(),methods=new Set();let status;
  const start=performance.now(),got=await solver.solve(...f.args,()=>false,()=>{},s=>{status=s;if(s.proof_method)methods.add(s.proof_method);});
  if(got.best?.total!==f.expected||got.nodes!==0||!methods.has('exact-merchant-orders')||status.proof_method!=='certified')
   throw Error('Exact merchant order regression '+JSON.stringify({expected:f.expected,actual:got.best?.total,nodes:got.nodes,methods:[...methods]}));
  return {cost:got.best.total,nodes:got.nodes,proof_states:status.proof_states,elapsed_ms:performance.now()-start};
 }
 async function mixed(solver){
  let certified=0;
  for(let seed=1;seed<=12;seed++){
   const items=Array.from({length:5},(_,i)=>item(i,i===0?2:1));
   const rows=items.map((it,i)=>({id:it.id,products:Array.from({length:6},(_,j)=>{
    const s=Math.floor(j/2),sku=j%2,base=70+(seed*13+i*19+s*17+sku*11)%90;
    return product(it,s,sku,base,sku===0?30:0);
   })}));
   const fees=Array.from({length:3},(_,s)=>({delivery_fee:25+s*10,service_fee:5,minimum_order:100+seed%40,free_delivery_over:200+s*30}));
   let expected=Infinity;
   function bill(picks){
    const groups=new Map();
    for(const p of picks){if(!groups.has(p.store_id))groups.set(p.store_id,[]);groups.get(p.store_id).push(p);}
    let total=0;
    for(const [key,ps] of groups){
     const f=fees[Number(key.slice(1))],base=ps.reduce((n,p)=>n+(p.amazing?p.post_amazing_price:p.promo_price),0);
     const savings=[...new Map(ps.filter(p=>p.amazing).map(p=>[p.product_id,p.post_amazing_price-p.promo_price])).values()];
     let best=Infinity;
     for(let mask=0;mask<(1<<savings.length);mask++){
      let slots=0,subtotal=base;for(let j=0;j<savings.length;j++)if(mask&(1<<j)){slots++;subtotal-=savings[j];}
      if(slots>2||subtotal<f.minimum_order)continue;
      best=Math.min(best,subtotal+f.service_fee+(subtotal>=f.free_delivery_over?0:f.delivery_fee));
     }
     total+=best;
    }
    expected=Math.min(expected,total);
   }
   function visit(i,chosen){
    if(i===rows.length){bill(chosen);return;}
    const ps=rows[i].products;
    if(items[i].quantity===1)for(const p of ps)visit(i+1,[...chosen,p]);
    else for(let j=0;j<ps.length;j++)for(let k=j;k<ps.length;k++)visit(i+1,[...chosen,ps[j],ps[k]]);
   }
   visit(0,[]);
   let lower=0;
   const got=await solver.solve(items,rows,fees.map((f,s)=>quote(s,f)),{},{},resources,()=>false,()=>{},s=>{
    if(Number.isFinite(s.lower_bound))lower=Math.max(lower,s.lower_bound);
   });
   if(got.best?.total!==expected||lower>expected)throw Error('Mixed bundle bound '+seed+': '+JSON.stringify({expected,actual:got.best?.total,lower}));
   if(got.nodes===0)certified++;
  }
  return {cases:12,certified_without_dfs:certified};
 }
 async function pause(solver){
  const fixture=thresholdFixture(10),args=fixture.args.slice();
  // The final retrieval deadline is authoritative, even if the first
  // feasible basket is only published after it has elapsed.
  args[5]={...args[5],optimizer_proof_pause_ms:30000,optimizer_proof_deadline:Date.now()-1,optimizer_workers:1};
  let paused,signal;const wait=new Promise(resolve=>signal=resolve);
  let progress,completed=false,updates=0;
  const task=solver.solveInWorker(...args,()=>false,p=>{progress=p;updates++;},s=>{updates++;if(s.phase==='paused'){paused=s;signal();}});
  const completion=task.then(result=>{completed=true;return result;});
  let timer;
  try{
   await Promise.race([wait,completion.then(()=>{throw Error('Proof finished before pause fixture paused');}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Pause timeout')),30000);})]);
   if(completed||!progress?.best?.complete||!progress.searching||!paused)throw Error('No usable provisional basket');
   const count=updates;await new Promise(resolve=>setTimeout(resolve,150));
   if(updates!==count||completed)throw Error('Proof continued while paused');
   task.resumeProof();
   const got=await completion;
   if(got.best?.total!==fixture.expected||got.searching)throw Error('Resumed proof mismatch');
   const previewArgs=fixture.args.slice();previewArgs[5]={...previewArgs[5],optimizer_proof_pause_ms:0,optimizer_proof_deadline:null};
   const preview=await solver.solveInWorker(...previewArgs,()=>false,()=>{},s=>{if(s.phase==='paused')throw Error('Search preview must not pause');});
   if(preview.best.total!==fixture.expected)throw Error('Preview calculation changed');
   return {paused:true,resumed:true,preview_no_pause:true,cost:got.best.total};
  }finally{clearTimeout(timer);task.resumeProof();}
 }
 root.CartwiseConvergenceRegression={threshold,mixed,pause,thresholdFixture};
})(globalThis);
