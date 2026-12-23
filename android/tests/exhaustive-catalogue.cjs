const assert=require('node:assert/strict');
const basket=require('../../cartoptimizer/web/basket-planner.js');
// Independent exhaustive enumeration; no optimizer pruning, quantity helpers or pricing helpers.
let seed=20261224;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);};
const names=['milk','rice','cream'];
function oracle(items,rows,rules,finance,cap){
 let best=Infinity;
 const all=rows.map((row,i)=>{const a=[];function rec(k,left,chosen){if(k===row.products.length){if(!left)a.push(chosen);return;}for(let q=0;q<=left;q++)rec(k+1,left-q,q?[...chosen,{p:row.products[k],q}]:chosen);}rec(0,items[i].quantity,[]);return a;});
 function visit(i,picks){if(i<all.length){for(const x of all[i])visit(i+1,[...picks,...x]);return;}
  const stores=new Map();for(const x of picks){if(!stores.has(x.p.store_id))stores.set(x.p.store_id,[]);stores.get(x.p.store_id).push(x);}if(stores.size>cap)return;
  let cost=0;for(const [id,xs] of stores){const rule=rules[id],base=xs.reduce((s,x)=>s+x.q*(x.p.amazing?x.p.post_amazing_price:x.p.regular_price),0),special=xs.filter(x=>x.p.amazing&&x.p.amazing_remaining!==0);let merchant=Infinity;
   for(let mask=0;mask<2**special.length;mask++){let n=0,saving=0;for(let j=0;j<special.length;j++)if(mask&(1<<j)){n++;saving+=special[j].p.post_amazing_price-special[j].p.promo_price;}if(n>2)continue;const goods=base-saving;if(goods<rule.min)continue;let charge=goods+rule.other+(rule.free!==null&&goods>=rule.free?0:rule.delivery);if(finance)charge+=Math.max(300000,Math.round(charge/40));merchant=Math.min(merchant,charge);}cost+=merchant;
  }best=Math.min(best,cost);
 }visit(0,[]);return Number.isFinite(best)?best:null;
}
async function verify(){
 let passed=0;
 for(let n=0;n<150;n++){
  const items=names.slice(0,1+rnd(3)).map((name,i)=>({id:'i'+i,name,quantity:1+rnd(2),department:'supermarket'})),stores=['a','b','c'].slice(0,2+rnd(2)),finance=n%3===0;
  const rows=items.map(it=>({id:it.id,products:stores.map(s=>{const price=100000+rnd(20)*10000,promo=rnd(2)===0;return {title:it.name+(it.name==='milk'?' 1 L':' 500 g'),regular_price:price,promo_price:promo?price-(1+rnd(9))*10000:null,store_name:s,store_id:s,store_type:'supermarket',product_id:it.id+s,amazing:promo,amazing_remaining:promo?rnd(2):null,post_amazing_price:price,post_amazing_verified:true};})}));
  const rules=Object.fromEntries(stores.map(s=>[s,{min:rnd(2)?0:200000,free:rnd(2)?null:300000+rnd(4)*100000,delivery:rnd(8)*10000,other:rnd(4)*10000}]));
  const quotes=stores.map(s=>({source:'digikala-visible-checkout',page_kind:'store',page_url:'https://www.digikalajet.com/search/shop',captured_at:new Date().toISOString(),store_name:s,store_id:s,store_type:'supermarket',fields:{delivery_fee:{value:rules[s].delivery},service_fee:{value:rules[s].other},...(rules[s].min?{minimum_order:{value:rules[s].min}}:{}),...(rules[s].free!==null?{free_delivery_over:{value:rules[s].free}}:{})},notices:[]}));
  const result=await basket.solve(items,rows,quotes,{},{},{global_store_limit:true,repeat_orders:false,payment_mode:finance?'installments':'cash',optimizer_workers:1});
  for(const [mode,cap] of [['best',Infinity],['single',1],['two',2],['three',3]]){
   const expected=oracle(items,rows,rules,finance,cap),actual=result[mode]?.complete?result[mode].total:null;
   assert.equal(actual,expected,JSON.stringify({case:n,mode,items,rows,rules,finance}));
   if(actual!==null){const b=result[mode];for(const item of items)assert.equal(b.picks.filter(p=>p.item_id===item.id).reduce((s,p)=>s+p.quantity,0),item.quantity);assert.ok(b.store_count<=cap);}
   passed++;
  }
 }console.log('Independent exhaustive comparisons:',passed);
 // Unknown post-promotion prices must not be used when another valid quota allocation exists.
 const pricing=require('../../cartoptimizer/web/offer-pricing.js');
 const picks=[{product_id:'a',regular_price:1000,promo_price:100,post_amazing_price:1000,amazing:true},{product_id:'b',regular_price:1000,promo_price:200,post_amazing_price:1000,amazing:true},{product_id:'c',regular_price:100,promo_price:90,amazing:true}].map(product=>({product,quantity:1,total:1,unit:'count',line:{}}));
 assert.ok(pricing.variants(picks,'supermarket').some(v=>v.price_unknown===0&&v.subtotal===1190));
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
