const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:915}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.CartwiseAndroid={savedDelivery:()=>JSON.stringify({location:'Tehran fixture',shipment_type:'on_demand',coordinates:'35.7|51.4'}),chooseSavedDelivery:(label,coords)=>window.__selectedSavedAddress=[label,coords],findAutomatically:()=>{},readCheckout:()=>{},openDigikala:()=>{},saveJSON:()=>{},setAppearance:()=>{}};});
  const response=await page.request.get('http://127.0.0.1:8765/pending-ux.js');assert.equal(response.status(),200);
  await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  await page.evaluate(()=>{state.items=[];save();showTab('settings');});
  await page.locator('#named-addresses input').fill('Home');await page.locator('#named-addresses button').first().click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.named-deliveries.v1')).length),1);
  await page.locator('#named-addresses .saved-list-row button').first().click();assert.deepEqual(await page.evaluate(()=>window.__selectedSavedAddress),['Tehran fixture','35.7|51.4']);
  await page.locator('#preferred-count').fill('3');await page.locator('#preferred-department').selectOption('bakery');await page.locator('#shopping-preferences-form [type=submit]').click();
  await page.evaluate(()=>showTab('list'));await page.locator('#item-form [name=name]').fill('نان');await page.locator('#item-form [type=submit]').click();assert.deepEqual(await page.evaluate(()=>[state.items[0].quantity,state.items[0].department]),[3,'bakery']);
  await page.locator('#item-form [name=name]').fill('draft fixture');await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');await page.evaluate(()=>showTab('list'));
  assert.equal(await page.locator('#recover-shopping-draft').isVisible(),true);await page.locator('#recover-shopping-draft button').first().click();assert.equal(await page.locator('#item-form [name=name]').inputValue(),'draft fixture');await page.locator('#item-form [name=name]').fill('');
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(e=>e.textContent==='تبادل لیست خرید').click());const field=page.locator('#collaborative-list-text');const data=JSON.parse(await field.inputValue());assert.equal(data.items.length,1);assert.equal(data.items[0].quantity,3);assert.ok(!JSON.stringify(data).includes('Tehran fixture'));
  await page.evaluate(()=>{const d=document.getElementById('collaborative-list'),buttons=d.querySelectorAll('button');buttons[1].click();buttons[2].click();});assert.equal(await page.evaluate(()=>state.items.length),2);assert.equal(await page.evaluate(()=>new Set(state.items.map(i=>i.id)).size),2);
  assert.deepEqual(errors,[]);console.log('Pending UX: named address selection, explicit preferences, reload draft recovery and validated list exchange passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});