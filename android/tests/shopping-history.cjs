const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:915}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.CartwiseAndroid={savedDelivery:()=>JSON.stringify({location:'ارسال به تهران، انقلاب',shipment_type:'on_demand'}),findAutomatically:()=>{},readCheckout:()=>{},openDigikala:()=>{},saveJSON:(name,json)=>window.historyBackupJSON=json,setAppearance:()=>{}};});
  const asset=await page.request.get('http://127.0.0.1:8765/shopping-history.js');assert.equal(asset.status(),200);assert.match(asset.headers()['content-type'],/javascript/);
  await page.goto('http://127.0.0.1:8765');
  try{await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');}catch(e){throw Error('Startup failed: '+JSON.stringify({errors,screen:await page.locator('#startup-screen').innerText()}),{cause:e});}
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>{state.items=[{id:'milk',name:'شیر',quantity:2,department:'supermarket'}];save();showTab('list');});
  assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.shopping-history.v1')),null);
  assert.equal(await page.locator('#open-shopping-history').count(),0);
  assert.equal(await page.locator('#shopping-history').count(),0);
  const entry={id:'legacy',time:Date.now(),items:[{name:'شیر',quantity:2,department:'supermarket'}],paid:12345};
  await page.evaluate(e=>localStorage.setItem('cartwise.shopping-history.v1',JSON.stringify([e])),entry);
  assert.deepEqual(await page.evaluate(()=>CartwiseHistoryBackup.read()),[entry]);
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  assert.deepEqual(await page.evaluate(()=>CartwiseHistoryBackup.read()),[entry]);
  assert.equal(await page.locator('#shopping-history').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
