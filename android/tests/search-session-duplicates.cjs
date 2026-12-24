const assert=require('node:assert/strict'),storage=new Map();
global.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
global.CartwiseTypes=require('../../cartoptimizer/web/retail-types.js');
const Session=require('../../cartoptimizer/web/search-session.js');
const context='scheduled:35.7|51.4',product={title:'شیر کم‌چرب ۱ لیتر',store_type:'supermarket',store_id:'s1',store_name:'سوپرمارکت',regular_price:100,promo_price:null};
const a={id:'a',name:'شیر کم‌چرب ۱ لیتر',query:'شیر کم‌چرب',department:'supermarket',quantity:1};
const b={id:'b',name:'شیر کم‌چرب ۱ لیتر',query:'شير کم‌چرب',department:'produce',quantity:2};
const c={id:'c',name:'شیر کم‌چرب ۱ لیتر',query:'شیر کم‌چرب',department:'pastry',quantity:1};
const s=new Session();assert.deepEqual(s.pending([a,b],context).map(x=>x.id),['a','b'],'Each duplicate row is sent with its own identity on the first search');
s.merge([a,b],{items:[{id:'a',products:[product]},{id:'b',products:[product]}]},context);
assert.equal(s.pending([a,b,c],context).length,0,'A duplicate in another department reuses the normalized query result');
const result=s.result([a,b,c],{location:'ارسال به تهران',shipment_type:'scheduled',coordinates:'35.7|51.4'});
assert.deepEqual(result.items.map(x=>x.id),['a','b','c'],'Cached products are expanded back to every independent row');
assert.equal(result.items.length,3);assert.equal(result.items[0].products.length,1);assert.equal(result.items[1].products.length,1);
const renamed={id:'renamed',name:'ماست پرچرب ۱ کیلوگرم',query:'ماست پرچرب',department:'supermarket',quantity:1};
assert.deepEqual(s.pending([a,b,c,renamed],context,false,['renamed']).map(x=>x.id),['renamed'],'A genuinely new name is forced into incremental search');
const invalid={...a,name:'شیر پرچرب ۱ لیتر'};const partial=s.result([invalid,b,c],{},new Set(['a']));assert.equal(partial.items[0].products.length,0);assert.equal(partial.items[1].products.length,1);assert.equal(partial.items[2].products.length,1);
assert.equal(s.pending([a,b,c],context,true).length,3,'Explicit full-list search refreshes all duplicate rows');
console.log('Duplicate list rows retain independent IDs, quantities and cached results; new names retry; full search refreshes all.');

 // Strict candidate validation does not promote partial data or refresh timestamps.
 const checkpointSession=new Session(),delivery={location:'ارسال به تهران',shipment_type:'scheduled',coordinates:'35.7|51.4'};
 const checkpointContext=JSON.stringify(['scheduled',[35.7,51.4]]);
 checkpointSession.reset(checkpointContext,false);
 const now=Date.now(),completed={id:'a',products:[product],checkpoint_complete:true,checkpoint_started_at_ms:now-1000};
 const unfinished={id:'b',products:[product],checkpoint_complete:false,checkpoint_started_at_ms:now-1000};
 const jobId='active-job',snapshot={...delivery,source:'digikala-automatic',search_job_id:jobId,requested_items:[a,b],items:[completed,unfinished]};
 const candidates=(payload=snapshot,current=[a,b],invalid=new Set())=>checkpointSession.checkpointCandidates(current,delivery,[a,b],payload,jobId,invalid,now);
 assert.deepEqual(candidates().map(x=>[x.id,x.time]),[['a',now-1000]]);
 assert.equal(checkpointSession.entries.size,0,'Validation must not promote candidates into cache');
 assert.deepEqual(candidates({...snapshot,search_job_id:'previous-job'}),[]);
 assert.deepEqual(candidates({...snapshot,search_job_id:undefined}),[]);
 assert.deepEqual(checkpointSession.checkpointCandidates([a,b],delivery,[a,b],snapshot,undefined,new Set(),now),[]);
 for(const patch of [{checkpoint_complete:false},{checkpoint_started_at_ms:now-900000},{checkpoint_started_at_ms:now+1},{warning:'partial'},{warnings:['partial']},{error:'partial'},{products:[]}])assert.deepEqual(candidates({...snapshot,items:[{...completed,...patch},unfinished]}),[]);
 assert.deepEqual(candidates({...snapshot,coordinates:'36|52'}),[]);
 assert.deepEqual(candidates({...snapshot,requested_items:[{...a,query:'different'},b]}),[]);
 assert.deepEqual(candidates({...snapshot,items:[completed,completed]}),[]);
 assert.deepEqual(candidates(snapshot,[{...a,department:'produce'},b]),[]);
 assert.deepEqual(candidates(snapshot,[a,b],new Set(['a'])),[]);
 assert.deepEqual(candidates(snapshot,[{...a,quantity:3},b]).map(x=>x.id),['a'],'Requested count changes do not change catalogue identity');
 console.log('Checkpoint validation: exact row identity, context, freshness and warning checks; no cache promotion.');

 // Cancellation stages only validated IDs in memory; no completed-cache promotion.
 const staged=checkpointSession.stageInterrupted([a,b],delivery,[a,b],snapshot,jobId,new Set(),now);
 assert.deepEqual(staged.map(x=>x.id),['a']);
 assert.equal(checkpointSession.entries.size,0);
 assert.deepEqual(checkpointSession.interruptedCandidates([a,b],delivery,new Set(),now).map(x=>x.id),['a']);
 assert.deepEqual(checkpointSession.interruptedCandidates([{...a,department:'produce'},b],delivery,new Set(),now),[]);
 assert.deepEqual(checkpointSession.interruptedCandidates([a,b],delivery,new Set(['a']),now),[]);
 assert.deepEqual(checkpointSession.interruptedCandidates([a,b],delivery,new Set(),now+900000),[]);
 assert.deepEqual(checkpointSession.interruptedCandidates([a,b],{...delivery,coordinates:'36|52'},new Set(),now),[]);
 checkpointSession.reset(checkpointContext,false);
 assert.deepEqual(checkpointSession.interruptedCandidates([a,b],delivery,new Set(),now),[]);
 assert.deepEqual(checkpointSession.stageInterrupted([a,b],delivery,[a,b],snapshot,'different-job',new Set(),now),[]);

 // Resume planning is row-specific, even when the ordinary cache aliases queries.
 checkpointSession.stageInterrupted([a,b],delivery,[a,b],snapshot,jobId,new Set(),now);
 const resume=checkpointSession.resumePlan([a,b,c],delivery,new Set(),now);
 assert.deepEqual(resume.reused.map(e=>e.id),['a']);
 assert.deepEqual(resume.pending.map(i=>i.id),['b','c']);
 assert.equal(resume.reused[0].time,now-1000);
 assert.deepEqual(checkpointSession.resumedRow(resume,{...a,quantity:4},delivery,new Set(),now).products,[product]);
 for(const row of [b,c,{...a,name:'different'},{...a,department:'produce'},{...a,query:'different'}])assert.equal(checkpointSession.resumedRow(resume,row,delivery,new Set(),now),null);
 assert.equal(checkpointSession.resumedRow(resume,a,delivery,new Set(['a']),now),null);
 assert.equal(checkpointSession.resumedRow(resume,a,delivery,new Set(),now+899000),null);
 assert.equal(checkpointSession.resumedRow(resume,a,delivery,new Set(),now-1001),null);
 assert.equal(checkpointSession.resumedRow(resume,a,{...delivery,coordinates:'36|52'},new Set(),now),null);
 assert.equal(checkpointSession.resumedRow(resume,a,{...delivery,shipment_type:'on_demand'},new Set(),now),null);
 assert.deepEqual(checkpointSession.resumePlan([a,b],delivery,new Set(['a']),now).pending.map(i=>i.id),['a','b']);
 assert.deepEqual(checkpointSession.resumePlan([a,b],delivery,new Set(),now+899000).reused,[]);
 assert.deepEqual(checkpointSession.resumePlan([a,a],delivery,new Set(),now).reused,[]);
 assert.deepEqual(checkpointSession.resumePlan([b,c],delivery,new Set(),now).pending.map(i=>i.id),['b','c']);
 assert.equal(checkpointSession.entries.size,0,'Resume planning must not write the ordinary cache');
 checkpointSession.reset('other-context',false);
 assert.equal(checkpointSession.resumedRow(resume,a,delivery,new Set(),now),null);
 console.log('Resume plan: exact rows only, duplicate isolation, original freshness, context and invalidation guards.');

 // Resumed composition never falls back to query aliases or promotes into the cache.
 checkpointSession.reset(checkpointContext,false);
 checkpointSession.stageInterrupted([a,b],delivery,[a,b],snapshot,jobId,new Set(),now);
 const composedPlan=checkpointSession.resumePlan([a,b,c],delivery,new Set(),now);
 const freshProduct={...product,title:'Fresh'};
 const freshPayload={...delivery,source:'digikala-automatic',captured_at:new Date(now).toISOString(),requested_items:[b,c],items:[{id:'b',products:[freshProduct]},{id:'c',products:[]}]};
 const compose=(items=[a,b,c],payload=freshPayload,invalid=new Set(),at=now)=>checkpointSession.resumeResult(composedPlan,items,delivery,payload,invalid,at);
 assert.deepEqual(compose().items.map(r=>r.products),[[product],[freshProduct],[]]);
 assert.equal(compose().captured_at,new Date(now-1000).toISOString());
 assert.deepEqual(compose([a,b,c],null).items.map(r=>r.products),[[product],[],[]]);
 assert.deepEqual(compose([a,b,c],{...freshPayload,requested_items:[{...b,query:'wrong'},c]}).items.map(r=>r.products),[[product],[],[]]);
 assert.deepEqual(compose([{...a,department:'produce'},b,c]).items.map(r=>r.products),[[],[freshProduct],[]]);
 assert.deepEqual(compose([a,b,c],freshPayload,new Set(),now+899000).items.map(r=>r.products),[[],[freshProduct],[]]);
 assert.equal(checkpointSession.entries.size,0);

 // Known diagnostic categories are exact and unknown retailer strings never misclassify.
 for(const [message,kind] of [['موقعیت سوپرمارکت دیجی‌کالا تغییر کرد؛ جست‌وجو متوقف شد.','address'],['سوپرمارکت دیجی‌کالا درخواست تأیید انسانی داد؛ جست‌وجو متوقف شد.','challenge'],['صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.','timeout'],['نتایج فروشگاه ناقص است. دوباره تلاش کنید.','incomplete'],['لیست خرید تغییر کرده است؛ دوباره جست‌وجو کنید.','list'],['صفحهٔ سوپرمارکت دیجی‌کالا پاسخ HTTP 503 داد؛ دسترسی به سرویس برقرار نشد.','connection'],['arbitrary captcha-looking text','unknown']])assert.equal(Session.failureKind(message),kind);

// Partial catalogues with useful offers must still be searched on incremental retry.
const timedSession=new Session();timedSession.merge([a,renamed],{items:[{id:a.id,products:[product],error:"store timeout",retryable:true},{id:renamed.id,products:[product],error:null}]},context);
assert.deepEqual(timedSession.pending([a,renamed],context).map(i=>i.id),[a.id]);
const restoredTimedSession=new Session();restoredTimedSession.reset(context);assert.deepEqual(restoredTimedSession.pending([a,renamed],context).map(i=>i.id),[a.id]);
console.log("Timed-out rows remain available but cannot suppress incremental search.");

const scoped=new Session();scoped.merge([a],{items:[{id:a.id,products:[product],searched_departments:["supermarket"]}]},context);assert.deepEqual(scoped.pending([a,b],context).map(i=>i.id),[b.id]);scoped.merge([b],{items:[{id:b.id,products:[{...product,store_type:"produce"}],searched_departments:["produce"]}]},context);assert.equal(scoped.pending([a,b],context).length,0);assert.equal(scoped.result([a,b],{},new Set()).items[0].products[0].store_type,"supermarket");assert.equal(scoped.result([a,b],{},new Set()).items[1].products[0].store_type,"produce");console.log("Department-scoped results never hide an unsearched category.");
