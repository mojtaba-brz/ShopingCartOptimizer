/* Checkout observations are tied to one location/mode and never treated as general fee rules. */
(function(root){
  'use strict';
  const keys=['delivery_fee','service_fee','packaging_fee','processing_fee','tax_fee','other_fee','minimum_order','free_delivery_over','subtotal','discount','total','installment_fee'];
  function clean(rows){
    const quotes=[],seen=new Set();
    for(const q of Array.isArray(rows)?rows:[]){
      if(!q||!(q.source==='digikala-visible-checkout'||q.source==='digikala-public-store'&&q.page_kind==='store')||!['cart','store','catalog'].includes(q.page_kind))continue;
      let url;try{url=new URL(q.page_url);if(url.protocol!=='https:'||!['www.digikala.com','digikala.com','www.digikalajet.com','digikalajet.com'].includes(url.hostname)||url.username||url.password||url.port)continue;}catch{continue;}
      const date=Date.parse(q.captured_at);if(!Number.isFinite(date)||date>Date.now()+60000||Date.now()-date>(q.page_kind==='store'?604800000:1800000))continue;
      const fields={};for(const key of keys){const f=q.fields?.[key];if(f&&Number.isSafeInteger(f.value)&&f.value>=0&&f.value<=1e13)fields[key]={value:f.value,evidence:String(f.evidence||'').slice(0,180)};}
      const notices=(Array.isArray(q.notices)?q.notices:[]).filter(n=>typeof n==='string'&&n.length<=180).slice(0,20);
      const unknown=(Array.isArray(q.unknown_fields)?q.unknown_fields:[]).filter(k=>keys.slice(0,8).includes(k)&&!fields[k]);
      if(!Object.keys(fields).length&&!notices.length&&!unknown.length)continue;
      const cartItems=(Array.isArray(q.cart_items)?q.cart_items:[]).filter(i=>i&&typeof i.title==='string'&&i.title.length<=300&&Number.isInteger(i.quantity)&&i.quantity>0&&i.quantity<=50).slice(0,1000).map(i=>({title:i.title,quantity:i.quantity,store_name:typeof i.store_name==='string'?i.store_name.trim().slice(0,160):'',store_id:typeof i.store_id==='string'?i.store_id.slice(0,200):'',store_type:typeof i.store_type==='string'?i.store_type:''}));
      const signature=JSON.stringify([q.page_kind,url.pathname,q.store_id,q.store_name,q.store_type,fields,unknown,notices,cartItems]);if(seen.has(signature))continue;seen.add(signature);
      quotes.push({...((q.delivery_verified===true||q.delivery_verified===false)?{delivery_verified:q.delivery_verified}:{}),source:q.source,store_type:typeof q.store_type==='string'?q.store_type:'',store_name:typeof q.store_name==='string'?q.store_name.trim().slice(0,160):'',store_id:typeof q.store_id==='string'?q.store_id.slice(0,200):'',page_kind:q.page_kind,page_url:url.origin+url.pathname,captured_at:q.captured_at,fields,unknown_fields:unknown,notices,cart_items:cartItems,reported_units:q.reported_units,items_complete:q.items_complete===true&&cartItems.length===q.cart_items?.length&&Number.isInteger(q.reported_units)&&q.reported_units===cartItems.reduce((n,i)=>n+i.quantity,0)});
    }
    return quotes.slice(-300);
  }
  function reconcile(quote,proposed){
    if(quote?.delivery_verified===false||quote?.page_kind!=='cart'||!quote.items_complete||!quote.fields?.total||!proposed?.length)return {verified:false};
    const net=quote.fields.subtotal?quote.fields.subtotal.value-(quote.fields.discount?.value??0):null;
    if(net!==null&&(net<0||proposed.every(p=>Number.isSafeInteger(p.subtotal))&&net!==proposed.reduce((n,p)=>n+p.subtotal,0)))return {verified:false};
    const norm=s=>String(s).normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim();
    const combined=[...quote.cart_items,...proposed],hasStores=combined.some(x=>x.store_name||x.store_id);
    let field='';if(hasStores){if(combined.every(x=>x.store_name))field='store_name';else if(combined.every(x=>x.store_id))field='store_id';else return {verified:false};}
    function quantities(rows){const m=new Map();for(const x of rows){const key=JSON.stringify([norm(x.title),field?norm(x[field]):'',norm(x.store_type||quote.store_type||'supermarket')]);m.set(key,(m.get(key)||0)+x.quantity);}return m;}
    const actual=quantities(quote.cart_items),wanted=quantities(proposed);
    if(actual.size!==wanted.size||[...wanted].some(([title,n])=>actual.get(title)!==n))return {verified:false};
    return {verified:true,total:quote.fields.total.value,notices:quote.notices};
  }
  // A residual is basket-specific, not a merchant tariff. Require all four
  // explicit values, including a zero or positive discount; never infer a
  // missing discount or a shipping charge. Only the exact matched cart may use it.
  function otherFee(quote){
    const f=quote?.fields||{};
    if(Number.isSafeInteger(f.other_fee?.value)&&f.other_fee.value>=0)return {value:f.other_fee.value,derived:false};
    if(quote?.page_kind!=='cart'||quote.delivery_verified===false||!quote.items_complete||quote.unknown_fields?.includes('other_fee'))return null;
    const values=['subtotal','discount','delivery_fee','total'].map(k=>f[k]?.value);
    if(!values.every(v=>Number.isSafeInteger(v)&&v>=0))return null;
    const [gross,discount,delivery,total]=values,net=gross-discount,other=total-net-delivery;
    const breakdown=['service_fee','packaging_fee','processing_fee','tax_fee'].reduce((sum,k)=>sum+(f[k]?.value??0),0);
    if(net<0||other<0||other<breakdown||other>1e13)return null;
    return {value:other,derived:true};
  }
  // Amounts in rials. Minimum applies independently to each actual order.
  function installmentFee(base){if(!Number.isSafeInteger(base)||base<0)return null;return Math.max(300000,Math.round(base/40));}
  // Only fully itemized single-merchant observations may be reused as a fixed
  // tariff, based on the configured fixed-charge model. Do not copy the cart
  // total or installment charge to the store cache.
  function fixedFeeQuotes(rows){
    const out=[];
    for(const q of clean(rows)){
      if(q.page_kind!=='cart'||q.delivery_verified===false||!q.items_complete||!q.cart_items.length)continue;
      const f=q.fields,first=q.cart_items[0],id=first.store_id||q.store_id,type=first.store_type||q.store_type;
      if(!id||!type||type==='unknown'||!q.cart_items.every(p=>(p.store_id||q.store_id)===id&&(p.store_type||q.store_type)===type))continue;
      if(!first.store_id&&!q.store_id)continue;
      const aggregate=f.other_fee?.value,finance=f.installment_fee?.value??0;
      const keys=['service_fee','packaging_fee','processing_fee','tax_fee'];
      if(!f.packaging_fee||!f.processing_fee||q.unknown_fields.some(k=>keys.includes(k)||k==='other_fee'))continue;
      const fixed=keys.reduce((n,k)=>n+(f[k]?.value??0),0);
      if(!Number.isSafeInteger(aggregate)||fixed+finance!==aggregate)continue;
      const fields={other_fee:{value:fixed,evidence:'سایر هزینه‌ها: '+fixed+' ریال (اجزای ثابت مشاهده‌شده)'}};
      for(const k of keys)if(f[k])fields[k]=f[k];
      out.push({source:q.source,page_kind:'store',page_url:q.page_url,captured_at:q.captured_at,store_id:id,store_name:first.store_name||q.store_name,store_type:type,fields,unknown_fields:[],notices:[]});
    }
    return out;
  }
  // Resolve only explicitly observed merchant identities against the live
  // catalogue. A product title alone is never evidence of a store identity.
  function identifyCartMerchants(quote,products){
    if(quote?.page_kind!=='cart'||!quote.items_complete||!Array.isArray(quote.cart_items))return quote;
    const norm=s=>String(s||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim();
    const merchants=new Map();
    for(const p of products||[])if(p.store_id&&p.store_type&&p.store_type!=='unknown'){
      const key=p.store_type+'|'+p.store_id;
      if(!merchants.has(key))merchants.set(key,{store_id:String(p.store_id),store_name:p.store_name||'',store_type:p.store_type});
    }
    const items=quote.cart_items.map(i=>{
      const id=i.store_id||quote.store_id,name=i.store_name||quote.store_name,type=i.store_type||quote.store_type;
      if(!id&&!name)return i;
      const matches=[...merchants.values()].filter(m=>(!id||String(id)===m.store_id)&&(!name||norm(name)===norm(m.store_name))&&(!type||type==='unknown'||type===m.store_type));
      return matches.length===1?{...i,...matches[0]}:i;
    });
    return {...quote,cart_items:items};
  }
  const api={clean,reconcile,otherFee,installmentFee,fixedFeeQuotes,identifyCartMerchants};root.CartwiseCheckout=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
