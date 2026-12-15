const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  await page.addInitScript(()=>{window.CartwiseAndroid={findAutomatically:()=>{},cancelAutomaticSearch:()=>{},savedDelivery:()=>JSON.stringify({location:'ارسال به ونک',shipment_type:'scheduled'}),openDigikala:()=>{}};});
  await page.goto('http://127.0.0.1:8765');await page.waitForSelector('#search-new');
  await page.evaluate(()=>{
   localStorage.clear();state=initialState();state.items=[{id:'water',name:'آب معدنی',quantity:1}];save();
   localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'unlimited',payment:'cash'}));
   const solve=CartwiseBasket.solveInWorker;window.__reuseCalls=[];window.__finished=0;
   CartwiseBasket.solveInWorker=async(...args)=>{window.__reuseCalls.push({keys:args[1][0].products.map(CartwiseComparison.key),selected:{...args[3]},payment:args[5].payment_mode});const result=await solve(...args);window.__finished++;return result;};
   window.__payload={source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',captured_at:new Date().toISOString(),items:[{id:'water',products:[0,1,2].map(n=>({title:'آب معدنی برند '+['الف','ب','ج'][n]+' 1 لیتر',product_id:'water'+n,regular_price:1000000+100000*n,promo_price:null,store_name:'shop',store_id:'s',store_type:'supermarket'}))}],checkout_quotes:[{source:'digikala-visible-checkout',page_kind:'store',store_name:'shop',store_id:'s',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:100000},service_fee:{value:0}},notices:[]}]};
  });
  const calls=()=>page.evaluate(()=>__reuseCalls.length),settled=()=>page.waitForFunction(()=>document.getElementById('results').getAttribute('aria-busy')==='false');
  const complete=async n=>{await page.waitForFunction(n=>__finished===n&&document.getElementById('results').getAttribute('aria-busy')==='false',n);assert.equal(await calls(),n);};
  const open=()=>page.click('[data-change-item="water"]'),close=()=>page.click('[data-close-choice]');
  const check=key=>page.evaluate(key=>[...document.querySelectorAll('[data-exclude-product]')].find(x=>x.dataset.excludeProduct===key).click(),key);
  await page.click('#optimize');await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:__payload})));await complete(1);
  const original=await page.locator('.basket-summary .summary-price strong').innerText();
  await open();const keys=await page.locator('[data-choice-id]').evaluateAll(nodes=>nodes.map(x=>x.dataset.choiceId));assert.equal(keys.length,3);
  await page.fill('#choice-query','برند');await page.click('.choice-advanced summary');await page.selectOption('#choice-sort','package');await page.fill('#choice-query','');
  assert.equal(await calls(),1,'Display-only changes cannot start a solver');
  await check(keys[1]);await check(keys[2]);await page.waitForTimeout(300);assert.equal(await calls(),1,'Multiple inclusion edits remain batched while the dialog is open');
  assert.equal(await page.locator('[data-pending-choice]').isVisible(),true);await close();await complete(2);
  assert.deepEqual(await page.evaluate(()=>__reuseCalls.at(-1).keys),[keys[0]]);
  await open();await check(keys[1]);await check(keys[2]);await close();await page.waitForTimeout(250);await settled();assert.equal(await calls(),2,'Restoring an identical completed catalogue must reuse its calculation');assert.equal(await page.locator('.basket-summary .summary-price strong').innerText(),original);
  await open();await check(keys[1]);await check(keys[1]);await close();await page.waitForTimeout(250);await settled();assert.equal(await calls(),2,'Reverting a draft change before closing must not launch a solve');
  await page.selectOption('#proposal-payment-mode','installments');await complete(3);
  assert.notEqual(await page.locator('.basket-summary .summary-price strong').innerText(),original);
  await page.selectOption('#proposal-payment-mode','cash');await page.waitForTimeout(250);await settled();assert.equal(await calls(),3,'Returning to a completed payment mode must reuse the result');assert.equal(await page.locator('.basket-summary .summary-price strong').innerText(),original);
  await page.click('.store-filter summary');await page.click('[data-update-optimization]');assert.equal(await calls(),3,'An unchanged store filter is a no-op');
  await open();await page.evaluate(key=>[...document.querySelectorAll('[data-choice-id]')].find(b=>b.dataset.choiceId===key).click(),keys[2]);await complete(4);
  assert.equal(await page.evaluate(()=>__reuseCalls.at(-1).selected.water),keys[2]);assert.notEqual(await page.locator('.basket-summary .summary-price strong').innerText(),original);
  await open();await page.evaluate(key=>[...document.querySelectorAll('[data-choice-id]')].find(b=>b.dataset.choiceId===key).click(),keys[2]);await page.waitForTimeout(250);assert.equal(await calls(),4,'Choosing the same already locked offer does not restart the proof');
  await page.click('[data-unlock-item="water"]');await page.waitForTimeout(250);await settled();assert.equal(await calls(),4,'Returning to automatic selection reuses the original completed basket');assert.equal(await page.locator('.basket-summary .summary-price strong').innerText(),original);
  await page.click('#optimize');await page.evaluate(()=>{__payload.items[0].products[0].regular_price=900000;window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:__payload}));});await complete(5);assert.notEqual(await page.locator('.basket-summary .summary-price strong').innerText(),original,'Price changes require a fresh exact solve');
  // Exercise the report button with a provisional capacity-limited result.
  // This isolates the export contract from the expensive stress fixture.
  await page.evaluate(()=>{const solve=CartwiseBasket.solveInWorker;CartwiseBasket.solveInWorker=async(...args)=>({...await solve(...args),bounded:true,memory_limited:true});});
  await page.click('#optimize');await page.evaluate(()=>{__payload.items[0].products[0].regular_price=800000;window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:__payload}));});
  await complete(6);await page.waitForSelector('#proof-memory-limit [data-export-proof]');
  await page.evaluate(()=>{CartwiseAndroid.saveJSON=(name,raw)=>window.__diagnosticExport={name,raw};});
  await page.click('#proof-memory-limit [data-export-proof]');
  const exported=await page.evaluate(()=>__diagnosticExport);
  assert.equal(exported.name,'sabadchin-optimization-case.json');
  const diagnostic=JSON.parse(exported.raw);
  assert.equal(diagnostic.schema,1);assert.equal(diagnostic.args[0][0].id,'water');assert.equal(diagnostic.args[1][0].products[0].regular_price,800000);
  assert.ok(!exported.raw.includes('ارسال به ونک'),'Delivery address must not be exported');
  // Primary clipboard action, with actual success and failure feedback.
  await page.evaluate(()=>{CartwiseAndroid.copyOptimizationReport=raw=>{window.__copiedReport=raw;return true;};});
  await page.click('#proof-memory-limit [data-copy-proof]');
  await page.waitForFunction(()=>document.getElementById('diagnostic-export-status')?.textContent.includes('کپی شد'));
  assert.deepEqual(JSON.parse(await page.evaluate(()=>__copiedReport)).args,diagnostic.args);
  await page.evaluate(()=>{CartwiseAndroid.copyOptimizationReport=()=>false;});
  await page.click('#proof-memory-limit [data-copy-proof]');
  await page.waitForFunction(()=>document.getElementById('diagnostic-export-status')?.getAttribute('role')==='alert');
  // The desktop/browser fallback must still download the same JSON.
  await page.evaluate(()=>delete CartwiseAndroid.saveJSON);
  const downloading=page.waitForEvent('download');await page.click('#proof-memory-limit [data-export-proof]');
  const download=await downloading;assert.equal(download.suggestedFilename(),exported.name);
  const stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  const desktop=JSON.parse(Buffer.concat(chunks).toString());assert.deepEqual(desktop.args,diagnostic.args);
  assert.deepEqual(errors,[]);console.log('PASS: batched choices, no-op controls, completed input reuse and changed-price invalidation');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
