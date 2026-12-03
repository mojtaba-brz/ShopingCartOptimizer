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
 const paths={list:'M5 5h14v15H5z M9 3v4h6V3 M8 11h8 M8 15h6',results:'M4 8h16l-1 12H5z M8 8V6a4 4 0 0 1 8 0v2',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2'};
 for(const button of document.querySelectorAll('.nav')){const span=button.querySelector('span'),path=paths[button.dataset.tab];if(span&&path){span.className='nav-icon';span.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;}}
 // Decorative themes use delicate line icons; restore the original artwork for other themes.
 const decorativePaths={list:'M6 4Q6 3 8 3H16Q18 3 18 5V20H6Z M9 8l1 1 2-2 M13 8h2 M9 13l1 1 2-2 M13 13h2 M9 17h6',results:'M5 9Q4 9 5 11L7 20H17L19 11Q20 9 19 9Z M8 9V7a4 4 0 0 1 8 0v2 M12 12c-3-3-6 2 0 5 6-3 3-8 0-5',settings:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M12 3v3 M12 18v3 M3 12h3 M18 12h3 M6 6l2 2 M16 16l2 2 M6 18l2-2 M16 8l2-2'};
 // Ancient Iran uses recognizable functional symbols with carved-tablet, woven basket and rosette details.
 const ancientPaths={list:'M6 3h12l2 2v16H4V5z M8 3v3h8V3 M8 10h8 M8 14h8 M8 18h5',results:'M3 9h18l-2 11H5z M7 9l4-6 M17 9l-4-6 M8 12l1 5 M12 12v5 M16 12l-1 5 M5 15h14',settings:''};
 // Use a clean, symmetric rosette for Settings (no direction flip).
 ancientPaths.settings='M12 2l2.1 3.3 3.8-.5.8 3.8L22 12l-3.3 3.4-.8 3.8-3.8-.5L12 22l-2.1-3.3-3.8.5-.8-3.8L2 12l3.3-3.4.8-3.8 3.8.5z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8';
 const brandIcon=document.querySelector('.brand-icon'),originalBrand=brandIcon.innerHTML;
 function appearanceIcons(){const decorative=document.documentElement.classList.contains('decorative-theme');brandIcon.innerHTML=decorative?'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 12Q6 12 7 15L9 26H23L25 15Q26 12 25 12Z M11 12V9a5 5 0 0 1 10 0v3 M16 17c-4-5-9 2 0 7 9-5 4-12 0-7 M4 5v4M2 7h4"/></svg>':originalBrand;for(const b of document.querySelectorAll('.nav')){const path=(document.documentElement.dataset.theme==='ancient-iran'?ancientPaths:decorative?decorativePaths:paths)[b.dataset.tab],el=b.querySelector('.nav-icon path');if(path&&el)el.setAttribute('d',path);}}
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
