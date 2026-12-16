'use strict';
// Pure watch rule evaluation; callers must supply comparable, verified prices.
function createSmartOffers(){
  const DAY=86400000;
  const price=v=>Number.isSafeInteger(v)&&v>0;
  const same=(o,key)=>o&&o.key===key&&o.verified===true&&price(o.amount)&&Number.isSafeInteger(o.at);
  function evaluate({key,current,history=[],lastAlert=null,target=null,discountPercent=15,now=Date.now()}){
    if(typeof key!=='string'||!key||!Number.isSafeInteger(now)||!Number.isInteger(discountPercent)||discountPercent<1||discountPercent>100||(target!==null&&!price(target)))throw new TypeError('Invalid watch rule');
    if(!same(current,key)||current.at>now||now-current.at>15*60000||(current.expiresAt!=null&&(!Number.isSafeInteger(current.expiresAt)||current.expiresAt<=now)))return {alert:false,reason:'invalid-current'};
    const days=new Map();
    for(const o of history){
      if(!same(o,key)||o.at>=current.at||o.at<current.at-30*DAY)continue;
      const day=Math.floor(o.at/DAY);
      if(day===Math.floor(current.at/DAY))continue;
      if(!days.has(day)||days.get(day).at<o.at)days.set(day,o);
    }
    const amounts=[...days.values()].map(o=>o.amount).sort((a,b)=>a-b);
    const n=amounts.length;
    const baseline=n>=7?(n%2?amounts[(n-1)/2]:amounts[n/2-1]+(amounts[n/2]-amounts[n/2-1])/2):null;
    const savingsPercent=baseline===null?null:100*(baseline-current.amount)/baseline;
    const qualifies=target!==null&&current.amount<=target||savingsPercent!==null&&savingsPercent>=discountPercent;
    if(!qualifies)return {alert:false,reason:baseline===null?'learning':'not-low-enough',baseline,savingsPercent,samples:n};
    if(same(lastAlert,key)&&lastAlert.at<=now&&now-lastAlert.at<DAY&&current.amount>lastAlert.amount*0.95)return {alert:false,reason:'cooldown',baseline,savingsPercent,samples:n};
    return {alert:true,reason:target!==null&&current.amount<=target?'target':'historical-discount',baseline,savingsPercent,samples:n};
  }
  return {evaluate};
}
const smartOffers=createSmartOffers();
if(typeof module==='object'&&module.exports)module.exports=smartOffers;
else if(typeof window!=='undefined')window.CartwiseSmartOffers=smartOffers;
