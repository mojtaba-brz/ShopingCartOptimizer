/* Optional, device-local shopping journal. Nothing is recorded automatically. */
(function(){
 'use strict';
 if(!document.body.classList.contains('automatic'))return;
 const key='cartwise.shopping-history.v1',suggestionKey='cartwise.history-suggestions.v1',limit=100,types=CartwiseTypes;
 const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
 const modes={best:'بهترین قیمت واحد',single:'یک فروشگاه در هر گروه',two:'حداکثر دو فروشگاه در هر گروه',three:'حداکثر سه فروشگاه در هر گروه'};
 const validMode=v=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(modes,v);
 const validReference=(r,t)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===5&&validMode(r.mode)&&validMode(r.currentMode)&&r.mode!==r.currentMode&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=t&&t-r.observedAt<900000&&Number.isSafeInteger(r.selected)&&r.selected>=0&&r.selected<=1e12&&Number.isSafeInteger(r.reference)&&r.reference>=0&&r.reference<=1e12;
 const cleanReference=r=>({mode:r.mode,currentMode:r.currentMode,observedAt:r.observedAt,selected:r.selected,reference:r.reference});
 // The native planner can be destroyed immediately after a user action.
 // Use a synchronous, private native save there; desktop retains localStorage.
 const native=typeof window.CartwiseAndroid?.savedShoppingHistory==='function'&&typeof window.CartwiseAndroid?.saveShoppingHistory==='function';
 const rawHistory=()=>native?(window.CartwiseAndroid.savedShoppingHistory()||localStorage.getItem(key)||'[]'):(localStorage.getItem(key)||'[]');
 const validItem=i=>i&&typeof i.name==='string'&&i.name.trim()&&i.name.length<=300&&Number.isInteger(i.quantity)&&i.quantity>=1&&i.quantity<=50&&Object.prototype.hasOwnProperty.call(types.labels,i.department);
 const validEntry=e=>e&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=100&&Number.isSafeInteger(e.time)&&e.time>0&&e.time<=8640000000000000&&Array.isArray(e.items)&&e.items.length>0&&e.items.length<=15&&e.items.every(validItem)&&amount(e.paid)&&(!Object.prototype.hasOwnProperty.call(e,'estimated')||amount(e.estimated))&&(!Object.prototype.hasOwnProperty.call(e,'reference')||validReference(e.reference,e.time))&&Object.keys(e).every(k=>['id','time','items','paid','estimated','reference'].includes(k));
 function validate(rows){
  if(!Array.isArray(rows)||rows.length>limit||rows.some(e=>!validEntry(e)||e.items.some(i=>Object.keys(i).length!==3||Object.keys(i).some(k=>!['name','quantity','department'].includes(k))))||new Set(rows.map(e=>e.id)).size!==rows.length)throw Error('خواندن تاریخچه خرید کامل نشد.');
  return rows.map(e=>({id:e.id,time:e.time,items:e.items.map(i=>({name:i.name,quantity:i.quantity,department:i.department})),paid:e.paid,...(e.estimated==null?{}:{estimated:e.estimated}),...(e.reference?{reference:cleanReference(e.reference)}:{})}));
 }
 function read(){return validate(JSON.parse(rawHistory()));}
 function write(rows){
  const raw=JSON.stringify(rows);
  if(native){
   if(!window.CartwiseAndroid.saveShoppingHistory(raw))throw Error('ذخیره‌سازی در دسترس نیست؛ از لیست پشتیبان بگیرید.');
   // Remove legacy WebView copy only after the native commit succeeds.
   localStorage.removeItem(key);
  }else if(rows.length)localStorage.setItem(key,raw);else localStorage.removeItem(key);
 }
 window.CartwiseHistoryBackup={read,validate,restore:rows=>write(validate(rows))};
 const button=document.createElement('button');button.type='button';button.className='secondary';button.id='open-shopping-history';button.textContent='تاریخچه خرید';
 $('item-form').closest('.card').append(button);
 const dialog=document.createElement('dialog');dialog.id='shopping-history';dialog.className='choice-sheet';dialog.setAttribute('aria-labelledby','history-title');
 dialog.innerHTML='<header class="choice-header"><h3 id="history-title">تاریخچه خرید</h3><button type="button" class="icon-button" data-history-close aria-label="بستن">×</button></header><div class="choice-search"><p class="hint">تاریخچه اختیاری و فقط روی همین دستگاه است. تنها با ثبت دستی شما ذخیره می‌شود.</p><form id="history-save"><label>مبلغ واقعی پرداخت‌شده (تومان، اختیاری)<input id="history-paid" type="number" min="0" max="100000000000" step="1" inputmode="numeric"></label><label>مبلغ برآوردی (تومان، اختیاری)<input id="history-estimated" type="number" min="0" max="100000000000" step="1" inputmode="numeric"></label><button type="button" class="secondary" id="history-use-estimate">استفاده از برآورد فعلی</button><label>سبد مرجع (اختیاری)<select id="history-reference"><option value="">بدون سبد مرجع</option></select></label><p class="hint">فقط مقایسه برآوردهای هم‌مقدار ثبت می‌شود، نه صرفه‌جویی واقعی.</p><p class="hint">لیست درخواست‌ها ثبت می‌شود، نه کالاهای تأییدشده در رسید فروشگاه.</p><button type="submit" class="primary">ثبت لیست فعلی در تاریخچه</button></form><p id="history-status" role="status"></p><button type="button" class="secondary" id="history-backup">پشتیبان‌گیری همراه تاریخچه</button><button type="button" class="secondary" id="history-clear">پاک کردن تاریخچه خرید</button></div><div class="choice-list"><h3>خلاصه مبالغ ثبت‌شده</h3><div id="history-summary"></div><h3>مقایسه برآورد و پرداخت</h3><div id="history-comparison"></div><h3>اختلاف برآورد با سبدهای مرجع</h3><div id="history-reference-summary"></div><h3>مبالغ ماهانه ثبت‌شده</h3><div id="history-months"></div><h3>پیشنهاد از خریدهای ثبت‌شده</h3><label class="checkbox"><input id="history-suggestions-enabled" type="checkbox">نمایش پیشنهادهای خرید تکراری</label><div id="history-suggestions"></div><h3>خریدهای ثبت‌شده</h3><div id="history-rows"></div></div>';
 document.body.append(dialog);
 const status=s=>{$('history-status').textContent=s;};
 const tr=s=>window.CartwiseI18n?.text(s)||s;
 const num=(n,decimals=0)=>window.CartwiseI18n?.number(n,decimals)??String(n);
 function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
 function action(label,fn){const b=el('button',label,'secondary');b.type='button';b.onclick=fn;return b;}
 function snapshot(){
  if(busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');
  if($('item-form').elements.name.value.trim())throw Error('ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.');
  commitShoppingDraft();
  const items=state.items.map(i=>({name:i.name,quantity:i.quantity,department:types.item(i)}));
  if(!items.length||items.length>15||!items.every(validItem))throw Error('ابتدا لیست خرید را وارد کنید.');
  return items;
 }
 let referenceOptions=[],copiedEstimate=null;
 const estimateField=$('history-estimated');
 estimateField.addEventListener('input',()=>{copiedEstimate=null;});
 function refreshReferences(){const select=$('history-reference');select.textContent='';const none=el('option','بدون سبد مرجع');none.value='';select.append(none);referenceOptions=(window.CartwiseHistoryReferences?.()||[]).filter(r=>validReference(r,Date.now()));for(const r of referenceOptions){const o=el('option',tr(modes[r.mode])+' · '+num(r.reference/10,1)+' '+tr('تومان'));o.value=r.mode;o.setAttribute('data-no-translate','');select.append(o);}select.disabled=!referenceOptions.length;}
 function paint(){
  const rows=read(),summary=$('history-summary'),suggestions=$('history-suggestions'),list=$('history-rows');
  // Keep the renderer compatible with older bundled Android WebViews.
  summary.textContent='';suggestions.textContent='';list.textContent='';
  const amounts=rows.filter(e=>e.paid!==null),paired=amounts.filter(e=>e.estimated!=null),comparison=$('history-comparison'),months=$('history-months');comparison.textContent='';months.textContent='';
  const value=n=>num(n)+' '+tr('تومان');
  const totals=entries=>({paid:entries.reduce((s,e)=>s+e.paid,0),estimated:entries.reduce((s,e)=>s+e.estimated,0)});
  if(paired.length){const t=totals(paired);comparison.append(el('p',tr('ثبت دارای هر دو مبلغ:')+' '+num(paired.length)),el('p',tr('جمع برآورد:')+' '+value(t.estimated)),el('p',tr('جمع پرداخت:')+' '+value(t.paid)),el('p',tr('اختلاف پرداخت و برآورد:')+' '+value(t.paid-t.estimated)));}else comparison.append(el('p','برای مقایسه، هر دو مبلغ را ثبت کنید.','hint'));
  comparison.append(el('p','اختلاف پرداخت و برآورد، صرفه‌جویی تأییدشده نیست.','hint'));
  const references=rows.filter(e=>e.reference),referenceSummary=$('history-reference-summary');referenceSummary.textContent='';
  if(references.length){const difference=references.reduce((s,e)=>s+e.reference.reference-e.reference.selected,0);referenceSummary.append(el('p',tr('تعداد مقایسه‌های ثبت‌شده:')+' '+num(references.length)),el('p',tr('جمع اختلاف برآورد با مرجع:')+' '+num(difference/10,1)+' '+tr('تومان')));}else referenceSummary.append(el('p','سبد مرجع ثبت نشده است.','hint'));
  referenceSummary.append(el('p','این اختلاف برآوردی است؛ پرداخت واقعی و صرفه‌جویی قطعی نیست.','hint'));
  const grouped=new Map();for(const e of amounts){const d=new Date(e.time),k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');grouped.set(k,(grouped.get(k)||0)+e.paid);}
  for(const [month,total] of [...grouped].sort((a,b)=>b[0].localeCompare(a[0]))){const p=el('p'),label=el('bdi',month);label.setAttribute('data-no-translate','');p.append(label,document.createTextNode(' · '+value(total)));months.append(p);}
  if(!months.children.length)months.append(el('p','مبلغ واقعی ثبت نشده است.','hint'));
  const enabled=localStorage.getItem(suggestionKey)!=='off';$('history-suggestions-enabled').checked=enabled;
  summary.append(el('p',tr('جمع مبالغ واردشده:')+' '+num(amounts.reduce((sum,e)=>sum+e.paid,0))+' '+tr('تومان')),el('p',num(amounts.length)+' '+tr('ثبت دارای مبلغ واقعی')+' / '+num(rows.length)));
  summary.append(el('p','مبالغ به‌صورت دستی وارد شده‌اند؛ صرفه‌جویی یا پرداخت تأییدشده محاسبه نمی‌شود.','hint'));
  const freq=new Map();
  for(const entry of rows){const seen=new Set();for(const i of entry.items){const k=types.norm(i.name)+'|'+i.department;if(seen.has(k))continue;seen.add(k);const prev=freq.get(k);freq.set(k,{item:i,count:(prev?.count||0)+1});}}
  for(const {item,count} of [...freq.values()].filter(x=>enabled&&x.count>=2).sort((a,b)=>b.count-a.count).slice(0,10)){
   const row=el('article',undefined,'saved-list-row'),name=el('bdi',item.name);name.setAttribute('data-no-translate','');row.append(name,action('افزودن به لیست',()=>{try{
    if(busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');
    if($('item-form').elements.name.value.trim())throw Error('ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.');
    if(state.items.length>=15)throw Error('در این نسخه می‌توانید حداکثر ۱۵ قلم کالا اضافه کنید.');
    commitShoppingDraft();state.items.push({id:id(),name:item.name,quantity:1,department:item.department});save();dialog.close();showTab('list');
   }catch(e){status(e.message);}}));suggestions.append(row);
  }
  if(enabled&&!suggestions.children.length)suggestions.append(el('p','پیشنهاد پس از ثبت حداقل دو خرید مشابه نمایش داده می‌شود.','hint'));
  for(const entry of rows.slice().reverse()){
   const row=el('article',undefined,'card'),when=el('p',new Date(entry.time).toLocaleString());when.setAttribute('data-no-translate','');row.append(when);
   const detail=el('ul');for(const i of entry.items){const line=el('li',i.name+' × '+num(i.quantity));line.setAttribute('data-no-translate','');detail.append(line);}row.append(detail);
   row.append(el('p',entry.paid===null?tr('مبلغ واقعی ثبت نشده است.'):tr('مبلغ واردشده:')+' '+num(entry.paid)+' '+tr('تومان')));
   if(entry.estimated!=null)row.append(el('p',tr('مبلغ برآوردی:')+' '+value(entry.estimated)));
   if(entry.reference){const r=entry.reference,p=el('p',tr(modes[r.mode])+' − '+tr(modes[r.currentMode])+': '+num((r.reference-r.selected)/10,1)+' '+tr('تومان'));p.setAttribute('data-no-translate','');row.append(p);row.append(el('p',tr('برآورد سبد مرجع:')+' '+num(r.reference/10,1)+' '+tr('تومان')),el('p',tr('برآورد سبد منتخب:')+' '+num(r.selected/10,1)+' '+tr('تومان')));}
   row.append(action('حذف',()=>{try{if(!confirm(tr('این ثبت از تاریخچه حذف شود؟')))return;write(read().filter(e=>e.id!==entry.id));paint();}catch(e){status(e.message);}}));
   list.append(row);
  }
  if(!rows.length)list.append(el('p','هنوز خریدی ثبت نشده است.','hint'));
  $('history-clear').disabled=!rows.length;
 }
 button.onclick=()=>{if(busy)return;status('');$('history-paid').value='';estimateField.value='';copiedEstimate=null;$('history-use-estimate').disabled=window.CartwiseHistoryEstimateSnapshot?.()==null;try{refreshReferences();paint();}catch(e){status(e.message);$('history-clear').disabled=false;}dialog.showModal();};
 dialog.querySelector('[data-history-close]').onclick=()=>dialog.close();
 $('history-use-estimate').onclick=()=>{const e=window.CartwiseHistoryEstimateSnapshot?.();if(e&&amount(e.value)&&e.value!==null){copiedEstimate={...e};estimateField.value=String(e.value);status('');}else status('برآورد قابل مقایسه در دسترس نیست.');};
 $('history-suggestions-enabled').onchange=()=>{try{localStorage.setItem(suggestionKey,$('history-suggestions-enabled').checked?'on':'off');paint();}catch(e){status(e.message);}};
 $('history-save').onsubmit=e=>{e.preventDefault();try{
  const rows=read();if(rows.length>=limit)throw Error('تاریخچه پر است؛ ابتدا یک ثبت را حذف کنید.');
  const raw=$('history-paid').value,paid=raw===''?null:Number(raw);if(paid!==null&&(!Number.isSafeInteger(paid)||paid<0||paid>100000000000))throw Error('مبلغ معتبر وارد کنید.');
  const rawEstimate=$('history-estimated').value,estimated=rawEstimate===''?null:Number(rawEstimate);if(!amount(estimated))throw Error('مبلغ معتبر وارد کنید.');
  const items=snapshot(),entry={id:id(),time:Date.now(),items,paid};if(copiedEstimate){const fresh=window.CartwiseHistoryEstimateSnapshot?.();if(!fresh||JSON.stringify(fresh)!==JSON.stringify(copiedEstimate)||estimated!==copiedEstimate.value)throw Error('برآورد فعلی دیگر معتبر نیست؛ دوباره مقایسه کنید یا مبلغ را دستی وارد کنید.');}if(estimated!==null)entry.estimated=estimated;const chosen=$('history-reference').value;if(chosen){const offered=referenceOptions.find(r=>r.mode===chosen),fresh=(window.CartwiseHistoryReferences?.()||[]).find(r=>r.mode===chosen);if(!offered||!fresh||JSON.stringify(offered)!==JSON.stringify(fresh)||!validReference(fresh,entry.time))throw Error('سبد مرجع دیگر معتبر نیست؛ دوباره مقایسه کنید.');entry.reference=cleanReference(fresh);}if(!validEntry(entry))throw Error('خواندن تاریخچه خرید کامل نشد.');
  write([...rows,entry]);$('history-paid').value='';estimateField.value='';copiedEstimate=null;refreshReferences();paint();status('خرید در تاریخچه ثبت شد.');
 }catch(e){status(e.message);}};
 $('history-backup').onclick=()=>{try{downloadBackup(true);}catch(e){status(e.message);}};
 $('history-clear').onclick=()=>{if(!confirm(tr('همه ثبت‌های تاریخچه خرید حذف شوند؟')))return;try{write([]);paint();status('تاریخچه خرید پاک شد.');}catch(e){status(e.message);}};
})();
