'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const d=require('./studio-rig-drift.cjs'),q=require('./studio-rig-review.cjs');
const split=['reserve','addHost','hostLabel','hostOrder','hostInputs','hostBlend','hostSolo','place'];
test('place is the same interval on legacy and split traces; never compare just the last split',()=>{
 const old=d.stages([['ready',770],['lightRig',1000],['place',2400],['final',2700]]);
 const updated=[['ready',770],['lightRig',1000],...split.map((name,i)=>[name,1000+(i+1)*175]),['final',2700]];
 const next=d.stages(updated);a.equal(old.placement,1400);a.equal(next.placement,old.placement);
 a.equal(next.values.place,175);a.equal(next.values.addHost,175);
 a.throws(()=>d.stages(updated.filter(x=>x[0]!=='reserve')));
 a.throws(()=>d.stages([...updated,['place',2750]]));
 a.throws(()=>d.stages([['lightRig',300],['place',200],['final',350]]));
});
test('corrupt build receipt, wrong owner, time or window cannot masquerade as another sample',()=>{
 const ev={layer:{id:47,uid:'future',idx:1},job:'future',expected:{f:12},buildMs:200};
 const scene={info:{id:44}},reply={ok:true,observed:200,pending:0,computing:0,tickets:[{action:'build',query:false,frame:12,
  hostMs:[['lightRig',50],['place',110],['reply',180]],rustMs:.1}],result:{targetId:47,instanceUid:'future',compId:44,
  preset:'flash',params:{flash:55,durationFrames:12,master:100}}};
 a.equal(d.checkBuild({reply,ms:210},ev,scene).placement,60);
 for(const v of [{observed:201},{tickets:[]},{tickets:reply.tickets.concat(reply.tickets)},{err:'lost'},{pending:1}])
  a.throws(()=>d.checkBuild({reply:{...reply,...v}},ev,scene));
 for(const patch of [{targetId:46},{compId:45},{instanceUid:'stale'},{params:{flash:55,durationFrames:4,master:100}}])
  a.throws(()=>d.checkBuild({reply:{...reply,result:{...reply.result,...patch}}},ev,scene));
});
test('median slope resists a stall and does not report p99 at n=30',()=>{
 const z=Array.from({length:30},(_,i)=>i*100+400);z[7]+=2500;
 const r=d.trend(z);a.equal(r.msPerStep,100);a.equal(r.p99,null);a.equal(r.delta,2500);
});
test('fixture identity includes project generation, world state, selection, source and file hash',()=>{
 const before={session:'first',epoch:'first.1',main:'fixture.aep',count:47,dirty:false,byteLength:123,selection:[45],resolution:[18,18],
  bpc:8,linear:false,disabled:false,time:2,sha:'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f',
  layers:'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2'};
 const after={...before,epoch:'first.3'},doc={...after,file:before.main,id:2,rendering:false};
 q.verifyReturned(before,after,doc);
 for(const patch of [{dirty:true},{count:46},{session:'wrong'},{epoch:before.epoch},{disabled:true},
   {selection:[]},{resolution:[1,1]},{sha:'stale'},{layers:'wrong'},{time:2.02}]){
  a.throws(()=>q.verifyReturned(before,{...after,...patch},doc));
 }
 a.throws(()=>q.verifyReturned(before,after,{...doc,rendering:true}));
});
