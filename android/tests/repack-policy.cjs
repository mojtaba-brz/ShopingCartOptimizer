const assert=require('node:assert/strict'),basket=require('../../cartoptimizer/web/basket-planner.js');
const product=(title,price,id,store='a',extra={})=>({title,regular_price:price,promo_price:null,product_id:id,store_id:store,store_name:store,store_type:'supermarket',...extra});
const special=(title,price,id,store='a',base=1221000)=>product(title,base,id,store,{promo_price:price,amazing:true,post_amazing_price:base,post_amazing_verified:true});
const quote=(store,delivery)=>({source:'digikala-visible-checkout',page_kind:'store',store_name:store,store_id:store,store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),fields:{delivery_fee:{value:delivery}},unknown_fields:['service_fee'],notices:[]});
const settings={global_store_limit:true,max_carts:6,state_limit:1000,payment_mode:'installments'};
// Large fixtures exercise the user-visible incumbent and cancellation path.
// Exhaustive completion is covered independently by exhaustive-planner.cjs.
async function untilTarget(items,rows,fees,target,resources=settings){
 let latest=null,stop=false;
 try{return await basket.solve(items,rows,fees,{},{},resources,()=>stop,p=>{if(p.best?.complete&&p.best.store_count===1&&p.best.total<=target){latest=p;stop=true;}});}
 catch(e){if(e.message!=='cancelled'||!latest)throw e;return latest;}
}
(async()=>{
 const items=[{id:'p',name:'پپسی',quantity:3},{id:'c',name:'کوکاکولا',quantity:3},{id:'b',name:'کره حیوانی 100 گرم',quantity:1},{id:'f',name:'خامه عسل',quantity:1},{id:'m',name:'شیر کم چرب',quantity:1}];
 const rows=[
  {id:'p',products:[special('نوشابه پپسی 1.5 لیتر',561000,'p'),product('نوشابه پپسی 300 میلی لیتر',500000,'p-small')]},
  {id:'c',products:['a','b','c'].map(s=>special('نوشابه کوکاکولا 1.5 لیتر',561000,'c-'+s,s))},
  {id:'b',products:[special('کره حیوانی هراز 50 گرم',10980,'butter','a',100000)]},
  {id:'f',products:[special('خامه عسل میهن 100 گرم',22500,'cream-a','a',500000),special('خامه عسل میهن 100 گرم',14400,'cream-d','d',500000)]},
  {id:'m',products:[special('شیر کم چرب پگاه 1 لیتر',793700,'milk-a','a',1000000),special('شیر کم چرب کاله 900 میلی لیتر',520000,'milk-e','e',1000000)]}
 ];
 const fees=[quote('a',386000),quote('b',439000),quote('c',454000),quote('d',340000),quote('e',454000)];
 const r=await untilTarget(items,rows,fees,7634160);
 assert.ok(r.best);assert.ok(r.best.total<=7634160);assert.equal(r.best.store_count,1);assert.ok(r.best.order_count<=5);assert.ok(r.best.unknown_fees);
 const totals=Object.fromEntries(items.map(i=>[i.id,r.best.picks.filter(p=>p.item_id===i.id).reduce((n,p)=>n+p.total,0)]));
 assert.deepEqual(totals,{p:4500,c:4500,b:100,f:100,m:1000});
 assert.ok(r.best.picks.every(p=>p.product.store_id==='a'));
 const noButter=await untilTarget(items.filter(i=>i.id!=='b'),rows,fees,6926200);assert.ok(noButter.best.total<=6926200);
 // Fallback prices are synthetic: when ordinary goods are expensive, all ten
 // packages can share five promotional orders at the same merchant.
 const highFallback=rows.map(r=>({...r,products:r.products.map(p=>p.amazing?{...p,regular_price:2000000,post_amazing_price:2000000}:p)}));
 const allSpecial=await untilTarget(items,highFallback,fees,7634160);assert.equal(allSpecial.best.total,7634160);assert.equal(allSpecial.best.order_count,5);
 // Reported prices: adding ordinary oil must preserve the option to keep
 // the previous five promotional orders and put oil into one of them.
 const reportedRows=rows.map(r=>({...r,products:r.products.filter(p=>p.store_id==='a'&&!p.product_id.endsWith('small')).map(p=>p.product_id==='butter'?{...p,regular_price:549000,post_amazing_price:549000}:p.product_id==='cream-a'?{...p,regular_price:720000,post_amazing_price:720000}:p.product_id==='milk-a'?{...p,regular_price:1419000,post_amazing_price:1419000}:p)}));
 reportedRows.find(r=>r.id==='b').products.push(special('کره حیوانی هراز 100 گرم',304600,'butter100','a',1020000));
 const oil={id:'oil',name:'روغن',quantity:1},oilRow={id:'oil',products:[product('روغن آفتابگردان پخت و پز آریا 810 گرم',3349860,'oil')]};
 for(const list of [items,[items[0],items[1],items[3],items[4],items[2]]]){
  const before=await untilTarget(list,reportedRows,fees,7634160);
  assert.equal(before.best.total,7634160,'Reported five-order baseline');
  const after=await untilTarget([...list,oil],[...reportedRows,oilRow],fees,before.best.total+3349860);
  assert.ok(after.best.total<=before.best.total+3349860,'Ordinary oil must not worsen existing allocation: '+after.best.total);
  assert.equal(after.best.picks.filter(p=>p.item_id==='c').reduce((n,p)=>n+p.amazing_quantity,0),3);
  assert.equal(after.best.picks.filter(p=>p.item_id==='b').reduce((n,p)=>n+p.total,0),100);
 }
 const crowded=reportedRows.map(r=>({...r,products:[...r.products,...(r.id==='f'||r.id==='m'?rows.find(x=>x.id===r.id).products.filter(p=>p.store_id!=='a'):[])]}));
 const crowdedResult=await untilTarget([...items,oil],[...crowded,oilRow],fees,10984020);
 assert.ok(crowdedResult.best.total<=10984020);
 let cancellationChecks=0;
 await assert.rejects(basket.solve([...items,oil],[...crowded,oilRow],fees,{},{},settings,()=>++cancellationChecks>5),/cancelled/);
 const milk=await basket.solve([items[4]],[rows[4]],fees,{},{},{...settings,payment_mode:'cash'});
 assert.equal(milk.best.picks[0].product.product_id,'milk-e','A separate basket is allowed when it is actually cheaper');
 const sameFees=[{...quote('a',0),fields:{delivery_fee:{value:0},service_fee:{value:0}}}];
 const pair=[{id:'x',name:'water',quantity:1}],options=[{id:'x',products:[product('water 300 ml',50,'small'),product('water 1.5 L',60,'big')]}];
 const size=await basket.solve(pair,options,sameFees);assert.equal(size.best.picks[0].total,1500,'A cheaper small bottle cannot reduce the starting volume');
 const manualKey=require('../../cartoptimizer/web/comparison.js').options(pair[0],options[0].products).find(p=>p.product_id==='small').key;
 const manual=await basket.solve(pair,options,sameFees,{x:manualKey});assert.equal(manual.best.picks[0].total,300);
 // Independent exhaustive oracle: rank by price/size to obtain each line's
 // starting amount, then enumerate every assignment and charge used stores.
 for(let seed=1;seed<=12;seed++){
  const list=[0,1,2].map(n=>({id:'i'+n,name:'goods'+n,quantity:1}));
  const catalogue=list.map((it,n)=>({id:it.id,products:['a','b','c'].map((s,k)=>({...product(it.name+' '+(k+1)+' kg',20+(seed*13+n*7+k*19)%110,it.id+s,s),kg:k+1}))}));
  const eligible=catalogue.map(row=>{const start=[...row.products].sort((a,b)=>a.regular_price/a.kg-b.regular_price/b.kg||a.regular_price-b.regular_price)[0];return row.products.filter(p=>p.kg>=start.kg);});
  const expected={best:Infinity,single:Infinity,two:Infinity,three:Infinity};
  for(const a of eligible[0])for(const b of eligible[1])for(const c of eligible[2]){const picks=[a,b,c],stores=new Set(picks.map(p=>p.store_id)),total=picks.reduce((n,p)=>n+p.regular_price,0)+stores.size*40;for(const [mode,limit] of Object.entries({best:3,single:1,two:2,three:3}))if(stores.size<=limit)expected[mode]=Math.min(expected[mode],total);}
  const charges=['a','b','c'].map(s=>({...quote(s,40),fields:{delivery_fee:{value:40},service_fee:{value:0}},unknown_fields:[]}));
  const actual=await basket.solve(list,catalogue,charges,{},{},{solve_ms:800,state_limit:80000});
  for(const mode of Object.keys(expected))assert.equal(actual[mode]?.total??Infinity,expected[mode],mode+' independent assignment '+seed);
 }
 console.log('Repacking preserves each line quantity, saves full order fees, keeps repeated discounts and manual choices, and avoids 300ml regression');
})().catch(e=>{console.error(e);process.exit(1)});
