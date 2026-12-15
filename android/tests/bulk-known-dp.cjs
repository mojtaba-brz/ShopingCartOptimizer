const {bulkKnownDP}=require('../../cartoptimizer/web/basket-planner.js');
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
 for(const a of choices[0].options)for(const b of choices[1]?.options||[{picks:[]}]){
  const groups=new Map();for(const p of [...a.picks,...b.picks]){if(!groups.has(p.sku.store))groups.set(p.sku.store,[]);groups.get(p.sku.store).push(p);}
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
 let rng=12345;const rnd=n=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng%n;};let passed=0,ambiguous=0;
 for(let t=0;t<100;t++){
  const scale=t%3===0?100000:1,finance=t%3===0;
  const lines=Array.from({length:2},()=>({target:2+rnd(3),skus:Array.from({length:5},(_,i)=>{const base=(10+rnd(30))*scale;return {store:'s'+(i%3),amount:1+rnd(2),size:1+rnd(9),base,special:rnd(2)?Math.max(scale,base-rnd(9)*scale):null,stock:rnd(2)?1:null};})}));
  lines.forEach(l=>l.skus[0].amount=1);
  const settings={maxOrders:3,quota:2,bestOnly:t%2===0,stateLimit:10000,workLimit:10000000,finance,rules:Object.fromEntries([0,1,2].map(i=>['s'+i,{minimum:rnd(10)*scale,free:rnd(2)?null:(20+rnd(30))*scale,delivery:rnd(10)*scale,other:rnd(5)*scale}])),charge:finance?n=>n+Math.max(300000,Math.round(n/40)):n=>n};
  const expected=oracle(lines,settings);if(!expected){ambiguous++;continue;}
  const got=await run(lines,settings);
  const projection=got?{floors:got.floors,winners:got.winners.map(({c,stores})=>({c,stores})).sort((a,b)=>a.stores-b.stores)}:null;
  if(!expected.winners.length){if(got)throw Error('Infeasible oracle case '+t);continue;}
  if(JSON.stringify(expected)!==JSON.stringify(projection))throw Error(JSON.stringify({t,expected,projection,lines,settings}));
  passed++;
 }
 if(passed<90)throw Error('Too few oracle comparisons');
 return {passed,ambiguous};
}
verify(bulkKnownDP).then(r=>console.log('PASS: bulk count/volume DP exhaustive oracle',r)).catch(e=>{console.error(e);process.exit(1);});
