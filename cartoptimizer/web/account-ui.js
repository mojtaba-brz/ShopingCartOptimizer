/* One optional login flow for both hosts. Only status and visible basket quotes
 * cross the retailer bridge; session material stays in the official browser. */
(function(){
 'use strict';
 const r=window.CartwiseRetailer,card=document.getElementById('jet-account');if(!card)return;
 if(!r?.connectAccount){card.hidden=true;return;}
 const note=card.querySelector('[role=status]'),connect=card.querySelector('[data-connect-account]'),read=card.querySelector('[data-read-account]'),logout=card.querySelector('[data-disconnect-account]');
 let working=false,status='disconnected',quote=null;
 const parse=x=>typeof x==='string'?JSON.parse(x):x||{};
 const context=x=>{const p=String(x.coordinates||'').split('|');return JSON.stringify([x.shipment_type||'',p.length===2&&p.every(v=>v.trim()&&Number.isFinite(Number(v)))?p.map(Number):x.location||'']);};
 const labels={disconnected:'حساب سوپرمارکت دیجی‌کالا متصل نشده است.',saved:'نشست سوپرمارکت دیجی‌کالا روی این دستگاه ذخیره شده است؛ ورود هنگام خواندن سبد دوباره بررسی می‌شود.',signed_in:'ورود به حساب سوپرمارکت دیجی‌کالا در صفحهٔ رسمی تأیید شد.',login_required:'نشست سوپرمارکت دیجی‌کالا منقضی شده؛ دوباره وارد شوید.'};
 function paint(text){note.textContent=text||labels[status]||labels.disconnected;connect.disabled=read.disabled=logout.disabled=working;read.disabled=working||!['saved','signed_in'].includes(status);logout.hidden=status==='disconnected';}
 function update(data){if(data.account_status||data.status)status=data.account_status||data.status;working=false;if(status==='disconnected'||status==='login_required'){quote=null;window.dispatchEvent(new Event('cartwise:account-quote-changed'));}paint(data.error||data.notice);}
 function start(method,text){if(busy||working){message('ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.',true);return;}quote=null;working=true;paint(text);window.dispatchEvent(new Event('cartwise:account-quote-changed'));try{const p=r[method]();p?.catch?.(e=>update({error:e.message}));}catch(e){update({error:e.message});}}
 connect.onclick=()=>start('connectAccount','در صفحهٔ رسمی سوپرمارکت دیجی‌کالا وارد شوید؛ پس از ورود به برنامه برگردید.');
 read.onclick=()=>start('readAccountCart','در حال خواندن سبد حساب…');
 logout.onclick=()=>start('disconnectAccount','در حال پاک‌کردن نشست سوپرمارکت دیجی‌کالا…');
 function transfer(picks,delivery,carts,requested=[]){
   if(working||busy){message('ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.',true);return;}
   if(!['saved','signed_in'].includes(status)){message('ابتدا وارد حساب سوپرمارکت دیجی‌کالا شوید.',true);connect.click();return;}
   try{
    const norm=s=>String(s||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim(),map=new Map();
    for(const pick of picks){
     const p=pick.product||{},title=String(p.title||''),store_id=String(p.store_id||''),store_name=String(p.store_name||''),product_id=String(p.product_id||''),search_query=String(requested.find(x=>x.id===pick.item_id)?.query||title).trim().slice(0,300);
     if(!title.trim()||title.length>300||!store_name.trim()||store_name.length>160||!/^[A-Za-z0-9_-]{1,200}$/.test(store_id)||product_id&&!/^[A-Za-z0-9_-]{1,200}$/.test(product_id)||!Number.isInteger(pick.quantity)||pick.quantity<1||pick.quantity>50)throw Error('شناسهٔ دقیق فروشگاه یا کالا در دسترس نیست: '+title+'؛ دوباره جست‌وجو کنید.');
     const key=store_id+'|'+norm(title),old=map.get(key);
     if(old&&(old.product_id!==product_id||norm(old.store_name)!==norm(store_name)))throw Error('چند کالای هم‌نام قابل تشخیص نیستند؛ انتخاب را بررسی کنید.');
     if(old)old.quantity+=pick.quantity;else map.set(key,{title,store_id,store_name,product_id,search_query,quantity:pick.quantity});
    }
    const items=[...map.values()],total=items.reduce((n,i)=>n+i.quantity,0),d={location:delivery.location,coordinates:delivery.coordinates,shipment_type:delivery.shipment_type};
    if(!items.length||items.length>100||total>750||!d.location||!d.coordinates||d.shipment_type!=='on_demand')throw Error('تعداد کالاها یا نشانی تحویل قابل انتقال نیست.');
    const split=carts?.some(c=>c.store_orders>1);
    if(!confirm('انتقال '+total+' بسته از '+items.length+' کالای انتخاب‌شده به سبد حساب؟ فقط کسری تعداد اضافه می‌شود؛ اقلام دیگر حذف نمی‌شوند. اگر تعداد موجود بیشتر باشد، آن قلم تغییر نمی‌کند.'+(split?' سفارش‌های جداگانه در سبد فعلی جمع می‌شوند؛ هزینه و تخفیف ممکن است تغییر کند.':'')+' سفارش یا پرداخت ثبت نمی‌شود.'))return;
    quote=null;working=true;paint('در حال انتقال سبد حساب…');window.dispatchEvent(new Event('cartwise:account-transfer-started'));
    const p=r.transferAccountCart(JSON.stringify({items,delivery:d}));p?.catch?.(e=>finishTransfer({error:e.message}));
   }catch(e){if(working)finishTransfer({error:e.message});else message(e.message,true);}
 }
 function finishTransfer(data){
   quote=null;update(data);window.dispatchEvent(new Event('cartwise:account-quote-changed'));
   const labels={verified:'تعداد در سبد حساب تأیید شد','card-confirmed':'تعداد در صفحه کالا تأیید شد؛ سبد حساب هنوز تأیید نشده','excess-existing':'تعداد موجود بیشتر است؛ بدون تغییر','not-found':'کالا پیدا نشد',ambiguous:'کالا یا فروشگاه مبهم است','quantity-unknown':'تعداد خوانده نشد','not-attempted':'انتقال انجام نشد',unavailable:'افزودن در دسترس نیست',uncertain:'نتیجه نامشخص؛ سبد را بررسی کنید',changed:'تعداد تغییر کرده؛ دوباره بررسی کنید'};
   const rows=Array.isArray(data.results)?data.results:[],verified=rows.filter(x=>x.state==='verified').length;
   const dialog=document.createElement('dialog');dialog.className='choice-sheet';dialog.setAttribute('aria-label','نتیجه انتقال سبد');
   const body=document.createElement('div');body.className='choice-search';const heading=document.createElement('h3');heading.textContent='نتیجه انتقال سبد';body.appendChild(heading);
   const summary=document.createElement('p');summary.textContent=verified+' از '+(data.requested??rows.length)+' کالا در سبد حساب تأیید شد.';body.appendChild(summary);
   if(data.error){const p=document.createElement('p');p.textContent=data.error;body.appendChild(p);}
   const list=document.createElement('ul');for(const row of rows){const li=document.createElement('li');li.textContent=row.title+' — '+row.store_name+' — '+(row.quantity>=0?row.quantity+' / ':'')+row.target+' بسته: '+(labels[row.state]||'انتقال تأیید نشد');list.appendChild(li);}body.appendChild(list);
   const close=document.createElement('button');close.type='button';close.className='primary';close.textContent='بستن';close.onclick=()=>dialog.close();body.appendChild(close);dialog.appendChild(body);document.body.appendChild(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 }
 window.addEventListener('cartwise:account-transfer',e=>{try{finishTransfer(parse(e.detail));}catch{finishTransfer({error:'نتیجه انتقال خوانده نشد؛ سبد حساب را بررسی کنید.'});}});
 window.CartwiseAccount={transfer,get busy(){return working;},quoteFor(delivery){return quote&&context(quote)===context(delivery)&&CartwiseCheckout.clean([quote.checkout]).length?quote.checkout:null;}};
 window.addEventListener('cartwise:account',e=>{try{update(parse(e.detail));}catch{update({error:'بررسی نشست کامل نشد؛ دوباره تلاش کنید.'});}});
 window.addEventListener('cartwise:account-cart',e=>{try{const x=parse(e.detail);quote=null;if(x.checkout&&CartwiseCheckout.clean([x.checkout]).length){quote=x;update({...x,notice:x.notice||(x.checkout.delivery_verified===false?'سبد خوانده شد، اما نشانی آن قابل تأیید نبود؛ مبلغ هنوز تأیید نشده است.':'هزینه‌های سبد حساب خوانده شد؛ فقط برای کالاها و تعداد مطابق استفاده می‌شود.')});}else update(x);}catch{quote=null;update({error:'خواندن سبد حساب کامل نشد؛ مبلغ تأیید نشده است.'});}finally{window.dispatchEvent(new Event('cartwise:account-quote-changed'));}});
 window.addEventListener('cartwise:auto-results',e=>{try{const x=parse(e.detail);if(x.account_status)update({account_status:x.account_status,notice:x.account_notice});}catch{}});
 Promise.resolve(r.accountStatus?.()).then(x=>update(parse(x))).catch(()=>update({error:'بررسی نشست کامل نشد؛ دوباره تلاش کنید.'}));
})();
