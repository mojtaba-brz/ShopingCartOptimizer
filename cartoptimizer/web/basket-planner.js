/* Cooperative, cancellable multi-store planning. All matching offers participate;
 * only unlike units and unidentifiable merchants are excluded from basket grouping. */
(function(root){
 'use strict';
 const cmp=root.CartwiseComparison||(typeof require!=='undefined'?require('./comparison.js'):null),a=root.CartwiseAuto||(typeof require!=='undefined'?require('./auto-planner.js'):null),checkout=root.CartwiseCheckout||(typeof require!=='undefined'?require('./checkout.js'):null);
 const types=root.CartwiseTypes||(typeof require!=='undefined'?require('./retail-types.js'):null);
 const pricing=root.CartwisePricing||(typeof require!=='undefined'?require('./offer-pricing.js'):null);
 const packages=root.CartwisePackages||(typeof require!=='undefined'?require('./package-size.js'):null);
 const parts=p=>p.parts||[p],storeKeys=p=>[...new Set(parts(p).map(x=>x.store_key))];
 const norm=a.normalize;
 const fullyPriced=plan=>!plan.unknown_fees&&!plan.price_unknown;
 // This is a conservative retained-object budget, not a measured heap size.
 // A capacity stop is explicitly incomplete; it must never certify a minimum.
 const memoryError='OPTIMIZER_MIXTURE_CAPACITY';
 const MiB=1024*1024;
 // Browser RAM and heap telemetry are optional and approximate. A worker
 // may not expose performance.memory: the page snapshot is a fallback,
 // not a measurement of the worker's own heap.
 function memoryProfile(env=root){
  const n=env.navigator||{},m=env.performance?.memory;
  const mobile=env.location?.hostname==='appassets.androidplatform.net'||/Android|iPhone|iPad|Mobile/i.test(n.userAgent||'');
  const device=Number(n.deviceMemory),limit=Number(m?.jsHeapSizeLimit),used=Number(m?.usedJSHeapSize);
  return {mobile,...(Number.isFinite(device)&&device>0?{deviceGiB:device}:{}),
   ...(Number.isFinite(limit)&&limit>0&&Number.isFinite(used)&&used>=0&&used<=limit?{heapLimit:limit,heapUsed:used}:{})};
 }
 // Multiple DP frontiers and their reconstruction paths coexist. Allow a
 // conservative 4 KiB per state of the largest individual frontier; this
 // is an estimate, not a measured JS heap size.
 function bulkStateLimit(capacity){return Math.max(0,Math.floor(capacity/4096));}
 function mixedBudget(resources={},env=root,retained=0){
  // Explicit limits remain deterministic for reproducible diagnostics/tests.
  const explicit=Number(resources.optimizer_mixed_memory_budget);
  if(Number.isSafeInteger(explicit)&&explicit>=1024)return explicit;
  const initial=resources.optimizer_memory_profile||{},live=memoryProfile(env);
  const mobile=initial.mobile===true||live.mobile;
  const device=live.deviceGiB??initial.deviceGiB;
  const partitions=Math.max(1,Number(resources.optimizer_memory_partitions)||1)*Math.max(1,Number(resources.optimizer_shard?.count)||1);
  const caps=[];
  if(Number.isFinite(device)&&device>0)caps.push(device*1024*MiB*(mobile?0.02:0.12)/partitions);
  const limit=live.heapLimit??initial.heapLimit,used=live.heapUsed??initial.heapUsed;
  if(Number.isFinite(limit)&&limit>0&&Number.isFinite(used)&&used>=0&&used<=limit){
   const reserve=Math.max((mobile?32:64)*MiB,limit*0.15);
   const free=limit-used-reserve;
   if(free<=0)return 0;
   // A live heap sample already includes allocations made so far. The
   // page snapshot does not reliably include worker allocations.
   caps.push((live.heapLimit!==undefined?retained:0)+free*(mobile?0.20:0.30)/partitions);
  }
  const capacity=caps.length?Math.min(...caps):(mobile?12:256)*MiB/partitions;
  return Math.max(0,Math.floor(Math.min(Number.MAX_SAFE_INTEGER,capacity)));
 }
 // Explicit memory budgets are also a diagnostic/test contract. Production
 // runs continue automatically on every device; explicit budgets opt in separately.
 function memoryContinuation(resources={},env=root){
  if(resources.optimizer_shard)return false;
  if(typeof resources.optimizer_memory_continuation==='boolean')return resources.optimizer_memory_continuation;
  const explicit=Number(resources.optimizer_mixed_memory_budget);
  if(Number.isSafeInteger(explicit)&&explicit>=1024)return false;
  return true;
 }
 function better(plan,prior){
  if(!plan)return false;
  if(!prior)return true;
  // A known subtotal is not a confirmed payable saving over a fully priced basket.
  return (Number(!fullyPriced(plan))-Number(!fullyPriced(prior))||plan.total-prior.total||plan.unknown_fees-prior.unknown_fees||
   plan.price_unknown-prior.price_unknown||plan.order_count-prior.order_count)<0;
 }
 // Once per-line starting quantities are preserved, compare actual bills.
 // Keep a winner for each store count so department caps remain feasible.
 function retain(frontier,plan){
  if(!plan)return;
  const index=frontier.findIndex(p=>p.store_count===plan.store_count);
  if(index<0)frontier.push(plan);else if(better(plan,frontier[index]))frontier[index]=plan;
 }
 function cheapest(frontier){return frontier.reduce((best,p)=>better(p,best)?p:best,null);}
 function budget(value={}){return {base:3,max:Math.max(3,Math.min(6,Number(value.max_carts)||3))};}
 // Exact relaxation over merchant masks, not product combinations.
 // Each actual basket uses a superset of the already opened merchants.
 // For each such superset, independently minimise each remaining line's
 // optimistic goods cost and charge every included merchant's fee once.
 async function merchantMaskBound(rows,fees,tick=async()=>{}){
  const n=rows.length,m=fees.length,size=1<<m,full=size-1;
  const suffix=Array(n+1),total=new Float64Array(size);
  for(let mask=1;mask<=full;mask++){
   const bit=mask&-mask;total[mask]=total[mask^bit]+fees[31-Math.clz32(bit)];
  }
  suffix[n]=total.slice();
  for(let i=n-1;i>=0;i--){
   const cost=new Float64Array(size).fill(Infinity);
   for(const {mask,floor} of rows[i])if(floor<cost[mask])cost[mask]=floor;
   // Subset-min transform: cheapest bundle whose merchants fit this mask.
   for(let bit=1;bit<size;bit<<=1){
    for(let start=0;start<size;start+=bit*2)for(let k=start+bit;k<start+bit*2;k++)
     if(cost[k-bit]<cost[k])cost[k]=cost[k-bit];
    await tick();
   }
   for(let mask=0;mask<size;mask++)total[mask]+=cost[mask];
   const bound=total.slice();
   // Superset-min transform: cheapest possible final merchant set
   // containing all merchants already used by the current prefix.
   for(let bit=1;bit<size;bit<<=1){
    for(let start=0;start<size;start+=bit*2)for(let k=start;k<start+bit;k++)
     if(bound[k+bit]<bound[k])bound[k]=bound[k+bit];
    await tick();
   }
   suffix[i]=bound;
  }
  return suffix;
 }
async function bulkKnownDP(lines, settings, tick=async()=>{}){
 // Each SKU has integer piece count, scaled physical size, verified
 // base/special price and a unique promotion identity within its store.
 // This path is ONLY for stores that cannot split orders (unknown fixed fee).
 const STOP='BULK_DP_CAPACITY',limit=settings.stateLimit,workLimit=settings.workLimit;
 let work=0,pruned=0,peak=0;
 function step(n=1){work+=n;if(work>workLimit)throw Error(STOP);}
 let lastTick=0;
 async function checkpoint(){if(work-lastTick>=2048){lastTick=work;await tick({work,pruned,peak});}}
 async function reference(line){
  let num=0n,den=1n;
  // With <= maxOrders*quota pieces the optimistic projected quota
  // cannot bind, except for the per-SKU stock and renewal count.
  for(let iter=0;iter<32;iter++){
   let dp=Array(line.target+1).fill(null);dp[0]={c:0,v:0,lo:0,hi:0,score:0n,picks:[]};
   for(const sku of line.skus){
    const next=dp.slice();
    for(let n=0;n<=line.target;n++)if(dp[n]){
     const old=dp[n];
     for(let q=1;n+q*sku.amount<=line.target;q++){
      step();if(work-lastTick>=2048)await checkpoint();
      const c=q*sku.base-(sku.special===null?0:Math.min(q,sku.stock??Infinity,settings.maxOrders)*(sku.base-sku.special));
      const v=q*sku.size,k=n+q*sku.amount,score=old.score+BigInt(c)*den-BigInt(v)*num;
      const prev=next[k],cand={c:old.c+c,v:old.v+v,lo:old.lo+v,hi:old.hi+v,score,picks:[...old.picks,{sku,q}]};
      if(!prev||score<prev.score)next[k]=cand;
      else if(score===prev.score){
       const best=prev.v>=cand.v?prev:cand;
       next[k]={...best,lo:Math.min(prev.lo,cand.lo),hi:Math.max(prev.hi,cand.hi)};
      }
     }
    }
    dp=next;
   }
   const best=dp[line.target];if(!best||!best.v)return null;
   // All optimum-ratio ties must agree on the physical floor. Otherwise
   // use the original engine, whose secondary comparison breaks the tie.
   if(best.score===0n)return best.lo===best.hi?best:null;
   num=BigInt(best.c);den=BigInt(best.v);
  }
  return null;
 }
 function makeTable(){return {map:new Map(),size:0};}
 function insert(table,key,state,dominates){
  const bucket=table.map.get(key)||[];
  step(bucket.length+1);
  if(bucket.some(p=>dominates(p,state))){pruned++;return;}
  const kept=bucket.filter(p=>!dominates(state,p));
  pruned+=bucket.length-kept.length;
  table.size+=kept.length+1-bucket.length;
  if(table.size>limit)throw Error(STOP);
  peak=Math.max(peak,table.size);
  kept.push(state);table.map.set(key,kept);
 }
 function values(table){return [...table.map.values()].flat();}
 function moneyDominates(a,b,rule){
  if(a===b)return true;
  if(a>b||a<rule.minimum)return false;
  return rule.free===null||a>=rule.free||b-a>=rule.delivery;
 }
 function covers(a,b){return a.v.every((v,i)=>v>=b.v[i]);}
 const finalDominates=(a,b)=>covers(a,b)&&(a.c<b.c||a.c===b.c&&a.stores<=b.stores);
 try{
  const refs=[];
  for(const line of lines){const ref=await reference(line);if(!ref||ref.picks.some(p=>p.sku.verified===false))return null;refs.push(ref);if(work-lastTick>=2048)await checkpoint();}
  const floors=refs.map(r=>r.v);
  // Pad to two dimensions; the empty line contributes no goods.
  const ls=lines.length===1?[...lines,{target:0,skus:[]}]:lines;
  if(floors.length===1)floors.push(0);
  const zeros=()=>ls.map(()=>0), multi=ls.length>2;
  const strides=ls.map((_,i)=>ls.slice(i+1).reduce((n,l)=>n*(l.target+1),1));
  const span=ls.reduce((n,l)=>n*(l.target+1),1),indexOf=n=>n.reduce((sum,v,i)=>sum+v*strides[i],0);
  // Limit the dense relaxation independently of the sparse proof frontier.
  if(multi&&(!Number.isSafeInteger(span)||span>4096))return null;
  const maxSize=ls.map(l=>l.skus.reduce((n,s)=>Math.max(n,Math.ceil(s.size/s.amount)),0));
  const keys=[...new Set(ls.flatMap(l=>l.skus.map(s=>s.store)))];
  const byLine=new Map(ls.map(l=>{const m=new Map();for(const s of l.skus){if(!m.has(s.store))m.set(s.store,[]);m.get(s.store).push(s);}return [l,m];}));
  const emptySkus=[];const atStore=(line,key)=>byLine.get(line).get(key)||emptySkus;
  // Process promising merchants first; ordering is not a restriction.
  const rank=k=>ls.reduce((sum,l)=>sum+(l.target?Math.min(Infinity,...atStore(l,k).map(s=>(s.special??s.base)/s.size)):0),0);
  const ranks=new Map(keys.map(k=>[k,rank(k)]));keys.sort((a,b)=>ranks.get(a)-ranks.get(b)||a.localeCompare(b));
  const possible=(n,v)=>n.every((x,i)=>v[i]+(ls[i].target-x)*maxSize[i]>=floors[i]);
  function chargeCart(subtotal,rule){
   if(subtotal<rule.minimum)return Infinity;
   return settings.charge(subtotal+rule.other+(rule.free!==null&&subtotal>=rule.free?0:rule.delivery));
  }
  // The exact fractional-reference basket supplies an initial *feasible*
  // incumbent, repriced at one order per merchant and actual promo quota.
  let incumbent=Infinity;
  if(settings.bestOnly){
   const stores=new Map();
   for(const p of refs.flatMap(r=>r.picks)){if(!stores.has(p.sku.store))stores.set(p.sku.store,[]);stores.get(p.sku.store).push(p);}
   let total=0;
   for(const [key,picks] of stores){
    const base=picks.reduce((n,p)=>n+p.q*p.sku.base,0),savings=picks.filter(p=>p.sku.special!==null&&p.sku.stock!==0).map(p=>p.sku.base-p.sku.special),rule=settings.rules[key];
    let best=chargeCart(base,rule);
    for(let i=0;i<savings.length;i++){
     best=Math.min(best,chargeCart(base-savings[i],rule));
     if(settings.quota>=2)for(let j=i+1;j<savings.length;j++)best=Math.min(best,chargeCart(base-savings[i]-savings[j],rule));
    }
    total+=best;
   }
   if(Number.isSafeInteger(total))incumbent=total;
   for(const seed of settings.seeds||[])if(seed.n.every((n,i)=>n===ls[i].target)&&seed.v.every((v,i)=>v>=floors[i])&&Number.isSafeInteger(seed.c))incumbent=Math.min(incumbent,seed.c);
  }
  // Suffix Lagrangian bounds: relax promo quotas and fixed charges,
  // but preserve exact remaining piece counts and reward physical volume.
  // Integer rounding is always in the optimistic direction.
  const denominator=1000000,suffix=Array(keys.length+1),suffixSizes=Array(keys.length+1),suffixFee=Array(keys.length+1).fill(Infinity);
  // A second relaxation preserves the actual per-store promotion quota,
  // order charge and exact piece counts, relaxing only physical size and
  // thresholds. It is an inexpensive count-grid convolution.
  const width=ls[1].target+1;
  if(!Number.isSafeInteger(span)||span*(keys.length+1)>Math.max(1024,limit*16))return null;
  const grid=multi?Array.from({length:span},(_,i)=>ls.map((l,j)=>Math.floor(i/strides[j])%(l.target+1))):null;
  // Enumerate only componentwise sub-counts, preserving exact piece counts.
  function subcounts(n,visit,j=0,at=0){
   if(j===n.length){visit(at);return;}
   for(let q=0;q<=n[j];q++)subcounts(n,visit,j+1,at+q*strides[j]);
  }
  const countSuffix=Array(keys.length+1);countSuffix[keys.length]=new Float64Array(span).fill(Infinity);countSuffix[keys.length][0]=0;
  function relaxedLine(line,key){
   const w=settings.quota+1;let dp=new Float64Array((line.target+1)*w).fill(Infinity);dp[0]=0;
   for(const sku of atStore(line,key)){
    const next=dp.slice();
    for(let n=0;n<=line.target;n++)for(let p=0;p<=settings.quota;p++){
     const old=dp[n*w+p];if(!Number.isFinite(old))continue;
     for(let q=1;n+q*sku.amount<=line.target;q++){
      const at=(n+q*sku.amount)*w+p,cost=old+q*sku.base;
      next[at]=Math.min(next[at],cost);
      if(sku.special!==null&&p<settings.quota)next[at+1]=Math.min(next[at+1],cost-sku.base+sku.special);
      step();
     }
    }
    dp=next;
   }
   return dp;
  }
  suffixSizes[keys.length]=zeros();
  const lambdas=ls.map((l,i)=>{
   if(!l.target)return [0];
   const r=refs[i],base=Math.floor(r.c/r.v*denominator);
   return [...new Set([0,Math.floor(base/4),Math.floor(base/2),base,base*2,base*4])].filter(x=>Number.isSafeInteger(x)&&x>=0&&l.skus.every(s=>Number.isSafeInteger(x*s.size))&&Number.isSafeInteger(x*floors[i]));
  });
  const tables=ls.map((l,i)=>lambdas[i].map(()=>Array(l.target+1).fill(Infinity)));for(const group of tables)for(const t of group)t[0]=0;
  suffix[keys.length]=tables.map(group=>group.map(t=>t.slice()));
  for(let i=keys.length-1;i>=0;i--){
   const key=keys[i],rule=settings.rules[key];
   suffixSizes[i]=ls.map((l,j)=>atStore(l,key).reduce((n,s)=>Math.max(n,Math.ceil(s.size/s.amount)),suffixSizes[i+1][j]));
   suffixFee[i]=Math.min(suffixFee[i+1],rule.other+(rule.free===null?rule.delivery:0)+settings.charge(0));
   for(const [j,l] of ls.entries())for(const sku of atStore(l,key))for(const [k,lambda] of lambdas[j].entries()){
    const t=tables[j][k],adjusted=(sku.special??sku.base)-Math.ceil(lambda*sku.size/denominator)-1;
    for(let n=sku.amount;n<=l.target;n++){t[n]=Math.min(t[n],t[n-sku.amount]+adjusted);step();}
   }
   suffix[i]=tables.map(group=>group.map(t=>t.slice()));
   if(multi){
    const rows=ls.map(l=>relaxedLine(l,key)),w=settings.quota+1,local=new Float64Array(span).fill(Infinity);local[0]=0;
    for(let at=1;at<span;at++){
     let dp=new Float64Array(w).fill(Infinity);dp[0]=0;
     for(let j=0;j<ls.length;j++){
      const next=new Float64Array(w).fill(Infinity);
      for(let p=0;p<w;p++)for(let q=0;p+q<w;q++){
       step();next[p+q]=Math.min(next[p+q],dp[p]+rows[j][grid[at][j]*w+q]);
      }
      dp=next;
     }
     const goods=Math.min(...dp);if(Number.isFinite(goods))local[at]=settings.charge(goods+rule.other+(rule.free===null?rule.delivery:0));
     if(work-lastTick>=2048)await checkpoint();
    }
    const prior=countSuffix[i+1],next=new Float64Array(span).fill(Infinity);
    for(let at=0;at<span;at++){
     subcounts(grid[at],x=>{step();next[at]=Math.min(next[at],local[x]+prior[at-x]);});
     if(work-lastTick>=2048)await checkpoint();
    }
    countSuffix[i]=next;continue;
   }
   const one=relaxedLine(ls[0],key),two=relaxedLine(ls[1],key),local=new Float64Array(span).fill(Infinity),w=settings.quota+1;
   local[0]=0;
   for(let a=0;a<=ls[0].target;a++)for(let b=0;b<=ls[1].target;b++){
    if(!a&&!b)continue;let goods=Infinity;
    for(let p=0;p<w;p++)for(let q=0;p+q<w;q++)goods=Math.min(goods,one[a*w+p]+two[b*w+q]);
    if(Number.isFinite(goods))local[a*width+b]=settings.charge(goods+rule.other+(rule.free===null?rule.delivery:0));
   }
   const prior=countSuffix[i+1],next=new Float64Array(span).fill(Infinity);
   for(let a=0;a<=ls[0].target;a++)for(let b=0;b<=ls[1].target;b++){
    let best=Infinity;
    for(let x=0;x<=a;x++)for(let y=0;y<=b;y++){best=Math.min(best,local[x*width+y]+prior[(a-x)*width+b-y]);step();}
    next[a*width+b]=best;
   }
   countSuffix[i]=next;if(work-lastTick>=2048)await checkpoint();
  }
  // Joint Lagrangian relaxation: retain the exact remaining counts,
  // SKU discount quota and order fee while relaxing physical floors by
  // nonnegative multipliers. This is stronger than either independent
  // volume bounds or fee-aware count bounds alone.
  const duals=[],dualScale=4000,dualLineCache=new Map();
  function dualLine(line,j,key,lambda,scale){
   const id=JSON.stringify([j,key,lambda,scale]);if(dualLineCache.has(id))return dualLineCache.get(id);
   const w=settings.quota+1;let dp=new Float64Array((line.target+1)*w).fill(Infinity);dp[0]=0;
   for(const sku of atStore(line,key)){
    const next=dp.slice();
    for(let n=0;n<=line.target;n++)for(let p=0;p<w;p++){
     const old=dp[n*w+p];if(!Number.isFinite(old))continue;
     for(let q=1;n+q*sku.amount<=line.target;q++){
      const at=(n+q*sku.amount)*w+p,c=old+q*(sku.base*scale-lambda*sku.size);
      next[at]=Math.min(next[at],c);
      if(sku.special!==null&&p<settings.quota)next[at+1]=Math.min(next[at+1],c-(sku.base-sku.special)*scale);
      step();
     }
    }
    dp=next;
   }
   if(dualLineCache.size>=Math.max(16,Math.min(512,Math.floor(limit/2))))dualLineCache.clear();
   dualLineCache.set(id,dp);return dp;
  }
  async function dualTable(lambda){
   const ds=Array(keys.length+1),w=settings.quota+1;
   ds[keys.length]=new Float64Array(span).fill(Infinity);ds[keys.length][0]=0;
   for(let i=keys.length-1;i>=0;i--){
    const key=keys[i],rule=settings.rules[key],fixed=rule.other+(rule.free===null?rule.delivery:0);
    const one=dualLine(ls[0],0,key,lambda[0],dualScale),two=dualLine(ls[1],1,key,lambda[1],dualScale);
    const variable=settings.finance===true,vs=dualScale*41/40;
    const vo=variable?dualLine(ls[0],0,key,lambda[0],vs):null,vt=variable?dualLine(ls[1],1,key,lambda[1],vs):null;
    const local=new Float64Array(span).fill(Infinity);local[0]=0;
    for(let a=0;a<=ls[0].target;a++)for(let b=0;b<=ls[1].target;b++){
     if(!a&&!b)continue;let goods=Infinity,varGoods=Infinity;
     for(let p=0;p<w;p++)for(let q=0;p+q<w;q++){
      goods=Math.min(goods,one[a*w+p]+two[b*w+q]);
      if(variable)varGoods=Math.min(varGoods,vo[a*w+p]+vt[b*w+q]);
     }
     local[a*width+b]=Math.max(goods+dualScale*(fixed+settings.charge(0)),variable?varGoods+vs*fixed-19*dualScale/40:-Infinity);
    }
    const prior=ds[i+1],next=new Float64Array(span).fill(Infinity);
    for(let a=0;a<=ls[0].target;a++)for(let b=0;b<=ls[1].target;b++){
     let best=Infinity;
     for(let x=0;x<=a;x++)for(let y=0;y<=b;y++){best=Math.min(best,local[x*width+y]+prior[(a-x)*width+b-y]);step();}
     next[a*width+b]=best;
    }
    ds[i]=next;if(work-lastTick>=2048)await checkpoint();
   }
   return {lambda,ds,score:ds[0][span-1]+lambda.reduce((n,v,i)=>n+v*floors[i],0)};
  }
  if(settings.bestOnly&&!multi&&span*(keys.length+1)*8*8<=Math.max(65536,limit*1024)){
   const bases=ls.map((l,i)=>l.target?Math.floor(refs[i].c/refs[i].v*dualScale):0);
   const grid=bases.map(x=>[...new Set([0,Math.floor(x/2),x,x*2,x*4])]);
   const seen=new Set(),maxSize=ls.map(l=>l.skus.reduce((n,p)=>Math.max(n,p.size),0)*l.target);
   const maxCost=ls.reduce((n,l)=>n+l.skus.reduce((m,p)=>Math.max(m,p.base),0)*l.target,0)+Object.values(settings.rules).reduce((n,r)=>n+r.delivery+r.other+settings.charge(0),0);
   async function trial(lambda){
    const id=lambda.join('|');if(seen.has(id))return;seen.add(id);
    const magnitude=maxCost*dualScale*2+lambda.reduce((n,v,i)=>n+v*maxSize[i],0);
    if(lambda.some(x=>!Number.isSafeInteger(x)||x<0)||!Number.isSafeInteger(magnitude)||magnitude>2**51)return;
    const d=await dualTable(lambda);if(!Number.isFinite(d.score))return;
    duals.push(d);duals.sort((a,b)=>b.score-a.score);if(duals.length>6)duals.pop();
   }
   for(const x of grid[0])for(const y of grid[1])await trial([x,y]);
   // Refine around the best dual. This affects pruning strength only;
   // every nonnegative multiplier independently gives a valid bound.
   for(let round=0;round<2&&duals.length;round++){
    const center=duals[0].lambda.slice(),delta=bases.map(v=>Math.max(1,Math.floor(v/(2**(round+1)))));
    for(const a of [-1,0,1])for(const b of [-1,0,1])await trial([Math.max(0,center[0]+a*delta[0]),Math.max(0,center[1]+b*delta[1])]);
   }
   dualLineCache.clear();
  }
  function remainingBound(state,i,goodsOnly=false){
   let total=0,needed=false;
   for(const [j,l] of ls.entries()){
    const n=l.target-state.n[j],v=Math.max(0,floors[j]-state.v[j]);
    if(v>n*suffixSizes[i][j])return Infinity;
    if(!n)continue;needed=true;
    let bound=0;
    for(const [k,lambda] of lambdas[j].entries())bound=Math.max(bound,suffix[i][j][k][n]+Math.floor(lambda*v/denominator)-1);
    total+=bound;
   }
   if(goodsOnly)return total;
   const at=indexOf(ls.map((l,j)=>l.target-state.n[j]));
   let bound=Math.max(total+(needed?suffixFee[i]:0),countSuffix[i][at]);
   for(const d of duals){
    const value=d.ds[i][at]+d.lambda.reduce((sum,v,j)=>sum+v*Math.max(0,floors[j]-state.v[j]),0);
    bound=Math.max(bound,Math.floor(value/dualScale)-1);
   }
   return bound;
  }
  async function localLine(line,index,key,rule,cutoff){
   let table=makeTable();
   const zero={n:0,p:0,v:0,c:0,picks:[]};insert(table,'0|0',zero,()=>false);
   const dominates=(a,b)=>a.v>=b.v&&moneyDominates(a.c,b.c,rule);
   for(const sku of atStore(line,key)){
    const next=makeTable();
    for(const old of values(table)){
     insert(next,old.n+'|'+old.p,old,dominates);
     for(let q=1;old.n+q*sku.amount<=line.target;q++){
      const n=old.n+q*sku.amount,v=Math.min(floors[index],old.v+q*sku.size);
      if(v+(line.target-n)*maxSize[index]<floors[index])continue;
      for(let special=0;special<=(sku.special!==null&&sku.stock!==0&&old.p<settings.quota?1:0);special++){
       // An unverified post-promotion tier can only be used as one
       // discounted unit; the final real allocator must verify this relaxation.
       if(sku.verified===false&&(q!==1||special!==1))continue;
       const p=old.p+special,c=old.c+q*sku.base-special*(sku.base-(sku.special??sku.base));
       const partial={n:zeros(),v:zeros()};partial.n[index]=n;partial.v[index]=v;
       if(settings.bestOnly&&c+remainingBound(partial,0,true)>cutoff){pruned++;continue;}
       insert(next,n+'|'+p,{n,p,v,c,picks:[...old.picks,{sku,q}]},dominates);
       if(work-lastTick>=2048)await checkpoint();
      }
     }
    }
    table=next;
   }
   return values(table);
  }
  async function search(cutoff){
  let table=makeTable();
  insert(table,[...zeros(),0].join('|'),{n:zeros(),v:zeros(),c:0,stores:0,choices:[]},finalDominates);
  const slot=n=>settings.bestOnly?0:Math.min(n,4);
  for(const [index,key] of keys.entries()){
   const rule=settings.rules[key],local=makeTable();
   if(multi){
    const options=[];
    for(const [j,l] of ls.entries())options.push(await localLine(l,j,key,rule,cutoff));
    const n=zeros(),v=zeros(),picks=[];
    async function join(j,quota,subtotal){
     if(j===ls.length){
      if(!n.some(Boolean)||subtotal<rule.minimum||!possible(n,v))return;
      const c=chargeCart(subtotal,rule);
      if(!Number.isSafeInteger(c)||c<0)throw Error(STOP);
      if(settings.bestOnly&&c+remainingBound({n,v},0)>Math.min(cutoff,incumbent)){pruned++;return;}
      insert(local,n.join('|'),{n:n.slice(),v:v.slice(),c,stores:1,picks:picks.slice()},finalDominates);
      if(settings.bestOnly&&n.every((q,i)=>q===ls[i].target)&&v.every((q,i)=>q>=floors[i]))incumbent=Math.min(incumbent,c);
      return;
     }
     for(const opt of options[j]){
      step();if(work-lastTick>=2048)await checkpoint();
      if(quota+opt.p>settings.quota)continue;
      n[j]=opt.n;v[j]=opt.v;picks[j]=opt.picks;
      await join(j+1,quota+opt.p,subtotal+opt.c);
     }
    }
    await join(0,0,0);
   }else{
   const a=await localLine(ls[0],0,key,rule,cutoff),b=await localLine(ls[1],1,key,rule,cutoff),bGroups=new Map();
   for(const y of b){const id=y.n+'|'+y.p;let g=bGroups.get(id);if(!g){g={n:y.n,p:y.p,maxV:0,rows:[]};bGroups.set(id,g);}g.maxV=Math.max(g.maxV,y.v);g.rows.push(y);}
   for(const g of bGroups.values())g.rows.sort((a,b)=>a.c-b.c);
   for(const x of a)for(const g of bGroups.values()){
    step();if(x.p+g.p>settings.quota||!x.n&&!g.n)continue;
    const groupN=[x.n,g.n],optimisticV=[x.v,g.maxV],groupBound=remainingBound({n:groupN,v:optimisticV},0);
    if(!Number.isFinite(groupBound)){pruned+=g.rows.length;continue;}
    for(const [yi,y] of g.rows.entries()){
    step();
    const optimistic=settings.charge(x.c+y.c+rule.other+(rule.free===null?rule.delivery:0));
    if(settings.bestOnly&&optimistic+groupBound>Math.min(cutoff,incumbent)){pruned+=g.rows.length-yi;break;}
    const subtotal=x.c+y.c;if(subtotal<rule.minimum)continue;
    const n=[x.n,y.n],v=[x.v,y.v];if(!possible(n,v))continue;
    const c=chargeCart(subtotal,rule);
    if(!Number.isSafeInteger(c)||c<0)return null;
    if(settings.bestOnly&&c+remainingBound({n,v},0)>Math.min(cutoff,incumbent)){pruned++;continue;}
    insert(local,n.join('|'),{n,v,c,stores:1,picks:[x.picks,y.picks]},finalDominates);
    if(settings.bestOnly&&n.every((q,i)=>q===ls[i].target)&&v.every((q,i)=>q>=floors[i]))incumbent=Math.min(incumbent,c);
    if(work-lastTick>=2048)await checkpoint();
   }}
   }
   const next=makeTable(),localValues=values(local),localGroups=new Map();
   for(const opt of localValues){const id=opt.n.join('|');let g=localGroups.get(id);if(!g){g={n:opt.n,maxV:zeros(),rows:[]};localGroups.set(id,g);}g.maxV=g.maxV.map((v,i)=>Math.max(v,opt.v[i]));g.rows.push(opt);}
   for(const g of localGroups.values())g.rows.sort((a,b)=>a.c-b.c);
   // At the last merchant retain only complete states; before that,
   // every surviving state can still use any remaining merchant.
   const last=index===keys.length-1;
   function add(state){
    if(last&&state.n.some((n,i)=>n!==ls[i].target))return;
    const remaining=remainingBound(state,index+1);
    if(!Number.isFinite(remaining)||settings.bestOnly&&state.c+remaining>Math.min(cutoff,incumbent)){pruned++;return;}
    if(settings.bestOnly&&remaining===0&&state.n.every((q,i)=>q===ls[i].target))incumbent=Math.min(incumbent,state.c);
    insert(next,state.n.join('|')+'|'+slot(state.stores),state,finalDominates);
   }
   for(const old of values(table)){
    add(old);
    for(const g of localGroups.values()){
     step();
     const n=old.n.map((v,i)=>v+g.n[i]);
     if(n.some((v,i)=>v>ls[i].target||last&&v!==ls[i].target))continue;
     const optimisticV=old.v.map((v,i)=>Math.min(floors[i],v+g.maxV[i])),groupBound=remainingBound({n,v:optimisticV},index+1);
     if(!Number.isFinite(groupBound)){pruned+=g.rows.length;continue;}
     for(const [oi,opt] of g.rows.entries()){
     step();if(settings.bestOnly&&old.c+opt.c+groupBound>Math.min(cutoff,incumbent)){pruned+=g.rows.length-oi;break;}
     const v=old.v.map((v,i)=>Math.min(floors[i],v+opt.v[i]));
     if(!possible(n,v))continue;
     add({n,v,c:old.c+opt.c,stores:old.stores+1,choices:[...old.choices,opt]});
     if(work-lastTick>=2048)await checkpoint();
    }}
    if(work-lastTick>=2048)await checkpoint();
   }
   table=next;
   if(!table.size)return null;
  }
  const winners=new Map();
  for(const p of values(table)){
   if(p.n.some((n,i)=>n!==ls[i].target)||p.v.some((v,i)=>v<floors[i]))continue;
   const k=slot(p.stores),old=winners.get(k);
   if(!old||p.c<old.c||p.c===old.c&&p.stores<old.stores)winners.set(k,p);
  }
  return winners.size?[...winners.values()]:null;
  }
  // Start close to a rigorous lower bound instead of retaining every
  // state below a potentially expensive projected-price incumbent.
  // A completed cost-band search proves the optimum as soon as it finds
  // a feasible basket; states outside the band cannot improve it.
  let winners=null;
  if(settings.bestOnly&&Number.isFinite(incumbent)){
   const lower=remainingBound({n:zeros(),v:zeros()},0),upper=incumbent;
   if(!Number.isFinite(lower)||lower>upper)return null;
   let gap=Math.max(1,Math.ceil((upper-lower)/16));
   for(let round=0;round<6;round++){
    const cutoff=Math.min(upper,lower+gap);
    winners=await search(cutoff);if(winners||cutoff===upper)break;gap*=2;
   }
  }else winners=await search(Infinity);
  if(!winners)return null;
  await tick({work,pruned,peak});
  return {floors:floors.slice(0,lines.length),winners,work,pruned,peak};
 }catch(e){if(e.message===STOP){await tick({work,pruned,peak,limited:true,reason:work>workLimit?'work-limit':'state-limit'});return null;}throw e;}
}
 async function solveGroup(items,results,quotes=[],selection={},quantities={},resources={},cancelled=()=>false,onProgress=()=>{},onStatus=()=>{},seedOnly=false,streaming=false){
  const focus=['best','single','two','three'].includes(resources.optimizer_focus_mode)?resources.optimizer_focus_mode:null;
  const focusCap={single:1,two:2,three:3}[focus]??Infinity;
  let proofLower=null,proofOrders=null,proofUpper=null,proofStates=0,proofMethod=null,maskPruned=0,proofStateLimit=0,proofStatePeak=0,proofStopReason=null;
  const limits=budget(resources),globalLimit=resources.global_store_limit===true,started=Date.now(),observations=checkout.clean([...quotes,...checkout.fixedFeeQuotes(quotes)]),installments=resources.payment_mode==='installments',aliases=new Map(),names=new Map();let allowed=resources.auto_expand===false?3:limits.max;
  for(const e of results)for(const p of e.products||[])if(p.store_name){const name=types.store(p)+'|'+norm(p.store_name);if(!aliases.has(name))aliases.set(name,new Set());if(p.store_id)aliases.get(name).add(p.store_id);if(p.store_id)names.set(types.store(p)+'|id:'+p.store_id,p.store_name);else names.set('name:'+name,p.store_name);}
  function merchant(p){const prefix=types.store(p)+'|';if(p.store_id)return prefix+'id:'+p.store_id;const n=norm(p.store_name),ids=aliases.get(prefix+n);if(!n||ids?.size>1)return '';return ids?.size===1?prefix+'id:'+[...ids][0]:prefix+'name:'+n;}
  const feeCache=new Map();
  const unknownByMerchant=new Map();
  function rule(key){if(feeCache.has(key))return feeCache.get(key);const relevant=observations.filter(q=>q.page_kind==='store'&&merchant(q)===key).sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at)),fields={},unknown=new Set();for(const q of relevant){for(const k of q.unknown_fields||[]){delete fields[k];unknown.add(k);}for(const k of Object.keys(q.fields))unknown.delete(k);Object.assign(fields,q.fields);}feeCache.set(key,fields);unknownByMerchant.set(key,unknown);return fields;}
  const priceCache=new Map(),hasAmazing=results.some(e=>(e.products||[]).some(p=>p.amazing===true));
  const hasQuotedCart=observations.some(q=>q.page_kind==='cart'&&q.items_complete&&q.fields.total);
  // A store with no observed service/aggregate charge can never produce
  // a fully priced order unless an exact cash checkout supplies that fee.
  // The actual allocator also disallows order splits for such a store.
  const definitelyUnknownFees=new Map();
  function missingFixedFee(key){
   if(!definitelyUnknownFees.has(key)){
    const fields=rule(key);
    definitelyUnknownFees.set(key,(!hasQuotedCart||installments)&&!fields.service_fee&&!checkout.otherFee({fields}));
   }
   return definitelyUnknownFees.get(key);
  }
  const promotionalMerchants=new Set(),promotionalIdentities=new Set(),identityLines=new Map();
  const identityKey=(p,key)=>JSON.stringify([key,pricing.identity({title:p.title,product_id:typeof p.product_id==='string'?p.product_id:''})]);
  for(const row of results)for(const p of row.products||[])if(p.amazing===true){
   const key=merchant(p),identity=identityKey(p,key);
   promotionalMerchants.add(key);promotionalIdentities.add(identity);
  }
  if(promotionalIdentities.size)for(const row of results)for(const p of row.products||[]){
   const key=merchant(p);if(!promotionalMerchants.has(key))continue;
   const identity=identityKey(p,key);if(!promotionalIdentities.has(identity))continue;
   if(!identityLines.has(identity))identityLines.set(identity,row.id);
   else if(identityLines.get(identity)!==row.id)identityLines.set(identity,null);
  }
  function ordinaryDominates(key,cheap,dear,packages=1){
   if(!(cheap<dear))return false;
   const f=rule(key),minimum=f.minimum_order?.value??0,free=f.free_delivery_over?.value??0;
   if(!minimum&&!free)return true;
   // Thresholds can make a more expensive offer necessary. Only drop it
   // if the replacement alone meets the minimum, and either retains free
   // shipping or saves strictly more than any lost delivery discount.
   // Replacements at promotional merchants preserve package count and
   // must satisfy thresholds independently in each affected order.
   const perPackage=cheap/packages,saving=(dear-cheap)/packages;
   if(perPackage<minimum)return false;
   return !free||perPackage>=free||!!f.delivery_fee&&saving>f.delivery_fee.value;
  }
  function removeDearerEquivalentOffers(candidates,item){
   // With no basket thresholds or exact cart quote, lowering an ordinary
   // package price cannot raise the bill. Keep package contents and merchant
   // fixed so the substitute can occupy the same place in any order split.
   if(hasQuotedCart)return candidates;
   const lowest=new Map();
   const comparable=candidates.map(product=>{
    const key=merchant(product),price=pricing.tiers(product).base;
    if(!key||product.amazing||promotionalIdentities.has(identityKey(product,key))||!Number.isSafeInteger(price))return null;
    const signature=JSON.stringify([key,product.size.unit,product.size.value,packages.units(product.title),product.comparison_unit]);
    lowest.set(signature,Math.min(lowest.get(signature)??Infinity,price));
    return {key,signature,price};
   });
   const equivalent=new Set();
   const distinct=candidates.filter((_,index)=>{
    const entry=comparable[index];
    if(!entry)return true;
    if(ordinaryDominates(entry.key,lowest.get(entry.signature),entry.price))return false;
    const signature=JSON.stringify([entry.signature,entry.price]);
    // Identical ordinary packages can be bought repeatedly from the
    // representative SKU; do not generate every brand permutation.
    if(equivalent.has(signature))return false;
    equivalent.add(signature);return true;
   });
   // Count requests require the same consumer pieces, not the same
   // physical size. At one merchant, a verified ordinary package can
   // replace a strictly more expensive (or smaller equally priced)
   // package with identical piece count in every feasible allocation.
   // Preserve the merchant, package count and all cross-line promo IDs.
   // Exclude explicit weight/volume requests, uncertain tiers, zero
   // prices and exact quotes; threshold safety is checked per package.
   if(cmp.requiredUnit(item))return distinct;
   const groups=new Map();
   for(const p of distinct){
    const key=merchant(p),t=pricing.tiers(p),count=packages.units(p.title);
    if(!key||p.amazing||promotionalIdentities.has(identityKey(p,key))||
      p.regular_verified===false||!t.base_verified||!Number.isSafeInteger(t.base)||t.base<=0||
      !Number.isFinite(p.size.value)||p.size.value<=0||!Number.isSafeInteger(count)||count<=0)continue;
    const k=JSON.stringify([key,p.size.unit,count,p.comparison_unit]);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push({p,price:t.base});
   }
   const kept=distinct.filter(p=>{
    const key=merchant(p),t=pricing.tiers(p),count=packages.units(p.title);
    if(!key||p.regular_verified===false||!t.base_verified||!Number.isSafeInteger(t.base)||t.base<=0||
      !Number.isFinite(p.size.value)||p.size.value<=0||!Number.isSafeInteger(count)||count<=0||
      promotionalIdentities.has(identityKey(p,key))&&!p.amazing)return true;
    const price=t.amazing===null?t.base:Math.min(t.amazing,t.base);
    if(!Number.isSafeInteger(price)||price<=0)return true;
    const k=JSON.stringify([key,p.size.unit,count,p.comparison_unit]);
    return !(groups.get(k)||[]).some(a=>a.p!==p&&a.p.size.value>=p.size.value&&
     (a.price<price&&ordinaryDominates(key,a.price,price)||
      a.price===price&&a.p.size.value>p.size.value&&(!p.amazing||t.amazing===null)));
   });
   pruned+=distinct.length-kept.length;
   return kept;
  }
  const priceFloor=p=>{const t=pricing.tiers(p);return t.amazing!==null?Math.min(t.amazing,t.base):t.base_verified?t.base:0;};
  function merchantFloor(ps,orders){
   // Relax minimums, free-delivery thresholds and package placement. A lower
   // bound may be too cheap, but must never exclude a feasible cheaper basket.
   if(hasQuotedCart&&!installments)return 0;
   const fields=rule(ps[0].store_key),promos=new Map();let base=0;
   for(const p of ps){const t=pricing.tiers(p.product),regular=t.base_verified?t.base:priceFloor(p.product);base+=regular*p.quantity;if(t.amazing===null)continue;const key=pricing.identity(p.product),v=promos.get(key)||{quantity:0,stock:Infinity,saving:0};v.quantity+=p.quantity;v.stock=Math.min(v.stock,p.product.amazing_remaining??Infinity);v.saving=Math.max(v.saving,regular-t.amazing);promos.set(key,v);}
   const slots=orders*pricing.limit(ps[0].product.store_type),discounts=[...promos.values()].flatMap(p=>Array(Math.min(p.quantity,p.stock,resources.renew_amazing_per_order===false?1:orders)).fill(p.saving)).sort((a,b)=>b-a).slice(0,slots).reduce((n,v)=>n+v,0);
   const other=checkout.otherFee({fields})?.value??['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((n,k)=>n+(fields[k]?.value??0),0),delivery=fields.free_delivery_over?0:fields.delivery_fee?.value??0;
   return Math.max(0,base-discounts)+orders*(delivery+other+(installments?checkout.installmentFee(0):0));
  }
  const prepBefore=cmp.preparationStats();
  const required=[],unresolved=[];let mixedNodes=0,nodes=0,allocationNodes=0,pruned=0,lastStatus=0,covered=0;
  let retainedMixtureBytes=0,retainedMixtures=0,mixtureCapacity=mixedBudget(resources),streamPhase='options';
  let sliceStarted=performance.now(),pauseDeadline=!seedOnly&&resources.optimizer_bulk_seed?.some(p=>p?.complete)&&Number.isFinite(resources.optimizer_proof_pause_ms)&&resources.optimizer_proof_pause_ms>0&&typeof resources.optimizer_pause==='function'?(Number.isFinite(resources.optimizer_proof_deadline)?resources.optimizer_proof_deadline:Date.now()+resources.optimizer_proof_pause_ms):Infinity,pauseUsed=false;
  async function yieldToBrowser(phase){
   if(!seedOnly&&!pauseUsed&&Date.now()>=pauseDeadline&&typeof resources.optimizer_pause==='function'){
    pauseUsed=true;
    report('paused',true);
    await resources.optimizer_pause(cancelled);
    if(cancelled())throw Error('cancelled');
    report(phase,true);
   }else report(phase);
   await new Promise(resolve=>setTimeout(resolve,0));
   sliceStarted=performance.now();
  }
  function report(phase,force=false){const now=Date.now();if(force||now-lastStatus>=200){lastStatus=now;onStatus({phase,checked:mixedNodes+nodes+allocationNodes,pruned,...(streaming?{memory_continuation:true}:{}),mixture_count:retainedMixtures,mixture_memory_estimate:retainedMixtureBytes,mixture_memory_limit:mixtureCapacity,proof_states:proofStates,proof_state_limit:proofStateLimit,proof_state_peak:proofStatePeak,...(proofStopReason?{proof_stop_reason:proofStopReason}:{}),merchant_mask_pruned:maskPruned,...(proofMethod?{proof_method:proofMethod}:{}),...(focus==='best'&&proofLower!==null?{lower_bound:proofLower,lower_bound_orders:proofOrders,best_total:proofUpper}:{}),preparation_hits:cmp.preparationStats().hits-prepBefore.hits,preparation_misses:cmp.preparationStats().misses-prepBefore.misses,...(phase==='options'?{completed:required.length+unresolved.length,total:items.length,unit:'items'}:phase==='baskets'?{completed:covered,total:1,unit:'combinations'}:{})});}}
  report('options',true);
  const renewal=resources.repeat_orders!==false&&resources.renew_amazing_per_order!==false&&hasAmazing;
  // Optimistic, renewal-aware ranking only; every chosen seed is repriced using
  // the actual order allocator, including fees, stock and order minima.
  const projectedCache=[new WeakMap(),new WeakMap()];
  function projected(p,withFees=false){
   const cache=projectedCache[Number(withFees)];if(cache.has(p))return cache.get(p);
   const merchants=new Map();for(const x of parts(p)){if(!merchants.has(x.store_key))merchants.set(x.store_key,[]);merchants.get(x.store_key).push(x);}
   let value=0;
   for(const [key,ps] of merchants){
    const base=ps.reduce((n,x)=>n+x.quantity*pricing.tiers(x.product).base,0),qty=ps.reduce((n,x)=>n+x.quantity,0),type=ps[0].product.store_type,fields=rule(key),caps=new Map();let best=Infinity;
    for(const x of ps){const t=pricing.tiers(x.product);if(t.amazing===null)continue;const id=pricing.identity(x.product),old=caps.get(id)||{q:0,stock:Infinity,saving:0};old.q+=x.quantity;old.stock=Math.min(old.stock,x.product.amazing_remaining??Infinity);old.saving=Math.max(old.saving,t.base-t.amazing);caps.set(id,old);}
    for(let k=1;k<=Math.min(limits.max,qty);k++){
     const saved=[...caps.values()].flatMap(x=>Array(Math.min(k,x.q,x.stock)).fill(x.saving)).sort((a,b)=>b-a).slice(0,k*pricing.limit(type)).reduce((n,x)=>n+x,0),goods=base-saved;
     if(!withFees){best=Math.min(best,goods);continue;}
     const avg=goods/k;if(fields.minimum_order&&avg<fields.minimum_order.value)continue;
     const delivery=fields.free_delivery_over&&avg>=fields.free_delivery_over.value?0:fields.delivery_fee?.value??0,service=fields.other_fee?.value??((fields.service_fee?.value??0)+(fields.packaging_fee?.value??0)+(fields.processing_fee?.value??0)+(fields.tax_fee?.value??0)),pay=goods+k*(delivery+service),finance=installments?k*(checkout.installmentFee(Math.round(pay/k))??0):0;
     best=Math.min(best,pay+finance);
    }
    value+=Number.isFinite(best)?best:base;
   }
   const result=!withFees&&p.total?value*(['g','ml'].includes(p.unit)?1000:1)/p.total:value;cache.set(p,result);return result;
  }
  // A conservative upper bound for the flat installment-fee regime.
  // Automatic count requests cannot consume more packages than pieces;
  // explicit physical requests and manual overrides may use up to 50.
  let flatGoodsCeiling=null;
  function flatFinance(key){
   if(!installments)return true;
   if(flatGoodsCeiling===null){
    flatGoodsCeiling=0;
    for(const i of items){
     const rows=results.find(r=>r.id===i.id)?.products||[],prices=rows.map(p=>Math.max(p.regular_price,p.promo_price??0));
     const upper=prices.every(v=>Number.isSafeInteger(v)&&v>=0)?Math.max(0,...prices):Infinity;
     const count=quantities[i.id]!=null||['g','ml'].includes(cmp.requiredUnit(i))?50:Math.min(50,packages.units(i.name)*i.quantity);
     flatGoodsCeiling+=upper*count;
    }
   }
   const f=rule(key),other=checkout.otherFee({fields:f})?.value;
   const fixed=(f.delivery_fee?.value??0)+(other??['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((n,k)=>n+(f[k]?.value??0),0));
   return Number.isSafeInteger(flatGoodsCeiling+fixed)&&checkout.installmentFee(flatGoodsCeiling+fixed)===checkout.installmentFee(0);
  }
  // With identical package contents and ordinary threshold-free prices,
  // any mixture can be replaced by all packages of its cheapest SKU at
  // a merchant already in the mixture. Goods never cost more, no new
  // merchant is opened, and constant order charges cannot increase.
  // This is also exact with installments only in the proven flat regime.
  function uniformOrdinaryMixture(seeds,options,target,weighted){
   if(hasAmazing||hasQuotedCart||!seeds.length)return false;
   const first=seeds[0],count=Math.ceil(target/first.amount);
   if(!weighted&&count*first.amount!==target||count>50)return false;
   const full=new Map(options.map(p=>[p.product.key,p]));
   return seeds.every(p=>{
    const f=rule(p.store_key),t=pricing.tiers(p.product),one=full.get(p.product.key);
    return p.amount===first.amount&&p.product.size.value===first.product.size.value&&p.unit===first.unit&&
     t.amazing===null&&t.base_verified&&Number.isSafeInteger(t.base)&&t.base>=0&&
     one?.quantity===count&&one.total===count*p.product.size.value&&
     !f.minimum_order&&!f.free_delivery_over&&flatFinance(p.store_key);
   });
  }
  // A line is one demand/score, even when several SKUs supply it. Enumerate
  // whole-package allocations; count requests may never exceed their pieces.
  async function mixtures(item,candidates,options,emit=null){
   const explicit=cmp.requiredUnit(item),weighted=['g','ml'].includes(explicit),target=weighted?cmp.requestedSize(item,candidates[0]?.comparison_unit).value*item.quantity:packages.units(item.name)*item.quantity;
   if(!target||!candidates.length)return;
   const seeds=candidates.map(p=>{const pick=cmp.purchase(item,p,1,true),amount=weighted?p.size.value:packages.units(p.title);return pick&&amount>0&&(!weighted?amount<=target:true)?{...pick,item_id:item.id,store_key:merchant(p),amount}:null;}).filter(p=>p&&p.store_key&&p.total!==null);
   if(seeds.length<2||seeds.every(p=>p.amount>=target))return;
   if(uniformOrdinaryMixture(seeds,options,target,weighted)){pruned++;return;}
   // The recursive enumeration visits each ordered SKU/count vector once.
   // Only the handful of greedy seeds need deduplication against that walk;
   // retaining a second signature for every exhaustive option wastes memory.
   const seeded=new Set();
   function add(chosen,seed=false){
    if(chosen.length<2)return;const total=chosen.reduce((n,p)=>n+p.total,0),amount=chosen.reduce((n,p)=>n+p.quantity*p.amount,0);
    if(weighted?amount<target||amount-Math.min(...chosen.map(p=>p.amount))>=target:amount!==target)return;
    const signature=JSON.stringify(chosen.map(p=>[p.product.key,p.quantity]).sort());
    if(seeded.has(signature))return;
    const estimate=768+chosen.length*640+signature.length*2;
    // Reassess as the heap changes, including before refusing an allocation.
    if(!emit){
     if(retainedMixtures%128===0||retainedMixtureBytes+estimate>mixtureCapacity)mixtureCapacity=mixedBudget(resources,root,retainedMixtureBytes);
     if(retainedMixtureBytes+estimate>mixtureCapacity){if(seedOnly)return;report('options',true);throw Error(memoryError);}
     retainedMixtureBytes+=estimate;retainedMixtures++;
    }
    if(seed)seeded.add(signature);
    const merchants=new Map();for(const p of chosen){if(!merchants.has(p.store_key))merchants.set(p.store_key,[]);merchants.get(p.store_key).push(p);}const cost=[...merchants.values()].reduce((n,ps)=>n+pricing.variants(ps,ps[0].product.store_type)[0].subtotal,0),first=chosen[0];
    const option={...first,parts:chosen,total,cost,quantity:chosen.reduce((n,p)=>n+p.quantity,0),effective_unit_price:cost*(['g','ml'].includes(first.unit)?1000:1)/total,store_key:storeKeys({parts:chosen}).length===1?first.store_key:''};
    if(emit)return emit(option);
    options.push(option);
   }
   const atQuantity=(p,q)=>({...p,quantity:q,total:p.product.size.value*q,consumer_total:weighted?null:packages.units(p.product.title)*q,cost:pricing.estimated(p.product,q),line:{...p.line,quantity:q}});
   // Seed useful mixtures across every merchant before exhaustive enumeration.
   // Ordinary-price seeds remain useful when another line uses Amazing slots.
   const groups=[seeds,...[...new Set(seeds.map(p=>p.store_key))].map(k=>seeds.filter(p=>p.store_key===k))];
   for(const rows of groups)for(const ordinary of renewal?[false,true,'renew']: [false,true]){
    const counts=new Map();let amount=0;for(let q=0;q<50&&amount<target;q++){let next=null,price=Infinity;for(const p of rows){const n=counts.get(p)||0;if(!weighted&&amount+p.amount>target)continue;const t=pricing.tiers(p.product),delta=ordinary==='renew'&&t.amazing!==null&&n<Math.min(limits.max,p.product.amazing_remaining??Infinity)?t.amazing:ordinary?t.base:pricing.estimated(p.product,n+1)-pricing.estimated(p.product,n),value=delta/p.product.size.value;if(value<price){next=p;price=value;}}if(!next)break;counts.set(next,(counts.get(next)||0)+1);amount+=next.amount;}if(amount>=target){const pending=add([...counts].map(([p,q])=>atQuantity(p,q)),true);if(pending)await pending;}
   }
   // The provisional pass keeps useful mixed bundles without exhaustive storage.
   if(seedOnly)return;
   // For exact consumer-piece requests, precompute the minimum number of
   // packages needed for each remaining quantity using a suffix of the SKU
   // list. This relaxes merchant and promotion rules, so an unreachable
   // quantity can safely be skipped. Bound memory/work; larger requests
   // retain the original exhaustive search rather than lose valid options.
   let reach=null;
   if(!weighted&&Number.isSafeInteger(target)&&target>0&&target<=4096&&
      (seeds.length+1)*(target+1)<=1000000&&seeds.every(p=>Number.isSafeInteger(p.amount)&&p.amount>0)){
    reach=Array(seeds.length+1);
    reach[seeds.length]=new Uint8Array(target+1).fill(51);reach[seeds.length][0]=0;
    for(let i=seeds.length-1;i>=0;i--){
     if(cancelled())throw Error('cancelled');
     const row=reach[i+1].slice(),size=seeds[i].amount;
     for(let q=size;q<=target;q++)row[q]=Math.min(row[q],row[q-size]+1);
     reach[i]=row;
     if(performance.now()-sliceStarted>=12)await yieldToBrowser(emit?streamPhase:'options');
    }
   }
   async function visit(start,chosen,amount,count){
    if(cancelled())throw Error('cancelled');if(++mixedNodes%32===0&&performance.now()-sliceStarted>=12)await yieldToBrowser(emit?streamPhase:'options');
    if(amount>=target){const pending=add(chosen);if(pending)await pending;return;}if(count>=50)return;
    if(reach&&reach[start][target-amount]>50-count){pruned++;return;}
    for(let i=start;i<seeds.length;i++){const p=seeds[i],max=Math.min(50-count,Math.ceil((target-amount)/p.amount));for(let q=1;q<=max;q++){
     const nextAmount=amount+q*p.amount,nextCount=count+q;
     if(!weighted&&nextAmount>target)break;
     if(reach&&reach[i+1][target-nextAmount]>50-nextCount){pruned++;continue;}
     await visit(i+1,[...chosen,atQuantity(p,q)],nextAmount,nextCount);
    }}
   }
   await visit(0,[],0,0);
  }
  // A narrow, exact count-demand path for the catalogue situation where
  // every store lacks a verified fixed charge, so the existing allocator
  // disallows repeated orders. Other cases keep the general engine.
  async function tryBulkDP(){
   if(streaming||seedOnly||resources.optimizer_bulk_dp===false||resources.optimizer_shard||hasQuotedCart||
     !renewal||!globalLimit||items.length<1||items.length>8||
     items.some(i=>selection[i.id]||quantities[i.id]!=null||cmp.requiredUnit(i)))return null;
   const lines=[],identities=new Map(),rules={};
   let aggregateCeiling=0,allOffers=0;
   for(const item of items){
    const raw=results.find(r=>r.id===item.id)?.products||[],exact=cmp.preparedOptions(item,raw),dimension=cmp.group(item,exact),target=packages.units(item.name)*item.quantity;
    if(!Number.isSafeInteger(target)||target<1||target>limits.max*2)return null;
    const candidates=removeDearerEquivalentOffers(exact.filter(p=>p.size.unit===dimension),item),skus=[];
    for(const p of candidates){
     const key=merchant(p),t=pricing.tiers(p),amount=packages.units(p.title),size=p.size.value;
     if(!key||!cmp.purchase(item,p,1,true)||amount>target)continue;
     if(types.store(p)!=='supermarket'||!missingFixedFee(key)||!Number.isSafeInteger(amount)||amount<=0||
       !Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(t.base)||t.base<=0||
       t.amazing!==null&&(!Number.isSafeInteger(t.amazing)||t.amazing<=0||t.amazing>t.base)||
       !t.base_verified&&t.amazing===null||p.amazing&&Number.isFinite(p.amazing_expires_at)||
       p.amazing_remaining!=null&&(!Number.isSafeInteger(p.amazing_remaining)||p.amazing_remaining<0))return null;
     const identity=identityKey(p,key),prior=identities.get(identity);
     if(prior&&(prior.amazing||t.amazing!==null))return null;
     identities.set(identity,{amazing:t.amazing!==null});
     const fields=rule(key);
     rules[key]={minimum:fields.minimum_order?.value??0,free:fields.free_delivery_over?.value??null,delivery:fields.delivery_fee?.value??0,other:['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((n,k)=>n+(fields[k]?.value??0),0)};
     skus.push({product:p,store:key,amount,size,base:t.base,special:t.amazing,stock:p.amazing_remaining,verified:t.base_verified});
    }
    if(!skus.length)return null;
    const maxCost=Math.max(...skus.map(p=>p.base))*target,maxV=Math.max(...skus.map(p=>p.size))*target;
    // Integer size and bounded cross products ensure the exact rational
    // reference ordering agrees with the existing numeric comparison.
    if(!Number.isSafeInteger(maxCost)||maxV>1000000||maxCost*maxV>2**48||!Number.isSafeInteger(maxCost*1000))return null;
    aggregateCeiling+=maxCost;allOffers+=skus.length;lines.push({item,target,skus});
   }
   if(!items.some(i=>i.quantity>1)||allOffers<16&&resources.optimizer_bulk_dp!==true)return null;
   if(lines.length>2&&lines.reduce((n,l)=>n*(l.target+1),1)>4096)return null;
   const feeCeiling=Object.values(rules).reduce((n,r)=>n+r.delivery+r.other+300000,0);
   if(!Number.isSafeInteger((aggregateCeiling+feeCeiling)*2))return null;
   const seedPlans=resources.optimizer_bulk_seed||[],seeds=[];
   for(const p of seedPlans){
    if(!p?.complete||p.price_unknown||p.unknown_fees!==p.store_count||p.order_count!==p.store_count)continue;
    const n=lines.map(l=>p.picks.filter(x=>x.item_id===l.item.id).reduce((sum,x)=>sum+x.quantity*packages.units(x.product.title),0)),v=lines.map(l=>p.picks.filter(x=>x.item_id===l.item.id).reduce((sum,x)=>sum+x.total,0));
    if(n.length===1){n.push(0);v.push(0);}seeds.push({n,v,c:p.total});
   }
   let counted=0;
   proofMethod='bulk-count-dp';proofStateLimit=bulkStateLimit(mixtureCapacity);report('proof',true);
   const dp=await bulkKnownDP(lines,{maxOrders:limits.max,quota:2,bestOnly:focus==='best',stateLimit:proofStateLimit,workLimit:memoryContinuation(resources)?Infinity:50000000,rules,seeds,finance:installments,charge:n=>n+(installments?checkout.installmentFee(n):0)},async stats=>{
    proofStates=stats.work;proofStatePeak=stats.peak;if(stats.limited)proofStopReason=stats.reason;pruned+=stats.pruned-counted;counted=stats.pruned;
    if(cancelled())throw Error('cancelled');if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
   });
   if(!dp){proofMethod=null;report('options',true);return null;}
   const winners=[];
   for(const w of dp.winners){
    const bundles=[];
    for(const [i,l] of lines.entries()){
     const chosen=w.choices.flatMap(c=>c.picks[i]).map(({sku,q})=>{
      const p=cmp.purchase(l.item,sku.product,q,true);
      return p&&{...p,item_id:l.item.id,store_key:sku.store,amount:sku.amount};
     });
     if(!chosen.length||chosen.some(p=>!p)||chosen.reduce((n,p)=>n+p.quantity*p.amount,0)!==l.target||chosen.reduce((n,p)=>n+p.total,0)<dp.floors[i])return null;
     if(chosen.length===1){bundles.push(chosen[0]);continue;}
     const merchants=new Map();for(const p of chosen){if(!merchants.has(p.store_key))merchants.set(p.store_key,[]);merchants.get(p.store_key).push(p);}
     const total=chosen.reduce((n,p)=>n+p.total,0),cost=[...merchants.values()].reduce((n,ps)=>n+pricing.variants(ps,ps[0].product.store_type)[0].subtotal,0),first=chosen[0];
     bundles.push({...first,parts:chosen,total,cost,quantity:chosen.reduce((n,p)=>n+p.quantity,0),effective_unit_price:cost*(['g','ml'].includes(first.unit)?1000:1)/total,store_key:merchants.size===1?first.store_key:''});
    }
    winners.push({bundles,c:w.c,stores:w.stores});
   }
   return {winners,work:dp.work,peak:dp.peak,floors:dp.floors};
  }
  const bulkProof=await tryBulkDP();
  if(bulkProof)for(const [i,item] of items.entries()){
   const options=bulkProof.winners.map(w=>w.bundles[i]);required.push({item,options,unitOptions:options});
  }
  if(!bulkProof)for(const item of items){
   const rows=results.find(x=>x.id===item.id)?.products||[],prepared=cmp.preparedOptions(item,rows),review=selection[item.id]?cmp.preparedOptions(item,rows,true):[];
   // Explicit volume is a per-package ceiling for automatic selection.
   // Smaller packages may still be combined or rounded up to meet demand.
   // A deliberate manual product selection remains untouched.
   const exact=cmp.requiredUnit(item)==='ml'&&!selection[item.id]?prepared.filter(p=>{
    const request=cmp.requestedSize(item,p.comparison_unit);
    const pieces=packages.units(p.title);
    // A verified multipack of smaller consumer pieces is permitted even if
    // its total volume exceeds the request. Ambiguous counts do not enlarge
    // the ceiling: treat the offer as one package in that case.
    const perPackage=Number.isSafeInteger(pieces)&&pieces>0?p.size.value/pieces:p.size.value;
    return request.unit!==p.size.unit||!Number.isFinite(perPackage)||!Number.isFinite(request.value)||perPackage<=request.value;
   }):prepared;
   const base=cmp.planFromOptions(item,exact,review,selection[item.id]||'',quantities[item.id]??null);
   const dimension=base?.unit||cmp.group(item,exact);
   const matching=[...new Map([...exact,...review].map(p=>[p.key,p])).values()]
    .filter(p=>p.size.unit===dimension&&(!selection[item.id]||p.key===selection[item.id]));
   const candidates=selection[item.id]||quantities[item.id]!=null?matching:removeDearerEquivalentOffers(matching,item);
   const options=[];
   for(const p of candidates){
    const picked=cmp.purchase(item,p,quantities[item.id]??null,!!selection[item.id]),key=merchant(p);
    if(!picked||!key)continue;
    picked.item_id=item.id;picked.store_key=key;options.push(picked);
   }
   if(streaming){
    // Establish the original global quantity reference before searching any
    // batch: picking a reference from a partial catalogue changes the feasible set.
    const unitCompare=(x,y)=>x.effective_unit_price-y.effective_unit_price||x.cost-y.cost||x.product.key.localeCompare(y.product.key);
    const compare=renewal?(x,y)=>projected(x)-projected(y)||x.effective_unit_price-y.effective_unit_price||unitCompare(x,y):unitCompare;
    function known(p){const merchants=new Map();for(const x of parts(p)){if(!merchants.has(x.store_key))merchants.set(x.store_key,[]);merchants.get(x.store_key).push(x);}return [...merchants.values()].every(ps=>pricing.variants(ps,ps[0].product.store_type).some(v=>!v.price_unknown));}
    let reference=null,count=0,minimum=Infinity,hasMixed=!selection[item.id]&&quantities[item.id]==null;
    const streamKeys=new Set();
    async function allOptions(consume){
     for(const p of options){if(cancelled())throw Error('cancelled');await consume(p);}
     if(hasMixed)await mixtures(item,candidates,options,consume);
    }
    await allOptions(async p=>{
     count++;minimum=Math.min(minimum,bundleFloor(p));for(const key of storeKeys(p))streamKeys.add(key);
     if((!reference||compare(p,reference)<0)&&known(p))reference=p;
    });
    if(count===options.length)hasMixed=false;
    if(!reference){unresolved.push(item.id);continue;}
    const floor=reference.target!==null&&reference.target!==undefined&&!selection[item.id]&&quantities[item.id]==null?reference.target:reference.total;
    const meetsQuantity=p=>floor===null||p.total!==null&&p.total+1e-8>=floor;
    required.push({item,options:options.filter(meetsQuantity),unitOptions:[reference],streamKeys,streamCount:count,streamMinimum:minimum,
     streamOptions:consume=>allOptions(async p=>{if(meetsQuantity(p))await consume(p);})});
    continue;
   }
   if(!selection[item.id]&&quantities[item.id]==null)await mixtures(item,candidates,options);
   options.sort((x,y)=>x.effective_unit_price-y.effective_unit_price||x.cost-y.cost||x.product.key.localeCompare(y.product.key));
   if(!options.length){unresolved.push(item.id);continue;}
   // Keep different package sizes and mixed options available for payable and
   // per-line comparisons, even when they are from the same merchant.
   const unitOrder=renewal?[...options].sort((x,y)=>projected(x)-projected(y)||x.effective_unit_price-y.effective_unit_price):options;
   // Start at the lowest effective unit price, then permit a more expensive
   // product to save order fees, without losing any of that line's quantity.
   // Consumer-piece and manual constraints were already enforced by purchase.
   function known(p){const merchants=new Map();for(const x of parts(p)){if(!merchants.has(x.store_key))merchants.set(x.store_key,[]);merchants.get(x.store_key).push(x);}return [...merchants.values()].every(ps=>pricing.variants(ps,ps[0].product.store_type).some(v=>!v.price_unknown));}
   const reference=unitOrder.find(known);
   if(!reference){unresolved.push(item.id);continue;}
   // Explicit weight/volume is the user's minimum, not the size of the
   // lowest-unit-price package. Preserve the existing reference for
   // unspecified amounts and deliberate manual quantity overrides.
   const floor=reference.target!==null&&reference.target!==undefined&&!selection[item.id]&&quantities[item.id]==null?reference.target:reference.total;
   const meetsQuantity=p=>floor===null||p.total!==null&&p.total+1e-8>=floor;
   const eligible=options.filter(meetsQuantity);
   // After establishing the mandatory quantity floor, ordinary options at
   // a threshold-free, non-promotional merchant have identical effects on
   // every other line. A lower goods cost dominates, even across package
   // sizes. Keep all alternatives for manual review and larger-package advice.
   const cheapestByMerchant=new Map();
   function ordinaryKey(p){
    if(hasQuotedCart||p.parts||p.product.amazing||!Number.isSafeInteger(p.cost)||
      promotionalMerchants.has(p.store_key)&&promotionalIdentities.has(identityKey(p.product,p.store_key)))return null;
    const promotional=promotionalMerchants.has(p.store_key);
    // At a promotional merchant keep the same package count: every
    // feasible partition can substitute packages in the identical bins.
    return JSON.stringify([p.store_key,promotional?p.quantity:null]);
   }
   for(const p of eligible){
    const key=ordinaryKey(p);if(key===null)continue;
    const old=cheapestByMerchant.get(key);if(!old||p.cost<old.cost)cheapestByMerchant.set(key,p);
   }
   const reduced=eligible.filter(p=>{
    const key=ordinaryKey(p);if(key===null)return true;
    const cheap=cheapestByMerchant.get(key);
    if(cheap===p)return true;
    if(p.cost===cheap.cost){
     // Equal goods cost is interchangeable only if no order threshold
     // or SKU promotion interaction can distinguish the alternatives.
     const f=rule(p.store_key);return !!(f.minimum_order?.value||f.free_delivery_over?.value);
    }
    return !ordinaryDominates(p.store_key,cheap.cost,p.cost,promotionalMerchants.has(p.store_key)?p.quantity:1);
   });
   // A promotion belongs to a SKU, not a product name. Distinct SKUs can
   // compete for a shared per-order quota; keep them unless their identity
   // is exclusive to this line and both price tiers and stock are dominated.
   // Preserve all mixed bundles and threshold/quote-sensitive choices.
   const promoGroups=new Map(),promoDominated=new Set();
   if(!hasQuotedCart)for(const p of reduced){
    if(p.parts||!p.product.amazing||identityLines.get(identityKey(p.product,p.store_key))!==item.id)continue;
    const f=rule(p.store_key),t=pricing.tiers(p.product),stock=p.product.amazing_remaining;
    const threshold=Math.max(f.minimum_order?.value??0,f.free_delivery_over?.value??0);
    const ordinary=cheapestByMerchant.get(JSON.stringify([p.store_key,p.quantity]));
    // An ordinary alternative that costs no more than even the best
    // possible promotional bill also frees the scarce Amazing slot.
    if(ordinary&&ordinary.cost/p.quantity>=threshold&&ordinary.cost<=p.quantity*Math.min(t.amazing??t.base,t.base)){
     promoDominated.add(p);continue;
    }
    if(!t.base_verified||t.amazing===null||Math.min(t.amazing,t.base)<threshold||
     !Number.isSafeInteger(stock)||stock<1||!Number.isSafeInteger(t.base)||!Number.isSafeInteger(t.amazing))continue;
    const expiry=Number.isFinite(p.product.amazing_expires_at)?p.product.amazing_expires_at:null;
    const key=JSON.stringify([p.store_key,p.quantity,expiry]);
    if(!promoGroups.has(key))promoGroups.set(key,[]);
    promoGroups.get(key).push({p,base:t.base,special:t.amazing,stock});
   }
   for(const group of promoGroups.values()){
    const frontier=[];
    group.sort((a,b)=>a.base-b.base||a.special-b.special||b.stock-a.stock);
    for(const entry of group){
     if(frontier.some(v=>v.special<=entry.special&&v.stock>=entry.stock))promoDominated.add(entry.p);
     else frontier.push(entry);
    }
   }
   pruned+=promoDominated.size;
   const payableOrder=reduced.filter(p=>!promoDominated.has(p)).sort((x,y)=>projected(x,true)-projected(y,true)||x.cost-y.cost);
   required.push({item,options:payableOrder,unitOptions:[reference,...unitOrder.filter(p=>p!==reference&&meetsQuantity(p))]});
  }
  // A whole ordinary merchant may be redundant: if another merchant can
  // supply every one of its eligible lines for no more goods cost and no
  // higher fixed charges, replacing that merchant cannot increase the
  // payable total or store count. Exclude threshold/promotion/quote cases,
  // multi-merchant bundles and uncertain fees from this proof.
  // Many different SKU combinations have exactly the same economic effects.
  // Canonicalize ordinary package prices and multiplicities per merchant;
  // retain SKU identity, tiers and stock wherever an Amazing slot can be
  // shared. The quantity floor has already been established. Keep the
  // original options in unitOptions for manual/larger-package comparison.
  let equivalentBundles=0;
  if(!streaming&&!hasQuotedCart)for(const line of required){
   const seen=new Set(),distinct=[],ordinaryGroups=new Map();
   for(const option of line.options){
    const profile=new Map(),ordinaryCosts=new Map(),coupledPicks=[];let purelyOrdinary=true,verified=true;
    for(const p of parts(option)){
     const t=pricing.tiers(p.product),coupled=p.product.amazing||promotionalIdentities.has(identityKey(p.product,p.store_key));
     if(!t.base_verified)verified=false;
     // Without any Amazing products at this merchant, the allocator never
     // splits its order. Its only economic input is the goods subtotal.
     if(!promotionalMerchants.has(p.store_key)&&!coupled&&t.base_verified){
      const key=JSON.stringify([p.store_key,'subtotal']);
      profile.set(key,(profile.get(key)||0)+t.base*p.quantity);
      ordinaryCosts.set(p.store_key,(ordinaryCosts.get(p.store_key)||0)+t.base*p.quantity);
     }else{
      purelyOrdinary=false;
      const key=JSON.stringify([p.store_key,coupled?pricing.identity(p.product):null,t.base,t.amazing,t.base_verified,
       coupled?p.product.amazing_remaining??null:null,coupled?p.product.amazing_expires_at??null:null]);
      if(coupled)coupledPicks.push(JSON.stringify([key,p.quantity]));
      else profile.set(key,(profile.get(key)||0)+p.quantity);
     }
    }
    const signature=JSON.stringify([[...profile].sort((a,b)=>a[0].localeCompare(b[0])),coupledPicks.sort()]);
    if(verified&&seen.has(signature)){equivalentBundles++;continue;}
    if(verified)seen.add(signature);distinct.push(option);
    if(purelyOrdinary&&ordinaryCosts.size>1&&[...ordinaryCosts.values()].every(Number.isSafeInteger)){
     const stores=[...ordinaryCosts.keys()].sort(),key=JSON.stringify(stores);
     if(!ordinaryGroups.has(key))ordinaryGroups.set(key,[]);
     ordinaryGroups.get(key).push({option,stores,costs:ordinaryCosts});
    }
   }
   // For multi-store ordinary bundles with identical merchant sets,
   // componentwise cheaper subtotals dominate when thresholds are safe.
   // Cap the pairwise pre-pass (not the candidates) for huge frontiers.
   const dominated=new Set();
   for(const group of ordinaryGroups.values()){
    if(group.length>512)continue;
    group.sort((a,b)=>a.option.cost-b.option.cost);
    const frontier=[];
    for(const entry of group){
     if(frontier.some(prior=>entry.stores.every(k=>prior.costs.get(k)===entry.costs.get(k)||
      ordinaryDominates(k,prior.costs.get(k),entry.costs.get(k))))){dominated.add(entry.option);equivalentBundles++;}
     else frontier.push(entry);
    }
   }
   line.options=distinct.filter(p=>!dominated.has(p));
  }
  pruned+=equivalentBundles;
  const originalKeys=new Set(required.flatMap(line=>streaming?[...line.streamKeys]:line.options.flatMap(storeKeys)));
  const activePromotionMerchants=new Set(required.flatMap(line=>line.options.flatMap(parts).filter(p=>p.product.amazing).map(p=>p.store_key)));
  if(!streaming&&!hasQuotedCart&&required.every(line=>line.options.every(p=>!p.parts))){
   const profiles=new Map();
   for(const key of originalKeys){
    const f=rule(key),other=checkout.otherFee({fields:f}),unknown=unknownByMerchant.get(key);
    const fixed=other?.value??['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((n,k)=>n+(f[k]?.value??0),0);
    if(activePromotionMerchants.has(key)||(!other&&(!f.service_fee||['packaging_fee','processing_fee','tax_fee'].some(k=>!f[k]&&unknown?.has(k))))||
      !Number.isSafeInteger(fixed))continue;
    profiles.set(key,{fixed,fields:f,costs:new Map()});
   }
   for(const [i,line] of required.entries())for(const p of line.options){
    const profile=profiles.get(p.store_key);if(profile)profile.costs.set(i,Math.min(profile.costs.get(i)??Infinity,p.cost));
   }
   // A threshold is also harmless if the cheapest eligible line alone
   // satisfies it: every nonempty basket at this merchant has the same fee.
   for(const [key,p] of profiles){
    const lowest=Math.min(...p.costs.values()),f=p.fields,free=f.free_delivery_over?.value;
    if(lowest<(f.minimum_order?.value??0)||free!==undefined&&lowest<free||free===undefined&&!f.delivery_fee){profiles.delete(key);continue;}
    p.fee=p.fixed+(free===undefined?f.delivery_fee.value:0);
    if(!Number.isSafeInteger(p.fee)||installments&&p.fee===0)profiles.delete(key);
   }
   const dominated=new Set();
   for(const [b,bp] of profiles)for(const [a,ap] of profiles){
    if(a===b||ap.fee>bp.fee||ap.costs.size<bp.costs.size)continue;
    let valid=true,strict=ap.fee<bp.fee||ap.costs.size>bp.costs.size;
    for(const [i,cost] of bp.costs){const alternative=ap.costs.get(i)??Infinity;if(alternative>cost){valid=false;break;}if(alternative<cost)strict=true;}
    if(valid&&(strict||a<b)){dominated.add(b);break;}
   }
   for(const line of required)line.options=line.options.filter(p=>!dominated.has(p.store_key));
   pruned+=dominated.size;
  }
  const ordered=[...required].sort((x,y)=>x.options.length-y.options.length);
  const keys=new Set(required.flatMap(line=>line.options.flatMap(storeKeys)));
  // Preserve the original hardware allowance for manual and larger-package
  // alternatives, even when some merchants are eliminated from the proof.
  if(globalLimit)allowed=Math.max(3,originalKeys.size);
  let best=null,single=null,two=null,three=null,exploredLimit=3;
  const frontiers={best:[],single:[],two:[],three:[]};
  const planBundles=new WeakMap();
  const splitCache=new Map();
  function cartOptions(c,split=false){
   const fields=rule(c.id),minimum=fields.minimum_order?.value,free=fields.free_delivery_over?.value,type=c.picks[0].product.store_type||'supermarket';
   const sensitive=minimum!==undefined||free!==undefined||hasQuotedCart||split;
   const cacheKey=JSON.stringify([c.id,split,c.picks.map(p=>[p.item_id,p.product.key,p.quantity]).sort()]);
   if(priceCache.has(cacheKey))return priceCache.get(cacheKey);
   const options=[];
   for(const v of pricing.variants(c.picks,type,sensitive)){
    if(v.price_unknown)continue;
    if(minimum!==undefined&&v.subtotal<minimum)continue;
    const lines=v.picks.map(p=>p.line),matchedQuote=split||installments?null:observations.filter(q=>!(q.fields.installment_fee?.value>0)&&checkout.reconcile(q,lines).verified).pop(),matched=matchedQuote?checkout.reconcile(matchedQuote,lines):null,amounts={...fields,...matchedQuote?.fields};for(const k of matchedQuote?.unknown_fields||[])delete amounts[k];
    let delivery=amounts.delivery_fee?.value??null;if(!matchedQuote?.fields.delivery_fee&&free!==undefined&&v.subtotal>=free)delivery=0;
    // A total for other charges replaces its components, not adds to them.
    // Never use a store-level aggregate in preference to exact cart evidence.
    const aggregate=matchedQuote?checkout.otherFee(matchedQuote):checkout.otherFee({fields:amounts});
    const service=aggregate?null:amounts.service_fee?.value??null,extra={};if(aggregate)extra.other_fee=aggregate.value;else for(const key of ['packaging_fee','processing_fee','tax_fee']){if(amounts[key])extra[key]=amounts[key].value;else if(unknownByMerchant.get(c.id)?.has(key)||matchedQuote?.unknown_fields?.includes(key))extra[key]=null;}
    const baseTotal=matched?matched.total:v.subtotal+(delivery??0)+(service??0)+Object.values(extra).reduce((n,v)=>n+(v??0),0),finance=installments?checkout.installmentFee(baseTotal):0;
    if(installments)extra.installment_fee=finance;
    options.push({...c,...v,lines,extra_fees:extra,delivery_fee:delivery,service_fee:service,minimum_order:minimum??null,free_delivery_over:free??null,verified:!!matched,other_fee_derived:aggregate?.derived===true,unknown_fees:!matched&&(delivery===null||(!aggregate&&service===null)||Object.values(extra).some(v=>v===null)),price_unknown:v.price_unknown,known_total:baseTotal+(finance??0)});
   }
   if(priceCache.size>=300)priceCache.clear();priceCache.set(cacheKey,options);return options;
  }
  // For fixed goods, choose promotion allocations and order splits by payable cost.
  const cheaper=(x,y)=>!y||(Number(!!x.unknown_fees)-Number(!!y.unknown_fees)||x.known_total-y.known_total||x.price_unknown-y.price_unknown||x.subtotal-y.subtotal)<0;
  function summary(carts){return {carts,subtotal:carts.reduce((n,c)=>n+c.subtotal,0),known_total:carts.reduce((n,c)=>n+c.known_total,0),price_unknown:carts.reduce((n,c)=>n+c.price_unknown,0),unknown_fees:carts.filter(c=>c.unknown_fees).length};}
  function portion(p,quantity){return {...p,quantity,total:p.total===null?null:p.total*quantity/p.quantity,cost:p.cost*quantity/p.quantity,line:{...p.line,quantity}};}
  async function merchantPlans(c,maxOrders,quick=false,allowUnknownSplits=false){
   const cacheKey=JSON.stringify([c.id,maxOrders,quick,allowUnknownSplits,c.picks.map(p=>[p.item_id,p.product.key,p.quantity]).sort()]);if(splitCache.has(cacheKey))return splitCache.get(cacheKey);
   let base=null;for(const v of cartOptions(c))if(cheaper(v,base))base=v;
   if(!base)return [];const plans=new Map([[1,summary([base])]]);
   const promo=c.picks.filter(p=>pricing.tiers(p.product).amazing!==null),savings=new Map(),remaining=new Map(),demand=new Map();
   // Each order can discount a SKU once, within the observed stock across orders.
   const skuLimit=resources.renew_amazing_per_order===false?1:maxOrders;
   for(const p of promo){
    const t=pricing.tiers(p.product),key=pricing.identity(p.product);
    savings.set(key,Math.max(savings.get(key)||0,t.base-t.amazing));
    demand.set(key,(demand.get(key)||0)+p.quantity);
    const stock=p.product.amazing_remaining??Infinity;
    remaining.set(key,Math.min(remaining.get(key)??Infinity,stock,skuLimit));
   }
   const potential=base.subtotal-c.picks.reduce((n,p)=>n+p.quantity*pricing.tiers(p.product).base,0)+[...savings].reduce((n,[k,v])=>n+v*Math.min(demand.get(k),remaining.get(k)),0);
   // Compare observed amounts; missing charges remain unknown on every order.
   if(resources.repeat_orders===false||maxOrders<2||base.price_unknown||base.unknown_fees&&!allowUnknownSplits||!promo.length||potential<=0)return [...plans.values()];
   const count=c.picks.reduce((n,p)=>n+p.quantity,0),cap=Math.min(maxOrders,count);
   const floors=Array.from({length:cap+1},(_,k)=>k<2?0:merchantFloor(c.picks,k));
   const canBeatBase=k=>floors[k]<base.known_total;
   if(!floors.slice(2).some((_,i)=>canBeatBase(i+2)))return [...plans.values()];
   const improves=v=>!v.price_unknown&&(!v.unknown_fees||allowUnknownSplits&&base.unknown_fees)&&v.known_total<base.known_total;
   function tick(){
    if(cancelled())throw Error('cancelled');
    if(++allocationNodes%32===0&&performance.now()-sliceStarted>=12)return yieldToBrowser('orders');
   }
   const visited=new Set();
   const proven=k=>!canBeatBase(k)||plans.has(k)&&plans.get(k).known_total<=floors[k]+1e-8;
   async function consider(bins,seedOnly=false){
    if(bins.length<2)return;
    const pause=tick();if(pause)await pause;
    if(proven(bins.length)){pruned++;return;}
    const signature=bins.map(b=>b.join(',')).sort().join('|');if(!seedOnly&&visited.has(signature))return;if(!seedOnly){if(visited.size>=8192)visited.clear();visited.add(signature);}
    const choices=bins.map(b=>cartOptions({...c,picks:c.picks.flatMap((p,i)=>b[i]?[portion(p,b[i])]:[])},true).filter(v=>!v.unknown_fees||allowUnknownSplits&&base.unknown_fees));if(choices.some(v=>!v.length))return;
    // The best allocation of an earlier partition with this order count
    // is also a valid incumbent for the current partition. Never prune
    // equality, since subtotal/price certainty may break a cost tie.
    const incumbent=plans.get(bins.length);
    let best=null;
    function take(v,used){const next=new Map(used);for(const p of v.picks)if(p.amazing_quantity){const key=pricing.identity(p.product),n=(next.get(key)||0)+p.amazing_quantity;if(n>(remaining.get(key)??Infinity))return null;next.set(key,n);}return next;}
    // For coupled promotion allowances, relax stock constraints for the
    // unprocessed orders to obtain an admissible remaining payable cost.
    // Equal stock usage at the same depth has exactly the same continuations.
    const suffix=Array(choices.length+1).fill(0),allocationMemo=new Map();
    for(let i=choices.length-1;i>=0;i--)suffix[i]=suffix[i+1]+choices[i].reduce((n,v)=>Math.min(n,v.known_total),Infinity);
    if(incumbent&&suffix[0]>incumbent.known_total||suffix[0]>=base.known_total){pruned++;return;}
    async function allocate(i,carts,used,total=0,subtotal=0,unknown=0){
     const pause=tick();if(pause)await pause;
     const lower=total+suffix[i];
     if(lower>=base.known_total||best&&lower>best.known_total||incumbent&&lower>incumbent.known_total){pruned++;return;}
     if(i===choices.length){const v=summary(carts);if(improves(v)&&cheaper(v,best))best=v;return;}
     const key=JSON.stringify([i,[...used].filter(([,n])=>n>0).sort()]),state={known_total:total,price_unknown:unknown,subtotal},prior=allocationMemo.get(key);
     if(prior&&!cheaper(state,prior)){pruned++;return;}
     if(allocationMemo.size>=4096)allocationMemo.clear();
     allocationMemo.set(key,state);
     for(const v of choices[i]){const next=take(v,used);if(next)await allocate(i+1,[...carts,v],next,total+v.known_total,subtotal+v.subtotal,unknown+v.price_unknown);}
    }
    const seen=new Set();let coupled=false;
    for(const rows of choices)for(const key of new Set(rows[0].picks.map(p=>pricing.identity(p.product)))){if(seen.has(key)&&(remaining.get(key)??Infinity)<(demand.get(key)||0))coupled=true;seen.add(key);}
    // Repeated SKUs only compete across orders when observed stock or the
    // renewal policy cannot cover all requested packages. Otherwise each
    // order can be priced independently, without a Cartesian allocation search.
    if(seedOnly&&coupled){const carts=[];let used=new Map();for(const rows of choices){let choice=null,nextUsed=null;for(const v of rows){const next=take(v,used);if(next&&cheaper(v,choice)){choice=v;nextUsed=next;}}if(!choice)break;carts.push(choice);used=nextUsed;}const v=summary(carts);if(carts.length===choices.length&&improves(v))best=v;}
    else if(!coupled){const carts=choices.map(rows=>rows.reduce((best,v)=>cheaper(v,best)?v:best,null)),v=summary(carts);if(improves(v))best=v;}
    else await allocate(0,[],new Map());
    if(best&&cheaper(best,plans.get(bins.length)))plans.set(bins.length,best);
   }
   // Balanced seeds cover large quantities before exhaustive package partitioning.
   for(let k=2;k<=cap;k++){if(proven(k))continue;const bins=Array.from({length:k},()=>c.picks.map(()=>0));let at=0;for(let i=0;i<c.picks.length;i++)for(let q=0;q<c.picks[i].quantity;q++)bins[at++%k][i]++;await consider(bins,true);}
   async function visit(i,unit,bins,startBin=0){
    const pause=tick();if(pause)await pause;if(i===c.picks.length){await consider(bins);return;}
    if(Array.from({length:cap-Math.max(2,bins.length)+1},(_,n)=>n+Math.max(2,bins.length)).every(proven)){pruned++;return;}
    // Orders have no identity until finalisation. At a fixed recursion
    // state, assigning the next identical package to either of two
    // identical eligible bins differs only by a permutation of orders.
    // Keep the first representative (smallest index respects startBin).
    const equivalent=new Set();
    for(let j=startBin;j<=Math.min(bins.length,cap-1);j++){
     const fresh=j===bins.length;
     if(!fresh){const key=bins[j].join(',');if(equivalent.has(key)){pruned++;continue;}equivalent.add(key);}
     if(fresh)bins.push(c.picks.map(()=>0));bins[j][i]++;
     if(unit+1===c.picks[i].quantity)await visit(i+1,0,bins,0);else await visit(i,unit+1,bins,j);
     bins[j][i]--;if(fresh)bins.pop();
    }
   }
   if(!quick)await visit(0,0,[]);
   const result=[...plans.values()];if(splitCache.size>=200)splitCache.clear();splitCache.set(cacheKey,result);return result;
  }
  async function evaluate(bundles,limit,quick=false,allowUnknownSplits=false){
   if(!bundles.length)return null;const picks=bundles.flatMap(parts),stores=new Map();
   for(const p of picks){let c=stores.get(p.store_key);if(!c){c={id:p.store_key,name:names.get(p.store_key)||p.product.store_name||'فروشگاه',picks:[],lines:[]};stores.set(p.store_key,c);}c.picks.push(p);c.lines.push(p.line);}
   if(stores.size>limit||stores.size>allowed)return null;
   const orderAllowance=globalLimit?(resources.renew_amazing_per_order!==false?stores.size+limits.max-1:Math.max(limits.max,stores.size)):allowed;
   let frontier=new Map([[0,summary([])]]);
   for(const c of stores.values()){
    const variants=await merchantPlans(c,orderAllowance-stores.size+1,quick,allowUnknownSplits),next=new Map();
    for(const prior of frontier.values())for(const v of variants){const n=prior.carts.length+v.carts.length;if(n>orderAllowance)continue;const joined=summary([...prior.carts,...v.carts]);if(cheaper(joined,next.get(n)))next.set(n,joined);}
    frontier=next;
   }
   let chosen=null;for(const v of frontier.values())if(cheaper(v,chosen)||chosen&&!!v.unknown_fees===!!chosen.unknown_fees&&v.price_unknown===chosen.price_unknown&&v.known_total===chosen.known_total&&v.carts.length<chosen.carts.length)chosen=v;
   if(!chosen)return null;
   const counts=new Map(),orders=new Map();for(const c of chosen.carts)counts.set(c.id,(counts.get(c.id)||0)+1);
   const finalized=chosen.carts.map(c=>{const index=(orders.get(c.id)||0)+1;orders.set(c.id,index);return {...c,store_key:c.id,id:c.id+'|order:'+index,order_index:index,store_orders:counts.get(c.id)};});
   // UI and checkout comparisons retain the requested total, not the last split.
   const combined=picks.map(p=>{const parts=finalized.flatMap(c=>c.picks).filter(x=>x.item_id===p.item_id&&x.store_key===p.store_key&&x.product.key===p.product.key),cost=parts.reduce((n,x)=>n+x.cost,0);return {...p,cost,amazing_quantity:parts.reduce((n,x)=>n+x.amazing_quantity,0),base_quantity:parts.reduce((n,x)=>n+x.base_quantity,0),post_amazing_price:parts[0].post_amazing_price,price_unknown:parts.some(x=>x.price_unknown),effective_unit_price:p.total?cost*(['g','ml'].includes(p.unit)?1000:1)/p.total:null,order_count:parts.length,line:{...p.line,subtotal:cost}};});
   const knownFees=finalized.reduce((n,c)=>n+(c.delivery_fee??0)+(c.service_fee??0)+Object.values(c.extra_fees).reduce((sum,v)=>sum+(v??0),0),0);
   const plan={picks:combined,carts:finalized,store_count:stores.size,order_count:finalized.length,total:chosen.known_total,known_fees:knownFees,unknown_fees:finalized.filter(c=>c.unknown_fees).length,price_unknown:chosen.price_unknown,complete:unresolved.length===0};
   planBundles.set(plan,bundles.slice());
   return plan;
  }
  function remember(value){
   if(!value)return;
   const prior=[best,single,two,three];
   retain(frontiers.best,value);best=cheapest(frontiers.best);proofUpper=best.total;
   if(value.store_count===1){retain(frontiers.single,value);single=cheapest(frontiers.single);}
   if(value.store_count<=2){retain(frontiers.two,value);two=cheapest(frontiers.two);}
   if(value.store_count<=3){retain(frontiers.three,value);three=cheapest(frontiers.three);}
   if([best,single,two,three].some((p,i)=>p!==prior[i]))onProgress({best,single,two,three,frontiers,unresolved,nodes,bounded:false,cannot_cover:required.length>0&&!best});
   const candidate={best,single,two,three}[focus];
   if(!seedOnly&&!pauseUsed&&pauseDeadline===Infinity&&candidate?.complete&&
     Number.isFinite(resources.optimizer_proof_pause_ms)&&resources.optimizer_proof_pause_ms>0&&typeof resources.optimizer_pause==='function')
    pauseDeadline=Number.isFinite(resources.optimizer_proof_deadline)?resources.optimizer_proof_deadline:Date.now()+resources.optimizer_proof_pause_ms;
  }
  // Unknown charges must not hide possible savings from renewed promotions.
  // Keep the exact one-order proof separate from provisional repeat-order
  // candidates: their final payable amount and global optimum are unknown.
  const provisionalRepeats=[];
  function repeatRisk(){return resources.repeat_orders!==false&&resources.renew_amazing_per_order!==false&&
   (items.length>1||items.some(i=>i.quantity>1||(quantities[i.id]??0)>1))&&
   [...promotionalMerchants].some(missingFixedFee);}
  function validRepeat(plan){
   if(!plan?.complete||plan.price_unknown||!plan.unknown_fees||plan.order_count<=plan.store_count)return false;
   if(plan.store_count>focusCap)return false;
   return required.every((line,i)=>{
    const picks=plan.picks.filter(p=>p.item_id===line.item.id),ref=line.unitOptions[0];
    const floor=bulkProof?bulkProof.floors[i]:(ref.target!=null&&!selection[line.item.id]&&quantities[line.item.id]==null?ref.target:ref.total);
    if(!picks.length||picks.some(p=>p.unit!==ref.unit)||floor!=null&&picks.reduce((n,p)=>n+(p.total??0),0)+1e-8<floor)return false;
    if(selection[line.item.id]&&picks.some(p=>p.product.key!==selection[line.item.id]))return false;
    if(quantities[line.item.id]!=null&&picks.reduce((n,p)=>n+p.quantity,0)!==quantities[line.item.id])return false;
    if(ref.consumer_target!=null&&quantities[line.item.id]==null&&!selection[line.item.id]&&picks.reduce((n,p)=>n+p.quantity*packages.units(p.product.title),0)!==ref.consumer_target)return false;
    return true;
   });
  }
  async function considerRepeat(bundles,limit){
   if(!repeatRisk()||!bundles?.length||!bundles.flatMap(parts).some(p=>p.product.amazing&&missingFixedFee(p.store_key)))return;
   const candidate=await evaluate(bundles,Math.min(limit,focusCap),true,true);
   if(validRepeat(candidate))retain(provisionalRepeats,candidate);
  }
  async function finishRepeats(){
   if(!repeatRisk())return false;
   const exact=[...new Set(Object.values(frontiers).flat())];
   for(const p of exact)if(p.unknown_fees&&planBundles.has(p))await considerRepeat(planBundles.get(p),allowed);
   for(const p of resources.optimizer_repeat_seed||[])if(validRepeat(p))retain(provisionalRepeats,p);
   // A fully priced incumbent always takes precedence over an unknown bill.
   // If a capped mode has no fully priced answer, the repeated-order search
   // remains explicitly incomplete, even if none of these seeds improves it.
   const relevant=focus?{best,single,two,three}[focus]:best;
   const incomplete=(!relevant||!fullyPriced(relevant))||(!focus&&[single,two,three].some(p=>p&&!fullyPriced(p)));
   if(incomplete&&!seedOnly)for(const p of provisionalRepeats)remember(p);
   return incomplete;
  }
  if(bulkProof){
   allowed=Math.max(allowed,...bulkProof.winners.map(w=>w.stores));
   for(const w of bulkProof.winners){
    const candidate=await evaluate(w.bundles,allowed);
    // Validate the relaxation against the authoritative allocator, especially
    // when an unknown post-promotion tier may compete for a discount slot.
    if(!candidate?.complete||candidate.price_unknown||candidate.unknown_fees!==w.stores||candidate.order_count!==w.stores||candidate.total!==w.c)
     return solveGroup(items,results,quotes,selection,quantities,{...resources,optimizer_bulk_dp:false},cancelled,onProgress,onStatus,seedOnly);
    remember(candidate);
   }
   const repeatUnproven=await finishRepeats();
   proofMethod=repeatUnproven?'repeat-orders-provisional':'known-amount-dp';proofStates=bulkProof.work;covered=1;report('baskets',true);
   return {best,single,two,three,frontiers,largerThan:async()=>null,cannot_cover:!best,unresolved,nodes,bounded:repeatUnproven,repeat_unproven:repeatUnproven,known_amount_proven:!repeatUnproven,bulk_dp_peak:bulkProof.peak,mixture_memory_estimate:0,base_limit:3,hardware_limit:allowed,explored_limit:allowed,elapsed_ms:Date.now()-started,assumptions:['هزینهٔ نامعلوم صفر فرض نشده است؛ فقط مبلغ معلوم بهینه شده است.']};
  }
  if(streaming){
   // Same package enumerator, global reference, admissible bundle bound
   // and authoritative order allocator as the retained search. Generate
   // one allocation at a time instead of materialising the mixture list.
   // Safe dominance shortcuts are omitted here, never replaced by a
   // candidate cap. Largest streams go first to minimise regeneration.
   const lines=[...required].sort((a,b)=>b.streamCount-a.streamCount),limit=Math.min(allowed,focusCap);
   const unavoidableUnknown=lines.some(line=>[...line.streamKeys].every(missingFixedFee));
   const suffix=Array(lines.length+1).fill(0);
   for(let i=lines.length-1;i>=0;i--)suffix[i]=suffix[i+1]+lines[i].streamMinimum;
   exploredLimit=Math.min(limit,originalKeys.size||1);
   streamPhase='proof';proofMethod='branch-and-bound';report('proof',true);
   const unitSeed=required.map(x=>x.unitOptions[0]);
   remember(await evaluate(unitSeed,limit,renewal));await considerRepeat(unitSeed,limit);
   const picks=[],stores=new Set();
   async function walk(i,goods){
    if(cancelled())throw Error('cancelled');
    if(++nodes%32===0&&performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
    const incumbent=focus?{best,single,two,three}[focus]:null;
    // Use the ordinary proof's cost-comparability rule: a known-price
    // basket takes precedence over an unknown bill. Unknown-fee bounds
    // are safe only if an unknown charge is unavoidable. Keep equality.
    if(incumbent&&(fullyPriced(incumbent)||focus==='best'&&(unavoidableUnknown||[...stores].some(missingFixedFee)))&&!(hasQuotedCart&&!installments)&&goods+suffix[i]>incumbent.total+1e-8){pruned++;return;}
    if(i===lines.length){
     proofStates++;remember(await evaluate(picks,limit));
     if(proofStates%64===0){priceCache.clear();splitCache.clear();}
     return;
    }
    await lines[i].streamOptions(async option=>{
     const fresh=storeKeys(option).filter(k=>!stores.has(k));
     if(stores.size+fresh.length>limit){pruned++;return;}
     for(const k of fresh)stores.add(k);picks.push(option);
     await walk(i+1,goods+bundleFloor(option));
     picks.pop();for(const k of fresh)stores.delete(k);
    });
   }
   if(lines.length)await walk(0,0);
   async function largerThanStream(base,storeLimit){
    if(!base?.complete||!fullyPriced(base))return null;
    const bundles=planBundles.get(base);if(!bundles)return null;
    const byItem=new Map(required.map(line=>[line.item.id,line]));let larger=null;
    for(const [index,bundle] of bundles.entries()){
     const current=cmp.combine(base.picks.filter(p=>p.item_id===bundle.item_id));
     await byItem.get(bundle.item_id).streamOptions(async option=>{
      if(option.unit!==current.unit||option.total<=current.total)return;
      if(cancelled())throw Error('cancelled');
      const next=bundles.slice();next[index]=option;
      const candidate=await evaluate(next,storeLimit,true);
      if(!candidate||!fullyPriced(candidate))return;
      const upgraded=cmp.combine(candidate.picks.filter(p=>p.item_id===bundle.item_id));
      if(upgraded.effective_unit_price<current.effective_unit_price&&better(candidate,larger))larger=candidate;
     });
    }
    priceCache.clear();splitCache.clear();return larger;
   }
   const repeatUnproven=await finishRepeats();
   if(repeatUnproven)proofMethod='repeat-orders-provisional';
   else if(focus==='best'&&best&&fullyPriced(best)){proofLower=best.total;proofUpper=best.total;proofMethod='certified';}
   priceCache.clear();splitCache.clear();covered=1;report('baskets',true);
   return {best,single,two,three,frontiers,largerThan:largerThanStream,cannot_cover:required.length>0&&!best,unresolved,nodes,bounded:repeatUnproven,repeat_unproven:repeatUnproven,memory_continuation:true,mixture_memory_estimate:0,base_limit:3,hardware_limit:allowed,explored_limit:exploredLimit,elapsed_ms:Date.now()-started,assumptions:['موجودی و قیمت نهایی باید در فروشگاه تأیید شوند.','هزینهٔ نامعلوم صفر فرض نشده است؛ مبلغ معلوم جدا نمایش داده می‌شود.']};
  }
  // Seed across the full candidate list before exhaustive enumeration, including
  // combinations requiring >3 stores when the hardware budget permits them.
  const priceSeed=required.map(x=>x.options[0]),unitSeed=required.map(x=>x.unitOptions[0]);
  remember(await evaluate(unitSeed,allowed,renewal));remember(await evaluate(priceSeed,allowed,renewal));
  await considerRepeat(unitSeed,allowed);await considerRepeat(priceSeed,allowed);
  const within=(p,keys)=>storeKeys(p).every(k=>keys.has(k));
  // Also check a shared-merchant starting basket. Individually cheapest goods
  // may span several shops, so seed the obvious consolidation as well.
  let sharedSeed=null,sharedEstimate=Infinity;
  for(const key of keys){const set=new Set([key]),picks=required.map(x=>x.unitOptions.find(p=>within(p,set)));if(!picks.every(Boolean))continue;const estimate=picks.reduce((n,p)=>n+projected(p,true),0);if(estimate<sharedEstimate){sharedEstimate=estimate;sharedSeed=picks;}}
  if(sharedSeed)remember(await evaluate(sharedSeed,1,renewal));
  for(const key of keys){const set=new Set([key]);for(const kind of ['options','unitOptions']){const picks=required.map(x=>x[kind].find(p=>within(p,set)));if(picks.every(Boolean)){remember(await evaluate(picks,1,renewal));await considerRepeat(picks,1);}}}
  // Find useful shared-store covers before enumerating combinations. Otherwise
  // many individually cheap merchants can exhaust the budget before a simple
  // two-store solution is reached. No candidate/store shortlist is imposed.
  const byStore=new Map([...keys].map(key=>[key,required.map(x=>x.options.find(p=>within(p,new Set([key]))))]));
  for(const first of [null,...keys]){
   if(performance.now()-sliceStarted>=12)await yieldToBrowser('baskets');
   if(cancelled())throw Error('cancelled');
   const chosen=new Set(first?[first]:[]),covered=new Set();
   if(first)byStore.get(first).forEach((p,i)=>{if(p)covered.add(i);});
   while(covered.size<required.length&&chosen.size<allowed){
    let next=null,coverage=0,price=Infinity;
    for(const [key,picks] of byStore){if(chosen.has(key))continue;let count=0,cost=0;for(let i=0;i<picks.length;i++)if(picks[i]&&!covered.has(i)){count++;cost+=picks[i].cost;}const f=rule(key);cost+=(f.delivery_fee?.value??0)+(f.other_fee?.value??((f.service_fee?.value??0)+(f.packaging_fee?.value??0)+(f.processing_fee?.value??0)+(f.tax_fee?.value??0)));if(count>coverage||count===coverage&&cost<price){next=key;coverage=count;price=cost;}}
    if(!next||!coverage)break;chosen.add(next);byStore.get(next).forEach((p,i)=>{if(p)covered.add(i);});
   }
   if(covered.size===required.length){const picks=required.map(x=>x.options.find(p=>within(p,chosen)));remember(await evaluate(picks,allowed,renewal));await considerRepeat(picks,allowed);}
  }
  // A remaining line can add at most the number of merchants in one of
  // its options, not every merchant in its catalogue. Reuse option metadata.
  // A line's optimistic promotional bill must still respect its own
  // observed stock and the maximum number of discount slots. Other lines
  // and placement can only make it dearer. In particular do not assume
  // every package in a large quantity gets the Amazing price.
  function bundleFloor(option){
   const ps=parts(option);
   if(!ps.some(p=>p.product.amazing))return ps.reduce((n,p)=>n+p.quantity*priceFloor(p.product),0);
   const groups=new Map();
   for(const p of ps){if(!groups.has(p.store_key))groups.set(p.store_key,[]);groups.get(p.store_key).push(p);}
   let total=0;
   for(const picks of groups.values()){
    const orders=resources.repeat_orders===false||missingFixedFee(picks[0].store_key)?1:limits.max,
     skuOrders=resources.renew_amazing_per_order===false?1:orders;
    const promos=new Map();let base=0;
    for(const p of picks){
     const t=pricing.tiers(p.product),regular=t.base_verified?t.base:priceFloor(p.product);
     base+=regular*p.quantity;
     if(t.amazing===null)continue;
     const key=pricing.identity(p.product),v=promos.get(key)||{quantity:0,stock:Infinity,saving:0};
     v.quantity+=p.quantity;v.stock=Math.min(v.stock,p.product.amazing_remaining??Infinity);
     v.saving=Math.max(v.saving,regular-t.amazing);promos.set(key,v);
    }
    const discounts=[...promos.values()].flatMap(v=>Array(Math.min(v.quantity,v.stock,skuOrders)).fill(v.saving)).sort((a,b)=>b-a);
    total+=Math.max(0,base-discounts.slice(0,orders*pricing.limit(picks[0].product.store_type)).reduce((a,b)=>a+b,0));
   }
   return total;
  }
  const branches=ordered.map(({options})=>options.map(option=>({
   option,keys:storeKeys(option),floor:bundleFloor(option)
  })));
  // Charge each merchant's unavoidable fee at most once in the relaxed
  // problem. Distribute it across all lines that could use that merchant;
  // even a mixed line pays only one share per distinct merchant.
  const feeFloor=new Map(),coverage=new Map();
  for(const rows of branches)for(const key of new Set(rows.flatMap(b=>b.keys)))coverage.set(key,(coverage.get(key)||0)+1);
  for(const key of keys){
   const f=rule(key),other=checkout.otherFee({fields:f})?.value??['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((n,k)=>n+(f[k]?.value??0),0);
   feeFloor.set(key,(f.free_delivery_over?0:f.delivery_fee?.value??0)+other+(installments?checkout.installmentFee(0):0));
  }
  for(const rows of branches)for(const b of rows)b.relaxed=b.floor+b.keys.reduce((n,k)=>n+Math.floor(feeFloor.get(k)/coverage.get(k)),0);
  // Facility-location dual relaxation. Assign each line to one of the
  // merchants touched by its bundle, relaxing the other bundle constraints.
  // Dual line values u satisfy sum_i max(0,u_i-c_ij) <= opening fee_j.
  // The leftover opening fee and positive reduced costs tighten the bound
  // as branches commit to particular stores. Try deterministic line orders.
  const lineCosts=branches.map(rows=>{
   const costs=new Map();for(const b of rows)for(const k of b.keys)costs.set(k,Math.min(costs.get(k)??Infinity,b.floor));return costs;
  });
  const sequence=branches.map((_,i)=>i);
  let dual=null;
  for(const order of [sequence,[...sequence].reverse(),[...sequence].sort((a,b)=>lineCosts[a].size-lineCosts[b].size)]){
   const residual=new Map(feeFloor),values=Array(branches.length).fill(0);let total=0,valid=true;
   for(const i of order){
    let u=Infinity;for(const [k,c] of lineCosts[i])u=Math.min(u,c+residual.get(k));
    if(!Number.isSafeInteger(u)||u<0){valid=false;break;}
    values[i]=u;total+=u;
    for(const [k,c] of lineCosts[i])if(u>c)residual.set(k,residual.get(k)-(u-c));
   }
   if(valid&&Number.isSafeInteger(total)&&(!dual||total>dual.total))dual={total,values,residual};
  }
  // Raise all unconstrained dual line values together. This avoids
  // consuming a merchant's entire fee on an arbitrary first line.
  if(branches.length){
   const values=lineCosts.map(costs=>Math.min(...costs.values())),active=new Set(sequence);
   if(values.every(Number.isSafeInteger)){
    const residual=new Map(feeFloor);
    while(active.size){
     let high=Infinity;
     for(const i of active)for(const [k,c] of lineCosts[i])high=Math.min(high,Math.max(0,c-values[i])+residual.get(k));
     if(!Number.isSafeInteger(high)||high<0)break;
     function feasible(step){
      const spent=new Map();
      for(const i of active)for(const [k,c] of lineCosts[i]){
       const extra=Math.max(0,values[i]+step-c)-Math.max(0,values[i]-c);
       const total=(spent.get(k)||0)+extra;if(total>residual.get(k))return false;
       if(extra)spent.set(k,total);
      }
      return true;
     }
     let lo=0;while(lo<high){const mid=lo+Math.ceil((high-lo)/2);if(feasible(mid))lo=mid;else high=mid-1;}
     if(lo)for(const i of active){
      for(const [k,c] of lineCosts[i]){
       const extra=Math.max(0,values[i]+lo-c)-Math.max(0,values[i]-c);
       if(extra)residual.set(k,residual.get(k)-extra);
      }
      values[i]+=lo;
     }
     const before=active.size;
     for(const i of active)if([...lineCosts[i]].some(([k,c])=>residual.get(k)===0&&values[i]>=c))active.delete(i);
     // Integer residue can prevent a common increment without saturating
     // any constraint. Finish that line with its maximum safe increment.
     if(active.size===before){
      const i=active.values().next().value;let increment=Infinity;
      for(const [k,c] of lineCosts[i])increment=Math.min(increment,Math.max(0,c-values[i])+residual.get(k));
      if(!Number.isSafeInteger(increment)||increment<0)break;
      for(const [k,c] of lineCosts[i]){
       const extra=Math.max(0,values[i]+increment-c)-Math.max(0,values[i]-c);
       if(extra)residual.set(k,residual.get(k)-extra);
      }
      values[i]+=increment;active.delete(i);
     }
    }
    const total=values.reduce((a,b)=>a+b,0);
    if(Number.isSafeInteger(total)&&[...residual.values()].every(v=>Number.isSafeInteger(v)&&v>=0)&&(!dual||total>dual.total))dual={total,values,residual};
   }
  }
  for(const [i,rows] of branches.entries())for(const b of rows)b.dualExtra=dual?Math.max(0,b.floor-dual.values[i]):0;
  const suffixRelaxed=Array(ordered.length+1).fill(0);
  const suffixFloor=Array(ordered.length+1).fill(0);
  for(let i=ordered.length-1;i>=0;i--){
   let lowest=Infinity;
   let relaxed=Infinity;
   for(const branch of branches[i]){
    lowest=Math.min(lowest,branch.floor);relaxed=Math.min(relaxed,branch.relaxed);
   }
   suffixFloor[i]=suffixFloor[i+1]+lowest;
   suffixRelaxed[i]=suffixRelaxed[i+1]+relaxed;
  }
  // At the merchant cap, only options using already selected merchants
  // can finish a basket. Reuse this feasibility check and relaxed goods floor.
  const cappedSuffixCache=new Map();
  function cappedSuffix(index,stores){
   const key=JSON.stringify([index,[...stores].sort()]);
   if(cappedSuffixCache.has(key))return cappedSuffixCache.get(key);
   let floor=0;
   for(let i=index;i<branches.length;i++){
    let lowest=Infinity;
    for(const branch of branches[i])if(branch.keys.every(k=>stores.has(k)))lowest=Math.min(lowest,branch.floor);
    floor+=lowest;
    if(!Number.isFinite(floor))break;
   }
   if(cappedSuffixCache.size>=512)cappedSuffixCache.clear();
   cappedSuffixCache.set(key,floor);
   return floor;
  }
  // Exact relaxation for a branch that may open at most one more store.
  // It incorporates all remaining line coverage and the new store's fee,
  // but ignores promotion coupling, minimums and package interactions.
  const oneMoreCache=new Map();
  function oneMoreSuffix(index,stores){
   const key=JSON.stringify([index,[...stores].sort()]);
   if(oneMoreCache.has(key))return oneMoreCache.get(key);
   const lines=[];
   for(let i=index;i<branches.length;i++){
    let existing=Infinity;const extra=new Map();
    for(const b of branches[i]){
     const fresh=b.keys.filter(k=>!stores.has(k));
     if(!fresh.length)existing=Math.min(existing,b.floor);
     else if(fresh.length===1)extra.set(fresh[0],Math.min(extra.get(fresh[0])??Infinity,b.floor));
    }
    lines.push({existing,extra});
   }
   let floor=lines.reduce((n,l)=>n+l.existing,0);
   // Any uncovered line must be covered by the same newly opened store.
   const missing=lines.filter(l=>l.existing===Infinity).sort((a,b)=>a.extra.size-b.extra.size);
   const candidates=missing.length?missing[0].extra.keys():keys;
   for(const k of candidates){
    if(stores.has(k))continue;
    let cost=feeFloor.get(k);
    for(const l of lines){cost+=Math.min(l.existing,l.extra.get(k)??Infinity);if(cost>=floor)break;}
    floor=Math.min(floor,cost);
   }
   if(oneMoreCache.size>=1024)oneMoreCache.clear();
   oneMoreCache.set(key,floor);return floor;
  }
  // If a mandatory line has no fully priced alternative, every feasible
  // basket has unknown fees. Compare the known amounts in that case, just
  // as better() does, but never prune an equal total (fee-count ties).
  const unavoidableUnknown=required.some(line=>line.options.every(option=>parts(option).some(p=>missingFixedFee(p.store_key))));
  const canCompareCost=(incumbent,stores)=>!!incumbent&&(fullyPriced(incumbent)||
   focus==='best'&&(unavoidableUnknown||[...stores].some(missingFixedFee)));
  let merchantBounds=null,merchantBits=null;
  async function prepareMerchantBounds(){
   const n=ordered.length,m=keys.size,size=2**m;
   // Fall back to the existing exhaustive proof outside the memory/work
   // envelope, or when an exact cash checkout can undercut catalogue fees.
   if(focus!=='best'||!globalLimit||hasQuotedCart&&!installments||resources.optimizer_shard||
      n<3||m<2||m>18||size*(n+1)>3000000||
      branches.reduce((log,rows)=>log+Math.log(rows.length),0)<Math.log(100000))return;
   const ks=[...keys],fees=ks.map(k=>feeFloor.get(k));
   if(fees.some(v=>!Number.isSafeInteger(v)||v<0))return;
   merchantBits=new Map(ks.map((k,i)=>[k,1<<i]));
   const rows=branches.map(bs=>bs.map(b=>({mask:b.keys.reduce((mask,k)=>mask|merchantBits.get(k),0),floor:b.floor})));
   if(rows.some(bs=>bs.some(b=>!Number.isSafeInteger(b.floor)||b.floor<0)))return;
   const maxTotal=fees.reduce((a,b)=>a+b,0)+rows.reduce((sum,bs)=>sum+bs.reduce((v,b)=>Math.max(v,b.floor),0),0);
   if(!Number.isSafeInteger(maxTotal))return;
   proofMethod='merchant-mask-bound';report('proof',true);
   merchantBounds=await merchantMaskBound(rows,fees,async()=>{
    if(cancelled())throw Error('cancelled');
    if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
   });
   const floor=merchantBounds[0][0];
   if(Number.isFinite(floor)&&(!best||floor<=best.total)){
    if(proofLower===null||floor>proofLower){proofLower=floor;proofOrders=null;}
    proofUpper=best?.total??null;
   }
  }
  function cannotImprove(index,picks,stores,limit,goods,relaxed,fees,dualExtra,dualFees){
   const remaining=stores.size===limit?cappedSuffix(index,stores):suffixFloor[index];
   if(remaining===Infinity)return true;
   // Checkout observations may invalidate a catalogue price floor, but
   // never merchant-cap feasibility.
   if(hasQuotedCart&&!installments)return false;
   const minimum=Math.max(1,stores.size);
   const maskFloor=merchantBounds?merchantBounds[index][[...stores].reduce((mask,k)=>mask|merchantBits.get(k),0)]:null;
   const lower=Math.max(goods+remaining+fees,relaxed+suffixRelaxed[index],dual?dual.total+dualExtra+dualFees:0,proofLower??0);
   // The mask table includes existing merchants' opening fees, so add
   // prefix goods only. Strict inequality preserves order-count ties.
   if(maskFloor!==null&&canCompareCost(best,stores)&&goods+maskFloor>best.total){maskPruned++;return true;}
   const targets=[[1,single,'single'],[2,two,'two'],[3,three,'three'],[limit,best,'best']].filter(([cap,_,mode])=>cap>=minimum&&(!focus||mode===focus));
   function dominated(bound,incumbent){
    if(bound===Infinity)return true;
    if(!canCompareCost(incumbent,stores))return false;
    return bound>incumbent.total+1e-8||
     (Number.isSafeInteger(bound)&&bound===incumbent.total&&fullyPriced(incumbent)&&incumbent.order_count<=minimum);
   }
   const possible=[];
   for(const [cap,incumbent] of targets){
    if(dominated(lower,incumbent))continue;
    let bound=lower;
    if(cap===stores.size)bound=Math.max(bound,goods+fees+cappedSuffix(index,stores));
    else if(cap===stores.size+1)bound=Math.max(bound,goods+fees+oneMoreSuffix(index,stores));
    if(!dominated(bound,incumbent))possible.push([bound,incumbent]);
   }
   if(!possible.length)return true;
   if(possible.some(([,p])=>!p))return false;
   const merchants=new Map();for(const p of picks.flatMap(parts)){if(!merchants.has(p.store_key))merchants.set(p.store_key,[]);merchants.get(p.store_key).push(p);}
   let promotionLower=maskFloor===null?remaining:Math.max(remaining,maskFloor-fees);for(const ps of merchants.values()){const cap=resources.repeat_orders===false||missingFixedFee(ps[0].store_key)?1:Math.min(limits.max,ps.reduce((n,p)=>n+p.quantity,0));promotionLower+=Math.min(...Array.from({length:cap},(_,n)=>merchantFloor(ps,n+1)));}
   return possible.every(([bound,incumbent])=>dominated(Math.max(bound,promotionLower),incumbent));
  }
  // Sort once by the cheapest unconditional line cost. A whole suffix
  // of siblings can then be rejected without entering each recursive node.
  for(const rows of branches)rows.sort((a,b)=>a.floor-b.floor||a.relaxed-b.relaxed);
  // Two prefixes that leave exactly the same economic state at each
  // merchant have the same continuation. Keep a bounded transposition
  // table, not a heuristic shortlist. Preserve per-pick promo identity
  // and quantities; for ordinary merchants only the subtotal matters.
  const stateMemo=new Set(),memoBudget=24000;
  const memoEnabled=!!focus&&!hasQuotedCart&&!resources.optimizer_shard&&
    ordered.length>=3&&branches.some(rows=>rows.length>4);
  function economicState(index,picks){
   const totals=new Map(),promos=[];
   for(const p of picks.flatMap(parts)){
    const t=pricing.tiers(p.product);
    if(!t.base_verified)return null;
    const coupled=p.product.amazing||promotionalIdentities.has(identityKey(p.product,p.store_key));
    if(coupled)promos.push(JSON.stringify([p.store_key,pricing.identity(p.product),p.quantity,t.base,t.amazing,
      p.product.amazing_remaining??null,p.product.amazing_expires_at??null]));
    else{
     const ordinary=!promotionalMerchants.has(p.store_key),key=JSON.stringify([p.store_key,ordinary?null:t.base]);
     totals.set(key,(totals.get(key)||0)+(ordinary?t.base*p.quantity:p.quantity));
    }
   }
   return JSON.stringify([index,[...totals].sort((a,b)=>a[0].localeCompare(b[0])),promos.sort()]);
  }
  async function visit(index,picks,stores,limit,share=1,goods=0,relaxed=0,fees=0,dualExtra=0,dualFees=0){
   if(cancelled())throw Error('cancelled');
   if(++nodes%32===0&&performance.now()-sliceStarted>=12)await yieldToBrowser('baskets');
   if(cannotImprove(index,picks,stores,limit,goods,relaxed,fees,dualExtra,dualFees)){pruned++;covered+=share;return;}
   if(memoEnabled&&index>0&&stateMemo.size<memoBudget){
    const key=economicState(index,picks);
    if(key!==null){if(stateMemo.has(key)){pruned++;covered+=share;return;}stateMemo.add(key);}
   }
   if(index===ordered.length){remember(await evaluate(picks,limit));covered+=share;return;}
   const sharePerBranch=share/branches[index].length;
   for(const [branchIndex,{option,keys,floor,relaxed:branchRelaxed,dualExtra:branchDual}] of branches[index].entries()){
    const incumbent=focus==='best'?best:focus==='single'?single:focus==='two'?two:focus==='three'?three:null;
    if(canCompareCost(incumbent,stores)&&!(hasQuotedCart&&!installments)&&goods+floor+suffixFloor[index+1]+fees>incumbent.total+1e-8){
     const skipped=branches[index].length-branchIndex;pruned+=skipped;covered+=skipped*sharePerBranch;break;
    }
    if(index===0&&resources.optimizer_shard&&branchIndex%resources.optimizer_shard.count!==resources.optimizer_shard.index){covered+=sharePerBranch;continue;}const fresh=keys.filter(k=>!stores.has(k));if(stores.size+fresh.length>limit){covered+=sharePerBranch;continue;}fresh.forEach(k=>stores.add(k));picks.push(option);await visit(index+1,picks,stores,limit,sharePerBranch,goods+floor,relaxed+branchRelaxed,fees+fresh.reduce((n,k)=>n+feeFloor.get(k),0),dualExtra+branchDual,dualFees+(dual?fresh.reduce((n,k)=>n+dual.residual.get(k),0):0));picks.pop();fresh.forEach(k=>stores.delete(k));}
  }
  // Exact store-partition DP for large ordinary catalogues. With <=15
  // shopping lines it enumerates line subsets, not the Cartesian product
  // of merchant choices. For each subset retain the cheapest single-store
  // bill, then partition the full mask into <=1/2/3 or unlimited stores.
  // Reusing a merchant in two parts is harmless: merging those parts cannot
  // increase a fixed-fee ordinary bill (guard installment rounding below).
  // Complex promotions, inter-store mixtures or price-sensitive thresholds
  // fall back to the general exhaustive solver.
  async function ordinaryPartition(){
   const n=ordered.length;
   if(!globalLimit||hasQuotedCart||focus&&focus!=='best'||n<8||n>15||keys.size<6||
      branches.reduce((log,rows)=>log+Math.log(rows.length),0)<Math.log(1000000))return false;
   const size=1<<n,full=size-1,profiles=[];
   for(const key of keys){
    if(activePromotionMerchants.has(key))return false;
    const f=rule(key),aggregate=checkout.otherFee({fields:f}),minimum=f.minimum_order?.value??0,free=f.free_delivery_over?.value,
     delivery=f.delivery_fee?.value??null,service=aggregate?null:f.service_fee?.value??null,
     other=aggregate?.value??['packaging_fee','processing_fee','tax_fee'].reduce((a,k)=>a+(f[k]?.value??0),0),
     unknownOther=!aggregate&&(service===null||['packaging_fee','processing_fee','tax_fee'].some(k=>!f[k]&&unknownByMerchant.get(key)?.has(k))),
     fixed=(service??0)+other;
    const choices=Array(n).fill(null);let mask=0,maxGoods=0;
    for(let i=0;i<n;i++)for(const b of branches[i]){
     if(b.keys.length!==1||parts(b.option).some(p=>p.product.amazing)||!Number.isSafeInteger(b.option.cost)||b.option.cost<0)return false;
     if(b.keys[0]!==key)continue;
     const prior=choices[i];
     if(prior&&(minimum>0||free>0)&&prior.cost!==b.option.cost)return false;
     if(!prior||b.option.cost<prior.cost)choices[i]=b.option;
    }
    for(let i=0;i<n;i++)if(choices[i]){mask|=1<<i;maxGoods+=choices[i].cost;}
    const maxBase=maxGoods+fixed+(delivery??0);
    if(!Number.isSafeInteger(maxBase)||maxBase>Number.MAX_SAFE_INTEGER/(n+1))return false;
    // With positive unavoidable charges, merging saves >=1 rial; the
    // rounding error of combining two proportional fees is at most 1.
    // Otherwise only accept the flat minimum-finance regime.
    if(installments&&fixed+(free===undefined?(delivery??0):0)<1&&maxBase>12000000)return false;
    // The scalar subset DP does not track a separate uncertain-price frontier.
    if(unknownOther||delivery===null)return false;
    profiles.push({key,choices,mask,minimum,free,delivery,fixed,unknownOther,maxGoods,maxBase});
   }
   // If every line at a store has an additive known bill, caps 1/2/3
   // can be proved by enumerating store sets rather than item partitions.
   // This is much cheaper than 3^n and often also certifies the unrestricted
   // solution using the dual lower bound above.
   const additive=profiles.length<=80&&profiles.every(p=>{
    const costs=p.choices.filter(Boolean).map(q=>q.cost),lowest=Math.min(...costs);
    return lowest>=p.minimum&&(p.free===undefined||lowest>=p.free||p.maxGoods<p.free)&&(!installments||p.maxBase<=12000000);
   });
   let direct=null;
   if(additive){
    const fixed=profiles.map(p=>{
     const delivery=p.free!==undefined&&Math.min(...p.choices.filter(Boolean).map(q=>q.cost))>=p.free?0:p.delivery;
     return {fee:p.fixed+(delivery??0)+(installments?checkout.installmentFee(0):0),unknown:Number(delivery===null||p.unknownOther)};
    });
    const winners=[null,null,null,null],selected=[];
    function candidate(){
     const chosen=Array(n);let total=0;const used=new Set();
     for(let i=0;i<n;i++){
      let pick=null,owner=-1;
      for(const j of selected){const p=profiles[j].choices[i];if(p&&(!pick||p.cost<pick.cost)){pick=p;owner=j;}}
      if(!pick)return;
      chosen[i]=pick;total+=pick.cost;used.add(owner);
     }
     let unknown=0;for(const j of used){total+=fixed[j].fee;unknown+=fixed[j].unknown;}
     const orders=used.size;
     for(let cap=orders;cap<=3;cap++){
      const prior=winners[cap];
      if(!prior||total<prior.total||total===prior.total&&(unknown<prior.unknown||unknown===prior.unknown&&orders<prior.orders))
       winners[cap]={chosen:chosen.slice(),total,unknown,orders};
     }
    }
    for(let a=0;a<profiles.length;a++){
     selected.push(a);candidate();nodes++;
     for(let b=a+1;b<profiles.length;b++){
      selected.push(b);candidate();nodes++;
      for(let c=b+1;c<profiles.length;c++){
       selected.push(c);candidate();nodes++;selected.pop();
      }
      selected.pop();
     }
     selected.pop();
     if(cancelled())throw Error('cancelled');
     if(performance.now()-sliceStarted>=12)await yieldToBrowser('baskets');
    }
    direct=[];
    for(let cap=1;cap<=3;cap++)if(winners[cap]){
     const w=winners[cap],plan=await evaluate(w.chosen,cap);
     if(!plan||plan.total!==w.total||plan.unknown_fees!==w.unknown||plan.order_count!==w.orders)return false;
     direct.push(plan);
    }
    for(const plan of direct)remember(plan);
    const certified=direct.reduce((prior,p)=>better(p,prior)?p:prior,null);
    if(certified&&dual&&certified.total===dual.total&&fullyPriced(certified)){
     covered=1;return true;
    }
   }
   const subsetCost=new Float64Array(size).fill(Infinity),subsetUnknown=new Uint8Array(size),
    subsetOwner=new Int32Array(size).fill(-1),goods=new Float64Array(size);
   subsetCost[0]=0;
   let work=0,reported=0;
   function stop(){if(cancelled())throw Error('cancelled');}
   async function pause(fraction){stop();nodes+=work-reported;reported=work;covered=fraction;if(performance.now()-sliceStarted>=12)await yieldToBrowser('baskets');}
   for(let j=0;j<profiles.length;j++){
    const p=profiles[j];goods[0]=0;
    for(let mask=1;mask<=full;mask++){
     if((mask&p.mask)!==mask)continue;
     const bit=mask&-mask,i=31-Math.clz32(bit),subtotal=goods[mask^bit]+p.choices[i].cost;
     goods[mask]=subtotal;work++;
     if(subtotal<p.minimum)continue;
     const delivery=p.free!==undefined&&subtotal>=p.free?0:p.delivery,
      base=subtotal+p.fixed+(delivery??0),finance=installments?checkout.installmentFee(base):0;
     if(finance===null||!Number.isSafeInteger(base+finance))return false;
     const total=base+finance,unknown=Number(delivery===null||p.unknownOther);
     if(total<subsetCost[mask]||total===subsetCost[mask]&&unknown<subsetUnknown[mask]){
      subsetCost[mask]=total;subsetUnknown[mask]=unknown;subsetOwner[mask]=j;
     }
    }
    await pause(.2*(j+1)/profiles.length);
   }
   function table(){
    const t={cost:new Float64Array(size).fill(Infinity),unknown:new Uint8Array(size),
     orders:new Uint8Array(size),choice:new Int32Array(size)};
    t.cost[0]=0;return t;
   }
   const one=table(),twoTable=table(),threeTable=table(),unlimited=table();
   for(let mask=1;mask<=full;mask++){
    one.cost[mask]=subsetCost[mask];one.unknown[mask]=subsetUnknown[mask];
    if(subsetOwner[mask]>=0){one.orders[mask]=1;one.choice[mask]=mask;}
   }
   function improve(target,mask,sub,rest,source,cost,unknown){
    if(!Number.isFinite(source.cost[rest]))return;
    const total=cost+source.cost[rest],missing=unknown+source.unknown[rest],orders=1+source.orders[rest];
    if(total<target.cost[mask]||total===target.cost[mask]&&(missing<target.unknown[mask]||missing===target.unknown[mask]&&orders<target.orders[mask])){
     target.cost[mask]=total;target.unknown[mask]=missing;target.orders[mask]=orders;target.choice[mask]=sub;
    }
   }
   for(let mask=1;mask<=full;mask++){
    work++;const bit=mask&-mask,tail=mask^bit;
    // Choose a subset containing the first remaining line: permutations
    // of the same partition are never enumerated.
    for(let part=tail;;part=(part-1)&tail){
     const sub=part|bit,rest=tail^part,cost=subsetCost[sub];
     if(Number.isFinite(cost)){
      const unknown=subsetUnknown[sub];
      if(!direct){
       improve(twoTable,mask,sub,rest,one,cost,unknown);
       if(mask===full)improve(threeTable,mask,sub,rest,twoTable,cost,unknown);
      }
      improve(unlimited,mask,sub,rest,unlimited,cost,unknown);
     }
     if(part===0)break;
    }
    if((mask&127)===0)await pause(.2+.8*mask/full);
   }
   const candidates=[];
   const tables=direct?[[unlimited,exploredLimit]]:[[one,1],[twoTable,2],[threeTable,3],[unlimited,exploredLimit]];
   for(const [target,cap] of tables){
    if(!Number.isFinite(target.cost[full]))continue;
    let mask=full,t=target;const chosen=Array(n);
    while(mask){
     const sub=t.choice[mask],owner=subsetOwner[sub];if(!sub||owner<0)return false;
     for(let i=0;i<n;i++)if(sub&(1<<i))chosen[i]=profiles[owner].choices[i];
     mask^=sub;if(t===twoTable)t=one;else if(t===threeTable)t=twoTable;
    }
    stop();
    const plan=await evaluate(chosen,cap);
    // Verify against the original exact bill calculator before accepting.
    if(!plan||plan.total!==target.cost[full]||plan.unknown_fees!==target.unknown[full]||
      plan.order_count!==target.orders[full]||plan.store_count>cap)return false;
    candidates.push(plan);
   }
   if(!candidates.length)return false;
   for(const p of candidates)remember(p);
   nodes+=work-reported;covered=1;
   return true;
  }
  // Promotion-aware subset relaxation. An actual basket assigns its
  // single-merchant line bundles to merchant groups, and uses k orders
  // in each group. Relax cross-line SKU stock, exact order placement and
  // the global order allowance. Still enforce each merchant's aggregate
  // promotion slots, unavoidable charges and order thresholds. The
  // resulting partition optimum is a certified lower bound, even if a
  // relaxed partition uses a merchant twice. Reprice the reconstructed
  // candidate with the actual allocator before accepting a certificate.
  async function promotionCertificate(){
   const n=ordered.length;
   if(focus!=='best'||!globalLimit||hasQuotedCart&&!installments||n<5||n>15||!keys.size||
      !activePromotionMerchants.size||
      branches.reduce((log,rows)=>log+Math.log(rows.length),0)<Math.log(100000))return false;
   const size=1<<n,full=size-1;
   const profiles=new Map(),maxOrders=resources.repeat_orders===false?1:limits.max,mixed={key:null,slots:0,lines:Array(n).fill(null),mask:0};
   // Mixed bundles may contribute toward another group's thresholds and
   // fees. Bound that contribution separately for each merchant and line.
   const mixedPotential=new Map(),mixedShare=new Map();
   for(const [i,rows] of branches.entries())for(const b of rows)if(b.keys.length>1){
    const costs=new Map();
    for(const p of parts(b.option)){
     const max=p.product.regular_price*p.quantity;
     if(!Number.isSafeInteger(max)||max<0)return false;
     costs.set(p.store_key,(costs.get(p.store_key)||0)+max);
    }
    for(const [key,cost] of costs){
     if(!mixedPotential.has(key))mixedPotential.set(key,Array(n).fill(0));
     const values=mixedPotential.get(key);values[i]=Math.max(values[i],cost);
    }
   }
   for(const [key,values] of mixedPotential){
    const count=values.filter(v=>v>0).length;
    // A zero-price mixed line can also use a store. Divide by every
    // potentially relevant line, including zero-price contributions.
    const possible=branches.filter(rows=>rows.some(b=>b.keys.length>1&&b.keys.includes(key))).length;
    mixedShare.set(key,Math.floor((feeFloor.get(key)||0)/Math.max(count,possible,1)));
   }
   let maxGoods=0;
   for(const [i,rows] of branches.entries()){
    let maxLine=0;
    for(const b of rows){
     const key=b.keys[0],ps=parts(b.option),slots=pricing.limit(ps[0].product.store_type)*maxOrders;
     // A mixed-store line is assigned to a virtual group with no opening
     // fee or quota coupling. This is a relaxation, never a discarded choice.
     if(b.keys.length!==1){
      const cost=b.floor+b.keys.reduce((sum,key)=>sum+(mixedShare.get(key)||0),0);
      if(!Number.isSafeInteger(cost)||cost<0||cost>1e11)return false;
      maxLine=Math.max(maxLine,cost);mixed.mask|=1<<i;
      if(!mixed.lines[i]||cost<mixed.lines[i][0].cost)mixed.lines[i]=[{cost,option:b.option}];
      continue;
     }
     let base=0;const savings=[];
     for(const p of ps){
      const t=pricing.tiers(p.product),regular=t.base_verified?t.base:0;
      if(!Number.isSafeInteger(regular)||regular<0)return false;
      base+=regular*p.quantity;
      if(t.amazing!==null&&regular>t.amazing){
       const count=Math.min(p.quantity,resources.renew_amazing_per_order===false?1:maxOrders,p.product.amazing_remaining??Infinity);
       if(!Number.isSafeInteger(count)||count<0)return false;
       for(let d=0;d<count;d++)savings.push(regular-t.amazing);
      }
     }
     if(!Number.isSafeInteger(base)||base<0||base>1e11)return false;
     maxLine=Math.max(maxLine,base);
     if(!profiles.has(key))profiles.set(key,{key,slots,lines:Array(n).fill(null),mask:0});
     const profile=profiles.get(key);
     if(profile.slots!==slots)return false;
     if(!profile.lines[i])profile.lines[i]=Array(slots+1).fill(null);
     const line=profile.lines[i];profile.mask|=1<<i;
     savings.sort((a,b)=>b-a);
     let cost=base;
     for(let d=0;d<=Math.min(slots,savings.length);d++){
      if(d)cost-=savings[d-1];
      if(!line[d]||cost<line[d].cost)line[d]={cost,option:b.option};
     }
    }
    maxGoods+=maxLine;
   }
   if(!Number.isSafeInteger(maxGoods)||maxGoods>1e12)return false;
   // Bound work before allocation; expensive/heterogeneous cases retain
   // the original exhaustive proof. This is not a candidate cutoff.
   if(mixed.mask)profiles.set(null,mixed);
   let estimate=0,distinctEstimate=0;
   for(const p of profiles.values()){
    const width=p.lines.filter(Boolean).length,maxChoices=Math.max(...p.lines.filter(Boolean).map(l=>l.filter(Boolean).length));
    estimate+=(1<<width)*(p.slots+1)*maxChoices;
    distinctEstimate+=Math.pow(3,width)*Math.pow(2,n-width);
   }
   if(estimate>160000000)return false;
   const distinct=distinctEstimate<=80000000&&profiles.size*size<=2000000;
   proofMethod='promotion-subsets';report('proof',true);
   const groupCost=new Float64Array(size).fill(Infinity),groupOrders=new Uint8Array(size),
    owner=new Int32Array(size).fill(-1),discountCount=new Uint8Array(size),all=[...profiles.values()];
   groupCost[0]=0;
   function bill(goods,k,f,externalGoods=0,externalShares=0){
    const minimum=f.minimum_order?.value??0,free=f.free_delivery_over?.value,
     delivery=f.delivery_fee?.value??0,other=checkout.otherFee({fields:f})?.value??
       ['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((a,k)=>a+(f[k]?.value??0),0);
    if([minimum,delivery,other,free??0].some(v=>!Number.isSafeInteger(v)||v<0||v>1e11))return null;
    let base=Infinity;
    // Other lines can cover part of the threshold. Only charge the
    // remaining necessary goods to this group's own lines.
    if(free===undefined)base=Math.max(goods,k*minimum-externalGoods)+k*(delivery+other);
    else for(let j=0;j<=k;j++){
     const subtotal=Math.max(goods,j*Math.max(minimum,free)+(k-j)*minimum-externalGoods);
     base=Math.min(base,subtotal+k*other+(k-j)*delivery);
    }
    if(!Number.isSafeInteger(base)||base>1e13)return null;
    // A lower bound for the sum of rounded proportional charges; the
    // sum of k independent minimum installment fees is also a bound.
    const finance=installments?Math.max(k*checkout.installmentFee(0),Math.ceil((base-19*k)/40)):0;
    return Math.max(goods,base+finance-externalShares);
   }
   let work=0;
   for(const [j,p] of all.entries()){
    const width=p.slots+1,dp=new Float64Array(size*width).fill(Infinity);dp[0]=0;
    const f=p.key===null?null:rule(p.key),slotsPerOrder=p.slots/maxOrders;
    const external=mixedPotential.get(p.key)||null,share=mixedShare.get(p.key)||0;
    const possible=share?branches.map(rows=>rows.some(b=>b.keys.length>1&&b.keys.includes(p.key))):null;
    if(distinct){p.cost=new Float64Array(size).fill(Infinity);p.orders=new Uint8Array(size);p.discounts=new Uint8Array(size);p.cost[0]=0;}
    for(let mask=1;mask<=full;mask++){
     if((mask&p.mask)!==mask)continue;
     const bit=mask&-mask,i=31-Math.clz32(bit),rest=mask^bit,line=p.lines[i],start=mask*width,prior=rest*width;
     for(let d=0;d<width;d++)if(line[d])for(let prev=0;prev+d<width;prev++){
      const value=dp[prior+prev]+line[d].cost,idx=start+prev+d;
      if(value<dp[idx])dp[idx]=value;
     }
     let externalGoods=0,externalShares=0;
     if(external||possible)for(let i=0;i<n;i++)if(!(mask&(1<<i))){externalGoods+=external?.[i]??0;if(possible?.[i])externalShares+=share;}
     let bestGoods=Infinity,used=0,lowest=Infinity,bestK=0,bestD=0;
     if(p.key===null){lowest=dp[start];}
     else for(let d=0;d<width;d++){
      if(dp[start+d]<bestGoods){bestGoods=dp[start+d];used=d;}
      if(d===0||d%slotsPerOrder!==0||!Number.isFinite(bestGoods))continue;
      const k=d/slotsPerOrder,value=bill(bestGoods,k,f,externalGoods,externalShares);
      if(value===null)return false;
      if(value<lowest||value===lowest&&k<bestK){lowest=value;bestK=k;bestD=used;}
     }
     if(distinct){p.cost[mask]=lowest;p.orders[mask]=bestK;p.discounts[mask]=bestD;}
     if(lowest<groupCost[mask]||Number.isFinite(lowest)&&lowest===groupCost[mask]&&bestK<groupOrders[mask]){
      groupCost[mask]=lowest;groupOrders[mask]=bestK;owner[mask]=j;discountCount[mask]=bestD;
     }
     work++;proofStates++;
     if((work&2047)===0){
      if(cancelled())throw Error('cancelled');
      if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
     }
    }
   }
   const cost=new Float64Array(size).fill(Infinity),orders=new Uint8Array(size),choice=new Int32Array(size);cost[0]=0;
   for(let mask=1;mask<=full;mask++){
    const bit=mask&-mask,tail=mask^bit;
    for(let part=tail;;part=(part-1)&tail){
     const sub=part|bit,rest=tail^part,total=groupCost[sub]+cost[rest],k=groupOrders[sub]+orders[rest];
     if(total<cost[mask]||Number.isFinite(total)&&total===cost[mask]&&k<orders[mask]){
      cost[mask]=total;orders[mask]=k;choice[mask]=sub;
     }
     if(!part)break;
    }
    proofStates++;
    if((mask&127)===0){
     if(cancelled())throw Error('cancelled');
     if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
    }
   }
   if(!Number.isFinite(cost[full]))return false;
   let lower=cost[full],minimumOrders=orders[full];
   if(best&&lower>best.total)return false; // fail closed on disagreement
   let blocks=[];
   for(let mask=full;mask;){const sub=choice[mask];if(!sub||owner[sub]<0)return false;blocks.push({sub,p:all[owner[sub]],dmax:discountCount[sub]});mask^=sub;}
   // If the relaxed optimum already uses distinct merchants, enforcing
   // uniqueness cannot raise its lower bound. Otherwise use bounded exact
   // merchant-by-merchant mask DP when its deterministic work is small.
   if(distinct&&new Set(blocks.map(b=>b.p)).size!==blocks.length&&(!best||lower!==best.total||best.order_count>minimumOrders)){
    let prior=new Float64Array(size).fill(Infinity),priorOrders=new Uint8Array(size);prior[0]=0;
    const decisions=[];
    proofMethod='distinct-merchant-subsets';report('proof',true);
    for(const p of all){
     const next=prior.slice(),nextOrders=priorOrders.slice(),take=new Int32Array(size);
     for(let mask=1;mask<=full;mask++){
      const available=mask&p.mask;
      for(let sub=available;sub;sub=(sub-1)&available){
       const total=prior[mask^sub]+p.cost[sub],k=priorOrders[mask^sub]+p.orders[sub];
       if(total<next[mask]||Number.isFinite(total)&&total===next[mask]&&k<nextOrders[mask]){
        next[mask]=total;nextOrders[mask]=k;take[mask]=sub;
       }
      }
     }
     proofStates+=full;prior=next;priorOrders=nextOrders;decisions.push(take);
     if(cancelled())throw Error('cancelled');
     if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
    }
    if(Number.isFinite(prior[full])&&(!best||prior[full]<=best.total)){
     lower=prior[full];minimumOrders=priorOrders[full];blocks=[];let mask=full;
     for(let j=all.length-1;j>=0&&mask;j--){const sub=decisions[j][mask];if(sub){blocks.push({sub,p:all[j],dmax:all[j].discounts[sub]});mask^=sub;}}
     if(mask)return false;
    }
   }
   proofLower=Math.max(proofLower??0,lower);proofOrders=proofLower===lower?minimumOrders:null;
   function certified(){return best&&fullyPriced(best)&&best.total===lower&&best.order_count<=minimumOrders;}
   if(certified()){proofUpper=best.total;proofMethod='certified';report('proof',true);return true;}
   // Reconstruct one relaxed minimizer. Each group has a tiny line-by-
   // discount DP, so no store-sized backpointer table is retained.
   const chosen=Array(n);
   for(const {sub,p,dmax} of blocks){
    const ids=sequence.filter(i=>sub&(1<<i)),
     tables=[Array(dmax+1).fill(Infinity)],back=[];
    tables[0][0]=0;
    for(const i of ids){
     const prev=tables.at(-1),next=Array(dmax+1).fill(Infinity),used=Array(dmax+1).fill(-1);
     for(let d=0;d<=dmax;d++)if(p.lines[i][d])for(let old=0;old+d<=dmax;old++){
      const value=prev[old]+p.lines[i][d].cost;
      if(value<next[old+d]){next[old+d]=value;used[old+d]=d;}
     }
     tables.push(next);back.push(used);
    }
    let d=dmax;
    for(let j=ids.length-1;j>=0;j--){
     const count=back[j][d];if(count<0)return false;
     chosen[ids[j]]=p.lines[ids[j]][count].option;d-=count;
    }
   }
   if(cancelled())throw Error('cancelled');
   const plan=await evaluate(chosen,exploredLimit);
   if(plan&&plan.total<lower){proofLower=null;proofOrders=null;return false;}
   remember(plan);proofUpper=best?.total??null;
   if(certified()){proofMethod='certified';report('proof',true);return true;}
   return false;
  }
  // Exact merchant-local order DP. For exclusive single-package lines,
  // each order is a subset of lines. Enumerate attainable price/discount
  // totals within that merchant, not a product Cartesian across merchants.
  // Distinct-merchant mask DP then allocates each line exactly once.
  // All guards are algorithm selection guards, not shortlist restrictions.
  async function exactMerchantSubsets(){
   const n=ordered.length;
   if(focus!=='best'||!globalLimit||hasQuotedCart||n<3||n>12||!keys.size||
      resources.renew_amazing_per_order===false||resources.optimizer_shard||
      branches.some(rows=>rows.some(b=>b.keys.length!==1||parts(b.option).length!==1||b.option.quantity!==1)))return false;
   const full=(1<<n)-1,size=full+1,maxExtra=resources.repeat_orders===false?0:limits.max-1;
   const profiles=new Map(),promoOwners=new Map();
   for(const [i,rows] of branches.entries())for(const b of rows){
    const p=b.option,t=pricing.tiers(p.product),key=p.store_key;
    if(!t.base_verified||!Number.isSafeInteger(t.base)||t.base<0)return false;
    if(t.amazing!==null){
     if(!Number.isSafeInteger(t.amazing)||t.amazing<0)return false;
     const id=identityKey(p.product,key),old=promoOwners.get(id);
     if(old!==undefined&&old!==i)return false;
     promoOwners.set(id,i);
     if(identityLines.get(id)!==ordered[i].item.id)return false;
    }
    if(!profiles.has(key))profiles.set(key,{key,type:p.product.store_type,lines:Array(n).fill(null),mask:0,maxSaving:0});
    const profile=profiles.get(key);
    if(profile.type!==p.product.store_type)return false;
    if(!profile.lines[i])profile.lines[i]=[new Map(),new Map()];
    profile.mask|=1<<i;
    const line=profile.lines[i];
    if(!line[0].has(t.base))line[0].set(t.base,p);
    if(t.amazing!==null){profile.maxSaving=Math.max(profile.maxSaving,t.base-t.amazing);if(!line[1].has(t.amazing))line[1].set(t.amazing,p);}
   }
   let estimate=0,maxLocalOrders=1;
   for(const p of profiles.values()){
    const f=rule(p.key),aggregate=checkout.otherFee({fields:f}),unknown=unknownByMerchant.get(p.key);
    if(!f.delivery_fee||(!aggregate&&(!f.service_fee||['packaging_fee','processing_fee','tax_fee'].some(k=>!f[k]&&unknown?.has(k)))))return false;
    const other=aggregate?.value??['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((sum,k)=>sum+(f[k]?.value??0),0);
    const delivery=f.delivery_fee.value,minimum=f.minimum_order?.value??0,free=f.free_delivery_over?.value??null;
    if([other,delivery,minimum,free??0].some(v=>!Number.isSafeInteger(v)||v<0||v>1e11))return false;
    p.other=other;p.delivery=delivery;p.minimum=minimum;p.free=free;p.slots=pricing.limit(p.type);
    p.threshold=Math.max(minimum,free??0);
    const present=p.lines.filter(Boolean),maxGoods=present.reduce((sum,line)=>sum+Math.max(...line.flatMap(m=>[...m.keys()])),0);
    if(!Number.isSafeInteger(maxGoods)||maxGoods>1e12)return false;
    // At most the extra promotion slots can be saved by splitting; when
    // fixed charges exceed that saving, splitting never improves. Finance
    // contributes its minimum fee only in the provably flat regime.
    const maxSaving=p.maxSaving;
    const flat=installments&&maxGoods+other+delivery<=12000000;
    const unavoidable=other+(free===null?delivery:0)+(flat?checkout.installmentFee(0):0);
    // Strict inequality protects financing rounding and ties.
    p.maxOrders=maxExtra&&maxSaving*p.slots>=unavoidable?Math.min(limits.max,present.length):1;
    maxLocalOrders=Math.max(maxLocalOrders,p.maxOrders);
    estimate+=Math.pow(3,present.length)*Math.pow(2,n-present.length)*p.maxOrders;
   }
   if(estimate*(maxLocalOrders===1?1:maxExtra+1)>90000000||profiles.size*size*maxLocalOrders>1500000)return false;
   // Actual sparse-state work is capped. If this path would itself be
   // expensive, resume the general exact proof with every candidate.
   const all=[...profiles.values()];let transitions=0,entries=0;
   proofMethod='exact-merchant-orders';report('proof',true);
   for(const p of all){
    const width=p.slots+1,states=Array(size),one=new Float64Array(size).fill(Infinity),oneChoices=Array(size);
    states[0]=Array.from({length:width},()=>new Map());states[0][0].set(0,{sum:0,previous:null,option:null});
    for(let mask=1;mask<=full;mask++){
     if((mask&p.mask)!==mask)continue;
     const bit=mask&-mask,i=31-Math.clz32(bit),prior=states[mask^bit],line=p.lines[i],next=Array.from({length:width},()=>new Map()),above=Array(width).fill(Infinity);
     // A cheaper partial subtotal above every threshold dominates a
     // dearer one at the same discount count, including future additions.
     for(let k=0;k<width;k++)for(const prev of prior[k].values())for(let d=0;d<=1&&k+d<width;d++)for(const [price,option] of line[d]){
      if(++transitions>2500000)return false;
      const sum=prev.sum+price,slot=k+d,table=next[slot];
      if(sum>=p.threshold){
       if(sum>=above[slot])continue;
       if(above[slot]!==Infinity)table.delete(above[slot]);
       above[slot]=sum;
      }else if(table.has(sum))continue;
      table.set(sum,{sum,previous:prev,option});
     }
     let winner=null;
     for(const table of next)for(const state of table.values()){
      entries++;if(entries>700000)return false;
      if(state.sum<p.minimum)continue;
      const net=state.sum+p.other+(p.free!==null&&state.sum>=p.free?0:p.delivery),finance=installments?checkout.installmentFee(net):0;
      if(finance===null||!Number.isSafeInteger(net+finance))return false;
      const cost=net+finance;
      if(cost<one[mask]){one[mask]=cost;winner=state;}
     }
     if(winner){const choices=[];for(let state=winner;state?.option;state=state.previous)choices.push(state.option);oneChoices[mask]=choices;}
     states[mask]=next;proofStates++;
     if((mask&127)===0){if(cancelled())throw Error('cancelled');if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');}
    }
    p.oneChoices=oneChoices;
    p.cost=[null,one];p.take=[null,null];
    for(let k=2;k<=p.maxOrders;k++){
     const table=new Float64Array(size).fill(Infinity),take=new Int32Array(size),prior=p.cost[k-1];
     for(let mask=1;mask<=full;mask++){
      if((mask&p.mask)!==mask)continue;
      const bit=mask&-mask,tail=mask^bit;
      for(let part=tail;;part=(part-1)&tail){
       const sub=part|bit,rest=tail^part,total=one[sub]+prior[rest];
       if(total<table[mask]){table[mask]=total;take[mask]=sub;}
       if(!part)break;
      }
     }
     p.cost.push(table);p.take.push(take);
    }
    if(cancelled())throw Error('cancelled');if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');
   }
   const extraLimit=Math.min(maxExtra,maxLocalOrders===1?0:maxExtra),width=extraLimit+1,span=size*width;
   let prior=new Float64Array(span).fill(Infinity),priorOrders=new Uint8Array(span);prior[0]=0;
   const decisions=[];
   for(const p of all){
    const next=prior.slice(),nextOrders=priorOrders.slice(),take=new Int32Array(span),usedOrders=new Uint8Array(span);
    for(let mask=1;mask<=full;mask++){
     const available=mask&p.mask,at=mask*width;
     for(let sub=available;sub;sub=(sub-1)&available){
      const rest=(mask^sub)*width;
      for(let k=1;k<=Math.min(p.maxOrders,width);k++){
       const bill=p.cost[k][sub];if(!Number.isFinite(bill))continue;
       const extra=k-1;
       for(let e=extra;e<width;e++){
        const total=prior[rest+e-extra]+bill,orders=priorOrders[rest+e-extra]+k,pos=at+e;
        if(total<next[pos]||Number.isFinite(total)&&total===next[pos]&&orders<nextOrders[pos]){
         next[pos]=total;nextOrders[pos]=orders;take[pos]=sub;usedOrders[pos]=k;
        }
       }
      }
     }
     if((mask&127)===0){if(cancelled())throw Error('cancelled');if(performance.now()-sliceStarted>=12)await yieldToBrowser('proof');}
    }
    prior=next;priorOrders=nextOrders;decisions.push({take,usedOrders});proofStates+=full;
   }
   let e=0;
   for(let j=1;j<width;j++)if(prior[full*width+j]<prior[full*width+e]||
     prior[full*width+j]===prior[full*width+e]&&priorOrders[full*width+j]<priorOrders[full*width+e])e=j;
   const cost=prior[full*width+e],orders=priorOrders[full*width+e];
   if(!Number.isFinite(cost)||best&&cost>best.total)return false;
   const chosen=[];let mask=full;
   for(let j=all.length-1;j>=0&&mask;j--){
    const pos=mask*width+e,sub=decisions[j].take[pos],k=decisions[j].usedOrders[pos];
    if(!sub)continue;
    const p=all[j];let remaining=sub,count=k;
    while(count>1){
     const piece=p.take[count][remaining];if(!piece||!p.oneChoices[piece])return false;
     chosen.push(...p.oneChoices[piece]);remaining^=piece;count--;
    }
    if(!p.oneChoices[remaining])return false;
    chosen.push(...p.oneChoices[remaining]);mask^=sub;e-=k-1;
   }
   if(mask||e||chosen.length!==n)return false;
   const candidate=await evaluate(chosen,exploredLimit);
   // The existing calculator remains the source of truth for all fee
   // and split rules. Fail closed rather than certify any disagreement.
   if(!candidate||!fullyPriced(candidate)||candidate.total!==cost||candidate.order_count>orders)return false;
   remember(candidate);
   if(!best||!fullyPriced(best)||best.total!==cost||best.order_count>orders)return false;
   proofLower=cost;proofUpper=cost;proofOrders=orders;proofMethod='certified';report('proof',true);return true;
  }
  exploredLimit=Math.min(allowed,keys.size||1,focusCap);
  if(!seedOnly){
   if(focus==='best'&&!(hasQuotedCart&&!installments)){
    const floor=Math.max(suffixFloor[0],suffixRelaxed[0],dual?.total??0);
    if(Number.isSafeInteger(floor)&&(!best||floor<=best.total)){proofLower=floor;proofUpper=best?.total??null;}
   }
   const partitioned=await ordinaryPartition();
   const certified=partitioned||await promotionCertificate()||await exactMerchantSubsets();
   if(!certified){await prepareMerchantBounds();covered=0;proofMethod='branch-and-bound';await visit(0,[],new Set(),exploredLimit);}
   covered=1;
   if(focus==='best'&&best&&fullyPriced(best)){proofLower=best.total;proofUpper=best.total;proofMethod='certified';}
  }
  async function largerThan(base,storeLimit){
   if(!base?.complete||!fullyPriced(base))return null;
   const bundles=planBundles.get(base);
   const byItem=new Map(required.map(({item,unitOptions})=>[item.id,unitOptions]));
   let larger=null;
   // Offer one larger line at a time and reprice the entire basket so promotion
   // quotas, thresholds and fees affect the comparison on the same footing.
   for(const [index,bundle] of bundles.entries()){
    const current=cmp.combine(base.picks.filter(p=>p.item_id===bundle.item_id));
    for(const option of byItem.get(bundle.item_id)){
     if(option.unit!==current.unit||option.total<=current.total)continue;
     if(cancelled())throw Error('cancelled');
     const next=bundles.slice();next[index]=option;
     const candidate=await evaluate(next,storeLimit,true);
     if(!candidate||!fullyPriced(candidate))continue;
     const upgraded=cmp.combine(candidate.picks.filter(p=>p.item_id===bundle.item_id));
     if(upgraded.effective_unit_price>=current.effective_unit_price)continue;
     if(better(candidate,larger))larger=candidate;
    }
   }
   return larger;
  }
  const repeatUnproven=await finishRepeats();
  if(repeatUnproven&&!seedOnly)proofMethod='repeat-orders-provisional';
  report('baskets',true);
  return {best,single,two,three,frontiers,largerThan,...(seedOnly?{repeat_seeds:provisionalRepeats}:{}),cannot_cover:required.length>0&&!best,unresolved,nodes,bounded:repeatUnproven&&!seedOnly,repeat_unproven:repeatUnproven&&!seedOnly,mixture_memory_estimate:retainedMixtureBytes,base_limit:3,hardware_limit:allowed,explored_limit:exploredLimit,elapsed_ms:Date.now()-started,assumptions:['موجودی و قیمت نهایی باید در فروشگاه تأیید شوند.','هزینهٔ نامعلوم صفر فرض نشده است؛ مبلغ معلوم جدا نمایش داده می‌شود.']};
 }
 // A department search is independent; keep its complete store-count
 // frontier and larger-package evaluator for the global combination stage.
 const sectionCache=new Map();
 async function solveSection(department,groupItems,results,quotes,selection,quantities,resources,cancelled,publish,status){
   const scoped=groupItems.map(i=>{const entry=results.find(r=>r.id===i.id);return {...entry,id:i.id,products:(entry?.products||[]).filter(p=>types.eligible(i,p)).map(p=>({...p,store_type:types.store(p,department)}))};});
   const qs=quotes.filter(q=>!q.store_type||types.department(types.store(q))===department).map(q=>({...q,store_type:types.store(q,department)}));
   // In the reusable desktop coordinator only, retain a small number of
   // exact unchanged department solutions and their original plan mappings.
   // Include quote validity, complete offers, locks, quantities and settings.
   // Timed promotions stay on the fresh-search path.
   const cacheable=resources.optimizer_reuse_sections===true&&!resources.optimizer_shard&&
    scoped.reduce((n,r)=>n+r.products.length,0)<=300&&
    !scoped.some(r=>r.products.some(p=>p.amazing&&Number.isFinite(p.amazing_expires_at)));
   // Volatile heap measurements must not invalidate an already certified section.
   const {optimizer_memory_profile:memorySnapshot,...cacheResources}=resources;
   const keyFor=()=>cacheable?JSON.stringify([department,groupItems,scoped,qs,checkout.clean([...qs,...checkout.fixedFeeQuotes(qs)]),
    groupItems.map(i=>[selection[i.id],quantities[i.id]]),cacheResources]):null;
   const cacheKey=keyFor();
   if(cacheKey&&sectionCache.has(cacheKey)){
    if(cancelled())throw Error('cancelled');
    const cached=sectionCache.get(cacheKey);
    const run={...cached,nodes:0,elapsed_ms:0};
    status({phase:'baskets',checked:0,pruned:0,completed:1,total:1,unit:'combinations',reused_sections:1});
    return run;
   }
   // Publish a valid starting basket before enumerating mixed-SKU allocations.
   // This is a provisional pass only: the complete search below still includes
   // every mixture and recomputes its own quantity floors and incumbents.
   let seedChecked=0,seedPruned=0,seedHits=0,seedMisses=0,seed=null;
   if(groupItems.some(i=>!selection[i.id]&&quantities[i.id]==null&&(i.quantity>1||cmp.requiredUnit(i))&&scoped.find(r=>r.id===i.id)?.products.length>1)){
    const {largerThan:discardSeedClosure,...seedResult}=await solveGroup(groupItems,scoped,qs,selection,quantities,resources,cancelled,publish,s=>{seedChecked=s.checked;seedPruned=s.pruned;seedHits=s.preparation_hits||0;seedMisses=s.preparation_misses||0;status(s);},true);
    seed=seedResult;
    if(cancelled())throw Error('cancelled');
   }
   let run,lastStatus=null,capacityHit=false;
   const exactResources={...resources,optimizer_bulk_seed:seed?Object.values(seed.frontiers).flat():[],optimizer_repeat_seed:seed?.repeat_seeds||[]};
   const exactStatus=s=>{
    lastStatus={...s,checked:s.checked+seedChecked,pruned:s.pruned+seedPruned,preparation_hits:(s.preparation_hits||0)+seedHits,preparation_misses:(s.preparation_misses||0)+seedMisses};status(lastStatus);
   };
   try{run=await solveGroup(groupItems,scoped,qs,selection,quantities,exactResources,cancelled,publish,exactStatus);}catch(error){
    if(error.message!==memoryError||cancelled())throw error;
    if(memoryContinuation(resources))capacityHit=true;
    else{
    if(!seed)throw error;
    // Keep the valid provisional mixed seed, not the failed proof closure.
    // The full reference and the minimum have not been established.
    status({...lastStatus,phase:'memory-limited',checked:lastStatus?.checked??seedChecked,pruned:lastStatus?.pruned??seedPruned});
    // The failed exact run cannot certify a quantity floor. Only compare
    // provisional repeats to the provisional seed; never mark it proven.
    for(const p of seed.repeat_seeds||[]){
     retain(seed.frontiers.best,p);if(p.store_count===1)retain(seed.frontiers.single,p);
     if(p.store_count<=2)retain(seed.frontiers.two,p);if(p.store_count<=3)retain(seed.frontiers.three,p);
    }
    const {repeat_seeds,...rest}=seed;
    return {...rest,...Object.fromEntries(['best','single','two','three'].map(k=>[k,cheapest(seed.frontiers[k])])),bounded:true,memory_limited:true,largerThan:async()=>null};
    }
   }
   // The failed solve's stack and mixture arrays are no longer reachable.
   // Yield before restarting the exact traversal in bounded-memory mode.
   if(capacityHit){
    seedChecked=lastStatus?.checked??seedChecked;seedPruned=lastStatus?.pruned??seedPruned;seedHits=lastStatus?.preparation_hits??seedHits;seedMisses=lastStatus?.preparation_misses??seedMisses;
    status({...lastStatus,phase:'proof',memory_continuation:true});
    await new Promise(resolve=>setTimeout(resolve,0));
    if(cancelled())throw Error('cancelled');
    run=await solveGroup(groupItems,scoped,qs,selection,quantities,exactResources,cancelled,publish,exactStatus,false,true);
   }
   if(Array.isArray(resources.selected_stores)&&resources.selected_stores.length){
    const allowed=new Set(resources.selected_stores),filtered=scoped.map(e=>({...e,products:e.products.filter(p=>allowed.has(types.key(p)))}));
    let chosen,selectedCapacityHit=false;
    try{chosen=await solveGroup(groupItems,filtered,qs,selection,quantities,resources,cancelled);}catch(error){
     if(error.message!==memoryError||cancelled())throw error;
     if(memoryContinuation(resources))selectedCapacityHit=true;else{run.bounded=true;run.memory_limited=true;run.selected=null;}
    }
    if(selectedCapacityHit){
     await new Promise(resolve=>setTimeout(resolve,0));
     if(cancelled())throw Error('cancelled');
     chosen=await solveGroup(groupItems,filtered,qs,selection,quantities,resources,cancelled,()=>{},status,false,true);
     run.memory_continuation=true;run.bounded=run.bounded||chosen.bounded;run.repeat_unproven=run.repeat_unproven||chosen.repeat_unproven;
    }
    if(chosen)run.selected=chosen.best;
   }
   if(cacheKey&&!run.bounded&&(run.mixture_memory_estimate||0)<=2000000&&cacheKey.length<=250000&&run.nodes<=5000&&cacheKey===keyFor()&&!cancelled()){
    if(sectionCache.size>=8)sectionCache.clear();
    sectionCache.set(cacheKey,run);
    // Later larger-package queries must not report through an old run.
    status=()=>{};
   }
   return run;
 }
 async function solve(items,results,quotes=[],selection={},quantities={},resources={},cancelled=()=>false,onProgress=()=>{},onStatus=()=>{},sectionRunner=null){
  const groups=new Map();for(const i of items){const t=types.item(i);if(!groups.has(t))groups.set(t,[]);groups.get(t).push(i);}
  // A single department can prove just the requested mode. For multiple
  // departments a global cap requires the relevant full local frontiers.
  const focus=groups.size===1&&resources.global_store_limit===true&&!(Array.isArray(resources.selected_stores)&&resources.selected_stores.length)&&['best','single','two','three'].includes(resources.optimizer_focus_mode)?resources.optimizer_focus_mode:null;
  resources={...resources,optimizer_focus_mode:focus,optimizer_memory_partitions:Math.max(1,groups.size)};
  const sections=[],plansByBasket=new WeakMap(),global=resources.global_store_limit===true,statuses=new Map();
  function status(department,s){statuses.set(department,s);onStatus({...s,department:types.labels[department],checked:[...statuses.values()].reduce((n,v)=>n+v.checked,0),pruned:[...statuses.values()].reduce((n,v)=>n+v.pruned,0)});}
  function annotate(section){const plans=new Set(['best','single','two','three','selected'].map(key=>section[key]));for(const rows of Object.values(section.frontiers))for(const p of rows)plans.add(p);for(const plan of plans)for(const c of plan?.carts||[]){c.department=section.department;c.store_type=c.picks[0]?.product.store_type||section.department;}return section;}
  function snapshot(searching=false,larger=null){
   const modes={best:aggregate('best'),single:global?capped(1):aggregate('single'),two:global?capped(2):aggregate('two'),three:global?capped(3):aggregate('three'),selected:aggregate('selected')};
   return {groups:sections.map(({largerThan,frontiers,...section})=>section),...modes,larger,searching,unresolved:sections.flatMap(s=>s.unresolved),cannot_cover:sections.some(s=>s.cannot_cover),bounded:sections.some(s=>s.bounded),memory_limited:sections.some(s=>s.memory_limited),memory_continuation:sections.some(s=>s.memory_continuation),repeat_unproven:sections.some(s=>s.repeat_unproven),known_amount_proven:sections.length>0&&sections.every(s=>s.known_amount_proven),hardware_limit:global?null:budget(resources).max,nodes:sections.reduce((n,s)=>n+s.nodes,0)};
  }
  function createSection(department,groupItems){
   const section={department,label:types.labels[department],item_count:groupItems.length,frontiers:{},unresolved:groupItems.map(i=>i.id),nodes:0};
   sections.push(section);return section;
  }
  async function processSection(section,groupItems,index){
   const department=section.department;
   const publish=update=>{Object.assign(section,update);annotate(section);onProgress(snapshot(true));};
   const args=[department,groupItems,results,quotes,selection,quantities,resources];
   const runner=sectionRunner||solveSection;
   const run=await runner(...args,cancelled,publish,s=>status(department,s),index,groups.size);
   publish(run);
  }
  if(sectionRunner&&groups.size>1){
   // Preserve section order and combine all exact frontiers only after the
   // independent workers finish. Intermediate snapshots remain provisional.
   const tasks=[...groups].map(([department,groupItems])=>[createSection(department,groupItems),groupItems]);
   await Promise.all(tasks.map(([section,groupItems],index)=>processSection(section,groupItems,index)));
  }else for(const [department,groupItems] of groups)await processSection(createSection(department,groupItems),groupItems,0);
  function combine(values){
   if(!values.length)return null;
   const plan={picks:values.flatMap(v=>v.picks),carts:values.flatMap(v=>v.carts),complete:values.length===groups.size&&values.every(v=>v.complete)};
   for(const key of ['store_count','order_count','total','known_fees','unknown_fees','price_unknown'])plan[key]=values.reduce((n,v)=>n+v[key],0);
   plansByBasket.set(plan,values);
   return plan;
  }
  function aggregate(key){return combine(sections.map(s=>s[key]).filter(Boolean));}
  // Allocate the global cap across departments. Merchant identities include their type,
  // so department counts are additive and each department keeps its existing solver.
  function capped(cap){
   let frontier=new Map([['0|true',[{}]]]);
   for(const section of sections){
    if(section.unresolved.length===section.item_count)continue;
    const candidates=[...new Set(Object.values(section.frontiers).flat().filter(p=>p.store_count<=cap))],next=new Map();
    for(const plans of frontier.values())for(const prior of plans)for(const p of candidates){const values=[...(plansByBasket.get(prior)||[]),p],merged=combine(values);if(merged.store_count>cap)continue;const key=merged.store_count+'|'+fullyPriced(merged);if(!next.has(key))next.set(key,[]);retain(next.get(key),merged);}
    frontier=next;if(!frontier.size)return null;
   }
   const final=[];for(const plans of frontier.values())for(const p of plans)if(p.carts)retain(final,p);return cheapest(final);
  }
  const modes=snapshot();
  const mode=resources.preferred_store_mode||'best',baseline=modes[mode],cap={single:1,two:2,three:3}[mode]??Infinity;
  let larger=null;
  const largerDeferred=!!(focus&&resources.optimizer_defer_larger===true&&baseline?.complete&&fullyPriced(baseline));
  if(!modes.bounded&&!largerDeferred&&mode!=='selected'&&baseline?.complete&&fullyPriced(baseline)){
   if(focus)onStatus({phase:'larger',checked:[...statuses.values()].reduce((n,s)=>n+s.checked,0),pruned:[...statuses.values()].reduce((n,s)=>n+s.pruned,0),...(focus==='best'?{lower_bound:baseline.total,best_total:baseline.total,proof_method:'certified'}:{})});
   const values=plansByBasket.get(baseline);
   for(const [index,section] of sections.entries()){
    const limit=global?cap-baseline.store_count+values[index].store_count:cap;
    const alternative=await section.largerThan(values[index],limit);
    if(!alternative)continue;
    for(const cart of alternative.carts){cart.department=section.department;cart.store_type=cart.picks[0].product.store_type;}
    const next=values.slice();next[index]=alternative;
    const basket=combine(next);
    if(better(basket,larger))larger=basket;
   }
  }
  onStatus({phase:modes.memory_limited?'memory-limited':modes.repeat_unproven?'repeat-orders-provisional':'complete',...(modes.memory_continuation?{memory_continuation:true}:{}),...(modes.repeat_unproven?{proof_method:'repeat-orders-provisional'}:{}),...(modes.known_amount_proven?{known_amount_proven:true,proof_method:'known-amount-dp'}:{}),mixture_count:[...statuses.values()].reduce((n,s)=>n+(s.mixture_count||0),0),mixture_memory_estimate:[...statuses.values()].reduce((n,s)=>n+(s.mixture_memory_estimate||0),0),mixture_memory_limit:[...statuses.values()].reduce((n,s)=>n+(s.mixture_memory_limit||0),0),checked:[...statuses.values()].reduce((n,s)=>n+s.checked,0),pruned:[...statuses.values()].reduce((n,s)=>n+s.pruned,0),preparation_hits:[...statuses.values()].reduce((n,s)=>n+(s.preparation_hits||0),0),preparation_misses:[...statuses.values()].reduce((n,s)=>n+(s.preparation_misses||0),0),reused_sections:[...statuses.values()].reduce((n,s)=>n+(s.reused_sections||0),0),proof_states:[...statuses.values()].reduce((n,s)=>n+(s.proof_states||0),0),proof_state_limit:[...statuses.values()].reduce((n,s)=>n+(s.proof_state_limit||0),0),proof_state_peak:[...statuses.values()].reduce((n,s)=>n+(s.proof_state_peak||0),0),proof_stop_reason:[...statuses.values()].map(s=>s.proof_stop_reason).filter(Boolean).join(',')||null,merchant_mask_pruned:[...statuses.values()].reduce((n,s)=>n+(s.merchant_mask_pruned||0),0),...(!modes.bounded&&focus==='best'&&modes.best&&fullyPriced(modes.best)?{lower_bound:modes.best.total,best_total:modes.best.total,proof_method:'certified'}:{}),completed:1,total:1});
  if(focus){
   // Never present a heuristic incumbent for another mode as a proven result.
   for(const mode of ['best','single','two','three'])if(mode!==focus)modes[mode]=null;
  }
  return {...modes,larger, ...(focus&&!modes.bounded?{proven_modes:[focus],larger_deferred:largerDeferred}:{})};
 }
 // Desktop uses a dedicated worker to keep expensive search off the UI
 // thread. Other hosts (including Android WebView) retain the same solver.
 let idleWorker=null;
 function solveInWorker(items,results,quotes=[],selection={},quantities={},resources={},cancelled=()=>false,onProgress=()=>{},onStatus=()=>{}){
  resources={...resources,optimizer_memory_profile:resources.optimizer_memory_profile||memoryProfile()};
  const args=[items,results,quotes,selection,quantities,resources];
  // Resume is an explicit user action on the same live computation, never
  // a restart or an approximate completion. Local fallback uses the same gate.
  let resume=null;
  function local(){
   const wait=stop=>new Promise((resolve,reject)=>{
    const timer=setInterval(()=>{if(stop()){clearInterval(timer);resume=null;reject(Error('cancelled'));}},50);
    resume=()=>{clearInterval(timer);resume=null;resolve();};
   });
   const promise=solve(...args.slice(0,5),{...resources,optimizer_pause:wait},cancelled,onProgress,onStatus);
   promise.resumeProof=()=>resume?.();return promise;
  }
  if(cancelled())return Promise.reject(Error('cancelled'));
  const host=root.location?.hostname,android=host==='appassets.androidplatform.net'&&root.location?.protocol==='https:';
  if(!android&&!['localhost','127.0.0.1'].includes(host)||typeof root.Worker!=='function')return local();
  const reuse=resources.optimizer_reuse_worker===true;
  let worker;try{worker=reuse&&idleWorker?idleWorker:new root.Worker(android?'/assets/basket-worker.js':'/basket-worker.js');if(worker===idleWorker)idleWorker=null;}catch{return local();}
  const promise=new Promise((resolve,reject)=>{
   let settled=false,started=false,timer=null;
   function close(keep=false){if(settled)return false;settled=true;clearInterval(timer);if(keep&&reuse&&!idleWorker){idleWorker=worker;worker.onmessage=null;worker.onmessageerror=null;worker.onerror=event=>{event.preventDefault();if(idleWorker===worker)idleWorker=null;worker.terminate();};}else worker.terminate();return true;}
   function fail(error){if(close())reject(error);}
   function fallback(){if(!close())return;if(cancelled())reject(Error('cancelled'));else local().then(resolve,reject);}
   timer=setInterval(()=>{if(cancelled())fail(Error('cancelled'));},50);
   worker.onerror=event=>{event.preventDefault();if(cancelled())fail(Error('cancelled'));else if(!started)fallback();else fail(Error(event.message||'Optimizer worker failed'));};
   worker.onmessageerror=()=>fail(Error('Optimizer worker message could not be decoded'));
   worker.onmessage=event=>{
    if(settled)return;if(cancelled()){fail(Error('cancelled'));return;}
    const {type,value}=event.data||{};started=true;
    try{
     if(type==='progress')onProgress(value);
     else if(type==='status')onStatus(value);
     else if(type==='result'){if(close(true))resolve(value);}
     else if(type==='error')fail(Error(value));
     else fail(Error('Unexpected optimizer worker message'));
    }catch(error){fail(error);}
   };
   try{worker.postMessage(args);}catch{fallback();}
  });
  promise.resumeProof=()=>{if(resume)resume();else try{worker.postMessage({kind:'resume-proof'});}catch{}};
  return promise;
 }
 const api={solve,solveSection,solveInWorker,budget,merchantMaskBound,bulkKnownDP,memoryProfile,mixedBudget,bulkStateLimit,memoryContinuation};root.CartwiseBasket=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
