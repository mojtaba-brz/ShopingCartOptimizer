/* UX-034: same synthetic workspace, actual application rendering, no live retailer traffic. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const themes=['ancient-iran','simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate'];
const out='/tmp/cartwise-theme-study';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  fs.mkdirSync(out,{recursive:true});
  const context=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:1});
  await context.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:8765'?r.continue():r.abort());
  await context.addInitScript(()=>{window.CartwiseAndroid={savedDelivery:()=>JSON.stringify({location:'ارسال به نشانی نمونه',shipment_type:'on_demand'}),findAutomatically:()=>{},readCheckout:()=>{},openDigikala:()=>{},saveJSON:()=>{},setAppearance:()=>{}};});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8765');await page.waitForFunction(()=>document.documentElement.dataset.uiReady==='true');
  await page.evaluate(()=>{state=initialState();state.items=[{id:'milk',name:'شیر کم چرب ۱ لیتر',quantity:1},{id:'rice',name:'برنج ایرانی ۱ کیلوگرم',quantity:1}];save();showTab('list');});
  await page.locator('#optimize').click();
  const offer=(title,regular_price,store_name)=>({title,regular_price,promo_price:null,store_name,store_id:store_name,store_type:'supermarket'});
  await page.evaluate(data=>{CartwiseSearchProgress.nativeStatus({running:true,total:2,completed:0,percent:2,tasks:[]});window.dispatchEvent(new CustomEvent('cartwise:auto-results',{detail:data}));},{source:'digikala-automatic',location:'ارسال به نشانی نمونه',shipment_type:'on_demand',captured_at:new Date().toISOString(),checkout_quotes:[],items:[{id:'milk',products:[offer('شیر کم چرب ۱ لیتر',700000,'فروشگاه نمونه الف')]},{id:'rice',products:[offer('برنج ایرانی ۱ کیلوگرم',600000,'فروشگاه نمونه الف')]}]});
  await page.waitForFunction(()=>!busy&&document.querySelectorAll('.product-result').length===2);
  const cases=[];
  for(const scheme of ['light','dark'])for(const theme of themes){
   await page.evaluate(({theme,scheme})=>{CartwiseAppearance.setTheme(theme);CartwiseAppearance.setNightMode(scheme==='dark');},{theme,scheme});
   const screens={};
   for(const tab of ['list','results','settings']){
    await page.evaluate(async tab=>{showTab(tab);window.scrollTo(0,0);document.activeElement?.blur();await document.fonts.ready;},tab);
    await page.waitForFunction(tab=>document.querySelector('.nav.active')?.dataset.tab===tab,tab);
    assert.ok(await page.locator('#tab-'+tab).isVisible());
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    const filename=theme+'-'+scheme+'-'+tab+'.png';screens[tab]=filename;
    await page.screenshot({path:path.join(out,filename),animations:'disabled'});
   }
   cases.push({theme,scheme,screens});
  }
  assert.equal(cases.length,20);assert.deepEqual(errors,[]);
  await context.close();
  const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const html=fs.readFileSync('docs/theme-preference-survey.html','utf8').replace('__THEME_CASES__',JSON.stringify(cases)).replace('__REVISION__',JSON.stringify(revision));
  const file=path.join(out,'theme-preference.html');fs.writeFileSync(file,html);
  // Exercise an actual export from the standalone offline survey; synthetic
  // responses verify mechanics only and are never included in the study artifact.
  const survey=await browser.newPage({acceptDownloads:true});const surveyErrors=[];survey.on('pageerror',e=>surveyErrors.push(e.message));
  await survey.goto(pathToFileURL(path.resolve(file)).href);await survey.locator('[name=scheme][value=dark]').check();await survey.locator('#start button').click();
  for(let i=0;i<10;i++){
   assert.equal(await survey.locator('#screens img').count(),3);
   await survey.waitForFunction(()=>[...document.querySelectorAll('#screens img')].every(i=>i.complete&&i.naturalWidth>0));
   for(const k of ['readability','usability','appearance'])await survey.locator('[name='+k+']').selectOption('3');
   await survey.locator('#next').click();
  }
  assert.equal(await survey.locator('#preferred option').count(),11);
  await survey.locator('#preferred').selectOption('simple');
  const download=survey.waitForEvent('download');await survey.locator('#export button[type=submit]').click();const saved=await download;
  const data=JSON.parse(fs.readFileSync(await saved.path(),'utf8'));
  assert.equal(data.revision,revision);assert.equal(data.scheme,'dark');assert.equal(data.preferred,'simple');assert.equal(data.ratings.length,10);assert.equal(new Set(data.ratings.map(r=>r.theme)).size,10);assert.ok(data.ratings.every(r=>r.readability===3&&r.usability===3&&r.appearance===3));assert.deepEqual(surveyErrors,[]);
  await survey.close();console.log('UX-034: captured 60 real app fixture screenshots and validated offline preference survey export; no participant responses collected.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
