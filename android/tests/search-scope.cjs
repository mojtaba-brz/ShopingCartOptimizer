const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({fetch:()=>Promise.resolve(),XMLHttpRequest:function(){},CartwiseTypes:require('../../cartoptimizer/web/retail-types.js')});ctx.XMLHttpRequest.prototype.send=function(){};
vm.runInContext(fs.readFileSync('cartoptimizer/web/jet-search-task.js','utf8'),ctx);const test=ctx.CartwiseSearchTask.eligibleStore;
const shop=(store_type,type_source='catalogue')=>({store_type,type_source});
assert.equal(test(shop('pastry'),['supermarket']),false);assert.equal(test(shop('produce'),['supermarket','produce']),true);assert.equal(test(shop('unknown'),['supermarket']),true);assert.equal(test(shop('pastry','inferred'),['supermarket']),true);assert.equal(test(shop('all_mart'),['supermarket']),true);assert.equal(test(shop('pastry'),[]),true);
console.log('Verified category scope, unknown/inferred merchants and multi-department aliases passed.');
