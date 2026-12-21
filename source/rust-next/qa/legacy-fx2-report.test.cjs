'use strict';
const {auditChain}=require('./legacy-fx2-report.cjs');
const A=require('node:assert/strict'),test=require('node:test'),crypto=require('node:crypto');
function seed(){
 const ops=['create','check','prepare','waitShot','build'],events=[],reqs=[];
 for(let i=0;i<5;i++){
  const op=ops[i],token='test'+i,p={instance:null,i,op},at=s=>new Date(100000+i*1000+s).toISOString();
  reqs.push(p);events.push({type:'start',token,at:at(0),op,detail:{record:'0000'+(i+1)+'-'+op,
   request:crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex')}});
  events.push({type:i===4?'unknown':'ack',token,ok:i!==4,at:at(200)});
 }
 return {events,reqs};
}
test('offline journal preserves unknown outcome without sending any operation',()=>{
 const {events,reqs}=seed();A.deepEqual(auditChain(events,reqs).map(x=>x.status),['ack','ack','ack','ack','unknown']);
});
test('reject substitution, injected parameters, forged acknowledgement, token mismatch and ordering errors',()=>{
 for(const mutate of [
  x=>x.events[9].type='ack',x=>x.events[5].ok=false,x=>x.reqs[4].finishExposure=1,x=>x.events[3].token='wrong',
  x=>x.events.push(x.events[9]),x=>x.events[6].at=x.events[1].at,x=>x.events[6].op='update',x=>x.events[4].detail.request='stale']){
  const data=seed();mutate(data);A.throws(()=>auditChain(data.events,data.reqs));
 }
});
