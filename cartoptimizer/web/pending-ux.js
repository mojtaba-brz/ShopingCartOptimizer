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
 function prefs(raw){const p=raw&&typeof raw==='object'?raw:{};return {department:departments.includes(p.department)?p.department:'auto',quantity:validQty(p.quantity)?p.quantity:1,group:p.group===true,mode:['best','single','two','three'].includes(p.mode)?p.mode:'current'};}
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
 prefCard.insertAdjacentHTML('beforeend','<form id="shopping-preferences-form"><label>نوع فروشگاه پیش‌فرض<select id="preferred-department"><option value="auto">تشخیص خودکار</option></select></label><label>تعداد پیش‌فرض<input id="preferred-count" type="number" min="1" max="50" step="1"></label><label>حالت مقایسه پیش‌فرض<select id="preferred-mode"><option value="current">حفظ حالت فعلی</option><option value="best">بهترین قیمت واحد</option><option value="single">یک فروشگاه در هر گروه</option><option value="two">حداکثر دو فروشگاه در هر گروه</option><option value="three">حداکثر سه فروشگاه در هر گروه</option></select></label><label class="checkbox"><input type="checkbox" id="preferred-group">گروه‌بندی بر اساس نوع فروشگاه</label><button class="secondary" type="submit">ذخیره تنظیمات</button></form>');
 settings.append(prefCard);for(const d of departments.filter(x=>x!=='all_mart')){const o=element('option',CartwiseTypes.labels[d]);o.value=d;$('preferred-department').append(o);}
 const getPrefs=()=>prefs(load(prefsKey,{}));api.preferences=getPrefs;
 function applyPrefs(){const p=getPrefs();$('preferred-department').value=p.department;$('preferred-count').value=p.quantity;$('preferred-mode').value=p.mode;$('preferred-group').checked=p.group;const g=$('group-shopping-list');if(g){g.checked=p.group;g.dispatchEvent(new Event('change'));}}
 $('shopping-preferences-form').onsubmit=e=>{e.preventDefault();try{const p={department:$('preferred-department').value,quantity:Number($('preferred-count').value),mode:$('preferred-mode').value,group:$('preferred-group').checked};if(!validQty(p.quantity))throw Error('تعداد باید بین ۱ و ۵۰ باشد.');put(prefsKey,prefs(p));applyPrefs();prefStatus.textContent='ذخیره شد.';}catch(error){prefStatus.textContent=error.message;}};
 $('group-shopping-list')?.addEventListener('change',()=>{try{const p=getPrefs();if(p.group!==$('group-shopping-list').checked)put(prefsKey,{...p,group:$('group-shopping-list').checked});}catch{}});
 root.CartwiseWorkspaceReady.then(applyPrefs);
 // Recovery stores only unsaved user input and a marker, never partial product data.
 const recover=card('بازیابی ورودی خرید');recover.id='recover-shopping-draft';recover.hidden=true;const recoverText=element('p');recover.append(recoverText);itemForm.closest('.card').before(recover);
 let recovery=cleanDraft(load(draftKey,{})),restoring=false,searchActive=false,previousInterrupted=recovery.search;
 function draft(){const expanded=$('entry-count-field')?.hidden===false;return cleanDraft({name:itemForm.elements.name.value,bulk:$('bulk-entry-text')?.value||'',count:expanded?Number($('entry-count')?.value||1):1,size:expanded?$('entry-size')?.value:'',unit:expanded?$('entry-unit')?.value:'g',expanded,search:searchActive||previousInterrupted});}
 function persistDraft(){if(restoring)return;try{const next=draft();if(!recover.hidden&&!next.name&&!next.bulk&&!next.expanded){next.name=recovery.name;next.bulk=recovery.bulk;next.count=recovery.count;next.size=recovery.size;next.unit=recovery.unit;next.expanded=recovery.expanded;}if(next.name||next.bulk||next.expanded||next.search)put(draftKey,next);else localStorage.removeItem(draftKey);recovery=next;}catch{}}
 api.searchStarted=()=>{if(searchActive)return;searchActive=true;persistDraft();};api.searchFinished=()=>{if(!searchActive)return;searchActive=false;previousInterrupted=false;persistDraft();};
 function showRecovery(){if(recovery&&typeof recovery==='object'&&(recovery.name||recovery.bulk||recovery.expanded||recovery.search)){recover.hidden=false;recoverText.textContent=recovery.search?'جست‌وجوی قبلی ممکن است کامل نشده باشد؛ برای نتیجه تازه دوباره جست‌وجو کنید.':'ورودی ذخیره‌نشده از اجرای قبلی موجود است.';}}
 recover.append(action('بازیابی ورودی',()=>{if(busy||itemForm.elements.name.value.trim()||$('bulk-entry-text')?.value.trim())return;restoring=true;itemForm.elements.name.value=typeof recovery.name==='string'?recovery.name.slice(0,300):'';if($('bulk-entry-text'))$('bulk-entry-text').value=typeof recovery.bulk==='string'?recovery.bulk.slice(0,6000):'';if(recovery.expanded&&$('entry-count-field')?.hidden)$('toggle-entry-count').click();if($('entry-count'))$('entry-count').value=String(recovery.count);if($('entry-size'))$('entry-size').value=recovery.size;if($('entry-unit'))$('entry-unit').value=recovery.unit;previousInterrupted=false;restoring=false;recover.hidden=true;persistDraft();}),action('صرف‌نظر',()=>{recovery=cleanDraft({});previousInterrupted=false;recover.hidden=true;persistDraft();}));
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
  const budgetKey='cartwise.shopping-budget.v1',budget=load(budgetKey,null),fresh=Number.isFinite(time)&&Date.now()-time>=0&&Date.now()-time<900000;
  const comparisons=compareModes(baskets,mode,items,partial||!fresh,budget),panel=card('مقایسه سبد مرجع و بودجه');panel.id='reference-budget-comparison';
  const modes={best:'بهترین قیمت واحد',single:'یک فروشگاه در هر گروه',two:'حداکثر دو فروشگاه در هر گروه',three:'حداکثر سه فروشگاه در هر گروه'};
  const labels=[];
  function localize(node,format){node.setAttribute('data-no-translate','');const refresh=()=>{node.textContent=format();};labels.push(refresh);refresh();return node;}
  if(comparisons.reference.length){hint(panel,'مقایسه برآوردها برای مقدار خرید یکسان، با هزینه‌های خوانده‌شده؛ صرفه‌جویی واقعی تأیید نشده است.');for(const r of comparisons.reference){const row=element('p');localize(row,()=>tr(modes[r.mode])+' · '+money(r.total)+' '+tr('تومان')+' · '+tr('اختلاف سبد مرجع با سبد فعلی:')+' '+money(r.difference)+' '+tr('تومان'));panel.append(row);}}else hint(panel,'سبد مرجع قابل مقایسه در دسترس نیست.');
  const editorExists=!!$('shopping-budget-input')||!!$('list-budget-input');
  if(!editorExists){const label=element('label','بودجه خرید (تومان)'),field=element('input');field.type='number';field.min='1';field.max='100000000000';field.step='1';field.inputMode='numeric';field.id='alternative-budget-input';field.value=Number.isSafeInteger(budget)&&budget>0?String(budget/10):'';label.append(field);panel.append(label,action('ذخیره بودجه',()=>{try{const n=Number(field.value);if(!Number.isSafeInteger(n)||n<1||n>1e11)throw Error('مبلغ معتبر وارد کنید.');put(budgetKey,n*10);recalculate();}catch(e){message(e.message,true);}}),action('حذف بودجه',()=>{localStorage.removeItem(budgetKey);recalculate();}));}
  if(Number.isSafeInteger(budget)&&budget>0){panel.append(element('h4','گزینه‌های در محدوده بودجه'));if(!comparisons.alternatives.length)hint(panel,'گزینه ارزان‌تر و قابل مقایسه در محدوده بودجه پیدا نشد.');for(const r of comparisons.alternatives){const b=action('',()=>{const control=document.querySelector('[data-proposal-mode='+r.mode+']');if(control&&!control.disabled)control.click();});localize(b,()=>tr(modes[r.mode])+' · '+money(r.total)+' '+tr('تومان'));panel.append(b);}}
  const results=$('results'),existing=results.querySelector('#reference-budget-comparison'),before=results.querySelector('.mode-comparison');if(existing)existing.replaceWith(panel);else if(before)before.after(panel);else results.append(panel);
  refreshComparisonLocale=()=>{if(panel.isConnected)labels.forEach(refresh=>refresh());else refreshComparisonLocale=()=>{};};
 };
 // Explicit list exchange: no address, history, prices, identity, network or background sync.
 const share=element('dialog');share.id='collaborative-list';share.className='choice-sheet';share.setAttribute('aria-label','تبادل لیست خرید');const inner=element('div');inner.className='choice-search';share.append(inner);inner.append(element('h3','تبادل لیست خرید'));hint(inner,'فقط نام، تعداد و نوع کالا منتقل می‌شود. همگام‌سازی خودکار وجود ندارد.');const shareInput=element('textarea');shareInput.id='collaborative-list-text';shareInput.dir='auto';shareInput.maxLength=20000;shareInput.rows=8;shareInput.setAttribute('aria-label','متن لیست اشتراکی');inner.append(shareInput);const shareStatus=status(inner),preview=element('ul');shareStatus.id='collaborative-list-status';shareStatus.setAttribute('aria-atomic','true');preview.id='collaborative-list-preview';shareInput.setAttribute('aria-describedby',shareStatus.id);inner.append(preview);
 let reviewed=null;function review(){reviewed=validateShared(shareInput.value);preview.textContent='';for(const i of reviewed){const li=element('li',i.name+' × '+i.quantity);li.setAttribute('data-no-translate','');preview.append(li);}shareStatus.textContent='لیست را پیش از افزودن بررسی کنید.';importButton.disabled=false;}
 shareInput.oninput=()=>{reviewed=null;preview.textContent='';shareStatus.textContent='';importButton.disabled=true;};
 const reviewButton=action('بررسی لیست دریافتی',()=>{try{review();}catch(e){reviewed=null;preview.textContent='';importButton.disabled=true;shareStatus.textContent=e.message;}});reviewButton.setAttribute('aria-controls',preview.id);const importButton=action('افزودن لیست دریافتی',importReviewed);importButton.disabled=true;importButton.setAttribute('aria-describedby',shareStatus.id);
 inner.append(action('کپی متن',async()=>{try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(shareInput.value);else{shareInput.focus();shareInput.select();if(!document.execCommand('copy'))throw Error('متن را انتخاب و کپی کنید.');}shareStatus.textContent='متن کپی شد.';}catch{shareInput.focus();shareInput.select();shareStatus.textContent='متن را انتخاب و کپی کنید.';}}),reviewButton,importButton,action('بستن',()=>share.close()));document.body.append(share);
 // Send only the canonical exchange schema, never the surrounding workspace.
 const sendButton=action('ارسال لیست با برنامه دیگر',async()=>{
  try{
   if(busy)return;
   const raw=shared(validateShared(shareInput.value));
   if(typeof root.CartwiseAndroid?.shareShoppingList==='function'){
    if(!root.CartwiseAndroid.shareShoppingList(raw))throw Error('ارسال لیست در دسترس نیست؛ متن را کپی کنید.');
   }else if(typeof navigator.share==='function'){
    await navigator.share({text:raw});
   }else{shareInput.focus();shareInput.select();shareStatus.textContent='ارسال لیست در دسترس نیست؛ متن را کپی کنید.';}
  }catch(e){if(e.name!=='AbortError')shareStatus.textContent=e.message;}
 });
 sendButton.id='send-collaborative-list';inner.append(sendButton);
 function importReviewed(){try{if(busy||!reviewed||JSON.stringify(reviewed)!==JSON.stringify(validateShared(shareInput.value)))throw Error('ابتدا لیست دریافتی را بررسی کنید.');if(itemForm.elements.name.value.trim())throw Error('ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.');if(state.items.length+reviewed.length>15)throw Error('در این نسخه می‌توانید حداکثر ۱۵ قلم کالا اضافه کنید.');commitShoppingDraft();state.items.push(...reviewed.map(i=>({...i,id:id()})));save();share.close();}catch(e){shareStatus.textContent=e.message;}}

 const exchangeButton=action('تبادل لیست خرید',guarded(()=>{const incoming=root.CartwiseAndroid?.takeIncomingShoppingList?.();shareInput.value=incoming?shared(validateShared(incoming)):state.items.length?shared(state.items.map(i=>({...i,department:CartwiseTypes.item(i)}))):'';reviewed=null;preview.textContent='';shareStatus.textContent=incoming?'لیست دریافت شد؛ آن را پیش از افزودن بررسی کنید.':'';importButton.disabled=true;share.showModal();shareInput.focus({preventScroll:true});}));exchangeButton.id='open-collaborative-list';exchangeButton.setAttribute('aria-haspopup','dialog');exchangeButton.setAttribute('aria-controls',share.id);itemForm.after(exchangeButton);share.addEventListener('close',()=>{reviewed=null;importButton.disabled=true;if(exchangeButton.isConnected&&exchangeButton.getClientRects().length)exchangeButton.focus({preventScroll:true});});
 // Voice entry delegates to the user's existing keyboard, no microphone permission requested by SabadChin.
 itemForm.after(action('ورود صوتی با صفحه‌کلید',guarded(()=>{itemForm.elements.name.focus();message('اگر صفحه‌کلید شما ورودی صوتی دارد، میکروفون آن را بزنید و متن را پیش از افزودن بررسی کنید.');})));
 // Optional local browser OCR. Never upload an image; no fallback to a remote recognition API.
 const imageButton=action('خواندن متن تصویر',guarded(()=>{if(typeof root.TextDetector!=='function'||root.CartwiseAndroid){message('تشخیص متن محلی در این دستگاه در دسترس نیست؛ متن را با ابزار دستگاه استخراج و در افزودن چند کالا بچسبانید.');return;}const f=element('input');f.type='file';f.accept='image/png,image/jpeg,image/webp';f.onchange=async()=>{let bitmap;try{const file=f.files?.[0];if(!file||file.size>10000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('تصویر معتبر انتخاب کنید.');bitmap=await createImageBitmap(file);if(bitmap.width*bitmap.height>16000000)throw Error('تصویر معتبر انتخاب کنید.');const rows=await new root.TextDetector().detect(bitmap);if(busy)return;const field=$('bulk-entry-text');if(field.value.trim()&&!confirm(tr('متن فعلی جایگزین شود؟')))return;field.value=rows.map(r=>String(r.rawValue||'').trim()).filter(Boolean).join('\n').slice(0,6000);persistDraft();$('bulk-entry').click();}catch(e){message(e.message,true);}finally{bitmap?.close();}};f.click();}));itemForm.after(imageButton);
})(typeof globalThis!=='undefined'?globalThis:window);
