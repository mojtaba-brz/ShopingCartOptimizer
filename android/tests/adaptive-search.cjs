// Virtual-clock integration of the real matcher, pagination and search task.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=['auto-planner.js','jet-search-task.js'].map(x=>fs.readFileSync('cartoptimizer/web/'+x,'utf8')).join('\n');
const product=(title,id)=>({title,product_id:id,store_name:'shop',store_id:'a',regular_price:100,promo_price:null});
const milk=id=>product('شیر کم چرب',id),noise=(n,start=0)=>Array.from({length:n},(_,i)=>product('برنج '+(start+i),'rice'+(start+i)));
async function run(batches,mode='adaptive',kind='store',pendingOnPage=-1){
 let now=0,timers=[],products=[],page=0,root;
 const schedule=(fn,ms)=>timers.push({at:now+ms,fn});
 const location={href:'https://www.digikalajet.com/user/add-address',pathname:'/user/add-address',search:'',origin:'https://www.digikalajet.com'};
 class XHR{send(){}addEventListener(){}}
 const more={disabled:false,innerText:'load more',getAttribute:()=>null,getClientRects:()=>[{}],click(){products=products.concat(batches[++page]);if(page===pendingOnPage)root.fetch('/fixture');}};
 root={URL,URLSearchParams,Promise,Date:class extends Date{static now(){return now;}},setTimeout:schedule,XMLHttpRequest:XHR,location,document:{querySelector:()=>({}),querySelectorAll:s=>s==='button,[role=button]'&&page<batches.length-1?[more]:[],scrollingElement:null,body:{innerText:''}},getComputedStyle:()=>({}),fetch:()=>new Promise(resolve=>schedule(()=>{products=products.concat([milk('late')]);resolve({});},1200))};
 root.CartwiseSearchAdapters={preference:()=>({configured:true,coordinates:'35|51'}),reader:()=>({products,shops:[]}),checkout:()=>null,navigation:url=>{Object.assign(location,{href:url,pathname:new URL(url).pathname,search:new URL(url).search});products=batches[0].slice();page=0;return true;}};
 vm.runInNewContext(source,root);
 const url=kind==='store'?'https://www.digikalajet.com/search/shop?q=milk&shopId=a':'https://www.digikalajet.com/search/v2/result?q=milk';
 root.CartwiseSearchTask.start({url,kind,query:'شیر',coordinates:'35|51',seconds:45,shop_id:'a',store_type:'supermarket',search_mode:mode,fee_cache:{coordinates:'35|51',shipment_type:'on_demand',checks:[{store_id:'a',store_type:'supermarket',observed:true,captured_at:new Date(0).toISOString()}]}});
 for(let n=0;!root.cartwiseTask.done&&n<500;n++){timers.sort((a,b)=>a.at-b.at);const timer=timers.shift();assert.ok(timer);now=timer.at;timer.fn();await new Promise(setImmediate);}
 assert.ok(root.cartwiseTask.done);return {result:root.cartwiseTask.result,page,matcher:root.CartwiseAuto};
}
(async()=>{
 const batches=[[milk('first')],noise(10),noise(10,10),[milk('last')]];
 const a=await run(batches);assert.equal(a.page,2);assert.equal(a.result.relevance_limited,true);assert.equal(a.result.coverage_limited,true);assert.equal(a.result.retryable,false);assert.equal(a.result.products.length,21);
 const e=await run(batches,'exhaustive');assert.equal(e.page,3);assert.equal(e.result.relevance_limited,false);assert.equal(e.result.error,null);assert.equal(e.result.products.length,22);
 const pending=await run(batches,'adaptive','store',2);assert.equal(pending.page,3);assert.equal(pending.result.relevance_limited,false);assert.ok(pending.result.products.some(p=>p.product_id==='late'));
 const g=await run(batches,'adaptive','global');assert.equal(g.page,3);assert.equal(g.result.relevance_limited,false);
 const reset=await run([[milk('first')],noise(15),[milk('middle')],noise(15,15),[milk('last')]]);assert.equal(reset.page,4);assert.equal(reset.result.relevance_limited,false);
 const dup=await run([[milk('first')],noise(12),noise(12),[milk('last')]]);assert.equal(dup.page,3);assert.equal(dup.result.relevance_limited,false);
 const one=await run([[milk('first')],noise(25),[milk('last')]]);assert.equal(one.page,2);assert.equal(one.result.relevance_limited,false);
 const none=await run([noise(25),noise(25,25),[milk('last')]]);assert.equal(none.page,2);assert.equal(none.result.relevance_limited,false);
 assert.equal(a.matcher.potentiallyRelevant('ماکارونی','پاستا 500 گرم'),true);assert.equal(a.matcher.potentiallyRelevant('شیر','برنج'),false);
 const Session=require('../../cartoptimizer/web/search-session.js'),s=new Session(),item={id:'a',name:'شیر',query:'شیر',department:'supermarket',search_mode:'adaptive'},context='fixture';
 s.merge([item],{items:[{id:'a',products:[milk('first')],searched_departments:['supermarket'],coverage_limited:true}]},context);
 assert.equal(s.pending([item],context).length,0);
 assert.equal(s.pending([{...item,search_mode:'exhaustive'}],context).length,1);
 console.log('Adaptive cutoff, exhaustive/global bypass, pending-network guard, duplicates, match reset, two batches, no-match guard and mode-specific cache passed');
})().catch(e=>{console.error(e);process.exit(1);});
