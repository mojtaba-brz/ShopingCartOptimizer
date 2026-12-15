const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']}),page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.stack));
 await page.addInitScript(()=>{window.__nativeCancels=0;window.CartwiseAndroid={findAutomatically:()=>{},cancelAutomaticSearch:()=>{window.__nativeCancels++;window.dispatchEvent(new CustomEvent('cartwise:auto-cancelled',{detail:{}}));},savedDelivery:()=>JSON.stringify({location:'ارسال به ونک',shipment_type:'scheduled'}),openDigikala:()=>{}};});
 await page.goto('http://127.0.0.1:8765');await page.waitForSelector('#search-new');
 await page.evaluate(()=>{
  localStorage.clear();state=initialState();state.items=[{id:'water',name:'آب معدنی',quantity:1}];save();localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'unlimited',payment:'cash'}));
  const solve=CartwiseBasket.solveInWorker;window.__holdOptimization=true;window.__lateProgress=0;window.__solverCalls=0;window.__doneCalls=0;window.__workerReturns=0;
  CartwiseBasket.solveInWorker=async(...args)=>{window.__solverCalls++;while(window.__pauseBeforeSolve&&!args[6]())await new Promise(r=>setTimeout(r,5));const result=await solve(...args);window.__workerReturns++;while(window.__holdOptimization&&!args[6]())await new Promise(r=>setTimeout(r,5));if(args[6]()){args[7]?.({...result,best:{...result.best,total:1},searching:true});window.__lateProgress++;throw Error('cancelled');}window.__doneCalls++;return result;};
  window.__payload={source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',captured_at:new Date().toISOString(),items:[{id:'water',products:[{title:'آب معدنی 1 لیتر',product_id:'water',regular_price:1000000,promo_price:null,store_name:'shop',store_id:'s',store_type:'supermarket'}]}],checkout_quotes:[{source:'digikala-visible-checkout',page_kind:'store',store_name:'shop',store_id:'s',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:100000},service_fee:{value:0}},notices:[]}]};
 });
 const emit=name=>page.evaluate(name=>window.dispatchEvent(new CustomEvent(name,{detail:window.__payload})),name);
 await page.click('#optimize');await emit('cartwise:auto-preview');await page.waitForSelector('.store-basket');
 assert.equal(await page.locator('#stop-optimization,.optimization-progress').count(),0,'No separate optimization workflow');
 assert.equal(await page.locator('.search-progress').count(),1);assert.ok(await page.locator('#stop-search').isVisible());
 assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۱۰[٬,]۰۰۰/);assert.match(await page.locator('.summary-regular-total').innerText(),/۱۰۰[٬,]۰۰۰/);
 await emit('cartwise:auto-preview');await page.waitForTimeout(500);assert.equal(await page.evaluate(()=>__solverCalls),1,'Unchanged previews reuse ongoing work');
 await emit('cartwise:auto-results');await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>__solverCalls),1,'End of retrieval continues the same optimization');assert.ok(await page.locator('#stop-search').isVisible());
 assert.equal(await page.locator('[data-optimization-count]').isVisible(),false,'Parallel message disappears after retrieval');assert.ok(await page.locator('[data-stage]').isVisible());assert.doesNotMatch(await page.locator('[data-stage]').innerText(),/موازی/);assert.equal(await page.locator('.search-progress progress').count(),1);
 await page.waitForFunction(()=>__workerReturns===1);await page.click('#stop-search');await page.waitForFunction(()=>__lateProgress===1);
 assert.equal(await page.evaluate(()=>__nativeCancels),0,'A completed fetch has no native search left to cancel');assert.equal(await page.locator('#stop-search').isVisible(),false);
 assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۱۰[٬,]۰۰۰/,'Stop keeps the current basket; stale updates are ignored');
 await page.evaluate(()=>{window.__holdOptimization=false;});await page.click('[data-proposal-mode=unit]');await page.click('[data-proposal-mode=basket]');await page.waitForFunction(()=>__doneCalls===1&&!document.body.classList.contains('search-running'));
 // Settings must retain existing products and baskets until their replacement is ready.
 await page.evaluate(()=>{window.__pauseBeforeSolve=true;window.__blankResults=false;window.__resultObserver=new MutationObserver(()=>{if(!document.querySelector('.store-basket')||!document.querySelector('.product-result'))window.__blankResults=true;});window.__resultObserver.observe(document.getElementById('results'),{childList:true,subtree:true});});
 await page.selectOption('#proposal-payment-mode','installments');await page.waitForFunction(()=>document.getElementById('results').getAttribute('aria-busy')==='true');
 assert.equal(await page.locator('.store-basket').count(),1);assert.equal(await page.locator('.product-result').count(),1);assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۱۰[٬,]۰۰۰/);
 await page.evaluate(()=>{window.__pauseBeforeSolve=false;});await page.waitForFunction(()=>document.getElementById('results').getAttribute('aria-busy')==='false');
 assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۴۰[٬,]۰۰۰/);assert.equal(await page.evaluate(()=>__blankResults),false);
 const cachedCalls=await page.evaluate(()=>__solverCalls);await page.selectOption('#proposal-store-limit','single');await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>__solverCalls),cachedCalls,'Store-count mode reuses already computed modes');await page.selectOption('#proposal-store-limit','best');await page.evaluate(()=>__resultObserver.disconnect());
 // If the preview was already fully optimized, final retrieval must not start another run.
 await page.click('#optimize');await emit('cartwise:auto-preview');await page.waitForFunction(()=>busy&&!document.querySelector('.previous-search-note')&&document.querySelector('.store-basket')&&document.getElementById('results').getAttribute('aria-busy')==='false');const completedCalls=await page.evaluate(()=>__solverCalls);
 await emit('cartwise:auto-results');await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>__solverCalls),completedCalls);assert.equal(await page.locator('#stop-search').isVisible(),false);
 // One stop action during retrieval cancels both activities without restarting optimization.
 const returned=await page.evaluate(()=>__workerReturns);await page.evaluate(()=>{window.__holdOptimization=true;window.__payload.items[0].products[0].regular_price=1100000;});await page.click('#optimize');await emit('cartwise:auto-preview');await page.waitForFunction(n=>__solverCalls===n,completedCalls+1);await page.waitForFunction(n=>__workerReturns>n&&/۱۲۰[٬,]۰۰۰/.test(document.querySelector('.basket-summary .summary-price strong')?.textContent||''),returned);await page.click('#stop-search');await page.waitForFunction(()=>__nativeCancels===1&&__lateProgress===2);await page.waitForTimeout(200);
 assert.equal(await page.evaluate(()=>__solverCalls),completedCalls+1);assert.equal(await page.locator('#stop-search').isVisible(),false);assert.match(await page.locator('.basket-summary .summary-price strong').innerText(),/۱۲۰[٬,]۰۰۰/);
 assert.deepEqual(errors,[]);await browser.close();console.log('One live search/optimization flow, unchanged-input continuation, no duplicate final solve, unified stop and incumbent retention passed');
})().catch(e=>{console.error(e);process.exit(1)});
