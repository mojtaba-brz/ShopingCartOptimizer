'use strict';
// Non-mutating adapter for fresh, context-matched catalogue observations.
function createWatchObservation(deps){
 const {comparison,pricing,types,basket,checkout}=deps;
 function context(d){const xy=String(d?.coordinates||'').split('|');if(!['scheduled','on_demand'].includes(d?.shipment_type)||xy.length!==2||xy.some(x=>!x.trim()||!Number.isFinite(Number(x)))||Math.abs(Number(xy[0]))>90||Math.abs(Number(xy[1]))>180)return null;return JSON.stringify([d.shipment_type,xy.map(Number)]);}
 const identity=i=>JSON.stringify([i.name?.trim(),i.query?.trim(),i.department,i.quantity]);
 function inputs(w,result,now=Date.now()){
  const at=Date.parse(result?.captured_at);
  if(result?.source!=='digikala-automatic'||result.error||context(result)!==w.context||!Number.isFinite(at)||at>now||now-at>900000||!Array.isArray(result.requested_items)||!Array.isArray(result.items)||new Set(result.requested_items.map(i=>i.id)).size!==result.requested_items.length||new Set(result.items.map(r=>r.id)).size!==result.items.length)return null;
  const used=new Set(),items=[],rows=[];
  for(const item of w.items){
   const match=result.requested_items.find(i=>!used.has(i.id)&&identity(i)===identity(item));
   if(!match)return null;used.add(match.id);
   const row=result.items.find(r=>r.id===match.id);
   if(!row||row.error||row.warning||row.warnings?.length||!Array.isArray(row.products)||!row.products.length||row.products.length>1000)return null;
   const id='watch-'+items.length,products=row.products.filter(p=>p&&p.has_stock!==false&&p.stock?.has_stock!==false&&types.eligible(item,p)).map(p=>({...p,store_type:types.store(p,types.item(item)),name_approved:false}));
   items.push({...item,id});rows.push({id,products});
  }
  return {at,items,rows};
 }
 const safeAmount=n=>Number.isSafeInteger(n)&&n>=0;
 // Persist only the minimal public recommendation; never copy raw catalogue URLs,
 // address labels, images, retailer session data, or full product payloads.
 function line(p,amazingQuantity=p.amazing_quantity??0){
  if(typeof p?.product?.title!=='string'||!p.product.title.trim()||p.product.title.length>300||
    !Number.isInteger(p.quantity)||p.quantity<1||p.quantity>50||!safeAmount(p.cost)||
    !Number.isInteger(amazingQuantity)||amazingQuantity<0||amazingQuantity>p.quantity)return null;
  return {title:p.product.title,merchant:String(p.product.store_name||'').slice(0,160),quantity:p.quantity,subtotal:p.cost,amazingQuantity};
 }
 function basketDetails(plan){
  if(!Array.isArray(plan.carts)||!plan.carts.length||plan.carts.length>30)return null;
  const orders=[];
  for(const cart of plan.carts){
   if(!Array.isArray(cart.picks)||!cart.picks.length||!safeAmount(cart.subtotal)||!safeAmount(cart.known_total)||!safeAmount(cart.delivery_fee))return null;
   const lines=cart.picks.map(p=>line(p));
   const installment=cart.extra_fees?.installment_fee??0,other=cart.known_total-cart.subtotal-cart.delivery_fee-installment;
   if(lines.some(x=>!x)||lines.reduce((n,x)=>n+x.subtotal,0)!==cart.subtotal||!safeAmount(installment)||!safeAmount(other))return null;
   orders.push({merchant:String(cart.name||lines[0].merchant||'').slice(0,160),subtotal:cart.subtotal,delivery:cart.delivery_fee,installment,other,total:cart.known_total,lines});
  }
  return orders.reduce((n,o)=>n+o.total,0)===plan.total?{kind:'basket',orders}:null;
 }
 function product(w,input,now){
  const item=input.items[0],choices=comparison.options(item,input.rows[0].products);
  let best=null;
  for(const p of choices){
   if(p.size?.unit!==w.unit||p.size.value<=0||p.size.assumed||p.size.approximate||p.size.original||p.regular_verified===false&&p.promo_price==null)continue;
   const pick=comparison.purchase(item,p);if(!pick||!Number.isFinite(pick.effective_unit_price)||pick.effective_unit_price<=0)continue;
   const t=pricing.tiers(p),special=t.amazing===null?0:Math.min(1,pick.quantity);
   if(pick.quantity>special&&!t.base_verified||special&&(!Number.isFinite(p.amazing_expires_at)||p.amazing_expires_at<=now))continue;
   if(pick.consumer_target!==null&&pick.consumer_target!==pick.consumer_total||pick.target!==null&&pick.total<pick.target)continue;
   const amount=Math.ceil(pick.effective_unit_price);
   if(!Number.isSafeInteger(amount)||amount<=0)continue;
   if(!best||amount<best.amount){const chosen=line(pick,special);best={amount,expiresAt:Math.min(input.at+900000,special?p.amazing_expires_at:Infinity),details:chosen?{kind:'product',line:chosen}:null};}
  }
  return best;
 }
 async function observe(w,result,{now=Date.now(),cancelled=()=>false}={}){
  const input=inputs(w,result,now);if(!input||cancelled())return null;
  let found;
  if(w.kind==='product')found=product(w,input,now);
  else{
   // Use only this fresh search's public quotes, never the active shopping session or manual locks.
   const rows=input.rows.map((r,i)=>({...r,products:r.products.filter(p=>!p.amazing||pricing.tiers(p).amazing===null||Number.isFinite(p.amazing_expires_at)&&p.amazing_expires_at>now).filter(p=>p.regular_verified!==false||p.promo_price!=null)}));
   const quotes=checkout.clean(result.checkout_quotes||[]).filter(q=>q.page_kind==='store'&&Number.isFinite(Date.parse(q.captured_at))&&Date.parse(q.captured_at)<=now&&now-Date.parse(q.captured_at)<900000);
   const deadline=now+30000;
   const resultPlans=await (basket.solveInWorker||basket.solve)(input.items,rows,quotes,{},{},{...(result.resources||{}),global_store_limit:true,auto_expand:true,max_carts:6,preferred_store_mode:w.mode,optimizer_focus_mode:w.mode,optimizer_defer_larger:true,optimizer_reuse_worker:false,optimizer_workers:1,payment_mode:w.payment,renew_amazing_per_order:true},()=>cancelled()||Date.now()>deadline);
   const plan=resultPlans[w.mode];
   if(cancelled()||resultPlans.searching||resultPlans.bounded||resultPlans.memory_limited||resultPlans.repeat_unproven||resultPlans.unresolved?.length||!plan?.complete||plan.unknown_fees!==0||plan.price_unknown!==0||!Number.isSafeInteger(plan.total)||plan.total<=0||new Set(plan.picks?.map(p=>p.item_id)).size!==input.items.length)return null;
   const expiry=Math.min(input.at+900000,...plan.picks.filter(p=>p.amazing_quantity>0).map(p=>p.product.amazing_expires_at));
   found={amount:plan.total,expiresAt:expiry,details:basketDetails(plan)};
  }
  if(!found||cancelled()||!Number.isFinite(found.expiresAt)||found.expiresAt<=now)return null;
  return {key:w.key,at:input.at,amount:found.amount,expiresAt:found.expiresAt,verified:true,details:found.details};
 }
 return {context,inputs,observe};
}
if(typeof module==='object'&&module.exports)module.exports=createWatchObservation;
else if(typeof window!=='undefined')window.CartwiseWatchObservation=createWatchObservation;
