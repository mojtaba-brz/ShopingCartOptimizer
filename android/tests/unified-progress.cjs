const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.setContent('<div class="run-bar"><button id="optimize"></button><button id="search-new"></button></div><section id="tab-results"><div class="section-heading"></div><div id="results"></div></section>');
  await page.evaluate(()=>{window.CartwiseAndroid={};window.message=()=>{};window.showTab=()=>{};});
  await page.addScriptTag({content:fs.readFileSync('cartoptimizer/web/retailer.js','utf8')});
  const bar=page.locator('.search-progress [data-search-progress]'),stage=page.locator('.search-progress [data-stage]'),parallel=page.locator('[data-optimization-count]');
  const invoke=(method,...args)=>page.evaluate(([method,args])=>CartwiseSearchProgress[method](...args),[method,args]);
  const one=async()=>assert.equal(await page.locator('.search-progress progress,.search-progress [role=progressbar]').count(),1);
  await invoke('nativeStatus',{running:true,completed:1,total:4,percent:25,detail:'دریافت کالاها'});
  await one();assert.equal(await bar.evaluate(e=>e.value),25);
  await invoke('optimizing',true);
  await invoke('optimizationStatus',{revision:1,phase:'baskets',completed:.8,total:1});
  await one();assert.equal(await bar.evaluate(e=>e.value),25);assert.equal(await parallel.isVisible(),true);
  await invoke('optimizationStatus',{revision:2,phase:'orders',checked:10});
  assert.equal(await bar.evaluate(e=>e.value),25);assert.equal(await parallel.innerText(),'بهینه سازی در حال انجام است (موازی با جستجو...)');
  await invoke('finish',true);
  await one();assert.equal(await bar.getAttribute('value'),null);assert.equal(await parallel.isVisible(),false);
  assert.equal(await page.locator('[data-count]').isVisible(),false);
  await invoke('optimizationStatus',{revision:3,phase:'proof',department:'سوپرمارکت'});
  assert.match(await stage.innerText(),/بررسی دقیق بهترین سبد/);assert.equal(await bar.getAttribute('value'),null);
  await invoke('optimizing',true);
  assert.match(await stage.innerText(),/بررسی دقیق بهترین سبد/);
  await invoke('optimizationStatus',{revision:3,phase:'complete'});
  await invoke('optimizing',false);
  await one();assert.equal(await bar.evaluate(e=>e.value),100);assert.equal(await stage.isVisible(),false);
  await page.locator('.search-progress').waitFor({state:'hidden'});
  await invoke('nativeStatus',{running:true,completed:0,total:4,percent:2});
  assert.equal(await bar.evaluate(e=>e.value),2);assert.equal(await page.locator('[data-count]').isVisible(),true);
  await invoke('finish',false);assert.equal(await page.locator('.search-progress').isVisible(),false);
  await invoke('optimizing',true);await one();assert.equal(await bar.getAttribute('value'),null);
  await page.locator('#stop-search').click();assert.equal(await page.locator('.search-progress').isVisible(),false);
  console.log('Single search/solver progress indicator, stage transition, completion and cancellation passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
