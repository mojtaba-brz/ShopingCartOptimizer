/* Local optimizer worker. Independent departments may run on separate cores. */
'use strict';
importScripts('package-size.js','offer-pricing.js','auto-planner.js','checkout.js','comparison.js','retail-types.js','basket-planner.js');
const send=(type,value)=>self.postMessage({type,value});
const serializable=({largerThan,...value})=>value;
let section=null,resumeProof=null;
function coordinator(resources={},items=[],results=[]){
 // Include the coordinator in the CPU limit. Keep remote workers alive
 // until the global store-cap combination and optional larger-package query.
 // An optional lower ceiling permits controlled worker-count benchmarks.
 const requested=Number(resources.optimizer_workers);
 // Worker startup/serialization outweighed parallel work on ordinary
 // 150–450-offer Chromium fixtures. Stay on one dedicated worker unless
 // the workload is plausibly expensive or the benchmark explicitly opts in.
 const offers=results.reduce((n,r)=>n+(r.products?.length||0),0),bulk=items.filter(i=>i.quantity>1).length;
 const ordinaryLarge=items.length>=8&&items.length<=15&&bulk===0&&
  items.every(i=>self.CartwiseTypes.item(i)==='supermarket')&&
  !results.some(r=>(r.products||[]).some(p=>p.amazing===true));
 // The subset solver already works across all store sets; duplicating its
 // preparation and proof in multiple shards wastes time and memory.
 const automatic=!resources.optimizer_focus_mode&&!ordinaryLarge&&(offers>=800||items.length>=12&&bulk>=4)?Math.min(2,Math.max(1,Math.floor(self.navigator?.hardwareConcurrency||1))):1;
 // Mobile continuation trades concurrency for heap headroom. Avoid duplicating
 // the catalogue and proof working sets in multiple Android workers.
 const mobile=resources.optimizer_memory_profile?.mobile===true||self.CartwiseBasket.memoryProfile().mobile;
 const cap=mobile&&self.CartwiseBasket.memoryContinuation(resources)||resources.optimizer_proof_pause_ms>0&&resources.optimizer_focus_mode?1:Math.min(4,Math.max(1,Math.floor(self.navigator?.hardwareConcurrency||1)),Number.isFinite(requested)&&requested>=1?Math.floor(requested):automatic);
 const workers=new Set();let localTail=Promise.resolve();
 function local(args){const task=localTail.then(()=>self.CartwiseBasket.solveSection(...args));localTail=task;return task;}
 function remoteSection(department,items,results,quotes,selection,quantities,resources,cancelled,publish,status,index,groupCount){
  const args=[department,items,results,quotes,selection,quantities,resources,cancelled,publish,status];
  if(index>=Math.min(cap-1,groupCount-1)||typeof self.Worker!=='function')return local(args);
  let worker;try{worker=new self.Worker(self.location?.pathname?.startsWith('/assets/')?'/assets/basket-worker.js':'/basket-worker.js');}catch{return local(args);}
  workers.add(worker);
  return new Promise((resolve,reject)=>{
   let started=false,finished=false,failure=null,pending=null;
   const close=()=>{workers.delete(worker);worker.terminate();};
   function fail(error){
    failure=error;close();
    if(pending){pending.reject(error);pending=null;}
    if(!finished){finished=true;reject(error);}
   }
   function fallback(){if(finished)return;finished=true;close();local(args).then(resolve,reject);}
   worker.onerror=event=>{event.preventDefault();if(!started)fallback();else fail(Error(event.message||'Department worker failed'));};
   worker.onmessageerror=()=>fail(Error('Department worker message could not be decoded'));
   worker.onmessage=event=>{
    if(failure)return;const {type,value}=event.data||{};started=true;
    try{
     if(type==='group-progress')publish(value);
     else if(type==='group-status')status({...value,parallel_group:true});
     else if(type==='group-result'){
      finished=true;
      resolve({...value,largerThan:(base,limit)=>new Promise((yes,no)=>{
       if(failure){no(failure);return;}
       pending={resolve:yes,reject:no};
       try{worker.postMessage({kind:'larger',count:base.store_count,limit});}catch(error){fail(error);}
      })});
     }else if(type==='larger-result'&&pending){const request=pending;pending=null;request.resolve(value);}
     else if(type==='error')fail(Error(value));
     else fail(Error('Unexpected department worker message'));
    }catch(error){fail(error);}
   };
   const ids=new Set(items.map(i=>i.id));
   try{worker.postMessage({kind:'group',args:[department,items,results.filter(r=>ids.has(r.id)),quotes,selection,quantities,resources]});}catch{fallback();}
  });
 }
 // Each shard retains a winner for every exact store count. Merge by the
 // same payable-cost/tie-break comparison used by the serial engine.
 function better(a,b){return a&&(!b||(Number(!!(a.unknown_fees||a.price_unknown))-Number(!!(b.unknown_fees||b.price_unknown))||a.total-b.total||a.unknown_fees-b.unknown_fees||a.price_unknown-b.price_unknown||a.order_count-b.order_count)<0);}
 async function runSection(department,items,results,quotes,selection,quantities,resources,cancelled,publish,status,index,groupCount){
  // Small lists and single-merchant catalogues are cheaper on one worker.
  const merchants=new Set(results.flatMap(r=>(r.products||[]).map(p=>p.store_id||p.store_name)).filter(Boolean));
  // Time-dependent promotions could change the ordering between shard
  // preparations; use a single exact search for such catalogues.
  const timed=results.some(r=>(r.products||[]).some(p=>p.amazing&&Number.isFinite(p.amazing_expires_at)));
  // A capacity fallback can regenerate the entire combination stream.
  // Never mix retained-array shard indices with streamed traversal indices.
  // Preserve ordinary desktop sharding and independent department workers.
  const mixedRisk=self.CartwiseBasket.memoryContinuation(resources)&&items.some(i=>!selection[i.id]&&quantities[i.id]==null&&(i.quantity>1||self.CartwiseComparison.requiredUnit(i)));
  if(groupCount!==1||department!=='supermarket'||items.length<8||merchants.size<2||timed||mixedRisk||cap<2||typeof self.Worker!=='function')
   return remoteSection(department,items,results,quotes,selection,quantities,resources,cancelled,publish,status,index,groupCount);
  const statuses=new Map(),progress=new Map(),owners=new WeakMap();
  function merge(runs,complete=false){
   const first=runs[0];if(!first)return null;
   const frontiers={best:[],single:[],two:[],three:[]};
   for(const run of runs)for(const mode of Object.keys(frontiers))for(const p of run.frontiers?.[mode]||[]){
    const row=frontiers[mode],i=row.findIndex(v=>v.store_count===p.store_count);
    if(i<0){row.push(p);owners.set(p,run);}else if(better(p,row[i])){row[i]=p;owners.set(p,run);}
   }
   const result={...first,frontiers,bounded:runs.some(r=>r.bounded),memory_limited:runs.some(r=>r.memory_limited),repeat_unproven:runs.some(r=>r.repeat_unproven),known_amount_proven:runs.every(r=>r.known_amount_proven)&&!runs.some(r=>r.bounded),nodes:runs.reduce((n,r)=>n+(r.nodes||0),0)};
   for(const mode of Object.keys(frontiers))result[mode]=frontiers[mode].reduce((best,p)=>better(p,best)?p:best,null);
   result.selected=runs.reduce((best,r)=>better(r.selected,best)?r.selected:best,null);
   result.cannot_cover=!result.best&&first.unresolved.length<items.length;
   if(complete&&!result.bounded)result.largerThan=(base,limit)=>owners.get(base).largerThan(base,limit);
   return result;
  }
  const tasks=Array.from({length:cap},(_,shard)=>remoteSection(department,items,results,quotes,selection,quantities,
   {...resources,optimizer_shard:{index:shard,count:cap}},cancelled,
   value=>{progress.set(shard,value);const snapshot=merge([...progress.values()]);if(snapshot)publish(snapshot);},
   value=>{statuses.set(shard,value);status({...value,parallel_group:true,
    checked:[...statuses.values()].reduce((n,s)=>n+s.checked,0),pruned:[...statuses.values()].reduce((n,s)=>n+s.pruned,0),
    preparation_hits:[...statuses.values()].reduce((n,s)=>n+(s.preparation_hits||0),0),
    preparation_misses:[...statuses.values()].reduce((n,s)=>n+(s.preparation_misses||0),0)});},shard,cap));
  const runs=await Promise.all(tasks);
  return merge(runs,true);
 }
 return {runSection,close(){for(const worker of workers)worker.terminate();workers.clear();}};
}
self.onmessage=async event=>{
 try{
  const args=event.data;
  if(args?.kind==='resume-proof'){const resume=resumeProof;resumeProof=null;resume?.();return;}
  if(args?.kind==='group'){
   if(!Array.isArray(args.args)||args.args.length!==7)throw Error('Invalid department request');
   section=await self.CartwiseBasket.solveSection(...args.args,()=>false,
    value=>send('group-progress',value),value=>send('group-status',value));
   send('group-result',serializable(section));return;
  }
  if(args?.kind==='larger'){
   // Every mode uses the retained winner for its exact store count.
   const base=section?.frontiers.best.find(p=>p.store_count===args.count);
   if(!base)throw Error('Department frontier is unavailable');
   send('larger-result',await section.largerThan(base,args.limit));return;
  }
  if(!Array.isArray(args)||args.length!==6)throw Error('Invalid optimizer worker request');
  args[5]={...args[5],optimizer_reuse_sections:args[5].optimizer_reuse_worker===true};
  if(args[5].optimizer_proof_pause_ms>0&&args[5].optimizer_focus_mode)args[5].optimizer_pause=()=>new Promise(resolve=>{resumeProof=resolve;});
  const pool=coordinator(args[5],args[0],args[1]);
  let result;
  try{
   result=await self.CartwiseBasket.solve(...args,()=>false,
    value=>send('progress',value),value=>send('status',value),pool.runSection);
  }finally{resumeProof=null;pool.close();}
  send('result',result);
 }catch(error){send('error',String(error?.message||error));}
};
