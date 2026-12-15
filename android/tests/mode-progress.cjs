const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']}),page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>{errors.push(e.stack);console.error(e.stack);});
 await page.addInitScript(()=>{window.CartwiseAndroid={findAutomatically:()=>{},cancelAutomaticSearch:()=>{},savedDelivery:()=>JSON.stringify({location:'ارسال به ونک',shipment_type:'scheduled'}),openDigikala:()=>{}};});
 await page.goto('http://127.0.0.1:8765');await page.waitForSelector('#search-new');
 await page.evaluate(()=>{
  localStorage.clear();state=initialState();state.items=[{id:'water',name:'آب معدنی',quantity:1}];save();localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'unit',payment:'cash'}));
  const solve=CartwiseBasket.solve;window.__paused=true;window.__calls=0;window.__done=0;
  CartwiseBasket.solve=async(...args)=>{window.__calls++;window.__status=args[8];args[8]?.({phase:'options',checked:0,pruned:0,completed:0,total:2});while(window.__paused&&!args[6]())await new Promise(r=>setTimeout(r,5));if(args[6]())throw Error('cancelled');const result=await solve(...args);window.__done++;return result;};
  window.__payload={source:'digikala-automatic',location:'ارسال به ونک',shipment_type:'scheduled',captured_at:new Date().toISOString(),items:[{id:'water',products:[{title:'آب معدنی 1 لیتر',product_id:'water',regular_price:1000000,promo_price:null,store_name:'shop',store_id:'s',store_type:'supermarket'}]}],checkout_quotes:[]};
 });
 const emit=name=>page.evaluate(name=>window.dispatchEvent(new CustomEvent(name,{detail:window.__payload})),name);
 await page.click('#optimize');await emit('cartwise:auto-preview');await page.waitForSelector('.product-result',{timeout:5000}).catch(async e=>{console.error(await page.locator('#results').innerText());console.error(await page.evaluate(()=>({calls:window.__calls,busy,message:document.querySelector('[role=alert]')?.textContent})));throw e;});
 assert.equal(await page.evaluate(()=>busy),true,'Search is still retrieving');
 await page.click('[data-proposal-mode=basket]');await page.waitForFunction(()=>__calls===1);
 assert.equal(await page.locator('[data-proposal-mode=basket]').getAttribute('aria-pressed'),'true','Mode selection changes before a basket has been calculated');
 assert.equal(await page.locator('#proposal-payment-mode').isVisible(),true);assert.equal(await page.locator('.product-result').count(),1,'Existing goods stay visible');assert.equal(await page.locator('[data-unit-mode-note]').count(),0);
 const bar=page.locator('[data-optimization-progress]');assert.equal(await bar.isVisible(),true);
 await page.evaluate(()=>__status({phase:'options',checked:31104,pruned:0,completed:1,total:2}));assert.equal(await bar.getAttribute('value'),null,'Item count does not imply computational percentage');assert.match(await page.locator('[data-optimization-count]').innerText(),/۱ از ۲ قلم/);
 await page.evaluate(()=>{window.__payload.items[0].products[0].regular_price=900000;});await emit('cartwise:auto-preview');await page.waitForFunction(()=>__calls===2);
 assert.match(await page.locator('[data-optimization-count]').innerText(),/۳۱[٬,]۱۰۴/,'Cumulative work survives a new catalogue revision');
 await page.evaluate(()=>__status({phase:'orders',checked:10,pruned:2}));assert.equal(await bar.getAttribute('value'),null,'Unknown phase size is indeterminate');assert.match(await page.locator('[data-optimization-count]').innerText(),/۳۱[٬,]۱۱۴/);
 await page.evaluate(()=>{window.__paused=false;});await page.waitForSelector('.store-basket');
 await page.waitForFunction(()=>__done===1);assert.doesNotMatch(await page.locator('[data-optimization-count]').innerText(),/محاسبهٔ سبد کامل شد/,'A provisional calculation does not claim overall completion');
 assert.equal(await page.evaluate(()=>busy),true);await emit('cartwise:auto-results');await page.waitForFunction(()=>!busy&&document.getElementById('results').getAttribute('aria-busy')==='false');
 const calls=await page.evaluate(()=>__calls);await page.click('[data-proposal-mode=unit]');await page.click('[data-proposal-mode=basket]');await page.waitForSelector('.store-basket');assert.equal(await page.evaluate(()=>__calls),calls,'A completed unchanged basket is reused');
 assert.deepEqual(errors,[]);await browser.close();console.log('Active-search mode switch, immediate controls, preserved goods, phase progress, cumulative revisions and completed-cache reuse passed');
})().catch(e=>{console.error(e);process.exit(1)});
