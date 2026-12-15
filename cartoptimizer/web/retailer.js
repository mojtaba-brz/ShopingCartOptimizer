/* One retailer contract for desktop and Android. File/save APIs remain native. */
(function(){
 'use strict';
 if(!window.CartwiseAndroid&&!['localhost','127.0.0.1'].includes(location.hostname))return;
 const progress=document.createElement('section');progress.className='card search-progress';progress.hidden=true;progress.setAttribute('aria-label','پیشرفت جست‌وجو');progress.innerHTML='<div class="choice-search"><div class="search-spinner" role="progressbar" aria-label="در حال بررسی کالاها"></div><progress max="100"></progress><h3 class="search-title">نرم افزار در حال جست‌وجوی مواردی است که در سبد خرید وجود دارند</h3><p data-stage role="status" hidden></p><p data-count role="status"></p><ol class="parallel-tasks" aria-label="کارهای هم‌زمان"></ol><p data-search-error role="alert" hidden></p></div>';document.getElementById('results').before(progress);
 const list=progress.querySelector('.parallel-tasks'),count=progress.querySelector('[data-count]'),bar=progress.querySelector('progress'),searchError=progress.querySelector('[data-search-error]'),taskRows=new Map();
 bar.dataset.searchProgress='';
 const optimizationCount=document.createElement('p');optimizationCount.dataset.optimizationCount='';optimizationCount.setAttribute('role','status');optimizationCount.hidden=true;count.after(optimizationCount);
 const optimizationProgress=document.createElement('progress');optimizationProgress.dataset.optimizationProgress='';optimizationProgress.max=100;optimizationProgress.hidden=true;optimizationProgress.setAttribute('aria-label','پیشرفت مرحلهٔ بهینه‌سازی');optimizationCount.after(optimizationProgress);
 let optimizationStats={revision:null,checked:0,pruned:0};
 const translate=s=>window.CartwiseI18n?.text(s)||s;
 const title=progress.querySelector('.search-title'),spinner=progress.querySelector('.search-spinner'),runningTitle=title.textContent;let completionTimer=null,retrieving=false,optimizing=false,completionPending=false;
 // One animation clock for all task rows; catch up after slow frames.
 let typingFrame=0;
 const animating=new Set();
 function writeRow(row,target){const value=row.chars.slice(0,target).join('');row.shown=target;if(row.node.data!==value)row.node.data=value;}
 function clearTasks(){if(typingFrame)cancelAnimationFrame(typingFrame);typingFrame=0;animating.clear();taskRows.clear();list.textContent='';list.hidden=true;searchError.hidden=true;}
 function visibleTasks(){return !document.hidden&&!progress.hidden&&!progress.closest('.tab-panel[hidden]');}
 function animate(now){
  typingFrame=0;const visible=visibleTasks();
  for(const row of animating){
   const target=visible?Math.min(row.chars.length,row.initial+1+Math.floor(Math.max(0,now-row.started)/row.interval)):row.chars.length;
   if(target!==row.shown)writeRow(row,target);
   if(target===row.chars.length)animating.delete(row);
  }
  if(animating.size)typingFrame=requestAnimationFrame(animate);
 }
 function typeRow(row,value){
  if(row.value===value)return;
  const old=row.chars,chars=Array.from(value);
  let n=0;while(n<row.shown&&n<chars.length&&old[n]===chars[n])n++;
  row.value=value;row.chars=chars;row.initial=n;row.started=performance.now();
  row.interval=Math.max(1,150*value.trim().split(/\s+/).length/Math.max(1,chars.length));
  if(!visibleTasks()||matchMedia('(prefers-reduced-motion: reduce)').matches){writeRow(row,chars.length);animating.delete(row);return;}
  writeRow(row,Math.min(n+1,chars.length));
  if(row.shown<chars.length){animating.add(row);if(!typingFrame)typingFrame=requestAnimationFrame(animate);}else animating.delete(row);
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const row of animating)writeRow(row,row.chars.length);animating.clear();if(typingFrame)cancelAnimationFrame(typingFrame);typingFrame=0;}});
 function renderTasks(tasks){
  const keep=new Set();
  for(const [index,t] of tasks.entries()){
   if(t.kind==='startup')continue;
   const id=String(t.id??index);keep.add(id);
   let row=taskRows.get(id);
   if(!row){const el=document.createElement('li');el.dataset.noTranslate='';list.appendChild(el);const node=document.createTextNode('');el.appendChild(node);row={el,node,value:'',chars:[],shown:0};taskRows.set(id,row);}
   typeRow(row,t.name+' · '+(t.store||translate('شناسایی فروشگاه‌ها'))+' · '+(window.CartwiseI18n?.number(t.products||0)??(t.products||0))+' '+translate('کالا'));
  }
  for(const [id,row] of taskRows)if(!keep.has(id)){animating.delete(row);row.el.remove();taskRows.delete(id);}
  list.hidden=!taskRows.size;
 }
 function renderCount(s){
  const stage=progress.querySelector('[data-stage]');stage.hidden=!s.detail;const detail=s.detail||'';if(stage.dataset.raw!==detail){stage.dataset.raw=detail;stage.textContent=detail;}
  if(s.total>0){const value=Number.isFinite(s.percent)?s.percent:100*s.completed/s.total;bar.value=Math.max(bar.value,Math.max(0,Math.min(s.state==='done'?100:99,value)));}else bar.removeAttribute('value');
  const summary=Math.floor(bar.value)+'% · '+s.completed+' از '+s.total+' قلم'+(Number.isFinite(s.products)?' · '+s.products+' کالا · '+s.stores+' فروشگاه · '+(s.active_workers||0)+' '+translate('صفحهٔ هم‌زمان'):'')+(Number.isFinite(s.ready_workers)?' · '+s.ready_workers+' '+translate('صفحهٔ آماده')+' / '+s.worker_limit+' '+translate('حد مجاز'):'');
  if(count.dataset.raw!==summary){count.dataset.raw=summary;count.textContent=summary;}
 }
 // One persistent action bar, regardless of which tab is open.
 const cancelButton=document.createElement('button');cancelButton.type='button';cancelButton.id='stop-search';cancelButton.className='secondary';cancelButton.textContent='توقف جست‌وجو';cancelButton.hidden=true;document.querySelector('.run-bar').appendChild(cancelButton);
 const addressButton=document.createElement('button');addressButton.type='button';addressButton.className='secondary';addressButton.textContent='تغییر نشانی';addressButton.hidden=true;progress.querySelector('.choice-search').appendChild(addressButton);
 function renderProgress(active){
  const changed=progress.hidden===active||(active&&completionTimer!==null);clearTimeout(completionTimer);completionTimer=null;progress.hidden=!active;
  document.body.classList.toggle('search-running',active);
  document.getElementById('results').hidden=false;document.querySelector('#tab-results > .section-heading').hidden=false;
  for(const id of ['optimize','search-new']){const button=document.getElementById(id);if(button)button.hidden=active;}
  cancelButton.hidden=!active;
  if(active&&changed){bar.value=0;title.textContent=runningTitle;spinner.hidden=false;message('');showTab('results');}
  else if(!active){clearTasks();cancelButton.disabled=false;addressButton.hidden=true;}
 }
 function setProgress(active){if(active&&!retrieving){bar.value=0;title.textContent=runningTitle;spinner.hidden=false;optimizationCount.hidden=true;optimizationProgress.hidden=true;optimizationStats={revision:null,checked:0,pruned:0};}retrieving=active;if(active)completionPending=false;renderProgress(active||optimizing);}
 function finishProgress(completed){const showCompletion=completed&&!progress.hidden;renderProgress(false);addressButton.hidden=true;cancelButton.disabled=false;if(showCompletion){bar.value=100;title.textContent='جست‌وجو پایان یافت';spinner.hidden=true;progress.querySelector('[data-stage]').hidden=true;count.textContent='100%';count.dataset.raw='';progress.hidden=false;completionTimer=setTimeout(()=>{progress.hidden=true;completionTimer=null;},600);}}
 function continueProgress(){
  if(completionTimer!==null){clearTimeout(completionTimer);completionTimer=null;document.body.classList.add('search-running');cancelButton.hidden=false;for(const id of ['optimize','search-new'])document.getElementById(id).hidden=true;}
  else renderProgress(true);
  spinner.hidden=false;title.textContent=runningTitle;bar.value=Math.min(99,bar.value);cancelButton.disabled=false;
  bar.removeAttribute('value');count.dataset.raw='';count.textContent='مقایسه قیمت‌ها';
  const stage=progress.querySelector('[data-stage]');stage.hidden=false;stage.dataset.raw='مقایسه قیمت‌ها';stage.textContent='مقایسه قیمت‌ها';clearTasks();
 }
 function nativeStatus(s){if(!s||!s.running)return;const entering=!retrieving||progress.hidden||completionTimer!==null;if(entering){bar.value=0;setProgress(true);}renderCount(s);renderTasks(s.tasks||[]);addressButton.hidden=!s.needs_address;if(entering)window.dispatchEvent(new CustomEvent('cartwise:auto-progress',{detail:s}));if(typeof s.search_job_id==='string')window.dispatchEvent(new CustomEvent('cartwise:auto-job',{detail:{search_job_id:s.search_job_id}}));if(s.partial)window.dispatchEvent(new CustomEvent('cartwise:auto-preview',{detail:s.partial}));}
 function renderOptimization(s){
  if(retrieving){showParallelOptimization();return;}
  if(!s){optimizationCount.hidden=true;optimizationProgress.hidden=true;return;}const stats=optimizationStats;
  if(stats.revision!==s.revision){stats.checked=0;stats.pruned=0;stats.revision=s.revision;}
  stats.checked=Math.max(stats.checked,s.checked||0);stats.pruned=Math.max(stats.pruned,s.pruned||0);
  optimizationCount.hidden=false;optimizationProgress.hidden=false;
  const number=n=>window.CartwiseI18n?.number(n)??String(n),phase=({options:'بررسی گزینه‌های کالا',orders:'چیدن سفارش‌ها',baskets:'اثبات بهترین ترکیب',proof:'بررسی حد پایین هزینه',larger:'بررسی پیشنهاد مقدار بیشتر',complete:'محاسبهٔ سبد کامل شد'})[s.phase]||'مقایسه قیمت‌ها',texts=[phase];
  if(s.department)texts.push(s.department);
  // This is progress within the named phase, never a guessed overall percent.
  if(s.phase==='options'){
   // Each item can require a very different amount of work; counting completed
   // items as a percentage of computation creates a misleading progress bar.
   optimizationProgress.removeAttribute('value');
   if(Number.isFinite(s.completed)&&s.total>0)texts.push(number(s.completed)+' از '+number(s.total)+' قلم بررسی‌شده');
  }else if(s.phase==='complete'){optimizationProgress.value=100;}
  else optimizationProgress.removeAttribute('value');
  if(Number.isFinite(s.lower_bound)&&Number.isFinite(s.best_total)&&s.best_total>=s.lower_bound&&s.best_total>0){
   const gap=(s.best_total-s.lower_bound)*100/s.best_total;
   if(s.proof_method==='certified')texts.push('کمترین مبلغ محاسبه‌شده اثبات شد');
   else texts.push('حداکثر کاهش ممکن نسبت به مبلغ فعلی: '+number(Math.ceil(gap*100)/100)+'%');
  }
  if(s.proof_states>0)texts.push('حالت‌های اثبات ریاضی',number(s.proof_states));
  optimizationProgress.setAttribute('aria-valuetext',translate(phase)+(optimizationProgress.hasAttribute('value')?' '+number(Math.floor(optimizationProgress.value))+'%':''));
  texts.push('مجموع حالت‌های بررسی‌شده',number(stats.checked),'شاخهٔ حذف‌شده',number(stats.pruned));
  const text=texts.join(' · ');if(optimizationCount.textContent!==text)optimizationCount.textContent=text;
 }
 function showParallelOptimization(){
  const text='بهینه سازی در حال انجام است (موازی با جستجو...)';
  optimizationProgress.hidden=true;optimizationCount.hidden=false;
  if(optimizationCount.textContent!==text)optimizationCount.textContent=text;
 }
 window.CartwiseSearchProgress={nativeStatus,optimizationStatus:renderOptimization,optimizing:active=>{
  optimizing=active;
  if(retrieving){if(active)showParallelOptimization();return;}
  if(active){continueProgress();}else finishProgress(completionPending);
 },finish:(completed=false)=>{
  retrieving=false;completionPending=completed;
  // Provisional revisions are discarded; only the final calculation can
  // report detailed counters, never sums from cancelled preview runs.
  optimizationStats={revision:null,checked:0,pruned:0};renderOptimization(null);
  if(optimizing)continueProgress();else finishProgress(completed);
 }};
 cancelButton.addEventListener('click',e=>{if(!retrieving&&optimizing){e.stopImmediatePropagation();completionPending=false;optimizing=false;window.dispatchEvent(new CustomEvent('cartwise:stop-processing'));finishProgress(false);}},true);
 if(window.CartwiseAndroid){
  window.CartwiseRetailer=window.CartwiseAndroid;
  cancelButton.onclick=()=>{cancelButton.disabled=true;window.CartwiseAndroid.cancelAutomaticSearch?.();};
  addressButton.onclick=()=>window.CartwiseAndroid.editAutomaticSearchAddress?.();
  return;
 }

 let startupError=null,delivery={},lastItems=[],pending=null,activeJob=null,addressGeneration=0,startingSearch=false,stopRequested=false;
 const emit=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}));
 async function request(path,data){const r=await fetch('/api/live/'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(r.status===404)throw Error('سرور و رابط هماهنگ نیستند؛ Python را با Ctrl+C متوقف و از پوشهٔ نسخهٔ جدید دوباره اجرا کنید.');const x=await r.json();if(!r.ok)throw Error(x.error||'ارتباط با برنامه کامل نشد.');return x;}
 const address=document.createElement('dialog');address.className='choice-sheet';address.setAttribute('aria-label','انتخاب موقعیت تحویل');
 address.innerHTML='<header class="choice-header"><h3>موقعیت تحویل</h3><button type="button" data-close aria-label="بستن موقعیت">×</button></header><div class="choice-search"><p>شهر، محله یا خیابان را جست‌وجو کنید؛ نیازی به GPS نیست.</p><form><input type="search" aria-label="جست‌وجوی نشانی" required minlength="2" maxlength="200" placeholder="مثلاً تهران، میدان ونک"><button type="submit" class="primary">جست‌وجوی نشانی</button></form><p role="status" data-message></p><button type="button" data-map class="secondary">انتخاب روی نقشهٔ برنامه</button><div data-map-box hidden></div><button type="button" data-map-confirm class="primary" hidden>انتخاب موقعیت و بررسی نشانی</button><div data-addresses></div></div>';
 document.body.appendChild(address);
 const note=address.querySelector('[data-message]'),rows=address.querySelector('[data-addresses]');
 function closeAddress(){mapView?.close();addressGeneration++;pending=null;address.close();emit('cartwise:auto-cancelled');}
 address.querySelector('[data-close]').onclick=closeAddress;address.addEventListener('cancel',e=>{e.preventDefault();closeAddress();});
 address.querySelector('form').onsubmit=async e=>{e.preventDefault();const generation=++addressGeneration;rows.textContent='';note.textContent='در حال جست‌وجوی نشانی…';try{const points=await request('addresses',{query:address.querySelector('input').value});if(generation!==addressGeneration||!address.open)return;note.textContent=points.length?'نشانی موردنظر را انتخاب کنید.':'نشانی پیدا نشد؛ شهر و خیابان را کامل‌تر بنویسید.';for(const p of points){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=p.title+' — '+p.address;rows.appendChild(b);b.onclick=async()=>{if(generation!==addressGeneration)return;const selectedGeneration=++addressGeneration;rows.querySelectorAll('button').forEach(x=>x.disabled=true);note.textContent='در حال تأیید خدمات سوپرمارکت دیجی‌کالا در این موقعیت…';try{const selected=await request('location',p);if(selectedGeneration!==addressGeneration||!address.open)return;delivery=selected;address.close();emit('cartwise:live',{source:'digikala-live-page',location_only:true,...delivery,captured_at:new Date().toISOString(),products:[]});const next=pending;pending=null;if(next)next();}catch(error){if(selectedGeneration===addressGeneration){note.textContent=error.message;addressGeneration=generation;rows.querySelectorAll('button').forEach(x=>x.disabled=false);}}};}}catch(error){if(generation===addressGeneration)note.textContent=error.message;}};
 let mapView=null;address.querySelector('[data-map]').onclick=()=>{const box=address.querySelector('[data-map-box]');box.hidden=false;address.querySelector('[data-map-confirm]').hidden=false;mapView?.close();const xy=String(delivery.coordinates||'').split('|');mapView=CartwiseMap.mount(box,{latitude:Number(xy[0]),longitude:Number(xy[1])});};address.querySelector('[data-map-confirm]').onclick=async()=>{const generation=++addressGeneration;note.textContent='در حال بررسی موقعیت…';try{const point=mapView.point(),selected=await request('location',{...point,address:'موقعیت روی نقشه'});if(generation!==addressGeneration||!address.open)return;delivery=selected;address.close();mapView.close();emit('cartwise:live',{source:'digikala-live-page',location_only:true,...delivery,captured_at:new Date().toISOString(),products:[]});const next=pending;pending=null;if(next)next();}catch(e){if(generation===addressGeneration)note.textContent=e.message;}};
 function choose(next=null){pending=next;addressGeneration++;rows.textContent='';note.textContent='نشانی یک‌بار روی همین کامپیوتر ذخیره می‌شود.';if(!address.open)address.showModal();}
 async function cancel(){
  if(!activeJob){if(startingSearch){stopRequested=true;cancelButton.disabled=true;}return;}
  const id=activeJob;cancelButton.disabled=true;
  try{await request('cancel',{id});}catch(error){cancelButton.disabled=false;stopRequested=false;searchError.textContent='';searchError.hidden=true;message(error.message,true);return;}
  if(activeJob===id){activeJob=null;setProgress(false);emit('cartwise:auto-cancelled',{search_job_id:id});}
 }
 cancelButton.onclick=cancel;
 const ready=Promise.all([request('location'),fetch('/assets/release.json').then(r=>r.json())]).then(([x,release])=>{if(x.app_version!==release.version)throw Error('نسخهٔ سرور و رابط یکسان نیست؛ Python را با Ctrl+C متوقف و دوباره اجرا کنید.');delivery=x;if(x.location)emit('cartwise:live',{source:'digikala-live-page',location_only:true,...x,captured_at:new Date().toISOString(),products:[]});}).catch(e=>{startupError=e;});
 async function start(items,feeCache=null){await ready;if(startupError){emit('cartwise:auto-results',{error:startupError.message});return;}if(!delivery.location){choose(()=>start(items,feeCache));return;}try{startingSearch=true;stopRequested=false;clearTasks();list.hidden=true;setProgress(true);renderCount({completed:0,total:items.length,products:0,stores:0,active_workers:0,percent:2});const job=await request('search',{items,fee_cache:feeCache});activeJob=job.id;startingSearch=false;emit('cartwise:auto-job',{search_job_id:job.id});if(stopRequested){await cancel();if(activeJob!==job.id)return;}let revision=0;while(activeJob===job.id){const s=await request('status?id='+encodeURIComponent(job.id)+'&revision='+revision);if(activeJob!==job.id)return;renderCount(s);renderTasks(s.tasks||[]);if(s.state!=='running'){activeJob=null;if(s.state==='done')emit('cartwise:auto-results',s.result);else{setProgress(false);if(s.state==='cancelled')emit('cartwise:auto-cancelled',{search_job_id:job.id});else emit('cartwise:auto-results',{error:s.error,search_job_id:job.id});}return;}if(s.partial){revision=s.partial.revision;emit('cartwise:auto-preview',s.partial);}await new Promise(r=>setTimeout(r,700));}}catch(error){startingSearch=false;stopRequested=false;activeJob=null;if(!progress.hidden)setProgress(false);emit('cartwise:auto-results',{error:error.message});}}
 window.CartwiseRetailer={chooseDelivery:()=>choose(),chooseSavedDelivery:async (label,coordinates)=>{await ready;if(startupError)throw startupError;if(activeJob||startingSearch||busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');const xy=String(coordinates).split('|');if(xy.length!==2||xy.some(x=>!x.trim()||!Number.isFinite(Number(x)))||typeof label!=='string'||!label.trim()||label.length>300)throw Error('نشانی معتبر نیست.');const selected=await request('location',{latitude:Number(xy[0]),longitude:Number(xy[1]),address:label});delivery=selected;emit('cartwise:live',{source:'digikala-live-page',location_only:true,...delivery,captured_at:new Date().toISOString(),products:[]});},checkoutMode:'store-refresh',clearPrivateData:async()=>{if(!confirm('لیست، نشانی و تنظیمات این دستگاه پاک شوند؟'))return;try{await request('clear',{});delivery={};localStorage.clear();location.reload();}catch(e){message(e.message,true);}},savedDelivery:()=>JSON.stringify(delivery),openDigikala:()=>choose(),findAutomatically:raw=>{lastItems=JSON.parse(raw);start(lastItems);},findAutomaticallyWithFees:(raw,cache)=>{lastItems=JSON.parse(raw);start(lastItems,JSON.parse(cache));},readCheckout:()=>{if(lastItems.length)start(lastItems);}};
})();
