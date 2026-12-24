const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const stores=Array.from({length:18},(_,n)=>'shop'+n);
const items=[{id:'milk',name:'milk',quantity:11},{id:'pasta',name:'pasta',quantity:1}];
const offer=(title,store,price,id)=>({title,store_name:store,store_id:store,store_type:'supermarket',product_id:id,regular_price:price,promo_price:null});
const rows=[{id:'milk',products:stores.map((s,n)=>offer('milk 1 L',s,100+n,'milk'+n))},{id:'pasta',products:[offer('pasta 500 g',stores[0],200,'pasta0')]}];
const quote=(s,threshold=false)=>({source:'digikala-visible-checkout',page_kind:'store',store_name:s,store_id:s,store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:20},service_fee:{value:0},...(threshold?{minimum_order:{value:1}}:{})},notices:[]});
const resources={global_store_limit:true,optimizer_focus_mode:'best',preferred_store_mode:'best',optimizer_mixed_memory_budget:64*1024,optimizer_workers:1};
function checkQuantity(result){
 assert.ok(result.best?.complete,'A usable basket should survive');
 assert.equal(result.best.picks.filter(p=>p.item_id==='milk').reduce((n,p)=>n+p.quantity,0),11);
 assert.equal(result.best.picks.filter(p=>p.item_id==='pasta').reduce((n,p)=>n+p.quantity,0),1);
}
(async()=>{
 const MiB=1024*1024,desktop=ram=>({navigator:{deviceMemory:ram,userAgent:'Desktop'}}),mobile=ram=>({navigator:{deviceMemory:ram,userAgent:'Android'}});
 const low=basket.mixedBudget({},desktop(2)),high=basket.mixedBudget({},desktop(8));
 assert.ok(low>48*MiB&&high>low&&high>512*MiB,'Desktop budget must scale above the old cap');
 assert.ok(basket.mixedBudget({},mobile(4))>basket.mixedBudget({},mobile(1)));
 assert.ok(basket.mixedBudget({},mobile(4))<high);
 assert.equal(basket.mixedBudget({},{}),256*MiB);
 assert.equal(basket.mixedBudget({optimizer_memory_profile:{mobile:true}},{}),12*MiB);
 assert.equal(basket.mixedBudget({optimizer_mixed_memory_budget:512*MiB},mobile(1)),512*MiB);
 assert.equal(basket.mixedBudget({optimizer_memory_partitions:2,optimizer_shard:{count:2}},desktop(8)),Math.floor(high/4));
 const env={...desktop(8),performance:{memory:{jsHeapSizeLimit:1024*MiB,usedJSHeapSize:256*MiB}}};
 const available=basket.mixedBudget({},env);env.performance.memory.usedJSHeapSize=750*MiB;
 assert.ok(basket.mixedBudget({},env,32*MiB)<available);
 env.performance.memory.usedJSHeapSize=990*MiB;assert.equal(basket.mixedBudget({},env,32*MiB),0);
 const snapshot=basket.memoryProfile({...desktop(8),performance:{memory:{jsHeapSizeLimit:1024*MiB,usedJSHeapSize:256*MiB}}});
 assert.equal(basket.mixedBudget({optimizer_memory_profile:snapshot},{}),available);
 assert.ok(basket.bulkStateLimit(high)>12000,'Desktop proof frontier must not hit legacy fixed ceiling');
 assert.equal(basket.bulkStateLimit(12*MiB),3072);
 assert.equal(basket.bulkStateLimit(0),0);
 console.log('PASS: adaptive RAM, heap headroom, worker partitions and explicit budget');
 // Under uniform ordinary prices every mixed allocation is dominated.
 // An extremely small retained-mixture budget must not prevent exact proof.
 for(const payment_mode of ['cash','installments']){
  let status;const got=await basket.solve(items,rows,stores.map(s=>quote(s)),{},{},{...resources,payment_mode},()=>false,()=>{},s=>status=s);
  checkQuantity(got);assert.equal(got.best.total,payment_mode==='cash'?1320:301320);
  assert.equal(got.bounded,false);assert.equal(status.phase,'complete');assert.equal(status.proof_method,'certified');
 }
 // Threshold-sensitive alternatives must never be treated as dominated.
 // A deliberately tiny budget stops the proof without certifying a winner.
 const phases=[],seen=[];
 const stopped=await basket.solve(items,rows,stores.map(s=>quote(s,true)),{},{},{...resources,payment_mode:'cash'},()=>false,b=>seen.push(!!b.best),s=>phases.push(s));
 checkQuantity(stopped);assert.equal(stopped.bounded,true);assert.equal(stopped.memory_limited,true);
 assert.equal(stopped.proven_modes,undefined);assert.equal(phases.at(-1).phase,'memory-limited');assert.notEqual(phases.at(-1).proof_method,'certified');assert.ok(seen.includes(true));
 // A small threshold-sensitive case still uses the original exact engine.
 const small=[{...rows[0],products:rows[0].products.slice(0,2)},rows[1]];
 const exact=await basket.solve(items,small,stores.slice(0,2).map(s=>quote(s,true)),{},{},{...resources,optimizer_mixed_memory_budget:1024*1024,payment_mode:'cash'});
 checkQuantity(exact);assert.equal(exact.best.total,1320);assert.equal(exact.bounded,false);
 console.log('PASS: 11 milk + 1 pasta exact uniform reduction, memory-limited provisional result, and small exact threshold case');
 // The same exact search must continue with bounded storage, rather than
 // increase its memory allowance or certify the provisional seed.
 const continuationItems=[{id:'milk',name:'milk',quantity:2},{id:'pasta',name:'pasta',quantity:1}];
 const special=(id,price)=>({...offer('milk 1 L',stores[0],100+price,id),amazing:true,promo_price:10+price,post_amazing_price:100+price,post_amazing_verified:true,amazing_remaining:1});
 const continuationRows=[{id:'milk',products:[special('a',0),special('b',1),offer('milk 1 L',stores[1],90,'c')]},
  {id:'pasta',products:[offer('pasta 500 g',stores[0],100,'d'),offer('pasta 1 kg',stores[0],150,'e'),offer('pasta 500 g',stores[1],110,'f')]}];
 const continuationQuotes=stores.slice(0,2).map(s=>quote(s,true));
 const continuationResources={...resources,optimizer_bulk_dp:false,payment_mode:'cash',repeat_orders:false,renew_amazing_per_order:true};
 const full=await basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...continuationResources,optimizer_mixed_memory_budget:1024*1024});
 assert.equal(full.best.total,191);assert.equal(full.bounded,false);
 const legacy=await basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...continuationResources,optimizer_mixed_memory_budget:1024});
 assert.equal(legacy.memory_limited,true);
 const continuedPhases=[];
 const continued=await basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...continuationResources,optimizer_mixed_memory_budget:1024,optimizer_memory_continuation:true},()=>false,()=>{},s=>continuedPhases.push(s));
 assert.equal(continued.best.total,full.best.total);
 assert.equal(continued.best.order_count,full.best.order_count);
 assert.deepEqual(continued.best.picks.filter(p=>p.item_id==='milk').map(p=>p.product.product_id).sort(),['a','b']);
 assert.equal(continued.memory_continuation,true);assert.equal(continued.memory_limited,false);assert.equal(continued.bounded,false);
 assert.deepEqual(continued.proven_modes,['best']);
 assert.equal(continuedPhases.at(-1).proof_method,'certified');
 assert.equal(continuedPhases.at(-1).mixture_memory_estimate,0);
 // Mobile production automatically chooses continuation, without an
 // explicit test-only opt-in or an increased memory allowance.
 const {optimizer_mixed_memory_budget:unusedBudget,...automaticResources}=continuationResources;
 const automatic=await basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...automaticResources,optimizer_memory_profile:{mobile:true,deviceGiB:1,heapLimit:64*MiB,heapUsed:32*MiB-5120}});
 assert.equal(automatic.memory_continuation,true);assert.equal(automatic.best.total,full.best.total);assert.equal(automatic.bounded,false);
 const desktopAuto=await basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...automaticResources,optimizer_memory_profile:{mobile:false,deviceGiB:16,heapLimit:128*MiB,heapUsed:64*MiB-4096}});
 assert.equal(desktopAuto.memory_continuation,true);assert.equal(desktopAuto.memory_limited,false);
 assert.equal(desktopAuto.best.total,full.best.total);assert.equal(desktopAuto.bounded,false);
 assert.deepEqual(desktopAuto.proven_modes,['best']);
 assert.equal(basket.memoryContinuation({optimizer_memory_profile:{mobile:false}}),true);
 assert.equal(basket.memoryContinuation({optimizer_mixed_memory_budget:1024}),false);
 assert.equal(basket.memoryContinuation({optimizer_mixed_memory_budget:1024,optimizer_memory_continuation:true}),true);
 // Unknown fees remain unknown: successful memory continuation must not
 // change the existing repeated-order provisional certification policy.
 const unknown=await basket.solve(continuationItems,continuationRows,[],{},{},{...continuationResources,repeat_orders:true,optimizer_mixed_memory_budget:1024,optimizer_memory_continuation:true});
 assert.equal(unknown.memory_continuation,true);assert.equal(unknown.memory_limited,false);assert.equal(unknown.repeat_unproven,true);assert.equal(unknown.bounded,true);assert.equal(unknown.proven_modes,undefined);
 let stop=false;
 await assert.rejects(basket.solve(continuationItems,continuationRows,continuationQuotes,{},{},{...continuationResources,optimizer_mixed_memory_budget:1024,optimizer_memory_continuation:true},()=>stop,()=>{},s=>{if(s.memory_continuation)stop=true;}),/cancelled/);
 console.log('PASS: forced-budget continuation, exact mixed SKU winner, mobile default, unknown fee policy and cancellation');

})().catch(error=>{console.error(error);process.exit(1)});
