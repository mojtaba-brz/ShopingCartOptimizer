#!/usr/bin/env node
// Replay a downloaded diagnostic, or ordered multipart files, without retailer access.
const fs=require('node:fs');
const basket=require('../cartoptimizer/web/basket-planner.js');
function checksum(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');}
function decode(files){
 if(!files.length)throw Error('Usage: node scripts/replay-optimization.cjs report.json [part2.json ...]');
 const first=JSON.parse(files[0]);
 if(first.schema!=='sabadchin-report-part-v2'){
  if(files.length!==1||first.schema!==1)throw Error('Expected a schema 1 report or v2 parts. Legacy parts cannot be integrity checked.');
  return first;
 }
 const parts=files.map(JSON.parse);
 if(!Number.isSafeInteger(first.total)||first.total<1||parts.length!==first.total)throw Error('Missing or extra parts');
 for(let i=0;i<parts.length;i++){
  const p=parts[i];
  if(p.schema!==first.schema||p.id!==first.id||p.total!==first.total||p.length!==first.length||p.digest!==first.digest||p.part!==i+1||typeof p.payload!=='string'||checksum(p.payload)!==p.part_digest)throw Error('Part mismatch, corruption, duplication or incorrect order at '+(i+1));
 }
 const raw=parts.map(p=>p.payload).join('');
 if(raw.length!==first.length||checksum(raw)!==first.digest)throw Error('Report length or integrity mismatch');
 const report=JSON.parse(raw);if(report.schema!==1)throw Error('Unsupported report schema');return report;
}
async function main(){
 const report=decode(process.argv.slice(2).map(p=>fs.readFileSync(p,'utf8')));
 if(!Array.isArray(report.args)||report.args.length!==6||!Array.isArray(report.args[0])||!Array.isArray(report.args[1])||!Array.isArray(report.args[2]))throw Error('Invalid optimization arguments');
 // The quote freshness and promotion eligibility checks use Date.now().
 // Replaying months later against the current clock silently changes the
 // problem. Advance a virtual wall clock from the captured start, while
 // leaving the monotonic timer and normal asynchronous scheduling intact.
 const captured=report.proof_started_at,clockReconstructed=Number.isSafeInteger(captured)&&captured>0;
 const realNow=Date.now,monotonicStart=performance.now();
 if(clockReconstructed)Date.now=()=>captured+Math.floor(performance.now()-monotonicStart);
 let result;
 try{result=await basket.solve(...report.args,()=>false,()=>{},()=>{});}finally{Date.now=realNow;}
 console.log(JSON.stringify({schema:1,reconstructed:report.reconstructed===true,clock_reconstructed:clockReconstructed,elapsed_ms:Math.round(performance.now()-monotonicStart),process_peak_rss_kib:process.resourceUsage().maxRSS,search:report.search??null,result},null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={decode};
