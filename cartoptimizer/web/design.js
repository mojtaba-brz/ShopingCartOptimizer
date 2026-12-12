/* Shared shell: persistent navigation and one wide-screen shopping workspace. */
(function(){
 'use strict';
 const list=document.getElementById('tab-list'),results=document.getElementById('tab-results');
 const workspace=document.createElement('div');workspace.className='shopping-workspace';workspace.id='shopping-workspace';list.before(workspace);workspace.append(list,results);
 const original=showTab;let current=document.querySelector('.nav.active')?.dataset.tab||'list';
 const wide=matchMedia('(min-width:1280px)');
 function layout(){const combined=wide.matches&&!document.body.classList.contains('android-app');document.body.classList.toggle('wide-workspace',combined);workspace.dataset.open=String(['list','results'].includes(current));if(combined&&workspace.dataset.open==='true'){list.hidden=false;results.hidden=false;}else{list.hidden=current!=='list';results.hidden=current!=='results';}}
 showTab=function(name){original(name);current=name;document.body.dataset.view=name;document.querySelectorAll('.nav').forEach(n=>{if(n.dataset.tab===name)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');});layout();};
 wide.addEventListener('change',()=>showTab(current));document.addEventListener('DOMContentLoaded',()=>showTab(current));showTab(current);
 // Shopping, comparison and settings have the same meaning in every theme.
 const iconSets={"clean":{"list":"M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11l1 1 2-2 M13 11h3 M8 16l1 1 2-2 M13 16h3","results":"M3 9h18l-2 12H5z M7 9l4-6 M17 9l-4-6 M8 16h2 M14 13h2 M14 16h2 M14 19h2","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M4 10h24l-3 17H7z M9 10l5-7 M23 10l-5-7 M12 18l3 3 6-7"},"modern":{"list":"M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5 M8 18h8","results":"M4 20V4h3 M4 20h17 M8 17v-6h3v6z M13 17V8h3v9z M18 17V4h3v13z","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M4 10h24l-3 17H7z M9 10l5-7 M23 10l-5-7 M12 22v-5h3v5 M18 22v-9h3v9"},"royal":{"list":"M6 3h12l2 2v16H4V5z M8 3v3h8V3 M8 10h8 M8 14h8 M8 18h5","results":"M3 9h18l-2 12H5z M7 9l4-6 M17 9l-4-6 M8 13l1 5 M12 13v5 M16 13l-1 5 M5 16h14","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M4 10h24l-3 17H7z M9 10l5-7 M23 10l-5-7 M8 14h16 M8 22h16 M12 14v8 M20 14v8 M13 18l3 3 5-6"},"market":{"list":"M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11l1 1 2-2 M13 11h3 M8 16l1 1 2-2 M13 16h3","results":"M4 9h16l-2 12H6z M8 9V7a4 4 0 0 1 8 0v2 M8 13h8 M9 17h6 M12 13v7","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M4 12h24l-3 15H7z M9 12V9a7 7 0 0 1 14 0v3 M9 16h14 M10 21h12 M13 16v10 M19 16v10"},"soft":{"list":"M7 3h10q2 0 2 2v14q0 2-2 2H7q-2 0-2-2V5q0-2 2-2z M8 8l1 1 2-2 M13 8h3 M8 13l1 1 2-2 M13 13h3 M8 17h8","results":"M5 9Q3 9 4 12l2 7q0 2 2 2h8q2 0 2-2l2-7q1-3-1-3z M8 9V7a4 4 0 0 1 8 0v2 M9 15l2 2 4-5","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M6 11Q4 11 5 14l2 11Q7 27 10 27h12q3 0 3-2l2-11q1-3-1-3z M10 11V9a6 6 0 0 1 12 0v2 M12 19l3 3 6-7"},"pearl":{"list":"M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11l1 1 2-2 M13 11h3 M8 16l1 1 2-2 M13 16h3","results":"M3 9h18l-2 12H5z M7 9l4-6 M17 9l-4-6 M8 16h2 M14 13h2 M14 16h2 M14 19h2","settings":"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4","brand":"M6 11h20l-2 16H8z M11 11V8a5 5 0 0 1 10 0v3 M12 18h8 M12 22h5 M23 4l3 3-3 3-3-3z"}};
 // Familiar comparison and settings symbols across themes; basket brands remain theme-specific.
 for(const set of Object.values(iconSets)){
  set.results="M3 20h18 M5 17v-6h3v6z M10.5 17V7h3v10z M16 17V3h3v14z";
  // Rounded six-tooth gear, centred on (12,12) with an even stroke margin.
  set.settings="M8.066 5.942 Q8.375 5.721 8.721 5.564 L9.294 5.303 Q9.64 5.145 9.675 4.767 L9.828 3.122 Q9.863 2.743 10.243 2.743 L13.757 2.743 Q14.137 2.743 14.172 3.122 L14.325 4.767 Q14.36 5.145 14.706 5.303 L15.279 5.564 Q15.625 5.721 15.934 5.942 L16.447 6.308 Q16.756 6.528 17.102 6.37 L18.603 5.68 Q18.948 5.521 19.138 5.85 L20.895 8.893 Q21.085 9.222 20.775 9.442 L19.427 10.397 Q19.117 10.617 19.153 10.995 L19.214 11.622 Q19.25 12 19.214 12.378 L19.153 13.005 Q19.117 13.383 19.427 13.603 L20.775 14.558 Q21.085 14.778 20.895 15.107 L19.138 18.15 Q18.948 18.479 18.603 18.32 L17.102 17.63 Q16.756 17.472 16.447 17.692 L15.934 18.058 Q15.625 18.279 15.279 18.436 L14.706 18.697 Q14.36 18.855 14.325 19.233 L14.172 20.878 Q14.137 21.257 13.757 21.257 L10.243 21.257 Q9.863 21.257 9.828 20.878 L9.675 19.233 Q9.64 18.855 9.294 18.697 L8.721 18.436 Q8.375 18.279 8.066 18.058 L7.553 17.692 Q7.244 17.472 6.898 17.63 L5.397 18.32 Q5.052 18.479 4.862 18.15 L3.105 15.107 Q2.915 14.778 3.225 14.558 L4.573 13.603 Q4.883 13.383 4.847 13.005 L4.786 12.378 Q4.75 12 4.786 11.622 L4.847 10.995 Q4.883 10.617 4.573 10.397 L3.225 9.442 Q2.915 9.222 3.105 8.893 L4.862 5.85 Q5.052 5.521 5.397 5.68 L6.898 6.37 Q7.244 6.528 7.553 6.308 Z M15 12 A3 3 0 1 1 9 12 A3 3 0 1 1 15 12 Z";
 }
 const themeStyles={"ancient-iran":"royal","simple":"clean","modern":"modern","traditional":"market","rose":"soft","pearl":"pearl","pastel-blue":"soft","pastel-green":"soft","turquoise":"market","pomegranate":"royal"};
 const svg=(path,size=24)=>`<svg viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
 const brandIcon=document.querySelector('.brand-icon');
 for(const button of document.querySelectorAll('.nav')){const span=button.querySelector('span');if(span)span.className='nav-icon';}
 const sections={list:document.querySelector('#tab-list>.section-heading'),results:document.querySelector('#tab-results>.section-heading'),settings:document.querySelector('#tab-settings>.section-heading')};
 for(const [key,heading] of Object.entries(sections)){if(!heading)continue;const art=document.createElement('span');art.className='section-icon';art.dataset.icon=key;art.setAttribute('aria-hidden','true');heading.prepend(art);}
 for(const label of document.querySelectorAll('.theme-choice')){
  const id=label.querySelector('input').value,set=iconSets[themeStyles[id]||'clean'],swatch=label.querySelector('.theme-swatch');
  swatch.innerHTML=`<span class="sample-brand">${svg(set.brand,32)}</span><span class="sample-content"><span class="sample-line"></span><span class="sample-line short"></span><span class="sample-action">${svg(set.results)}</span></span>`;
  swatch.setAttribute('aria-hidden','true');
 }
 function appearanceIcons(){
  const theme=document.documentElement.dataset.theme,set=iconSets[themeStyles[theme]||'clean'];
  brandIcon.innerHTML=svg(set.brand,32);
  for(const button of document.querySelectorAll('.nav')){const path=set[button.dataset.tab],el=button.querySelector('.nav-icon');if(path&&el)el.innerHTML=svg(path);}
  for(const art of document.querySelectorAll('.section-icon'))art.innerHTML=svg(set[art.dataset.icon]);
 }
 document.addEventListener('cartwise:theme',appearanceIcons);appearanceIcons();
 // Measure the real fixed bars instead of assuming a fixed navigation height.
 const nav=document.querySelector('.sidebar nav'),actions=document.querySelector('.run-bar');
 function measureBars(){for(const [el,key] of [[nav,'--mobile-nav-height'],[actions,'--mobile-actions-height']]){const value=Math.ceil(el.getBoundingClientRect().height)+'px';if(document.documentElement.style.getPropertyValue(key)!==value)document.documentElement.style.setProperty(key,value);}}
 const bars=new ResizeObserver(measureBars);bars.observe(nav);bars.observe(actions);measureBars();
 const settings=document.getElementById('tab-settings');
 // Explicit multiline entry: never guess quantities from product names.
 const bulkButton=document.createElement('button');bulkButton.id='bulk-entry';bulkButton.type='button';bulkButton.className='secondary';bulkButton.textContent='افزودن چند کالا';bulkButton.hidden=true;
 const bulkDialog=document.createElement('dialog');bulkDialog.id='bulk-entry-dialog';bulkDialog.className='choice-sheet';bulkDialog.setAttribute('aria-labelledby','bulk-entry-title');
 bulkDialog.innerHTML='<header class="choice-header"><h3 id="bulk-entry-title">افزودن چند کالا</h3><button type="button" class="icon-button" data-close-bulk aria-label="بستن">×</button></header><form class="choice-search"><label for="bulk-entry-text">هر کالا در یک خط</label><textarea id="bulk-entry-text" dir="auto" rows="7" maxlength="6000" required></textarea><p class="hint">نام کالاها را بنویسید یا متن را بچسبانید. تعداد هر قلم ابتدا یک است و در لیست قابل تغییر است.</p><p role="status" class="hint" data-bulk-status></p><button type="submit" class="primary">افزودن به لیست</button></form>';
 document.body.append(bulkDialog);
 const bulkText=bulkDialog.querySelector('textarea'),bulkStatus=bulkDialog.querySelector('[data-bulk-status]');
 bulkButton.onclick=()=>{if(busy)return;bulkStatus.textContent='';bulkDialog.showModal();bulkText.focus();};
 bulkDialog.querySelector('[data-close-bulk]').onclick=()=>bulkDialog.close();
 bulkDialog.querySelector('form').onsubmit=e=>{
  e.preventDefault();if(busy){bulkStatus.textContent='ابتدا جست‌وجوی جاری را متوقف کنید.';return;}
  const names=bulkText.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(!names.length){bulkStatus.textContent='نام کالا را وارد کنید.';return;}
  if(names.some(name=>name.length>300)){bulkStatus.textContent='نام هر کالا باید حداکثر ۳۰۰ نویسه باشد.';return;}
  const pending=$('item-form').elements.name.value.trim();
  if(pending){bulkStatus.textContent='ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.';return;}
  if(state.items.length+names.length>15){bulkStatus.textContent='در این نسخه می‌توانید حداکثر ۱۵ قلم کالا اضافه کنید.';return;}
  try{commitShoppingDraft();}catch(error){bulkStatus.textContent=error.message;return;}
  state.items.push(...names.map(name=>({id:id(),name,quantity:1})));save();bulkText.value='';bulkDialog.close();bulkButton.focus();
 };
 // Named shopping lists stay in app storage, on both desktop and Android.
 const listsKey='cartwise.lists.v1',library=document.createElement('dialog');let deletedList=null;library.id='saved-lists';library.className='choice-sheet';library.setAttribute('aria-label','لیست‌های من');
 library.innerHTML='<header class="choice-header"><h3>لیست‌های من</h3><button type="button" class="icon-button" data-close-lists aria-label="بستن لیست‌ها">×</button></header><form class="choice-search" id="save-list-form"><label>نام لیست<input id="saved-list-name" dir="auto" required maxlength="80" placeholder="مثلاً خرید هفتگی"></label><button class="primary" type="submit">ذخیرهٔ لیست فعلی</button><button type="button" class="quiet" data-new-list>لیست جدید</button><p class="hint">ذخیره با نام یکسان، همان لیست را به‌روزرسانی می‌کند. لیست‌ها فقط روی این دستگاه می‌مانند.</p></form><p class="saved-list-message" role="status"></p><button type="button" class="secondary" data-undo-list hidden>بازگرداندن آخرین لیست حذف‌شده</button><div class="saved-list-rows"></div>';document.body.append(library);
 const listsButton=document.createElement('button');listsButton.type='button';listsButton.className='secondary';listsButton.id='my-lists';listsButton.textContent='لیست‌های من';list.querySelector('.section-heading').append(listsButton);
 function storedLists(){const rows=JSON.parse(localStorage.getItem(listsKey)||'[]');if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.name!=='string'||!r.name.trim()||r.name.length>80||!Array.isArray(r.items)||new Set(r.items.map(i=>i?.id)).size!==r.items.length||r.items.some(i=>!i||typeof i.id!=='string'||!i.id||typeof i.name!=='string'||!i.name.trim()||i.name.length>300||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>50)))throw Error('خواندن لیست‌های ذخیره‌شده کامل نشد.');return rows;}
 function listMessage(text,error=false){const el=library.querySelector('[role=status]');el.textContent=text;el.classList.toggle('error',error);}
 function paintLists(){
  try{const rows=storedLists();library.querySelector('[data-undo-list]').hidden=!deletedList;library.querySelector('.saved-list-rows').innerHTML=rows.length?rows.map((r,n)=>'<article class="saved-list-row"><div><strong dir="auto">'+escapeHTML(r.name)+'</strong><small>'+(window.CartwiseI18n?.number(r.items.length)??r.items.length)+' قلم کالا</small></div><button type="button" class="secondary" data-load-list="'+n+'">بارگذاری</button><button type="button" class="quiet danger" data-delete-list="'+n+'">حذف</button></article>').join(''):'<p class="empty">هنوز لیستی ذخیره نکرده‌اید.</p>';
   library.querySelectorAll('[data-load-list]').forEach(b=>b.onclick=()=>{if(busy){listMessage('ابتدا جست‌وجوی جاری را متوقف کنید.',true);return;}try{const row=storedLists()[Number(b.dataset.loadList)];if(!row)throw Error('لیست پیدا نشد.');deletedItem=null;state.items=JSON.parse(JSON.stringify(row.items));state.offers=[];$('saved-list-name').value=row.name;$('item-form').reset();window.CartwiseResetEntryQuantity?.();dirty.delete('item-form');save();library.close();showTab('list');message('لیست بارگذاری شد.');}catch(e){listMessage(e.message,true);}});
   library.querySelectorAll('[data-delete-list]').forEach(b=>b.onclick=()=>{try{const rows=storedLists(),index=Number(b.dataset.deleteList);if(!rows[index])throw Error('لیست پیدا نشد.');const [row]=rows.splice(index,1);localStorage.setItem(listsKey,JSON.stringify(rows));deletedList={row,index};paintLists();listMessage('لیست ذخیره‌شده حذف شد.');}catch{listMessage('ذخیره‌سازی در دسترس نیست؛ لیست‌ها تغییر نکردند.',true);}});
  }catch(e){listMessage(e.message,true);}
 }
 library.querySelector('[data-undo-list]').onclick=()=>{if(!deletedList)return;try{const rows=storedLists(),{row,index}=deletedList;if(rows.some(r=>r.name===row.name)){listMessage('لیستی با این نام وجود دارد؛ بازگردانی انجام نشد و هیچ لیستی تغییر نکرد.',true);return;}rows.splice(Math.min(index,rows.length),0,row);localStorage.setItem(listsKey,JSON.stringify(rows));deletedList=null;paintLists();listMessage('لیست حذف‌شده بازگردانده شد.');}catch{listMessage('ذخیره‌سازی در دسترس نیست؛ لیست‌ها تغییر نکردند.',true);}};
 library.querySelector('[data-new-list]').onclick=()=>{if(busy){listMessage('ابتدا جست‌وجوی جاری را متوقف کنید.',true);return;}if(confirm('لیست فعلی خالی شود؟ لیست‌های ذخیره‌شده باقی می‌مانند.')){$('saved-list-name').value='';replaceWorkspace(initialState());library.close();}};
 listsButton.onclick=()=>{listMessage('');paintLists();library.showModal();};library.querySelector('[data-close-lists]').onclick=()=>library.close();
 library.querySelector('form').onsubmit=e=>{e.preventDefault();try{if(busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');commitShoppingDraft();if(!state.items.length)throw Error('ابتدا لیست خرید را وارد کنید.');const name=$('saved-list-name').value.trim();if(!name)throw Error('نام لیست را وارد کنید.');const rows=storedLists(),entry={name,items:state.items.map(i=>({id:i.id,name:i.name,quantity:i.quantity,department:CartwiseTypes.item(i)}))},at=rows.findIndex(r=>r.name===name);if(at<0)rows.push(entry);else rows[at]=entry;localStorage.setItem(listsKey,JSON.stringify(rows));paintLists();listMessage('لیست داخل برنامه ذخیره شد.');}catch(e){listMessage(e.name==='QuotaExceededError'?'فضای ذخیره‌سازی دستگاه کافی نیست؛ لیست‌های قبلی حفظ شدند.':e.message,true);}};
 const utilities=document.createElement('details');utilities.className='card utility-actions';utilities.innerHTML='<summary>پشتیبان‌گیری فایلی (اختیاری)</summary><div class="utility-buttons"></div>';for(const id of ['import','export','reset','file'])utilities.querySelector('div').append(document.getElementById(id));settings.append(utilities);document.getElementById('demo').hidden=true;
 // The toolbar is now empty; retain only the desktop breadcrumb.
 document.querySelector('.topbar').classList.add('toolbar-empty');
 const language=document.createElement('label');language.className='locale-control';language.innerHTML='<span>زبان</span><select id="app-language" aria-label="زبان برنامه"><option value="fa">فارسی</option><option value="en">English</option><option value="ckb">کوردی · سۆرانی</option><option value="ku">Kurdî · Kurmancî</option><option value="az-Arab">تۆرکجه · آذربایجانی</option></select>';const languageCard=document.createElement('section');languageCard.className='card language-settings';languageCard.append(language);settings.prepend(languageCard);
 // Decorative settings icons do not change labels, tab order, or accessible names.
 const settingSymbols={
  language:"M3 5h12 M9 3v2 M5 5c0 5 4 9 10 11 M13 5c-1 6-4 9-10 12 M14 21l4-10 4 10 M15.5 18h5",
  address:"M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  theme:"M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1-3.7 1.5 1.5 0 0 1 1-2.8h2a4 4 0 0 0 4-4c0-4-4-7.5-9-7.5z M7 10h.1 M10 6h.1 M15 6h.1 M18 10h.1",
  font:"M3 20L9 4l6 16 M5 15h8 M16 10h5 M18.5 10v10 M16 20h5",
  book:"M12 6C8 3 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-2-1-6-1-10 2z M12 6v15",
  info:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M12 11v6 M12 7h.01",
  backup:"M4 13v7h16v-7 M12 3v12 M8 11l4 4 4-4",
  shield:"M12 2l9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6z M8 12l3 3 5-6",
  choice:"M4 6h16M4 12h16M4 18h16 M8 4v4 M16 10v4 M10 16v4"
 };
 function settingIcon(el,key){if(!el)return;el.classList.add('setting-title');const icon=document.createElement('span');icon.className='setting-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML=svg(settingSymbols[key]);el.prepend(icon);}
 settingIcon(language.querySelector('span'),'language');
 settingIcon(settings.querySelector('#live-card h3'),'address');
 settingIcon(settings.querySelector('#user-guide>div>details>summary'),'book');
 settingIcon(settings.querySelector('.theme-picker legend'),'theme');
 settingIcon(settings.querySelector('.font-settings h3'),'font');
 settingIcon(settings.querySelector('#manual-selection-policy')?.closest('section')?.querySelector('h3'),'choice');
 settingIcon(settings.querySelector('#app-version')?.closest('section')?.querySelector('h3'),'info');
 settingIcon(settings.querySelector('#terms-of-use h3'),'shield');
 settingIcon(utilities.querySelector('summary'),'backup');
 // Keep the entry row visible above the existing fixed bars; never hide navigation.
 const itemForm=document.getElementById('item-form');
 // Keep Settings controls in their existing DOM nodes and add visible section headings.
 function settingsGroup(title,nodes){const present=nodes.filter(Boolean);if(!present.length)return;const heading=document.createElement('h3');heading.className='settings-group-heading';heading.textContent=title;settings.append(heading,...present);}
 settingsGroup('تحویل و خرید',[$('live-card'),$('manual-selection-policy').closest('section')]);
 settingsGroup('ظاهر و زبان',[languageCard,$('follow-system-theme').closest('section'),settings.querySelector('.font-settings')]);
 settingsGroup('راهنما و پشتیبانی',[$('user-guide'),$('app-version').closest('section')]);
 settingsGroup('اطلاعات و حریم خصوصی',[$('terms-of-use'),settings.querySelector('.privacy'),utilities]);
 function openGuide(chapter){showTab('settings');$('user-guide-details').open=true;const target=$('guide-chapter-'+chapter);if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'start'});}}
 // An inline, dismissible first-use guide never blocks the shopping workflow.
 const intro=document.createElement('section');intro.className='card quick-start';intro.id='quick-start';intro.hidden=true;
 intro.innerHTML='<h3>شروع خرید با سبدچین</h3><ol><li>نام کالاها را وارد کنید.</li><li>نشانی و روش ارسال را در تنظیمات انتخاب کنید.</li><li>جستجو کنید و پیشنهاد خرید را بررسی کنید.</li></ol><div class="guidance-actions"><button type="button" class="secondary" data-guide-start>راهنما</button><button type="button" class="quiet" id="dismiss-quick-start">دیگر نمایش نده</button></div>';
 itemForm.closest('.card').before(intro);const introKey='cartwise.quick-start-dismissed.v1';let introDismissed=false;
 try{introDismissed=localStorage.getItem(introKey)==='1';}catch{}
 function updateIntro(){intro.hidden=introDismissed||state.items.length>0;}
 $('dismiss-quick-start').onclick=()=>{introDismissed=true;try{localStorage.setItem(introKey,'1');}catch{}updateIntro();itemForm.elements.name.focus();};
 intro.querySelector('[data-guide-start]').onclick=()=>openGuide(1);
 for(const [panel,chapter,label] of [[list,2,'راهنمای ساخت لیست'],[results,5,'راهنمای مقایسه قیمت‌ها']]){const button=document.createElement('button');button.type='button';button.className='quiet contextual-guide';button.textContent=label;button.onclick=()=>openGuide(chapter);panel.querySelector('.section-heading').append(button);}
 // Explicit optional entry count: preserve the default name-only form and quantity semantics.
 const countToggle=document.createElement('button');countToggle.type='button';countToggle.className='quiet';countToggle.id='toggle-entry-count';countToggle.textContent='تعیین تعداد هنگام افزودن';countToggle.setAttribute('aria-expanded','false');
 const countField=document.createElement('div');countField.id='entry-count-field';countField.hidden=true;countField.innerHTML='<label>تعداد درخواست<input id="entry-count" type="number" min="1" max="50" value="1" inputmode="numeric"></label><label>اندازه هر درخواست (اختیاری)<input id="entry-size" type="number" min="0.001" max="1000000" step="0.001" inputmode="decimal"></label><label>واحد اندازه<select id="entry-unit"><option value="g">گرم</option><option value="kg">کیلوگرم</option><option value="ml">میلی‌لیتر</option><option value="l">لیتر</option><option value="count">عدد</option></select></label><p class="hint">اندازه به نام کالا افزوده می‌شود؛ تعداد درخواست جداگانه است.</p>';countToggle.setAttribute('aria-controls',countField.id);
 countToggle.hidden=true;countField.hidden=true;countToggle.onclick=()=>{countField.hidden=!countField.hidden;countToggle.setAttribute('aria-expanded',String(!countField.hidden));if(countField.hidden)window.CartwiseResetEntryQuantity?.();if(!countField.hidden)$('entry-count').focus();};
 window.CartwiseEntryQuantity=()=>{if(countField.hidden)return 1;const n=Number($('entry-count').value);if(!Number.isInteger(n)||n<1||n>50){$('entry-count').focus();throw Error('تعداد باید بین ۱ و ۵۰ باشد.');}return n;};
 window.CartwiseEntryName=name=>{if(countField.hidden||$('entry-size').value==='')return name;if(!name)return name;const n=Number($('entry-size').value),unit=$('entry-unit').value,units={g:'گرم',kg:'کیلوگرم',ml:'میلی لیتر',l:'لیتر',count:'عدد'};if(!Number.isFinite(n)||n<=0||n>1000000||Math.abs(n*1000-Math.round(n*1000))>1e-6||unit==='count'&&!Number.isInteger(n)||!Object.prototype.hasOwnProperty.call(units,unit)){$('entry-size').focus();throw Error('اندازه معتبر وارد کنید.');}if(CartwisePackages.explicit(name)){$('entry-size').focus();throw Error('اندازه در نام کالا وجود دارد؛ اندازه جداگانه را پاک کنید.');}const combined=name+' '+n+' '+units[unit];if(combined.length>300)throw Error('نام کالا را وارد کنید.');return combined;};
 window.CartwiseResetEntryQuantity=()=>{$('entry-count').value='1';$('entry-size').value='';$('entry-unit').value='g';};
 // Local feedback draft: do not collect a shopping list, address, account or logs.
 const feedback=document.createElement('section');feedback.className='card';feedback.id='feedback-card';feedback.innerHTML='<h3>گزارش مشکل</h3><label>شرح مشکل<textarea id="feedback-description" rows="4" maxlength="2000" dir="auto"></textarea></label><p class="hint">فقط شرح مشکل و نسخه برنامه در متن گزارش قرار می‌گیرند. اطلاعات شخصی وارد نکنید.</p><button type="button" class="secondary" id="prepare-feedback">آماده‌سازی متن گزارش</button><textarea id="feedback-draft" rows="6" readonly hidden dir="auto" data-no-translate></textarea><p class="hint" id="feedback-instructions" hidden>متن را کپی و از راه تماس با ناشر ارسال کنید.</p>';
 $('app-version').closest('section').after(feedback);
 $('prepare-feedback').onclick=()=>{const description=$('feedback-description').value.trim();if(!description){$('feedback-description').focus();return;}const output=$('feedback-draft');output.value='SabadChin\n'+$('app-version').textContent.trim()+'\n\n'+description;output.hidden=false;$('feedback-instructions').hidden=false;output.focus();output.select();};
 // Screen-reader status without announcing every live calculation or stealing focus.
 $('message').setAttribute('role','status');$('message').setAttribute('aria-live','polite');$('message').setAttribute('aria-atomic','true');
 for(const panel of [list,results,settings]){const heading=panel.querySelector('.section-heading h2');heading.id=panel.id+'-heading';panel.setAttribute('aria-labelledby',heading.id);}
 const oldRenderGuidance=render;render=function(){oldRenderGuidance();updateIntro();};updateIntro();
 // Optional list tools: single-item entry remains unchanged.
 const tools=document.createElement('div');tools.className='shopping-tools';
 tools.innerHTML='<button type="button" class="secondary" id="shopping-shortcuts">میانبرهای خرید</button><button type="button" class="secondary" id="share-shopping-list">اشتراک متن لیست</button><label class="checkbox"><input type="checkbox" id="group-shopping-list">گروه‌بندی بر اساس نوع فروشگاه</label>';
 itemForm.after(tools);$('share-shopping-list').hidden=true;
 const shortcut=document.createElement('dialog');shortcut.id='shopping-shortcut-dialog';shortcut.className='choice-sheet';shortcut.setAttribute('aria-labelledby','shopping-shortcut-title');
 shortcut.innerHTML='<header class="choice-header"><h3 id="shopping-shortcut-title">میانبرهای خرید</h3><button type="button" class="icon-button" data-close-shortcuts aria-label="بستن">×</button></header><div class="choice-search"><form id="favorite-form"><label>نام کالا<input id="favorite-name" maxlength="300" required dir="auto"></label><button type="submit" class="secondary">افزودن به علاقه‌مندی‌ها</button></form><p role="alert"></p></div><div class="choice-list"><h3>علاقه‌مندی‌ها</h3><div id="favorite-rows"></div><h3>کالاهای پرتکرار در لیست‌های ذخیره‌شده</h3><div id="frequent-rows"></div></div>';
 document.body.append(shortcut);const favoritesKey='cartwise.favorites.v1';
 function favorites(){try{const a=JSON.parse(localStorage.getItem(favoritesKey)||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.trim()&&x.length<=300).slice(0,100):[];}catch{return [];}}
 function shortcutMessage(s){shortcut.querySelector('[role=alert]').textContent=s;}
 function addShortcut(name){if(busy)return;try{
  if(itemForm.elements.name.value.trim())throw Error('ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.');if(state.items.length>=15)throw Error('در این نسخه می‌توانید حداکثر ۱۵ قلم کالا اضافه کنید.');
  commitShoppingDraft();state.items.push({id:id(),name,quantity:1});save();shortcut.close();
 }catch(e){shortcutMessage(e.message);}}
 function paintShortcuts(){
  const fav=favorites(),freq=new Map();
  try{for(const r of storedLists()){const seen=new Set();for(const i of r.items){const k=CartwiseTypes.norm(i.name);if(!k||seen.has(k))continue;seen.add(k);const old=freq.get(k);freq.set(k,{name:i.name,count:(old?.count||0)+1});}}}catch{}
  const suggestions=[...freq.values()].filter(x=>x.count>=2).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)).slice(0,10);
  const row=(name,remove)=>`<div class="shopping-shortcut-row"><bdi data-no-translate>${escapeHTML(name)}</bdi><button type="button" class="secondary" data-add-shortcut="${escapeHTML(name)}">افزودن به لیست</button>${remove?`<button type="button" class="quiet" data-remove-favorite="${escapeHTML(name)}">حذف</button>`:''}</div>`;
  $('favorite-rows').innerHTML=fav.map(n=>row(n,true)).join('')||'<p class="hint">موردی وجود ندارد.</p>';
  $('frequent-rows').innerHTML=suggestions.map(x=>row(x.name,false)).join('')||'<p class="hint">موردی وجود ندارد.</p>';
  shortcut.querySelectorAll('[data-add-shortcut]').forEach(b=>b.onclick=()=>addShortcut(b.dataset.addShortcut));
  shortcut.querySelectorAll('[data-remove-favorite]').forEach(b=>b.onclick=()=>{try{localStorage.setItem(favoritesKey,JSON.stringify(favorites().filter(n=>n!==b.dataset.removeFavorite)));paintShortcuts();}catch(e){shortcutMessage('ذخیره‌سازی در دسترس نیست؛ لیست‌ها تغییر نکردند.');}});
 }
 $('shopping-shortcuts').onclick=()=>{if(busy)return;shortcutMessage('');$('favorite-name').value=itemForm.elements.name.value.trim();paintShortcuts();shortcut.showModal();};
 shortcut.querySelector('[data-close-shortcuts]').onclick=()=>shortcut.close();
 $('favorite-form').onsubmit=e=>{e.preventDefault();try{const name=$('favorite-name').value.trim(),fav=favorites();if(!name||name.length>300)throw Error('نام کالا را وارد کنید.');if(!fav.some(n=>CartwiseTypes.norm(n)===CartwiseTypes.norm(name))){if(fav.length>=100)throw Error('حد مجاز علاقه‌مندی‌ها تکمیل شده است.');localStorage.setItem(favoritesKey,JSON.stringify([...fav,name]));}$('favorite-name').value='';shortcutMessage('');paintShortcuts();}catch(e){shortcutMessage(e.message);}};
 // Group the display only, never the persisted shopping order or solver inputs.
 function groupRows(){const parent=$('items');parent.querySelectorAll('.shopping-group-title').forEach(e=>e.remove());const rows=[...parent.querySelectorAll('.item-row')];const byId=new Map(rows.map(r=>[r.querySelector('[data-name]')?.dataset.name,r]));if(!$('group-shopping-list').checked){if(rows.some((r,index)=>r!==byId.get(state.items[index]?.id)))for(const i of state.items)if(byId.has(i.id))parent.append(byId.get(i.id));return;}
  const groups=new Map();for(const i of state.items){const row=byId.get(i.id);if(!row)continue;const type=CartwiseTypes.item(i);if(!groups.has(type))groups.set(type,[]);groups.get(type).push(row);}
  for(const [type,rows] of groups){const h=document.createElement('h3');h.className='shopping-group-title';h.textContent=CartwiseTypes.labels[type]||type;parent.append(h,...rows);}
 }
 $('group-shopping-list').onchange=groupRows;const renderBeforeGroups=render;render=function(){renderBeforeGroups();groupRows();};
 // Deliberate user-controlled text sharing; no address, account or browser data.
 const share=document.createElement('dialog');share.id='share-text-dialog';share.className='choice-sheet';share.setAttribute('aria-labelledby','share-text-title');
 share.innerHTML='<header class="choice-header"><h3 id="share-text-title">اشتراک متن</h3><button type="button" class="icon-button" data-close-share aria-label="بستن">×</button></header><div class="choice-search"><label>متن قابل اشتراک<textarea id="share-text" readonly rows="8" dir="auto" data-no-translate></textarea></label><button class="secondary" type="button" id="copy-share-text">کپی متن</button><p role="status"></p></div>';
 document.body.append(share);
 window.CartwiseShareText=text=>{$('share-text').value=String(text);share.querySelector('[role=status]').textContent='';share.showModal();};
 share.querySelector('[data-close-share]').onclick=()=>share.close();
 $('copy-share-text').onclick=async()=>{const field=$('share-text');let copied=false;try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(field.value);copied=true;}}catch{}if(!copied){field.focus();field.select();try{copied=document.execCommand('copy');}catch{}}share.querySelector('[role=status]').textContent=copied?'متن کپی شد.':'متن را انتخاب و کپی کنید.';};
 $('share-shopping-list').onclick=()=>{if(busy)return;try{if(itemForm.elements.name.value.trim())throw Error('ابتدا ورودی تک‌کالا را ذخیره یا پاک کنید.');window.CartwiseShareText(state.items.map(i=>i.name+' × '+i.quantity).join('\n'));}catch(e){message(e.message,true);}};
 function revealItemForm(){
  if(!itemForm.contains(document.activeElement)||!matchMedia('(max-width:760px)').matches||itemForm.closest('[hidden]'))return;
  const row=itemForm.getBoundingClientRect(),top=(window.visualViewport?.offsetTop||0)+8;
  const bottom=Math.min(window.visualViewport?window.visualViewport.offsetTop+window.visualViewport.height:innerHeight,nav.getBoundingClientRect().top,actions.getBoundingClientRect().top)-8;
  if(bottom-top<row.height)return;
  if(row.bottom>bottom)window.scrollBy(0,row.bottom-bottom);
  else if(row.top<top)window.scrollBy(0,row.top-top);
 }
 itemForm.addEventListener('focusin',()=>requestAnimationFrame(revealItemForm));
 window.visualViewport?.addEventListener('resize',()=>requestAnimationFrame(revealItemForm));
})();
