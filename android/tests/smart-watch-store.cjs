'use strict';
const createWatchStore=require('../../cartoptimizer/web/smart-watch-store.js');
const {evaluate}=require('../../cartoptimizer/web/smart-offers.js');
function testStore(createWatchStore,evaluate){
 const assert=(x,msg)=>{if(!x)throw Error(msg);};
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const store=createWatchStore(evaluate,storage),now=Date.UTC(2026,11,16,12),day=86400000;
 const input={kind:'product',context:'location:mode',items:[{name:'milk',query:'milk',department:'supermarket',quantity:1}],unit:'ml',label:'Milk',target:450000};
 const w=store.add(input,'one'),o=(amount,at=now,key=w.key)=>({amount,at,key,verified:true});
 assert(store.load().length===1,'persistent add');
 assert(store.due(w,now),'new watch due');
 assert(store.record('one',o(420000),now).alert,'target alert');
 assert(store.load()[0].lastAlert===null,'delivery not yet acknowledged');
 store.delivered('one',o(420000),now);
 assert(store.load()[0].lastAlert.amount===420000,'record delivery');
 assert(store.record('one',o(420000),now)===null,'duplicate observation');
 assert(store.record('one',o(420000,now+3600000),now+3600000).reason==='cooldown','dedup notification');
 assert(store.load()[0].history.length===1,'one observation per day');
 assert(store.record('one',o(390000,now+2*3600000,'different'),now+2*3600000)===null,'context isolation');
 store.pause('one',true);assert(!store.due(store.load()[0],now+day),'paused');
 assert(store.record('one',o(390000,now+day),now+day)===null,'paused collection');
 store.pause('one',false);store.edit('one',{target:400000,intervalHours:12});assert(store.load()[0].target===400000,'edit');
 assert(store.record('one',o(390000,now+day),now+day).alert,'new day');
 const reloaded=createWatchStore(evaluate,storage);assert(reloaded.load()[0].history.length===2,'reload');
 let rejected=false;try{store.add(input,'duplicate');}catch{rejected=true;}assert(rejected,'duplicates rejected');
 store.remove('one');assert(store.load().length===0,'delete');
 return 16;
}
console.log(`${testStore(createWatchStore,evaluate)} watch store checks passed`);
