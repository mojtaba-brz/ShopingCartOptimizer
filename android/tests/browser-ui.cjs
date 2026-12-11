// Deterministic visible-DOM and application integration checks; no live price claims.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:1});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.stack||e.message));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=','base64');
 await context.route('**/assets/product-image?**',r=>r.fulfill({contentType:'image/png',body:png}));
 await page.addInitScript(()=>{window.__autoSearchCalls=[];window.CartwiseAndroid={findAutomatically:raw=>window.__autoSearchCalls.push(JSON.parse(raw)),readCheckout:()=>{},savedDelivery:()=>JSON.stringify({location:'ارسال به تهران، انقلاب',shipment_type:'scheduled'}),openDigikala:()=>{},saveJSON:()=>{},setAppearance:()=>{}};});
 // Delay the final initialization script and verify that the legacy UI is never visible.
 let releaseStartup;const startupGate=new Promise(resolve=>{releaseStartup=resolve;});
 await page.route('**/startup.js',async route=>{await startupGate;await route.continue();});
 await page.goto('http://127.0.0.1:8765',{waitUntil:'commit'});
 try{
  await page.locator('#startup-screen').waitFor({state:'visible'});
  assert.equal(await page.locator('.sidebar').isVisible(),false);
  assert.equal(await page.locator('.hero').isVisible(),false);
  assert.equal(await page.locator('.run-bar').isVisible(),false);
  assert.equal(await page.locator('#startup-screen img').getAttribute('src'),'/sabadchin-logo.webp');
 }finally{releaseStartup();}
 await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
 await page.unroute('**/startup.js');
 assert.equal(await page.locator('#startup-screen').isVisible(),false);
 assert.equal(await page.locator('.sidebar').isVisible(),true);
 assert.equal(await page.locator('link[rel=icon]').getAttribute('href'),'/sabadchin-logo.webp');
 const logo=await page.request.get('/sabadchin-logo.webp'.replace(/^\//,'http://127.0.0.1:8765/'));assert.ok(logo.ok());assert.deepEqual(await logo.body(),fs.readFileSync('android/app/src/main/res/drawable-nodpi/sabadchin_logo.webp'));
 assert.equal(await page.locator('#jet-account,[data-connect-account],[data-read-account],[data-disconnect-account]').count(),0);
 assert.equal(await page.evaluate(()=>typeof window.CartwiseAccount),'undefined');
 assert.equal(await page.locator('.market small').textContent(),'منبع اطلاعات؛ سبدچین مستقل است');
 assert.ok(await page.locator('.sidebar-foot').textContent().then(s=>s.includes('ذخیره روی این گوشی')),'Android startup must complete after removing the subtitle');
 assert.deepEqual(errors,[]);
 assert.ok(await page.evaluate(async()=> (await document.fonts.load('400 16px Parastoo','سبدچین گچپژ ۱۲۳')).length>0));assert.equal(await page.locator('html').getAttribute('data-theme'),'ancient-iran');assert.match(await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily),/^Parastoo/);assert.match(await page.locator('h2').first().evaluate(e=>getComputedStyle(e).fontFamily),/^Parastoo/);
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');assert.match(await page.locator('#live-location').innerText(),/انقلاب/);
 await page.evaluate(()=>{localStorage.clear();state=initialState();state.items=[{id:'milk',name:'شیر کم چرب ۱ لیتر',quantity:1},{id:'rice',name:'برنج ایرانی ۱ کیلوگرم',quantity:1}];save();});
 // Android bridge progress is rendered in the actual results panel.
 await page.evaluate(()=>{window.CartwiseAndroid.cancelAutomaticSearch=()=>{window.__cancelledInline=true;window.dispatchEvent(new Event('cartwise:auto-cancelled'));};window.CartwiseSearchProgress.nativeStatus({running:true,completed:1,total:2,products:8,stores:2,active_workers:2,tasks:[{id:'milk',name:'شیر',products:8}]});});
 assert.equal(await page.locator('#tab-results>.search-progress').isVisible(),true);
 for(const theme of ['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'])for(const dark of [false,true]){
  await page.evaluate(({theme,dark})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(dark);},{theme,dark});
  assert.equal(await page.locator('.topbar').isVisible(),false,'Empty mobile toolbar must not paint a second background');
  const styles=await page.locator('.search-progress').evaluate(e=>{const a=getComputedStyle(e),b=getComputedStyle(e.querySelector('.choice-search'));return {overflow:a.overflow,radius:a.borderRadius,inner:b.backgroundColor,border:b.borderBottomWidth,padding:a.padding};});
  assert.equal(styles.overflow,'hidden');assert.ok(parseFloat(styles.radius)>0);assert.equal(styles.inner,'rgba(0, 0, 0, 0)');assert.equal(styles.border,'0px');assert.equal(styles.padding,'0px');
  assert.equal(await page.locator('#stop-search').isVisible(),true);
 }
 await page.evaluate(()=>{CartwiseAppearance.setTheme('simple');CartwiseAppearance.setNightMode(false);});
 assert.equal(await page.locator('#results').isVisible(),true);
 assert.equal(await page.locator('dialog.search-progress').count(),0);
 assert.equal(await page.locator('[data-tab=results]').getAttribute('aria-current'),'page');
 assert.equal(await page.locator('.search-progress progress').evaluate(e=>e.value),50);
 await page.waitForFunction(()=>document.querySelector('.parallel-tasks li')?.textContent.includes('شیر'));
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,completed:1,total:2,percent:61,tasks:[]}));
 assert.equal(await page.locator('.search-progress progress').evaluate(e=>e.value),61);
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,completed:1,total:2,percent:55,tasks:[]}));
 assert.equal(await page.locator('.search-progress progress').evaluate(e=>e.value),61,'Progress must not regress when more stores are discovered');
 assert.equal(await page.locator('.parallel-tasks li').count(),0,'Completed task rows are removed');
 await page.click('[data-tab=settings]');
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,completed:1,total:2,tasks:[]}));
 assert.equal(await page.locator('#tab-settings').isVisible(),true,'Updates must not force navigation away from the selected tab');
 assert.equal(await page.locator('#stop-search').isVisible(),true,'Stop is available even on Settings');
 await page.click('[data-tab=results]');
 assert.equal(await page.locator('.run-bar #stop-search').isVisible(),true);
 assert.equal(await page.locator('#optimize').isVisible(),false);
 assert.equal(await page.locator('#search-new').isVisible(),false);
 assert.equal(await page.locator('.sidebar nav').isVisible(),true);
 await page.locator('.run-bar #stop-search').click();
 assert.equal(await page.locator('#optimize').isVisible(),true);
 assert.equal(await page.locator('#search-new').isVisible(),true);
 assert.equal(await page.locator('#stop-search').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__cancelledInline&&!busy),true);
 assert.equal(await page.locator('#results').isVisible(),true);
 assert.equal(await page.locator('.search-progress').isVisible(),false);
 await page.evaluate(()=>{delete window.CartwiseAndroid.cancelAutomaticSearch;showTab('list');});
 // Adding an item requires only a name and a square plus button. Quantity lives in the list.
 await page.evaluate(()=>showTab('list'));
 assert.equal(await page.locator('#item-form [name=quantity]').count(),0);
 assert.equal(await page.locator('#item-form button').textContent(),'+');
 assert.equal(await page.locator('#item-form input').evaluate(e=>getComputedStyle(e).textAlign),'right');
 await page.locator('#item-form input').fill('Dark chocolate');
 assert.equal(await page.locator('#item-form input').evaluate(e=>getComputedStyle(e).textAlign),'right','Latin item names must remain right-aligned in the Persian interface');
 await page.locator('#item-form input').fill('');
 for(const width of [320,390,412]){
  await page.setViewportSize({width,height:520});
  await page.locator('#item-form [name=name]').focus();
  await page.waitForFunction(()=>{const a=document.querySelector('#item-form input').getBoundingClientRect(),b=document.querySelector('#item-form button').getBoundingClientRect(),bar=document.querySelector('.run-bar').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&a.height===b.height&&b.bottom<=bar.top+1&&document.querySelector('#item-form button').contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));});
  assert.equal(await page.locator('.sidebar nav').isVisible(),true);
  assert.equal(await page.locator('.run-bar').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await page.locator('#item-form [name=name]').fill('نان آزمایشی');
 await page.locator('#item-form button[type=submit]').click();
 assert.equal(await page.evaluate(()=>state.items.at(-1).quantity),1);
 await page.locator('#items [data-quantity]').last().fill('3');
 await page.locator('#items [data-quantity]').last().press('Tab');
 assert.equal(await page.evaluate(()=>state.items.at(-1).quantity),3);
 await page.evaluate(()=>{state.items.pop();save();document.activeElement?.blur();scrollTo(0,0);});
 await page.setViewportSize({width:412,height:915});
 // Optional quantity keeps the ordinary input unchanged and resets after successful addition.
 const beforeQuantity=await page.evaluate(()=>JSON.parse(JSON.stringify(state.items)));
 await page.locator('#toggle-entry-count').click();await page.locator('#entry-count').fill('4');
 await page.locator('#item-form [name=name]').fill('چای');await page.locator('#item-form button[type=submit]').click();
 assert.equal(await page.evaluate(()=>state.items.at(-1).quantity),4);
 assert.equal(await page.locator('#entry-count').inputValue(),'1');
 await page.locator('#entry-count').fill('2');await page.locator('#entry-size').fill('1.5');await page.locator('#entry-unit').selectOption('l');await page.locator('#item-form [name=name]').fill('شیر');await page.locator('#item-form button[type=submit]').click();
 assert.deepEqual(await page.evaluate(()=>[state.items.at(-1).name,state.items.at(-1).quantity,CartwisePackages.amount(state.items.at(-1).name)]),['شیر 1.5 لیتر',2,{value:1500,unit:'ml'}]);
 assert.equal(await page.locator('#entry-size').inputValue(),'');
 await page.locator('#entry-size').fill('2');await page.locator('#item-form [name=name]').fill('شیر ۱ لیتر');const beforeDuplicateSize=await page.evaluate(()=>state.items.length);await page.locator('#item-form button[type=submit]').click();assert.equal(await page.evaluate(()=>state.items.length),beforeDuplicateSize);
 await page.locator('#item-form [name=name]').fill('');await page.locator('#toggle-entry-count').click();
 const focusedId=await page.locator('#items [data-name]').last().getAttribute('data-name');await page.locator('#items [data-list-control=increase]').last().focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement?.closest('.item-row')?.querySelector('[data-name]')?.dataset.name),focusedId);assert.equal(await page.evaluate(()=>document.activeElement?.dataset.listControl),'increase');
 await page.evaluate(items=>{state.items=items;save();},beforeQuantity);
 assert.equal(await page.locator('#message').getAttribute('role'),'status');
 await page.locator('.contextual-guide').first().click();assert.equal(await page.locator('#guide-chapter-2').evaluate(e=>e.open),true);
 assert.equal(await page.locator('.settings-group-heading').count(),4);
 await page.locator('#feedback-description').fill('Fixture problem');await page.locator('#prepare-feedback').click();
 assert.match(await page.locator('#feedback-draft').inputValue(),/Fixture problem/);
 assert.ok(!(await page.locator('#feedback-draft').inputValue()).includes('انقلاب'));
 await page.evaluate(()=>{$('guide-chapter-2').open=false;$('user-guide-details').open=false;showTab('list');});
 // Bulk entry accepts literal lines, preserves duplicates and rejects an over-limit batch atomically.
 const bulkBefore=await page.evaluate(()=>JSON.parse(JSON.stringify(state.items)));
 await page.locator('#bulk-entry').click();
 await page.locator('#bulk-entry-text').fill(' شیر ۱ لیتر \n\nنان\nنان ');
 await page.locator('#bulk-entry-dialog button[type=submit]').click();
 assert.deepEqual(await page.evaluate(()=>state.items.slice(-3).map(i=>[i.name,i.quantity])),[['شیر ۱ لیتر',1],['نان',1],['نان',1]]);
 assert.equal(await page.evaluate(()=>new Set(state.items.map(i=>i.id)).size),bulkBefore.length+3);
 await page.locator('#bulk-entry').click();
 await page.locator('#bulk-entry-text').fill(Array(15).fill('آزمایش').join('\n'));
 await page.locator('#bulk-entry-dialog button[type=submit]').click();
 assert.equal(await page.evaluate(()=>state.items.length),bulkBefore.length+3);
 assert.equal(await page.locator('#bulk-entry-dialog').evaluate(e=>e.open),true);
 await page.locator('[data-close-bulk]').click();
 await page.evaluate(items=>{state.items=items;save();},bulkBefore);
 // Optional favourites, grouping and sharing; bulk entry lives in PR #47.
 const toolsInitial=await page.evaluate(()=>JSON.parse(JSON.stringify(state.items)));
 await page.evaluate(()=>{state.items.push({id:'group-fixture-a',name:'پسته',quantity:1},{id:'group-fixture-b',name:'سیب',quantity:1});save();});
 await page.locator('#group-shopping-list').check();
 assert.ok(await page.locator('.shopping-group-title').count()>=2);assert.deepEqual(await page.evaluate(()=>state.items.slice(-2).map(i=>i.name)),['پسته','سیب']);
 await page.locator('#group-shopping-list').uncheck();
 const shortcutsSavedBefore=await page.evaluate(()=>localStorage.getItem('cartwise.lists.v1'));
 await page.evaluate(()=>localStorage.setItem('cartwise.lists.v1',JSON.stringify([{name:'A',items:[{id:'a',name:'چای',quantity:1}]},{name:'B',items:[{id:'b',name:'چای',quantity:2}]}])));
 await page.locator('#shopping-shortcuts').click();assert.equal(await page.locator('#frequent-rows [data-add-shortcut]').count(),1);
 await page.locator('#favorite-name').fill('چای');await page.locator('#favorite-form [type=submit]').click();
 await page.locator('#favorite-rows [data-add-shortcut]').click();assert.equal(await page.evaluate(()=>state.items.at(-1).name),'چای');
 await page.locator('#share-shopping-list').click();assert.match(await page.locator('#share-text').inputValue(),/چای × 1/);assert.equal((await page.locator('#share-text').inputValue()).split('\n').length,toolsInitial.length+3);await page.locator('[data-close-share]').click();
 await page.evaluate(({items,saved})=>{localStorage.removeItem('cartwise.favorites.v1');if(saved===null)localStorage.removeItem('cartwise.lists.v1');else localStorage.setItem('cartwise.lists.v1',saved);state.items=items;save();},{items:toolsInitial,saved:shortcutsSavedBefore});
 // Active item undo preserves identity, quantity, department and order; one step only.
 const initialItems=await page.evaluate(()=>JSON.parse(JSON.stringify(state.items)));
 await page.evaluate(()=>{state.items[0].department='supermarket';state.items[0].quantity=3;save();});
 const beforeUndo=await page.evaluate(()=>JSON.parse(JSON.stringify(state.items)));
 assert.equal(await page.locator('#undo-item').isVisible(),false);
 await page.locator('[data-remove-item="milk"]').click();
 assert.deepEqual(await page.evaluate(()=>state.items),[beforeUndo[1]]);
 await page.locator('#undo-item').click();
 assert.deepEqual(await page.evaluate(()=>state.items),beforeUndo);
 assert.equal(await page.locator('#undo-item').isVisible(),false);
 await page.locator('[data-remove-item="milk"]').click();
 await page.locator('[data-remove-item="rice"]').click();
 await page.locator('#undo-item').click();
 assert.deepEqual(await page.evaluate(()=>state.items),[beforeUndo[1]]);
 assert.equal(await page.locator('#undo-item').isVisible(),false);
 // A newly loaded workspace must not inherit the previous undo action.
 await page.locator('[data-remove-item="rice"]').click();
 await page.evaluate(items=>replaceWorkspace({...state,items}),initialItems);
 assert.equal(await page.locator('#undo-item').isVisible(),false);
 // Deleting a saved list is reversible, even after closing the dialog.
 const savedListsBefore=await page.evaluate(()=>localStorage.getItem('cartwise.lists.v1'));
 const listFixture=[{name:'Undo fixture',items:[{id:'saved-item',name:'شیر',quantity:2,department:'supermarket'}]},{name:'Keep fixture',items:[{id:'keep-item',name:'نان',quantity:1,department:'supermarket'}]}];
 await page.evaluate(rows=>localStorage.setItem('cartwise.lists.v1',JSON.stringify(rows)),listFixture);
 await page.locator('#my-lists').click();
 assert.equal(await page.locator('[data-undo-list]').isVisible(),false);
 await page.locator('[data-delete-list="0"]').click();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.lists.v1'))),[listFixture[1]]);
 await page.locator('[data-close-lists]').click();
 await page.locator('#my-lists').click();
 assert.equal(await page.locator('[data-undo-list]').isVisible(),true);
 // Refuse to overwrite a newly saved list with the same name.
 const replacement={name:'Undo fixture',items:[{id:'replacement',name:'ماست',quantity:1}]};
 await page.evaluate(row=>{const key='cartwise.lists.v1',rows=JSON.parse(localStorage.getItem(key));rows.push(row);localStorage.setItem(key,JSON.stringify(rows));},replacement);
 await page.locator('[data-undo-list]').click();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.lists.v1'))),[listFixture[1],replacement]);
 assert.match(await page.locator('#saved-lists [role=status]').innerText(),/هیچ لیستی تغییر نکرد/);
 assert.equal(await page.locator('[data-undo-list]').isVisible(),true);
 await page.evaluate(()=>{const key='cartwise.lists.v1',rows=JSON.parse(localStorage.getItem(key));rows.pop();localStorage.setItem(key,JSON.stringify(rows));});
 await page.locator('[data-undo-list]').click();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.lists.v1'))),listFixture);
 assert.equal(await page.locator('[data-undo-list]').isVisible(),false);
 await page.locator('[data-close-lists]').click();
 await page.evaluate(before=>before===null?localStorage.removeItem('cartwise.lists.v1'):localStorage.setItem('cartwise.lists.v1',before),savedListsBefore);
 fs.mkdirSync('/tmp/cartwise-ui',{recursive:true});
 for(const theme of ["simple","modern","traditional","rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate","ancient-iran"]){
  await page.evaluate(t=>CartwiseAppearance.setTheme(t),theme);await page.screenshot({path:'/tmp/cartwise-ui/'+theme+'.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile horizontal overflow');
  const targets=await page.locator('#items .item-row').first().evaluate(row=>[...row.querySelectorAll('input,select,button')].map(e=>({label:e.getAttribute('aria-label'),height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width,button:e.tagName==='BUTTON'})));assert.ok(targets.every(x=>x.label&&x.height>=44&&(!x.button||x.width>=44)),theme+' shopping control size/name: '+JSON.stringify(targets));
  // Simulate the taller navigation seen with device font/display scaling.
  for(const width of [320,390,412]){
   await page.setViewportSize({width,height:720});
   await page.locator('.sidebar nav').evaluate(e=>e.style.minHeight='144px');
   if(width===320){const fit=await page.locator('#items .item-row').first().evaluate(row=>{const controls=[...row.querySelectorAll('input,select,button')];for(const e of controls)e.style.setProperty('font-size','200%','important');const box=row.getBoundingClientRect(),ok=controls.every(e=>{const b=e.getBoundingClientRect();return b.left>=box.left-1&&b.right<=box.right+1&&b.height>=44;});for(const e of controls)e.style.removeProperty('font-size');return ok;});assert.ok(fit,theme+' row controls fit 320px with enlarged text');}
   await page.waitForFunction(()=>{const n=document.querySelector('.sidebar nav').getBoundingClientRect(),f=document.querySelector('.run-bar').getBoundingClientRect();return Math.abs(f.bottom-n.top)<=1;});
   for(const id of ['optimize','search-new'])assert.ok(await page.locator('#'+id).evaluate(e=>{const b=e.getBoundingClientRect(),n=document.querySelector('.sidebar nav').getBoundingClientRect();return b.height>=44&&b.top>=0&&b.bottom<=n.top+1&&e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}),'Search control must be fully visible and tappable: '+id+' / '+theme+' / '+width);
   assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom)>=document.querySelector('.sidebar nav').offsetHeight+document.querySelector('.run-bar').offsetHeight),'Content clears both fixed bars');
   await page.locator('.sidebar nav').evaluate(e=>e.style.minHeight='');
  }
  await page.setViewportSize({width:412,height:915});
 }
 // Check decorative themes in both color schemes, including persisted settings and original-icon restoration.
 for(const theme of ["rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate","ancient-iran"]){
  await page.evaluate(t=>{CartwiseAppearance.setTheme(t);CartwiseAppearance.setNightMode(true);showTab('settings');},theme);
  assert.equal(await page.locator('[name=theme]:checked').inputValue(),theme);
  assert.equal(await page.locator('[name=theme]').count(),10);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('.brand-icon svg').count(),1);
  await page.screenshot({path:'/tmp/cartwise-ui/'+theme+'-dark-settings.png',fullPage:true});
  await page.evaluate(()=>showTab('list'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/cartwise-ui/'+theme+'-dark.png'});
 }
 // The default theme and a shared shopping-focused icon system.
 const themeEvaluation=[];
 await page.evaluate(()=>CartwiseI18n.ready);
 await page.evaluate(()=>{CartwiseAppearance.setTheme('ancient-iran');CartwiseFont.setFont('auto');});
 assert.equal(await page.locator('[name=theme]').first().inputValue(),'ancient-iran');
 await page.evaluate(()=>CartwiseI18n.setLanguage('fa'));
 assert.equal(await page.locator('.theme-choice.ancient-iran strong').innerText(),'باستان (بنفش و طلایی)');
 assert.equal(await page.locator('#run-hint').isVisible(),false);
 assert.equal(await page.locator('#tab-settings>.section-heading .eyebrow').count(),0);
 await page.evaluate(()=>showTab('list'));
 assert.equal(await page.locator('.brand-icon').evaluate(e=>e.getBoundingClientRect().width),48);
 assert.equal(await page.locator('.nav[data-tab=results] path').getAttribute('d'),"M3 20h18 M5 17v-6h3v6z M10.5 17V7h3v10z M16 17V3h3v14z");
 assert.equal(await page.locator('.theme-swatch .sample-brand svg').count(),10);
 for(const theme of ["ancient-iran","simple","modern","traditional","rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate"])for(const dark of [false,true]){
  await page.evaluate(({theme,dark})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(dark);showTab('list');},{theme,dark});
  assert.equal(await page.locator('.brand-icon svg').isVisible(),true);
  const visual=await page.evaluate(()=>{
   const row=document.querySelector('#items .item-row'),brand=document.querySelector('.brand'),nav=document.querySelector('.nav.active'),stepper=row.querySelector('.list-quantity');
   const styles=e=>getComputedStyle(e);
   return {header:styles(brand).backgroundImage,rowBorder:styles(row).borderTopWidth,rowRadius:styles(row).borderRadius,stepperBorder:styles(stepper).borderTopWidth,activeNavBorder:styles(nav).borderTopWidth,settingsIcons:document.querySelectorAll('#tab-settings .setting-icon[aria-hidden=true] svg').length};
  });
  assert.match(visual.header,/linear-gradient/);
  assert.equal(visual.rowBorder,'1px');assert.ok(parseFloat(visual.rowRadius)>0);
  assert.equal(visual.stepperBorder,'1px');assert.equal(visual.activeNavBorder,'1px');
  assert.ok(visual.settingsIcons>=7,theme+' settings use decorative icons');
 
  assert.equal(await page.locator('.brand-icon').evaluate(e=>e.getBoundingClientRect().width),48,theme+' brand width');
  const expectedFonts={"ancient-iran":{"body":"Parastoo","heading":"Parastoo"},"simple":{"body":"Vazirmatn","heading":"Vazirmatn"},"modern":{"body":"Estedad","heading":"Estedad"},"traditional":{"body":"Parastoo","heading":"Amiri"},"rose":{"body":"Shabnam","heading":"Shabnam"},"pearl":{"body":"Parastoo","heading":"Parastoo"},"pastel-blue":{"body":"Sahel","heading":"Sahel"},"pastel-green":{"body":"Samim","heading":"Samim"},"turquoise":{"body":"Estedad","heading":"Estedad"},"pomegranate":{"body":"Vazirmatn","heading":"Vazirmatn"}}[theme];
  const actualFonts=await page.evaluate(async ({body,heading})=>{
   const samples=await Promise.all([document.fonts.load('400 16px '+body,'سبدچین گچپژ ۱۲۳'),document.fonts.load('700 16px '+heading,'سبدچین')]);
   return {body:getComputedStyle(document.body).fontFamily,heading:getComputedStyle(document.querySelector('#tab-list h2')).fontFamily,button:getComputedStyle(document.querySelector('#optimize')).fontFamily,loaded:samples.every(f=>f.length>0),setting:CartwiseFont.font};
  },expectedFonts);
  assert.ok(actualFonts.body.startsWith(expectedFonts.body),theme+' body font: '+actualFonts.body);
  assert.ok(actualFonts.heading.startsWith(expectedFonts.heading),theme+' heading font: '+actualFonts.heading);
  assert.ok(actualFonts.button.startsWith(expectedFonts.body),theme+' button font: '+actualFonts.button);
  assert.equal(actualFonts.loaded,true,theme+' bundled fonts must load');assert.equal(actualFonts.setting,'auto');

  // Check real computed foreground/background values, including placeholder and disabled controls.
  const contrast=await page.evaluate(()=>{
   const root=getComputedStyle(document.documentElement);
   const hex=v=>{const s=v.trim().replace(/^#/,'');return (s.length===3?s.split('').map(c=>c+c).join(''):s).slice(0,6).match(/../g).map(c=>parseInt(c,16)/255);};
   const l=c=>hex(c).reduce((sum,x,i)=>sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0);
   const ratio=(a,b)=>(Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
   const get=k=>root.getPropertyValue('--'+k);
   const pairs=['muted','readable-accent','ink'].flatMap(a=>['paper','white','lime'].map(b=>[a,b]));
   pairs.push(['on-accent','green']);
   return pairs.map(([a,b])=>({a,b,ratio:ratio(get(a),get(b))}));
  });
  assert.ok(contrast.every(p=>p.ratio>=4.5),theme+'/'+dark+' insufficient palette contrast: '+JSON.stringify(contrast.filter(p=>p.ratio<4.5)));

  assert.equal(await page.locator('#tab-list>.section-heading .section-icon svg').isVisible(),true);
  assert.equal(await page.locator('.sidebar nav .nav-icon svg').count(),3);
  // Both settings icons use the same centred, unclipped gear in every theme.
  const settingsGear=await page.evaluate(()=>{
   const nav=document.querySelector('.nav[data-tab=settings] svg path');
   const heading=document.querySelector('#tab-settings>.section-heading .section-icon svg path');
   const box=nav.getBBox(),stroke=parseFloat(getComputedStyle(nav).strokeWidth)/2;
   return {same:nav.getAttribute('d')===heading.getAttribute('d'),centerX:box.x+box.width/2,centerY:box.y+box.height/2,inside:box.x-stroke>=0&&box.y-stroke>=0&&box.x+box.width+stroke<=24&&box.y+box.height+stroke<=24};
  });
  assert.equal(settingsGear.same,true);
  assert.ok(Math.abs(settingsGear.centerX-12)<0.05&&Math.abs(settingsGear.centerY-12)<0.05,theme+' gear must be centred');
  assert.equal(settingsGear.inside,true,theme+' gear stroke must fit its viewBox');

  assert.equal(await page.locator('.brand-icon').evaluate(e=>getComputedStyle(e).backgroundImage),'none');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const screenshot='shopping-'+theme+'-'+(dark?'dark':'light')+'.png';
  themeEvaluation.push({theme,scheme:dark?'dark':'light',viewport:page.viewportSize(),font:actualFonts.body,minimumPaletteContrast:Math.min(...contrast.map(p=>p.ratio)),palettePairs:contrast,layoutPassed:true,screenshot});
  await page.screenshot({path:'/tmp/cartwise-ui/'+screenshot});
 }
 assert.equal(themeEvaluation.length,20);fs.writeFileSync('/tmp/cartwise-ui/theme-evaluation.json',JSON.stringify({schema:1,scope:'Automated palette, font and layout checks; not user preference or physical-device evidence',currentDefault:'ancient-iran',cases:themeEvaluation},null,2)+'\n');
 await page.evaluate(()=>{CartwiseAppearance.setTheme('ancient-iran');CartwiseAppearance.setNightMode(true);});

 for(const width of [412,1200]){
  await page.setViewportSize({width,height:915});
  for(const [language,rtl] of [['fa',true],['en',false],['ckb',true],['ku',false],['az-Arab',true]]){
   await page.evaluate(language=>{CartwiseI18n.setLanguage(language);showTab('list');},language);
   const layout=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const style=s=>getComputedStyle(document.querySelector(s));
    return {brand:rect('.brand-icon').left,brandText:rect('.brand>span:last-child').left,input:rect('#item-form input').left,add:rect('#item-form button').left,first:rect('.nav[data-tab=list]').left,last:rect('.nav[data-tab=settings]').left,sidebar:rect('.sidebar').left,align:style('#item-form input').textAlign,actions:style('.run-bar').direction,stepper:style('.list-quantity').direction,font:style('body').fontFamily,mirror:style('.brand-icon').transform,motif:document.querySelector('#tab-list>.section-heading .section-icon svg path')?.getAttribute('d')};
   });
   assert.equal(layout.brand>layout.brandText,rtl,'Brand icon follows reading order');
   assert.equal(layout.input>layout.add,rtl,'Add button follows reading order');
   assert.equal(layout.align,rtl?'right':'left');
   assert.equal(layout.actions,rtl?'rtl':'ltr');assert.equal(layout.stepper,rtl?'rtl':'ltr');
   if(width===412)assert.equal(layout.first>layout.last,rtl,'Mobile navigation follows reading order');
   else assert.equal(layout.sidebar>0,rtl,'Desktop sidebar follows reading order');
   assert.match(layout.font,rtl?/^Parastoo/:/^Georgia/);
   assert.equal(layout.mirror,'none','Functional icons do not need mirroring; their position follows language direction');
   assert.ok(layout.motif);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
  }
 }
 await page.evaluate(()=>{CartwiseI18n.setLanguage('fa');CartwiseFont.setFont('vazirmatn');});
 assert.match(await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily),/^Vazirmatn/,'Explicit font still overrides the automatic historical style');
 await page.evaluate(()=>{CartwiseFont.setFont('auto');CartwiseAppearance.setNightMode(true);showTab('list');});
 await page.setViewportSize({width:412,height:915});
 await page.reload();await page.waitForFunction(()=>window.CartwiseAppearance&&document.querySelectorAll('.item-row').length===2);
 assert.equal(await page.locator('html').getAttribute('data-theme'),'ancient-iran');
 assert.equal(await page.locator('html').getAttribute('data-color-scheme'),'dark');
 await page.evaluate(()=>{CartwiseAppearance.setTheme('traditional');CartwiseAppearance.setNightMode(false);});
 assert.equal(await page.locator('.brand-icon svg').count(),1);
 await page.click('[data-tab=settings]');assert.ok(await page.locator('#tab-settings').isVisible());
 // The illustrated manual is bundled with the app, and its mock controls cannot mutate the shopping list.
 const guide=page.locator('#user-guide'),guideDetails=guide.locator('#user-guide-details');
 assert.equal(await guide.isVisible(),true);assert.equal(await guideDetails.evaluate(el=>el.open),false);
 const beforeGuide=await page.evaluate(()=>JSON.stringify(state));
 await page.setViewportSize({width:320,height:680});
 await context.setOffline(true);
 try{
  await guideDetails.locator(':scope > summary').click();
  assert.equal(await guide.locator('.ug-chapter').count(),11);
  assert.equal(await guide.locator('.ug-screen[aria-hidden=true]').count(),11);
  assert.equal(await guide.locator('figure figcaption').count(),11);
  assert.equal(await guide.locator('.ug-screen button,.ug-screen input,.ug-screen select,.ug-screen a').count(),0);
  await guide.locator('#guide-chapter-3 > summary').click();
  assert.equal(await guide.locator('#guide-chapter-3 svg').isVisible(),true);
  await guide.locator('#guide-chapter-8 > summary').click();
  assert.equal(await guide.locator('#guide-chapter-8 .ug-price').isVisible(),true);
  await guide.locator('#guide-chapter-11 > summary').click();
  assert.equal(await guide.locator('#guide-chapter-11 .ug-screen').isVisible(),true);
  for(const [lang,dir] of [['en','ltr'],['ckb','rtl'],['ku','ltr'],['az-Arab','rtl'],['fa','rtl']]){
   await page.evaluate(lang=>CartwiseI18n.setLanguage(lang),lang);
   assert.equal(await guide.getAttribute('lang'),lang);
   assert.equal(await guide.getAttribute('dir'),dir);
   assert.equal(await guide.locator('#guide-chapter-11').evaluate(el=>el.open),true);
   assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1),lang+' guide fits narrow mobile viewport');
  }

  assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Guide fits narrow mobile viewport');
  await page.evaluate(()=>CartwiseAppearance.setNightMode(true));
  assert.equal(await page.locator('html').getAttribute('data-color-scheme'),'dark');
  assert.equal(await guide.locator('.ug-screen:visible').first().evaluate(el=>getComputedStyle(el).backgroundColor),await page.evaluate(()=>{const el=document.createElement('span');el.style.backgroundColor='var(--paper)';document.body.append(el);const color=getComputedStyle(el).backgroundColor;el.remove();return color;}));
  assert.equal(await page.evaluate(()=>JSON.stringify(state)),beforeGuide);
  await guideDetails.locator(':scope > summary').click();
  assert.equal(await guide.locator('#guide-chapter-3 svg').isVisible(),false);
 }finally{
  await context.setOffline(false);await page.setViewportSize({width:412,height:915});await page.evaluate(()=>CartwiseAppearance.setNightMode(false));
 }

 await page.click('[data-tab=list]');
 await page.evaluate(()=>{
  window.__autoSearchCalls=[];window.__solveCalls=0;window.__originalBasketSolve=CartwiseBasket.solve;
  CartwiseBasket.solve=async(...args)=>{window.__solveCalls++;return window.__originalBasketSolve(...args);};
  state=initialState();state.items=[
   {id:'dup-produce',name:'شیر کم چرب ۱ لیتر',quantity:1,department:'produce'},
   {id:'dup-pastry',name:'شیر کم چرب ۱ لیتر',quantity:2,department:'pastry'},
   {id:'rename-target',name:'ماست پرچرب ۱ کیلوگرم',quantity:1,department:'supermarket'}
  ];save();
 });
 assert.equal(await page.locator('.item-row').count(),3,'Same-name rows must remain separate in the editable list');
 await page.click('#search-new');await page.waitForFunction(()=>window.__autoSearchCalls.length===1);
 let submitted=await page.evaluate(()=>window.__autoSearchCalls[0]);assert.equal(submitted.length,3,'Every duplicate row keeps its own ID and quantity');assert.deepEqual(submitted.map(i=>i.id).sort(),['dup-pastry','dup-produce','rename-target']);
 const milkProducts=[
  {title:'شیر کم چرب ۱ لیتر',store_type:'produce',store_id:'produce-a',store_name:'میوه',regular_price:700000,promo_price:null},
  {title:'شیر کم چرب ۱ لیتر',store_type:'pastry',store_id:'pastry-a',store_name:'خشکبار',regular_price:710000,promo_price:null}
 ],yogurtProducts=[{title:'ماست پرچرب ۱ کیلوگرم',store_type:'supermarket',store_id:'super-a',store_name:'سوپرمارکت',regular_price:600000,promo_price:null}];
 await page.evaluate(({milkProducts,yogurtProducts})=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{
  source:'digikala-automatic',location:'ارسال به تهران، انقلاب',shipment_type:'scheduled',checkout_quotes:[],fee_checks:[],resources:{workers:1,base_carts:3,max_carts:3,state_limit:20000,solve_ms:200},
  items:[{id:'dup-produce',products:milkProducts},{id:'dup-pastry',products:milkProducts},{id:'rename-target',products:yogurtProducts}]
 }})),{milkProducts,yogurtProducts});
 await page.waitForFunction(()=>!document.querySelector('#search-new').disabled&&window.__solveCalls>=1);
 const solvesBeforeQuantity=await page.evaluate(()=>window.__solveCalls);
 await page.locator('[data-quantity="dup-produce"]').evaluate(el=>{el.value='3';el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForFunction(n=>window.__solveCalls>n,solvesBeforeQuantity);
 assert.equal(await page.evaluate(()=>state.items.find(i=>i.id==='dup-produce').quantity),3,'Quantity edits must immediately recalculate without losing the row');
 await page.locator('[data-name="rename-target"]').evaluate(el=>{el.value='شیر کم چرب ۱ لیتر';el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.click('#search-new');await page.waitForTimeout(150);
 assert.equal(await page.evaluate(()=>window.__autoSearchCalls.length),1,'Renaming to a name already in another department reuses its search result');
 await page.locator('[data-name="dup-pastry"]').evaluate(el=>{el.value='پسته خام ۱۰۰ گرم';el.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.click('#search-new');await page.waitForFunction(()=>window.__autoSearchCalls.length===2);
 submitted=await page.evaluate(()=>window.__autoSearchCalls[1]);assert.deepEqual(submitted.map(i=>i.id),['dup-pastry'],'A genuinely new name queues only that row for a fresh incremental search');
 await page.evaluate(()=>window.dispatchEvent(new Event('cartwise:auto-cancelled')));
 await page.click('#optimize');await page.waitForFunction(()=>window.__autoSearchCalls.length===3);
 submitted=await page.evaluate(()=>window.__autoSearchCalls[2]);assert.equal(submitted.length,3,'The explicit full-list search can refresh duplicate names when requested');
 await page.evaluate(()=>{window.dispatchEvent(new Event('cartwise:auto-cancelled'));CartwiseBasket.solve=window.__originalBasketSolve;window.__autoSearchCalls=[];state=initialState();state.items=[{id:'milk',name:'شیر کم چرب ۱ لیتر',quantity:1},{id:'rice',name:'برنج ایرانی ۱ کیلوگرم',quantity:1}];save();});
 // Actionable failure preserves the original message and does not auto-retry.
 await page.click('#optimize');
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:2,tasks:[]}));
 const callsBeforeError=await page.evaluate(()=>window.__autoSearchCalls.length);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{error:'Fixture <b>connection</b> failure'}})));
 await page.locator('#search-recovery').waitFor();
 assert.equal(await page.locator('#search-recovery [role=alert]').textContent(),'Fixture <b>connection</b> failure');
 assert.equal(await page.locator('#search-recovery [role=alert] b').count(),0);
 assert.equal(await page.evaluate(()=>!busy&&window.__autoSearchCalls.length),callsBeforeError);
 assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.search-results.v1')),null);
 await page.locator('#search-recovery-action').click();
 await page.waitForFunction(n=>busy&&window.__autoSearchCalls.length===n+1,callsBeforeError);
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:2,tasks:[]}));
 await page.evaluate(()=>{window.__addressRecovery=0;window.CartwiseRetailer.chooseDelivery=()=>window.__addressRecovery++;window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{error:'موقعیت تحویل تغییر کرد؛ دوباره جست‌وجو کنید.'}}));});
 await page.locator('#search-recovery-action').click();
 assert.equal(await page.evaluate(()=>window.__addressRecovery),1);
 await page.evaluate(()=>delete window.CartwiseRetailer.chooseDelivery);
 await page.click('#optimize');
 const image_url='https://dkstatics-public.digikala.com/digikala-products/fixture.jpg';
 const offer=(title,regular_price,store_name,extra={})=>({title,regular_price,promo_price:null,store_name,store_id:store_name,image_url,...extra});
 const products=[offer('شیر کم چرب ۱ لیتر',700000,'سروش'),offer('شیر کم چرب ۱٫۵ لیتر',1200000,'بهار',{promo_price:900000,amazing:true}),offer('شیر کم چرب ۱٫۵ لیتر',990000,'باغ'),...Array.from({length:65},(_,i)=>offer('شیر کم چرب ۱ لیتر',1000000+i*10000,'فروشگاه '+i))];
 // A live snapshot is visible while the job remains running; no provisional catalogue cache.
 const partial={source:'digikala-automatic',location:'ارسال به تهران، انقلاب',shipment_type:'scheduled',checkout_quotes:[],captured_at:new Date().toISOString(),items:[{id:'milk',products:[products[0]]},{id:'rice',products:[]}]};
 await page.evaluate(data=>CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:22,search_job_id:'fixture-job-a',partial:{...data,search_job_id:'fixture-job-a',revision:1,requested_items:window.__autoSearchCalls.at(-1)}}),partial);
 await page.waitForFunction(()=>document.querySelector('#results')?.textContent.includes('نتیجه موقت')&&document.querySelectorAll('.product-result').length===1);
 assert.equal(await page.evaluate(()=>busy&&localStorage.getItem('cartwise.search-results.v1')===null),true);
 await page.locator('[data-change-item="milk"]').click();
 await page.locator('#choice-query').fill('سروش');
 await page.evaluate(data=>CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:29,search_job_id:'fixture-job-a',partial:{...data,search_job_id:'fixture-job-a',revision:2,requested_items:window.__autoSearchCalls.at(-1)}}),{...partial,items:[{id:'milk',products:[products[0],offer('شیر کم چرب ۱ لیتر',600000,'سروش دوم')],checkpoint_complete:true,checkpoint_started_at_ms:Date.now()-1000},{id:'rice',products:[],checkpoint_complete:false}]});
 await page.waitForFunction(()=>document.querySelectorAll('#choice-list .offer-option').length===2);
 assert.equal(await page.locator('#choice-query').inputValue(),'سروش');
 await page.locator('[data-close-choice]').click();
 // A late event from a different job must not finish or replace the active job.
 await page.evaluate(data=>{window.dispatchEvent(new CustomEvent('cartwise:auto-preview',{detail:{...data,search_job_id:'stale-job',revision:99,requested_items:window.__autoSearchCalls.at(-1)}}));window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{error:'Stale error',search_job_id:'stale-job'}}));},partial);
 assert.equal(await page.evaluate(()=>busy&&localStorage.getItem('cartwise.search-results.v1')===null),true);
 // Stopping a live search retains reviewable data, but not a completed cache.
 await page.evaluate(()=>window.dispatchEvent(new Event('cartwise:auto-cancelled')));
 await page.waitForFunction(()=>!busy&&document.querySelector('.basket-summary')?.textContent.includes('جستجو متوقف شد')&&document.querySelectorAll('.product-result').length===1);
 assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.search-results.v1')===null),true);
 assert.equal(await page.locator('.basket-summary').innerText().then(s=>s.includes('جستجو ادامه دارد')),false);
 await page.locator('[data-change-item="milk"]').click();
 await page.locator('#choice-query').fill('سروش');
 assert.equal(await page.locator('#choice-list .offer-option').count(),2);
 await page.locator('[data-close-choice]').click();
 await page.locator('[data-quantity-item="milk"][data-delta="1"]').click();
 await page.waitForFunction(()=>document.querySelector('.basket-summary')?.textContent.includes('جستجو متوقف شد'));
 assert.equal(await page.evaluate(()=>localStorage.getItem('cartwise.search-results.v1')===null),true);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{search_job_id:'fixture-job-a',error:'Late cancelled result'}})));
 assert.equal(await page.locator('#search-recovery').count(),0);
 // Resume submits only the unfinished item and combines exact, fresh rows in memory.
 await page.locator('#resume-search').click();
 await page.waitForFunction(()=>busy&&window.__autoSearchCalls.at(-1)?.length===1);
 assert.deepEqual(await page.evaluate(()=>window.__autoSearchCalls.at(-1).map(i=>i.id)),['rice']);
 await page.evaluate(data=>{CartwiseSearchProgress.nativeStatus({running:true,total:1,completed:0,percent:2,tasks:[],search_job_id:'fixture-resume'});window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:{...data,search_job_id:'fixture-resume',requested_items:window.__autoSearchCalls.at(-1)}}));},{...partial,captured_at:new Date().toISOString(),items:[{id:'rice',products:[offer('برنج ایرانی ۱ کیلوگرم',600000,'بهار')]}]});
 await page.waitForFunction(()=>!busy&&document.querySelectorAll('.product-result').length===2);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cartwise.search-results.v1')||'{"entries":[]}').entries.length),0);
 assert.equal(await page.locator('#resume-search').count(),0);
 // A new explicit full-list search clears the interrupted preview and accepts only its final response.
 await page.click('#optimize');
 await page.waitForFunction(()=>busy&&document.querySelectorAll('.product-result').length===0);
 // The fixture bridge has no cancel method and does not emit progress automatically.
 // Simulate the new native job's running status before its final response.
 await page.evaluate(()=>CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:2,tasks:[]}));
 assert.equal(await page.locator('.search-progress progress').evaluate(e=>e.value),2);
 const quote={source:'digikala-visible-checkout',captured_at:new Date().toISOString(),page_kind:'cart',page_url:'https://www.digikala.com/supermarket/cart/',fields:{delivery_fee:{value:250000,evidence:'هزینه ارسال ۲۵۰۰۰ تومان'},total:{value:1750000,evidence:'مبلغ قابل پرداخت ۱۷۵۰۰۰ تومان'}},notices:['قیمت کالا تغییر کرده است'],cart_items:[{title:'شیر کم چرب ۱٫۵ لیتر',quantity:1,store_name:'بهار'},{title:'برنج ایرانی ۱ کیلوگرم',quantity:1,store_name:'بهار'}],reported_units:2,items_complete:true};
 await page.evaluate(data=>window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:data})),{source:'digikala-automatic',location:'ارسال به تهران، انقلاب',shipment_type:'scheduled',checkout_quotes:[quote],items:[{id:'milk',products},{id:'rice',products:[offer('برنج ایرانی ۵۰۰ گرم',400000,'بهار'),offer('برنج ایرانی ۱ کیلوگرم',600000,'بهار')]}]});
 await page.waitForFunction(()=>document.querySelectorAll('.product-result').length===2&&!document.querySelector('#results').textContent.includes('نتیجه موقت'));
 assert.equal(await page.locator('.search-progress progress').evaluate(e=>e.value),100);
 await page.locator('[data-proposal-mode=best]').click();
 // The previous mode can already display a matching checkout total. Wait for
 // the newly rendered mode, not just text that also exists in the old DOM.
 await page.waitForFunction(()=>document.querySelector('[data-proposal-mode=best]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('#results')?.textContent.includes('مبلغ سبد مطابق'));
 assert.equal(await page.locator('.purchase-checklist').count(),1);
 assert.equal(await page.locator('.purchase-checklist .purchase-actions').count(),await page.locator('[data-purchased-line]').count());
 assert.ok(await page.locator('[data-name]').first().getAttribute('aria-describedby'));
 const firstPurchase=page.locator('[data-purchased-line]').first();await firstPurchase.check();
 assert.equal(await firstPurchase.isChecked(),true);
 await page.evaluate(()=>{window.__budgetSolveCalls=0;const original=CartwiseBasket.solve;CartwiseBasket.solve=(...args)=>{window.__budgetSolveCalls++;return original(...args);};window.__purchaseBeforeBudget=document.querySelector('[data-purchased-line]');});
 await page.locator('#shopping-budget-input').fill('1000000');await page.locator('#shopping-budget-form [type=submit]').click();
 try{await page.waitForFunction(()=>localStorage.getItem('cartwise.shopping-budget.v1')==='10000000'&&document.querySelector('[data-purchased-line]')?.checked);}catch(e){throw Error('Budget/purchase regression: '+JSON.stringify(await page.evaluate(()=>({budget:localStorage.getItem('cartwise.shopping-budget.v1'),checked:document.querySelector('[data-purchased-line]')?.checked,sameNode:window.__purchaseBeforeBudget===document.querySelector('[data-purchased-line]'),solves:window.__budgetSolveCalls,mode:document.querySelector('[data-proposal-mode][aria-pressed=true]')?.dataset.proposalMode,value:document.getElementById('shopping-budget-input')?.value,message:document.getElementById('message')?.textContent}))),{cause:e});}
 assert.equal(await page.evaluate(()=>window.__budgetSolveCalls),0);assert.ok(await page.evaluate(()=>window.__purchaseBeforeBudget===document.querySelector('[data-purchased-line]')));assert.equal(await page.locator('#reference-budget-comparison').count(),1);
 await page.locator('#clear-shopping-budget').click();
 await page.waitForFunction(()=>localStorage.getItem('cartwise.shopping-budget.v1')===null);
 await page.evaluate(()=>{document.querySelector('.shopping-budget-list').open=true;document.getElementById('list-budget-input').value='500000';document.getElementById('list-budget-form').requestSubmit();});
 await page.waitForFunction(()=>localStorage.getItem('cartwise.shopping-budget.v1')==='5000000');
 await page.evaluate(()=>document.getElementById('list-budget-clear').click());await page.waitForFunction(()=>localStorage.getItem('cartwise.shopping-budget.v1')===null);
 await page.waitForFunction(()=>document.querySelector('.item-search-status')?.textContent.includes('پیدا شد'));
 await page.locator('#share-basket').click();
 const sharedBasket=await page.locator('#share-text').inputValue();assert.match(sharedBasket,/شیر/);assert.match(sharedBasket,/برنج/);assert.ok(!sharedBasket.includes('انقلاب'),'Sharing must omit the delivery location');
 await page.locator('[data-close-share]').click();
 assert.equal(await page.locator('[data-mode-comparison]').count(),4);
 assert.equal(await page.locator('.summary-price').isVisible(),true);
 assert.equal(await page.locator('.result-observation').evaluate(e=>e.open),false);
 await page.locator('.result-observation summary').click();assert.equal(await page.locator('.result-freshness').isVisible(),true);
 await page.locator('.result-observation summary').click();
 const result=await page.locator('#results').innerText();assert.match(result,/۱۷۵٬۰۰۰/);assert.match(result,/قیمت کالا تغییر/);assert.match(result,/بهار/);assert.match(result,/شگفت‌انگیز/);assert.match(result,/۱۲۰٬۰۰۰/);
 assert.match(await page.locator('[data-selected-product]').first().innerText(),/۱٫۵ لیتر/);
 assert.match(await page.locator('.product-result .unit-price').first().innerText(),/۶۰٬۰۰۰/);
 await page.waitForFunction(()=>[...document.querySelectorAll('.product-result img')].every(i=>i.complete&&i.naturalWidth>0));
 await page.screenshot({path:'/tmp/cartwise-ui/results.png',fullPage:true});
 await page.evaluate(()=>{const original=CartwiseComparison.options;window.optionCalls=0;CartwiseComparison.options=(...args)=>{optionCalls++;return original(...args);};});
 await page.locator('[data-change-item]').first().click();
 await page.locator('.choice-advanced summary').click();await page.locator('#choice-sort').selectOption('package');
 assert.equal(await page.locator('.offer-option').count(),60);
 await page.locator('#choice-max-price').fill('1');assert.equal(await page.locator('.offer-option').count(),0);
 await page.locator('#choice-max-price').fill('');await page.locator('#choice-sort').selectOption('unit');await page.locator('.choice-advanced summary').click();
 assert.equal(await page.locator('.offer-option').count(),60);assert.equal(await page.evaluate(()=>optionCalls),2);await page.locator('#choice-query').fill('سروش');assert.equal(await page.locator('.offer-option').count(),1);await page.locator('#choice-query').fill('');assert.equal(await page.locator('.offer-option').count(),60);assert.equal(await page.evaluate(()=>optionCalls),2,'Filtering must reuse prepared options');

 assert.deepEqual((await page.locator('.offer-option .unit-price').allInnerTexts()).slice(0,3).map(t=>t.split(' تومان')[0]),['۶۰٬۰۰۰','۶۶٬۰۰۰','۷۰٬۰۰۰']);
 assert.match(await page.locator('.offer-option .store-name').nth(1).innerText(),/باغ/);
 assert.match(await page.locator('.offer-option img').first().getAttribute('src'),/^\/assets\/product-image/);
 await page.screenshot({path:'/tmp/cartwise-ui/choices.png'});
 await page.click('#more-choices');assert.equal(await page.locator('.offer-option').count(),68);
 await page.locator('.offer-option').nth(2).click();assert.equal(await page.locator('#choice-dialog').evaluate(e=>e.open),false);
 await page.waitForFunction(()=>document.querySelector('[data-selected-product]')?.textContent.includes('۱ لیتر'));
 assert.match(await page.locator('[data-selected-product]').first().innerText(),/۱ لیتر/);
 assert.match(await page.locator('.product-result .store-name').first().innerText(),/سروش/);
 assert.equal(await page.locator('.product-result:has([data-change-item="milk"]) [data-manual-lock]').isVisible(),true,'Manual selection must be visibly locked');
 assert.equal(await page.locator('[data-unlock-item="milk"]').isVisible(),true);
 assert.equal(await page.locator('[data-unlock-item="rice"]').count(),0,'Automatic selections must not be presented as locked');
 // Exclusions filter solver inputs, not the catalogue, and are reversible.
 await page.evaluate(()=>{const solve=CartwiseBasket.solve;window.__exclusionCalls=[];CartwiseBasket.solve=(...args)=>{window.__exclusionCalls.push({rows:args[1].map(r=>({id:r.id,keys:r.products.map(CartwiseComparison.key)})),selected:{...args[3]}});return solve(...args);};});
 await page.locator('[data-change-item="milk"]').click();
 const excludedKey=await page.locator('.offer-option.selected').getAttribute('data-choice-id');
 assert.ok(excludedKey);
 const candidate=page.locator('.copyable-offer').filter({has:page.locator('.offer-option.selected')});
 await candidate.locator('[data-exclude-product]').click();
 await page.waitForFunction(key=>{const call=window.__exclusionCalls.at(-1);return call&&!call.rows.find(r=>r.id==='milk').keys.includes(key)&&!call.selected.milk;},excludedKey);
 await page.waitForFunction(key=>[...document.querySelectorAll('[data-choice-id]')].some(b=>b.dataset.choiceId===key&&b.disabled),excludedKey);
 assert.equal(await page.evaluate(key=>[...document.querySelectorAll('[data-exclude-product]')].find(b=>b.dataset.excludeProduct===key).getAttribute('aria-pressed'),excludedKey),'true');
 await page.locator('[data-close-choice]').click();await page.locator('.excluded-products-panel summary').click();
 await page.locator('[data-restore-item="milk"]').click();
 await page.waitForFunction(()=>!document.querySelector('.excluded-products-panel'));
 await page.locator('[data-change-item="milk"]').click();
 await page.waitForFunction(key=>{const call=window.__exclusionCalls.at(-1);return call&&call.rows.find(r=>r.id==='milk').keys.includes(key)&&!call.selected.milk;},excludedKey);
 await page.waitForFunction(key=>[...document.querySelectorAll('[data-choice-id]')].some(b=>b.dataset.choiceId===key&&!b.disabled),excludedKey);
 await page.locator('[data-close-choice]').click();
 // Explicitly unlocking one item returns it to automatic selection without a new catalogue request.
 await page.locator('[data-change-item="milk"]').click();
 await page.evaluate(key=>[...document.querySelectorAll('[data-choice-id]')].find(b=>b.dataset.choiceId===key).click(),excludedKey);
 await page.waitForFunction(()=>document.querySelector('[data-unlock-item="milk"]'));
 await page.evaluate(()=>{window.__unlockSearchCount=window.__autoSearchCalls.length;});
 await page.locator('[data-unlock-item="milk"]').click();
 await page.waitForFunction(()=>!document.querySelector('[data-unlock-item="milk"]')&&!window.__exclusionCalls.at(-1).selected.milk);
 assert.equal(await page.evaluate(()=>window.__autoSearchCalls.length===window.__unlockSearchCount),true);
 await page.evaluate(()=>CartwiseLive.rememberAutomatic({location:'ارسال به ونک',shipment_type:'scheduled',captured_at:new Date().toISOString()}));
 await page.reload();await page.waitForFunction(()=>document.querySelector('#live-location')?.textContent.includes('ونک'));
 // Actual retailer readers against visible cards, price icons and cart data.
 let html=`<p>تعداد کالاها ۲</p><div><p>هزینه ارسال</p><span>۲۵٬۰۰۰</span><img src="/toman.svg" alt="" width="16" height="16"></div><p>مبلغ قابل پرداخت ۱۳۶٬۰۰۰ تومان</p><p>قیمت کالا تغییر کرده است</p><div data-store-name="بهار"><img alt="شیر کم چرب"><span data-testid="cart-item-quantity">2</span></div>`;
 await context.route('https://www.digikala.com/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
 const retailer=await context.newPage();await retailer.goto('https://www.digikala.com/supermarket/cart/');
 const capture=await retailer.evaluate(fs.readFileSync('cartoptimizer/web/digikala-checkout.js','utf8'));
 assert.equal(capture.fields.delivery_fee?.value,250000,JSON.stringify(capture));assert.equal(capture.cart_items[0].quantity,2);assert.equal(capture.cart_items[0].store_name,'بهار');assert.equal(capture.items_complete,true);
 html=`<div id="root"><div data-store-name="بهار" data-store-id="s1"><img src="${image_url}" alt="شیر کم چرب ۱ لیتر" width="60" height="60"><p>شگفت‌انگیز</p><div><p>۹۰٬۰۰۰</p><img src="/supermarket/i/toman.svg"></div><p class="line-through">۱۲۰٬۰۰۰</p><button data-cro-id="add-one-more-to-cart">+</button></div></div>`;
 await retailer.goto('https://www.digikala.com/supermarket/search/shop?q=milk',{waitUntil:'domcontentloaded'});
 const p=(await retailer.evaluate(fs.readFileSync('cartoptimizer/web/digikala-capture.js','utf8'))).products[0];
 assert.ok(p,'Visible product not captured');assert.equal(p.store_name,'بهار');assert.equal(p.image_url,image_url);assert.equal(p.amazing,true);assert.equal(p.regular_price,1200000);assert.equal(p.promo_price,900000);
 html='<div id="root">'+['', 'بهار'].map(name=>`<div ${name?'data-store-name="'+name+'"':''}><img alt="نان تست" width="60" height="60"><div><p>100</p><img src="/supermarket/i/toman.svg"></div><button data-cro-id="add-one-more-to-cart">+</button></div>`).join('')+'</div>';
 await retailer.reload({waitUntil:'domcontentloaded'});const names=(await retailer.evaluate(fs.readFileSync('cartoptimizer/web/digikala-capture.js','utf8'))).products.map(p=>p.store_name);assert.deepEqual(names,['','بهار']);
 const replay=fs.readFileSync('cartoptimizer/web/digikala-location.js','utf8');
 html=`<div role="dialog"><button onclick="document.body.dataset.clicked='other'">آزادی</button><button onclick="document.body.dataset.clicked='saved'">ونک</button></div>`;
 await retailer.goto('https://www.digikala.com/supermarket/?MID=main-change-address');
 let status=await retailer.evaluate(`(${replay})({location:'ارسال به ونک',shipment_type:'scheduled'})`);assert.equal(status.state,'selecting-address');assert.equal(await retailer.locator('body').getAttribute('data-clicked'),'saved');
 html=`<div role="dialog"><button onclick="document.body.dataset.clicked='one'">ونک</button><button onclick="document.body.dataset.clicked='two'">ونک</button></div>`;
 await retailer.reload();status=await retailer.evaluate(`(${replay})({location:'ارسال به ونک',shipment_type:'scheduled'})`);assert.equal(status.state,'ambiguous');assert.equal(await retailer.locator('body').getAttribute('data-clicked'),null);
 // Test real Chromium touch input: map changes during the gesture, not only on release.
 await context.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',body:png}));
 await page.evaluate(()=>{const el=document.createElement('div');el.id='gesture-map';Object.assign(el.style,{position:'fixed',left:'20px',top:'20px',width:'320px',height:'320px',zIndex:'9999'});document.body.appendChild(el);window.testMap=CartwiseMap.mount(el,{latitude:35.6892,longitude:51.389});for(const tile of el.querySelectorAll('.map-tile'))tile.dataset.original=tile.style.transform;});
 const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
 await touch('touchStart',[[150,150,1]]);await touch('touchMove',[[185,170,1]]);
 await page.waitForFunction(()=>Math.abs(testMap.point().longitude-51.389)>0.001&&[...document.querySelectorAll('#gesture-map [data-original]')].some(e=>e.style.transform!==e.dataset.original));
 const panned=await page.evaluate(()=>testMap.point());assert.ok(panned.longitude<51.389&&panned.latitude>35.6892,'Map follows a single finger while still touching');assert.ok(await page.locator('#gesture-map [data-original]').count()>0,'Dragging reuses visible tiles');
 await touch('touchEnd',[]);assert.ok(Math.abs((await page.evaluate(()=>testMap.point())).longitude-panned.longitude)<0.00001);
 await touch('touchStart',[[100,180,1],[180,180,2]]);await touch('touchMove',[[65,180,1],[215,180,2]]);
 await page.waitForFunction(()=>testMap.zoom()>14.5);
 await touch('touchMove',[[120,180,1],[160,180,2]]);await page.waitForFunction(()=>testMap.zoom()<13.7);await touch('touchEnd',[]);
 await page.evaluate(()=>{testMap.close();document.getElementById('gesture-map').remove();});
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});await cdp.detach();
 const profile=await page.evaluate(()=>{const original=state.items,elapsed=[];try{state.items=Array.from({length:15},(_,i)=>({id:'profile-'+i,name:'آزمایش '+i,quantity:1}));for(let i=0;i<10;i++){const t=performance.now();render();elapsed.push(performance.now()-t);}return {samples:elapsed,rows:document.querySelectorAll('#items .item-row').length,controls:document.querySelectorAll('#items [data-list-control]').length};}finally{state.items=original;render();}});assert.equal(profile.rows,15);assert.equal(profile.controls,45);console.log('15-row render profile (ms): '+JSON.stringify(profile.samples));
 const dictionary=require('../../cartoptimizer/web/languages.json');
 assert.ok(!/جت|جێت|\bJet\b/.test(JSON.stringify(dictionary.phrases)),'UI translations use the familiar supermarket name');
 assert.deepEqual(errors,[]);await browser.close();console.log('Persian themes, unit-price ranking/pagination, merchant/photo/deal UI, saved picker replay and checkout matching passed');
})().catch(e=>{console.error(e);process.exit(1)});
