'use strict';
// Bounded local-only watch definitions and observations. No retailer side effects.
function createWatchStore(evaluate,storage){
 const KEY='cartwise.smart-watches.v1',DAY=86400000,validMoney=n=>Number.isSafeInteger(n)&&n>0;
 const modes=['best','single','two','three'],units=['g','ml','count','sheet'];
 const cleanItem=i=>{if(!i||typeof i.name!=='string'||!i.name.trim()||i.name.length>200||typeof i.query!=='string'||!i.query.trim()||i.query.length>200||typeof i.department!=='string'||!i.department||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>50)throw Error('Invalid watch item');return {name:i.name.trim(),query:i.query.trim(),department:i.department,quantity:i.quantity};};
 function definition(input){
  if(!input||!['product','basket'].includes(input.kind)||typeof input.context!=='string'||!input.context||input.context.length>400||!Array.isArray(input.items)||!input.items.length||input.items.length>15||input.kind==='product'&&input.items.length!==1)throw Error('Invalid watch');
  const items=input.items.map(cleanItem).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const base={kind:input.kind,context:input.context,items};
  if(input.kind==='product'){if(!units.includes(input.unit))throw Error('Invalid unit');base.unit=input.unit;}
  else{if(!modes.includes(input.mode)||!['cash','installments'].includes(input.payment))throw Error('Invalid basket settings');base.mode=input.mode;base.payment=input.payment;}
  return base;
 }
 function rule(input){
  const target=input.target??null,discountPercent=input.discountPercent??15,intervalHours=input.intervalHours??6;
  if(target!==null&&!validMoney(target)||!Number.isInteger(discountPercent)||discountPercent<1||discountPercent>100||!Number.isInteger(intervalHours)||intervalHours<1||intervalHours>168)throw Error('Invalid watch thresholds');
  return {target,discountPercent,intervalHours};
 }
 const keyOf=input=>JSON.stringify(definition(input));
 const observation=(o,key)=>o&&o.key===key&&o.verified===true&&validMoney(o.amount)&&Number.isSafeInteger(o.at)&&o.at>=0;
 const safeAmount=n=>Number.isSafeInteger(n)&&n>=0;
 function cleanLine(p){
  if(!p||typeof p.title!=='string'||!p.title.trim()||p.title.length>300||typeof p.merchant!=='string'||p.merchant.length>160||
   !Number.isInteger(p.quantity)||p.quantity<1||p.quantity>50||!safeAmount(p.subtotal)||
   !Number.isInteger(p.amazingQuantity)||p.amazingQuantity<0||p.amazingQuantity>p.quantity)return null;
  return {title:p.title,merchant:p.merchant,quantity:p.quantity,subtotal:p.subtotal,amazingQuantity:p.amazingQuantity};
 }
 function cleanDetails(d,w,amount){
  if(!d||d.kind!==w.kind)return null;
  let result;
  if(d.kind==='product'){const line=cleanLine(d.line);if(!line)return null;result={kind:'product',line};}
  else{
   if(!Array.isArray(d.orders)||!d.orders.length||d.orders.length>30)return null;
   const orders=[];
   for(const o of d.orders){
    if(!o||typeof o.merchant!=='string'||o.merchant.length>160||!Array.isArray(o.lines)||!o.lines.length||o.lines.length>50||
      ![o.subtotal,o.delivery,o.other,o.installment,o.total].every(safeAmount)||o.subtotal+o.delivery+o.other+o.installment!==o.total)return null;
    const lines=o.lines.map(cleanLine);
    if(lines.some(x=>!x)||lines.reduce((n,x)=>n+x.subtotal,0)!==o.subtotal)return null;
    orders.push({merchant:o.merchant,subtotal:o.subtotal,delivery:o.delivery,other:o.other,installment:o.installment,total:o.total,lines});
   }
   if(orders.reduce((n,o)=>n+o.total,0)!==amount)return null;
   result={kind:'basket',orders};
  }
  return JSON.stringify(result).length<=8000?result:null;
 }
 function cleanAlert(o,w,key){
  if(!observation(o&&({...o,key:o.key??key}),key))return null;
  return {key,amount:o.amount,at:o.at,verified:true,observedAt:Number.isSafeInteger(o.observedAt)&&o.observedAt<=o.at&&o.observedAt>=0?o.observedAt:o.at,
   expiresAt:Number.isSafeInteger(o.expiresAt)?o.expiresAt:null,baseline:Number.isFinite(o.baseline)&&o.baseline>0?o.baseline:null,
   reason:['target','historical-discount'].includes(o.reason)?o.reason:null,details:cleanDetails(o.details,w,o.amount)};
 }
 function load(){
  const raw=storage.getItem(KEY);if(raw===null)return [];
  if(raw.length>1500000)throw Error('Watch storage too large');
  const data=JSON.parse(raw);if(data?.schema!==1||!Array.isArray(data.watches)||data.watches.length>30)throw Error('Invalid watch storage');
  return data.watches.map(w=>{
   const d=definition(w),key=keyOf(d);
   if(w.key!==key||typeof w.id!=='string'||!w.id||typeof w.label!=='string'||!w.label.trim()||w.label.length>120||!Array.isArray(w.history))throw Error('Invalid saved watch');
   return {...d,...rule(w),key,id:w.id,label:w.label,paused:w.paused===true,history:w.history.map(o=>o&&({...o,key:o.key??key})).filter(o=>observation(o,key)).slice(-32),lastAlert:cleanAlert(w.lastAlert,d,key),lastAttempt:Number.isSafeInteger(w.lastAttempt)?w.lastAttempt:null,lastStatus:typeof w.lastStatus==='string'?w.lastStatus.slice(0,100):null};
  });
 }
 function save(watches){const compact=o=>o?{amount:o.amount,at:o.at,verified:true}:null;const raw=JSON.stringify({schema:1,watches:watches.map(w=>({...w,history:w.history.map(compact),lastAlert:w.lastAlert?{...compact(w.lastAlert),observedAt:w.lastAlert.observedAt,expiresAt:w.lastAlert.expiresAt,baseline:w.lastAlert.baseline,reason:w.lastAlert.reason,details:w.lastAlert.details}:null}))});if(raw.length>1500000)throw Error('Watch storage too large');storage.setItem(KEY,raw);}
 function change(id,fn){const rows=load(),index=rows.findIndex(w=>w.id===id);if(index<0)return null;const result=fn(rows[index]);if(result===null)rows.splice(index,1);else rows[index]=result;save(rows);return result;}
 function add(input,id){
  const rows=load(),d=definition(input),key=keyOf(d),label=String(input.label||'').trim();
  if(!label||label.length>120||typeof id!=='string'||!id||rows.length>=30||rows.some(w=>w.id===id||w.key===key))throw Error('Duplicate or invalid watch; maximum 30');
  const w={...d,...rule(input),key,id,label,paused:false,history:[],lastAlert:null,lastAttempt:null,lastStatus:null};save([...rows,w]);return w;
 }
 function record(id,current,now=Date.now()){
  let decision=null;
  change(id,w=>{
   if(w.paused||!observation(current,w.key))return w;
   decision=evaluate({key:w.key,current,history:w.history,lastAlert:w.lastAlert,target:w.target,discountPercent:w.discountPercent,now});
   if(decision.reason==='invalid-current'||w.history.some(o=>o.at>=current.at)){decision=null;return w;}
   const day=Math.floor(current.at/DAY),history=w.history.filter(o=>o.at>=current.at-30*DAY&&Math.floor(o.at/DAY)!==day);
   return {...w,history:[...history,{key:w.key,amount:current.amount,at:current.at,verified:true}].slice(-32),lastStatus:decision.reason,lastAttempt:now};
  });
  return decision;
 }
 function delivered(id,current,now=Date.now(),decision=null){
  return change(id,w=>!w.paused&&observation(current,w.key)&&w.history.some(o=>o.at===current.at&&o.amount===current.amount)&&(!w.lastAlert||now>=w.lastAlert.at)?{...w,lastAlert:cleanAlert({key:w.key,amount:current.amount,at:now,verified:true,observedAt:current.at,expiresAt:current.expiresAt,baseline:decision?.baseline,reason:decision?.reason,details:current.details},w,w.key)}:w);
 }
 return {load,add,keyOf,record,delivered,remove:id=>change(id,()=>null),pause:(id,paused)=>change(id,w=>({...w,paused:!!paused})),edit:(id,input)=>change(id,w=>({...w,...rule({...w,...input})})),queue:id=>change(id,w=>({...w,lastAttempt:null,lastStatus:'queued'})),attempt:(id,status,now=Date.now())=>change(id,w=>({...w,lastAttempt:now,lastStatus:String(status).slice(0,100)})),due:(w,now=Date.now())=>!w.paused&&(w.lastAttempt===null||now-w.lastAttempt>=w.intervalHours*3600000),clear:()=>storage.removeItem(KEY)};
}
if(typeof module==='object'&&module.exports)module.exports=createWatchStore;
else if(typeof window!=='undefined')window.CartwiseWatchStore=createWatchStore;
