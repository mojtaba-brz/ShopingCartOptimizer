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
  // Older WebViews may lack this API; the history renderer must not need it.
  await page.evaluate(()=>{for(const id of ['history-summary','history-suggestions','history-rows'])Object.defineProperty(document.getElementById(id),'replaceChildren',{value:undefined});});
  await page.evaluate(()=>{window.__historyReference={mode:'single',currentMode:'two',observedAt:Date.now()-1000,selected:130000,reference:150001};window.CartwiseHistoryReferences=()=>window.__historyReference?[{...window.__historyReference}]:[];window.__estimateSnapshot={value:13000,generation:1,time:Date.now()-1000};window.CartwiseHistoryEstimateSnapshot=()=>window.__estimateSnapshot;});
  await page.locator('#open-shopping-history').click();await page.locator('#history-use-estimate').click();assert.equal(await page.locator('#history-estimated').inputValue(),'13000');await page.evaluate(()=>window.__estimateSnapshot={...window.__estimateSnapshot,generation:2});await page.locator('#history-save button[type=submit]').click();assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.shopping-history.v1')),null);assert.match(await page.locator('#history-status').innerText(),/دیگر معتبر نیست/);await page.locator('#history-use-estimate').click();await page.evaluate(()=>window.__estimateSnapshot=null);await page.locator('#history-save button[type=submit]').click();assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.shopping-history.v1')),null);await page.locator('#history-estimated').fill('13001');await page.locator('#history-reference').selectOption('single');await page.locator('#history-paid').fill('12345');await page.locator('#history-estimated').fill('13000');await page.locator('#history-save button[type=submit]').click();
  await page.locator('#history-save button[type=submit]').click();
  const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.shopping-history.v1')));
  assert.equal(data.length,2);assert.equal(data[0].paid,12345);assert.equal(data[0].estimated,13000);assert.equal(data[1].paid,null);assert.equal(data[1].estimated,undefined);assert.equal(data[0].reference.reference-data[0].reference.selected,20001);assert.equal(data[1].reference,undefined);assert.equal(await page.locator('#history-reference-summary p').count(),3);const expectedDifference=await page.evaluate(()=>CartwiseI18n.number(2000.1,1));assert.ok((await page.locator('#history-reference-summary').innerText()).includes(expectedDifference));assert.ok((await page.locator('#history-rows article').last().innerText()).includes(expectedDifference));
  assert.equal(await page.locator('#history-comparison p').count(),5);assert.equal(await page.locator('#history-months p').count(),1);
  assert.deepEqual(data[0].items,[{name:'شیر',quantity:2,department:'supermarket'}]);assert.ok(!JSON.stringify(data).includes('انقلاب'));
  assert.equal(await page.locator('#history-suggestions button').count(),1);
  await page.locator('#history-suggestions-enabled').uncheck();assert.equal(await page.locator('#history-suggestions button').count(),0);await page.locator('#history-suggestions-enabled').check();assert.equal(await page.locator('#history-suggestions button').count(),1);
  await page.locator('#history-suggestions button').click();
  assert.equal(await page.evaluate(()=>state.items.at(-1).quantity),1);
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  await page.locator('#open-shopping-history').click();assert.equal(await page.locator('#history-rows article').count(),2);
  await page.locator('#history-backup').click();const backup=await page.evaluate(()=>JSON.parse(window.historyBackupJSON));assert.equal(backup.app_backup.history.length,2);assert.equal(backup.app_backup.history[0].estimated,13000);assert.deepEqual(backup.app_backup.history[0].reference,data[0].reference);
  await page.evaluate(()=>downloadBackup());assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(window.historyBackupJSON).app_backup,'history')),false);
  const invalidReference=JSON.parse(JSON.stringify(backup));invalidReference.app_backup.history[0].reference.observedAt=invalidReference.app_backup.history[0].time-900000;assert.equal(await page.evaluate(data=>{try{CartwiseHistoryBackup.validate(data.app_backup.history);return false;}catch{return true;}},invalidReference),true);
  const invalid=JSON.parse(JSON.stringify(backup));invalid.app_backup.history[0].items[0].address='not permitted';assert.equal(await page.evaluate(async data=>{try{await restoreBackup(data);return false;}catch{return true;}},invalid),true);
  page.once('dialog',d=>d.accept());await page.locator('#history-clear').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.shopping-history.v1')),null);
  const accept=d=>d.accept();page.on('dialog',accept);await page.evaluate(async data=>restoreBackup(data),backup);page.off('dialog',accept);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.shopping-history.v1')).length),2);
  await page.evaluate(()=>{const data=JSON.parse(window.historyBackupJSON);window.confirm=()=>true;return restoreBackup(data);});assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.shopping-history.v1')).length),2);
  assert.deepEqual(errors,[]);
  console.log('Shopping history: explicit records, optional actual amount, local suggestions, reload and deletion passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
