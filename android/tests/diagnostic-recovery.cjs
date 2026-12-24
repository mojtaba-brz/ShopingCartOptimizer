const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../../cartoptimizer/web/auto-ui.js'),'utf8');
const start=src.indexOf(' async function exportProofCase(run,copy=false){'),end=src.indexOf(' async function calculate(',start);
assert.ok(start>=0&&end>start);
// Run the actual UI export function, not an independent implementation.
// Renderer recovery has no proofInput, so it must call the outer rows() helper.
const make=new Function('env',`
 const {lastResult,requested,rows,context,currentQuotes,selected,quantities,proposalMode,paymentMode,CartwiseCheckout,CartwiseAuto,cmp,coverageStatus,catalogueIncomplete,incompleteRow,copyReport,reportExportStatus,window,androidOptimizer}=env;
 `+src.slice(start,end)+'return exportProofCase;');
async function run(){
 const requested=[{id:'m',name:'شیر',quantity:11,department:'supermarket',query:'شیر'}];
 const product={title:'شیر 1 لیتر',product_id:'milk',regular_price:100,promo_price:null,url:'https://www.digikalajet.com/product/milk?secret=private',image_url:'private-image',name_approved:true};
 const quote={store_id:'s',page_url:'https://www.digikalajet.com/search/shop?private=1',fields:{delivery_fee:{value:20,evidence:'private-evidence'}},notices:['private-notice']};
 const copied=[],saved=[],errors=[];let reads=0;
 const env={lastResult:{items:[{id:'m',products:[product],retryable:true}]},requested,rows(i){assert.equal(i.id,'m');reads++;return [product]},context:()=> 'same',currentQuotes:()=>[quote],selected:{m:product.url},quantities:{m:11},proposalMode:'best',paymentMode:'cash',CartwiseCheckout:{clean:x=>x},CartwiseAuto:{product:x=>x},cmp:{key:p=>p.url},coverageStatus:s=>s,catalogueIncomplete:()=>true,incompleteRow:r=>r.retryable,copyReport:async raw=>copied.push(JSON.parse(raw)),reportExportStatus:(text,error)=>{if(error)errors.push(text)},window:{CartwiseRetailer:{saveJSON(name,raw){saved.push({name,report:JSON.parse(raw)});return true;}}},androidOptimizer:true};
 const exportCase=make(env);
 await exportCase(null,true);await exportCase(null,false);
 assert.equal(reads,2);assert.equal(copied.length,1);assert.equal(saved.length,1);assert.deepEqual(errors,[]);
 assert.equal(saved[0].name,'sabadchin-optimization-case.json');
 for(const report of [copied[0],saved[0].report]){
  assert.equal(report.schema,1);assert.equal(report.reconstructed,true);assert.equal(report.proof_started_at,null);
  assert.equal(report.args[0][0].quantity,11);assert.equal(report.args[1][0].products[0].product_id,'milk');
  assert.equal(report.args[3].m,'https://www.digikalajet.com/product/diagnostic/1');assert.equal(report.args[4].m,11);
  assert.equal(report.search.incomplete,true);assert.equal(report.search.items[0].retryable,true);
  assert.ok(!JSON.stringify(report).includes('private'));
 }
 await exportCase({proofInput:[requested,[{id:'m',products:[product]}],[quote],{}, {},{}],proofStartedAt:123},true);
 assert.equal(reads,2);assert.equal(copied[1].reconstructed,false);assert.equal(copied[1].proof_started_at,123);
 console.log('PASS: reconstructed and original diagnostic export; clipboard and file paths; redaction');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
