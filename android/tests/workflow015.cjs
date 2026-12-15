const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']}),page=await browser.newPage({viewport:{width:412,height:915}}),errors=[];
 page.on('pageerror',e=>errors.push(e.stack));await page.addInitScript(()=>{Object.defineProperty(Element.prototype,'replaceChildren',{value:undefined});window.searches=[];window.CartwiseAndroid={findAutomatically:raw=>searches.push(JSON.parse(raw)),savedDelivery:()=>JSON.stringify({location:'ارسال به ونک',shipment_type:'scheduled'}),openDigikala:()=>{},setAppearance:()=>{}};});
 await page.goto('http://127.0.0.1:8765');await page.waitForSelector('#search-new');await page.evaluate(()=>{localStorage.clear();state=initialState();state.items=[0,1,2].map(n=>({id:'i'+n,name:'کالا'+n,quantity:1}));save();});await page.evaluate(()=>localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'two',payment:'cash'})));await page.click('#optimize');
 const products=[0,1,2].map(n=>({title:'کالا'+n,product_id:'p'+n,store_id:'shop',store_name:'فروشگاه',store_type:'supermarket',regular_price:1000,promo_price:100+n*100,amazing:true,post_amazing_price:800,post_amazing_verified:true}));
 const quote={source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_id:'shop',store_name:'فروشگاه',store_type:'supermarket',fields:{delivery_fee:{value:100},service_fee:{value:0},packaging_fee:{value:50},processing_fee:{value:20},tax_fee:{value:30}},notices:[]};
 const observed={...quote,page_kind:'cart',fields:{total:{value:1200}},cart_items:products.map(p=>({title:p.title,quantity:1,store_id:'shop',store_name:'فروشگاه',store_type:'supermarket'})),reported_units:3,items_complete:true};
 await page.evaluate(({products,quotes})=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',items:products.map((p,n)=>({id:'i'+n,products:[p]})),checkout_quotes:quotes}})),{products,quotes:[quote,observed]});
 await page.waitForFunction(()=>document.querySelectorAll('.store-basket').length===2);assert.match(await page.locator('.summary-stats').innerText(),/۲ سفارش از ۱ فروشگاه/);assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۰۰/);assert.doesNotMatch(await page.locator('.basket-summary').innerText(),/مبلغ سبد مطابق/);assert.doesNotMatch(await page.locator('#results').innerText(),/نام و تعداد کالاها با پیشنهاد فعلی تطابق دارد/);
 assert.equal(await page.locator('.store-basket .repeat-order-note').count(),2);await page.locator('.store-basket .cart-fee-details summary').first().click();assert.match(await page.locator('.store-basket').first().innerText(),/بسته‌بندی/);assert.match(await page.locator('.store-basket').first().innerText(),/پردازش/);assert.match(await page.locator('.store-basket').first().innerText(),/مالیات/);
 await page.locator('#proposal-store-limit').selectOption('single');await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='single'&&document.querySelector('[data-proposal-mode=basket]')?.getAttribute('aria-pressed')==='true');assert.equal(await page.locator('.store-basket').count(),2,'Single-store mode may have two orders from that store');
 assert.equal(await page.locator('#renew-amazing-per-order,#renewal-assumption').count(),0);
 assert.match(await page.locator('.summary-regular-total').innerText(),/۳۰۰ تومان/,'Sum regular package prices across repeated orders, excluding fees');
 await page.click('[data-tab=list]');await page.locator('[data-quantity=i0]').fill('2');await page.locator('[data-quantity=i0]').dispatchEvent('change');await page.click('[data-tab=results]');await page.waitForFunction(()=>document.querySelector('[data-selected-product]').textContent.includes('× ۲'));assert.equal(await page.evaluate(()=>searches.length),1);assert.equal(await page.locator('.product-result').count(),3);assert.match(await page.locator('.product-result').first().innerText(),/۲ بسته با شگفت‌انگیز · ۰ بسته با قیمت پس از سهمیه/);assert.match(await page.locator('.product-result .unit-price').first().innerText(),/۱۰/);
 // Unknown fees stay disclosed on repeated-order estimates; expiry removes discounts.
 assert.match(await page.locator('.summary-regular-total').innerText(),/۴۰۰ تومان/,'Quantity changes update the undiscounted sum');
 await page.evaluate(()=>{state.items=[{id:'i0',name:'کالا0',quantity:3}];save();});await page.click('#optimize');
 await page.evaluate(p=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',items:[{id:'i0',products:[{...p,store_id:'expiry-shop',store_name:'فروشگاه آزمون انقضا',has_stock:false,product_id:'out',title:'کالا0 ناموجود',promo_price:1},{...p,store_id:'expiry-shop',store_name:'فروشگاه آزمون انقضا',amazing_expires_at:Date.now()+4000}]}]}})),products[0]);
 await page.waitForFunction(()=>document.querySelector('[data-selected-product]')?.textContent.includes('۳۰')&&document.querySelectorAll('.store-basket').length===3);assert.match(await page.locator('.product-result').innerText(),/۳ بسته با شگفت‌انگیز · ۰ بسته با قیمت پس از سهمیه/);assert.match(await page.locator('.basket-summary').innerText(),/هزینه/);assert.doesNotMatch(await page.locator('[data-selected-product]').innerText(),/ناموجود/);
 await page.click('[data-change-item]');await page.waitForFunction(()=>document.querySelector('[data-selected-product]')?.textContent.includes('۲۴۰'));assert.match(await page.locator('#choice-dialog').innerText(),/زمان شگفت‌انگیز تمام شده/);assert.match(await page.locator('#choice-dialog .unit-price').innerText(),/۸۰/);await page.click('[data-close-choice]');assert.match(await page.locator('.product-result').innerText(),/۰ بسته با شگفت‌انگیز · ۳ بسته با قیمت پس از سهمیه/);
 // Four different products with incomplete fees and missing fallback prices cannot be split as a verified saving.
 await page.evaluate(()=>{state.items=['کوکاکولا زیرو','پپسی مکس','شیر کاله','شیر میهن'].map((name,n)=>({id:'live'+n,name,quantity:1}));save();localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'unlimited',payment:'installments'}));});await page.click('#optimize');
 await page.evaluate(q=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',items:['کوکاکولا زیرو','پپسی مکس','شیر کاله','شیر میهن'].map((name,n)=>({id:'live'+n,products:[{title:name+' ۱ لیتر',product_id:'live'+n,store_id:'incomplete-shop',store_name:'فروشگاه آزمون هزینه',store_type:'supermarket',regular_price:1000000,promo_price:400000,amazing:true,post_amazing_price:null,post_amazing_verified:false}]})),checkout_quotes:[{...q,store_id:'incomplete-shop',store_name:'فروشگاه آزمون هزینه',fields:{delivery_fee:{value:100000}},unknown_fields:['service_fee']}]}})),quote);
 await page.waitForFunction(()=>document.querySelector('#proposal-payment-mode')?.value==='installments'&&document.querySelectorAll('.store-basket').length===0);
 assert.match(await page.locator('.basket-summary').innerText(),/سبد کامل پیدا نشد/);
 // A larger package is an explicit alternative only if its effective unit
 // price falls. Keep the cheaper basket and show the actual payable difference.
 await page.evaluate(()=>{state.items=[{id:'water',name:'آب معدنی',quantity:1}];save();});await page.click('#optimize');
 await page.evaluate(previousQuote=>{
  const q={...previousQuote,store_id:'water-shop',store_name:'فروشگاه آزمون آب'};
  const products=[['آب معدنی 1 لیتر',1000000],['آب معدنی 2 لیتر',1600000]].map(([title,regular_price],n)=>({
   title,regular_price,promo_price:null,product_id:'water'+n,store_id:q.store_id,store_name:q.store_name,store_type:q.store_type
  }));
  window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',items:[{id:'water',products}],checkout_quotes:[{...q,fields:{delivery_fee:{value:100000},service_fee:{value:0}}}]}}));
 },quote);
 await page.waitForFunction(()=>document.querySelector('.basket-summary .summary-price strong')?.textContent.includes('۲۰۰'));
 assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۲۰۰[٬,]۰۰۰/);
 assert.match(await page.locator('.store-basket').innerText(),/آب معدنی 2 لیتر/);
 // Repack a dearer, larger milk into the existing order when this saves fees.
 await page.evaluate(()=>{state.items=[{id:'p',name:'پپسی',quantity:1},{id:'m',name:'شیر کم چرب',quantity:1}];save();localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'unlimited',payment:'cash'}));});await page.click('#optimize');
 await page.evaluate(q=>{
  const product=(title,regular_price,id,store)=>({title,regular_price,promo_price:null,product_id:id,store_id:store,store_name:store,store_type:'supermarket'});
  const qs=['a','e'].map((store,n)=>({...q,store_id:store,store_name:store,fields:{delivery_fee:{value:n?454000:386000}},unknown_fields:['service_fee']}));
  window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',items:[{id:'p',products:[product('نوشابه پپسی 1.5 لیتر',500000,'p','a')]},{id:'m',products:[product('شیر کم چرب کاله 900 میلی لیتر',520000,'small','e'),product('شیر کم چرب پگاه 1 لیتر',793700,'large','a')]}],checkout_quotes:qs}}));
 },quote);
 await page.waitForFunction(()=>document.querySelectorAll('.store-basket').length===1&&document.querySelector('.store-basket')?.textContent.includes('پگاه'));
 assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۶۷[٬,]۹۷۰/);
 assert.match(await page.locator('.basket-summary').innerText(),/نامعلوم/);
 assert.equal(await page.locator('.product-result').count(),2);
 assert.match(await page.locator('.summary-regular-total').innerText(),/۱۲۹[٬,]۳۷۰ تومان/);
 assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('.summary-regular-total')).fontSize)<parseFloat(getComputedStyle(document.querySelector('.summary-price strong')).fontSize)));
 assert.deepEqual(errors,[]);await browser.close();console.log('Repeated-order UI/fees, single-store semantics, conserved list quantities, no duplicated checkout verification, post-amazing discount and live expiry/stock updates passed');
})().catch(e=>{console.error(e);process.exit(1)});
