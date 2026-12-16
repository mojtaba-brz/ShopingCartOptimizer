'use strict';
const {evaluate}=require('../../cartoptimizer/web/smart-offers.js');
function test(evaluate){
 const assert=(condition,label)=>{if(!condition)throw Error(label);};
 const day=86400000,now=Date.UTC(2026,11,16,12),key='milk:litre:context:cash';
 const o=(amount,at=now,extra={})=>({key,amount,at,verified:true,...extra});
 const history=Array.from({length:7},(_,i)=>o(600000,now-(i+1)*day));
 const run=(amount,extra={})=>evaluate({key,current:o(amount),history,now,...extra});
 assert(run(420000).alert&&run(420000).baseline===600000,'historical price drop');
 assert(!run(550000).alert,'ordinary price');
 assert(run(420000,{history:[]}).reason==='learning','cold start');
 assert(run(420000,{history:[],target:450000}).alert,'explicit target');
 assert(!run(420000,{current:o(420000,now,{verified:false})}).alert,'unknown prices');
 assert(!run(420000,{current:o(420000,now,{expiresAt:now})}).alert,'expired promotion');
 assert(!run(420000,{current:o(420000,now-16*60000)}).alert,'stale observation');
 assert(!run(420000,{history:history.map(x=>({...x,key:'other'}))}).alert,'different context');
 assert(!run(420000,{history:Array.from({length:20},(_,i)=>o(600000,now-day+i))}).alert,'same-day duplicates');
 assert(!run(420000,{lastAlert:o(420000,now-3600000)}).alert,'cooldown');
 assert(run(390000,{lastAlert:o(420000,now-3600000)}).alert,'material further saving');
 assert(!run(420000,{history:history.map(x=>({...x,at:x.at-31*day}))}).alert,'old history');
 assert(!run(420000,{current:o(420000,now+1)}).alert,'future timestamp');
 assert(!run(420000,{history:history.map(x=>({...x,verified:false}))}).alert,'unverified history');
 return 14;
}
console.log(`${test(evaluate)} smart offer rule checks passed`);
