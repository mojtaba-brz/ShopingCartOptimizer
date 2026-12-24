/* Product reuse is short-lived; observed store fee fields persist for seven days. */
(function(root){
 'use strict';
 const feeKey='cartwise.store-fees.v1',feeTTL=604800000,resultsKey='cartwise.search-results.v1',resultsTTL=900000,maxResults=15;
 const deliveryContext=d=>{const xy=String(d?.coordinates||'').split('|');return JSON.stringify([d?.shipment_type||'',xy.length===2&&xy.every(x=>x.trim()&&Number.isFinite(Number(x)))?xy.map(Number):d?.location||'']);};
 const mode=i=>i?.search_mode==='exhaustive'?'exhaustive':'adaptive';
 const rowIdentity=i=>JSON.stringify([i.id,i.name,i.query,i.department,mode(i)]);
 function storedChecks(context){try{const data=JSON.parse(root.localStorage?.getItem(feeKey)||'null');return data?.context===context&&Array.isArray(data.checks)?data.checks.filter(freshCheck):[];}catch{return [];}}
 function freshCheck(q){const age=Date.now()-Date.parse(q?.captured_at);return q&&typeof q.store_id==='string'&&typeof q.store_type==='string'&&age>=-60000&&age<(q.observed===true?feeTTL:3600000);}
 function storedFees(context){try{const data=JSON.parse(root.localStorage?.getItem(feeKey)||'null');return data?.context===context&&Array.isArray(data.quotes)?data.quotes.filter(q=>q.page_kind==='store'&&Date.now()-Date.parse(q.captured_at)<feeTTL&&Date.parse(q.captured_at)<=Date.now()+60000):[];}catch{return [];}}
 function saveFees(context,quotes,checks=[]){
  const learned=root.CartwiseCheckout?.fixedFeeQuotes?.(quotes)||[];
  const fields=new Map();for(const q of [...storedFees(context),...quotes,...learned].filter(q=>q.page_kind==='store'&&q.store_id&&['digikala-public-store','digikala-visible-checkout'].includes(q.source)).sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at))){
   if(!Number.isFinite(Date.parse(q.captured_at))||Date.now()-Date.parse(q.captured_at)>feeTTL||Date.parse(q.captured_at)>Date.now()+60000)continue;
   for(const key of ['delivery_fee','service_fee','packaging_fee','processing_fee','tax_fee','other_fee','minimum_order','free_delivery_over']){
    const id=JSON.stringify([q.store_type,q.store_id,key]),unknown=q.unknown_fields?.includes(key),f=q.fields?.[key];
    if(unknown||f&&Number.isSafeInteger(f.value)&&f.value>=0)fields.set(id,{source:q.source,page_kind:'store',page_url:q.page_url,store_id:q.store_id,store_name:q.store_name,store_type:q.store_type,captured_at:q.captured_at,fields:unknown?{}:{[key]:f},unknown_fields:unknown?[key]:[],notices:[]});
   }
  }
  const rows=[...fields.values()].slice(-300),checked=new Map();for(const q of [...storedChecks(context),...checks].filter(freshCheck).sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at)))checked.set(JSON.stringify([q.store_type,q.store_id]),{store_id:q.store_id,store_type:q.store_type,captured_at:q.captured_at,observed:q.observed===true});try{root.localStorage?.setItem(feeKey,JSON.stringify({context,quotes:rows,checks:[...checked.values()].slice(-100)}));}catch{}return rows;
 }
 function storedResults(context){
  try{
   const data=JSON.parse(root.localStorage?.getItem(resultsKey)||'null');
   if(data?.context!==context||!Array.isArray(data.entries))return [];
   const now=Date.now();
   return data.entries.slice(0,maxResults).filter(entry=>{
    if(!entry||typeof entry.key!=='string'||!Number.isFinite(entry.time)||now-entry.time<0||now-entry.time>resultsTTL)return false;
    const row=entry.row;return row&&typeof row==='object'&&Array.isArray(row.products)&&row.products.length<=1000;
   });
  }catch{return [];}
 }
 function saveResults(context,entries){
  try{root.localStorage?.setItem(resultsKey,JSON.stringify({context,entries:[...entries].slice(-maxResults)}));}catch{}
 }
 function clearResults(context){try{const data=JSON.parse(root.localStorage?.getItem(resultsKey)||'null');if(data?.context===context)root.localStorage?.removeItem(resultsKey);}catch{}}
 // Match only known producer diagnostics; unknown strings remain unknown.
 const failureGroups={
  address:['موقعیت تحویل تغییر کرد؛ دوباره جست‌وجو کنید.','سوپرمارکت دیجی‌کالا مختصات این آدرس را معتبر نمی‌داند؛ از «تغییر موقعیت» آن را اصلاح کنید.','سوپرمارکت دیجی‌کالا این نقطه را خارج از محدودهٔ خدمات اعلام کرده است؛ نشانی دیگری انتخاب کنید.','اتصال به سوپرمارکت دیجی‌کالا کامل نشد. نشانی انتخاب‌شده هنوز در برنامه تأیید نشده است.','ثبت موقعیت کامل نشد؛ نشانی را دوباره انتخاب کنید.','موقعیت سوپرمارکت دیجی‌کالا تغییر کرد؛ جست‌وجو متوقف شد.','موقعیت تغییر کرد؛ دوباره جست‌وجو کنید.','موقعیت یا روش ارسال تغییر کرد؛ دوباره تلاش کنید.','موقعیت نمایش‌داده‌شده تغییر کرد؛ دوباره تلاش کنید.','ابتدا موقعیت تحویل را انتخاب کنید.','سوپرمارکت دیجی‌کالا پوشش خدمات در این نقطه را تأیید نکرد؛ نشانی دیگری انتخاب کنید.'],
  list:['لیست خرید تغییر کرده است؛ دوباره جست‌وجو کنید.','لیست باید بین ۱ تا ۱۵ قلم داشته باشد.','قلم خرید معتبر نیست.','نوع فروشگاه معتبر نیست.','نام، تعداد یا شناسهٔ قلم خرید معتبر نیست.'],
  version:['سرور و رابط هماهنگ نیستند؛ Python را با Ctrl+C متوقف و از پوشهٔ نسخهٔ جدید دوباره اجرا کنید.','نسخهٔ سرور و رابط یکسان نیست؛ Python را با Ctrl+C متوقف و دوباره اجرا کنید.'],
  challenge:['سوپرمارکت دیجی‌کالا درخواست تأیید انسانی داد؛ جست‌وجو متوقف شد.'],
  setup:['اتصال دسکتاپ نصب نیست. در پوشهٔ پروژه اجرا کنید: py -m pip install -e ".[live]"','مرورگر جست‌وجو در دسترس نیست. Chrome یا Edge نصب کنید، یا اجرا کنید: py -m playwright install chromium'],
  timeout:['آماده‌سازی جست‌وجو ظرف ۲۰ ثانیه کامل نشد؛ دوباره تلاش کنید.','صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.'],
  busy:['ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.','ابتدا جست‌وجوی جاری را متوقف کنید.','جست‌وجوی قبلی هنوز در پس‌زمینه ادامه دارد؛ پس از پایان آن دوباره تلاش کنید.','نتیجهٔ جست‌وجوی قبلی در حال آماده‌سازی است.'],
  incomplete:['نتایج فروشگاه ناقص است. دوباره تلاش کنید.','خواندن نتایج ناموفق بود.','آماده‌سازی نتیجه ناموفق بود.'],
  closed:['مرورگر فروشگاه بسته شد؛ جست‌وجو را دوباره شروع کنید.','جست‌وجو پیدا نشد؛ دوباره شروع کنید.'],
  connection:['ارتباط با سرویس نشانی کامل نشد؛ دوباره تلاش کنید.','ارتباط با سرویس جست‌وجو کامل نشد؛ دوباره تلاش کنید.','ارتباط با برنامه کامل نشد.','آماده‌سازی جست‌وجوی کالاها ناموفق بود.']};
 class Session{
  static failureKind(detail){const s=String(detail||'');for(const [kind,messages] of Object.entries(failureGroups))if(messages.includes(s))return kind;if(/^صفحهٔ سوپرمارکت دیجی‌کالا پاسخ HTTP \d{3} داد؛ دسترسی به سرویس برقرار نشد\.$/.test(s)||s.startsWith('راه‌اندازی صفحهٔ سوپرمارکت دیجی‌کالا کامل نشد: '))return 'connection';return 'unknown';}
  constructor(){this.entries=new Map();this.quotes=[];this.context='';this.interrupted=null;}
  reset(context,restore=true){this.clearInterrupted();this.entries.clear();this.quotes=storedFees(context);this.context=context;if(restore)for(const entry of storedResults(context))this.entries.set(entry.key,{row:entry.row,time:entry.time});}
  rememberCheckout(quote){if(!this.context)return;const fresh=[...this.quotes,quote];this.quotes=[...saveFees(this.context,fresh),...fresh.filter(q=>q?.page_kind!=='store')].slice(-300);}
  feeCache(delivery){return {coordinates:delivery.coordinates||'',shipment_type:delivery.shipment_type||'',checks:storedChecks(this.context).filter(c=>!c.observed||this.quotes.some(q=>q.store_id===c.store_id&&q.store_type===c.store_type&&Date.now()-Date.parse(q.captured_at)<feeTTL&&Object.keys(q.fields||{}).length))};}
  key(item){const query=String(item.query||item.name||'');return root.CartwiseTypes?.norm?root.CartwiseTypes.norm(query):query.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim().toLowerCase();}
  scopedKey(item){return this.key(item)+'\u0000'+(root.CartwiseTypes?.item(item)||item.department||'supermarket')+(mode(item)==='exhaustive'?'\u0000exhaustive':'');}
  entry(item){return this.entries.get(this.scopedKey(item))||(mode(item)==='adaptive'?this.entries.get(this.key(item)):undefined);}
  pending(items,context,all=false,missing=[]){
   if(all){this.reset(context,false);clearResults(context);}else if(context!==this.context)this.reset(context);
   const now=Date.now(),retry=new Set(missing),pending=[];
   for(const i of items){const e=this.entry(i);if(!e||now-e.time>resultsTTL||!e.row.products?.length||e.row.retryable===true||retry.has(i.id))pending.push(i);}
   for(const [key,e] of this.entries)if(now-e.time>resultsTTL)this.entries.delete(key);
   return pending;
  }
  merge(items,result,context){
   if(this.context&&this.context!==context)this.reset(context);this.context=context;const now=Date.now();
   for(const i of items){const e=result.items.find(x=>x.id===i.id);if(!e)continue;if(Array.isArray(e.searched_departments)||mode(i)==='exhaustive'){if(mode(i)==='adaptive')this.entries.delete(this.key(i));this.entries.set(this.scopedKey(i),{row:e,time:now});}else this.entries.set(this.key(i),{row:e,time:now});}
   saveResults(context,[...this.entries].map(([key,e])=>({key,row:e.row,time:e.time})));
   const fresh=result.checkout_quotes||[];this.quotes=[...saveFees(context,[...this.quotes,...fresh],result.fee_checks||[]),...fresh.filter(q=>q.page_kind!=='store')].slice(-300);this.resources=result.resources;
  }
  // Validate checkpoint candidates without mutating the completed cache.
  // Only an exact matching active job and a fresh, explicitly complete row qualify.
  checkpointCandidates(items,delivery,pending,result,expectedJobId,invalidIds=new Set(),now=Date.now()){
   // The expected ID must come from the active job, not from the candidate itself.
   if(typeof expectedJobId!=='string'||!expectedJobId||result?.search_job_id!==expectedJobId)return [];
   if(!result||result.source!=='digikala-automatic'||result.error||!delivery?.location||!['scheduled','on_demand'].includes(delivery.shipment_type)||deliveryContext(delivery)!==deliveryContext(result)||this.context!==deliveryContext(delivery))return [];
   if(!Array.isArray(pending)||!pending.length||!Array.isArray(result.requested_items)||!Array.isArray(result.items)||result.requested_items.length!==pending.length||result.items.length!==pending.length)return [];
   const identity=rowIdentity;
   const valid=i=>i&&['id','name','query','department'].every(k=>typeof i[k]==='string'&&i[k].length>0);
   if(!pending.every(valid)||!result.requested_items.every(valid)||new Set(pending.map(i=>i.id)).size!==pending.length||new Set(result.requested_items.map(i=>i.id)).size!==pending.length)return [];
   const jobs=new Map(pending.map(i=>[i.id,identity(i)]));
   if(result.requested_items.some(i=>jobs.get(i.id)!==identity(i))||result.items.some(r=>!r||!jobs.has(r.id))||new Set(result.items.map(r=>r.id)).size!==pending.length)return [];
   const current=new Map(items.filter(valid).map(i=>[i.id,identity(i)]));
   return result.items.filter(r=>current.get(r.id)===jobs.get(r.id)&&!invalidIds.has(r.id)&&r.checkpoint_complete===true&&!r.coverage_limited&&!r.error&&!r.warning&&!(Array.isArray(r.warnings)&&r.warnings.length)&&Number.isSafeInteger(r.checkpoint_started_at_ms)&&now-r.checkpoint_started_at_ms>=0&&now-r.checkpoint_started_at_ms<resultsTTL&&Array.isArray(r.products)&&r.products.length>0&&r.products.length<=1000).map(r=>({id:r.id,row:r,time:r.checkpoint_started_at_ms}));
  }
  clearInterrupted(){this.interrupted=null;}
  stageInterrupted(items,delivery,pending,result,jobId,invalidIds=new Set(),now=Date.now()){
   this.clearInterrupted();const candidates=this.checkpointCandidates(items,delivery,pending,result,jobId,invalidIds,now);
   if(candidates.length)this.interrupted={jobId,pending:pending.map(i=>({...i})),result,ids:new Set(candidates.map(c=>c.id))};
   return candidates;
  }
  interruptedCandidates(items,delivery,invalidIds=new Set(),now=Date.now()){
   const job=this.interrupted;if(!job)return [];
   return this.checkpointCandidates(items,delivery,job.pending,job.result,job.jobId,invalidIds,now).filter(c=>job.ids.has(c.id));
  }
  // A resume plan is independent of the normal query-keyed cache. Every current
  // row without an exact reusable checkpoint must be searched, including duplicates.
  resumePlan(items,delivery,invalidIds=new Set(),now=Date.now()){
   const context=deliveryContext(delivery),job=this.interrupted;
   const candidates=job&&new Set(items.map(i=>i.id)).size===items.length?this.interruptedCandidates(items,delivery,invalidIds,now):[];
   const byId=new Map(candidates.map(c=>[c.id,c]));
   const reused=items.filter(i=>byId.has(i.id)).map(i=>({id:i.id,identity:rowIdentity(i),time:byId.get(i.id).time,row:JSON.parse(JSON.stringify(byId.get(i.id).row))}));
   return {context,jobId:reused.length?job.jobId:null,reused,pending:items.filter(i=>!byId.has(i.id)).map(i=>({...i}))};
  }
  // Recheck identity and original observation time at display/consumption time.
  // Missing/expired rows are not replaced with normal-cache data.
  resumedRow(plan,item,delivery,invalidIds=new Set(),now=Date.now()){
   if(!plan?.jobId||plan.context!==this.context||plan.context!==deliveryContext(delivery)||!delivery?.location||invalidIds.has(item.id))return null;
   const entry=plan.reused.find(e=>e.id===item.id&&e.identity===rowIdentity(item));
   if(!entry||!Number.isSafeInteger(entry.time)||now-entry.time<0||now-entry.time>=resultsTTL)return null;
   return {...entry.row,id:item.id};
  }
  // Compose a resumed view by exact row ID, never by the normal query cache.
  matchesResumePayload(plan,payload){
   if(!plan||payload?.source!=='digikala-automatic'||payload.error||deliveryContext(payload)!==plan.context||!Array.isArray(payload.requested_items)||!Array.isArray(payload.items))return false;
   const submitted=new Map(plan.pending.map(i=>[i.id,rowIdentity(i)]));
   return payload.requested_items.length===submitted.size&&payload.requested_items.every(i=>i&&submitted.get(i.id)===rowIdentity(i))&&new Set(payload.requested_items.map(i=>i.id)).size===submitted.size&&payload.items.length===submitted.size&&payload.items.every(r=>r&&submitted.has(r.id)&&Array.isArray(r.products)&&r.products.length<=1000)&&new Set(payload.items.map(r=>r.id)).size===submitted.size;
  }
  resumeResult(plan,items,delivery,payload,invalidIds=new Set(),now=Date.now()){
   const sameContext=plan?.context===this.context&&plan.context===deliveryContext(delivery);
   const submitted=new Map((plan?.pending||[]).map(i=>[i.id,rowIdentity(i)]));
   const validPayload=sameContext&&this.matchesResumePayload(plan,payload);
   const fresh=new Map(validPayload?payload.items.map(r=>[r.id,r]):[]),times=[];
   const captured=Date.parse(payload?.captured_at);
   const rows=items.map(i=>{
    const reused=this.resumedRow(plan,i,delivery,invalidIds,now);
    if(reused){times.push(plan.reused.find(e=>e.id===i.id).time);return reused;}
    const row=submitted.get(i.id)===rowIdentity(i)&&!invalidIds.has(i.id)?fresh.get(i.id):null;
    if(row&&Number.isFinite(captured)&&captured<=now)times.push(captured);
    return {...row,id:i.id,products:row?.products||[]};
   });
   return {source:'digikala-automatic',...delivery,captured_at:new Date(Math.min(now,...times)).toISOString(),items:rows,checkout_quotes:sameContext?[...this.quotes,...(validPayload?payload.checkout_quotes||[]:[])]:[],resources:validPayload?payload.resources:undefined};
  }
  preview(items,delivery,pending,result,invalidIds=new Set()){
   const xy=String(delivery.coordinates||'').split('|'),context=JSON.stringify([delivery.shipment_type||'',xy.length===2&&xy.every(x=>x.trim()&&Number.isFinite(Number(x)))?xy.map(Number):delivery.location||'']);
   if(this.context!==context)this.reset(context);
   const running=new Map(pending.map(i=>[i.id,i])),fresh=new Map((result.items||[]).map(row=>[row.id,row]));
   return {...result,...delivery,items:items.map(i=>{
    const job=running.get(i.id),cached=this.entry(i);
    const row=job?(job.query===i.query&&job.name===i.name&&job.department===i.department&&mode(job)===mode(i)?fresh.get(i.id):null):!invalidIds.has(i.id)&&cached&&Date.now()-cached.time<resultsTTL?cached.row:null;
    return {...row,id:i.id,products:row?.products||[]};
   }),checkout_quotes:[...this.quotes,...(result.checkout_quotes||[])]};
  }
  result(items,delivery,invalidIds=new Set()){
   const keys=new Set(items.flatMap(i=>[this.key(i),this.scopedKey(i)]));for(const k of this.entries.keys())if(!keys.has(k))this.entries.delete(k);
   saveResults(this.context,[...this.entries].map(([key,e])=>({key,row:e.row,time:e.time})));
   return {source:'digikala-automatic',...delivery,captured_at:new Date(Math.min(Date.now(),...items.map(i=>this.entry(i)?.time||Date.now()))).toISOString(),items:items.map(i=>invalidIds.has(i.id)?{id:i.id,products:[]}:{...this.entry(i)?.row,id:i.id,products:this.entry(i)?.row.products||[]}),checkout_quotes:this.quotes,resources:this.resources};
  }
 }
 root.CartwiseSearchSession=Session;if(typeof module!=='undefined')module.exports=Session;
})(typeof globalThis!=='undefined'?globalThis:window);
