const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sabadchin-replay-'));
try{
 const proofTime=Date.parse('2024-01-02T00:00:00Z');
 const items=[{id:'m',name:'milk',quantity:1}];
 const rows=[{id:'m',products:[{title:'milk 1 L',store_name:'a',store_id:'a',store_type:'supermarket',regular_price:100,promo_price:null}]}];
 const quotes=[{source:'digikala-visible-checkout',page_kind:'store',store_name:'a',store_id:'a',store_type:'supermarket',page_url:'https://www.digikalajet.com/search/shop',captured_at:'2024-01-01T00:00:00Z',fields:{delivery_fee:{value:50},service_fee:{value:0}},notices:[]}];
 const input=path.join(dir,'report.json');fs.writeFileSync(input,JSON.stringify({schema:1,proof_started_at:proofTime,args:[items,rows,quotes,{},{},{global_store_limit:true}]}));
 const run=spawnSync(process.execPath,[path.join(__dirname,'../../scripts/replay-optimization.cjs'),input],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);const output=JSON.parse(run.stdout);
 assert.equal(output.clock_reconstructed,true);assert.equal(output.result.best.total,150);assert.equal(output.result.best.unknown_fees,0);
 const promoRows=[{id:'m',products:[{...rows[0].products[0],promo_price:50,amazing:true,amazing_expires_at:proofTime+3600000,post_amazing_price:100,post_amazing_verified:true}]}];
 fs.writeFileSync(input,JSON.stringify({schema:1,proof_started_at:proofTime,args:[items,promoRows,quotes,{},{},{global_store_limit:true}]}));
 const promo=spawnSync(process.execPath,[path.join(__dirname,'../../scripts/replay-optimization.cjs'),input],{encoding:'utf8'});
 assert.equal(promo.status,0,promo.stderr);assert.equal(JSON.parse(promo.stdout).result.best.total,100);
 fs.writeFileSync(input,JSON.stringify({schema:1,args:[items,rows,quotes,{},{},{global_store_limit:true}]}));
 const old=spawnSync(process.execPath,[path.join(__dirname,'../../scripts/replay-optimization.cjs'),input],{encoding:'utf8'});
 assert.equal(old.status,0,old.stderr);const oldOutput=JSON.parse(old.stdout);assert.equal(oldOutput.clock_reconstructed,false);assert.ok(oldOutput.result.best.unknown_fees);
 console.log('PASS: replay uses captured proof time for expired checkout quotes; legacy reports declare missing clock');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
