const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']}),page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.CartwiseAndroid={findAutomatically:()=>{},savedDelivery:()=>JSON.stringify({location:'ارسال به ونک',shipment_type:'on_demand'}),openDigikala:()=>{},readCheckout:()=>{window.__checkoutReads=(window.__checkoutReads||0)+1;}};});
 await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');await page.waitForSelector('#search-new');await page.evaluate(()=>{localStorage.clear();state=initialState();state.items=[{id:'a',name:'چیپس',quantity:1},{id:'b',name:'پپسی',quantity:1},{id:'c',name:'شیرینی',quantity:1,department:'pastry'}];save();});await page.evaluate(()=>localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'two',payment:'cash'})));await page.click('#optimize');
 // Three distinct merchants across two departments, with a more expensive
 // common supermarket option. A one-store cap cannot cover both departments.
 await page.evaluate(()=>{window.__searchCount=1;CartwiseAndroid.findAutomatically=()=>{window.__searchCount++;};});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'on_demand',captured_at:new Date().toISOString(),items:[{id:'a',products:[{title:'چیپس ۶۵ گرم',store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket',regular_price:10000,promo_price:null}]},{id:'b',products:[{title:'پپسی ۱ لیتر',store_name:'فروشگاه ب',store_id:'b',store_type:'supermarket',regular_price:20000,promo_price:null},{title:'پپسی ۱ لیتر',store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket',regular_price:50000,promo_price:null},{title:'نوشابه ۱ لیتر',store_name:'فروشگاه ب',store_id:'b',store_type:'supermarket',regular_price:10000,promo_price:null}]},{id:'c',products:[{title:'شیرینی ۱ کیلوگرم',store_name:'قنادی',store_id:'c',store_type:'pastry',regular_price:30000,promo_price:null}]}],checkout_quotes:[]}})));
 await page.waitForFunction(()=>document.querySelectorAll('.product-result').length===3&&document.querySelectorAll('.store-basket').length===2);
 assert.equal(await page.locator('#proposal-store-limit').inputValue(),'two');
 assert.equal(await page.locator('#proposal-payment-mode').inputValue(),'cash');
 assert.equal(await page.locator('#read-payment-fees').count(),0,'No manual payment-fee reader in basket controls');assert.equal(await page.evaluate(()=>window.__checkoutReads||0),0,'Opening the basket does not invoke checkout reader');
 await page.locator('#proposal-payment-mode').selectOption('installments');await page.waitForFunction(()=>document.querySelector('#proposal-payment-mode')?.value==='installments'&&[...document.querySelectorAll('.store-basket')].every(e=>e.textContent.includes('کارمزد پرداخت چهارقسطی')));
 await page.locator('#proposal-payment-mode').selectOption('cash');await page.waitForFunction(()=>document.querySelector('#proposal-payment-mode')?.value==='cash'&&![...document.querySelectorAll('.store-basket')].some(e=>e.textContent.includes('کارمزد پرداخت چهارقسطی')));
 await page.locator('#proposal-store-limit').selectOption('three');
 await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='three'&&document.querySelectorAll('.store-basket').length===3);
 await page.locator('#proposal-store-limit').selectOption('single');
 await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='single'&&document.querySelectorAll('.store-basket').length===0);
 assert.equal(await page.locator('[data-selected-product]').count(),0);
 await page.locator('#proposal-store-limit').selectOption('best');
 await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='best'&&document.querySelectorAll('.store-basket').length===3);
 await page.evaluate(()=>{const original=CartwiseBasket.solve;window.__basketCalls=0;CartwiseBasket.solve=(...args)=>{window.__basketCalls++;return original(...args);};});
 await page.locator('[data-proposal-mode=unit]').click();
 await page.waitForFunction(()=>document.querySelector('[data-proposal-mode=unit]')?.getAttribute('aria-pressed')==='true'&&document.querySelectorAll('.product-results-grid .product-result').length===3);
 assert.equal(await page.locator('.product-results-grid .product-result').count(),3,'Exactly one card per requested item');
 assert.equal(await page.locator('[data-selected-product]').count(),3);
 assert.equal(await page.locator('[data-change-item]').count(),3);
 const second=page.locator('.product-results-grid .product-result').nth(1);
 assert.match(await second.innerText(),/فروشگاه ب/);
 assert.equal(await page.locator('.unit-ranked-offer,.unit-result-item,.store-basket,.basket-summary,.purchase-checklist,.checkout-summary').count(),0);
 assert.equal(await page.locator('#proposal-store-limit').count(),0);assert.equal(await page.locator('#proposal-payment-mode').count(),0);assert.equal(await page.locator('#read-payment-fees').count(),0);
 await second.locator('[data-change-item]').click();
 assert.equal(await page.locator('#choice-dialog .offer-option').count(),3);
 const alternative=page.locator('#choice-dialog .copyable-offer').filter({hasText:'نوشابه ۱ لیتر'});assert.equal(await alternative.locator('[data-exclude-product]').isChecked(),false);
 for(const theme of ['simple','modern','traditional']){await page.evaluate(theme=>CartwiseAppearance.setTheme(theme),theme);const layout=await alternative.evaluate(e=>{const card=e.querySelector('.offer-option'),box=e.querySelector('input[type=checkbox]'),price=card.querySelector('.offer-prices'),unit=card.querySelector('.unit-price'),r=card.getBoundingClientRect(),b=box.getBoundingClientRect();return {inside:b.top>=r.top&&b.bottom<=r.bottom&&b.left>=r.left&&b.right<=r.right,priceFirst:price.getBoundingClientRect().top<unit.getBoundingClientRect().top,nested:card.contains(box)};});assert.deepEqual(layout,{inside:true,priceFirst:true,nested:false},'Compact card layout in '+theme);}assert.equal(await alternative.locator('.offer-option').isDisabled(),true);
 await alternative.locator('[data-exclude-product]').check();await page.waitForFunction(()=>document.querySelectorAll('.product-results-grid .product-result')[1]?.textContent.includes('نوشابه ۱ لیتر'));assert.equal(await alternative.locator('.offer-option').isDisabled(),false);
 await alternative.locator('[data-exclude-product]').uncheck();await page.waitForFunction(()=>document.querySelectorAll('.product-results-grid .product-result')[1]?.textContent.includes('پپسی ۱ لیتر'));assert.equal(await alternative.locator('.offer-option').isDisabled(),true);
 await page.locator('#choice-dialog .offer-option').filter({hasText:'فروشگاه الف'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.product-results-grid .product-result')[1]?.textContent.includes('فروشگاه الف'));
 assert.equal(await second.locator('[data-manual-lock]').count(),1);
 await second.locator('[data-unlock-item]').click();
 await page.waitForFunction(()=>document.querySelectorAll('.product-results-grid .product-result')[1]?.textContent.includes('فروشگاه ب'));
 assert.equal(await second.locator('[data-manual-lock]').count(),0);
 assert.equal(await page.evaluate(()=>window.__basketCalls),0,'Unit cards and manual choices must not invoke the basket solver');
 await page.locator('[data-proposal-mode=basket]').click();await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='best'&&document.querySelectorAll('.store-basket').length===3);
 assert.equal(await page.evaluate(()=>window.__searchCount),1,'Changing mode must not search again');
 for(const theme of ['simple','modern','traditional']){await page.evaluate(theme=>CartwiseAppearance.setTheme(theme),theme);const disabled=page.locator('[data-quantity-item][data-delta="-1"]').first();assert.equal(await disabled.isDisabled(),true);assert.equal(await disabled.evaluate(e=>getComputedStyle(e).cursor),'default');}
 await page.click('[data-tab=settings]');await page.waitForFunction(()=>document.getElementById('app-version').textContent.includes('نسخه'));
 const release=require('../../cartoptimizer/release.json');
 let updateRequests=0,rows=[{tag_name:'v99.0.0',prerelease:true,draft:false}];
 await page.route('https://api.github.com/repos/mojtaba-brz/ShopingCartOptimizer/releases?per_page=10',r=>{updateRequests++;return r.fulfill({json:rows});});
 if(release.channel==='stable'){
  await page.click('#check-update');
  await page.waitForFunction(()=>!document.getElementById('check-update').disabled&&document.querySelector('.update-controls p').textContent===CartwiseI18n.text('نسخهٔ جدیدتری در کانال انتشار شما موجود نیست.'));
  assert.equal(await page.locator('.update-controls a').isVisible(),false,'Stable channel must reject prereleases');
  assert.equal(updateRequests,1);
 }
 rows=[{tag_name:'v100.0.0',prerelease:true,draft:false},{tag_name:'v99.0.0',prerelease:false,draft:false}];
 const expected=release.channel==='stable'?'v99.0.0':'v100.0.0',expectedRequests=release.channel==='stable'?2:1;
 await page.click('#check-update');await page.waitForFunction(()=>!document.querySelector('.update-controls a').hidden);assert.equal(await page.locator('.update-controls a').getAttribute('href'),'https://github.com/mojtaba-brz/ShopingCartOptimizer/releases/tag/'+expected);assert.equal(updateRequests,expectedRequests,'Updates are requested only on demand');
 await page.evaluate(()=>CartwiseAndroid.updateSource=()=> 'bazaar');await page.click('#check-update');await page.waitForFunction(()=>document.querySelector('.update-controls a').href==='https://cafebazaar.ir/app/ir.sabadchin.app');assert.equal(updateRequests,expectedRequests,'Store installs stay with their original distributor');
 await page.evaluate(()=>CartwiseAndroid.updateSource=()=> 'direct');await page.unroute('https://api.github.com/repos/mojtaba-brz/ShopingCartOptimizer/releases?per_page=10');await page.route('https://api.github.com/repos/mojtaba-brz/ShopingCartOptimizer/releases?per_page=10',r=>r.fulfill({status:503,body:''}));await page.click('#check-update');await page.waitForFunction(()=>!document.getElementById('check-update').disabled&&document.querySelector('.update-controls p').textContent.includes('انجام نشد'));assert.equal(await page.locator('.update-controls a').isVisible(),false);
 await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');await page.evaluate(()=>{localStorage.clear();state=initialState();state.items=[{id:'oil',name:'روغن',quantity:1}];save();});await page.click('#optimize');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'on_demand',items:[{id:'oil',products:[{title:'روغن مایع ۱ لیتر',regular_price:1000000,promo_price:null,store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket'},{title:'روغن سرخ کردنی بهار ۹۲۰ گرم',regular_price:800000,promo_price:null,store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket'},{title:'روغن بهار',regular_price:1000,promo_price:null,store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket'}]}],checkout_quotes:[]}})));
 await page.waitForFunction(()=>document.querySelector('[data-proposal-mode=basket]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('#proposal-store-limit')?.value==='best'&&document.querySelector('#proposal-payment-mode')?.value==='installments'&&document.querySelector('[data-change-item=oil]'));
 assert.equal(await page.locator('.mode-comparison').evaluate(e=>e.open),false);assert.ok(await page.locator('.mode-comparison').evaluate(e=>e.getBoundingClientRect().height<=60));
 await page.locator('[data-proposal-mode=unit]').click();await page.waitForFunction(()=>document.querySelector('[data-proposal-mode=unit]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('[data-selected-product]')?.textContent.includes('روغن سرخ کردنی بهار'));
 await page.locator('[data-change-item=oil]').click();assert.equal(await page.locator('#choice-units,[data-choice-unit]').count(),0);assert.equal(await page.locator('#choice-list .offer-option').count(),3);assert.match(await page.locator('#choice-list .offer-option').first().innerText(),/روغن سرخ کردنی بهار/);assert.match(await page.locator('#choice-list .offer-option').first().innerText(),/لیتر/);const convertedOil=page.locator('#choice-list .offer-option').filter({hasText:'روغن سرخ کردنی بهار ۹۲۰ گرم'});assert.match(await convertedOil.locator('.pack-size').innerText(),/تبدیل شده/);assert.match(await convertedOil.locator('.unit-price').innerText(),/تبدیل شده/);assert.doesNotMatch(await convertedOil.innerText(),/فرضی|تقریبی/);assert.doesNotMatch(await page.locator('#choice-list .offer-option').filter({hasText:'روغن مایع ۱ لیتر'}).locator('.unit-price').innerText(),/تبدیل شده|فرضی|تقریبی/);assert.equal(await page.locator('#choice-list .choice-section-heading').count(),1);
 const oilCheck=page.locator('#choice-list [data-exclude-product]').first();await oilCheck.uncheck();await page.waitForFunction(()=>!document.querySelector('#choice-list [data-exclude-product]').checked);await page.locator('#choice-select-all').click();await page.waitForFunction(()=>[...document.querySelectorAll('#choice-list [data-exclude-product]')].every(e=>e.checked));assert.equal(await page.locator('#choice-select-all').isDisabled(),true);
 // A short mobile viewport and a large catalogue must never collapse card rows.
 await page.locator('#choice-dialog [data-close-choice]').click();
 await page.setViewportSize({width:393,height:873});
 await page.evaluate(()=>{state.items=[{id:'cola',name:'پپسی',quantity:1}];save();});
 await page.click('#optimize');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'on_demand',checkout_quotes:[],items:[{id:'cola',products:Array.from({length:50},(_,i)=>({title:'نوشابه پپسی '+(330+i)+' میلی لیتر',regular_price:500000+i*1000,promo_price:null,store_name:'فروشگاه الف',store_id:'a',store_type:'supermarket'}))}]}})));
 await page.waitForFunction(()=>document.querySelector('[data-change-item=cola]'));
 await page.locator('[data-change-item=cola]').click();
 assert.equal(await page.locator('#choice-list .copyable-offer').count(),50);
 for(const theme of ['ancient-iran','simple','modern','traditional','pastel-blue','pastel-green','pearl','pomegranate','rose','turquoise']){
  await page.evaluate(theme=>CartwiseAppearance.setTheme(theme),theme);
  for(const scheme of ['light','dark']){
   await page.evaluate(scheme=>document.documentElement.dataset.colorScheme=scheme,scheme);
   assert.ok(await page.evaluate(()=>{const list=document.querySelector('#choice-list'),cards=[...list.querySelectorAll('.copyable-offer')];return list.clientHeight>70&&list.scrollHeight>list.clientHeight&&cards.every(e=>e.getBoundingClientRect().height>=e.querySelector('.offer-option').getBoundingClientRect().height&&e.getBoundingClientRect().height>=90);}),theme+' '+scheme+' cards retain full height');
   await page.locator('#choice-list .copyable-offer').last().scrollIntoViewIfNeeded();
   assert.ok(await page.locator('#choice-list .copyable-offer').last().locator('.offer-title').isVisible());
  }
 }
 await page.locator('#choice-dialog [data-close-choice]').click();
 assert.deepEqual(errors,[]);await browser.close();console.log('Global caps, unit-only sorting, unlimited mode and catalogue reuse passed');
})().catch(e=>{console.error(e);process.exit(1)});
