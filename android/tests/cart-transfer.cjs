/* Browser fixture: no authenticated website or real basket is touched. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const adapter=fs.readFileSync(path.join(__dirname,'../../cartoptimizer/web/jet-cart-transfer.js'),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),host='https://www.digikalajet.com';
  const item={title:'شیر یک لیتری',store_id:'s1',store_name:'فروشگاه نمونه',product_id:'p1',quantity:3};
  const delivery={coordinates:'35.75|51.4',shipment_type:'on_demand'},address={configured:true,editing:false,coordinates:delivery.coordinates},account={status:'signed_in'};
  const url=host+'/search/shop?q='+encodeURIComponent(item.title)+'&shopId=s1';
  const fixture='<!doctype html><meta charset=utf-8><style>img{width:40px;height:40px}button{min-height:30px}</style><div id="root"></div><script>window.count=0;window.clicks=0;window.render=function(){const root=document.getElementById("root");root.innerHTML="<article data-store-id=s1 data-product-id=p1><img alt=\\"شیر یک لیتری\\" src=/product.png><p>۱۰۰۰۰</p><img src=/i/toman.svg alt=\\"\\"><div class=stepper>"+(count?"<button data-cro-id=remove-one-more-from-cart>−</button><span data-testid=cart-item-quantity>"+count+"</span>":"")+"<button data-cro-id=add-one-more-to-cart>+</button></div></article>";root.querySelector("[data-cro-id=add-one-more-to-cart]").onclick=()=>{clicks++;count++;render()}};render();</script>';
  await page.setContent(fixture);
  const u=new URL(url),location={protocol:u.protocol,hostname:u.hostname,pathname:u.pathname,search:u.search};
  const call=(command='read',expected=-1,overrides={})=>page.evaluate(({source,item,command,expected,account,address,delivery,location})=>new Function('location','return ('+source+')')(location)(item,command,expected,account,address,delivery),{source:adapter,item,command,expected,account,address,delivery,location,...overrides});
  assert.equal((await call('preflight')).state,'ready');
  assert.equal((await call('preflight',-1,{account:{status:'unknown'}})).state,'account-unverified');
  assert.equal((await call()).quantity,0);
  assert.equal((await call('add',0)).state,'clicked');
  assert.equal((await call()).quantity,1);
  assert.equal((await call('add',0)).state,'changed'); // lost reply must not cause another increment
  assert.equal((await call('add',1)).state,'clicked');
  assert.equal((await call('add',2)).state,'clicked');
  assert.equal((await call()).quantity,3);
  assert.equal((await call('add',3)).state,'changed');
  assert.equal(await page.evaluate(()=>clicks),3);
  assert.equal((await call('add',3,{account:{status:'login_required'}})).state,'login-required');
  assert.equal((await call('add',3,{address:{...address,coordinates:'35.76|51.4'}})).state,'address-unverified');
  assert.equal((await call('read',-1,{item:{...item,product_id:'wrong'}})).state,'ambiguous');
  await page.evaluate(()=>{count=4;render()});
  assert.equal((await call()).quantity,4);
  assert.equal((await call('add',4)).state,'changed');
  await page.evaluate(()=>document.querySelector('[data-testid=cart-item-quantity]').textContent='نامشخص');
  assert.equal((await call()).state,'quantity-unknown');
  await page.evaluate(()=>{render();document.querySelector('#root').appendChild(document.querySelector('article').cloneNode(true))});
  assert.equal((await call()).state,'ambiguous');
  await page.evaluate(()=>{count=0;render();document.querySelector('.stepper').insertAdjacentHTML('afterbegin','<span>2</span>')});
  assert.equal((await call()).state,'quantity-unknown');
  assert.equal(await page.evaluate(()=>clicks),3);
  console.log('Cart transfer fixture: target quantities, duplicate protection, identity, login and address guards passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
