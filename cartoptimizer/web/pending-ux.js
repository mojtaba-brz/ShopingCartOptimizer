/* Local-only shopping tools. No credentials, account synchronization or automatic retailer writes. */
(function(root){
 'use strict';
 const departments=['supermarket','pastry','produce','meat_shop','bakery','pet_shop','all_mart'];
 const validName=(s,max=300)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
 const validQty=n=>Number.isInteger(n)&&n>=1&&n<=50;
 function point(s){if(typeof s!=='string')return false;const a=s.split('|');return a.length===2&&a.every(x=>x.trim()&&Number.isFinite(Number(x)))&&Math.abs(Number(a[0]))<=90&&Math.abs(Number(a[1]))<=180;}
 function address(r){return r&&validName(r.name,80)&&validName(r.location)&&point(r.coordinates)&&['on_demand','scheduled'].includes(r.shipment_type);}
 function validateAddresses(rows){if(!Array.isArray(rows)||rows.length>20||rows.some(r=>!address(r))||new Set(rows.map(r=>r.name)).size!==rows.length)throw Error('نشانی معتبر نیست.');return rows.map(r=>({name:r.name,location:r.location,coordinates:r.coordinates,shipment_type:r.shipment_type}));}
 function validateShared(raw){if(typeof raw!=='string'||raw.length>20000)throw Error('فهرست اشتراکی معتبر نیست.');const data=JSON.parse(raw);if(!data||data.schema!=='sabadchin-list-1'||Object.keys(data).length!==2||!Array.isArray(data.items)||data.items.length<1||data.items.length>15||data.items.some(i=>!i||Object.keys(i).length!==3||!validName(i.name)||!validQty(i.quantity)||!departments.includes(i.department)))throw Error('فهرست اشتراکی معتبر نیست.');return data.items.map(i=>({name:i.name,quantity:i.quantity,department:i.department}));}
 function shared(items){return JSON.stringify({schema:'sabadchin-list-1',items:items.map(i=>({name:i.name,quantity:i.quantity,department:i.department}))},null,2);}
 function prefs(raw){const p=raw&&typeof raw==='object'?raw:{};return {department:departments.includes(p.department)?p.department:'auto',quantity:validQty(p.quantity)?p.quantity:1,group:p.group===true,mode:p.mode==='best'?'unlimited':['current','unit','unlimited','single','two','three'].includes(p.mode)?p.mode:'unlimited',payment:p.payment==='cash'?'cash':'installments'};}
 function comparable(proposal,items){if(!proposal?.complete||proposal.unknown_fees!==0||proposal.price_unknown!==0||!Number.isSafeInteger(proposal.total)||proposal.total<0||!Array.isArray(proposal.picks)||!Array.isArray(items)||!items.length)return null;
  const quantities=new Map();
  for(const p of proposal.picks){if(!items.some(i=>i.id===p.item_id))return null;const isPhysical=p.target!=null,unit=isPhysical?p.unit:'count',qty=isPhysical?p.total:p.consumer_total,target=isPhysical?p.target:p.consumer_target;if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(target)||target<=0||!['g','ml','count'].includes(unit))return null;const previous=quantities.get(p.item_id);if(previous&&(previous.unit!==unit||previous.target!==target))return null;quantities.set(p.item_id,{unit,target,qty:(previous?.qty||0)+qty});}
  if(quantities.size!==items.length||[...quantities.values()].some(p=>p.qty<p.target))return null;
  return JSON.stringify(items.map(i=>[i.id,quantities.get(i.id)]));
 }
 function compareModes(baskets,mode,items,partial,budget){if(partial||baskets?.bounded)return {reference:[],alternatives:[]};const active=baskets?.[mode],signature=comparable(active,items);if(!signature)return {reference:[],alternatives:[]};
  const reference=[],alternatives=[];for(const k of ['best','single','two','three']){if(k===mode)continue;const p=baskets[k];if(comparable(p,items)!==signature)continue;reference.push({mode:k,total:p.total,difference:p.total-active.total});if(Number.isSafeInteger(budget)&&budget>0&&p.total<=budget&&p.total<active.total)alternatives.push({mode:k,total:p.total});}
  return {reference,alternatives};
 }
 function cleanDraft(value){
  const v=value&&typeof value==='object'&&!Array.isArray(value)?value:{},units=['g','kg','ml','l','count'];
  const name=typeof v.name==='string'?v.name.slice(0,300):'',bulk=typeof v.bulk==='string'?v.bulk.slice(0,6000):'',count=validQty(v.count)?v.count:1,unit=units.includes(v.unit)?v.unit:'g';
  const size=typeof v.size==='string'&&v.size.length<=20&&/^\d+(?:\.\d{1,3})?$/.test(v.size)&&Number(v.size)>0&&Number(v.size)<=1000000&&(unit!=='count'||Number.isInteger(Number(v.size)))?v.size:'';
  const expanded=v.expanded===true||count!==1||size!=='';
  return {name,bulk,count:expanded?count:1,size:expanded?size:'',unit:expanded?unit:'g',expanded,search:v.search===true};
 }
 const api={point,address,validateAddresses,validateShared,shared,prefs,comparable,compareModes,cleanDraft};
 root.CartwisePendingUX=api;if(typeof module!=='undefined')module.exports=api;
 if(typeof document==='undefined'||!document.body.classList.contains('automatic'))return;
 const addressKey='cartwise.named-deliveries.v1',prefsKey='cartwise.shopping-preferences.v1',draftKey='cartwise.recoverable-draft.v1';
 const load=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}};
 const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
 const tr=s=>root.CartwiseI18n?.text(s)||s;
 const element=(tag,label)=>{const e=document.createElement(tag);if(label)e.textContent=label;return e;};
 const action=(label,fn)=>{const b=element('button',label);b.type='button';b.className='secondary';b.onclick=fn;return b;};
 const card=(title)=>{const e=element('section');e.className='card';e.append(element('h3',title));return e;};
 const status=(parent)=>{const e=element('p');e.setAttribute('role','status');parent.append(e);return e;};
 const hint=(parent,label)=>{const e=element('p',label);e.className='hint';parent.append(e);return e;};
 const guarded=fn=>async()=>{try{if(busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');await fn();}catch(e){message(e.message,true);}};
 const settings=$('tab-settings'),itemForm=$('item-form');
 // Named delivery points are explicitly saved; selecting a saved point goes through the normal verification path.
 const addresses=card('نشانی‌های ذخیره‌شده');addresses.id='named-addresses';const label=element('label','نام نشانی'),nameInput=element('input');nameInput.maxLength=80;nameInput.dir='auto';label.append(nameInput);addresses.append(label);
 hint(addresses,'نشانی فقط روی همین دستگاه ذخیره می‌شود و هنگام انتخاب دوباره بررسی خواهد شد.');
 const addressList=element('div'),addressStatus=status(addresses);const readAddresses=()=>validateAddresses(load(addressKey,[]));
 function paintAddresses(){addressList.textContent='';for(const r of readAddresses()){const row=element('article');row.className='saved-list-row';const title=element('bdi',r.name),detail=element('small',r.location);title.setAttribute('data-no-translate','');detail.setAttribute('data-no-translate','');row.append(title,detail,action('انتخاب',guarded(async()=>{if(!root.CartwiseRetailer.chooseSavedDelivery)throw Error('انتخاب نشانی ذخیره‌شده در این نسخه در دسترس نیست.');await root.CartwiseRetailer.chooseSavedDelivery(r.location,r.coordinates);addressStatus.textContent='نشانی برای بررسی دوباره ارسال شد.';})),action('حذف',guarded(()=>{put(addressKey,readAddresses().filter(x=>x.name!==r.name));paintAddresses();})));addressList.append(row);}}
 addresses.append(action('ذخیره نشانی فعلی',guarded(()=>{const d=JSON.parse(root.CartwiseRetailer.savedDelivery()||'{}'),r={name:nameInput.value.trim(),location:d.location,coordinates:d.coordinates,shipment_type:d.shipment_type};if(!address(r))throw Error('ابتدا موقعیت تحویل را انتخاب کنید.');const old=readAddresses();if(old.some(x=>x.name===r.name)&&!confirm(tr('نشانی با همین نام جایگزین شود؟')))return;const next=[...old.filter(x=>x.name!==r.name),r];put(addressKey,validateAddresses(next));nameInput.value='';paintAddresses();})),addressList);$('live-card').after(addresses);try{paintAddresses();}catch(e){addressStatus.textContent=e.message;}
 // Explicit preferences. No hidden product filters or automatic changes to current shopping rows.
 const prefCard=card('ترجیحات خرید'),prefStatus=status(prefCard);prefCard.id='shopping-preferences';
 prefCard.insertAdjacentHTML('beforeend','<form id="shopping-preferences-form"><label>نوع فروشگاه پیش‌فرض<select id="preferred-department"><option value="auto">تشخیص خودکار</option></select></label><label>تعداد پیش‌فرض<input id="preferred-count" type="number" min="1" max="50" step="1"></label><label>حالت مقایسه پیش‌فرض<select id="preferred-mode"><option value="current">حفظ حالت فعلی</option><option value="unit">کمترین قیمت واحد</option><option value="single">۱ فروشگاه</option><option value="two">۲ فروشگاه</option><option value="three">۳ فروشگاه</option><option value="unlimited">بدون محدودیت</option></select></label><label>روش پرداخت<select id="preferred-payment"><option value="installments">پرداخت چهارقسطی</option><option value="cash">پرداخت نقدی</option></select></label><label class="checkbox"><input type="checkbox" id="preferred-group">گروه‌بندی بر اساس نوع فروشگاه</label><button class="secondary" type="submit">ذخیره تنظیمات</button></form>');
 settings.append(prefCard);for(const d of departments.filter(x=>x!=='all_mart')){const o=element('option',CartwiseTypes.labels[d]);o.value=d;$('preferred-department').append(o);}
 const getPrefs=()=>prefs(load(prefsKey,{}));api.preferences=getPrefs;
 function applyPrefs(){const p=getPrefs();$('preferred-department').value=p.department;$('preferred-count').value=p.quantity;$('preferred-mode').value=p.mode;$('preferred-payment').value=p.payment;$('preferred-group').checked=p.group;const g=$('group-shopping-list');if(g){g.checked=p.group;g.dispatchEvent(new Event('change'));}}
 $('shopping-preferences-form').onsubmit=e=>{e.preventDefault();try{const p={department:$('preferred-department').value,quantity:Number($('preferred-count').value),mode:$('preferred-mode').value,payment:$('preferred-payment').value,group:$('preferred-group').checked};if(!validQty(p.quantity))throw Error('تعداد باید بین ۱ و ۵۰ باشد.');put(prefsKey,prefs(p));applyPrefs();prefStatus.textContent='ذخیره شد.';}catch(error){prefStatus.textContent=error.message;}};
 $('group-shopping-list')?.addEventListener('change',()=>{try{const p=getPrefs();if(p.group!==$('group-shopping-list').checked)put(prefsKey,{...p,group:$('group-shopping-list').checked});}catch{}});
 root.CartwiseWorkspaceReady.then(applyPrefs);
 // Recovery stores only unsaved user input and a marker, never partial product data.
 const recover=card('بازیابی ورودی خرید');recover.id='recover-shopping-draft';recover.hidden=true;const recoverText=element('p');recover.append(recoverText);itemForm.closest('.card').before(recover);
 let recovery=cleanDraft({...load(draftKey,{}),bulk:'',expanded:false,count:1,size:'',unit:'g'}),restoring=false,searchActive=false,previousInterrupted=recovery.search;
 function draft(){return cleanDraft({name:itemForm.elements.name.value,search:searchActive||previousInterrupted});}
 function persistDraft(){if(restoring)return;try{const next=draft();if(!recover.hidden&&!next.name&&!next.bulk&&!next.expanded){next.name=recovery.name;next.bulk=recovery.bulk;next.count=recovery.count;next.size=recovery.size;next.unit=recovery.unit;next.expanded=recovery.expanded;}if(next.name||next.bulk||next.expanded||next.search)put(draftKey,next);else localStorage.removeItem(draftKey);recovery=next;}catch{}}
 api.searchStarted=()=>{if(searchActive)return;searchActive=true;persistDraft();};api.searchFinished=()=>{if(!searchActive)return;searchActive=false;previousInterrupted=false;persistDraft();};
 function showRecovery(){if(recovery&&typeof recovery==='object'&&(recovery.name||recovery.bulk||recovery.expanded||recovery.search)){recover.hidden=false;recoverText.textContent=recovery.search?'جست‌وجوی قبلی ممکن است کامل نشده باشد؛ برای نتیجه تازه دوباره جست‌وجو کنید.':'ورودی ذخیره‌نشده از اجرای قبلی موجود است.';}}
 recover.append(action('بازیابی ورودی',()=>{if(busy||itemForm.elements.name.value.trim())return;restoring=true;itemForm.elements.name.value=typeof recovery.name==='string'?recovery.name.slice(0,300):'';previousInterrupted=false;restoring=false;recover.hidden=true;persistDraft();}),action('صرف‌نظر',()=>{recovery=cleanDraft({});previousInterrupted=false;recover.hidden=true;persistDraft();}));
 document.addEventListener('input',e=>{if(itemForm.contains(e.target)||['bulk-entry-text','entry-count','entry-size','entry-unit'].includes(e.target.id))persistDraft();});
 document.addEventListener('change',e=>{if(e.target.id==='entry-unit')persistDraft();});
 $('toggle-entry-count')?.addEventListener('click',persistDraft);
 document.addEventListener('submit',e=>{if(e.target===itemForm||e.target.closest('#bulk-entry-dialog'))queueMicrotask(persistDraft);});
 root.CartwiseWorkspaceReady.then(showRecovery);
 // Search marker updates come only from the accepted automatic job lifecycle.
 // Comparison output is derived from existing solver modes, not a new optimisation objective.
 let refreshComparisonLocale=()=>{};
 document.addEventListener('cartwise:language',()=>refreshComparisonLocale());
 api.renderComparison=({baskets,mode,items,partial,time,recalculate})=>{
  const budget=null,fresh=Number.isFinite(time)&&Date.now()-time>=0&&Date.now()-time<900000;
  const comparisons=compareModes(baskets,mode,items,partial||!fresh,budget),panel=card('مقایسه سبد مرجع');panel.id='reference-budget-comparison';
  const modes={best:'بدون محدودیت',single:'۱ فروشگاه',two:'۲ فروشگاه',three:'۳ فروشگاه'};
  const labels=[];
  function localize(node,format){node.setAttribute('data-no-translate','');const refresh=()=>{node.textContent=format();};labels.push(refresh);refresh();return node;}
  if(comparisons.reference.length){hint(panel,'مقایسه برآوردها برای مقدار خرید یکسان، با هزینه‌های خوانده‌شده؛ صرفه‌جویی واقعی تأیید نشده است.');for(const r of comparisons.reference){const row=element('p');localize(row,()=>tr(modes[r.mode])+' · '+money(r.total)+' '+tr('تومان')+' · '+tr('اختلاف سبد مرجع با سبد فعلی:')+' '+money(r.difference)+' '+tr('تومان'));panel.append(row);}}else hint(panel,'سبد مرجع قابل مقایسه در دسترس نیست.');
  const results=$('results'),existing=results.querySelector('#reference-budget-comparison'),before=results.querySelector('.mode-comparison');if(existing)existing.replaceWith(panel);else if(before)before.append(panel);else if(results.querySelector('.excluded-products-panel'))results.insertBefore(panel,results.querySelector('.excluded-products-panel'));else results.append(panel);
  refreshComparisonLocale=()=>{if(panel.isConnected)labels.forEach(refresh=>refresh());else refreshComparisonLocale=()=>{};};
 };
})(typeof globalThis!=='undefined'?globalThis:window);
