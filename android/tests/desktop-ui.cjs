const {chromium}=require('playwright'),assert=require('node:assert/strict'),release=require('../../cartoptimizer/release.json');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage(),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
 let location={},holdSearch=true,failSearch=false;
 const products=Array.from({length:35},(_,i)=>({title:`شیر کم چرب ۱ لیتر شماره ${i}`,regular_price:100000+i*10000,promo_price:null,store_name:'فروشگاه ونک',store_id:'1',image_url:'',amazing:false,regular_verified:true,url:'https://www.digikalajet.com/search/shop?shopId=1',stock:1,promo_limit:0}));
 await page.route('**/api/live/**',route=>{const req=route.request(),path=new URL(req.url()).pathname,body=req.postDataJSON();let data;
  if(path.endsWith('/location')&&req.method()==='GET')data={...location,app_version:release.version};
  else if(path.endsWith('/addresses'))data=[{title:'ونک',address:'تهران، ونک',latitude:35.75,longitude:51.4}];
  else if(path.endsWith('/location'))data=location={location:'ارسال به تهران، ونک',shipment_type:'on_demand'};
  else if(path.endsWith('/search')){requests.push(body);if(failSearch)return route.fulfill({status:400,json:{error:'ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.'}});data={id:'fixture-'+requests.length};}
  else if(path.endsWith('/status')&&holdSearch){data={state:'running',completed:0,total:1,percent:24,products:1,stores:1,tasks:[]};if(new URL(req.url()).searchParams.get('revision')!=='1')data.partial={search_job_id:'fixture-'+requests.length,source:'digikala-automatic',...location,revision:1,captured_at:new Date().toISOString(),requested_items:requests.at(-1).items,items:requests.at(-1).items.map(i=>({id:i.id,products:[products[0]]})),checkout_quotes:[]};}
  else if(path.endsWith('/status'))data={state:'done',completed:1,total:1,detail:'آماده',products:35,stores:1,result:{search_job_id:'fixture-'+requests.length,source:'digikala-automatic',...location,items:requests[requests.length-1].items.map(i=>({id:i.id,products:i.id==='bread'?products.map(p=>({...p,title:p.title.replace('شیر کم چرب ۱ لیتر','نان ۱ کیلوگرم'),store_name:'فروشگاه دوم',store_id:'2'})):products})),checkout_quotes:[]}};
  else data={};return route.fulfill({json:data});
 });
 await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.body.classList.contains('automatic'));
 assert.equal(await page.evaluate(()=>Boolean(window.CartwiseAndroid)),false,'Desktop must use its own provider');
 await page.evaluate(()=>{state=initialState();state.items=[{id:'milk',name:'شیر کم چرب ۱ لیتر',quantity:1}];dirty.clear();save();});
 await page.evaluate(()=>localStorage.setItem('cartwise.shopping-preferences.v1',JSON.stringify({mode:'two',payment:'cash'})));await page.locator('#optimize').click();await page.getByRole('dialog',{name:'انتخاب موقعیت تحویل'}).waitFor();
 await page.getByRole('searchbox',{name:'جستجوی نشانی'}).fill('تهران ونک');await page.getByRole('button',{name:'جستجوی نشانی',exact:true}).click();
 await page.getByRole('button',{name:'ونک — تهران، ونک',exact:true}).click();await page.locator('#tab-results>.search-progress').waitFor();
 assert.equal(await page.locator('#results').isVisible(),true);
 assert.equal(await page.locator('dialog.search-progress').count(),0);
 assert.equal(await page.locator('.run-bar #stop-search').isVisible(),true);
 assert.equal(await page.locator('#optimize').isVisible(),false);
 assert.equal(await page.locator('#search-new').isVisible(),false);
 assert.equal(await page.locator('[data-tab=results]').getAttribute('aria-current'),'page');
 await page.waitForFunction(()=>document.querySelector('#results')?.textContent.includes('نتیجه موقت')&&document.querySelectorAll('.product-result').length===1);
 assert.equal(await page.locator('.search-progress [data-search-progress]').evaluate(e=>e.value),24);
 assert.equal(await page.evaluate(()=>busy&&localStorage.getItem('cartwise.search-results.v1')===null),true);
 // Preview updates must not replace the status text or show unreliable counters.
 const stable=await page.evaluate(()=>{
  const el=document.querySelector('[data-optimization-count]'),bar=document.querySelector('[data-search-progress]');
  const progress=CartwiseSearchProgress;
  progress.optimizing(true);
  progress.optimizationStatus({revision:101,phase:'baskets',checked:500,pruned:200,completed:.8,total:1});
  const first=el.firstChild,text=el.textContent;
  progress.optimizationStatus({revision:102,phase:'orders',checked:10,pruned:1});
  return {text,unchanged:el.firstChild===first&&el.textContent===text,value:bar.value,bars:document.querySelectorAll('.search-progress progress,.search-progress [role=progressbar]').length};
 });
 assert.equal(stable.text,'بهینه سازی در حال انجام است (موازی با جستجو...)');
 assert.ok(stable.unchanged);assert.equal(stable.value,24);assert.equal(stable.bars,1);
 holdSearch=false;await page.waitForFunction(()=>document.querySelectorAll('.product-result').length===1&&!document.querySelector('#results').textContent.includes('نتیجه موقت'));
 await page.waitForFunction(()=>document.querySelector('.search-progress [data-search-progress]').value===100);
 await page.locator('#tab-results>.search-progress').waitFor({state:'hidden'});
 assert.equal(await page.locator('#stop-search').isVisible(),false);
 assert.equal(await page.locator('#optimize').isVisible(),true);
 assert.equal(await page.locator('#search-new').isVisible(),true);
 assert.equal(await page.locator('#results').isVisible(),true);
 assert.equal(requests.length,1);assert.equal(requests[0].items[0].name,'شیر کم چرب ۱ لیتر');assert.ok(!('offers' in requests[0]));
 assert.match(await page.locator('#results').innerText(),/فروشگاه ونک/);await page.locator('.result-observation summary').click();assert.match(await page.locator('#results').innerText(),/۳۵ نتیجه/);
 await page.locator('[data-change-item]').click();assert.equal(await page.locator('.offer-option').count(),35);
 assert.ok(!(await page.locator('body').innerText()).includes('ابتدا لیست و گزینه‌های تأییدشده'));
 await page.locator('[data-close-choice]').click();
 failSearch=true;
 for(let i=0;i<3;i++){
  await page.locator('#optimize').click();
  await page.locator('#search-recovery[data-error-kind=busy]').waitFor();
  assert.equal(await page.locator('.previous-search-note').count(),1);
  assert.match(await page.locator('.previous-search-note').innerText(),/جست(?:‌?و)?جوی تازه کامل نشد/);
 }
 failSearch=false;
 await page.evaluate(()=>{state.items.push({id:'bread',name:'نان ۱ کیلوگرم',quantity:1});save();});await page.locator('#optimize').click();
 await page.waitForFunction(()=>document.querySelectorAll('.store-basket').length===2);
 await page.locator('.store-basket .cart-fee-details summary').first().click();assert.match(await page.locator('.store-basket').first().innerText(),/نامعلوم/);
 await page.locator('#proposal-store-limit').selectOption('single');await page.waitForFunction(()=>document.querySelector('#proposal-store-limit')?.value==='single'&&document.querySelectorAll('.store-basket').length===0);await page.locator('#proposal-store-limit').selectOption('two');await page.waitForFunction(()=>document.querySelectorAll('.store-basket').length===2);
 await page.evaluate(()=>showTab('settings'));
 await page.evaluate(()=>window.CartwiseI18n.ready);
 assert.equal(await page.locator('#tab-settings #live-card').count(),1);
 assert.equal(await page.locator('#tab-settings #app-language').count(),1);
 // Settings help is readable in place with keyboard controls, in all supported languages.
 const guide=page.locator('#user-guide'),guideSummary=guide.locator('#user-guide-details > summary');
 assert.equal(await guide.isVisible(),true);assert.equal(await guide.locator('#user-guide-details').evaluate(el=>el.open),false);
 await guideSummary.focus();await page.keyboard.press('Enter');
 assert.equal(await guide.locator('#user-guide-details').evaluate(el=>el.open),true);
 assert.equal(await guide.locator('.ug-chapter').count(),11);
 const firstChapter=guide.locator('#guide-chapter-1 > summary');await firstChapter.focus();await page.keyboard.press('Enter');
 assert.equal(await guide.locator('#guide-chapter-1 .ug-screen').isVisible(),true);
 assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 // Every non-numeric guide text has a complete translation, including hidden chapters and mockups.
 const translations=await page.evaluate(async()=>{
  const catalog=await fetch('/languages.json').then(r=>r.json());
  const guide=document.getElementById('user-guide');
  const read=()=>{const walker=document.createTreeWalker(guide,NodeFilter.SHOW_TEXT),out=[];while(walker.nextNode()){const s=walker.currentNode.nodeValue.trim();if(s)out.push(s);}return out;};
  const source=read(),failures=[];
  const normalized=s=>s.replace(/[۰-۹٠-٩]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.includes(d)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(d):'٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٬/g,',').replace(/٫/g,'.').replace(/،/g,',').replace(/؛/g,';').replace(/؟/g,'?');
  for(const lang of ['en','ckb','ku','az-Arab','fa']){
   CartwiseI18n.setLanguage(lang);
   const actual=read();
   if(guide.lang!==lang||getComputedStyle(guide.querySelector('.ug-screen')).direction!==catalog.locales[lang].dir)failures.push(lang+': direction');
   if(actual.length!==source.length)failures.push(lang+': node count');
   if(!guide.querySelector('#guide-chapter-1').open)failures.push(lang+': lost expanded chapter');
   source.forEach((s,i)=>{
    const trans=catalog.guide?.[s]?.[lang];
    if(lang!=='fa'&&/\p{L}/u.test(s)&&!trans)failures.push(lang+': missing '+s);
    const expected=lang==='fa'?s:(trans??s);
    if(normalized(actual[i]??'')!==normalized(expected))failures.push(lang+': incorrect '+s);
   });
  }
  return failures;
 });
 assert.deepEqual(translations,[]);
 assert.match(await guideSummary.innerText(),/^راهنما$/);
 await guide.locator('#guide-chapter-11 > summary').click();
 assert.equal(await guide.locator('#guide-chapter-11 .ug-screen').isVisible(),true);
 await guideSummary.focus();await page.keyboard.press('Enter');
 assert.equal(await guide.locator('#guide-chapter-1 .ug-screen').isVisible(),false);
 await page.evaluate(()=>showTab('list'));assert.equal(await guide.isVisible(),false);
 await page.evaluate(()=>showTab('settings'));assert.equal(await guide.isVisible(),true);

 await page.emulateMedia({colorScheme:'dark'});
 await page.evaluate(()=>CartwiseAppearance.followSystem());
 assert.equal(await page.locator('html').getAttribute('data-color-scheme'),'dark');
 await page.emulateMedia({colorScheme:'light'});
 await page.waitForFunction(()=>document.documentElement.dataset.colorScheme==='light');
 for(const theme of ['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'])for(const dark of [false,true]){
  await page.evaluate(({theme,dark})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(dark);},{theme,dark});
  for(const [selector,radius] of [['#night-mode','3px'],['input[name=theme][value=modern]','50%']]){
   const control=page.locator(selector);await control.focus();
   const style=await control.evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {w:r.width,h:r.height,radius:s.borderRadius,shadow:s.boxShadow,outline:s.outlineStyle,appearance:s.appearance,checked:e.checked,mark:getComputedStyle(e,'::after').opacity};});
   assert.equal(style.w,style.h,theme+' '+selector+' must not stretch');
   assert.equal(style.appearance,'none');assert.equal(style.radius,radius);assert.equal(style.outline,'none');assert.notEqual(style.shadow,'none');
   assert.equal(style.mark,style.checked?'1':'0',theme+' selection indicator must match the actual input state');
  }
 }
 await page.evaluate(()=>CartwiseAppearance.followSystem());
 const night=page.locator('#night-mode');await night.focus();await night.press('Space');assert.equal(await night.isChecked(),true);
 assert.equal(await page.locator('html').getAttribute('data-color-scheme'),'dark');
 await night.press('Space');assert.equal(await night.isChecked(),false);
 await page.evaluate(()=>CartwiseAppearance.followSystem());
 await page.evaluate(()=>CartwiseAppearance.setTheme('simple'));

 for(const [font,family] of [['vazirmatn','Vazirmatn'],['amiri','Amiri'],['inter','Inter'],['system','system-ui'],['estedad','Estedad'],['sahel','Sahel'],['parastoo','Parastoo'],['shabnam','Shabnam'],['samim','Samim']]){
  await page.locator('#app-font').selectOption(font);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.font),font);
  assert.ok((await page.evaluate(()=>getComputedStyle(document.body).fontFamily)).startsWith(family));
  if(!['system-ui','Inter'].includes(family))assert.ok(await page.evaluate(async family=>(await document.fonts.load('400 16px '+family,'سبدچین گچپژ')).length>0,family));
 }
 await page.locator('#app-font').selectOption('amiri');
 await page.evaluate(()=>CartwiseAppearance.setTheme('modern'));
 await page.reload();await page.waitForFunction(()=>window.CartwiseFont?.font==='amiri');
 await page.evaluate(()=>showTab('settings'));
 assert.equal(await page.locator('#app-font').inputValue(),'amiri');
 assert.ok((await page.evaluate(()=>getComputedStyle(document.querySelector('h2')).fontFamily)).startsWith('Amiri'));
 await page.evaluate(()=>{CartwiseFont.setFont('invalid');CartwiseAppearance.setTheme('traditional');});
 assert.equal(await page.evaluate(()=>window.CartwiseFont.font),'auto');
 assert.ok((await page.evaluate(()=>getComputedStyle(document.querySelector('h2')).fontFamily)).startsWith('Amiri'));
 assert.ok((await page.evaluate(()=>getComputedStyle(document.body).fontFamily)).startsWith('Parastoo'));
 await page.evaluate(()=>CartwiseI18n.setLanguage('en'));
 assert.ok((await page.evaluate(()=>getComputedStyle(document.body).fontFamily)).startsWith('Georgia'));
 assert.equal(await page.locator('#app-font option[value=auto]').textContent(),'Automatic (match appearance)');
 await page.locator('#app-font').selectOption('amiri');
 assert.ok((await page.evaluate(()=>getComputedStyle(document.body).fontFamily)).startsWith('Amiri'));
 await page.evaluate(()=>CartwiseI18n.setLanguage('fa'));
 assert.equal(await page.locator('#app-font option[value=amiri]').textContent(),'امیری');
 assert.deepEqual(errors,[]);await browser.close();console.log('Desktop list + location starts automatic search without reviewed offers; shared results retain >20 options and group separate merchant baskets');
})().catch(e=>{console.error(e);process.exit(1)});
