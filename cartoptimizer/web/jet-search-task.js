/* One read-only search task, shared by Playwright and Android WebViews.
 * The host schedules independent global/store tasks across a bounded page pool.
 * Adapters are installed by the host from the same bundled, reviewed sources. */
(function(root){
 'use strict';
 // Observe completion only: never inspect request headers, credentials or bodies.
 // Router URL changes precede new catalogue data; an old card must not acquire
 // the next store's identity while that store's request is still in flight.
 const types=root.CartwiseTypes;
 function eligibleStore(meta,departments){const type=types?.type(meta?.store_type);return !departments?.length||!types||!["catalogue","page"].includes(meta?.type_source)||type==="unknown"||departments.some(d=>types.department(types.type(d))===types.department(type));}
 const network=root.CartwiseSearchNetwork||(root.CartwiseSearchNetwork={pending:0,completed:0});
 if(!network.installed){
  network.installed=true;const fetch=root.fetch.bind(root);root.fetch=function(...args){network.pending++;return fetch(...args).finally(()=>{network.pending--;network.completed++;});};
  const send=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.send=function(...args){network.pending++;let ended=false;const finish=()=>{if(!ended){ended=true;network.pending--;network.completed++;}};this.addEventListener('loadend',finish,{once:true});try{return send.apply(this,args);}catch(e){finish();throw e;}};
 }
 root.CartwiseSearchTask={eligibleStore,start(options){
  options={...options,department:options.department||'supermarket'};
  const state={done:false,products:0,stores:0,fraction:.05,preview_revision:0,activity_revision:0,detail:'آماده‌سازی صفحه…'};
  root.cartwiseTask=state;
  const a=root.CartwiseSearchAdapters,rows=new Map(),shops=new Map(),quotes=[],tasks=[],warnings=[],feeChecks=[];
  const departments=options.departments||[],storeLimit=options.max_stores===0?Infinity:(options.max_stores||40);
  let retryable=false,coverageLimited=false,relevanceLimited=false;
  // Only full-store results are treated as a ranked stream. Global carousels
  // may switch stores, so never stop the global discovery on relevance.
  const matcher=root.CartwiseAuto,adaptive=options.kind==='store'&&options.search_mode!=='exhaustive'&&typeof matcher?.potentiallyRelevant==='function';
  const relevanceSeen=new Set();let matched=false,irrelevant=0,irrelevantBatches=0;
  function observeRelevance(products){
   if(!adaptive)return;
   let fresh=0,hasMatch=false;
   for(const p of products){
    if(!p||typeof p.title!=='string'||!p.title.trim())continue;
    const key=p.product_id?'id:'+p.product_id:'title:'+matcher.normalize(p.title);
    if(relevanceSeen.has(key))continue;relevanceSeen.add(key);fresh++;
    if(matcher.potentiallyRelevant(options.query,p.title)){matched=true;hasMatch=true;irrelevant=0;}
    else if(matched)irrelevant++;
   }
   if(hasMatch)irrelevantBatches=0;else if(fresh&&matched)irrelevantBatches++;
  }
  const relevant=meta=>eligibleStore(meta,departments)||[...rows.values()].some(p=>(meta.store_id?p.store_id===meta.store_id:p.store_name===meta.store_name)&&eligibleStore(p,departments));
  const warn=(message,retry=false,limited=false)=>{warnings.push(message);retryable=retryable||retry;coverageLimited=coverageLimited||limited;};
  const cached=options.fee_cache,point=s=>String(s||'').split('|').map(Number),samePoint=(a,b)=>point(a).length===2&&point(b).length===2&&point(a).every((n,i)=>Number.isFinite(n)&&n===point(b)[i]);
  const feesFresh=()=>cached&&cached.shipment_type==='on_demand'&&samePoint(cached.coordinates,options.coordinates)&&Array.isArray(cached.checks)&&cached.checks.slice(0,100).some(q=>{if(!q)return false;const age=Date.now()-Date.parse(q.captured_at);return q.store_id===options.shop_id&&q.store_type===(options.store_type||options.department)&&age>=-60000&&age<(q.observed===true?604800000:3600000);});
  const idleMs=Math.max(1000,Math.min(600000,options.seconds*1000||180000));
  let deadline=Date.now()+idleMs,lastCompleted=network.completed;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const check=()=>{if(state.cancelled)throw Error('cancelled');if(network.completed!==lastCompleted){lastCompleted=network.completed;state.activity_revision++;deadline=Date.now()+idleMs;}if(Date.now()>deadline)throw Error('budget');};
  const scroll=top=>{let more=false;for(const e of [document.scrollingElement,...document.querySelectorAll('*')])if(e&&e.clientHeight>200&&e.scrollHeight>e.clientHeight+200&&(e===document.scrollingElement||['auto','scroll'].includes(getComputedStyle(e).overflowY))){e.scrollTop=top?0:e.scrollTop+Math.max(400,e.clientHeight*.8);more=more||e.scrollTop+e.clientHeight<e.scrollHeight-20;}return more;};
  const verifyLocation=()=>{
   const pref=a.preference('read',{}),xy=String(pref.coordinates||'').split('|').map(Number),expected=String(options.coordinates||'').split('|').map(Number);
   if(!pref.configured||xy.length!==2||expected.length!==2||xy.some((x,i)=>!Number.isFinite(x)||!Number.isFinite(expected[i])||Math.abs(x-expected[i])>1e-7))throw Error('location');
  };
  let scanSteps=0,previewSignature='';
  const collect=()=>{
   check();
   verifyLocation();
   const d=a.reader({store_name:options.store_name||'',expected_shop_id:options.shop_id||'',store_type:options.store_type||options.department||'unknown',department:options.department});
   if(d.error&&/verify you are human|checking your browser|unusual traffic|captcha/i.test(document.body.innerText.slice(0,2000)))throw Error('challenge');
   for(const p of d.products||[]){const key=JSON.stringify([p.store_type||'',p.title,p.store_name,p.store_id,p.product_id||'',p.regular_price,p.promo_price]);if(rows.size<1000||rows.has(key))rows.set(key,p);}
   for(const s of d.shops||[])if(s.name)shops.set(s.name,s);
   // Queue verified public merchant identities during discovery, even if this
   // carousel later exhausts its deadline. DOM expansion remains the fallback.
   if(options.kind!=='store')for(const name of shops.keys()){
    const meta=root.CartwiseCatalog?.find('',name)||{};
    if(!meta.store_id||!relevant(meta)||tasks.some(t=>t.shop_id===meta.store_id))continue;
    if(tasks.length>=storeLimit){warn('سقف بررسی فروشگاه‌ها رسید.',false,true);break;}
    const url=new URL('/search/shop',options.url);url.searchParams.set('q',options.query);url.searchParams.set('shopId',meta.store_id);
    tasks.push({kind:'store',url:url.href,shop_id:meta.store_id,store_name:name,store_type:meta.store_type&&meta.store_type!=='unknown'?meta.store_type:options.department});
   }
   for(const q of d.checkout_quotes||[]){if(!relevant(root.CartwiseCatalog?.find(q.store_id,q.store_name)||{}))continue;const key=JSON.stringify([q.store_name,q.store_id,q.store_type,q.fields,q.unknown_fields]);if(quotes.length<100&&!quotes.some(x=>x.key===key))quotes.push({key,quote:q});}
   const q=a.checkout();if(q&&options.kind==='store'&&location.pathname==='/search/shop'&&new URLSearchParams(location.search).get('shopId')===options.shop_id&&q.page_kind!=='cart'){q.page_kind='store';q.store_name=options.store_name;q.store_id=options.shop_id;q.store_type=d.products?.find(p=>p.store_type&&p.store_type!=='unknown')?.store_type||options.store_type||options.department||'unknown';const meta=root.CartwiseCatalog?.find(options.shop_id,options.store_name)||{};Object.assign(q.fields,a.fees?.(document)||{},meta.fee_fields||{});q.unknown_fields=meta.unknown_fee_fields||[];for(const key of q.unknown_fields)delete q.fields[key];if(meta.fee_fields)q.source='digikala-public-store';}
   if(q&&(Object.values(q.fields||{}).some(f=>f&&Number.isSafeInteger(f.value))||q.unknown_fields?.length)&&quotes.length<100){const key=JSON.stringify([q.page_kind,q.fields,q.store_name,q.store_id,q.store_type,q.unknown_fields]);if(!quotes.some(x=>x.key===key))quotes.push({key,quote:q});}

   const preview={products:[...rows.values()],checkout_quotes:quotes.map(x=>x.quote),store_tasks:tasks.slice(),fee_checks:feeChecks.slice()},signature=JSON.stringify(preview);
   if(signature!==previewSignature){previewSignature=signature;state.preview=preview;state.preview_revision++;}
   state.fraction=Math.max(state.fraction,.35+.50*(1-1/(1+(++scanSteps)/4)));
   state.products=rows.size;state.stores=shops.size;state.detail=options.store_name||'شناسایی کالاها و فروشگاه‌ها';
   return d;
  };
  const fingerprint=()=>JSON.stringify((a.reader({}).products||[]).map(p=>[p.title,p.regular_price,p.promo_price]));
  const navigate=async (url,optionalDeadline=Infinity)=>{
   check();const oldURL=location.href,prior=fingerprint(),completed=network.completed;
   if(!a.navigation(url))throw Error('navigation');
   let previous='',stable=0;
   while(true){
    await sleep(250);check();if(Date.now()>optionalDeadline)throw Error('fee-navigation-timeout');const current=fingerprint();
    stable=network.pending?0:current===previous?stable+1:0;previous=current;
    const changed=oldURL===new URL(url).href||prior==='[]'||current!==prior||network.completed>completed;
    if(network.pending===0&&stable>=2&&changed)return;
   }
  };
  function loadMore(){
   const label=/^(?:نمایش (?:کالاهای )?بیشتر|مشاهده کالاهای بیشتر|بارگذاری بیشتر|load more|show more products)$/i;
   const buttons=[...document.querySelectorAll('button,[role=button]')].filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&e.getClientRects().length&&label.test((e.innerText||e.getAttribute('aria-label')||'').trim()));
   if(buttons.length!==1)return false;buttons[0].click();return true;
  }
  async function scan(){
   let quiet=0,prior='',emptySince=Date.now(),lastGrowth=Date.now(),lastSize=rows.size,lastPageAttempt='';
   while(true){
    const d=collect(),fp=JSON.stringify((d.products||[]).map(p=>[p.title,p.regular_price,p.promo_price,p.store_name]));
    observeRelevance(d.products||[]);
    // Only stop after observing a plausible match, 20 distinct irrelevant
    // products and two entirely irrelevant batches, with no pending request.
    // The full observed batch is retained; later pages remain unverified.
    if(adaptive&&matched&&irrelevant>=20&&irrelevantBatches>=2&&!network.pending){
     relevanceLimited=true;warn('جستجوی تطبیقی: ادامهٔ نتایج نامرتبط بررسی نشد؛ برای بررسی کامل حالت جامع را انتخاب کنید.',false,true);return;
    }
    const changed=fp!==prior,more=scroll(false);quiet=!changed&&!more&&!network.pending?quiet+1:0;prior=fp;
    if(changed){state.activity_revision++;deadline=Date.now()+idleMs;}if(changed||network.pending)emptySince=Date.now();
    if(rows.size!==lastSize||changed||network.pending){lastGrowth=Date.now();lastSize=rows.size;}
    // Lazy pagination may append after the scroll reaches the bottom. Require a quiet grace period and no in-flight network.
    if(d.products?.length&&quiet>=5&&Date.now()-lastGrowth>=4000){
     const pageKey=rows.size+'|'+fp;if(lastPageAttempt!==pageKey&&loadMore()){lastPageAttempt=pageKey;lastGrowth=Date.now();quiet=0;state.activity_revision++;deadline=Date.now()+idleMs;continue;}
     if(lastPageAttempt===pageKey)warn('صفحه بعدی کالاها دریافت نشد.',true);return;
    }
    const confirmedEmpty=/(?:کالایی|محصولی|نتیجه[‌ ]ای)\s+(?:یافت نشد|پیدا نشد)|no (?:products|results) found/i.test(document.body.innerText);
    if(!d.products?.length&&quiet>=3&&(confirmedEmpty||Date.now()-emptySince>=Math.min(30000,idleMs/2))){if(!confirmedEmpty)warn('صفحه در زمان بررسی کالای قابل خواندن نشان نداد.',true);return;}
    if(rows.size>=1000){warn('سقف حافظهٔ این جست‌وجو رسید؛ نتایج ممکن است کامل نباشند.',false,true);return;}
    await sleep(400);
   }
  }
  (async()=>{
   try{
    while(!document.querySelector('#root')||(location.pathname==='/user/add-address'&&!document.querySelector('#root input[placeholder]'))){check();await sleep(250);}
    if(options.kind==='store'&&!feesFresh()&&deadline-Date.now()>1500){
     state.fraction=.12;state.detail='بررسی هزینه‌های فروشگاه';
     const quoteFees=()=>{
      check();verifyLocation();if(/verify you are human|checking your browser|unusual traffic|captcha/i.test(document.body.innerText.slice(0,2000)))throw Error('challenge');
      const url=new URL(location.href);if(url.pathname!=='/v4/shop'||url.searchParams.get('shopId')!==options.shop_id)return false;
      const meta=root.CartwiseCatalog?.find(options.shop_id,options.store_name)||{},fields={...(a.fees(document)||{}),...meta.fee_fields},unknown=meta.unknown_fee_fields||[];
      for(const key of unknown)delete fields[key];
      const observed=!!(fields.delivery_fee&&(fields.other_fee||fields.service_fee||fields.processing_fee||fields.packaging_fee||fields.tax_fee));
      const checkEntry={store_id:options.shop_id,store_type:meta.store_type||options.store_type||options.department,captured_at:new Date().toISOString(),observed};if(feeChecks.length)feeChecks[0]=checkEntry;else feeChecks.push(checkEntry);
      if(quotes.length<100&&(Object.keys(fields).length||unknown.length))quotes.push({quote:{source:meta.fee_fields?'digikala-public-store':'digikala-visible-checkout',page_kind:'store',page_url:url.origin+url.pathname,captured_at:new Date().toISOString(),store_name:options.store_name,store_id:options.shop_id,store_type:meta.store_type||options.store_type||options.department,fields,unknown_fields:unknown,notices:[]}});
      return observed;
     };
     // Fee discovery is optional: keep at least half the remaining search budget
     // for products. Navigation failures must not discard this merchant's catalogue.
     const feeDeadline=Date.now()+Math.min(15000,Math.floor((deadline-Date.now())/2));
     const feeUrl=new URL('/v4/shop?shopId='+encodeURIComponent(options.shop_id),options.url).href;
     for(let attempt=0;attempt<3&&feeDeadline-Date.now()>500;attempt++){
      try{const attemptDeadline=Math.min(feeDeadline,Date.now()+7500);if(attempt&&location.href===feeUrl)await navigate(new URL('/user/add-address',options.url).href,attemptDeadline);await navigate(feeUrl,attemptDeadline);if(quoteFees())break;}
      catch(e){if(['location','challenge','cancelled','budget'].includes(e.message))throw e;}
      if(attempt<2&&feeDeadline-Date.now()>900)await sleep(300*(attempt+1));
     }
     state.fraction=.25;

    }

    // Give each empty/failed attempt a fresh inactivity window. A slow pending
    // request must settle before declaring an empty catalogue or retrying.
    const firstWarnings=warnings.length;
    for(let attempt=0;attempt<3;attempt++){
     const previousWarnings=warnings.length,previousRetry=retryable;
     try{
      if(attempt){state.detail='تلاش خودکار دوباره برای دریافت کالاها';deadline=Date.now()+idleMs;await navigate(new URL('/user/add-address',options.url).href);}
      await navigate(options.url);state.fraction=Math.max(state.fraction,.35);await scan();
      if(rows.size){if(!coverageLimited&&warnings.length===previousWarnings){warnings.splice(firstWarnings,previousWarnings-firstWarnings);retryable=false;}break;}
     }catch(e){if(!['budget','navigation'].includes(e.message)||rows.size||attempt===2)throw e;retryable=previousRetry;}
    }
    state.fraction=Math.max(state.fraction,.88);
    if(options.kind!=='store')for(const [name,meta] of shops){
     state.fraction=Math.max(state.fraction,.88+.10*tasks.length/Math.max(1,shops.size));
     const verified=root.CartwiseCatalog?.find(meta.store_id||'',name)||meta;if(!relevant({...meta,...verified,store_name:name})||tasks.some(t=>t.store_name===name||meta.store_id&&t.shop_id===meta.store_id))continue;
     if(tasks.length>=storeLimit){warn('سقف بررسی فروشگاه‌ها رسید.',false,true);break;}
     await navigate(options.url);scroll(true);await sleep(100);let opened=false;
     let settled=0;
     while(true){
      check();if(a.expand(name)){opened=true;break;}settled=!scroll(false)&&!network.pending?settled+1:0;if(settled>=8)break;await sleep(250);
     }
     if(!opened){warn('صفحهٔ کامل «'+name+'» باز نشد.',true);continue;}
     while(location.pathname!=='/search/shop'){check();await sleep(250);}
     const u=new URL(location.href),id=u.searchParams.get('shopId');
     if(u.protocol==='https:'&&['www.digikalajet.com','digikalajet.com'].includes(u.hostname)&&u.pathname==='/search/shop'&&id&&u.searchParams.get('q')===options.query)tasks.push({kind:'store',url:u.href,shop_id:id,store_name:name,store_type:meta.store_type&&meta.store_type!=='unknown'?meta.store_type:options.department||'unknown'});
     else warn('شناسهٔ فروشگاه «'+name+'» تأیید نشد.',true);
    }
   }catch(e){
    if(e.message==='location'||e.message==='challenge')state.fatal=e.message==='location'?'موقعیت سوپرمارکت دیجی‌کالا تغییر کرد؛ جست‌وجو متوقف شد.':'سوپرمارکت دیجی‌کالا درخواست تأیید انسانی داد؛ جست‌وجو متوقف شد.';
    else if(e.message!=='cancelled')warn(e.message==='budget'?'بودجهٔ زمانی جست‌وجو تمام شد؛ نتایج بررسی‌شده نمایش داده می‌شوند.':'خواندن بخشی از صفحه کامل نشد.',true);
   }finally{
    state.result={products:[...rows.values()],store_tasks:tasks,checkout_quotes:quotes.map(x=>x.quote),fee_checks:feeChecks,retryable,coverage_limited:coverageLimited,relevance_limited:relevanceLimited,error:[...new Set(warnings)].join('؛ ')||null};state.fraction=1;state.done=true;
   }
  })();
  return true;
 },read(version){const state=root.cartwiseTask;if(!state||state.done||state.preview_revision!==version)return state;const {preview,...summary}=state;return summary;}};
})(globalThis);
