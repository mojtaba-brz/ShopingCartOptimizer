/* Shared opt-in watch manager; no modifications to the active shopping list. */
(function(){
 'use strict';
 if(!window.CartwiseRetailer||!window.CartwiseSmartOffers||!window.CartwiseWatchStore||!window.CartwiseWatchObservation)return;
 const retailer=window.CartwiseRetailer;
 const nativeStorage=typeof retailer.readSmartWatches==='function'&&typeof retailer.saveSmartWatches==='function';
 let expected='';
 const storage=nativeStorage?{
  getItem(key){
   expected=retailer.readSmartWatches()||'';
   // Migrate old draft-build watches only after a successful durable write.
   const legacy=localStorage.getItem(key);
   if(legacy){
    if(!expected&&retailer.saveSmartWatches('',legacy))expected=legacy;
    if(expected)localStorage.removeItem(key);
   }
   return expected||null;
  },
  setItem(key,value){if(!retailer.saveSmartWatches(expected,value))throw Error('ذخیره پایش کامل نشد؛ دوباره تلاش کنید.');expected=value;},
  removeItem(key){this.getItem(key);this.setItem(key,'');localStorage.removeItem(key);}
 }:localStorage;
 const store=CartwiseWatchStore(CartwiseSmartOffers.evaluate,storage);
 const observation=CartwiseWatchObservation({comparison:CartwiseComparison,pricing:CartwisePricing,types:CartwiseTypes,basket:CartwiseBasket,checkout:CartwiseCheckout});
 const native=typeof retailer.watchSearch!=='function',notificationKey='cartwise.smart-watches.notifications.v1';
 const notificationsOptedIn=()=>nativeStorage?retailer.smartWatchNotificationsOptIn()===true:localStorage.getItem(notificationKey)==='true';
 function setNotificationOptIn(value){
  if(nativeStorage)retailer.setSmartWatchNotificationsOptIn(value);
  else if(value)localStorage.setItem(notificationKey,'true');else localStorage.removeItem(notificationKey);
 }
 const notificationsAvailable=()=>native?retailer.offerNotificationsEnabled?.()===true:'Notification'in window&&Notification.permission==='granted';
 const tr=s=>window.CartwiseI18n?.text(s)||s;
 const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=action;return b;};
 const launcher=button('پایش هوشمند قیمت‌ها',open);launcher.id='smart-watch-open';$('tab-list').querySelector('.section-heading').append(launcher);
 const sheet=document.createElement('dialog');sheet.id='smart-watch-dialog';sheet.className='choice-sheet';sheet.setAttribute('aria-label','پایش هوشمند قیمت‌ها');
 sheet.innerHTML='<header class="choice-header"><h3>پایش هوشمند قیمت‌ها</h3><button type="button" class="quiet" data-close aria-label="بستن">×</button></header><section class="choice-search"><p data-limits class="hint"></p><p data-status role="status"></p><button type="button" class="secondary" data-notification hidden>فعال کردن اعلان پیشنهادها</button><details data-create><summary>افزودن کالا یا سبد خرید</summary><form data-form><label>لیست خرید<select name="source"></select></label><label>نوع پایش<select name="kind"><option value="product">کالا</option><option value="basket">سبد خرید</option></select></label><label data-product>کالا<select name="item"></select></label><label data-unit>واحد قیمت<select name="unit"><option value="g">کیلوگرم</option><option value="ml">لیتر</option><option value="count">عدد</option><option value="sheet">برگ دولا</option></select></label><label data-mode hidden>حد فروشگاه<select name="mode"><option value="best">بدون محدودیت</option><option value="single">۱ فروشگاه</option><option value="two">۲ فروشگاه</option><option value="three">۳ فروشگاه</option></select></label><label data-payment hidden>روش پرداخت<select name="payment"><option value="installments">چهار قسط</option><option value="cash">نقدی</option></select></label><label>قیمت هدف (تومان)<input name="target" type="number" min="1" step="1"></label><label>کاهش قیمت نسبت به تاریخچه (%)<input name="discount" type="number" min="1" max="100" step="1" value="15" required></label><label>فاصله بررسی (ساعت)<input name="interval" type="number" min="1" max="168" step="1" value="6" required></label><button class="primary" type="submit">افزودن به پایش</button></form></details><div data-watches></div></section>';
 document.body.append(sheet);
 const form=sheet.querySelector('[data-form]'),list=sheet.querySelector('[data-watches]'),status=sheet.querySelector('[data-status]'),notify=sheet.querySelector('[data-notification]');
 sheet.querySelector('[data-close]').onclick=()=>sheet.close();
 sheet.querySelector('[data-limits]').textContent=nativeStorage?'اندروید بررسی خودکار را در پس‌زمینه و با اجازهٔ سیستم انجام می‌دهد؛ زمان دقیق تضمین نمی‌شود. در برنامه باز، جست‌وجوهای منطبق شما نیز ثبت می‌شوند.':native?'در این نسخه، پایش اندروید فقط از جست‌وجوهای تازه و منطبق شما به‌روزرسانی می‌شود.':'تا زمانی که رابط برنامه باز است، جست‌وجوی خودکار انجام می‌شود؛ در زمان بسته بودن برنامه انجام نمی‌شود. قیمت‌ها برآورد فروشگاه‌اند.';
 let sources=[],running=null,pending=null;
 const unitLabels={g:'کیلوگرم',ml:'لیتر',count:'عدد',sheet:'برگ دولا'};
 const statuses={'target':'قیمت هدف پیدا شد','historical-discount':'پیشنهاد مناسب پیدا شد','learning':'در حال جمع‌آوری تاریخچه','not-low-enough':'هنوز پیشنهاد مناسبی نیست','cooldown':'پیشنهاد تکراری','queued':'در صف بررسی','checking':'در حال بررسی','incomplete':'نتیجه قابل مقایسه کامل نیست','error':'بررسی ناموفق بود','cancelled':'بررسی متوقف شد','challenge':'نیاز به تأیید انسانی؛ پایش متوقف شد'};
 function delivery(){try{return observation.context(JSON.parse(retailer.savedDelivery()||'{}'));}catch{return null;}}
 function idle(){return !busy&&!document.body.classList.contains('search-running')&&$('results')?.getAttribute('aria-busy')!=='true';}
 function fill(select,rows){select.replaceChildren();for(const [v,label] of rows){const o=document.createElement('option');o.value=v;o.textContent=label;select.append(o);}}
 function updateItems(){const source=sources[Number(form.elements.source.value)];fill(form.elements.namedItem('item'),(source?.items||[]).map((i,n)=>[n,i.name]));}
 function toggleKind(){const product=form.elements.kind.value==='product';for(const name of ['product','unit'])sheet.querySelector('[data-'+name+']').hidden=!product;for(const name of ['mode','payment'])sheet.querySelector('[data-'+name+']').hidden=product;}
 function open(){
  try{
   const saved=JSON.parse(localStorage.getItem('cartwise.lists.v1')||'[]');
   sources=[{name:'لیست فعلی',items:state.items.map(i=>({...i}))},...(Array.isArray(saved)?saved.filter(x=>Array.isArray(x.items)).map(x=>({name:x.name,items:x.items})):[])];
   fill(form.elements.source,sources.map((x,n)=>[n,x.name]));updateItems();toggleKind();render();
   if(!sheet.open)sheet.showModal();
  }catch(e){message('خواندن پایش قیمت‌ها کامل نشد.',true);}
 }
 form.elements.source.onchange=updateItems;form.elements.kind.onchange=toggleKind;
 function targetValue(value){if(value==='')return null;const n=Number(value)*10;if(!Number.isSafeInteger(n)||n<=0)throw Error('قیمت هدف معتبر نیست.');return n;}
 form.onsubmit=e=>{
  e.preventDefault();
  try{
   const source=sources[Number(form.elements.source.value)],kind=form.elements.kind.value,ctx=delivery();
   if(!ctx)throw Error('ابتدا نشانی تحویل را تأیید کنید.');
   const raw=kind==='product'?[source?.items[Number(form.elements.namedItem('item').value)]]:source?.items;
   if(!raw?.length||raw.some(i=>!i))throw Error('ابتدا کالایی به لیست خرید اضافه کنید.');
   const items=raw.map(i=>({name:i.name,query:CartwiseComparison.query(i.name)||i.name,quantity:i.quantity,department:CartwiseTypes.item(i)}));
   store.add({kind,context:ctx,items,label:(kind==='product'?items[0].name:source.name).slice(0,120),unit:form.elements.unit.value,mode:form.elements.mode.value,payment:form.elements.payment.value,target:targetValue(form.elements.target.value),discountPercent:Number(form.elements.discount.value),intervalHours:Number(form.elements.interval.value)},id());
   status.textContent='پایش افزوده شد.';form.reset();updateItems();toggleKind();sheet.querySelector('[data-create]').open=false;render();
   if(!native)void tick();
  }catch(error){status.textContent=error.message;}
 };
 function line(parent,tag,value){const e=document.createElement(tag);e.textContent=value;parent.append(e);return e;}
 function section(parent,key,title){
  const d=document.createElement('details');d.dataset.watchSection=key;parent.append(d);line(d,'summary',title);return d;
 }
 function dated(at){return new Date(at).toLocaleString(document.documentElement.lang||'fa-IR');}
 const price=n=>money(n)+' تومان';
 function offerLine(parent,p){
  const row=document.createElement('div');row.className='watch-offer-line';parent.append(row);
  line(row,'strong',p.title).dataset.noTranslate='';
  if(p.merchant)line(row,'p',p.merchant).dataset.noTranslate='';
  line(row,'p','تعداد بسته: '+p.quantity+' · مبلغ کالا: '+price(p.subtotal));
  if(p.amazingQuantity)line(row,'small','تعداد شگفت‌انگیز: '+p.amazingQuantity);
 }
 function offerDetails(card,w){
  const a=w.lastAlert,d=section(card,'offer','جزئیات آخرین پیشنهاد');d.dataset.offerDetails='';
  line(d,'p','زمان مشاهده: '+dated(a.observedAt));
  line(d,'p','این پیشنهاد تاریخی است؛ قیمت و موجودی را پیش از خرید دوباره بررسی کنید.');
  if(a.baseline!==null){
   line(d,'p','میانه قیمت قبلی: '+price(a.baseline));
   if(a.baseline>a.amount)line(d,'p','صرفه‌جویی نسبت به میانه: '+Math.round(1000*(a.baseline-a.amount)/a.baseline)/10+'٪');
  }
  if(a.reason==='target')line(d,'p','قیمت هدف پیدا شد');
  if(a.details?.kind==='product'){
   offerLine(d,a.details.line);line(d,'p','هزینه ارسال در قیمت واحد لحاظ نشده است.');
  }else if(a.details?.kind==='basket'){
   for(const [index,o] of a.details.orders.entries()){
    const order=document.createElement('section');order.className='watch-order';d.append(order);
    line(order,'h5','سفارش '+(index+1));if(o.merchant)line(order,'strong',o.merchant).dataset.noTranslate='';
    for(const p of o.lines)offerLine(order,p);
    line(order,'p','مبلغ کالاها: '+price(o.subtotal));
    line(order,'p','هزینه ارسال: '+price(o.delivery));
    line(order,'p','سایر هزینه‌ها: '+price(o.other));
    if(o.installment)line(order,'p','کارمزد اقساط: '+price(o.installment));
    line(order,'strong','مبلغ سفارش: '+price(o.total));
   }
  }else line(d,'p','جزئیات این مشاهده ذخیره نشده است.');
 }
 function render(){
  const expanded=new Set([...list.querySelectorAll('details[open][data-watch-section]')].map(e=>e.closest('[data-watch-id]').dataset.watchId+'|'+e.dataset.watchSection));
  const watches=store.load(),ctx=delivery();list.replaceChildren();
  launcher.textContent='پایش هوشمند قیمت‌ها'+(watches.length?' ('+watches.length+')':'');
  if(!watches.length)line(list,'p','هنوز کالا یا سبدی برای پایش انتخاب نشده است.');
  for(const w of watches){
   const card=document.createElement('article');card.className='card';card.dataset.watchId=w.id;list.append(card);
   line(card,'h4',w.label).dataset.noTranslate='';
   const basis=w.kind==='product'?' / '+unitLabels[w.unit]:' · '+w.items.length+' قلم';
   line(card,'p',w.kind==='product'?'کالا'+basis:'سبد خرید'+basis);
   line(card,'p',w.target===null?'قیمت هدف: تعیین نشده':'قیمت هدف: '+money(w.target)+' تومان'+(w.kind==='product'?basis:''));
   const latest=w.history.at(-1);
   if(latest)line(card,'p','آخرین مشاهده: '+money(latest.amount)+' تومان'+(w.kind==='product'?basis:'')+' · '+dated(latest.at));
   if(w.lastAlert)line(card,'p','آخرین پیشنهاد: '+money(w.lastAlert.amount)+' تومان · '+dated(w.lastAlert.at)+' · قیمت تاریخی؛ پیش از خرید بررسی کنید.');
   if(w.lastAlert)offerDetails(card,w);
   if(w.history.length){
    const history=section(card,'history','تاریخچه قیمت');history.dataset.priceHistory='';
    for(const h of [...w.history].reverse())line(history,'p',dated(h.at)+' · '+price(h.amount)+(w.kind==='product'?basis:''));
   }
   line(card,'p',w.paused?'متوقف':w.context!==ctx?'نشانی فعلی با نشانی پایش متفاوت است':tr(statuses[w.lastStatus]||'در انتظار بررسی'));
   const controls=document.createElement('div');controls.className='reset-actions';card.append(controls);
   const act=fn=>()=>{try{fn();render();}catch(e){status.textContent=e.message;}};
   controls.append(button(w.paused?'ادامه پایش':'توقف پایش',act(()=>{store.pause(w.id,!w.paused);if(!w.paused&&running?.id===w.id)void retailer.cancelWatchSearch?.();})));
   if(!native){const b=button('بررسی اکنون',()=>void check(w.id));b.disabled=!!running||w.paused||w.context!==ctx;controls.append(b);}
   else if(nativeStorage){const b=button('درخواست بررسی پس‌زمینه',act(()=>{store.queue(w.id);status.textContent='بررسی در صف است؛ پس از خروج از برنامه، اندروید زمان اجرا را تعیین می‌کند.';}));b.disabled=w.paused||w.context!==ctx;controls.append(b);}
   controls.append(button('حذف',act(()=>{if(confirm('این پایش و تاریخچه قیمت آن حذف شود؟')){store.remove(w.id);if(running?.id===w.id)void retailer.cancelWatchSearch?.();}})));
   const details=section(card,'settings','تنظیمات پایش');
   const edit=document.createElement('form');edit.innerHTML='<label>قیمت هدف (تومان)<input name="target" type="number" min="1" step="1"></label><label>حد کاهش قیمت (%)<input name="discount" type="number" min="1" max="100" step="1" required></label><label>فاصله بررسی (ساعت)<input name="interval" type="number" min="1" max="168" step="1" required></label><button class="secondary">ذخیره تنظیمات</button>';details.append(edit);
   edit.elements.target.value=w.target===null?'':w.target/10;edit.elements.discount.value=w.discountPercent;edit.elements.interval.value=w.intervalHours;
   edit.onsubmit=e=>{e.preventDefault();act(()=>store.edit(w.id,{target:targetValue(edit.elements.target.value),discountPercent:Number(edit.elements.discount.value),intervalHours:Number(edit.elements.interval.value)}))();};
   for(const d of card.querySelectorAll('details[data-watch-section]'))d.open=expanded.has(w.id+'|'+d.dataset.watchSection);
  }
  notify.hidden=native?typeof retailer.requestOfferNotifications!=='function':!('Notification'in window);
  notify.textContent=notificationsOptedIn()?'غیرفعال کردن اعلان پیشنهادها':'فعال کردن اعلان پیشنهادها';
  notify.setAttribute('aria-pressed',String(notificationsOptedIn()));
 }
 function refreshNotifications(){try{status.textContent=notificationsAvailable()?'اعلان فعال شد.':'اجازه اعلان داده نشد؛ اعلان‌های داخل برنامه همچنان ثبت می‌شوند.';render();}catch{}}
 notify.onclick=async()=>{
  try{
   if(notificationsOptedIn()){setNotificationOptIn(false);retailer.cancelSmartOfferNotification?.();status.textContent='اعلان سیستم غیرفعال شد.';render();return;}
   setNotificationOptIn(true);
   if(native){retailer.requestOfferNotifications();render();}
   else{await Notification.requestPermission();refreshNotifications();}
  }catch{status.textContent='اعلان سیستم در دسترس نیست.';}
 };
 function alive(w){return idle()&&delivery()===w.context&&store.load().some(x=>x.id===w.id&&!x.paused&&x.key===w.key);}
 async function process(w,result){
  const current=await observation.observe(w,result,{cancelled:()=>!alive(w)});
  if(!alive(w))return;
  if(!current){store.attempt(w.id,'incomplete');return;}
  const decision=store.record(w.id,current);
  if(!decision?.alert)return;
  // Persist the in-app alert first; system notifications are optional.
  store.delivered(w.id,current,Date.now(),decision);
  if(notificationsOptedIn()&&notificationsAvailable()){
   if(native){try{retailer.postSmartOfferNotification?.();}catch{}}
   else try{const notification=new Notification('سبدچین — پیشنهاد قیمت',{body:'یک پیشنهاد جدید در بخش پایش قیمت‌ها آماده است.',tag:'sabadchin-smart-offer-'+w.id});notification.onclick=()=>{window.focus();open();notification.close();};}catch{}
  }
  if(!sheet.open)message('پیشنهاد جدید در پایش هوشمند قیمت‌ها ثبت شد.');
 }
 async function check(watchId){
  if(native||running||!idle())return;
  let w;
  try{
   w=store.load().find(x=>x.id===watchId);if(!w||w.paused||w.context!==delivery())return;
   running=w;store.attempt(w.id,'checking');render();
   const items=w.items.map((i,n)=>({...i,id:'watch-'+n}));
   const result=await retailer.watchSearch(items);
   if(alive(w)){
    await process(w,result);
    for(const other of store.load().filter(x=>x.id!==w.id&&x.kind==='product'&&x.context===w.context&&store.due(x))){
     if(!idle())break;
     if(observation.inputs(other,result))await process(other,result);
    }
   }else store.attempt(w.id,'cancelled');
  }catch(e){
   if(w){const challenge=CartwiseSearchSession.failureKind(e.message)==='challenge';if(challenge){for(const x of store.load().filter(x=>!x.paused&&x.context===w.context)){store.attempt(x.id,'challenge');store.pause(x.id,true);}}else store.attempt(w.id,e.message==='cancelled'?'cancelled':'error');}
  }finally{running=null;try{render();}catch{}}
 }
 async function tick(){
  if(running||!idle())return;
  try{
   if(pending){
    const result=pending;pending=null;
    for(const w of store.load().filter(w=>!w.paused&&w.context===delivery())){
     if(!idle())break;if(!observation.inputs(w,result))continue;
     running=w;try{await process(w,result);}catch{store.attempt(w.id,'error');}finally{running=null;}
    }
    render();
   }
   if(!native&&!running&&idle()){
    const next=store.load().find(w=>w.context===delivery()&&store.due(w));
    if(next)await check(next.id);
   }
  }catch{running=null;}
 }
 // Only accepted interactive final results are eligible. Never consume a preview.
 window.CartwiseSmartWatch={accept:result=>{try{if(store.load().some(w=>!w.paused&&w.context===delivery()))pending=result;}catch{}},refresh:()=>void tick(),open,refreshNotifications,refreshView:()=>{try{render();}catch{}}};
 window.addEventListener('cartwise:live',()=>{try{render();}catch{}});
 window.addEventListener('storage',e=>{if(e.key==='cartwise.smart-watches.v1'||e.key===null)try{render();}catch{}});
 setInterval(()=>void tick(),30000);
 try{render();}catch{status.textContent='خواندن داده‌های پایش کامل نشد.';}
})();
