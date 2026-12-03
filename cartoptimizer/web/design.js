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
 // Named shopping lists stay in app storage, on both desktop and Android.
 const listsKey='cartwise.lists.v1',library=document.createElement('dialog');library.id='saved-lists';library.className='choice-sheet';library.setAttribute('aria-label','لیست‌های من');
 library.innerHTML='<header class="choice-header"><h3>لیست‌های من</h3><button type="button" class="icon-button" data-close-lists aria-label="بستن لیست‌ها">×</button></header><form class="choice-search" id="save-list-form"><label>نام لیست<input id="saved-list-name" dir="auto" required maxlength="80" placeholder="مثلاً خرید هفتگی"></label><button class="primary" type="submit">ذخیرهٔ لیست فعلی</button><button type="button" class="quiet" data-new-list>لیست جدید</button><p class="hint">ذخیره با نام یکسان، همان لیست را به‌روزرسانی می‌کند. لیست‌ها فقط روی این دستگاه می‌مانند.</p></form><p class="saved-list-message" role="status"></p><div class="saved-list-rows"></div>';document.body.append(library);
 const listsButton=document.createElement('button');listsButton.type='button';listsButton.className='secondary';listsButton.id='my-lists';listsButton.textContent='لیست‌های من';list.querySelector('.section-heading').append(listsButton);
 function storedLists(){const rows=JSON.parse(localStorage.getItem(listsKey)||'[]');if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.name!=='string'||!r.name.trim()||r.name.length>80||!Array.isArray(r.items)||new Set(r.items.map(i=>i?.id)).size!==r.items.length||r.items.some(i=>!i||typeof i.id!=='string'||!i.id||typeof i.name!=='string'||!i.name.trim()||i.name.length>300||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>50)))throw Error('خواندن لیست‌های ذخیره‌شده کامل نشد.');return rows;}
 function listMessage(text,error=false){const el=library.querySelector('[role=status]');el.textContent=text;el.classList.toggle('error',error);}
 function paintLists(){
  try{const rows=storedLists();library.querySelector('.saved-list-rows').innerHTML=rows.length?rows.map((r,n)=>'<article class="saved-list-row"><div><strong dir="auto">'+escapeHTML(r.name)+'</strong><small>'+(window.CartwiseI18n?.number(r.items.length)??r.items.length)+' قلم کالا</small></div><button type="button" class="secondary" data-load-list="'+n+'">بارگذاری</button><button type="button" class="quiet danger" data-delete-list="'+n+'">حذف</button></article>').join(''):'<p class="empty">هنوز لیستی ذخیره نکرده‌اید.</p>';
   library.querySelectorAll('[data-load-list]').forEach(b=>b.onclick=()=>{if(busy){listMessage('ابتدا جست‌وجوی جاری را متوقف کنید.',true);return;}try{const row=storedLists()[Number(b.dataset.loadList)];if(!row)throw Error('لیست پیدا نشد.');state.items=JSON.parse(JSON.stringify(row.items));state.offers=[];$('saved-list-name').value=row.name;$('item-form').reset();dirty.delete('item-form');save();library.close();showTab('list');message('لیست بارگذاری شد.');}catch(e){listMessage(e.message,true);}});
   library.querySelectorAll('[data-delete-list]').forEach(b=>b.onclick=()=>{try{const rows=storedLists();rows.splice(Number(b.dataset.deleteList),1);localStorage.setItem(listsKey,JSON.stringify(rows));paintLists();listMessage('لیست ذخیره‌شده حذف شد.');}catch{listMessage('ذخیره‌سازی در دسترس نیست؛ لیست‌ها تغییر نکردند.',true);}});
  }catch(e){listMessage(e.message,true);}
 }
 library.querySelector('[data-new-list]').onclick=()=>{if(busy){listMessage('ابتدا جست‌وجوی جاری را متوقف کنید.',true);return;}if(confirm('لیست فعلی خالی شود؟ لیست‌های ذخیره‌شده باقی می‌مانند.')){$('saved-list-name').value='';replaceWorkspace(initialState());library.close();}};
 listsButton.onclick=()=>{listMessage('');paintLists();library.showModal();};library.querySelector('[data-close-lists]').onclick=()=>library.close();
 library.querySelector('form').onsubmit=e=>{e.preventDefault();try{if(busy)throw Error('ابتدا جست‌وجوی جاری را متوقف کنید.');commitShoppingDraft();if(!state.items.length)throw Error('ابتدا لیست خرید را وارد کنید.');const name=$('saved-list-name').value.trim();if(!name)throw Error('نام لیست را وارد کنید.');const rows=storedLists(),entry={name,items:state.items.map(i=>({id:i.id,name:i.name,quantity:i.quantity,department:CartwiseTypes.item(i)}))},at=rows.findIndex(r=>r.name===name);if(at<0)rows.push(entry);else rows[at]=entry;localStorage.setItem(listsKey,JSON.stringify(rows));paintLists();listMessage('لیست داخل برنامه ذخیره شد.');}catch(e){listMessage(e.name==='QuotaExceededError'?'فضای ذخیره‌سازی دستگاه کافی نیست؛ لیست‌های قبلی حفظ شدند.':e.message,true);}};
 const utilities=document.createElement('details');utilities.className='card utility-actions';utilities.innerHTML='<summary>پشتیبان‌گیری فایلی (اختیاری)</summary><div class="utility-buttons"></div>';for(const id of ['import','export','reset','file'])utilities.querySelector('div').append(document.getElementById(id));settings.append(utilities);document.getElementById('demo').hidden=true;
 // The toolbar is now empty; retain only the desktop breadcrumb.
 document.querySelector('.topbar').classList.add('toolbar-empty');
 const language=document.createElement('label');language.className='locale-control';language.innerHTML='<span>زبان</span><select id="app-language" aria-label="زبان برنامه"><option value="fa">فارسی</option><option value="en">English</option><option value="ckb">کوردی · سۆرانی</option><option value="ku">Kurdî · Kurmancî</option><option value="az-Arab">تۆرکجه · آذربایجانی</option></select>';const languageCard=document.createElement('section');languageCard.className='card language-settings';languageCard.append(language);settings.prepend(languageCard);
 // Keep the entry row visible above the existing fixed bars; never hide navigation.
 const itemForm=document.getElementById('item-form');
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
