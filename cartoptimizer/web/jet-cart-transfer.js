/* Explicit user-requested transfer only. Match a single exact product in a
 * merchant-specific result page and use the retailer's own visible + control.
 * Never read authentication state, invoke private cart APIs or submit orders. */
(function(item, command, expected, account, address, delivery){
 'use strict';
 const norm=s=>String(s||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim();
 const digits=s=>String(s||'').replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
 const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'&&!e.closest('[hidden],[aria-hidden=true]');
 const enabled=e=>visible(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true';
 const point=s=>String(s||'').split('|').map(v=>v.trim()?Number(v):NaN);
 const a=point(address?.coordinates),b=point(delivery?.coordinates);
 const same=a.length===2&&b.length===2&&a.every((n,i)=>Number.isFinite(n)&&Number.isFinite(b[i])&&n===b[i]&&Math.abs(n)<=(i===0?90:180));
 if(location.protocol!=='https:'||!['www.digikalajet.com','digikalajet.com'].includes(location.hostname))return {state:'wrong-origin'};
 if(account?.status==='login_required')return {state:'login-required'};
 if(!address?.configured||address.editing||!same||delivery?.shipment_type!=='on_demand')return {state:'address-unverified'};
 if(command==='preflight')return {state:account?.status==='signed_in'?'ready':'account-unverified'};
 if(location.pathname!=='/search/shop'||new URLSearchParams(location.search).get('shopId')!==item.store_id||![item.title,item.search_query].filter(Boolean).includes(new URLSearchParams(location.search).get('q')))return {state:'waiting'};
 const plus='button[data-cro-id="add-one-more-to-cart"]';
 const minus='button[data-cro-id="remove-one-from-cart"],button[data-cro-id="remove-one-more-from-cart"],button[data-cro-id="decrease-cart"],button[data-cro-id*="remove"][data-cro-id*="cart"],button[data-cro-id*="decrease"],button[aria-label*="کاهش تعداد"],button[aria-label*="حذف کالا"]';
 const quantity='[data-testid="cart-item-quantity"],[data-testid="quantity"],[aria-label="تعداد"],input[type="number"]';
 const isProduct=e=>e.alt?.trim().length>=4&&!/(?:toman|logo|badge|amazing)\./i.test(e.getAttribute('src')||'')&&!['تومان','شگفت انگیز','شگفت‌انگیز'].includes(e.alt.trim());
 const cards=new Set();
 for(const image of document.querySelectorAll('img[alt]')){
   if(!visible(image)||norm(image.alt)!==norm(item.title))continue;
   for(let row=image.parentElement,d=0;row&&d<9;row=row.parentElement,d++){
     if([...row.querySelectorAll('img[alt]')].filter(isProduct).length!==1)break;
     if(row.querySelector('img[src*="/toman."]')&&row.querySelector(plus)){cards.add(row);break;}
   }
 }
 if(!cards.size){
   // The retailer may virtualize results. Scroll only while looking for an
   // exact card, and let the host deadline bound the search.
   if(command==='read'){
     const first=[...document.querySelectorAll('img[alt]')].find(e=>isProduct(e)&&visible(e));
     let scroller=null;
     for(let p=first?.parentElement;p;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+10){scroller=p;break;}
     if(scroller)scroller.scrollBy(0,Math.max(300,scroller.clientHeight*.8));else window.scrollBy(0,Math.max(300,innerHeight*.8));
   }
   return {state:'waiting'};
 }
 if(cards.size!==1)return {state:'ambiguous'};
 const card=[...cards][0],buttons=[...card.querySelectorAll(plus)].filter(visible);
 if(buttons.length!==1)return {state:'ambiguous'};
 const add=buttons[0],merchant=card.closest('[data-store-id],[data-seller-id]');
 if(merchant&&(merchant.getAttribute('data-store-id')||merchant.getAttribute('data-seller-id'))!==item.store_id)return {state:'ambiguous'};
 const product=card.closest('[data-product-id]')||card.querySelector('[data-product-id]');
 if(item.product_id&&product&&product.getAttribute('data-product-id')!==item.product_id)return {state:'ambiguous'};
 const explicit=[...card.querySelectorAll(quantity)].filter(visible).map(e=>digits(e.value??e.innerText).trim());
 const nums=new Set(explicit.filter(s=>/^\d+$/.test(s)).map(Number));
 if(explicit.some(s=>!/^\d+$/.test(s)))return {state:'quantity-unknown'};
 if(!explicit.length){
   // Quantity stepper: only read a number in the common ancestor of +/-,
   // never a price, pack size, or unrelated product text.
   for(let row=add.parentElement,d=0;row&&row!==card&&d<4;row=row.parentElement,d++){
     const removers=[...row.querySelectorAll('button')].filter(e=>e!==add&&visible(e)&&(e.matches(minus)||/^[−–-]$/.test(e.innerText.trim())));
     if(removers.length===1){
       for(const el of row.querySelectorAll('span,p,output'))if(visible(el)&&!el.closest('button')&&!el.children.length){const v=digits(el.innerText).trim();if(/^\d{1,2}$/.test(v))nums.add(Number(v));}
       if(!nums.size)return {state:'quantity-unknown'};
       break;
     }
   }
 }
 let count;
 if(nums.size===1)count=[...nums][0];
 else if(nums.size>1)return {state:'quantity-unknown'};
 else {
   // Only the known initial add control, not an unidentified stepper.
   if([...card.querySelectorAll('button')].some(e=>e!==add&&visible(e)&&(e.matches(minus)||/^[−–-]$/.test(e.innerText.trim()))))return {state:'quantity-unknown'};
   const label=norm(add.innerText||add.getAttribute('aria-label'));
   if(!/^(?:\+|افزودن به سبد(?: خرید)?|افزودن|اضافه کردن)$/.test(label)&&add.querySelector('svg')===null)return {state:'quantity-unknown'};
   // If the + lives beside a number or a second button, it may be an
   // unrecognized existing-quantity control. Never assume that it is zero.
   for(let row=add.parentElement,d=0;row&&row!==card&&d<2;row=row.parentElement,d++){
     if([...row.querySelectorAll('button')].filter(visible).length!==1)return {state:'quantity-unknown'};
     if([...row.querySelectorAll('span,p,output')].some(e=>visible(e)&&!e.closest('button')&&!e.children.length&&/^\d{1,2}$/.test(digits(e.innerText).trim())))return {state:'quantity-unknown'};
   }
   count=0;
 }
 if(!Number.isSafeInteger(count)||count<0||count>999)return {state:'quantity-unknown'};
 if(command==='read')return {state:'quantity',quantity:count};
 if(command!=='add'||count!==expected||count>=item.quantity)return {state:'changed',quantity:count};
 if(!enabled(add))return {state:'unavailable',quantity:count};
 add.click();
 return {state:'clicked',quantity:count};
})
