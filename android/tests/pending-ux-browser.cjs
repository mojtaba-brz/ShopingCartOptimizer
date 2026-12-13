const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:915}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.CartwiseAndroid={savedDelivery:()=>JSON.stringify({location:'Tehran fixture',shipment_type:'on_demand',coordinates:'35.7|51.4'}),chooseSavedDelivery:(label,coords)=>window.__selectedSavedAddress=[label,coords],findAutomatically:()=>{},readCheckout:()=>{},openDigikala:()=>{},saveJSON:()=>{},setAppearance:()=>{},shareShoppingList:raw=>{window.__sharedList=raw;return true;},takeIncomingShoppingList:()=>{const r=window.__incomingList||'';window.__incomingList='';return r;}};});
  const response=await page.request.get('http://127.0.0.1:8765/pending-ux.js');assert.equal(response.status(),200);
  await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  await page.evaluate(()=>{state.items=[];save();showTab('list');});
  for(const theme of ['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'])for(const dark of [false,true]){
   await page.evaluate(({theme,dark})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(dark);},{theme,dark});
   for(const selector of ['#items .empty .empty-icon','#results .empty .empty-icon']){
    const glyph=page.locator(selector).first();assert.equal(await glyph.count(),1,selector);
    const style=await glyph.evaluate(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.backgroundImage,s.borderTopWidth,s.boxShadow];});
    assert.deepEqual(style,['rgba(0, 0, 0, 0)','none','0px','none'],theme+' '+dark+' '+selector);
   }
  }
  await page.evaluate(()=>{CartwiseAppearance.setTheme('simple');CartwiseAppearance.setNightMode(false);showTab('settings');});
  await page.locator('#named-addresses input').fill('Home');await page.locator('#named-addresses button').first().click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.named-deliveries.v1')).length),1);
  await page.locator('#named-addresses .saved-list-row button').first().click();assert.deepEqual(await page.evaluate(()=>window.__selectedSavedAddress),['Tehran fixture','35.7|51.4']);
  assert.equal(await page.locator('#preferred-mode').inputValue(),'unlimited');assert.equal(await page.locator('#preferred-payment').inputValue(),'installments');await page.locator('#preferred-count').fill('3');await page.locator('#preferred-department').selectOption('bakery');await page.locator('#shopping-preferences-form [type=submit]').click();
  await page.evaluate(()=>showTab('list'));await page.locator('#item-form [name=name]').fill('نان');await page.locator('#item-form [type=submit]').click();assert.deepEqual(await page.evaluate(()=>[state.items[0].quantity,state.items[0].department]),[3,'bakery']);
  await page.locator('#item-form [name=name]').fill('draft fixture');await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');await page.evaluate(()=>showTab('list'));
  assert.equal(await page.locator('#recover-shopping-draft').isVisible(),true);await page.locator('#recover-shopping-draft button').first().click();assert.equal(await page.locator('#item-form [name=name]').inputValue(),'draft fixture');await page.locator('#item-form [name=name]').fill('');
  for(const id of ['bulk-entry','toggle-entry-count','open-collaborative-list','share-shopping-list','open-shopping-history','list-budget-input'])assert.equal(await page.locator('#'+id).count(),0,id+' retired');
  assert.equal(await page.locator('.compact-brand-row .nav[data-tab=settings]').count(),1);
  assert.equal(await page.locator('.compact-dock .run-bar').count(),1);
  const row=page.locator('#items .compact-item').first();assert.equal(await row.locator('.compact-group summary svg').count(),1);await row.locator('.compact-group summary').click();await row.locator('.compact-group-menu button').filter({hasText:'میوه و سبزیجات'}).click();assert.equal(await page.evaluate(()=>state.items[0].department),'produce');
  // Geometry, not just DOM presence: verify a genuinely compact dock and continuous header.
  await page.evaluate(()=>showTab('list'));
  for(const theme of ['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'])for(const dark of [false,true]){
   await page.evaluate(({theme,dark})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(dark);},{theme,dark});
   const geometry=await page.evaluate(()=>{
    const rect=e=>e.getBoundingClientRect(),dock=document.querySelector('.compact-dock'),header=document.querySelector('.compact-brand-row'),brand=header.querySelector('.brand'),gear=header.querySelector('.compact-settings'),shortcut=document.querySelector('#shopping-shortcuts'),add=document.querySelector('#item-form [type=submit]'),input=document.querySelector('#item-form [name=name]'),controls=[...dock.querySelectorAll('button')].filter(e=>e.getClientRects().length),d=rect(dock),h=rect(header),g=rect(gear);
    return {dockHeight:d.height,emptyBottom:d.bottom-Math.max(...controls.map(e=>rect(e).bottom)),gearInside:g.left>=h.left&&g.right<=h.right&&g.top>=h.top&&g.bottom<=h.bottom,headerGradient:getComputedStyle(header).backgroundImage,brandBackground:getComputedStyle(brand).backgroundImage,shortcutWidth:rect(shortcut).width,shortcutIcon:rect(shortcut.querySelector('svg')).width,barBackground:getComputedStyle(dock.querySelector('.run-bar')).backgroundImage,barColor:getComputedStyle(dock.querySelector('.run-bar')).backgroundColor,barBorder:getComputedStyle(dock.querySelector('.run-bar')).borderTopWidth,sameRow:Math.abs((rect(shortcut).top+rect(shortcut).height/2)-(rect(add).top+rect(add).height/2))<=1&&Math.abs(rect(input).top-rect(add).top)<=1,aboutParagraphs:document.querySelectorAll('#about-sabadchin > p:not(#app-version):not(#ui-revision)').length};
   });
   assert.ok(geometry.dockHeight<=80&&geometry.emptyBottom<=10,theme+' excess dock height '+JSON.stringify(geometry));
   assert.ok(geometry.gearInside&&geometry.headerGradient.includes('gradient')&&geometry.brandBackground==='none',theme+' split header '+JSON.stringify(geometry));
   assert.ok(geometry.sameRow&&geometry.shortcutWidth<=32.5&&geometry.shortcutIcon<=14.5,theme+' oversized shortcut '+JSON.stringify(geometry));
   assert.equal(geometry.barBackground,'none',theme+' extra search panel gradient');assert.equal(geometry.barColor,'rgba(0, 0, 0, 0)',theme+' extra search panel fill');assert.equal(geometry.barBorder,'0px',theme+' extra search panel border');
   assert.equal(geometry.aboutParagraphs,3);
  }
  await page.evaluate(()=>{CartwiseAppearance.setTheme('ancient-iran');CartwiseAppearance.setNightMode(true);});
  const group=row.locator('.compact-group');await group.locator('summary').click();assert.ok(await group.evaluate(e=>e.open));await page.locator('#item-form [name=name]').click();assert.equal(await group.evaluate(e=>e.open),false);await page.locator('#item-form [name=name]').blur();
  await page.evaluate(()=>showTab('settings'));assert.equal(await page.locator('#ui-revision').innerText(),'UI r27');await page.evaluate(()=>showTab('list'));
  // Existing results must update dynamic reference labels without replacing controls or solving again.
  await page.evaluate(async()=>{await CartwiseI18n.ready;const item={id:'fixture',name:'شیر',quantity:1,department:'supermarket'},p={complete:true,unknown_fees:0,price_unknown:0,total:10001,picks:[{item_id:item.id,unit:'ml',target:1000,total:1000}]};localStorage.setItem('cartwise.shopping-budget.v1','10000');CartwisePendingUX.renderComparison({baskets:{two:p,best:{...p,total:9001}},mode:'two',items:[item],partial:false,time:Date.now(),recalculate:()=>{throw Error('Locale switch must not recalculate');}});window.__referenceRow=document.querySelector('#reference-budget-comparison p[data-no-translate]');window.__alternative=document.querySelector('#reference-budget-comparison button[data-no-translate]');});
  for(const locale of ['en','ckb','ku','az-Arab','fa']){await page.evaluate(l=>CartwiseI18n.setLanguage(l),locale);assert.ok(await page.evaluate(()=>{const row=document.querySelector('#reference-budget-comparison p[data-no-translate]'),b=document.querySelector('#reference-budget-comparison button[data-no-translate]'),label=CartwiseI18n.text('بدون محدودیت');return row===window.__referenceRow&&!b&&row.textContent.includes(label);}),locale+' reference and alternative labels');}
  await page.evaluate(()=>localStorage.removeItem('cartwise.shopping-budget.v1'));
  assert.deepEqual(errors,[]);console.log('Pending UX: named address selection, explicit preferences, reload draft recovery and retired entry points and compact group controls passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});