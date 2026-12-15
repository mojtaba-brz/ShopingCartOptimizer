/* Large exact-search fixtures. Synthetic prices; no retailer access. */
(function(root){
 'use strict';
 function product(item,store,sku,price,size=500,extra={}){
  return {title:item.name+' برند '+sku+' '+size+' گرم',product_id:item.id+'-'+store+'-'+sku,
   store_id:'s'+store,store_name:'فروشگاه '+store,store_type:'supermarket',
   regular_price:price,promo_price:null,...extra};
 }
 function quote(store,fields){
  return {source:'digikala-visible-checkout',page_kind:'store',store_id:'s'+store,store_name:'فروشگاه '+store,
   store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',
   captured_at:new Date().toISOString(),fields:Object.fromEntries(Object.entries(fields).map(([k,value])=>[k,{value}])),notices:[]};
 }
 function check(got,expected,label){
  for(const [mode,total] of Object.entries(expected)){
   if((got[mode]?.total??null)!==total)throw Error(label+' '+mode+': expected '+total+', got '+got[mode]?.total);
   if(total!==null&&(!got[mode].complete||got[mode].unknown_fees||got[mode].price_unknown))throw Error(label+' incomplete');
  }
 }
 const resources={global_store_limit:true,repeat_orders:false,preferred_store_mode:'best'};
 const items=Array.from({length:15},(_,i)=>({id:'line'+i,name:'کالا'+String.fromCharCode(97+i),quantity:1,department:'supermarket'}));
 function large(diverse){
  const u=items.map((_,i)=>130000+5000*i);
  const subsets=Array.from({length:40},(_,s)=>s<3?Array.from({length:5},(_,k)=>s*5+k):
   Array.from({length:3},(_,k)=>(s*7+k*(s%4+1))%15));
  const price=(i,s)=>diverse?u[i]+(subsets[s].includes(i)?-10000:8000+(s%7)*100):
   (s<3?100000+5000*i+((s+3-i%3)%3)*15000:1000000+s*10000+i*5000);
  const fee=s=>diverse?subsets[s].length*10000:30000+5000*s;
  const rows=items.map((item,i)=>({id:item.id,products:Array.from({length:1400},(_,j)=>{
   const s=Math.floor(j/35),sku=j%35;return product(item,s,sku,price(i,s)+sku*5000,500+sku*10);
  })}));
  const quotes=Array.from({length:40},(_,s)=>quote(s,{delivery_fee:fee(s),service_fee:0}));
  const best=[Infinity,Infinity,Infinity,Infinity];
  function subsetsOfStores(selected,start){
   if(selected.length){
    const bill=items.reduce((sum,_,i)=>sum+Math.min(...selected.map(s=>price(i,s))),0)+selected.reduce((sum,s)=>sum+fee(s),0);
    for(let k=selected.length;k<=3;k++)best[k]=Math.min(best[k],bill);
   }
   if(selected.length<3)for(let s=start;s<40;s++)subsetsOfStores([...selected,s],s+1);
  }
  subsetsOfStores([],0);
  // For the diverse fixture each store's total possible saving below u
  // is covered by its fee. Summing u is an independent global certificate.
  // For the wide-spread fixture stores 0..2 dominate every other store.
  if(diverse&&best[3]!==u.reduce((a,b)=>a+b,0))throw Error('Invalid independent certificate');
  return {name:diverse?'Diverse 40-store catalogue':'Wide-price 40-store catalogue',args:[items,rows,quotes,{},{},resources],
   expected:{single:best[1],two:best[2],three:best[3],best:best[3]}};
 }
 function oracle(rows,fees,installments){
  const best=[Infinity,Infinity,Infinity,Infinity],chosen=[];
  function bill(){
   const groups=new Map();
   for(const p of chosen){if(!groups.has(p.store_id))groups.set(p.store_id,[]);groups.get(p.store_id).push(p);}
   let total=0;
   for(const [key,ps] of groups){
    const f=fees[Number(key.slice(1))],ordinary=ps.reduce((n,p)=>n+(p.amazing?p.post_amazing_price:p.promo_price??p.regular_price),0);
    let cost=Infinity;
    for(let mask=0;mask<(1<<ps.length);mask++){
     let subtotal=ordinary,slots=0,valid=true;const seen=new Set();
     for(let i=0;i<ps.length;i++)if(mask&(1<<i)){
      const p=ps[i];if(!p.amazing||p.amazing_remaining===0||seen.has(p.product_id)||++slots>2){valid=false;break;}
      seen.add(p.product_id);subtotal-=p.post_amazing_price-p.promo_price;
     }
     if(!valid||subtotal<(f.minimum_order??0))continue;
     const net=subtotal+f.service_fee+(f.free_delivery_over!==undefined&&subtotal>=f.free_delivery_over?0:f.delivery_fee);
     cost=Math.min(cost,net+(installments?Math.max(300000,Math.round(net/40)):0));
    }
    total+=cost;
   }
   for(let cap=groups.size;cap<=3;cap++)best[cap]=Math.min(best[cap],total);
  }
  function visit(i){if(i===rows.length){bill();return;}for(const p of rows[i].products){chosen.push(p);visit(i+1);chosen.pop();}}
  visit(0);
  const v=i=>Number.isFinite(best[i])?best[i]:null;
  return {single:v(1),two:v(2),three:v(3),best:v(3)};
 }
 async function smallOracles(solver){
  for(let seed=1;seed<=36;seed++){
   const its=Array.from({length:3},(_,i)=>({id:'x'+i,name:seed%6===0?'کالا':'کالا'+String.fromCharCode(97+i),quantity:1}));
   const rows=its.map((item,i)=>({id:item.id,products:Array.from({length:9},(_,j)=>{
    const s=Math.floor(j/3),sku=j%3,base=50+(seed*13+i*19+s*23+sku*7)%80;
    const shared=seed%6===0?{product_id:'shared-'+s+'-'+sku}:{};
    return product(item,s,sku,base+30,500,sku===2?{...shared,amazing:true,promo_price:base-20,post_amazing_price:base,post_amazing_verified:true,amazing_remaining:1}:{...shared,promo_price:sku===1?base-5:null});
   })}));
   const fees=Array.from({length:3},(_,s)=>({delivery_fee:15+(seed+s*11)%40,service_fee:5+s*2,
    ...(seed%3===0?{minimum_order:90+(seed+s*17)%90}:{}),
    ...(seed%4===0?{free_delivery_over:100+(seed+s*19)%120}:{})}));
   const installments=seed%5===0,expected=oracle(rows,fees,installments);
   const got=await solver.solve(its,rows,fees.map((f,s)=>quote(s,f)),{},{},{...resources,payment_mode:installments?'installments':'cash'});
   check(got,expected,'small promotion/fee oracle '+seed);
  }
  return 36;
 }
 async function thresholdPartition(solver){
  const its=items.slice(0,8),n=its.length,stores=6;
  const price=(i,s)=>60+((i*17+s*29+i*s*3)%79),fees=Array.from({length:stores},(_,s)=>({delivery_fee:25+s*3,service_fee:5,minimum_order:120+s*7,free_delivery_over:250+s*11}));
  const rows=its.map((it,i)=>({id:it.id,products:Array.from({length:stores},(_,s)=>product(it,s,0,price(i,s)))}));
  const sums=new Int32Array(stores),count=new Uint8Array(stores),best=[Infinity,Infinity,Infinity,Infinity,Infinity,Infinity,Infinity];
  function visit(i){
   if(i===n){
    let bill=0,used=0;
    for(let s=0;s<stores;s++)if(count[s]){
     used++;const f=fees[s];if(sums[s]<f.minimum_order)return;
     bill+=sums[s]+f.service_fee+(sums[s]>=f.free_delivery_over?0:f.delivery_fee);
    }
    for(let k=used;k<=stores;k++)best[k]=Math.min(best[k],bill);return;
   }
   for(let s=0;s<stores;s++){sums[s]+=price(i,s);count[s]++;visit(i+1);count[s]--;sums[s]-=price(i,s);}
  }
  visit(0);
  const expected={single:best[1],two:best[2],three:best[3],best:best[stores]};
  const got=await solver.solve(its,rows,fees.map((f,s)=>quote(s,f)),{},{},resources);
  check(got,expected,'threshold subset DP');return {expected,nodes:got.nodes};
 }
 async function run(solver){
  const checks=await smallOracles(solver),threshold=await thresholdPartition(solver),results=[];
  const item=items[0],offers=Array.from({length:1001},(_,i)=>product(item,i===1000?1:0,i,i===1000?101:100));
  const outside=await solver.solve([item],[{id:item.id,products:offers}],[quote(0,{delivery_fee:100,service_fee:0}),quote(1,{delivery_fee:0,service_fee:0})],{},{},resources);
  if(outside.best?.total!==101)throw Error('Winner beyond the old rank cutoff was lost');
  for(const diverse of [false,true]){
   const fixture=large(diverse);let status;
   const start=performance.now();
   const got=await solver.solve(...fixture.args,()=>false,()=>{},s=>status=s);
   check(got,fixture.expected,fixture.name);
   if(got.nodes>20000)throw Error(fixture.name+' unexpectedly expanded '+got.nodes+' states');
   results.push({name:fixture.name,items:15,offers:21000,stores:40,elapsed_ms:performance.now()-start,nodes:got.nodes,checked:status.checked,expected:fixture.expected});
  }
  return {small_oracles:checks,threshold_partition:threshold,rank_cutoff:true,results};
 }
 // All offers are matching, including Amazing offers at every merchant.
 // Each additional order costs at least 390,000 in fixed/finance charges,
 // but can save at most 105,000 more on promotional goods. Combining
 // orders also preserves the minimum and cannot increase delivery cost.
 // Thus an independent distinct-store, one-order-per-store mask DP is exact
 // for this particular fixture, including the installment fee.
 async function focusedPromotionProof(solver){
  const its=items.slice(0,10),n=its.length,stores=40,size=1<<n,full=size-1;
  const price=(i,s)=>650000+9000*i+((s+3-i%3)%3)*60000+Math.floor(s/3)*4000;
  const rows=its.map((item,i)=>({id:item.id,products:Array.from({length:stores*50},(_,j)=>{
   const s=Math.floor(j/50),sku=j%50,base=price(i,s),regular=base+sku*500+(sku<5?30000:0);
   return product(item,s,sku,regular,500,sku<5?{amazing:true,promo_price:base-50000+sku*500,
    post_amazing_price:regular,post_amazing_verified:true,amazing_remaining:1}:{});
  })}));
  const quotes=Array.from({length:stores},(_,s)=>quote(s,{delivery_fee:130000,service_fee:90000+s*1000,
   minimum_order:500000,free_delivery_over:1100000}));
  // Every single line is below the free-delivery threshold and every
  // two-line subset is above it; every line independently meets minimum.
  // The cheapest ordinary offer costs base+2500, and a discount slot
  // saves another 52500. All one-order bills are in flat finance regime.
  const oracle=Array.from({length:4},()=>new Float64Array(size).fill(Infinity));
  oracle[0][0]=0;
  let unlimited=new Float64Array(size).fill(Infinity);unlimited[0]=0;
  for(let s=0;s<stores;s++){
   const bill=new Float64Array(size);
   for(let mask=1;mask<=full;mask++){
    let cost=390000+s*1000,count=0;
    for(let i=0;i<n;i++)if(mask&(1<<i)){cost+=price(i,s)+2500;count++;}
    bill[mask]=cost-52500*Math.min(count,2)+(count===1?130000:0);
   }
   const next=unlimited.slice(),capped=oracle.map(a=>a.slice());
   for(let mask=1;mask<=full;mask++)for(let sub=mask;sub;sub=(sub-1)&mask){
    next[mask]=Math.min(next[mask],unlimited[mask^sub]+bill[sub]);
    for(let k=1;k<=3;k++)capped[k][mask]=Math.min(capped[k][mask],oracle[k-1][mask^sub]+bill[sub]);
   }
   unlimited=next;
   for(let k=1;k<=3;k++)oracle[k]=capped[k];
  }
  const expected=unlimited[full];
  let finalStatus,certificate;
  const started=performance.now(),got=await solver.solve(its,rows,quotes,{},{},{
   ...resources,repeat_orders:true,renew_amazing_per_order:true,max_carts:6,
   payment_mode:'installments',optimizer_focus_mode:'best',optimizer_defer_larger:true
  },()=>false,()=>{},s=>{finalStatus=s;if(s.proof_method==='certified')certificate=s;});
  if(expected!==7681000||got.best?.total!==expected||got.single!==null||got.two!==null||got.three!==null||
    got.proven_modes?.join()!=='best'||!got.larger_deferred||got.larger!==null||
    got.best.unknown_fees||got.best.price_unknown||!got.best.complete||
    !certificate||certificate.lower_bound!==expected||certificate.best_total!==expected||got.nodes!==0||
    !(finalStatus.proof_states>0))throw Error('Focused promotional certificate regression: '+JSON.stringify({expected,actual:got.best?.total,nodes:got.nodes,certificate,finalStatus}));
  // Switching modes must run a genuine proof, not reuse an unrestricted
  // incumbent. A small independent ordinary fixture checks each cap.
  const small=its.slice(0,3),rs=small.map((it,i)=>({id:it.id,products:Array.from({length:3},(_,s)=>product(it,s,0,100+(s===i?0:50)))}));
  const qs=Array.from({length:3},(_,s)=>quote(s,{delivery_fee:20,service_fee:0}));
  for(const [mode,cost] of [['best',360],['single',420],['two',390],['three',360]]){
   const result=await solver.solve(small,rs,qs,{},{},{...resources,preferred_store_mode:mode,optimizer_focus_mode:mode,optimizer_defer_larger:true});
   if(result[mode]?.total!==cost||result.proven_modes?.join()!==mode||['best','single','two','three'].some(k=>k!==mode&&result[k]!==null))throw Error('Focused mode '+mode+' regression: '+JSON.stringify({cost,actual:result[mode]?.total}));
  }
  return {offers:20000,stores,items:n,expected,actual:got.best.total,orders:got.best.order_count,
   nodes:got.nodes,proof_states:finalStatus.proof_states,elapsed_ms:performance.now()-started,focused_modes:4};
 }
 root.CartwiseCatalogueScale={run,large,smallOracles,thresholdPartition,focusedPromotionProof};
})(globalThis);
