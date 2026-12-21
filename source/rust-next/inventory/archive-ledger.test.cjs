'use strict';
// Only read frozen ledgers. No host, browser, temporary files or agents.
// Counterexamples mutate private copies of metadata, never saved evidence.
const {test}=require('node:test'),a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs');
const archive=require('./archive-ledger.cjs'),freeze=require('./freeze-ledger.cjs'),policy=require('./catalog-policy.cjs');
const {out,root,read}=require('./legacy-data.cjs');
const json=name=>JSON.parse(read(p.resolve(root,name)));
test('拍摄内容号、热载、批次、导入标签必须同属这次减项',()=>{
 const input=['bba07add','hot-39','ch04','cocoa4'];
 freeze.captureIdentity(...input);
 for(const [n,bad] of ['e95fd1da','hot-34','ch01','cocoa1'].entries()){
  const args=[...input];args[n]=bad;a.throws(()=>freeze.captureIdentity(...args),/mismatched capture/);
 }
 for(const bad of ['bba07add','../bf3735c0','__proto__','constructor'])a.throws(()=>archive.replay(bad),/unknown archived/);
});
for(const [release,pin] of Object.entries(archive.known)){
 const old=p.join(out,'冻结-'+release,'迁移台账.json');
 test(release+' 只读回放 124 张，逐帧对照独立摘要，禁止混入 121 项',{skip:!fs.existsSync(old)},()=>{
  const data=json(old),e=data.edition,args=[release,e.tag,e.pack,e.digest,e.asset];
  a.equal(e.source,pin.source);a.equal(e.asset,pin.asset);a.equal(e.tag,pin.tag);
  a.throws(()=>freeze.run(...args,'build'),/historical releases are read-only/);
  a.throws(()=>freeze.run(release,e.tag,e.pack,e.digest,'cocoa4','verify'),/historical capture arguments/);
  const r=freeze.run(...args,'verify');
  a.equal(r.readOnly,true);a.equal(r.releaseEligible,false);a.equal(r.historical,true);
  a.equal(r.ledgerTree,pin.tree);a.equal(r.audit,e.pack);a.equal(r.source,e.source);
  a.deepEqual([r.entries,r.frames,r.nativeImageFilesChecked,r.newEntries],[124,1488,0,0]);
  const trace=json(e.trace),id='pip',pick=list=>list.find(c=>c.id===id);
  const route=pick(data.routeList),shot=pick(trace.cards);
  const recorded=pick(data.current.filter(x=>x.content===e.source&&x.round==='逐帧 '+e.tag));
  const raw=pick(json(recorded.cross).cards),metric=pick(json(recorded.proof).cards);
  const imported=pick(json(p.join(p.dirname(e.trace),'origins',r.importedAudit+'.json')).cards);
  a.throws(()=>policy.checkCapture(trace.cards));a.throws(()=>policy.checkActive(data.routeList));
  const selected=trace.cards.filter(c=>!policy.retired(c.id));
  const receipts=data.current.filter(x=>!policy.retired(x.id)&&x.content===e.source&&x.round==='逐帧 '+e.tag);
  a.equal(selected.length,121);a.equal(receipts.length,121);
  a.throws(()=>policy.receipts(receipts,selected,{source:e.source,tag:e.tag,pack:e.pack,digest:e.digest,slot:trace.sources[0].slot}));
  a.throws(()=>policy.receipts(receipts,selected,{source:'bba07add',tag:'ch04',slot:'hot-39',pack:e.pack,digest:e.digest}));
  for(const change of [x=>x.uid+='?',x=>x.frames.reverse(),x=>x.frames[1].native=x.frames[3].native,x=>x.name+='?',x=>x.apply='']){
   const copy=structuredClone(imported);change(copy);
   a.throws(()=>archive.matchCard(shot,raw,copy,metric,route,recorded));
  }
 });
}
