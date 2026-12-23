/* Compare mass and volume in a common unit; liquid milk and edible oil
 * use litre-first catalogue normalization (1 g = 1 mL by product policy).
 * Other categories keep their density factors and majority-unit comparison. */
(function(root){
 'use strict';
 const a=root.CartwiseAuto||(typeof require!=='undefined'?require('./auto-planner.js'):null);
 const packages=root.CartwisePackages||(typeof require!=='undefined'?require('./package-size.js'):null);
 const pricing=root.CartwisePricing||(typeof require!=='undefined'?require('./offer-pricing.js'):null);
 const measure=packages.measure;

 function key(p){const fields=[p.store_type||'supermarket',a.normalize(p.title),p.store_id||a.normalize(p.store_name||''),p.url||''];if(p.product_id)fields.push(p.product_id);return encodeURIComponent(fields.join('|'));}
 function unitPrice(p,regular=false,size=p.size||packages.measure(p.title,'g')){if(regular&&p.regular_verified===false)return null;if(!size.value)return null;const t=regular?null:pricing.tiers(p);return (regular?p.regular_price:(t.amazing??t.base))*(['g','ml'].includes(size.unit)?1000:1)/size.value;}
 function query(name){return a.searchTerm(name).replace(/(?:بسته|پک)?\s*[۰-۹٠-٩0-9]+\s*(?:عددی|تایی|عدد)/gu,' ').replace(/\s+/g,' ').trim();}
 // Product policy: a mass label on liquid milk or edible oil may be a
 // catalogue unit-entry error. Preserve its numeric amount at a 1:1 ratio.
 function productForm(title){
  const t=' '+a.normalize(title)+' ';
  if(/ روغن /.test(t)&&!/(?:موتور|ماشین|صنعتی|گیربکس|هیدرولیک|ترمز|آرایشی|ماساژ|مو |پوست|اسانس|روغن گیری)/.test(t)){
   return /(?:جامد|نیمه جامد|حیوانی|پودر)/.test(t)?'solid-oil':'liquid-oil';
  }
  if(/ شیر /.test(t)&&!/(?:شیرینی|شیر آب|شیر ظرفشویی|شیر روشویی|شیر توالت|شیر گاز|شیر حمام|شیر اهرمی|شیر فشار|شامپو|صابون|کرم|بیسکویت|کیک|بستنی|مایع دستشویی|مایع ظرفشویی)/.test(t)){
   return /(?:شیر خشک|پودر شیر|شیر پودری|شیر غلیظ|شیر عسلی)/.test(t)?'solid-milk':'liquid-milk';
  }
  return null;
 }
 function density(title){
  const form=productForm(title),t=' '+a.normalize(title)+' ';
  if(form==='liquid-oil'||form==='solid-oil'||form==='liquid-milk')return {factor:1,source:'category'};
  if(/ عسل /.test(t)&&!/(?:شامپو|صابون|کرم|بیسکویت|کیک|شیرینی|نوشیدنی|طعم|با عسل)/.test(t))return {factor:1.42,source:'category'};
  if(/ ماست /.test(t)&&!/(?:نوشیدنی|دوغ|پودر)/.test(t))return {factor:1.04,source:'category'};
  if(/(?: آبمیوه | آب میوه | آب انگور | آب پرتقال | آب سیب )/.test(t))return {factor:1.05,source:'category'};
  if(/ آب (?:معدنی|آشامیدنی) /.test(t)&&!/(?:طعم|گازدار|شیرین)/.test(t))return {factor:1,source:'category'};
  return {factor:1,source:'assumed'};
 }
 const physical=unit=>unit==='g'||unit==='ml';
 function normalizedSize(title,target,catalogue=true){
  const original=packages.measure(title,target==='ml'?'ml':'g',catalogue);
  if(!physical(target)||!physical(original.unit)||original.unit===target)return original;
  const d=density(title);
  return {unit:target,value:Math.round((target==='g'?original.value*d.factor:original.value/d.factor)*1e6)/1e6,...(d.source==='assumed'?{assumed:true}:{approximate:true}),density:d.factor,density_source:d.source,...(original.corrected?{corrected:true}:{}),original:original.original||original};
 }
 // Keep provenance internally, but show one concise conversion label.
 function conversionLabel(...sizes){return sizes.some(s=>s?.original&&(s.assumed||s.approximate||s.corrected))?'تبدیل شده':'';}
 function massSize(title){return normalizedSize(title,'g');}
 function requestedSize(item,target){return normalizedSize(item.name,target,false);}
 function canonical(item,candidates){
  const explicit=requiredUnit(item);
  if(explicit&&!physical(explicit))return explicit;
  const form=productForm(item.name);
  // An entirely unmeasured catalogue still supports per-package comparison,
  // unless the shopping request specifies a physical amount. Only force a
  // physical basis when a quantity exists to normalize.
  const hasPhysical=physical(explicit)||candidates.some(p=>physical(packages.measure(p.title,'g').unit)||physical(packages.measure(p.title,'ml').unit));
  if(hasPhysical&&(form==='solid-oil'||form==='solid-milk'))return 'g';
  if(hasPhysical&&(form==='liquid-oil'||form==='liquid-milk')){
   const family=form==='liquid-oil'?['liquid-oil','solid-oil']:['liquid-milk','solid-milk'];
   const forms=candidates.filter(p=>physical(packages.measure(p.title,'g').unit)||physical(packages.measure(p.title,'ml').unit)).map(p=>productForm(p.title)).filter(f=>family.includes(f));
   // An unspecific oil/milk search containing only solid products stays weight-based.
   if(forms.length&&forms.every(f=>f===family[1])&&!/(?:مایع|سرخ کردنی|پخت و پز|کم چرب|پرچرب|کم چرب|پر چرب|بدون چربی|پاستوریزه|استریلیزه|کاکائو)/.test(a.normalize(item.name)))return 'g';
   return 'ml';
  }
  // Each unique offer votes using its published units, before conversion.
  // Dual-labelled offers vote equally for both; ties retain the gram basis.
  const seen=new Set(),sizes=[];let grams=0,litres=0;
  for(const p of candidates){
   const k=key(p);if(seen.has(k))continue;seen.add(k);
   const g=packages.measure(p.title,'g'),v=packages.measure(p.title,'ml');
   if(g.unit==='g')grams++;if(v.unit==='ml')litres++;
   sizes.push({size:g});
  }
  if(grams||litres)return litres>grams?'ml':'g';
  return explicit||group(item,sizes);
 }
 function comparisonSize(item,p,target){
  const size=normalizedSize(p.title,target);
  if(size.unit==='count'&&size.value===1&&!packages.explicit(p.title)&&['g','ml','sheet'].includes(target))return {unit:'unknown',value:null};
  return size;
 }
 function options(item,rows,review=false){
  const q={...item,name:query(item.name)||item.name};
  const approved=(Array.isArray(rows)?rows:[]).filter(p=>p.name_approved===true&&!a.hardMismatch(item.name,p.title)).map(a.product).filter(Boolean);
  const matched=[...a.rank(q,rows,Infinity),...approved],target=canonical(item,matched.length?matched:(Array.isArray(rows)?rows:[]).map(a.product).filter(Boolean));
  const candidates=review==='all'?(Array.isArray(rows)?rows:[]).map(a.product).filter(Boolean):review?a.suggestions(q,rows):matched,seen=new Map();
  for(const raw of candidates){const size=comparisonSize(item,raw,target),p={...raw,key:key(raw),size,comparison_unit:target};p.unit_price=unitPrice(p,false,size);p.regular_unit_price=unitPrice(p,true,size);const old=seen.get(p.key);if(!old||(pricing.tiers(p).amazing??pricing.tiers(p).base)<(pricing.tiers(old).amazing??pricing.tiers(old).base))seen.set(p.key,p);}
  const order={g:0,ml:1,count:2,sheet:3,unknown:4};
  return [...seen.values()].sort((x,y)=>Number(y.size.unit===target)-Number(x.size.unit===target)||order[x.size.unit]-order[y.size.unit]||(x.unit_price??Infinity)-(y.unit_price??Infinity)||(x.promo_price??x.regular_price)-(y.promo_price??y.regular_price)||x.key.localeCompare(y.key));
 }
 // Reuse unchanged line preparation across quantity/selection edits on other
 // lines. Include full raw inputs and live expiry state; never cache a basket.
 const prepared=new Map();let preparedBytes=0,preparationHits=0,preparationMisses=0;
 function preparedOptions(item,rows,review=false){
  const expiry=()=>rows.map(p=>Number.isFinite(p?.amazing_expires_at)&&p.amazing_expires_at<=Date.now());
  let key;try{key=JSON.stringify([item,rows,review,expiry()]);}catch{return options(item,rows,review);}
  if(prepared.has(key)){preparationHits++;return cloneOptions(prepared.get(key));}
  preparationMisses++;
  const result=options(item,rows,review);
  if(key.length<=128000&&key===JSON.stringify([item,rows,review,expiry()])){
   if(prepared.size>=96||preparedBytes+key.length>1000000){prepared.clear();preparedBytes=0;}
   prepared.set(key,cloneOptions(result));preparedBytes+=key.length;
  }
  return result;
 }
 function cloneOptions(rows){return rows.map(p=>({...p,size:{...p.size,...(p.size.original?{original:{...p.size.original}}:{})}}));}
 function preparationStats(){return {hits:preparationHits,misses:preparationMisses};}
 function requiredUnit(item){const m=requestedSize(item);return packages.explicit(item.name)&&m.unit!=='unknown'?m.unit:null;}
 function group(item,rows){
  const canonical=rows.find(p=>p.comparison_unit&&p.comparison_unit!=='unknown')?.comparison_unit;if(canonical)return canonical;
  if(requiredUnit(item))return requiredUnit(item);
  const counts=new Map();for(const p of rows)if(p.size.unit!=='unknown')counts.set(p.size.unit,(counts.get(p.size.unit)||0)+1);
  return [...counts].sort((x,y)=>y[1]-x[1]||({g:0,ml:1,count:2,sheet:3}[x[0]]-{g:0,ml:1,count:2,sheet:3}[y[0]]))[0]?.[0]||'unknown';
 }
 function plan(item,rows,selected='',allowReview=false,override=null){
  const choices=options(item,rows),reviews=selected&&allowReview?options(item,rows,true):[];
  return planFromOptions(item,choices,reviews,selected,override);
 }
 function planFromOptions(item,choices,reviews=[],selected='',override=null){
  const dimension=group(item,choices);
  if(selected)return purchase(item,[...choices,...reviews].find(p=>p.key===selected),override,true);
  for(const p of choices)if(p.size.unit===dimension&&p.unit_price!==null){
   const initial=purchase(item,p);
   if(initial)return override===null?initial:purchase(item,p,override,false);
  }
  return null;
 }
 function purchase(item,p,override=null,manual=false){
  if(!p)return null;
  const explicit=requiredUnit(item),requested=requestedSize(item,physical(explicit)?p.comparison_unit:undefined);
  if(explicit&&requested.unit!==p.size.unit)return null;
  if(explicit==='ml'&&!manual){const pieces=packages.units(p.title);if(p.size.value/(Number.isSafeInteger(pieces)&&pieces>0?pieces:1)>requested.value)return null;}
  let quantity=item.quantity,target=null,consumerTarget=null,consumerTotal=null;
  if(explicit&&['g','ml'].includes(requested.unit)){if(!p.size.value)return null;target=requested.value*item.quantity;quantity=Math.ceil(target/p.size.value-1e-10);}
  else {consumerTarget=packages.units(item.name)*item.quantity;const count=packages.units(p.title);if(!count||!consumerTarget)return null;quantity=Math.ceil(consumerTarget/count);consumerTotal=quantity*count;
   // Excess packs require a deliberate manual choice, never a unit-price shortcut.
   if(override===null&&!manual&&consumerTotal>consumerTarget)return null;
  }
  if(override!==null)quantity=override;
  if(consumerTarget!==null)consumerTotal=quantity*packages.units(p.title);
  if(!Number.isInteger(quantity)||quantity<1||quantity>50)return null;
  const cost=a.estimated(p,quantity),total=p.size.value?quantity*p.size.value:null;
  return {product:p,quantity,target,total,consumer_target:consumerTarget,consumer_total:consumerTotal,unit:p.size.unit,cost,unit_price:p.unit_price,
   effective_unit_price:total?cost*(['g','ml'].includes(p.size.unit)?1000:1)/total:null,
   line:{item_id:item.id,title:p.title,quantity,subtotal:cost,url:p.url,store_name:p.store_name,store_id:p.store_id,store_type:p.store_type||'supermarket',image_url:p.image_url}};
 }
 function combine(parts){
  if(!parts.length)return null;if(parts.length===1)return parts[0];
  const first=parts[0],cost=parts.reduce((n,p)=>n+p.cost,0),total=parts.some(p=>p.total===null)?null:parts.reduce((n,p)=>n+p.total,0);
  return {...first,parts,quantity:parts.reduce((n,p)=>n+p.quantity,0),cost,total,consumer_total:first.consumer_target===null?null:parts.reduce((n,p)=>n+p.consumer_total,0),amazing_quantity:parts.reduce((n,p)=>n+p.amazing_quantity,0),base_quantity:parts.reduce((n,p)=>n+p.base_quantity,0),price_unknown:parts.some(p=>p.price_unknown),effective_unit_price:total?cost*(['g','ml'].includes(first.unit)?1000:1)/total:null};
 }
 // Use only an observed public URL, never manufacture a product or store identity.
 function purchaseLink(product){
  try{
   if(typeof product?.url!=='string'||product.url.length>2048)return null;
   const u=new URL(product.url);
   if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
   const jet=['digikalajet.com','www.digikalajet.com'].includes(u.hostname);
   const main=['digikala.com','www.digikala.com'].includes(u.hostname);
   if(main&&/^\/product\/[^/]+(?:\/[^/]+)?\/?$/.test(u.pathname)&&!/%(?:2f|5c)/i.test(u.pathname))return {url:u.origin+u.pathname,label:'باز کردن صفحه کالا'};
   const ids=u.searchParams.getAll('shopId'),shop=ids[0];
   if(jet&&u.pathname==='/search/shop'&&ids.length===1&&shop&&shop.length<=200&&shop===String(product.store_id))return {url:u.origin+'/search/shop?shopId='+encodeURIComponent(shop),label:'باز کردن فروشگاه'};
  }catch{}
  return null;
 }
 const api={combine,measure,requestedSize,density,massSize,productForm,conversionLabel,unitPrice,key,query,options,preparedOptions,preparationStats,requiredUnit,group,plan,planFromOptions,purchase,purchaseLink};root.CartwiseComparison=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
