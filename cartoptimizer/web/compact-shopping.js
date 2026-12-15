/* Shared compact shopping UI. Existing controls retain their handlers and data IDs. */
(function(){
 'use strict';
 if(!document.body.classList.contains('automatic'))return;
 const $=id=>document.getElementById(id);
 const paths={trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',shortcut:'M4 20V10a6 6 0 0 1 6-6h10 M14 0l6 4-6 4',supermarket:'M3 6h18l-2 12H5z M8 6l3-4 M16 6l-3-4',pastry:'M4 13h16v7H4z M4 13q0-5 4-5t4-3q4 0 4 3 4 0 4 5 M12 2v3',produce:'M12 8c-5-7-11-2-9 5s5 10 9 7c4 3 7 0 9-7s-4-12-9-5z M12 8q0-5 6-6',meat_shop:'M8 16a5 5 0 1 1-5-8l7-5q9-4 11 5t-6 9l-7-1z M7 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',bakery:'M3 18q-3-8 9-14t9 9L9 21z M8 7l4 4 M12 5l4 4',pet_shop:'M8 13q4-5 8 0t3 6q-3 3-7 0-4 3-7 0-1-3 3-6z M5 6v3 M10 3v4 M14 3v4 M19 6v3'};
 const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'+paths[k]+'"/></svg>';
 function icon(b,k,label){if(!b)return;b.classList.add('compact-icon');b.setAttribute('aria-label',label);b.title=label;b.innerHTML=svg(k);}
 const shortcut=$('shopping-shortcuts');icon(shortcut,'shortcut','میانبرهای خرید');$('item-form').append(shortcut);
 const settings=document.querySelector('.nav[data-tab=settings]'),brand=document.querySelector('.sidebar .brand'),nav=document.querySelector('.sidebar nav'),bar=document.querySelector('.run-bar');
 const header=document.createElement('div');header.className='compact-brand-row';brand.before(header);header.append(brand,settings);settings.classList.add('compact-settings');settings.setAttribute('aria-label','تنظیمات');settings.title='تنظیمات';for(const n of [...settings.childNodes])if(n.nodeType===3)n.remove();
 const anchor=document.createComment('desktop search bar');bar.before(anchor);const narrow=matchMedia('(max-width:760px)');
 function dock(){if(narrow.matches){nav.append(bar);nav.classList.add('compact-dock');}else{anchor.after(bar);nav.classList.remove('compact-dock');}}
 narrow.addEventListener('change',dock);dock();
 function rows(){for(const row of $('items').querySelectorAll('.item-row')){
  const select=row.querySelector('select[data-list-control=department]'),remove=row.querySelector('[data-remove-item]'),qty=row.querySelector('[data-quantity]'),wrap=row.querySelector('.list-quantity');
  if(!select||!qty||row.classList.contains('compact-item'))continue;
  row.classList.add('compact-item');qty.setAttribute('inputmode','numeric');if(wrap){row.insertBefore(qty,wrap);wrap.remove();}
  const group=document.createElement('details');group.className='compact-group';const summary=document.createElement('summary');summary.className='compact-icon';const label=select.options[select.selectedIndex]?.textContent||'نوع فروشگاه';summary.setAttribute('aria-label',label);summary.title=label;summary.innerHTML=svg(paths[select.value]?select.value:'supermarket');group.append(summary);
  const menu=document.createElement('div');menu.className='compact-group-menu';for(const opt of select.options){const b=document.createElement('button');b.type='button';b.innerHTML=svg(paths[opt.value]?opt.value:'supermarket');const span=document.createElement('span');span.textContent=opt.textContent;b.append(span);b.setAttribute('aria-pressed',String(opt.selected));b.onclick=()=>{select.value=opt.value;group.open=false;select.dispatchEvent(new Event('change',{bubbles:true}));};menu.append(b);}group.append(menu);
  group.addEventListener('toggle',()=>{if(!group.open)return;for(const other of document.querySelectorAll('.compact-group[open]'))if(other!==group)other.open=false;
   const box=summary.getBoundingClientRect(),dock=nav.classList.contains('compact-dock')?nav.getBoundingClientRect().top:innerHeight,bottom=Math.min(innerHeight,dock),above=Math.max(0,box.top-8),below=Math.max(0,bottom-box.bottom-8),up=below<menu.scrollHeight&&above>below;
   group.classList.toggle('opens-up',up);menu.style.maxHeight=Math.max(44,Math.floor(up?above:below))+'px';
  });select.hidden=true;row.insertBefore(group,remove);icon(remove,'trash',remove.getAttribute('aria-label'));
 }}
 function addresses(){for(const row of document.querySelectorAll('#named-addresses .saved-list-row')){if(row.classList.contains('compact-address'))continue;row.classList.add('compact-address');const buttons=row.querySelectorAll('button');icon(buttons[0],'eye','انتخاب نشانی');icon(buttons[1],'trash','حذف نشانی');}}
 function emptyResults(){const panel=$('tab-results');panel.classList.toggle('compact-empty-results',!!$('results').querySelector('.empty')&&!$('results').querySelector('.basket-summary'));}
 
 // Dismiss transient menus on an outside pointer action, not the underlying page action.
 function closeGroups(target){for(const group of document.querySelectorAll('.compact-group[open]'))if(!target||!group.contains(target))group.open=false;}
 document.addEventListener('pointerdown',e=>closeGroups(e.target),true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){const group=document.querySelector('.compact-group[open]');if(group){group.open=false;group.querySelector('summary').focus({preventScroll:true});e.preventDefault();}}});
 // Native modal dialogs expose their backdrop as the dialog itself. Close only
 // auxiliary sheets on an actual outside tap, never a confirmation dialog.
 let outsideSheet=null;
 function outside(e){const d=e.target;if(!(d instanceof HTMLDialogElement)||!d.classList.contains('choice-sheet')||!d.open)return null;const r=d.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom?d:null;}
 document.addEventListener('pointerdown',e=>{outsideSheet=outside(e);},true);
 document.addEventListener('pointercancel',()=>{outsideSheet=null;},true);
 document.addEventListener('click',e=>{const d=outside(e);if(d&&d===outsideSheet){d.close();e.preventDefault();}outsideSheet=null;},true);
 const refresh=()=>{rows();addresses();emptyResults();};
 new MutationObserver(refresh).observe($('items'),{childList:true});
 const addr=$('named-addresses');if(addr)new MutationObserver(addresses).observe(addr,{childList:true,subtree:true});
 new MutationObserver(emptyResults).observe($('results'),{childList:true});refresh();
 // A resized WebView would otherwise move a fixed dock above the IME. Keep the
 // dock mounted and shift it beyond the resized viewport while text is edited.
 let fullHeight=window.innerHeight,lastWidth=window.innerWidth;
 function keyboard(){const height=window.innerHeight,editing=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||'');if(lastWidth!==window.innerWidth){lastWidth=window.innerWidth;fullHeight=height;}if(!editing&&height>=fullHeight-100)fullHeight=height;const obscured=height<fullHeight-100;document.documentElement.style.setProperty('--compact-ime-offset',obscured?(fullHeight-height)+'px':'0px');document.body.classList.toggle('compact-ime',obscured);}
 window.addEventListener('resize',keyboard);window.visualViewport?.addEventListener('resize',keyboard);document.addEventListener('focusin',keyboard);document.addEventListener('focusout',()=>requestAnimationFrame(keyboard));
})();
