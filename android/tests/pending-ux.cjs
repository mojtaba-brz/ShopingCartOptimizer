const assert=require('node:assert/strict'),ux=require('../../cartoptimizer/web/pending-ux.js');
assert.ok(ux.point('35.7|51.4'));for(const x of ['|1','91|0','1|181','NaN|0','1|2|3',null])assert.equal(ux.point(x),false);
const address={name:'Home',location:'Tehran',coordinates:'35.7|51.4',shipment_type:'on_demand'};
assert.deepEqual(ux.validateAddresses([{...address,private:'omit'}]),[address]);assert.throws(()=>ux.validateAddresses([address,address]));
const items=[{id:'a',name:'شیر',quantity:1,department:'supermarket'}],raw=ux.shared(items);
assert.deepEqual(ux.validateShared(raw),[{name:'شیر',quantity:1,department:'supermarket'}]);assert.throws(()=>ux.validateShared(JSON.stringify({schema:'sabadchin-list-1',items:[{...items[0],address:'x'}]})));assert.throws(()=>ux.validateShared(raw.replace('"quantity": 1','"quantity": 51')));
assert.deepEqual(ux.prefs({quantity:99,department:'bad',mode:'bad'}),{quantity:1,department:'auto',group:false,mode:'unlimited',payment:'installments'});
const p={complete:true,unknown_fees:0,price_unknown:0,total:100,picks:[{item_id:'a',unit:'ml',target:1000,total:1000}]};
const baskets={two:p,best:{...p,total:90},single:{...p,total:110},three:{...p,total:80,picks:[{item_id:'a',unit:'ml',target:1000,total:1500}]}};
assert.deepEqual(ux.compareModes(baskets,'two',items,false,95),{reference:[{mode:'best',total:90,difference:-10},{mode:'single',total:110,difference:10}],alternatives:[{mode:'best',total:90}]});
assert.deepEqual(ux.compareModes(baskets,'two',items,true,95),{reference:[],alternatives:[]});assert.equal(ux.comparable({...p,unknown_fees:1},items),null);assert.equal(ux.comparable({...p,picks:[{item_id:'a',unit:'ml',target:1000,total:500}]},items),null);
console.log('Pending UX: address boundaries, list exchange, preferences and comparable same-quantity reference baskets passed.');

assert.deepEqual(ux.cleanDraft({name:'شیر',count:3,size:'1.5',unit:'l',expanded:true,search:true}),{name:'شیر',bulk:'',count:3,size:'1.5',unit:'l',expanded:true,search:true});
assert.deepEqual(ux.cleanDraft({name:'milk',count:99,size:'0.5',unit:'count',search:'true'}),{name:'milk',bulk:'',count:1,size:'',unit:'g',expanded:false,search:false});
assert.equal(ux.cleanDraft({count:2}).expanded,true,'Legacy count drafts remain recoverable');

assert.equal(ux.prefs({mode:'current'}).mode,'current');assert.equal(ux.prefs({}).mode,'unlimited');

assert.equal(ux.prefs({mode:'best'}).mode,'unlimited');assert.equal(ux.prefs({mode:'unit',payment:'cash'}).mode,'unit');assert.equal(ux.prefs({payment:'cash'}).payment,'cash');assert.equal(ux.prefs({payment:'bad'}).payment,'installments');
