'use strict';
// Replay only the observed read order in a single local process. No UI or actual host.
// There is no attempt to evict OS caches or to represent this as cold native timing.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),vm=require('node:vm');
const {monitorEventLoopDelay}=require('node:perf_hooks'),d=require('./studio-assets.cjs'),ov=require('./studio-overlay.cjs');
function stats(rows){
 const times=rows.map(r=>r.diskSHA).sort((a,b)=>a-b);
 const p=q=>times[Math.max(0,Math.ceil(times.length*q)-1)];
 return {count:times.length,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1),over5:rows.filter(r=>r.diskSHA>5).map(r=>r.id)};
}
async function run(input,label){
 a.equal(process.env.UV_THREADPOOL_SIZE,'1','set UV_THREADPOOL_SIZE=1 for serialized replay');
 a.match(input,/^gallery-ig\d+$/);a.match(label,/^read-[a-z0-9-]{1,18}$/);
 const home=path.dirname(d.base),prior=path.join(d.child(home,[input]),'integrity.json');d.regular(prior);
 const rec=d.read(prior),{trace,status,traceHash}=ov.getImport('ae501',rec.tag);
 a(rec.completed&&rec.op==='loops'&&rec.origin==='Dove'&&rec.traceHash===traceHash);
 const file=path.resolve(__dirname,'../Dove/js/card-reader.cjs');d.regular(file);const src=fs.readFileSync(file);
 a.equal(rec.reader,d.sha(src));const box={Buffer,require,module:{exports:{}},__dirname:path.join(status.folder,'review','js')};
 vm.runInNewContext(src.toString('utf8'),box,{filename:file,timeout:500});
 const reader=box.module.exports,known=new Map(trace.cards.map(c=>[c.id,c]));
 const out={input,tag:rec.tag,scope:'Windows local Node, warmed OS cache, serial. Includes file validation, read and SHA-256. No CEP, no raster time.',
  reader:rec.reader,requests:d.sha(fs.readFileSync(prior)),traceHash,baseline:stats(rec.requests),started:new Date().toISOString(),trials:[]};
 for(let round=0;round<3;round++){
  const delay=monitorEventLoopDelay({resolution:1});delay.enable();const start=performance.now(),results=[];
  for(const r of rec.requests){
   const c=known.get(r.id);a(c&&r.verified&&Number.isFinite(r.diskSHA));
   const t=performance.now(),data=await reader.read(c.id,c.sha256);
   results.push({id:c.id,diskSHA:performance.now()-t});
   a.equal(data.length,c.bytes);
  }
  delay.disable();out.trials.push({ms:performance.now()-start,loopMax:delay.max/1e6,summary:stats(results),results});
 }
 out.end=new Date().toISOString();d.save(path.join(d.child(home,['atlas-review']),label+'.json'),out);
 console.log(out.trials.map(t=>t.summary));
}
module.exports={stats};
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{console.error(e.stack);process.exitCode=1;});
