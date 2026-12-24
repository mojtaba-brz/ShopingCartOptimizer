const basket=require('../../cartoptimizer/web/basket-planner.js'),{bulkKnownDP}=basket;
function oracle(lines,settings){
 const choices=lines.map(l=>{
  const out=[];function rec(i,left,picks,v,proj){if(i===l.skus.length){if(!left)out.push({picks,v,proj});return;}const s=l.skus[i];for(let q=0;q*s.amount<=left;q++)rec(i+1,left-q*s.amount,q?[...picks,{sku:s,q}]:picks,v+q*s.size,proj+q*s.base-(s.special===null?0:Math.min(q,s.stock??Infinity,settings.maxOrders)*(s.base-s.special)));}rec(0,l.target,[],0,0);
  out.sort((a,b)=>a.proj*b.v-b.proj*a.v);
  if(!out.length)return null;
  const first=out[0],ties=out.filter(x=>x.proj*first.v===first.proj*x.v);
  if(ties.some(x=>x.v!==first.v))return null;
  return {floor:first.v,options:out.filter(x=>x.v>=first.v)};
 });
 if(choices.some(x=>!x))return null;
 const winners=new Map();
 const combinations=choices.reduce((all,line)=>all.flatMap(a=>line.options.map(b=>[...a,...b.picks])),[[]]);
 for(const picks of combinations){
  const groups=new Map();for(const p of picks){if(!groups.has(p.sku.store))groups.set(p.sku.store,[]);groups.get(p.sku.store).push(p);}
  let total=0,valid=true;
  for(const [key,picks] of groups){
   const rule=settings.rules[key],base=picks.reduce((n,p)=>n+p.q*p.sku.base,0),savings=picks.filter(p=>p.sku.special!==null).map(p=>p.sku.base-p.sku.special);
   let best=Infinity;
   for(let mask=0;mask<2**savings.length;mask++){
    let saving=0,used=0;for(let i=0;i<savings.length;i++)if(mask&(1<<i)){saving+=savings[i];used++;}
    if(used>settings.quota)continue;
    const goods=base-saving;if(goods<rule.minimum)continue;
    best=Math.min(best,settings.charge(goods+rule.other+(rule.free!==null&&goods>=rule.free?0:rule.delivery)));
   }
   if(!Number.isFinite(best)){valid=false;break;}total+=best;
  }
  if(!valid)continue;
  const k=settings.bestOnly?0:Math.min(groups.size,4),old=winners.get(k);
  if(!old||total<old.c||total===old.c&&groups.size<old.stores)winners.set(k,{c:total,stores:groups.size});
 }
 return {floors:choices.map(x=>x.floor),winners:[...winners].sort((a,b)=>a[0]-b[0]).map(x=>x[1])};
}
async function verify(run){
 let rng=12345;const rnd=n=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return Math.floor(rng/4294967296*n);};let passed=0,ambiguous=0;
 for(let t=0;t<1200;t++){
  const scale=t%3===0?100000:1,finance=t%3===0;
  const lines=Array.from({length:t<400?2:4},(_,j)=>({target:t<400?2+rnd(3):j===0?2:1,skus:Array.from({length:t<400?5:3},(_,i)=>{const base=(10+rnd(30))*scale;return {store:'s'+(i%3),amount:1+rnd(2),size:1+rnd(9),base,special:rnd(2)?Math.max(scale,base-rnd(9)*scale):null,stock:rnd(2)?1:null};})}));
  lines.forEach(l=>l.skus[0].amount=1);
  const settings={maxOrders:3,quota:2,bestOnly:t%2===0,stateLimit:10000,workLimit:10000000,finance,rules:Object.fromEntries([0,1,2].map(i=>['s'+i,{minimum:rnd(10)*scale,free:rnd(2)?null:(20+rnd(30))*scale,delivery:rnd(10)*scale,other:rnd(5)*scale}])),charge:finance?n=>n+Math.max(300000,Math.round(n/40)):n=>n};
  const expected=oracle(lines,settings);if(!expected){ambiguous++;continue;}
  const got=await run(lines,settings);
  const projection=got?{floors:got.floors,winners:got.winners.map(({c,stores})=>({c,stores})).sort((a,b)=>a.stores-b.stores)}:null;
  if(!expected.winners.length){if(got)throw Error('Infeasible oracle case '+t);continue;}
  if(JSON.stringify(expected)!==JSON.stringify(projection))throw Error(JSON.stringify({t,expected,projection,lines,settings}));
  passed++;
 }
 if(passed<1100)throw Error('Too few oracle comparisons');
 return {passed,ambiguous};
}
async function fourLineRegression(basket){
 const items=["milk","egg","cream","cheese"].map((name,i)=>({id:name,name,quantity:i===0?6:1,department:"supermarket"})),stores=Array.from({length:18},(_,i)=>"s"+i);
 const rows=items.map((it,j)=>({id:it.id,products:stores.map((s,i)=>({title:it.name+" 500 g",store_id:s,store_name:s,store_type:"supermarket",product_id:it.id+s,regular_price:100+j*10+i,promo_price:null,regular_verified:true,has_stock:true,...(i===0&&j===0?{promo_price:90,amazing:true,amazing_remaining:1,post_amazing_price:100,post_amazing_verified:true}:{})}))}));
 const quotes=stores.map(s=>({source:"digikala-visible-checkout",page_kind:"store",page_url:"https://www.digikalajet.com/search/shop",captured_at:new Date().toISOString(),store_id:s,store_name:s,store_type:"supermarket",fields:{delivery_fee:{value:20}},notices:[]}));
 let status,methods=new Set();
 const resources={global_store_limit:true,renew_amazing_per_order:true,preferred_store_mode:"best",optimizer_focus_mode:"best",optimizer_mixed_memory_budget:12*1024*1024,optimizer_workers:1,payment_mode:"cash"};
 const got=await basket.solve(items,rows,quotes,{},{},resources,()=>false,()=>{},s=>{status=s;if(s.proof_method)methods.add(s.proof_method);});
 const result={total:got.best?.total,bounded:got.bounded,memory_limited:got.memory_limited,methods:[...methods],status,unresolved:got.unresolved};
 if(got.best?.total!==970||got.memory_limited||!methods.has("bulk-count-dp"))throw Error("Four-line integration mismatch: "+JSON.stringify(result));
 for(const item of items)if(got.best.picks.filter(p=>p.item_id===item.id).reduce((n,p)=>n+p.quantity,0)!==item.quantity)throw Error("Wrong quantity "+item.id);
 return result;
}
async function edgeCases(){
 const settings={maxOrders:3,quota:2,bestOnly:true,stateLimit:10000,workLimit:10000000,rules:{s:{minimum:0,free:null,delivery:0,other:0}},charge:n=>n};
 const exhausted=[{target:1,skus:[{store:'s',amount:1,size:1,base:100,special:1,stock:0}]}];
 const result=await bulkKnownDP(exhausted,settings);
 if(result?.winners[0]?.c!==100)throw Error('Exhausted promotional stock applied');
 const many=[{target:50,skus:Array.from({length:100},()=>({store:'s',amount:1,size:1,base:100,special:null}))}];
 let checkpoints=0;
 await require('node:assert/strict').rejects(()=>bulkKnownDP(many,settings,async()=>{checkpoints++;throw Error('cancelled');}),/cancelled/);
 if(checkpoints!==1)throw Error('Reference search did not yield for cancellation');
}
verify(bulkKnownDP).then(async r=>{await edgeCases();console.log('PASS: bulk count/volume DP exhaustive oracle and edge cases',r);console.log('PASS: four-line bulk catalogue',await fourLineRegression(basket));}).catch(e=>{console.error(e);process.exit(1);});
