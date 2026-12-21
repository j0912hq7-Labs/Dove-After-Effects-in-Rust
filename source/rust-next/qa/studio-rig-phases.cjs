'use strict';
// Offline. Re-check the click, receipts and pixel proof before deriving any durations.
// node qa/studio-rig-phases.cjs ecb82ae2 sl01 [--record=sl01]
const {fs,path,A,child,read,write,sha,current}=require('./legacy-plan.cjs');
const {verify}=require('./studio-rig-pairs.cjs');
const r=n=>Math.round(1000*n)/1000,finite=n=>Number.isFinite(n)&&n>=0;
const sum=items=>items.reduce((n,t)=>n+t,0);
function hostSpan(v){
 A(v&&v.action&&finite(v.totalMs)&&finite(v.rustMs)&&v.totalMs>=v.rustMs);
 A(Array.isArray(v.hostMs)&&v.hostMs.length);
 let start=0;const phases=[];
 for(const [k,end]of v.hostMs){
  A(typeof k==='string'&&k.length&&finite(end)&&end>=start,'invalid host cumulative clock');
  phases.push({name:k,start:r(start),ms:r(end-start)});start=end;
 }
 A.equal(phases.at(-1).name,'reply');
 // Host ticks use whole milliseconds, CEP ticks use a sub-millisecond clock.
 A(start+v.rustMs<=v.totalMs+3,'host timing exceeds receipt');
 return {name:v.action,ms:r(v.totalMs),rust:r(v.rustMs),totalHost:r(start),
  residual:r(v.totalMs-start-v.rustMs),phases};
}
function workerSpan(v){
 A(finite(v.ms)&&Array.isArray(v.stages));
 const z=v.stages,phases=[];
 for(let i=-1;i<z.length;i++){
  const a=i===-1?0:z[i].startMs,b=i+1<z.length?z[i+1].startMs:v.ms;
  A(finite(a)&&finite(b)&&b>=a,'invalid worker stage');
  let name=i===-1?'beforeProgress':z[i].stage;
  A(typeof name==='string'&&name.length);if(name==='load'&&z[i+1])name+='-'+z[i+1].stage;
  phases.push({name,start:r(a),ms:r(b-a)});
 }
 return {kind:v.kind,ms:r(v.ms),reused:v.reused,models:v.models||null,phases};
}
function analyze(log){
 const m=log.marks[0].mark,p=log.proof;
 A(m.trusted&&!m.hidden&&finite(m.applied)&&m.applied<=m.editable);
 const receipts=p.tickets.map(hostSpan),worker=p.worker.stats.map(workerSpan);
 const actions=receipts.map(x=>x.name);A.deepEqual(actions,['beforeFrames','prepare','build','previewPeak']);
 A.deepEqual(worker.map(t=>t.kind),['stills','sequence']);
 const [before,prep,build,proof]=receipts;
 const pre=before.ms+prep.ms,totalWorker=sum(worker.map(t=>t.ms)),totalToApply=pre+totalWorker+build.ms;
 const window=m.workers.filter(x=>x[1]===p.worker.workerPid);
 let workerObserver=null;
 if(window.length>1&&window.some(x=>x[2]===true)){
  const first=window.find(x=>x[2]===true),last=window.at(-1);
  if(!last[2]&&last[0]>first[0]&&last[0]<m.applied){
   workerObserver={activeFirst:r(first[0]),inactiveAfter:r(last[0]),busySpan:r(last[0]-first[0]),
    beforeUnallocated:r(first[0]-pre),busyUnallocated:r(last[0]-first[0]-totalWorker),
    afterUnallocated:r(m.applied-last[0]-build.ms)};
  }
 }
 A(m.applied+3>=totalToApply);const rest=r(m.applied-totalToApply);
 const proofTail={unlock:r(m.editable-m.applied),loadAfterApply:r(m.load-m.applied),decode:r(m.decode-m.load),
  settled:r(m.ready-m.decode),firstMatchAfterSettled:log.marks[0].screen.ok?r(log.marks[0].screen.upper-m.ready):null,
  previewReceipt:proof.ms};
 A(proofTail.loadAfterApply>=0&&proofTail.decode>=0&&proofTail.settled>=0);
 const top=[...build.phases].sort((a,b)=>b.ms-a.ms).slice(0,10);
 return {applied:r(m.applied),editable:r(m.editable),budget:{beforeAndPrepare:r(pre),totalWorker:r(totalWorker),
  build:build.ms,remaining:rest},buildPercent:r(100*build.ms/m.applied),top,firstThree:r(sum(top.slice(0,3).map(x=>x.ms))),
  receipts,worker,workerObserver,proofTail,notes:[
   'Host phases are adjacent differences of the cumulative ExtendScript receipt. Residual includes queues and RPC overhead.',
   'Worker-progress times are the spans between reported stages. They do not isolate model load, inference, or disk work.',
   'Sampled busy boundaries are approximate. Before-unallocated includes waiting for AE frame writes. It is not a pure render timer.',
   'Proof tail follows applied. Unlock and preview receipt may overlap this interval. Screen is an upper bound for the observed compositor result.'
  ]};
}

function restoration(content,label,log){
 A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^sl[a-z0-9]{2,10}$/);
 const ref='history/'+content+'/branch-st-'+label+'-';
 const dirs=[child(current,'ae501')];
 if(process.env.DOVE_LAB)dirs.push(child(process.env.DOVE_LAB,'ae501/pending'));
 const ids=['intent','receipt','openIntent','restored'];
 for(const dir of dirs){
  const files=ids.map(name=>child(dir,ref+name+'.json'));
  if(!files.every(fs.existsSync))continue;
  const [a,b,c,d]=files.map(read);
  A(Date.parse(log.end)<=a.at&&a.at<=b.at&&b.at<=c.at&&c.at<=d.at,'out-of-order restore receipts');
  A.equal(log.clean.z.epoch,a.info.epoch);A.equal(log.clean.z.active,2);A.equal(a.info.active,2);
  A(log.clean.z.dirty&&a.info.dirty&&!a.info.rendering&&!b.res.dirty&&!d.after.dirty);
  A.equal(a.before,log.begin.rootSHA);A.equal(a.before,d.signed);
  A.equal(a.originalSha,log.begin.baseSHA);A.equal(c.originalSha,a.originalSha);A.equal(d.sha,a.originalSha);
  A.equal(a.base,c.base);A.equal(c.base,d.after.base);A.equal(a.side,c.side);A.equal(b.res.file,c.side);A.equal(b.sha,c.sha);
  A.equal(new Set([a.info.epoch,b.res.epoch,d.after.epoch]).size,3);
  A.deepEqual([d.after.active,d.after.items,d.after.layerCount],[2,85,47]);
  return {complete:true,returned:new Date(d.at).toISOString(),sha:d.sha,layers:d.signed,
   receipts:files.map(f=>sha(fs.readFileSync(f))),postEpoch:d.after.epoch,sideSHA:b.sha};
 }
 return {complete:false};
}
function review(content,label){
 const info=verify(content,label),rel='silk-clock/'+content+'/'+label+'/result.json';
 const saved=child(current,'ae501/'+rel),file=fs.existsSync(saved)?saved:child(process.env.DOVE_LAB,'ae501/pending/'+rel);
 const bytes=fs.readFileSync(file);A.equal(sha(bytes),info.resultSHA);
 const log=JSON.parse(bytes.toString('utf8')),z=analyze(log);z.post=restoration(content,label,log);
 return {content,label,card:info.card,context:info.context,input:info.inputSHA,sourceSHA:info.resultSHA,...z};
}
function cli([content,label,flag,...rest]){
 A(!rest.length);const z=review(content,label);
 console.log(z.content,z.label,z.card,z.context,z.budget,z.workerObserver,z.proofTail,z.top.slice(0,6));
 if(flag){
  A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const file=child(child(current,'studio/rig',true),'phases-'+flag.slice(9)+'.json');
  write(file,z);console.log(sha(fs.readFileSync(file)));
 }
}
module.exports={hostSpan,workerSpan,analyze,review,restoration};
if(require.main===module)cli(process.argv.slice(2));
