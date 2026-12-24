/* Persian shopping flow: normalized unit price, public offer metadata and visual review. */
(function(){
 'use strict';
 if(!window.CartwiseRetailer?.findAutomatically||!window.CartwiseComparison)return;
 const cmp=CartwiseComparison,fa=n=>window.CartwiseI18n?.number(n)??Number(n).toLocaleString('fa-IR'),labels={g:'کیلوگرم',ml:'لیتر',count:'عدد',sheet:'برگ دولا',unknown:'اندازه نامشخص'};
 document.body.classList.add('automatic','catalogue-ui');
 document.querySelector('#tab-list .section-heading h2').textContent='خرید بعدی شما';
 document.querySelector('#tab-list .section-heading p:last-child').textContent='نام کالا را بنویسید.';
 document.querySelector('#tab-results .section-heading h2').textContent='مقایسه قیمت‌ها';
 document.querySelector('#tab-results .section-heading p:last-child').textContent='مقایسه بر پایه قیمت هر کیلو، لیتر یا عدد؛ مقدار خرید و مبلغ پرداخت جداگانه نمایش داده می‌شوند.';
 $('live-location-button').onclick=()=>{if(busy){message('ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.',true);return;}return window.CartwiseRetailer.chooseDelivery?window.CartwiseRetailer.chooseDelivery():window.CartwiseRetailer.openDigikala('','',true);};
 $('tab-list').querySelector('.guide').innerHTML='<h3>خرید ساده‌تر</h3><p>نام کالا، مقدار و نشانی را مشخص کنید. جست‌وجو و بررسی هزینه‌ها در پس‌زمینه انجام می‌شود؛ در پایان انتخاب‌ها را مرور کنید.</p>';
 const live=$('live-card');live.querySelector('h3').textContent='آدرس تحویل شما';
 live.querySelectorAll('.hint')[0].textContent='جست‌وجو در پس‌زمینه انجام می‌شود و پیشرفت آن را می‌بینید.';
 live.querySelectorAll('.hint')[1].textContent='آدرس قبلی از نشست و انتخاب‌گر سوپرمارکت دیجی‌کالا بازیابی می‌شود.';
 const oldRender=render;render=function(){const active=document.activeElement,focusRow=active?.closest?.('.item-row'),focusId=focusRow?.querySelector('[data-name]')?.dataset.name,focusRole=active?.dataset?.name?'name':active?.dataset?.quantity?'quantity':active?.dataset?.removeItem?'remove':active?.dataset?.listControl||'';oldRender();const byId=new Map(state.items.map(i=>[i.id,i]));for(const row of $('items').querySelectorAll('.item-row')){const input=row.querySelector('[data-quantity]'),item=byId.get(input.dataset.quantity);if(!item)continue;const wrap=document.createElement('div');wrap.className='list-quantity';input.before(wrap);for(const delta of [-1,1]){const b=document.createElement('button');b.type='button';b.dataset.listControl=delta<0?'decrease':'increase';b.textContent=delta<0?'−':'+';b.setAttribute('aria-label',(delta<0?'کاهش تعداد ':'افزایش تعداد ')+item.name);b.onclick=()=>{const q=item.quantity+delta;if(q>=1&&q<=50){item.quantity=q;save();}};wrap.appendChild(b);}wrap.insertBefore(input,wrap.lastChild);const type=document.createElement('select');type.dataset.listControl='department';type.setAttribute('aria-label','نوع فروشگاه '+item.name);type.innerHTML=Object.entries(CartwiseTypes.labels).filter(([key])=>!['unknown','all_mart'].includes(key)).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('');type.value=CartwiseTypes.item(item);type.onchange=()=>{item.department=type.value;save();};row.querySelector('.item-name').appendChild(type);}if(focusId&&focusRole&&!active.isConnected){const row=[...$('items').querySelectorAll('.item-row')].find(r=>r.querySelector('[data-name]')?.dataset.name===focusId);const selector={name:'[data-name]',quantity:'[data-quantity]',remove:'[data-remove-item]',decrease:'[data-list-control=decrease]',increase:'[data-list-control=increase]',department:'[data-list-control=department]'}[focusRole];(row?.querySelector(selector)||$('items').querySelector('[data-name]')||$('item-form').elements.name)?.focus({preventScroll:true});}$('summary').textContent=fa(state.items.length)+' قلم کالا';$('run-hint').hidden=true;$('run-hint').textContent='';};
 const oldButton=$('optimize'),button=oldButton.cloneNode(false);button.id='optimize';button.textContent='جست‌وجوی کل لیست';oldButton.replaceWith(button);
 const incremental=button.cloneNode(false);incremental.id='search-new';incremental.textContent='جست‌وجوی موارد جدید';incremental.className='secondary';button.after(incremental);
 const session=new CartwiseSearchSession();let jobItems=[],jobContext='',excludedStores=new Set(),pendingExcluded=new Set(),forceSearchIds=new Set();
 let lastAttempt={all:false,missingOnly:false};
 let activeJobId=null,retiredJobId=null,checkpointSubmitted=null,resumeView=null;
 // A job announcement comes from the bridge, never from preview data.
 function acceptsJobPayload(p){return activeJobId?p?.search_job_id===activeJobId:!p?.search_job_id||p.search_job_id!==retiredJobId;}
 window.addEventListener('cartwise:auto-job',e=>{const token=e.detail?.search_job_id;if(busy&&!activeJobId&&typeof token==='string'&&token&&token!==retiredJobId)activeJobId=token;});
 let paymentMode='installments';
 let calculation=0,proposalMode='best',basketMode='best',provisional=false,previewPending=null,previewRunning=false,previewTimer=null,previewEpoch=0,latestPreview=null,interruptedUntil=0,interruptedTimer=null;
 const excludedProducts=new Map();let exclusionContext=null;
 function syncProductExclusions(){const next=context();if(exclusionContext!==next){excludedProducts.clear();exclusionContext=next;}}
 function exclusionIdentity(item){return JSON.stringify([item.name,item.query,item.department]);}
 function productPreference(item){const entry=excludedProducts.get(item.id);return entry?.identity===exclusionIdentity(item)?entry:null;}
 function isExcluded(item,key){const entry=productPreference(item);if(entry?.keys.has(key))return true;if(entry?.approved.has(key))return false;
  if(activeItem?.id===item.id){const p=activeChoices.find(p=>p.key===key);if(p)return !p.name_matches;}
  return !cmp.options(item,rows(item,true,true)).some(p=>p.key===key);
 }
 function toggleProduct(item,key){setProductIncluded(item,key,isExcluded(item,key));}
 function setProductIncluded(item,key,include){syncProductExclusions();if(include===!isExcluded(item,key))return false;let entry=productPreference(item);if(!entry){entry={identity:exclusionIdentity(item),keys:new Set(),approved:new Set()};excludedProducts.set(item.id,entry);}
  if(include){entry.keys.delete(key);const exact=activeItem?.id===item.id&&sheet.open?!choiceReviewKeys.has(key):cmp.options(item,rows(item,true,true)).some(p=>p.key===key);if(exact)entry.approved.delete(key);else entry.approved.add(key);}
  else{entry.approved.delete(key);entry.keys.add(key);if(selected[item.id]===key){delete selected[item.id];delete quantities[item.id];}if(alternateSelected[item.id]===key){delete alternateSelected[item.id];delete alternateQuantities[item.id];}}
  return true;
 }
 function exclusionButton(item,p){const excluded=isExcluded(item,p.key);return `<label class="offer-inclusion"><input type="checkbox" data-exclude-product="${escapeHTML(p.key)}" ${excluded?'':'checked'} ${p.hard_mismatch?'disabled':''} aria-pressed="${excluded}" aria-label="در بهینه‌سازی لحاظ شود" title="در بهینه‌سازی لحاظ شود"></label>`;}
 let requested=[],lastResult=null,selected={},quantities={},plans=new Map(),activeItem=null,activeUnit='',visibleCount=60,activeChoices=[],choiceReviewKeys=new Set(),expiryTimer=null;
 let alternateSelected={},alternateQuantities={};
 function switchMode(next){if((proposalMode==='unit')!==(next==='unit')){[selected,alternateSelected]=[alternateSelected,selected];[quantities,alternateQuantities]=[alternateQuantities,quantities];}proposalMode=next;if(next!=='unit')basketMode=next;}
 function clearItemChoice(id){delete selected[id];delete quantities[id];delete alternateSelected[id];delete alternateQuantities[id];}
 let historyEstimate=null,historyReference=null,previousSearchView=null;
 window.CartwiseHistoryReferences=()=>{try{const r=historyReference;if(!r||window.CartwiseHistoryEstimate?.()==null||r.generation!==calculation||r.context!==context()||r.items!==JSON.stringify(currentItems())||$('item-form').elements.name.value.trim()||[...$('items').querySelectorAll('[data-quantity]')].some(e=>Number(e.value)!==state.items.find(i=>i.id===e.dataset.quantity)?.quantity)||Date.now()-r.time<0||Date.now()>=r.expires)return [];return r.references.map(ref=>({...ref}));}catch{return [];}};
 window.CartwiseHistoryEstimateSnapshot=()=>{try{const e=historyEstimate,now=Date.now();if(busy||provisional||!e||e.generation!==calculation||e.context!==context()||!Number.isFinite(e.time)||now<e.time||now>=e.expires||e.items!==JSON.stringify(currentItems())||$('item-form').elements.name.value.trim()||[...$('items').querySelectorAll('[data-quantity]')].some(input=>Number(input.value)!==state.items.find(i=>i.id===input.dataset.quantity)?.quantity))return null;return {value:e.value,generation:e.generation,time:e.time};}catch{return null;}};
 window.CartwiseHistoryEstimate=()=>window.CartwiseHistoryEstimateSnapshot()?.value??null;
 const sheet=document.createElement('dialog');sheet.className='choice-sheet';sheet.id='choice-dialog';sheet.setAttribute('aria-label','تغییر انتخاب کالا');document.body.appendChild(sheet);
  // Apply inclusion edits together on close. Keep the current worker and
  // its incumbent intact while the user is still editing the options.
  let choiceDirty=false;
  function queueChoiceCalculation(){
   if(proposalMode==='unit'){calculate(false);return;}
   choiceDirty=true;historyEstimate=null;historyReference=null;
   const note=sheet.querySelector('[data-pending-choice]');if(note)note.hidden=false;
  }
  sheet.addEventListener('close',()=>{if(choiceDirty&&!sheet.open){choiceDirty=false;if(lastResult)calculate(false);}});
 const resetPolicy=$('manual-selection-policy'),policyKey='cartwise-manual-policy';
 function policy(){const value=localStorage.getItem(policyKey);return ['keep','reset'].includes(value)?value:'ask';}
 resetPolicy.value=policy();resetPolicy.onchange=()=>localStorage.setItem(policyKey,resetPolicy.value);
 const resetDialog=document.createElement('dialog');resetDialog.id='manual-reset-dialog';resetDialog.className='reset-dialog';resetDialog.setAttribute('aria-labelledby','manual-reset-title');
 resetDialog.innerHTML='<form method="dialog"><h3 id="manual-reset-title">انتخاب‌های دستی چه شوند؟</h3><p>کالاها و تعداد بسته‌هایی که خودتان تغییر داده‌اید، حفظ شوند یا برنامه دوباره آن‌ها را انتخاب کند؟</p><label class="checkbox"><input id="remember-manual-policy" type="checkbox">دوباره نپرس</label><div class="reset-actions"><button class="primary" value="reset">بازنشانی و بهینه‌سازی</button><button class="secondary" value="keep">حفظ انتخاب‌های من</button><button class="quiet" value="cancel">انصراف</button></div></form>';document.body.appendChild(resetDialog);
 function chooseOptimization(action){
  if(resetDialog.open)return;
  function apply(value){if(value==='cancel')return;if(value==='reset'){selected={};quantities={};}action();calculate();}
  if(!Object.keys(selected).length&&!Object.keys(quantities).length||policy()!=='ask'){apply(policy());return;}
  resetDialog.returnValue='cancel';resetDialog.querySelector('input').checked=false;
  function complete(value){if(['keep','reset'].includes(value)&&resetDialog.querySelector('input').checked){localStorage.setItem(policyKey,value);resetPolicy.value=value;}resetDialog.close();apply(value);}
  resetDialog.querySelector('form').onsubmit=e=>{e.preventDefault();complete(e.submitter?.value||'cancel');};
  resetDialog.oncancel=e=>{e.preventDefault();complete('cancel');};resetDialog.showModal();
 }
 const searchModePicker=$('catalogue-search-mode'),searchModeKey='cartwise.catalogue-search-mode.v1';
 let searchMode='adaptive';try{if(localStorage.getItem(searchModeKey)==='exhaustive')searchMode='exhaustive';}catch{}
 searchModePicker.value=searchMode;
 searchModePicker.addEventListener('change',()=>{
  if(busy){searchModePicker.value=searchMode;return;}
  searchMode=searchModePicker.value==='exhaustive'?'exhaustive':'adaptive';
  searchModePicker.value=searchMode;try{localStorage.setItem(searchModeKey,searchMode);}catch{}
  session.clearInterrupted();
 });
 function currentItems(){return state.items.map(i=>{const department=CartwiseTypes.item(i);if(!CartwiseAuto.normalize(i.name))throw Error('نام کالا را وارد کنید.');return {id:i.id,name:i.name,quantity:i.quantity,query:cmp.query(i.name)||i.name,department,search_mode:searchMode};});}
 function delivery(){try{return JSON.parse(window.CartwiseRetailer.savedDelivery()||'{}');}catch{return {};}}
 function context(d=delivery()){const xy=String(d.coordinates||'').split('|');return JSON.stringify([d.shipment_type||'',xy.length===2&&xy.every(x=>x.trim()&&Number.isFinite(Number(x)))?xy.map(Number):d.location||'']);}
 function invalidateContext(){syncProductExclusions();if(!lastResult||context(lastResult)===context())return false;calculation++;resumeView=null;if(interruptedUntil)resetPreview();lastResult=null;selected={};quantities={};alternateSelected={};alternateQuantities={};plans.clear();purchaseIdentity='';purchaseMarks.clear();if(sheet.open)sheet.close();$('results').innerHTML='<p class="card">موقعیت یا روش ارسال تغییر کرد؛ برای این آدرس دوباره جست‌وجو کنید.</p>';updateListStatus();return true;}
 window.addEventListener('cartwise:live',invalidateContext);
 window.addEventListener('cartwise:item-removed',event=>{
  const id=event.detail?.id;if(!id)return;
  clearItemChoice(id);excludedProducts.delete(id);forceSearchIds.delete(id);
  calculation++;if(sheet.open)sheet.close();
 });
 window.addEventListener('cartwise:item-renamed',event=>{
  const id=event.detail?.id,name=String(event.detail?.name||'').trim(),item=state.items.find(row=>row.id===id);
  if(!item||!name)return;
  const normalized=CartwiseAuto.normalize(name);
  const duplicate=state.items.some(row=>row.id!==id&&CartwiseAuto.normalize(row.name)===normalized);
  if(duplicate)forceSearchIds.delete(id);else forceSearchIds.add(id);
  clearItemChoice(id);excludedProducts.delete(id);
  calculation++;if(sheet.open)sheet.close();
 });
 function missingIds(){return lastResult&&context(lastResult)===context()?currentItems().filter(i=>lastResult.items.find(r=>r.id===i.id)?.retryable===true||!plans.get(i.id)&&!cmp.plan(i,rows(i,true),selected[i.id]||'',true,quantities[i.id]??null)).map(i=>i.id):[];}
 function resetPreview(){session.clearInterrupted();previewEpoch++;clearTimeout(previewTimer);clearTimeout(expiryTimer);clearTimeout(interruptedTimer);interruptedUntil=0;interruptedTimer=null;previewTimer=null;previewPending=null;latestPreview=null;previewRunning=false;provisional=false;}
 function previousSearchNote(text){
  const results=$('results');results.querySelectorAll('.previous-search-note').forEach(note=>note.remove());
  if(!text)return;
  const note=document.createElement('p');note.className='card hint previous-search-note';note.textContent=text;results.prepend(note);
 }
 function start(all,missingOnly=false,resume=false){if(busy)return;document.getElementById('search-recovery')?.remove();try{commitShoppingDraft();const priorItems=JSON.stringify(requested);requested=currentItems();if(!requested.length)throw Error('ابتدا لیست خرید را وارد کنید.');const d=delivery();previousSearchView=lastResult&&context(lastResult)===context(d)&&JSON.stringify(requested)===priorItems&&$('results').querySelector('.product-result')?{result:lastResult,preview:latestPreview,interruptedUntil,items:JSON.stringify(requested)}:null;const previousResume=!!resumeView,retry=missingOnly?missingIds():[],resumePlan=resume?session.resumePlan(requested,d,forceSearchIds):null;calculation++;resetPreview();purchaseIdentity='';purchaseMarks.clear();resumeView=resumePlan?.reused.length?{plan:resumePlan,payload:null}:null;syncProductExclusions();jobContext=context(d);jobItems=resumeView?resumePlan.pending:session.pending(requested,jobContext,all||previousResume||resume,[...forceSearchIds,...retry]);const preferred=window.CartwisePendingUX?.preferences?.();if(all||!lastResult){const mode=preferred?.mode||'unlimited';if(['unit','unlimited','single','two','three'].includes(mode))switchMode(mode==='unlimited'?'best':mode);paymentMode=preferred?.payment==='cash'?'cash':'installments';}if(!jobItems.length){lastResult=resumeView?session.resumeResult(resumePlan,requested,d,null,forceSearchIds):session.result(requested,d,forceSearchIds);calculate();message('از نتایج معتبر قبلی استفاده شد؛ جست‌وجوی تکراری لازم نبود.');return;}checkpointSubmitted=jobItems.map(i=>({...i}));activeJobId=null;lastAttempt={all,missingOnly};if(all){selected={};quantities={};alternateSelected={};alternateQuantities={};}for(const key of new Set([...Object.keys(selected),...Object.keys(alternateSelected)]))if(!requested.some(i=>i.id===key))clearItemChoice(key);busy=true;searchModePicker.disabled=true;window.CartwisePendingUX?.searchStarted?.();provisional=true;lastResult=null;if(!previousSearchView){plans.clear();$('results').innerHTML='<p class="card">نتایج موقت به محض یافتن کالاها نمایش داده می‌شوند.</p>';}else previousSearchNote('نتیجهٔ جست‌وجوی قبلی؛ جست‌وجوی تازه ادامه دارد.');if(sheet.open)sheet.close();button.disabled=true;incremental.disabled=true;$('retry-missing')?.setAttribute('disabled','');button.textContent='در حال جست‌وجو…';if(window.CartwiseRetailer?.cancelAutomaticSearch)window.CartwiseSearchProgress?.nativeStatus({running:true,percent:2,completed:0,total:jobItems.length,products:0,stores:0,active_workers:0,tasks:[],detail:'بررسی موقعیت سوپرمارکت دیجی‌کالا'});updateListStatus();const reused=requested.length-jobItems.length;if(reused>0)message('استفاده از نتایج قبلی برای '+fa(reused)+' قلم.');else message('');if(window.CartwiseRetailer.findAutomaticallyWithFees)window.CartwiseRetailer.findAutomaticallyWithFees(JSON.stringify(jobItems),JSON.stringify(session.feeCache(d)));else window.CartwiseRetailer.findAutomatically(JSON.stringify(jobItems));}catch(e){const started=busy;if(started){finish(false,true);showSearchFailure(e);}else message(e.message,true);}}
 button.onclick=()=>start(true);incremental.onclick=()=>start(false);
 function finish(completed=false,preservePreview=false){if(!completed&&!preservePreview)resumeView=null;if(activeJobId)retiredJobId=activeJobId;activeJobId=null;checkpointSubmitted=null;if(!preservePreview)resetPreview();else{previewEpoch++;clearTimeout(previewTimer);previewTimer=null;previewPending=null;previewRunning=false;}busy=false;searchModePicker.disabled=false;window.CartwisePendingUX?.searchFinished?.();updateListStatus();button.disabled=false;incremental.disabled=false;button.textContent='جست‌وجوی کل لیست';$('retry-missing')?.removeAttribute('disabled');window.CartwiseSearchProgress?.finish(completed);}
 window.addEventListener('cartwise:auto-progress',e=>{if(e.detail?.search_job_id&&e.detail.search_job_id===retiredJobId)return;if(!busy){calculation++;resetPreview();provisional=true;lastResult=null;plans.clear();$('results').innerHTML='<p class="card">نتایج موقت به محض یافتن کالاها نمایش داده می‌شوند.</p>';window.CartwisePendingUX?.searchStarted?.();}busy=true;searchModePicker.disabled=true;button.disabled=true;incremental.disabled=true;$('retry-missing')?.setAttribute('disabled','');button.textContent='در حال جست‌وجو…';updateListStatus();});
 function discardPreview(){if(provisional){calculation++;lastResult=null;plans.clear();if(sheet.open)sheet.close();$('results').innerHTML='<p class="card">جست‌وجو کامل نشد. برای دریافت نتایج تازه دوباره جست‌وجو کنید.</p>';}}
 // A failed job retains its diagnostic and offers an explicit, user-triggered recovery.
 // Classify only known diagnostics; unknown retailer errors remain unclassified.
 function showSearchFailure(error){
  const detail=String(error?.message||error||'ارتباط با برنامه کامل نشد.');
  const status=$('results').querySelector('.basket-summary > [role="status"]');if(status&&!busy)status.textContent='نتیجه موقت · جست‌وجو متوقف شد. برای تکمیل بررسی دوباره جست‌وجو کنید.';
  const kind=CartwiseSearchSession.failureKind(detail),addressError=kind==='address',listChanged=kind==='list';
  const hints={version:'پس از اجرای نسخهٔ هماهنگ، دوباره جست‌وجو کنید.',address:'نشانی و روش ارسال را بررسی کنید؛ سپس جست‌وجو را دوباره شروع کنید.',list:'لیست فعلی را بررسی کنید؛ سپس دوباره جست‌وجو کنید.',challenge:'تأیید انسانی را فقط در مرورگر رسمی فروشگاه انجام دهید. برنامه این بررسی را دور نمی‌زند.',setup:'پیش‌نیازهای اتصال دسکتاپ را مطابق پیام نصب کنید؛ سپس دوباره تلاش کنید.',timeout:'پاسخ فروشگاه در زمان مجاز دریافت نشد؛ اتصال را بررسی کنید و دوباره تلاش کنید.',busy:'اجازه دهید عملیات قبلی پایان یابد یا آن را متوقف کنید؛ سپس دوباره تلاش کنید.',incomplete:'نتیجه معتبر کامل دریافت نشد؛ برای دریافت نتیجه تازه دوباره جست‌وجو کنید.',closed:'مرورگر یا نشست جست‌وجو بسته شده است؛ دوباره شروع کنید.',connection:'اتصال و دسترسی به فروشگاه را بررسی کنید؛ سپس دوباره تلاش کنید.'};
  const panel=document.createElement('section');panel.className='card';panel.id='search-recovery';panel.dataset.errorKind=kind;
  const heading=document.createElement('h3');heading.textContent='جست‌وجو کامل نشد';panel.append(heading);
  const diagnostic=document.createElement('p');diagnostic.setAttribute('role','alert');diagnostic.textContent=detail;panel.append(diagnostic);
  const hint=document.createElement('p');hint.className='hint';hint.textContent=hints[kind]||'پس از برطرف شدن مشکل، می‌توانید جست‌وجو را دوباره انجام دهید.';panel.append(hint);
  const action=document.createElement('button');action.type='button';action.className='secondary';action.id='search-recovery-action';
  action.textContent=addressError?'تغییر نشانی':listChanged?'بازگشت به لیست خرید':'تلاش دوباره برای جست‌وجو';
  action.onclick=()=>{if(busy)return;if(addressError){$('live-location-button').click();return;}if(listChanged){showTab('list');return;}start(lastAttempt.all,lastAttempt.missingOnly);};panel.append(action);
  document.getElementById('search-recovery')?.remove();$('results').before(panel);message(detail,true);
 }
 // A stopped scan is reviewable, but must never become a completed catalogue cache.
 function expireInterrupted(){
  if(!interruptedUntil||Date.now()<interruptedUntil)return false;
  stopCalculation(false);calculation++;lastResult=null;plans.clear();if(sheet.open)sheet.close();resetPreview();
  $('results').querySelectorAll('button,select,input').forEach(e=>e.disabled=true);
  const notice=document.createElement('p');notice.className='card hint';notice.setAttribute('role','status');notice.textContent='اعتبار قیمت‌های این نتیجه گذشته است؛ برای محاسبه و خرید دوباره جست‌وجو کنید.';$('results').prepend(notice);updateListStatus();return true;
 }
 function appendResumeButton(){if(interruptedUntil&&!busy&&session.interruptedCandidates(requested,delivery(),forceSearchIds).length){const b=document.createElement('button');b.type='button';b.id='resume-search';b.className='secondary';b.textContent='ادامه جست‌وجو';b.onclick=()=>start(false,false,true);$('results').querySelector('.basket-summary').append(b);}}
 window.addEventListener('cartwise:auto-cancelled',e=>{
  if(!busy||(e.detail?.search_job_id&&!acceptsJobPayload(e.detail)))return;
  const stoppedBaskets=stopCalculation(false);
  calculation++;
  const snapshot=latestPreview,d=delivery(),now=Date.now(),observed=Date.parse(snapshot?.captured_at),submitted=checkpointSubmitted,token=activeJobId;
  const deadline=Math.min(now,Number.isFinite(observed)?observed:now,...[...session.entries.values()].filter(e=>e.time>now-900000).map(e=>e.time))+900000;
  const retain=provisional&&snapshot&&lastResult&&context(lastResult)===context(d)&&deadline>now&&lastResult.items.some(r=>r.products.length);
  if(!retain&&previousSearchView&&previousSearchView.items===JSON.stringify(currentItems())&&context(previousSearchView.result)===context(d)){
   const previous=previousSearchView;finish(false,true);lastResult=previous.result;latestPreview=previous.preview;interruptedUntil=previous.interruptedUntil;provisional=true;previousSearchView=null;
   previousSearchNote('نتیجهٔ جست‌وجوی قبلی؛ جست‌وجوی تازه متوقف شد.');
  }
  else if(!retain){discardPreview();finish();}
  else{
   finish();provisional=true;latestPreview=snapshot;interruptedUntil=deadline;
   requested=currentItems();lastResult=session.preview(requested,d,jobItems,snapshot,forceSearchIds);
   // Stage only a cancelled, independently identified job. Never promote preview rows.
   if(submitted&&token)session.stageInterrupted(requested,d,submitted,snapshot,token,forceSearchIds,now);
   interruptedTimer=setTimeout(expireInterrupted,Math.max(1,deadline-Date.now()));
   if(stoppedBaskets)paintBaskets({...stoppedBaskets,searching:true},false,calculation);
   else{$('results').innerHTML='<section class="basket-summary card"><h3>بررسی کامل نشده</h3></section>';appendResumeButton();}
  }
  message('جست‌وجو متوقف شد.');
 });
 async function refreshPreview(){
  previewTimer=null;if(!busy||!previewPending||previewRunning)return;
  const epoch=previewEpoch,p=previewPending;previewPending=null;previewRunning=true;
  try{
   if(!acceptsJobPayload(p)||!p||p.source!=='digikala-automatic'||!p.location||!['scheduled','on_demand'].includes(p.shipment_type))return;
   const current=currentItems(),d={...delivery(),location:p.location,shipment_type:p.shipment_type,coordinates:p.coordinates||delivery().coordinates||''};
   if(context(d)!==context())return;
   const pending=Array.isArray(p.requested_items)?p.requested_items:jobItems;
   if(!pending.length||pending.some(i=>!i||typeof i.id!=='string'||typeof i.query!=='string'))return;
   if(!Array.isArray(p.items)||p.items.length!==pending.length||new Set(p.items.map(x=>x.id)).size!==pending.length||pending.some(i=>!p.items.some(x=>x.id===i.id))||p.items.some(x=>!Array.isArray(x.products)||x.products.length>1000))return;
   jobItems=pending;jobContext=context(d);requested=current;provisional=true;
   previousSearchView=null;latestPreview=p;if(resumeView){resumeView.payload=p;lastResult=session.resumeResult(resumeView.plan,requested,d,p,forceSearchIds);}else lastResult=session.preview(requested,d,jobItems,p,forceSearchIds);calculate(false).catch(()=>{if(epoch===previewEpoch)message('نمایش نتایج موقت کامل نشد.',true);});
  }catch(e){if(epoch===previewEpoch)message('نمایش نتایج موقت کامل نشد.',true);}
  finally{if(epoch===previewEpoch){previewRunning=false;if(previewPending&&busy)previewTimer=setTimeout(refreshPreview,400);}}
 }
 window.addEventListener('cartwise:auto-preview',e=>{if(!busy||!acceptsJobPayload(e.detail))return;previewPending=e.detail;if(!previewRunning&&!previewTimer)previewTimer=setTimeout(refreshPreview,200);});
 window.addEventListener('cartwise:auto-results',e=>{let p;try{p=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;}catch{}if((p?.search_job_id||activeJobId&&!p?.error)&&!acceptsJobPayload(p))return;let accepted=false;try{if(p?.error)throw Error(p.error);if(Array.isArray(p?.requested_items)){const current=new Map(currentItems().map(i=>[i.id,i]));jobItems=p.requested_items.filter(i=>i&&typeof i.id==='string'&&typeof i.name==='string'&&typeof i.query==='string');if(jobItems.length!==p.requested_items.length||!jobItems.some(i=>current.get(i.id)?.name===i.name))throw Error('لیست خرید تغییر کرده است؛ دوباره جست‌وجو کنید.');}if(!p||p.source!=='digikala-automatic'||!p.location?.trim()||!['scheduled','on_demand'].includes(p.shipment_type)||!Array.isArray(p.items)||p.items.length!==jobItems.length||p.items.some(x=>!Array.isArray(x.products)||x.products.length>1000)||new Set(p.items.map(x=>x.id)).size!==jobItems.length||jobItems.some(i=>!p.items.some(x=>x.id===i.id)))throw Error('نتایج فروشگاه ناقص است. دوباره تلاش کنید.');const d={...delivery(),location:p.location,shipment_type:p.shipment_type,coordinates:p.coordinates||delivery().coordinates||''};if(delivery().location&&context(d)!==context())throw Error('موقعیت تحویل تغییر کرد؛ دوباره جست‌وجو کنید.');if(resumeView&&!session.matchesResumePayload(resumeView.plan,p))throw Error('لیست خرید تغییر کرده است؛ دوباره جست‌وجو کنید.');resetPreview();if(resumeView){session.merge([],p,context(d));resumeView.payload={...p,checkout_quotes:[]};}else session.merge(jobItems,p,context(d));for(const item of jobItems)if(currentItems().some(i=>i.id===item.id&&i.name===item.name&&i.query===item.query&&i.department===item.department))forceSearchIds.delete(item.id);requested=currentItems();lastResult=resumeView?session.resumeResult(resumeView.plan,requested,d,resumeView.payload,forceSearchIds):session.result(requested,d,forceSearchIds);window.CartwiseLive?.rememberAutomatic(lastResult);accepted=true;}catch(e){let restoredPrevious=false;if(!lastResult&&previousSearchView&&previousSearchView.items===JSON.stringify(currentItems())&&context(previousSearchView.result)===context()){lastResult=previousSearchView.result;latestPreview=previousSearchView.preview;interruptedUntil=previousSearchView.interruptedUntil;provisional=true;previousSearchView=null;restoredPrevious=true;previousSearchNote('نتیجهٔ جست‌وجوی قبلی؛ جست‌وجوی تازه کامل نشد.');}const snapshot=latestPreview,d=delivery(),submitted=checkpointSubmitted,token=activeJobId,now=Date.now();if(busy&&provisional&&lastResult&&snapshot&&context(lastResult)===context(d)){const observed=Date.parse(snapshot.captured_at);interruptedUntil=Math.min(now,Number.isFinite(observed)?observed:now)+900000;if(!restoredPrevious&&submitted&&token)session.stageInterrupted(requested,d,submitted,snapshot,token,forceSearchIds,now);finish(false,true);clearTimeout(interruptedTimer);interruptedTimer=setTimeout(expireInterrupted,Math.max(1,interruptedUntil-Date.now()));}else if(busy)finish(false,true);stopCalculation(false);calculation++;showSearchFailure(e);}finally{if(busy)finish(accepted);}if(accepted&&requested.length){previousSearchNote(null);calculate();}});
 window.CartwiseAcceptSearchResult=payload=>{window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:payload}));return true;};
 const originalSave=save;save=function(){const prior=new Map(requested.map(i=>[i.id,i])),current=currentItems();for(const [id,entry] of excludedProducts)if(!current.some(i=>i.id===id&&exclusionIdentity(i)===entry.identity))excludedProducts.delete(id);for(const i of current){const old=prior.get(i.id);if(old&&(old.query!==i.query||old.department!==i.department)){clearItemChoice(i.id);}else if(old&&old.quantity!==i.quantity){delete quantities[i.id];delete alternateQuantities[i.id];}}originalSave();invalidateContext();if(lastResult&&resumeView){requested=currentItems();if(requested.length)calculate(false);else{resumeView=null;lastResult=null;}return;}if(lastResult&&provisional&&latestPreview){requested=currentItems();if(interruptedUntil&&!requested.length){discardPreview();resetPreview();return;}lastResult=session.preview(requested,delivery(),jobItems,latestPreview,forceSearchIds);if(requested.length)calculate(false);}else if(lastResult&&!busy){requested=currentItems();lastResult=session.result(requested,delivery(),forceSearchIds);if(requested.length)calculate(false);}};
 window.addEventListener('cartwise:checkout',e=>{try{const x=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;if(!lastResult||x.location!==lastResult.location||x.shipment_type!==lastResult.shipment_type)throw Error('آدرس یا روش ارسال سبد با نتیجه فعلی یکسان نیست.');const quote=CartwiseCheckout.identifyCartMerchants(x.checkout,requested.flatMap(i=>rows(i,true,true)));const learned=CartwiseCheckout.fixedFeeQuotes([quote]);session.rememberCheckout(quote);lastResult.checkout_quotes=[...session.quotes];calculate();message(learned.length?'هزینه ثابت فروشگاه ثبت شد.':'هزینه ثابت با شناسه فروشگاه تطبیق داده نشد؛ جزئیات پرداخت و اقلام را باز کنید.',!learned.length);}catch(e){message(e.message,true);}});
 function rows(i,all=false,includeExcluded=false){const entry=productPreference(i);const products=(lastResult.items.find(r=>r.id===i.id)?.products||[]).filter(p=>CartwiseTypes.eligible(i,p)).map(p=>({...p,store_type:CartwiseTypes.store(p,CartwiseTypes.item(i)),name_approved:false})).filter(p=>all||!excludedStores.has(CartwiseTypes.key(p)));if(includeExcluded)return products;const exact=new Set(cmp.options(i,products).map(p=>p.key));return products.filter(p=>{const key=cmp.key(p);return !entry?.keys.has(key)&&(exact.has(key)||entry?.approved.has(key));}).map(p=>({...p,name_approved:entry?.approved.has(cmp.key(p))===true}));}
 function image(p){const url=p.image_url?'/assets/product-image?u='+encodeURIComponent(p.image_url):'';return `<span class="product-photo ${url?'':'no-image'}"><span class="image-fallback" aria-label="تصویر در دسترس نیست">▧<small>تصویر در دسترس نیست</small></span>${url?`<img src="${escapeHTML(url)}" alt="${escapeHTML(p.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</span>`;}
 function moneyLine(p){const t=CartwisePricing.tiers(p),current=t.amazing??t.base;return `<span class="offer-prices"><strong>${money(current)} <small>تومان / بسته${t.amazing!==null?' · شگفت‌انگیز':''}</small></strong>${p.amazing?`<span class="normal-price">پس از سهمیه${p.post_amazing_source==='catalogue-components'?' (محاسبه از اجزای تخفیف)':''}: ${t.base_verified?money(t.base)+' تومان · '+(t.base<p.regular_price?'تخفیف‌دار':'عادی'):'قیمت خوانده نشد؛ مبلغ بعدی برآوردی است'}</span>`:''}${p.regular_verified===false?'<span class="normal-price">قیمت عادی در صفحه خوانده نشد</span>':p.promo_price!==null?`<span class="normal-price">قیمت عادی: <del>${money(p.regular_price)}</del> تومان</span>`:'<span class="normal-price">قیمت عادی؛ بدون تخفیف خوانده‌شده</span>'}</span>`;}

 function badge(p){const t=CartwisePricing.tiers(p);return t.expired?'<span class="deal-badge">زمان شگفت‌انگیز تمام شده</span>':t.amazing!==null?'<span class="deal-badge amazing">شگفت‌انگیز</span>':t.base<p.regular_price?'<span class="deal-badge">تخفیف‌دار</span>':'';}

 function conversionSuffix(...sizes){const label=cmp.conversionLabel(...sizes);return label?' ('+label+')':'';}
 function sizeText(size){if(size.original&&cmp.conversionLabel(size))return sizeText(size.original)+' · '+fa(Number((size.value/1000).toFixed(3)))+' '+labels[size.unit]+conversionSuffix(size);if(!size.value)return 'اندازه بسته نامشخص';if(size.unit==='sheet')return fa(size.value)+' برگ دولای معادل در کل بسته';return size.unit==='count'?fa(size.value)+' عدد در بسته':fa(size.value/1000)+' '+labels[size.unit]+' در بسته';}

 function unitText(p){return p.unit_price===null?'قیمت واحد قابل محاسبه نیست':`${money(p.unit_price)} تومان / ${labels[p.size.unit]}${conversionSuffix(p.size)}`;}
 function recommendationReason(item,picked,selectedChoice){
  if(selectedChoice)return 'انتخاب دستی شما در محاسبه حفظ شده است.';
  if(picked?.price_unknown)return 'قیمت بعد از تخفیف ویژه هنوز تأیید نشده است.';
  if(proposalMode==='unit')return 'کمترین قیمت واحد';
  if(picked?.parts)return 'برای تأمین مقدار درخواستی، چند کالا با قیمت واحد قابل مقایسه ترکیب شده‌اند.';
  if(picked?.effective_unit_price!==null&&picked?.effective_unit_price!==undefined)return 'قیمت واحد در ترکیب فروشگاه‌ها';
  return 'اطلاعات قابل خواندن فروشگاه مبنای پیشنهاد است.';
 }
 function store(p){return (p.store_name?'<bdi data-no-translate>'+escapeHTML(p.store_name)+'</bdi>':'نام فروشگاه در صفحه خوانده نشد')+' · '+(CartwiseTypes.labels[CartwiseTypes.store(p)]||'نوع نامشخص')+(['catalogue','page'].includes(p.type_source)?'':' (نوع پیشنهادی)');}
 function copyButton(title){return `<button type="button" class="secondary copy-product-name" data-copy-product-name="${escapeHTML(title)}" aria-label="کپی نام کالا" title="کپی نام کالا">کپی نام کالا</button>`;}
 async function copyProductName(button){
   const title=button.dataset.copyProductName;
   if(!title)return;
   let copied=false;
   try{
     if(typeof window.CartwiseRetailer?.copyProductName==='function')copied=window.CartwiseRetailer.copyProductName(title)===true;
     else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(title);copied=true;}
   }catch{}
   button.textContent=copied?'نام کالا کپی شد':'کپی نام کالا ناموفق بود';
   button.setAttribute('aria-live','polite');
   clearTimeout(button.copyReset);
   button.copyReset=setTimeout(()=>{button.textContent='کپی نام کالا';},2500);
 }
 document.addEventListener('click',event=>{const button=event.target.closest?.('[data-copy-product-name]');if(button)copyProductName(button);});
 function prepareImages(container){container.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;img.parentElement.classList.add('no-image');},{once:true}));}
 function refreshChoiceData(item){activeItem=item;const data=rows(item,proposalMode==='unit',true),exact=new Set(cmp.options(item,data).map(p=>p.key)),all=cmp.options(item,data,'all');choiceReviewKeys=new Set(all.filter(p=>!exact.has(p.key)).map(p=>p.key));activeChoices=all.map(p=>({...p,name_matches:exact.has(p.key),hard_mismatch:CartwiseAuto.hardMismatch(item.name,p.title),manual_compatible:!CartwiseAuto.hardMismatch(item.name,p.title)&&!!cmp.purchase(item,p,null,true),excess:!cmp.purchase(item,p),search_text:CartwiseAuto.normalize(p.title+' '+p.store_name)})).sort((a,b)=>(a.unit_price??Infinity)-(b.unit_price??Infinity)||(a.promo_price??a.regular_price)-(b.promo_price??b.regular_price)||a.key.localeCompare(b.key));}
 function openChoices(item){visibleCount=60;refreshChoiceData(item);activeUnit=cmp.group(item,activeChoices);sheet.innerHTML=`<header class="choice-header"><div><small>گزینه‌های قابل بررسی</small><h3>${escapeHTML(item.name)}</h3></div><button type="button" class="icon-button" data-close-choice aria-label="بستن گزینه‌ها">×</button></header><div class="choice-search">${plans.get(item.id)?.parts?'<p class="hint">انتخاب یک کالا در این بخش، آن را جایگزین کل ترکیب می‌کند.</p>':''}<input type="search" placeholder="جست‌وجوی برند یا فروشگاه" aria-label="جست‌وجوی گزینه‌ها" id="choice-query"><details class="choice-advanced"><summary>مرتب‌سازی و فیلتر</summary><div class="choice-filter-grid"><label>ترتیب نمایش<select id="choice-sort"><option value="unit">قیمت واحد</option><option value="package">قیمت فعلی بسته</option><option value="discount">درصد تخفیف تأییدشده</option><option value="size">اندازه بسته</option></select></label><label>فروشگاه<select id="choice-store"><option value="">همه فروشگاه‌ها</option></select></label><label>حداکثر قیمت بسته (تومان)<input id="choice-max-price" type="number" min="0" step="1" inputmode="numeric"></label><label class="checkbox"><input type="checkbox" id="choice-promo">فقط کالاهای تخفیف‌دار</label></div><p class="hint">فیلتر فقط نمایش گزینه‌ها را تغییر می‌دهد.</p></details><div class="choice-select-all"><button type="button" class="secondary" id="choice-select-all">انتخاب همه</button><span id="choice-included-count" role="status"></span></div><p class="hint" data-pending-choice role="status" hidden>تغییرات پس از بستن گزینه‌ها یک‌بار محاسبه می‌شوند.</p></div><div id="choice-list" class="choice-list"></div><footer class="choice-foot" id="choice-count"></footer>`;sheet.querySelector('[data-close-choice]').onclick=()=>sheet.close();for(const selector of ['#choice-query','#choice-sort','#choice-store','#choice-max-price','#choice-promo'])sheet.querySelector(selector).oninput=()=>{visibleCount=60;paintChoices();};sheet.querySelector('#choice-select-all').onclick=()=>{const scroll=sheet.querySelector('#choice-list'),top=scroll.scrollTop;let changed=false;for(const p of activeChoices)if(p.manual_compatible&&!p.hard_mismatch&&setProductIncluded(activeItem,p.key,true))changed=true;paintChoices();scroll.scrollTop=top;if(changed)queueChoiceCalculation();};paintChoices();if(!sheet.open)sheet.showModal();}
 function packagePrice(p){const t=CartwisePricing.tiers(p);return t.amazing??t.base;}
 function verifiedDiscount(p){const current=packagePrice(p);return p.regular_verified!==false&&Number.isFinite(p.regular_price)&&p.regular_price>0&&Number.isFinite(current)&&current<p.regular_price?(p.regular_price-current)/p.regular_price:null;}
 function displayChoices(all,term){
  const storeSelect=sheet.querySelector('#choice-store'),old=storeSelect.value;
  const stores=new Map(all.filter(p=>p.store_name).map(p=>[CartwiseTypes.key(p),p.store_name]));
  // Retain a selected store during live updates even when its options disappear.
  if(old&&!stores.has(old))stores.set(old,storeSelect.selectedOptions[0]?.textContent||old);
  const options='<option value="">همه فروشگاه‌ها</option>'+[...stores].map(([key,name])=>'<option value="'+escapeHTML(key)+'" data-no-translate>'+escapeHTML(name)+'</option>').join('');
  if(storeSelect.dataset.options!==options){storeSelect.innerHTML=options;storeSelect.dataset.options=options;storeSelect.value=old;}
  const raw=sheet.querySelector('#choice-max-price').value,limit=raw===''?Infinity:Number(raw)*10,promo=sheet.querySelector('#choice-promo').checked,sort=sheet.querySelector('#choice-sort').value;
  const list=all.filter(p=>(!term||p.search_text.includes(term))&&(!old||CartwiseTypes.key(p)===old)&&(!promo||verifiedDiscount(p)!==null)&&(limit===Infinity||Number.isFinite(packagePrice(p))&&packagePrice(p)<=limit));
  const metric=p=>sort==='package'?packagePrice(p):sort==='size'?p.size.value:sort==='discount'?(verifiedDiscount(p)===null?null:-verifiedDiscount(p)):p.unit_price;
  const comparable=p=>p.size.unit===activeUnit&&p.size.value>0&&p.unit_price!==null;
  list.sort((a,b)=>Number(!!b.size.value)-Number(!!a.size.value)||Number(comparable(b))-Number(comparable(a))||(comparable(a)&&comparable(b)||['package','discount'].includes(sort)?(metric(a)??Infinity)-(metric(b)??Infinity):packagePrice(a)-packagePrice(b))||a.key.localeCompare(b.key));
  return list;
 }
 function paintChoices(){if(!activeItem)return;const all=activeChoices,reviewKeys=choiceReviewKeys;activeUnit=cmp.group(activeItem,all);const term=CartwiseAuto.normalize(sheet.querySelector('#choice-query').value);const list=displayChoices(all,term);const eligible=all.filter(p=>p.manual_compatible&&!p.hard_mismatch),included=eligible.filter(p=>!isExcluded(activeItem,p.key)).length;sheet.querySelector('#choice-select-all').disabled=!eligible.length||included===eligible.length;sheet.querySelector('#choice-included-count').textContent=fa(included)+' / '+fa(eligible.length);const current=new Set((plans.get(activeItem.id)?.parts||[plans.get(activeItem.id)]).filter(Boolean).map(p=>p.product.key));sheet.querySelector('#choice-list').innerHTML=list.slice(0,visibleCount).map((p,index)=>`${!p.size.value&&(index===0||list[index-1].size.value)?'<h4 class="choice-section-heading">اندازه بسته نامشخص</h4>':''}<div class="copyable-offer ${isExcluded(activeItem,p.key)?'offer-excluded':'offer-included'}">${exclusionButton(activeItem,p)}<button type="button" class="offer-option ${current.has(p.key)?'selected':''}" data-choice-id="${escapeHTML(p.key)}" data-review="${reviewKeys.has(p.key)}" aria-pressed="${current.has(p.key)}" ${!p.manual_compatible||isExcluded(activeItem,p.key)?'disabled':''}>${image(p)}<span class="offer-content"><span class="offer-meta"><small>گزینه ${fa(index+1)}</small>${badge(p)}</span><strong class="offer-title">${escapeHTML(p.title)}</strong><span class="store-name">فروشگاه: ${store(p)}</span><span class="pack-size">${sizeText(p.size)}${CartwisePackages.units(p.title)>1?' · '+fa(CartwisePackages.units(p.title))+' '+(p.size.unit==='sheet'?'جعبه':'عدد')+' در پک':''}</span>${moneyLine(p)}<span class="unit-price">${unitText(p)}</span>${p.size.value&&p.size.unit!==activeUnit?'<span class="review-badge">ضریب تبدیل به واحد مقایسه نامشخص</span>':''}${reviewKeys.has(p.key)?'<span class="review-badge">تطبیق پیشنهادی؛ عنوان را بررسی کنید</span>':''}<span class="choice-action">${p.hard_mismatch?'کالای نامرتبط':isExcluded(activeItem,p.key)?'از بهینه‌سازی حذف شده':!p.manual_compatible?'واحد با درخواست شما سازگار نیست':current.has(p.key)?(plans.get(activeItem.id)?.parts?'بخشی از ترکیب فعلی':'✓ انتخاب فعلی'):p.excess?'مقدار بیشتر از درخواست؛ انتخاب دستی':'انتخاب این کالا'}</span></span></button>${copyButton(p.title)}</div>`).join('')||'<p class="empty">گزینه‌ای با این عبارت پیدا نشد.</p>';sheet.querySelector('#choice-count').innerHTML=`<span>${fa(Math.min(visibleCount,list.length))} از ${fa(list.length)} گزینه</span>${visibleCount<list.length?'<button type="button" class="secondary" id="more-choices">نمایش گزینه‌های بیشتر</button>':''}`;sheet.querySelector('#more-choices')?.addEventListener('click',()=>{visibleCount+=60;paintChoices();});sheet.querySelectorAll('[data-choice-id]').forEach(b=>b.onclick=()=>{if(isExcluded(activeItem,b.dataset.choiceId))return;const id=activeItem.id,key=b.dataset.choiceId,changed=selected[id]!==key||quantities[id]!=null;if(changed){selected[id]=key;delete quantities[id];}const apply=changed||choiceDirty;choiceDirty=false;sheet.close();if(apply)calculate();});sheet.querySelectorAll('[data-exclude-product]').forEach(b=>b.onchange=()=>{const list=sheet.querySelector('#choice-list'),top=list.scrollTop,key=b.dataset.excludeProduct;toggleProduct(activeItem,key);paintChoices();list.scrollTop=top;[...list.querySelectorAll('[data-exclude-product]')].find(x=>x.dataset.excludeProduct===key)?.focus({preventScroll:true});queueChoiceCalculation();});prepareImages(sheet);}
  function currentQuotes(){return lastResult?.checkout_quotes||[];}
  function checkoutSection(proposed=[],allowMatch=true){
    const quotes=CartwiseCheckout.clean(currentQuotes()),notices=[...new Set(quotes.flatMap(q=>q.notices))];
    const verified=allowMatch&&paymentMode==='cash'?quotes.filter(q=>!(q.fields.installment_fee?.value>0)).map(q=>CartwiseCheckout.reconcile(q,proposed)).find(q=>q.verified):null;
    if(!verified&&!notices.length)return '';
    return `<section class="card checkout-summary"><h3>قیمت‌ها و هزینه‌ها</h3>${verified?`<p class="auto-total">${money(verified.total)} <small>تومان؛ مبلغ سبد مطابق دیجی‌کالاجت</small></p>`:''}${notices.map(n=>`<p class="checkout-notice">${escapeHTML(n)}</p>`).join('')}</section>`;
  }
 function manualLocked(item){return Object.prototype.hasOwnProperty.call(selected,item.id)||Object.prototype.hasOwnProperty.call(quantities,item.id);}
 function manualUnlock(item){return manualLocked(item)?`<button class="secondary" type="button" data-unlock-item="${escapeHTML(item.id)}">بازگشت به انتخاب خودکار</button>`:'';}
 const storeModes=[['single','۱ فروشگاه'],['two','۲ فروشگاه'],['three','۳ فروشگاه'],['best','بدون محدودیت']];
 function modeControls(){
  return '<div class="choice-units"><button type="button" data-proposal-mode="unit" aria-pressed="'+(proposalMode==='unit')+'">کمترین قیمت واحد</button><button type="button" data-proposal-mode="basket" aria-pressed="'+(proposalMode!=='unit')+'">بهینه‌سازی سبد خرید</button></div>'+(proposalMode==='unit'?'':'<div class="proposal-options"><label class="proposal-limit">حداکثر تعداد فروشگاه<select id="proposal-store-limit">'+storeModes.map(([key,label])=>'<option value="'+key+'" '+(proposalMode===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label class="proposal-limit">روش پرداخت<select id="proposal-payment-mode"><option value="cash" '+(paymentMode==='cash'?'selected':'')+'>پرداخت نقدی</option><option value="installments" '+(paymentMode==='installments'?'selected':'')+'>پرداخت چهارقسطی</option></select></label></div>');
 }
 function wireModes(){
  const target=$('results');
  target.querySelector('[data-proposal-mode=unit]').onclick=()=>{if(proposalMode==='unit')return;basketMode=proposalMode;switchMode('unit');if(sheet.open)sheet.close();calculate(false);};
  target.querySelector('[data-proposal-mode=basket]').onclick=()=>{if(proposalMode!=='unit')return;switchMode(basketMode);const controls=target.querySelector('.choice-units'),options=controls.nextElementSibling;if(options?.matches('.proposal-options'))options.remove();const template=document.createElement('template');template.innerHTML=modeControls();controls.replaceWith(template.content);target.querySelector('[data-unit-mode-note]')?.remove();wireModes();calculate(false);};
  const payment=$('proposal-payment-mode');if(payment)payment.onchange=()=>{const next=payment.value==='installments'?'installments':'cash';if(next===paymentMode)return;paymentMode=next;calculate(false);};
  const limit=$('proposal-store-limit');if(limit)limit.onchange=()=>{const next=limit.value;limit.value=proposalMode;if(next!==proposalMode)chooseOptimization(()=>{proposalMode=next;basketMode=next;});};
 }
 function renderProductCards(){
  return requested.map(item=>{const picked=plans.get(item.id);if(!picked)return `<article class="card auto-result-item unresolved"><h3>${escapeHTML(item.name)}</h3>${manualLocked(item)?'<p class="result-choice-label" data-manual-lock>انتخاب دستی قفل شده</p>':''}<p>${rows(item,proposalMode==='unit',true).length&&!rows(item,proposalMode==='unit').length?'همه گزینه‌های این قلم حذف شده‌اند.':provisional&&!rows(item,true).length?(interruptedUntil?'جست‌وجوی این قلم کامل نشد.':'جست‌وجوی این قلم هنوز ادامه دارد.'):proposalMode!=='unit'&&cmp.plan(item,rows(item),selected[item.id]||'',true,quantities[item.id]??null)?'برای این کالا در محدودیت فروشگاه‌های انتخاب‌شده، سبدی پیدا نشد.':'برای مقایسه قابل اتکا، کالا یا اندازه مناسب پیدا نشد.'}</p><button class="secondary" type="button" data-change-item="${escapeHTML(item.id)}">دیدن و بررسی گزینه‌ها</button>${manualUnlock(item)}</article>`;
   if(picked.parts){const unit=labels[picked.unit],amount=picked.total/(['g','ml'].includes(picked.unit)?1000:1);return `<article class="card auto-result-item product-result mixed-result"><div class="result-item-heading"><div><small>درخواست شما</small><h3>${escapeHTML(item.name)}</h3></div><span class="result-choice-label" ${manualLocked(item)?'data-manual-lock':''}>${manualLocked(item)?'انتخاب دستی قفل شده':'ترکیب چند کالا برای یک درخواست'}</span><p class="recommendation-reason">${recommendationReason(item,picked,selected[item.id])}</p></div><p class="unit-price">${money(picked.effective_unit_price)} تومان / ${unit}${conversionSuffix(...picked.parts.map(part=>part.product.size))}<small>میانگین کل ترکیب برای مقدار خرید شما</small></p><div class="mixed-products">${picked.parts.map(part=>{const p=part.product;return `<div class="mixed-product" data-mixed-product><div class="product-main">${image(p)}<div><div class="offer-meta">${badge(p)}</div><h4 data-no-translate>${escapeHTML(p.title)}</h4>${copyButton(p.title)}<p class="store-name">فروشگاه: ${store(p)}</p><p class="pack-size">${sizeText(p.size)}</p><p class="unit-price">${unitText({...p,unit_price:part.effective_unit_price})}</p></div></div><p data-selected-product>${fa(part.quantity)} بسته — ${money(part.cost)} تومان</p>${p.amazing?'<p class="hint">'+fa(part.amazing_quantity)+' بسته با شگفت‌انگیز · '+fa(part.base_quantity)+' بسته با قیمت پس از سهمیه</p>':''}${part.price_unknown?'<p class="hint">قیمت پس از شگفت‌انگیز خوانده نشده؛ مبلغ این قلم برآوردی است.</p>':''}</div>`;}).join('')}</div><div class="purchase-row"><div><small>مقدار خرید</small><strong>${fa(amount)} ${unit}</strong>${picked.consumer_total!==null?'<small>'+fa(picked.consumer_total)+' عدد در برابر درخواست '+fa(picked.consumer_target)+'</small>':''}</div><div class="quantity-stepper"><button type="button" data-mixed-quantity="${escapeHTML(item.id)}" data-delta="-1" aria-label="کاهش تعداد درخواستی" ${item.quantity<=1?'disabled':''}>−</button><output>${fa(item.quantity)} درخواست</output><button type="button" data-mixed-quantity="${escapeHTML(item.id)}" data-delta="1" aria-label="افزایش تعداد درخواستی" ${item.quantity>=50?'disabled':''}>+</button></div></div><div class="product-footer"><strong>${money(picked.cost)} <small>تومان، برآورد این قلم</small></strong><button class="secondary" type="button" data-change-item="${escapeHTML(item.id)}">تغییر انتخاب <span>←</span></button>${manualUnlock(item)}</div></article>`;}
   const p=picked.product,short=picked.target!==null&&picked.total<picked.target||picked.consumer_target!==null&&picked.consumer_total<picked.consumer_target,unit=p.size.unit==='count'?'عدد':labels[p.size.unit],amount=picked.total===null?'اندازه نامشخص':fa(picked.total/(['g','ml'].includes(p.size.unit)?1000:1))+' '+unit;
   return `<article class="card auto-result-item product-result"><div class="result-item-heading"><div><small>درخواست شما</small><h3>${escapeHTML(item.name)}</h3></div><span class="result-choice-label" ${manualLocked(item)?'data-manual-lock':''}>${manualLocked(item)?'انتخاب دستی قفل شده':proposalMode==='unit'?'کمترین قیمت واحد':'قیمت واحد در ترکیب فروشگاه‌ها'}</span><p class="recommendation-reason">${recommendationReason(item,picked,selected[item.id])}</p></div><div class="product-main">${image(p)}<div><div class="offer-meta">${badge(p)}</div><h4>${escapeHTML(p.title)}</h4>${copyButton(p.title)}<p class="store-name">فروشگاه: ${store(p)}</p><p class="pack-size">${sizeText(p.size)}${CartwisePackages.units(p.title)>1?' · '+fa(CartwisePackages.units(p.title))+' '+(p.size.unit==='sheet'?'جعبه':'عدد')+' در پک':''}</p>${moneyLine(p)}<p class="unit-price">${unitText({...p,unit_price:proposalMode==='unit'?p.unit_price:picked.effective_unit_price})}${proposalMode==='unit'?(p.unit_price!==picked.effective_unit_price?'<small>میانگین برای مقدار خرید شما: '+unitText({...p,unit_price:picked.effective_unit_price})+'</small>':''):'<small>میانگین برای مقدار خرید شما</small>'}</p></div></div><div class="purchase-row"><div><small>مقدار خرید</small><strong>${amount}</strong>${picked.consumer_total!==null?'<small>'+fa(picked.consumer_total)+' '+(p.size.unit==='sheet'?'جعبه':'عدد')+' در برابر درخواست '+fa(picked.consumer_target)+'</small>':''}${short?'<span class="shortfall">کمتر از مقدار درخواستی</span>':''}</div><div class="quantity-stepper"><button type="button" data-quantity-item="${escapeHTML(item.id)}" data-delta="-1" aria-label="یک بسته کمتر" ${picked.quantity<=1?'disabled':''}>−</button><output>${fa(picked.quantity)} بسته</output><button type="button" data-quantity-item="${escapeHTML(item.id)}" data-delta="1" aria-label="یک بسته بیشتر" ${picked.quantity>=50?'disabled':''}>+</button></div></div><ul class="purchase-lines"><li data-selected-product><bdi data-no-translate>${escapeHTML(p.title)}</bdi> × ${fa(picked.quantity)} — ${money(picked.cost)} تومان</li></ul>${picked.quantity>1&&!p.amazing&&p.regular_verified===false?'<p class="hint">قیمت عادی خوانده نشده است؛ مبلغ چند بسته فقط از ضرب قیمت فعلی برآورد شده و باید در سبد فروشگاه بررسی شود.</p>':''}${p.amazing?`<p class="hint">${fa(picked.amazing_quantity??Math.min(picked.quantity,CartwisePricing.tiers(p).amazing!==null?1:0))} بسته با شگفت‌انگیز · ${fa(picked.base_quantity??Math.max(0,picked.quantity-(CartwisePricing.tiers(p).amazing!==null?1:0)))} بسته با قیمت پس از سهمیه؛ میانگین: ${money(picked.effective_unit_price)} تومان / ${unit}</p>`:''}${picked.price_unknown?'<p class="hint">قیمت پس از شگفت‌انگیز خوانده نشده؛ مبلغ این قلم برآوردی است.</p>':''}${picked.consumer_total>picked.consumer_target&&picked.consumer_target!==null?'<p class="hint">با انتخاب دستی شما، مقدار خرید بیشتر از درخواست لیست است.</p>':''}${picked.target!==null&&picked.total>picked.target?'<p class="hint">مقدار بیشتر به دلیل اندازهٔ بسته است؛ تعداد برای رسیدن به حداقل سفارش افزایش داده نشده است.</p>':''}<div class="product-footer"><strong>${money(picked.cost)} <small>تومان، برآورد این قلم</small></strong><button class="secondary" type="button" data-change-item="${escapeHTML(item.id)}">تغییر انتخاب <span>←</span></button>${manualUnlock(item)}</div></article>`;
  }).join('');
 }
 function wireProductCards(){
  $('results').querySelectorAll('[data-change-item]').forEach(b=>b.onclick=()=>openChoices(requested.find(i=>i.id===b.dataset.changeItem)));
  $('results').querySelectorAll('[data-unlock-item]').forEach(b=>b.onclick=()=>{const id=b.dataset.unlockItem;delete selected[id];delete quantities[id];calculate(false);});
  $('results').querySelectorAll('[data-quantity-item]').forEach(b=>b.onclick=()=>{const i=b.dataset.quantityItem;selected[i]=plans.get(i).product.key;quantities[i]=plans.get(i).quantity+Number(b.dataset.delta);calculate();});
  $('results').querySelectorAll('[data-mixed-quantity]').forEach(b=>b.onclick=()=>{const i=state.items.find(i=>i.id===b.dataset.mixedQuantity);if(i){i.quantity+=Number(b.dataset.delta);save();}});
 }
 // Select one compatible offer independently for each requested line. The
 // basket solver, merchant fees and cross-item promotion allocation are not used.
 function unitPick(item){
  const source=rows(item,true),candidates=[...new Map([...cmp.options(item,source),...(selected[item.id]?cmp.options(item,source,true):[])].map(p=>[p.key,p])).values()];
  const known=candidates.filter(p=>{const pick=cmp.purchase(item,p,quantities[item.id]??null,!!selected[item.id]);if(!pick)return false;const t=CartwisePricing.tiers(p),special=t.amazing===null?0:Math.min(1,pick.quantity);return pick.quantity<=special||t.base_verified;});
  const knownKeys=new Set(known.map(p=>p.key));
  const pick=cmp.plan(item,source.filter(p=>knownKeys.has(cmp.key(p))),selected[item.id]||'',true,quantities[item.id]??null);
  if(!pick)return null;
  const t=CartwisePricing.tiers(pick.product),special=t.amazing===null?0:Math.min(1,pick.quantity);
  return {...pick,amazing_quantity:special,base_quantity:pick.quantity-special,post_amazing_price:t.base,price_unknown:pick.quantity>special&&!t.base_verified};
 }
 function unitResults(reveal){
  plans=new Map(requested.map(item=>[item.id,unitPick(item)]));
  plan=null;historyEstimate=null;historyReference=null;purchaseIdentity='';purchaseMarks.clear();
  const products=lastResult.items.flatMap(x=>x.products);
  const partial=catalogueIncomplete();
  $('results').innerHTML='<section class="card basket-modes"><h3>حالت مقایسه</h3>'+modeControls()+'<p class="hint" data-unit-mode-note>فقط قیمت واحد؛ هزینه ارسال لحاظ نمی‌شود و سبدی انتخاب نمی‌شود.</p></section>'+(partial?'<p class="card hint">بررسی کامل نشده</p>':'')+adaptiveNotice()+'<div class="product-results-grid">'+renderProductCards()+'</div>'+exclusionPanel();
  if(interruptedUntil&&!busy&&session.interruptedCandidates(requested,delivery(),forceSearchIds).length){const b=document.createElement('button');b.type='button';b.id='resume-search';b.className='secondary';b.textContent='ادامه جست‌وجو';b.onclick=()=>start(false,false,true);$('results').querySelector('.basket-modes').append(b);}
  if(!busy&&!provisional&&missingIds().length){const b=document.createElement('button');b.type='button';b.id='retry-missing';b.className='secondary';b.textContent='جست‌وجوی کالاهای یافت‌نشده یا ناقص';b.onclick=()=>start(false,true);$('results').querySelector('.basket-modes').append(b);}
  wireModes();wireProductCards();
  $('results').querySelectorAll('[data-restore-item]').forEach(b=>b.onclick=()=>{const item=requested.find(i=>i.id===b.dataset.restoreItem),key=b.dataset.restoreKey;if(item&&isExcluded(item,key)){toggleProduct(item,key);calculate(false);}});
  prepareImages($('results'));updateListStatus();$('export-plan').hidden=true;
  if(sheet.open&&activeItem){const item=requested.find(i=>i.id===activeItem.id);if(!item)sheet.close();else{const list=sheet.querySelector('#choice-list'),top=list.scrollTop;refreshChoiceData(item);paintChoices();list.scrollTop=top;}}
  const upcoming=products.filter(p=>p.amazing).map(p=>p.amazing_expires_at).filter(t=>Number.isFinite(t)&&t>Date.now());if(resumeView)upcoming.push(...resumeView.plan.reused.map(e=>e.time+900000).filter(t=>t>Date.now()));
  if(upcoming.length)expiryTimer=setTimeout(()=>calculate(false),Math.min(2147483647,Math.max(1,Math.min(...upcoming)-Date.now()+30)));
  if(reveal)showTab('results');
 }
 function largerPanel(proposal,alternative){
  if(!proposal||!alternative)return '';
  const upgrades=requested.flatMap(item=>{
   const before=cmp.combine(proposal.picks.filter(p=>p.item_id===item.id));
   const after=cmp.combine(alternative.picks.filter(p=>p.item_id===item.id));
   if(!before||!after||before.total>=after.total)return [];
   const scale=['g','ml'].includes(after.unit)?1000:1,unit=labels[after.unit];
   return ['<li><bdi data-no-translate>'+escapeHTML(item.name)+'</bdi> · '+fa(before.total/scale)+' ← '+fa(after.total/scale)+' '+unit+
    ' · قیمت واحد '+money(before.effective_unit_price)+' ← '+money(after.effective_unit_price)+' تومان</li>'];
  });
  if(!upgrades.length)return '';
  const difference=alternative.total-proposal.total;
  const change=difference>0?money(difference)+' تومان بیشتر':difference<0?money(-difference)+' تومان کمتر':'همان مبلغ پرداخت';
  const orders=alternative.carts.map(cart=>'<li><bdi data-no-translate>'+escapeHTML(cart.name)+'</bdi> · '+money(cart.known_total)+' تومان<ul>'+
   cart.picks.map(p=>'<li><bdi data-no-translate>'+escapeHTML(p.product.title)+'</bdi> × '+fa(p.quantity)+'</li>').join('')+'</ul></li>').join('');
  return '<details class="card larger-basket"><summary>مقدار بیشتر با قیمت واحد کمتر · '+change+'</summary>'+
   '<p>برآورد پرداخت: '+money(alternative.total)+' تومان</p><ul>'+upgrades.join('')+'</ul><ol>'+orders+'</ol></details>';
 }
 function comparisonPanel(baskets){
  const modes=storeModes;
  return '<details class="card mode-comparison" '+($('results').querySelector('.mode-comparison')?.open?'open':'')+'><summary>مقایسه حالت‌های خرید</summary><div class="mode-comparison-grid">'+modes.map(([key,label])=>{const p=baskets[key];return '<article data-mode-comparison="'+key+'"><div class="mode-price-row"><h4>'+label+'</h4>'+(p?'<strong>'+money(p.total)+' تومان</strong></div><p>'+fa(p.order_count)+' سفارش از '+fa(p.store_count)+' فروشگاه · '+fa(new Set(p.picks.map(x=>x.item_id)).size)+' از '+fa(requested.length)+' قلم</p><p class="hint">'+(p.unknown_fees?'مبلغ معلوم؛ بخشی از هزینه‌ها نامعلوم است':p.price_unknown?'برآورد؛ قیمت پس از شگفت‌انگیز نامعلوم است':'برآورد قیمت و هزینه‌های خوانده‌شده')+'</p>'+(!p.complete||baskets.bounded||provisional?'<p class="hint">بررسی کامل نشده</p>':''):'</div><p>سبدی با این محدودیت پیدا نشد</p>')+'</article>';}).join('')+'</div><p class="hint">این مبالغ برآورد پرداخت هستند، نه امتیاز بهینه‌سازی.</p></details>';
 }
 function exclusionPanel(){
  const groups=requested.map(item=>{const entry=excludedProducts.get(item.id);if(!entry||entry.identity!==exclusionIdentity(item)||!entry.keys.size)return '';
   const catalogue=new Map(rows(item,true,true).map(p=>[cmp.key(p),p]));
   return '<div class="excluded-group"><h4><bdi data-no-translate>'+escapeHTML(item.name)+'</bdi></h4>'+[...entry.keys].map(key=>{const product=catalogue.get(key);return '<div class="excluded-product-row"><span>'+(product?'<bdi data-no-translate>'+escapeHTML(product.title)+'</bdi> · '+store(product):'کالای حذف‌شده در نتایج فعلی موجود نیست')+'</span><button type="button" class="secondary" data-restore-item="'+escapeHTML(item.id)+'" data-restore-key="'+escapeHTML(key)+'">بازگرداندن به بهینه‌سازی</button></div>';}).join('')+'</div>';
  }).join('');
  return groups?'<details class="card excluded-products-panel" '+($('results').querySelector('.excluded-products-panel')?.open?'open':'')+'><summary>کالاهای حذف‌شده از بهینه‌سازی</summary>'+groups+'</details>':'';
 }
 function freshnessPanel(){
  const locales={fa:'fa-IR',en:'en-US',ckb:'ckb',ku:'ku','az-Arab':'az-Arab'};
  const locale=locales[window.CartwiseI18n?.language]||'fa-IR';
  const format=t=>Number.isFinite(t)?new Date(t).toLocaleString(locale):'';
  const age=t=>!Number.isFinite(t)||t>Date.now()?'—':fa(Math.floor((Date.now()-t)/60000));
  const product=Date.parse(lastResult.captured_at);
  const times=currentQuotes().filter(q=>q.page_kind==='store'&&Object.keys(q.fields||{}).length).map(q=>Date.parse(q.captured_at)).filter(Number.isFinite);
  return '<div class="result-freshness"><p>زمان مشاهده قیمت کالاها: <bdi data-no-translate>'+escapeHTML(format(product)||'—')+'</bdi></p><p>دقایق گذشته از مشاهده قیمت کالاها: <bdi data-no-translate>'+escapeHTML(age(product))+'</bdi></p>'+((Number.isFinite(product)&&Date.now()-product>=900000)?'<p class="hint">زمان اعتبار استفاده مجدد از قیمت کالاها گذشته است؛ برای قیمت تازه جست‌وجو کنید.</p>':'')+'<p>زمان قدیمی‌ترین مشاهده هزینه فروشگاه: <bdi data-no-translate>'+escapeHTML(times.length?format(Math.min(...times)):'—')+'</bdi></p><p class="hint">زمان مشاهده به معنی تأیید قیمت فعلی نیست.</p></div>';
 }
 // Display-only shopping status. No inference of completed catalogue coverage from previews.
 const incompleteRow=row=>!!(row&&(row.error||row.warning||row.warnings?.length||row.retryable||row.coverage_limited));
 const catalogueIncomplete=()=>!!(provisional||lastResult?.items.some(incompleteRow));
 const adaptiveNotice=()=>lastResult?.items.some(row=>row.relevance_limited)?'<p class="hint" data-adaptive-notice>جستجوی تطبیقی: ادامهٔ نتایج نامرتبط بررسی نشد؛ برای بررسی کامل حالت جامع را انتخاب کنید.</p>':'';
 // Coverage is presentation metadata, not an economic solver input.
 function coverageStatus(s){return catalogueIncomplete()?{...s,catalogue_incomplete:true,proof_method:s.proof_method==='certified'?'retrieved-offers-only':s.proof_method}:{...s,catalogue_incomplete:false};}
 function updateListStatus(){
  const data=lastResult&&context(lastResult)===context()?new Map(lastResult.items.map(row=>[row.id,row])):new Map(),previous=new Map(requested.map(i=>[i.id,i])),current=new Map(state.items.map(i=>[i.id,i]));
  for(const row of $('items').querySelectorAll('.item-row')){
   const id=row.querySelector('[data-name]')?.dataset.name,item=current.get(id),old=previous.get(id);
   if(!item)continue;let status=row.querySelector('.item-search-status');if(!status){status=document.createElement('span');status.className='item-search-status';row.querySelector('.item-name').append(status);}
   const valid=old&&old.name===item.name&&old.department===CartwiseTypes.item(item);
   const result=valid?data.get(id):null;
   const text=result&&!provisional&&incompleteRow(result)?'بررسی کامل نشده':result?.products?.length?(provisional?'گزینه‌های موقت پیدا شد':'گزینه‌هایی پیدا شد'):busy&&valid?'در حال بررسی':result&&!provisional&&(result.error||result.warning||result.warnings?.length)?'بررسی کامل نشده':result&&!provisional?'گزینه‌ای پیدا نشد':interruptedUntil&&valid?'بررسی کامل نشده':'هنوز بررسی نشده';
   status.id='item-search-status-'+encodeURIComponent(id);if(status.dataset.status!==text){status.dataset.status=text;status.textContent=text;}
   for(const input of row.querySelectorAll('[data-name],[data-quantity]'))input.setAttribute('aria-describedby',status.id);
  }
 }
 const renderWithStatus=render;render=function(){renderWithStatus();updateListStatus();};
 // Open only explicitly observed public product/store URLs. Strip unnecessary parameters.
 function purchaseActions(product){const link=cmp.purchaseLink(product),target=window.CartwiseRetailer.checkoutMode==='store-refresh'?'_blank':'_self';return '<div class="purchase-actions">'+(link?'<a class="secondary" href="'+escapeHTML(link.url)+'" target="'+target+'" rel="noopener noreferrer" referrerpolicy="no-referrer">'+link.label+'</a>':'')+copyButton(product.title)+'</div>';}
 // Purchase tracking is a temporary checklist, not evidence of actual payment.
 let purchaseIdentity='',purchaseMarks=new Set();
 function purchaseTracking(proposal,partial){
  if(!proposal||provisional||partial||!proposal.complete||!proposal.carts.length)return false;
  const identity=JSON.stringify([context(lastResult),lastResult.captured_at,proposalMode,proposal.carts.map(c=>[c.name,c.picks.map(p=>[p.item_id,p.product.key,p.quantity])])]);
  if(identity!==purchaseIdentity){purchaseIdentity=identity;purchaseMarks.clear();}
  return true;
 }
 function merchantLine(p,ci,pi,tracking){
  const key=ci+':'+pi,title='<bdi data-no-translate>'+escapeHTML(p.product.title)+'</bdi>',name=title+' × '+fa(p.quantity);
  return '<li class="compact-cart-line"><div class="compact-cart-main">'+(tracking?'<label class="checkbox"><input type="checkbox" data-purchased-line="'+key+'" '+(purchaseMarks.has(key)?'checked':'')+'><span>'+name+'</span></label>':'<span>'+name+'</span>')+'<strong class="compact-cart-price">'+money(p.cost)+' تومان</strong></div>'+(p.amazing_quantity?'<small class="cart-promo">شگفت‌انگیز × '+fa(p.amazing_quantity)+'</small>':'')+(tracking?purchaseActions(p.product):copyButton(p.product.title))+'</li>';
 }
 function wirePurchaseAndBudget(proposal){
  const checks=$('results').querySelectorAll('[data-purchased-line]');checks.forEach(b=>b.onchange=()=>{if(b.checked)purchaseMarks.add(b.dataset.purchasedLine);else purchaseMarks.delete(b.dataset.purchasedLine);$('purchase-count').textContent=fa(purchaseMarks.size)+' از '+fa(checks.length)+' ردیف';});
 }
 let optimizationRun=null;
 const androidOptimizer=window.location.hostname==='appassets.androidplatform.net';
 // Reuse the existing 15-minute catalogue cache after a renderer loss.
 // Store only a small incumbent and its exact UI choices, not the proof
 // tree, credentials or any retailer page. The recovered basket is provisional.
 const recoveryKey='cartwise.optimizer-recovery.v1',recoveryTTL=900000,recoveryMax=240000;
 let lastRecoveryWrite=0;
 function saveRecoveryBasket(baskets){
  if(!androidOptimizer||busy||provisional||choiceDirty||baskets.recovered||!lastResult||Date.now()-lastRecoveryWrite<2000)return;
  const proposal=baskets[proposalMode];if(!proposal?.complete)return;
  const captured=Date.parse(lastResult.captured_at),now=Date.now();
  if(!Number.isFinite(captured)||now<captured||now-captured>=recoveryTTL)return;
  if(proposal.picks.some(p=>p.amazing_quantity>0&&Number.isFinite(p.product.amazing_expires_at)&&p.product.amazing_expires_at<=now))return;
  lastRecoveryWrite=now;
  try{
   const expiry=Math.min(captured+recoveryTTL,...lastResult.items.flatMap(row=>row.products).filter(p=>p.amazing&&Number.isFinite(p.amazing_expires_at)&&p.amazing_expires_at>now).map(p=>p.amazing_expires_at));
   const snapshot={schema:1,items:requested,context:context(),captured,expiry,mode:proposalMode,paymentMode,selected,quantities,excludedStores:[...excludedStores],excludedProducts:[...excludedProducts].map(([id,e])=>[id,{identity:e.identity,keys:[...e.keys],approved:[...e.approved]}]),proposal};
   const raw=JSON.stringify(snapshot);if(raw.length<=recoveryMax)localStorage.setItem(recoveryKey,raw);
  }catch{}
 }
 window.CartwiseRecoverPlanner=()=>{
  if(!androidOptimizer||busy||lastResult)return false;
  try{
   const current=currentItems(),d=delivery(),now=Date.now();if(!current.length||!d.location)return false;
   const pending=session.pending(current,context(d));
   let saved=null;try{const raw=localStorage.getItem(recoveryKey);if(raw&&raw.length<=recoveryMax)saved=JSON.parse(raw);}catch{}
   const restored=!pending.length?session.result(current,d):null;
   const valid=!!restored&&Date.parse(restored.captured_at)===saved?.captured&&saved?.schema===1&&canonical(saved.items)===canonical(current)&&saved.context===context(d)&&Number.isFinite(saved.captured)&&Number.isFinite(saved.expiry)&&now>=saved.captured&&now<saved.expiry&&now-saved.captured<recoveryTTL&&['best','single','two','three'].includes(saved.mode)&&['cash','installments'].includes(saved.paymentMode)&&saved.proposal?.complete&&Array.isArray(saved.proposal.picks)&&Array.isArray(saved.proposal.carts);
   if(valid){
    requested=current;lastResult=restored;
    selected={...saved.selected};quantities={...saved.quantities};excludedStores=new Set(saved.excludedStores||[]);pendingExcluded=new Set(excludedStores);exclusionContext=context();
    excludedProducts.clear();for(const [id,e] of saved.excludedProducts||[])excludedProducts.set(id,{identity:e.identity,keys:new Set(e.keys),approved:new Set(e.approved)});
    proposalMode=basketMode=saved.mode;paymentMode=saved.paymentMode;
    const baskets={groups:[],best:null,single:null,two:null,three:null,selected:null,larger:null,unresolved:[],bounded:true,recovered:true,searching:false,[saved.mode]:saved.proposal};
    paintBaskets(baskets,true,++calculation);$('results').setAttribute('aria-busy','false');return true;
   }
   if(saved)try{localStorage.removeItem(recoveryKey);}catch{}
   // An interrupted catalogue may have only some completed rows. The
   // existing incremental search reuses fresh rows and fetches only missing ones.
   const panel=document.createElement('section');panel.className='card';panel.id='renderer-recovery';
   const note=document.createElement('p');note.textContent=pending.length?'مرورگر دوباره راه‌اندازی شد. برای ادامه فقط موارد موردنیاز جست‌وجو می‌شوند.':'مرورگر دوباره راه‌اندازی شد. نتایج معتبر قبلی آمادهٔ محاسبه هستند.';
   const action=document.createElement('button');action.type='button';action.className='secondary';action.textContent='ادامه با نتایج ذخیره‌شده';action.onclick=()=>{panel.remove();start(false);};
   panel.append(note,action);$('results').replaceChildren(panel);showTab('results');return true;
  }catch{return false;}
 };
 const optimizationCache=new Map(),cacheLimit=androidOptimizer?2:4,cacheChars=androidOptimizer?1000000:4000000;
 let cacheSize=0;
 function canonical(value){return JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);}
 function cachedCalculation(key){const entry=optimizationCache.get(key);if(!entry)return null;optimizationCache.delete(key);optimizationCache.set(key,entry);return entry;}
 function rememberCalculation(key,baskets,mode){
  if(baskets.searching||baskets.bounded)return;
  if(key.length>cacheChars)return;let size;try{size=key.length+JSON.stringify(baskets).length;}catch{return;}if(size>cacheChars)return;
  if(optimizationCache.has(key)){cacheSize-=optimizationCache.get(key).size;optimizationCache.delete(key);}
  while(optimizationCache.size&&(optimizationCache.size>=cacheLimit||cacheSize+size>cacheChars)){
   const oldest=optimizationCache.keys().next().value;cacheSize-=optimizationCache.get(oldest).size;optimizationCache.delete(oldest);
  }
  optimizationCache.set(key,{baskets,mode,size});cacheSize+=size;
 }
 function stopCalculation(paint=true){const run=optimizationRun,latest=run?.generation===calculation?run.latest:null;if(run){if(!run.done)run.stopped=true;clearTimeout(run.timer);}if(paint&&latest&&lastResult)paintBaskets(latest,false,calculation);$('results').setAttribute('aria-busy','false');window.CartwiseSearchProgress?.optimizing(false);return latest;}
 function feeSignature(quotes){
  const stores=new Map(),observations=CartwiseCheckout.clean([...quotes,...CartwiseCheckout.fixedFeeQuotes(quotes)]);
  for(const q of observations.filter(q=>q.page_kind==='store').sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at))){const key=CartwiseTypes.key(q),rule=stores.get(key)||{fields:{},unknown:new Set()};for(const k of q.unknown_fields){delete rule.fields[k];rule.unknown.add(k);}for(const [k,v] of Object.entries(q.fields)){rule.fields[k]=v.value;rule.unknown.delete(k);}stores.set(key,rule);}
  return [[...stores].sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,Object.entries(v.fields).sort(([a],[b])=>a.localeCompare(b)),[...v.unknown].sort()]),observations.filter(q=>q.page_kind!=='store').map(({captured_at,...q})=>q)];
 }
 function showCalculationFailure(error){
  document.getElementById('calculation-recovery')?.remove();const panel=document.createElement('section');panel.className='card';panel.id='calculation-recovery';
  const heading=document.createElement('h3');heading.textContent='بهینه‌سازی کامل نشد';const detail=document.createElement('p');detail.setAttribute('role','alert');detail.textContent=String(error?.message||error||'خطای نامشخص');const hint=document.createElement('p');hint.textContent='آخرین نتیجهٔ قابل استفاده نمایش داده شده است.';const action=document.createElement('button');action.type='button';action.className='secondary';action.textContent='تلاش دوباره برای بهینه‌سازی';action.onclick=()=>{panel.remove();calculate(false);};panel.append(heading,detail,hint,action);$('results').before(panel);message('بهینه‌سازی کامل نشد.',true);
 }
 window.addEventListener('cartwise:stop-processing',()=>{stopCalculation();message('جست‌وجو متوقف شد.');});
 // Explicit local export for difficult optimization cases. Keep product
 // economics, quantities and fee observations, not the delivery address,
 // coordinates, cookies, original URLs or free-form checkout evidence.
 function reportExportStatus(text,error=false){
  let notice=$('diagnostic-export-status');
  if(!notice){notice=document.createElement('p');notice.id='diagnostic-export-status';notice.className='card hint';$('results').before(notice);}
  notice.setAttribute('role',error?'alert':'status');notice.dataset.state=error?'error':text.includes('کپی شد')?'copied':'info';notice.textContent=text;
 }
 window.addEventListener('cartwise:diagnostic-export',e=>{
  const phase=e.detail?.phase;
  const texts={picker:'محل ذخیره گزارش را انتخاب کنید.',saved:'گزارش بهینه‌سازی ذخیره شد.',cancelled:'ذخیره گزارش لغو شد.',failed:'ذخیره گزارش انجام نشد؛ دوباره تلاش کنید.',too_large:'حجم گزارش بهینه‌سازی بیش از ده مگابایت است.',busy:'ابتدا ذخیره فایل قبلی را تکمیل کنید.'};
  if(texts[phase])reportExportStatus(texts[phase],['failed','too_large','busy'].includes(phase));
 });
 // Delegate to the stable results container, because progress repaints
 // can replace individual export buttons. Never silently ignore a tap.
 $('results').addEventListener('click',e=>{
  const button=e.target.closest?.('[data-export-proof],[data-copy-proof]');if(!button)return;
  reportExportStatus('در حال آماده‌سازی گزارش بهینه‌سازی…');
  try{exportProofCase(optimizationRun,button.hasAttribute('data-copy-proof')).catch(()=>reportExportStatus('آماده‌سازی یا کپی گزارش انجام نشد؛ دوباره تلاش کنید.',true));}catch(error){
   console.warn('Optimization report export failed',String(error?.name||'Error'));
   reportExportStatus('آماده‌سازی گزارش انجام نشد؛ دوباره تلاش کنید.',true);
  }
 });
 async function copyDiagnosticText(raw){
  if(typeof window.CartwiseRetailer?.copyOptimizationReport==='function')return window.CartwiseRetailer.copyOptimizationReport(raw)===true;
  if(androidOptimizer)return false;
  if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(raw);return true;}catch{}}
  const field=document.createElement('textarea');field.value=raw;field.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';document.body.append(field);field.select();
  try{return document.execCommand('copy');}catch{return false;}finally{field.remove();}
 }
 function diagnosticParts(raw){
  // Bound the *escaped envelope*, not the unescaped payload. Some
  // destinations truncate pasted text at 4096 characters (or bytes).
  const id=Date.now().toString(36),encode=new TextEncoder(),chunks=[];
  // Detect accidental truncation or modification after transport. This is
  // an integrity check, not an authenticity or privacy mechanism.
  function checksum(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');}
  const length=raw.length,digest=checksum(raw);
  const envelope=(payload,part,total)=>JSON.stringify({schema:'sabadchin-report-part-v2',id,part,total,length,digest,part_digest:checksum(payload),payload});
  const max=3800,upper=Math.max(1,raw.length);
  for(let i=0;i<raw.length;){
   let lo=i+1,hi=Math.min(raw.length,i+max),end=i;
   while(lo<=hi){
    const mid=Math.floor((lo+hi)/2);
    if(encode.encode(envelope(raw.slice(i,mid),upper,upper)).length<=max){end=mid;lo=mid+1;}else hi=mid-1;
   }
   if(end<raw.length&&/[\uD800-\uDBFF]/.test(raw[end-1]))end--;
   if(end<=i)throw Error('Diagnostic part cannot fit');
   chunks.push(raw.slice(i,end));i=end;
  }
  return chunks.map((payload,i)=>envelope(payload,i+1,chunks.length));
 }
 async function copyReport(raw){
  $('diagnostic-copy-parts')?.remove();
  if(!androidOptimizer||new TextEncoder().encode(raw).length<=3800){
   if(await copyDiagnosticText(raw)){reportExportStatus('گزارش بهینه‌سازی کپی شد؛ آن را در پیام خود جای‌گذاری کنید.');return;}
   if(!androidOptimizer){reportExportStatus('کپی گزارش انجام نشد؛ ذخیره فایل را امتحان کنید.',true);return;}
  }
  const parts=diagnosticParts(raw),panel=document.createElement('section');panel.id='diagnostic-copy-parts';panel.className='card';
  const note=document.createElement('p');note.textContent='گزارش بزرگ است؛ برای ارسال کامل، ذخیره فایل JSON را انتخاب کنید. در صورت نیاز هر بخش را جداگانه کپی و ارسال کنید. تعداد بخش‌ها: '+fa(parts.length);
  const label=document.createElement('p');label.setAttribute('role','status');
  const controls=document.createElement('div'),previous=document.createElement('button'),copy=document.createElement('button'),next=document.createElement('button'),close=document.createElement('button');
  let index=0;
  for(const b of [previous,copy,next,close]){b.type='button';b.className='secondary';controls.append(b);}
  previous.dataset.diagnosticPrevious='';copy.dataset.diagnosticCopy='';next.dataset.diagnosticNext='';
  panel.dataset.total=String(parts.length);
  previous.textContent='بخش قبلی';next.textContent='بخش بعدی';close.textContent='بستن';
  function paint(){label.textContent='بخش '+fa(index+1)+' از '+fa(parts.length);copy.textContent='کپی بخش '+fa(index+1);previous.disabled=index===0;next.disabled=index===parts.length-1;}
  previous.onclick=()=>{index--;paint();};next.onclick=()=>{index++;paint();};close.onclick=()=>panel.remove();
  copy.onclick=async()=>{try{const n=index+1,ok=await copyDiagnosticText(parts[index]);reportExportStatus(ok?'بخش '+fa(n)+' کپی شد؛ آن را ارسال کنید.':'کپی بخش انجام نشد؛ ذخیره فایل را امتحان کنید.',!ok);}catch{reportExportStatus('کپی بخش انجام نشد؛ ذخیره فایل را امتحان کنید.',true);}};
  panel.append(note,label,controls);$('results').before(panel);paint();panel.scrollIntoView({block:'nearest'});
  reportExportStatus('گزارش برای کپی بخش‌بخش آماده است.');
 }
 async function exportProofCase(run,copy=false){
  let source=run?.proofInput;
  let reconstructed=false;
  if(!source){
   if(!lastResult||context(lastResult)!==context()||!requested.length){reportExportStatus('داده‌های بهینه‌سازی در دسترس نیستند؛ جست‌وجو را دوباره انجام دهید.',true);return;}
   // A restored result may no longer own a live worker. Export the
   // currently available inputs, without claiming they are the old proof.
   reconstructed=true;
   source=[requested,requested.map(i=>({id:i.id,products:rows(i)})),CartwiseCheckout.clean(currentQuotes()),selected,quantities,{auto_expand:true,global_store_limit:true,preferred_store_mode:proposalMode,payment_mode:paymentMode,renew_amazing_per_order:true,max_carts:6}];
  }
  const [items,inputRows,quotes,locks,overrides,resources]=source;
  const urls=new Map(),evidence=new Map();
  function opaque(map,value){if(!map.has(value))map.set(value,map.size+1);return map.get(value);}
  const safeLocks={};
  const safeRows=inputRows.map(row=>({id:row.id,products:row.products.flatMap(raw=>{
   const p=CartwiseAuto.product(raw);if(!p)return [];
   const before=cmp.key(p);
   const safe={...p,url:p.url?'https://www.digikalajet.com/product/diagnostic/'+opaque(urls,p.url):'',image_url:'',
    name_approved:raw.name_approved===true,type_source:''};
   if(locks[row.id]===before)safeLocks[row.id]=cmp.key(safe);
   return [safe];
  })}));
  const safeQuotes=quotes.map(q=>({...q,page_url:'https://www.digikalajet.com/diagnostic/'+opaque(urls,q.page_url),
   fields:Object.fromEntries(Object.entries(q.fields).map(([k,f])=>[k,{value:f.value,evidence:f.evidence?'e'+opaque(evidence,f.evidence):''}])),
   notices:q.notices.map(n=>'n'+opaque(evidence,n))}));
  const safeResources=Object.fromEntries(['auto_expand','global_store_limit','preferred_store_mode','optimizer_focus_mode',
   'optimizer_defer_larger','payment_mode','renew_amazing_per_order','repeat_orders','max_carts','selected_stores','optimizer_mixed_memory_budget','optimizer_memory_profile','optimizer_workers','optimizer_memory_continuation','optimizer_bulk_dp','optimizer_memory_partitions'].filter(k=>resources[k]!==undefined).map(k=>[k,resources[k]]));
  const data={schema:1,snapshot_time:Date.now(),proof_started_at:reconstructed?null:(run?.proofStartedAt??null),reconstructed,args:[items.map(({id,name,quantity,department,query})=>({id,name,quantity,department,query})),
   safeRows,safeQuotes,safeLocks,{...overrides},safeResources],status:run?.status?coverageStatus(run.status):null,search:{mode:requested[0]?.search_mode||'adaptive',incomplete:catalogueIncomplete(),items:(lastResult?.items||[]).map(row=>({id:row.id,offers:row.products?.length||0,retryable:row.retryable===true,coverage_limited:row.coverage_limited===true,relevance_limited:row.relevance_limited===true,incomplete:incompleteRow(row)}))},incumbent:run?.latest?Object.fromEntries(['best','single','two','three'].flatMap(mode=>{const b=run.latest[mode];return b?[[mode,{total:b.total,store_count:b.store_count,order_count:b.order_count,complete:b.complete,unknown_fees:b.unknown_fees,price_unknown:b.price_unknown}]]:[]})):null};
  const filename='sabadchin-optimization-case.json',raw=JSON.stringify(data);
  if(copy){await copyReport(raw);return;}
  if(typeof window.CartwiseRetailer?.saveJSON==='function'){const accepted=window.CartwiseRetailer.saveJSON(filename,raw);if(accepted===false)reportExportStatus('ذخیره گزارش انجام نشد؛ حجم فایل و پیام برنامه را بررسی کنید.',true);return;}
  if(androidOptimizer){reportExportStatus('ذخیره‌ساز اندروید در دسترس نیست؛ برنامه را به‌روزرسانی کنید.',true);return;}
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);reportExportStatus('دانلود گزارش درخواست شد؛ پوشه دانلود را بررسی کنید.');
 }
 async function calculate(reveal=true,includeLarger=false){
  const proofStartedAt=Date.now();
  if(expireInterrupted()||!lastResult||invalidateContext()){updateListStatus();return;}
  if(choiceDirty&&sheet.open){
   const item=requested.find(i=>i.id===activeItem?.id);
   if(item){const list=sheet.querySelector('#choice-list'),top=list.scrollTop;refreshChoiceData(item);paintChoices();list.scrollTop=top;}
   return;
  }
  choiceDirty=false;clearTimeout(expiryTimer);
  if(resumeView){const refreshed=session.resumeResult(resumeView.plan,requested,delivery(),resumeView.payload,forceSearchIds);lastResult={...lastResult,items:refreshed.items,captured_at:refreshed.captured_at};}
  updateListStatus();
  if(proposalMode==='unit'){stopCalculation(false);window.CartwiseSearchProgress?.optimizationStatus(null);calculation++;unitResults(reveal);return;}
  const inputRows=requested.map(i=>({id:i.id,products:rows(i)})),quotes=CartwiseCheckout.clean(currentQuotes());
  // A bulk quantity can generate vastly more combinations than a long
  // list of single-unit products. Prove only the requested mode first.
  const bulkRisk=requested.some((i,index)=>i.quantity>1&&inputRows[index].products.length>=50);
  const focusMode=requested.length>0&&new Set(requested.map(i=>CartwiseTypes.item(i))).size===1&&(bulkRisk||inputRows.reduce((n,r)=>n+r.products.length,0)>=1000)?proposalMode:null;
  const proofPause=!!focusMode&&!includeLarger&&!busy&&!provisional;
  const resources={...(lastResult.resources||{}),auto_expand:true,global_store_limit:true,preferred_store_mode:proposalMode,optimizer_focus_mode:focusMode,optimizer_proof_pause_ms:proofPause?30000:0,optimizer_proof_deadline:proofPause?proofStartedAt+30000:null,optimizer_defer_larger:!!focusMode&&!includeLarger,payment_mode:paymentMode,renew_amazing_per_order:true,max_carts:6,optimizer_reuse_worker:!androidOptimizer,optimizer_memory_profile:CartwiseBasket.memoryProfile(),...(androidOptimizer?{optimizer_workers:1}:{})};
  // Separate completed economic identity from the active proof's deadline.
  const economicResources=Object.fromEntries(['repeat_orders','selected_stores','optimizer_shard'].map(k=>[k,resources[k]]));
  const promotionState=now=>inputRows.flatMap(r=>r.products.map(p=>Number.isFinite(p.amazing_expires_at)&&p.amazing_expires_at<=now));
  const initialPromotions=promotionState(proofStartedAt);
  const cacheKey=canonical([requested,inputRows,feeSignature(quotes),selected,quantities,paymentMode,context(),focusMode,!!focusMode&&includeLarger,economicResources,initialPromotions]);
  if(optimizationRun?.cacheKey===cacheKey&&(optimizationRun.done||optimizationRun.proofPause===proofPause&&optimizationRun.generation===calculation)&&!optimizationRun.stopped){optimizationRun.generation=calculation;if(optimizationRun.latest)paintBaskets(optimizationRun.latest,reveal,calculation);if(!busy&&optimizationRun.status)window.CartwiseSearchProgress?.optimizationStatus({...coverageStatus(optimizationRun.status),revision:calculation});$('results').setAttribute('aria-busy',String(!optimizationRun.done&&!optimizationRun.paused));window.CartwiseSearchProgress?.optimizing(!optimizationRun.done&&!optimizationRun.paused);return;}
  const cached=cachedCalculation(cacheKey);
  if(optimizationRun){optimizationRun.stopped=true;clearTimeout(optimizationRun.timer);}
  document.getElementById('calculation-recovery')?.remove();
  if(cached){
   const generation=++calculation;
   optimizationRun={generation,cacheKey,proofPause,mode:cached.mode,latest:cached.baskets,done:true,stopped:false,timer:null};
   paintBaskets(cached.baskets,reveal,generation);
   $('results').setAttribute('aria-busy','false');window.CartwiseSearchProgress?.optimizing(false);
   return;
  }
  const generation=++calculation,run={generation,cacheKey,proofPause,mode:proposalMode,stopped:false,done:false,timer:null,latest:null,reveal,painted:false};optimizationRun=run;
  window.CartwiseSearchProgress?.optimizing(true);
  $('results').setAttribute('aria-busy','true');
  function showLatest(){run.timer=null;if(run.stopped||generation!==calculation||!lastResult)return;paintBaskets(run.latest,run.reveal,generation);run.reveal=false;run.painted=true;}
  function progress(baskets){if(run.stopped||generation!==calculation)return;run.latest=baskets;if(!run.painted)showLatest();else if(!run.timer)run.timer=setTimeout(showLatest,200);}
  function status(s){if(!run.stopped&&generation===calculation){
   run.status=s;
   const paused=s.phase==='paused';
   if(paused!==!!run.paused){
    run.paused=paused;
    if(paused&&run.latest){clearTimeout(run.timer);run.timer=null;paintBaskets(run.latest,false,generation);}
    $('results').setAttribute('aria-busy',String(!paused));
    window.CartwiseSearchProgress?.optimizing(!paused);
   }
   window.CartwiseSearchProgress?.optimizationStatus({...coverageStatus(s),revision:generation});
  }}
  run.proofInput=[requested.map(i=>({...i})),inputRows,quotes,{...selected},{...quantities},resources];
  run.proofStartedAt=Date.now();
  await new Promise(resolve=>setTimeout(resolve,0));
  if(run.stopped||generation!==calculation)return;
  let baskets;try{const task=(CartwiseBasket.solveInWorker||CartwiseBasket.solve)(...run.proofInput,()=>run.stopped||generation!==calculation,progress,status);run.resumeProof=()=>task.resumeProof?.();baskets=await task;}catch(e){run.stopped=true;if(optimizationRun===run&&generation===calculation){if(run.latest)paintBaskets({...run.latest,searching:true},false,generation);$('results').setAttribute('aria-busy','false');window.CartwiseSearchProgress?.optimizing(false);if(e.message!=='cancelled')showCalculationFailure(e);}return;}finally{clearTimeout(run.timer);if(optimizationRun===run&&generation!==calculation)window.CartwiseSearchProgress?.optimizing(false);}
  if(generation!==calculation||expireInterrupted())return;
  if(resumeView&&resumeView.plan.reused.some(e=>Date.now()-e.time>=900000&&lastResult.items.some(r=>r.id===e.id&&r.products.length))){calculate(reveal);return;}
  if(promotionState(Date.now()).some((expired,i)=>expired!==initialPromotions[i])){run.stopped=true;calculate(reveal);return;}
  run.done=true;run.latest=baskets;rememberCalculation(cacheKey,baskets,run.mode);
  paintBaskets(baskets,run.reveal,generation);
  if(baskets.memory_limited||baskets.repeat_unproven)window.CartwiseSearchProgress?.optimizationStatus({phase:baskets.memory_limited?'memory-limited':'repeat-orders-provisional'});
  $('results').setAttribute('aria-busy','false');
  window.CartwiseSearchProgress?.optimizing(false);
 }
 function paintBaskets(baskets,reveal,generation){
  if(choiceDirty)return;
  clearTimeout(expiryTimer);
  if(optimizationRun?.mode!==proposalMode&&baskets.larger)baskets={...baskets,larger:null};
  const proposal=baskets[proposalMode];
  if(baskets.searching&&$('results').querySelector('.store-basket')&&new Set((proposal?.picks||[]).map(p=>p.item_id)).size<requested.filter(i=>plans.get(i.id)).length)return;
  plans=new Map(requested.map(i=>[i.id,cmp.combine((proposal?.picks||[]).filter(p=>p.item_id===i.id))]));
  const missing=requested.filter(i=>!plans.get(i.id)),completed=requested.filter(i=>plans.get(i.id));
  const lines=(proposal?.picks||[]).map(p=>p.line),total=proposal?.total??0,allProducts=lastResult.items.flatMap(x=>x.products),stores=new Set(allProducts.map(x=>x.store_name).filter(Boolean));
  const actual=CartwiseCheckout.clean(currentQuotes()).filter(q=>paymentMode==='cash'&&!(q.fields.installment_fee?.value>0)).map(q=>CartwiseCheckout.reconcile(q,lines)).filter(q=>q.verified),observed=provisional||missing.length||proposal?.carts.length!==1?null:actual[actual.length-1];
  const details=renderProductCards();
  const unmatched=missingIds();
  const partial=catalogueIncomplete()||baskets.searching||baskets.bounded;
  const referenceTime=Date.parse(lastResult.captured_at),referenceExpiry=Math.min(referenceTime+900000,...allProducts.filter(p=>p.amazing&&Number.isFinite(p.amazing_expires_at)&&p.amazing_expires_at>Date.now()).map(p=>p.amazing_expires_at));
  historyEstimate=!partial&&proposal?.complete&&!missing.length&&!proposal.unknown_fees&&!proposal.price_unknown&&Number.isSafeInteger(proposal.total)&&proposal.total>=0&&Number.isFinite(referenceTime)&&Number.isFinite(referenceExpiry)?{generation,context:context(lastResult),time:referenceTime,expires:referenceExpiry,items:JSON.stringify(requested),value:Math.round(proposal.total/10)}:null;
  const referenceCandidates=historyEstimate&&Number.isFinite(referenceTime)&&Date.now()>=referenceTime&&Date.now()<referenceExpiry?(window.CartwisePendingUX?.compareModes(baskets,proposalMode,requested,partial,null)?.reference||[]):[];
  historyReference=referenceCandidates.length?{generation,context:context(lastResult),time:referenceTime,expires:referenceExpiry,items:JSON.stringify(requested),references:referenceCandidates.map(r=>({mode:r.mode,currentMode:proposalMode,observedAt:referenceTime,selected:proposal.total,reference:r.total}))}:null;
  const emptyCatalogue=!provisional&&!allProducts.length&&requested.length>0;
  const recovery=emptyCatalogue?'<section class="card" id="empty-catalogue-recovery"><h3>هیچ گزینه‌ای خوانده نشد</h3><p>این نتیجه به معنی ناموجود بودن کالاها نیست. نام کالاها، نوع فروشگاه و اتصال را بررسی کنید.</p><button class="secondary" type="button" id="review-shopping-list">بازگشت به لیست خرید</button></section>':'';
  const storeFilterOpen=$('results').querySelector('.store-filter')?.open;
  const modes=`<section class="card basket-modes"><h3>حالت مقایسه</h3>${modeControls()}${baskets.proven_modes?.length===1?'<p class="hint">برای سرعت بیشتر، فقط حالت انتخاب‌شده به‌طور کامل بررسی شده است؛ با تغییر حالت، محاسبهٔ دقیق آن انجام می‌شود.</p>':''}<details class="store-filter" ${storeFilterOpen?'open':''}><summary>فروشگاه‌ها</summary><div class="store-checklist">${[...new Map(requested.flatMap(i=>rows(i,true,true)).filter(p=>p.store_name).map(p=>[CartwiseTypes.key(p),p])).entries()].map(([key,p])=>`<label><input type="checkbox" data-store-choice="${escapeHTML(key)}" ${!pendingExcluded.has(key)?'checked':''}><bdi data-no-translate>${escapeHTML(p.store_name)}</bdi><small>${CartwiseTypes.labels[CartwiseTypes.store(p)]}</small></label>`).join('')}</div><button type="button" class="secondary" data-update-optimization>به‌روزرسانی بهینه‌سازی</button></details>${!proposal?'<p class="hint">سبد کامل با این انتخاب‌ها پیدا نشد.</p>':''}</section>`;
  const paused=!!optimizationRun?.paused&&!provisional&&!!proposal;
  const memoryPanel=baskets.memory_limited?'<section class="card" id="proof-memory-limit"><h3>بررسی کامل نشده</h3><p>برای جلوگیری از بسته شدن مرورگر، بررسی ترکیب‌ها در حد ظرفیت حافظه متوقف شد. نتیجهٔ موجود موقت است و کمترین مبلغ اثبات نشده است. می‌توانید گزینه‌ها را محدود کنید یا گزارش را برای بررسی ذخیره کنید.</p><button class="primary" type="button" data-copy-proof>کپی گزارش بهینه‌سازی</button><button class="secondary" type="button" data-export-proof>ذخیره گزارش در فایل</button></section>':baskets.repeat_unproven?'<section class="card" id="proof-repeat-unproven"><h3>نتیجهٔ موقت سفارش‌های تکراری</h3><p>بخشی از هزینه‌های سفارش‌ها نامعلوم است. کمترین مبلغ نهایی اثبات نشده و ممکن است با مشخص شدن هزینه‌ها، ترکیب پیشنهادی تغییر کند.</p><button class="primary" type="button" data-copy-proof>کپی گزارش بهینه‌سازی</button><button class="secondary" type="button" data-export-proof>ذخیره گزارش در فایل</button></section>':'';
  const restoredPanel=baskets.recovered?'<section class="card" id="renderer-recovery"><h3>نتیجهٔ موقت بازیابی شد</h3><p>مرورگر دوباره راه‌اندازی شد. این آخرین سبد ذخیره‌شده است؛ کمترین مبلغ تأیید نشده است. محاسبه را بدون جست‌وجوی مجدد ادامه دهید.</p><button class="secondary" type="button" data-retry-recovered>محاسبه با نتایج ذخیره‌شده</button><button class="primary" type="button" data-copy-proof>کپی گزارش بهینه‌سازی</button><button class="secondary" type="button" data-export-proof>ذخیره گزارش در فایل</button></section>':'';
  const proofPanel=paused?'<section class="card" id="proof-paused"><h3>بهترین سبد یافت‌شده</h3><p>نتیجه قابل استفاده است، اما کمترین مبلغ هنوز اثبات نشده است. برای جلوگیری از پردازش طولانی، بررسی متوقف شده است.</p><button class="secondary" type="button" data-resume-proof>ادامه بررسی برای اثبات کامل</button><button class="primary" type="button" data-copy-proof>کپی گزارش بهینه‌سازی</button><button class="secondary" type="button" data-export-proof>ذخیره گزارش در فایل</button><small>شامل نام کالاها، فروشگاه‌ها، قیمت‌ها و هزینه‌ها؛ بدون نشانی تحویل یا اطلاعات ورود.</small></section>':'';
  const reportPanel=!restoredPanel&&!memoryPanel&&!proofPanel?'<details class="card" id="proof-report"><summary>گزارش بهینه‌سازی</summary><button class="primary" type="button" data-copy-proof>کپی گزارش بهینه‌سازی</button><button class="secondary" type="button" data-export-proof>ذخیره گزارش در فایل</button></details>':'';
  const tracking=purchaseTracking(proposal,partial);
  const openFees=new Set([...$('results').querySelectorAll('.cart-fee-details[open]')].map(e=>e.dataset.cart));
  const cartGroups=proposal?.carts.map((cart,index)=>`<article class="card store-basket"><h3>سبد ${fa(index+1)} · ${CartwiseTypes.labels[cart.department]||CartwiseTypes.labels[cart.store_type]} · <bdi data-no-translate>${escapeHTML(cart.name)}</bdi></h3>${cart.store_orders>1?'<p class="repeat-order-note">سفارش '+fa(cart.order_index)+' از '+fa(cart.store_orders)+' از همین فروشگاه · ارسال و هزینه‌ها جداگانه</p>':''}<ul class="compact-cart-lines">${cart.picks.map((p,pi)=>merchantLine(p,index,pi,tracking)).join('')}</ul><details class="cart-fee-details" data-cart="${escapeHTML(cart.id||String(index))}" ${openFees.has(cart.id||String(index))?'open':''}><summary>قیمت‌ها و هزینه‌ها</summary><dl class="checkout-fields"><dt>جمع کالاها</dt><dd>${money(cart.subtotal)} تومان</dd><dt>ارسال</dt><dd>${cart.delivery_fee===null?'نامعلوم':money(cart.delivery_fee)+' تومان'}</dd>${cart.extra_fees?.other_fee!=null?'<dt>سایر هزینه‌ها</dt><dd>'+money(cart.extra_fees.other_fee)+' تومان</dd>':cart.service_fee===null?'<dt>سایر هزینه‌ها</dt><dd>تأیید نشده</dd>':'<dt>خدمات</dt><dd>'+money(cart.service_fee)+' تومان</dd>'}${cart.minimum_order!==null?'<dt>حداقل سفارش</dt><dd>'+money(cart.minimum_order)+' تومان</dd>':''}${cart.free_delivery_over!==null?'<dt>حد ارسال رایگان</dt><dd>'+money(cart.free_delivery_over)+' تومان</dd>':''}</dl><div class="compact-cart-fee-extra">${Object.entries(cart.extra_fees||{}).filter(([key])=>key!=='other_fee').map(([key,value])=>`<p>${({packaging_fee:'بسته‌بندی',processing_fee:'پردازش',tax_fee:'مالیات',installment_fee:'کارمزد پرداخت چهارقسطی'})[key]}: ${value===null?'نامعلوم':money(value)+' تومان'}</p>`).join('')}</div></details><div class="compact-cart-total">${cart.picks.some(p=>p.product.amazing)?`<p>شگفت‌انگیز: ${fa(cart.amazing_used)} از ${fa(cart.amazing_limit)} بسته</p>`:''}${cart.price_unknown?'<p>قیمت پس از سهمیه برای بعضی اقلام برآوردی است</p>':''}<strong>${money(cart.known_total)} تومان</strong><small>${cart.verified&&!provisional?'مبلغ سبد مطابق فروشگاه':cart.unknown_fees?'مبلغ معلوم؛ هزینهٔ نامعلوم اضافه نشده':'برآورد با هزینه‌های خوانده‌شده'}</small></div></article>`).join('')||'';
  $('results').innerHTML=`<section class="basket-summary card">${provisional?'<p class="hint" role="status">'+(interruptedUntil||!busy?'نتیجه موقت · جست‌وجو متوقف شد. برای تکمیل بررسی دوباره جست‌وجو کنید.':'نتیجه موقت · جست‌وجو ادامه دارد و کالاها، هزینه‌ها و سبد پیشنهادی به‌روزرسانی می‌شوند.')+'</p>':''}<h3>${interruptedUntil?'بررسی کامل نشده':!proposal?'ترکیب کامل در این حالت یافت نشد':baskets.cannot_cover?'ترکیب کامل در سقف فعلی یافت نشد':missing.length||baskets.unresolved.length||!proposal?.complete?'بررسی چند قلم باقی مانده':'سبد پیشنهادی شما'}</h3><div class="summary-price"><strong>${proposal?money(observed?.total??total):'—'}</strong><span>تومان · ${!proposal?'سبدی با این محدودیت پیدا نشد':observed?'مبلغ سبد مطابق دیجی‌کالاجت':missing.length?'جمع اقلام قابل مقایسه':proposal?.price_unknown?'برآورد؛ قیمت پس از شگفت‌انگیز نامعلوم است':proposal?.unknown_fees?'مبلغ معلوم؛ بخشی از هزینه‌ها نامعلوم است':'برآورد قیمت و هزینه‌های خوانده‌شده'}</span></div><div class="summary-stats"><span>${fa(completed.length)} از ${fa(requested.length)} قلم</span>${proposal?'<span>'+fa(proposal.order_count)+' سفارش از '+fa(proposal.store_count)+' فروشگاه</span>':''}${partial?'<span>بررسی کامل نشده</span>':''}</div>${proposal?.price_unknown?'<p class="hint">قیمت پس از شگفت‌انگیز برای بعضی اقلام نامعلوم است؛ مبلغ نهایی این پیشنهاد تأیید نشده است.</p>':''}${proposal?.unknown_fees?'<p class="hint">تا روشن شدن هزینه‌های نامعلوم، ارزان‌تر بودن مبلغ نهایی این پیشنهاد قابل تأیید نیست.</p>':''}${proposal?.carts.some(c=>c.store_orders>1)?'<p class="repeat-order-note">هر سفارش سهمیهٔ شگفت‌انگیز و هزینه‌های جداگانه دارد.</p>':''}<details class="result-observation"><summary>جزئیات مشاهده قیمت و تحویل</summary><p><bdi data-no-translate>${escapeHTML(lastResult.location)}</bdi> · ${lastResult.shipment_type==='scheduled'?'ارسال زمان‌دار':'ارسال فوری'}</p><p>${fa(allProducts.length)} نتیجه خوانده‌شده · ${fa(stores.size)} فروشگاه شناسایی‌شده</p>${freshnessPanel()}</details></section>${recovery}${unmatched.length?'<section class="retry-missing"><button id="retry-missing" type="button" class="secondary" '+(busy?'disabled':'')+'>جست‌وجوی کالاهای یافت‌نشده یا ناقص</button><span>'+fa(unmatched.length)+' قلم</span></section>':''}${catalogueIncomplete()?'<p class="hint">پوشش جست‌وجو کامل نیست؛ مقایسه فقط برای کالاهای دریافت‌شده است.</p>':''}${adaptiveNotice()}${restoredPanel}${memoryPanel}${proofPanel}${reportPanel}${modes}<div class="merchant-baskets compact-merchant-baskets${tracking?' purchase-checklist':''}">${tracking?'<div class="compact-purchase-progress"><span>پیگیری خرید پیشنهادی</span><p id="purchase-count" role="status">'+fa(purchaseMarks.size)+' از '+fa(proposal.carts.reduce((n,c)=>n+c.picks.length,0))+' ردیف</p></div>':''}${cartGroups}${tracking?'<p class="hint compact-purchase-note">پس از خرید در فروشگاه، هر ردیف را خودتان علامت بزنید. این علامت به معنی تأیید پرداخت نیست.</p>':''}</div><div class="product-results-grid">${details}</div>${checkoutSection(lines,!provisional&&proposal?.carts.length===1)}${provisional?'':baskets.larger_deferred?'<section class="card"><button type="button" class="secondary" data-calculate-larger>بررسی مقدار بیشتر با قیمت واحد کمتر</button></section>':largerPanel(proposal,baskets.larger)}${comparisonPanel(baskets)}${exclusionPanel()}`;
  if(proposal){
   const picks=proposal.carts.flatMap(c=>c.picks),known=picks.every(p=>p.product.regular_verified!==false&&Number.isSafeInteger(p.product.regular_price)&&p.product.regular_price>=0);
   const regularTotal=picks.reduce((n,p)=>n+p.quantity*p.product.regular_price,0),row=document.createElement('small');
   row.className='summary-regular-total';
   row.innerHTML='<span>جمع قیمت کالاها بدون تخفیف</span>: '+(known?'<bdi data-no-translate>'+money(regularTotal)+'</bdi> <span>تومان</span>':'<span>نامعلوم</span>');
   $('results').querySelector('.summary-price').append(row);
  }
  appendResumeButton();
  $('results').querySelector('[data-retry-recovered]')?.addEventListener('click',()=>calculate(false));
  $('results').querySelector('[data-resume-proof]')?.addEventListener('click',()=>{const run=optimizationRun;if(!run?.paused||run.stopped)return;run.paused=false;$('proof-paused')?.remove();$('results').setAttribute('aria-busy','true');window.CartwiseSearchProgress?.optimizing(true);run.resumeProof?.();});
  $('results').querySelector('[data-calculate-larger]')?.addEventListener('click',()=>calculate(false,true));
  $('retry-missing')?.addEventListener('click',()=>start(false,true));
  $('review-shopping-list')?.addEventListener('click',()=>showTab('list'));
  $('results').querySelectorAll('[data-restore-item]').forEach(b=>b.onclick=()=>{const item=requested.find(i=>i.id===b.dataset.restoreItem),key=b.dataset.restoreKey;if(item&&isExcluded(item,key)){toggleProduct(item,key);calculate(false);}});
  wireModes();
  $('results').querySelectorAll('[data-store-choice]').forEach(b=>b.onchange=()=>{if(b.checked)pendingExcluded.delete(b.dataset.storeChoice);else pendingExcluded.add(b.dataset.storeChoice);});
  $('results').querySelector('[data-update-optimization]').onclick=()=>{
   if(excludedStores.size===pendingExcluded.size&&[...excludedStores].every(k=>pendingExcluded.has(k))){$('results').querySelector('.store-filter').open=false;return;}
   chooseOptimization(()=>{$('results').querySelector('.store-filter').open=false;excludedStores=new Set(pendingExcluded);for(const i of requested)if(selected[i.id]&&![...cmp.options(i,rows(i)),...cmp.options(i,rows(i),true)].some(p=>p.key===selected[i.id])){delete selected[i.id];delete quantities[i.id];}});
  };
  wireProductCards();
  if(proposal&&window.CartwiseShareText){
   const shareButton=document.createElement('button');shareButton.type='button';shareButton.className='secondary';shareButton.id='share-basket';shareButton.textContent='اشتراک متن پیشنهاد خرید';
   $('results').querySelector('.basket-summary').append(shareButton);
   shareButton.onclick=()=>{const tr=s=>window.CartwiseI18n?.text(s)||s;
    const out=[tr('برآورد قیمت و هزینه‌های خوانده‌شده')];if(proposal.unknown_fees)out.push(tr('تا روشن شدن هزینه‌های نامعلوم، ارزان‌تر بودن مبلغ نهایی این پیشنهاد قابل تأیید نیست.'));
    if(partial||missing.length||!proposal.complete)out.push(tr('بررسی کامل نشده'));
    if(proposal.price_unknown)out.push(tr('قیمت پس از شگفت‌انگیز برای بعضی اقلام نامعلوم است؛ مبلغ نهایی این پیشنهاد تأیید نشده است.'));
    for(const cart of proposal.carts){out.push('',cart.name||tr('نامعلوم'));for(const p of cart.picks)out.push(p.product.title+' × '+p.quantity);out.push(money(cart.known_total)+' '+tr('تومان'));}
    if(missing.length){out.push('',tr('بررسی چند قلم باقی مانده'),...missing.map(i=>i.name));}
    out.push('',tr('جمع')+': '+money(total)+' '+tr('تومان'));
    window.CartwiseShareText(out.join('\n'));
   };
  }
  wirePurchaseAndBudget(proposal);updateListStatus();
  const renderBudgetComparison=()=>window.CartwisePendingUX?.renderComparison?.({baskets,mode:proposalMode,items:requested,partial,time:Date.parse(lastResult.captured_at),recalculate:()=>{}});
  // Budget is a display-only setting: never re-run the solver or rebuild purchase checks.
  renderBudgetComparison();prepareImages($('results'));saveRecoveryBasket(baskets);
  if(sheet.open&&activeItem){const item=requested.find(i=>i.id===activeItem.id);if(!item)sheet.close();else{const list=sheet.querySelector('#choice-list'),top=list.scrollTop;refreshChoiceData(item);paintChoices();list.scrollTop=top;}}
  const upcoming=allProducts.filter(p=>p.amazing).map(p=>p.amazing_expires_at).filter(t=>Number.isFinite(t)&&t>Date.now());
  if(resumeView)upcoming.push(...resumeView.plan.reused.map(e=>e.time+900000).filter(t=>t>Date.now()));
  if(upcoming.length)expiryTimer=setTimeout(()=>{calculate(false);if(sheet.open){for(const p of activeChoices)p.unit_price=cmp.unitPrice(p);activeChoices.sort((a,b)=>(a.unit_price??Infinity)-(b.unit_price??Infinity));paintChoices();}},Math.min(2147483647,Math.max(1,Math.min(...upcoming)-Date.now()+30)));
  plan=proposal?{status:'multi-store-estimate',optimal:false,total,carts:proposal.carts}:null;$('export-plan').hidden=true;if(reveal)showTab('results');if(!provisional&&!baskets.searching&&!baskets.memory_limited&&!baskets.recovered)message(missing.length?'گزینه‌های بعضی اقلام نیاز به بررسی دارند.':'مقایسه آماده است؛ مقدار خرید و انتخاب‌ها را مرور کنید.',!!missing.length);
 }
 render();
})();
