'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {wrap,memory,local,controls,pattern}=require('./studio-rig-read-review.cjs');
const {layout}=require('./studio-rig-read.cjs');
const {hostSpan,workerSpan}=require('./studio-rig-phases.cjs');
const MB=1024*1024,owner={sig:'test'};
function host(id,targeted,slow=false){
 const us=targeted?[['entered',10],['lookup',500],['bridge',slow?107000:7000],['identity',1000],['envelope',500],['end',990]]:[['entered',10],['end',990]];
 const wall=us.reduce((q,v)=>q+v[1]/1000,0);
 return {id,targeted,us,wall,before:[1234*MB,32*MB],after:[1235*MB,32*MB]};
}
function trial(){
 const events={},inner={rows:[],restored:true,fault:null,expired:false};let serial=0,clock=0;
 for(const job of layout()){
  const rows=[];let next=0;
  for(let i=0;i<job.n;i++){
   const live=job.mode==='bound'||job.mode==='pair'&&(i===0||i%4===0||i%4===3);
   const id='req'+(++serial),slow=live&&++next%7===0,entry=host(id,live,slow);
   if(job.timed)inner.rows.push(entry);
   const ms=entry.wall+2.5;
   rows.push({i,live,attempts:1,ms,before:[40*MB,76*MB,1200*MB],after:[39*MB,76*MB,1200*MB],
    sig:live?owner.sig:null,request:clock,prior:clock-.125,end:clock+ms,
    status:{count:1,open:0},ticket:{id,serial,rust:.05,total:ms-.5,code:'',query:false}});
   clock+=ms+job.gap;
  }
  events[job.key]={job,rows};
 }
 inner.rows.splice(12,0,host('background',false));
 return {events,inner};
}
test('active requests are joined by the actual transport id, unscheduled reads remain separate',()=>{
 const {events,inner}=trial(),z=controls(events,inner,owner);
 a.equal(z.issued,232);a.equal(z.instrumented,152);a.equal(z.additional.length,1);
 for(const name of ['dense','paced']){
  const r=z.data.find(g=>g.name===name).targeted;
  a.equal(r.slow.length,6);a.deepEqual(r.spacing.map(x=>x[0]),[7,7,7,7,7]);
  a.equal(r.pattern.conditional.bridge.difference,100);a.equal(r.pattern.measurements.browserUsed.rise32,0);
  a.equal(r.fields.outside.median,2.5);a.equal(r.phases.bridge.median,7);
  a.deepEqual(r.snapshots.scriptCache,[32*MB]);
  a.equal(r.snapshots.browserUsed.crossing32,0);
 }
});
test('no double issue, missing ids, retries, missing phases, mismatched signatures, clock inversion, or unverified restore',()=>{
 const {events,inner}=trial();
 for(const change of [
  (e,i)=>i.rows.pop(),(e,i)=>i.rows.push(i.rows[0]),(e,i)=>i.restored=false,(e,i)=>i.expired=true,
  (e,i)=>i.fault='overlap',(e,i)=>i.rows[0].us.splice(2,1),(e,i)=>i.rows[0].wall=200,
  e=>e.dense.rows[1].ticket.id=e.dense.rows[0].ticket.id,e=>e.dense.rows[0].ticket.query=true,
  e=>e.watched.rows[1].attempts=2,e=>e.watched.rows[0].sig='stale',e=>e.return.rows[0].request=-1
 ]){
  const s=structuredClone({events,inner});change(s.events,s.inner);
  a.throws(()=>controls(s.events,s.inner,owner),String(change));
 }
});
test('cache setting, crossing 32 MiB and a 32 MiB drop are different observations',()=>{
 const z=memory([{a:31*MB,b:32*MB,ms:9},{a:33*MB,b:29*MB,ms:64},{a:65*MB,b:33*MB,ms:160},{a:null,b:13*MB,ms:17}]);
 a.equal(z.n,3);a.equal(z.crossing32,1);a.equal(z.crossing32Down,1);a.equal(z.drop32Slow,1);
 a.equal(z.dropAnySlow,2);a.equal(z.peakDrop,32*MB);a.equal(memory([]),null);
});
test('periodic growth is measured separately from a 32 MiB threshold crossing',()=>{
 const rows=[{ms:99,app:{a:99*MB,b:64*MB}},{ms:4,app:{a:64*MB,b:84*MB}},{ms:83,app:{a:98*MB,b:64*MB}}];
 const p=pattern(rows);a.equal(p.measurements.app.riseAndFall32,1);a.equal(p.measurements.app.immediateDrop32,1);
 a.equal(memory(rows.map(q=>q.app)).crossing32,0);
 rows[1].app.a=null;a.deepEqual(pattern(rows).measurements,{});
});
test('independent host loops reject missing or impossible intervals',()=>{
 const z={before:{idle:true},after:{idle:true},mode:'fresh',
  rows:Array.from({length:42},(_,i)=>[i,1000,1,1024,1024,32*MB,32*MB])};
 a.equal(local(z).group.duration.median,1);
 z.rows[9][1]=300000;a.throws(()=>local(z));
 const e=host('special',true);e.us.unshift(['lookup',0]);a.throws(()=>wrap(e));
});
test('host receipt durations are differences, worker counters are reported with progress boundaries',()=>{
 const h={action:'build',totalMs:30,rustMs:2,hostMs:[['one',10],['two',19],['reply',23]]};
 const z=hostSpan(h);a.deepEqual(z.phases.map(x=>x.ms),[10,9,4]);a.equal(z.residual,5);
 h.hostMs[1][1]=7;a.throws(()=>hostSpan(h));
 const w={kind:'sequence',ms:100,stages:[{stage:'load',startMs:15},{stage:'mask',startMs:65}]};
 a.deepEqual(workerSpan(w).phases.map(r=>r.ms),[15,50,35]);w.ms=45;a.throws(()=>workerSpan(w));
});
