const {chromium}=require('playwright'),assert=require('node:assert/strict'),release=require('../../cartoptimizer/release.json');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:915}}),errors=[],jobs=[],cancellations=[];
  page.on('pageerror',e=>errors.push(e.message));
  let delivery={location:'ارسال به ونک',coordinates:'35.7|51.4',shipment_type:'on_demand'};
  const data=()=>JSON.parse(localStorage.getItem('cartwise.smart-watches.v1')||'{"watches":[]}').watches;
  await page.route('**/api/live/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;let response={};
   if(path.endsWith('/location'))response={...delivery,app_version:release.version};
   else if(path.endsWith('/search')){const items=req.postDataJSON().items,id='job-'+jobs.length;jobs.push({items,id});response={id};}
   else if(path.endsWith('/status')){
    const job=jobs.find(j=>j.id===new URL(req.url()).searchParams.get('id'));
    const now=new Date().toISOString();
    response={state:'done',result:{source:'digikala-automatic',search_job_id:job.id,requested_items:job.items,...delivery,captured_at:now,items:job.items.map(i=>({id:i.id,products:[{title:'شیر کم چرب ۱ لیتر',store_id:'s',store_name:'shop',store_type:'supermarket',product_id:'milk',regular_price:600000,promo_price:420000,has_stock:true}]})),checkout_quotes:[{source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:now,store_id:'s',store_name:'shop',store_type:'supermarket',fields:{delivery_fee:{value:30000},service_fee:{value:0}},notices:[]}],resources:{state_limit:80000,solve_ms:800}}};
   }else if(path.endsWith('/cancel')){cancellations.push(req.postDataJSON().id);response={cancelled:true};}
   return route.fulfill({json:response});
  });
  await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true'&&JSON.parse(CartwiseRetailer.savedDelivery()).coordinates);
  await page.evaluate(()=>{state=initialState();state.items=[{id:'milk',name:'شیر کم چرب',department:'supermarket',quantity:1}];save();});
  const initial=await page.evaluate(()=>state.items);
  const open=()=>page.locator('#smart-watch-open').click(),dialog=page.locator('#smart-watch-dialog'),form=dialog.locator('[data-form]');
  await open();await dialog.locator('[data-create] summary').click();await form.locator('[name=unit]').selectOption('ml');await form.locator('[name=target]').fill('45000');await form.locator('button[type=submit]').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('cartwise.smart-watches.v1')).watches[0]?.lastAlert?.amount===420000);
  assert.equal(jobs.length,1);assert.equal(jobs[0].items[0].id,'watch-0');assert.deepEqual(await page.evaluate(()=>state.items),initial);assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.smart-watches.notifications.v1')),null);
  await dialog.locator('[data-create] summary').click();await form.locator('[name=kind]').selectOption('basket');await form.locator('[name=target]').fill('80000');await form.locator('button[type=submit]').click();
  // Refresh if the preceding product check was still finishing when the basket was added.
  await page.evaluate(()=>CartwiseSmartWatch.refresh());
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('cartwise.smart-watches.v1')).watches[1]?.lastAlert?.amount===750000,{},{timeout:45000});
  assert.equal(jobs.length,2);assert.deepEqual(await page.evaluate(()=>state.items),initial);
  await dialog.locator('[data-watch-id]').nth(1).locator('[data-offer-details] summary').click();
  assert.ok((await dialog.locator('[data-watch-id]').nth(1).locator('[data-offer-details]').innerText()).includes('شیر کم چرب ۱ لیتر'));
  assert.equal(await dialog.locator('[data-watch-id]').nth(1).locator('.watch-order').count(),1);
  await dialog.locator('[data-close]').click();await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  await open();assert.equal(await dialog.locator('[data-watch-id]').count(),2);assert.equal(await page.evaluate(data).then(w=>w[0].history.length),1);assert.equal(await page.evaluate(data).then(w=>w[1].lastAlert.details.orders[0].installment),300000);
  await dialog.locator('[data-watch-id]').first().getByRole('button',{name:'توقف پایش'}).click();assert.equal((await page.evaluate(data))[0].paused,true);
  page.once('dialog',d=>d.accept());await dialog.locator('[data-watch-id]').first().getByRole('button',{name:'حذف',exact:true}).click();
  assert.equal((await page.evaluate(data)).length,1);assert.deepEqual(await page.evaluate(()=>state.items),initial);assert.deepEqual(errors,[]);
  console.log('Desktop product and basket watch retrieval, persistence, alert and shopping-list isolation passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
