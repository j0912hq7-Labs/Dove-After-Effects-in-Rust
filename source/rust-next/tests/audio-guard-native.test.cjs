'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const G=require('../qa/audio-guard-fixture.cjs'),{setup}=require('../qa/audio-night-guard-test.cjs');
const base=path.resolve(__dirname,'..');
function bound(){
 const h=setup(base),q=h.select(),p=h.prepare(q),b=h.build(p,q);assert.ok(b.ok,b.error);
 const l=h.e.transitions()[0],meta=h.e.g.DoveBridge.metadata(l);h.c.comment='fixture';h.e.A.locked=true;
 const item={composition:h.c.id,project:h.state.project,session:h.state.session,step:h.c.frameDuration,pointer:48,timing:meta.timing,
  uid:meta.uid,live:l.id,layers:h.c.numLayers,track:h.e.A.id,source:h.e.A.source.id,trackName:h.e.A.name,content:'offline',name:h.c.name,mark:h.c.comment};
 return {h,item,l};
}
test('scripted stale prepare is doubly protected; a healthy witness still hits the impossible selection guard',()=>{
 const host=fs.readFileSync(path.join(base,'Dove/jsx/host.jsx'),'utf8');
 assert.equal(G.verifyOrder(host).length,5);assert.throws(()=>G.verifyOrder(host.replace("shotSelection(c).join(',') !== want.selection","false")));
 for(const stale of [false,true]){
  const {h,item,l}=bound(),original=l.comment;
  const x=h.e.dispatch('audioInspect',{...G.inspection(item),rust:h.req().rust});assert.ok(x.ok,x.error);
  if(stale)assert.ok(h.e.dispatch('audioInspect',{...G.inspection(item,item.track),rust:h.req().rust}).ok);
  const q=G.preparePayload(item,x.data);
  const r=h.prepare({...q,rust:h.req().rust});assert.equal(r.ok,false);
  assert.equal(r.code,stale?'AUDIO_TARGET_CHANGED':'TARGET_MOVED',r.error);assert.equal(l.comment,original);
  assert.equal(h.e.transitions().length,1);
 }
});
test('single host function probe restores the QA-only muted track without replacing the existing layer',()=>{
 const {h,item,l}=bound(),original=l.comment;
 const {g,project:p}=h.e;g.DoveContent=item.content;g.DoveRustHost={epoch:()=>item.project};
 const expr=G.atomicBody({requireCase:''},item);
 const context={p,q:{rendering:false},qa:h.c,g};
 const r=vm.runInNewContext('(function(){'+expr+'})()',context,{timeout:5000});
 assert.equal(r.consume,'AUDIO_TARGET_CHANGED');assert.equal(r.verify,'AUDIO_TARGET_CHANGED');
 assert.ok(r.restored&&!r.mutedAvailable&&r.before===r.after&&r.before!==r.muted);
 assert.equal(l.comment,original);assert.ok(h.e.A.locked&&h.e.A.audioEnabled);
 const stale=G.atomicBody({requireCase:''},{...item,composition:h.c.id+1});
 assert.throws(()=>vm.runInNewContext('(function(){'+stale+'})()',context,{timeout:5000}),/unexpected active fixture/);
 assert.ok(h.e.A.locked&&h.e.A.audioEnabled);
});
