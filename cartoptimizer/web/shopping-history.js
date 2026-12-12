/* Legacy history backup validation only. The shopping journal UI is retired. */
(function(){
 'use strict';
 if(!document.body.classList.contains('automatic'))return;
 const key='cartwise.shopping-history.v1',suggestionKey='cartwise.history-suggestions.v1',limit=100,types=CartwiseTypes;
 const amount=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
 const modes={best:'بهترین قیمت واحد',single:'یک فروشگاه در هر گروه',two:'حداکثر دو فروشگاه در هر گروه',three:'حداکثر سه فروشگاه در هر گروه'};
 const validMode=v=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(modes,v);
 const validReference=(r,t)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===5&&validMode(r.mode)&&validMode(r.currentMode)&&r.mode!==r.currentMode&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=t&&t-r.observedAt<900000&&Number.isSafeInteger(r.selected)&&r.selected>=0&&r.selected<=1e12&&Number.isSafeInteger(r.reference)&&r.reference>=0&&r.reference<=1e12;
 const cleanReference=r=>({mode:r.mode,currentMode:r.currentMode,observedAt:r.observedAt,selected:r.selected,reference:r.reference});
 // The native planner can be destroyed immediately after a user action.
 // Use a synchronous, private native save there; desktop retains localStorage.
 const native=typeof window.CartwiseAndroid?.savedShoppingHistory==='function'&&typeof window.CartwiseAndroid?.saveShoppingHistory==='function';
 const rawHistory=()=>native?(window.CartwiseAndroid.savedShoppingHistory()||localStorage.getItem(key)||'[]'):(localStorage.getItem(key)||'[]');
 const validItem=i=>i&&typeof i.name==='string'&&i.name.trim()&&i.name.length<=300&&Number.isInteger(i.quantity)&&i.quantity>=1&&i.quantity<=50&&Object.prototype.hasOwnProperty.call(types.labels,i.department);
 const validEntry=e=>e&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=100&&Number.isSafeInteger(e.time)&&e.time>0&&e.time<=8640000000000000&&Array.isArray(e.items)&&e.items.length>0&&e.items.length<=15&&e.items.every(validItem)&&amount(e.paid)&&(!Object.prototype.hasOwnProperty.call(e,'estimated')||amount(e.estimated))&&(!Object.prototype.hasOwnProperty.call(e,'reference')||validReference(e.reference,e.time))&&Object.keys(e).every(k=>['id','time','items','paid','estimated','reference'].includes(k));
 function validate(rows){
  if(!Array.isArray(rows)||rows.length>limit||rows.some(e=>!validEntry(e)||e.items.some(i=>Object.keys(i).length!==3||Object.keys(i).some(k=>!['name','quantity','department'].includes(k))))||new Set(rows.map(e=>e.id)).size!==rows.length)throw Error('خواندن تاریخچه خرید کامل نشد.');
  return rows.map(e=>({id:e.id,time:e.time,items:e.items.map(i=>({name:i.name,quantity:i.quantity,department:i.department})),paid:e.paid,...(e.estimated==null?{}:{estimated:e.estimated}),...(e.reference?{reference:cleanReference(e.reference)}:{})}));
 }
 function read(){return validate(JSON.parse(rawHistory()));}
 function write(rows){
  const raw=JSON.stringify(rows);
  if(native){
   if(!window.CartwiseAndroid.saveShoppingHistory(raw))throw Error('ذخیره‌سازی در دسترس نیست؛ از لیست پشتیبان بگیرید.');
   // Remove legacy WebView copy only after the native commit succeeds.
   localStorage.removeItem(key);
  }else if(rows.length)localStorage.setItem(key,raw);else localStorage.removeItem(key);
 }
 window.CartwiseHistoryBackup={read,validate,restore:rows=>write(validate(rows))};
})();
