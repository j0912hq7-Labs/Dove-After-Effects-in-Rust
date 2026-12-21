'use strict';
// In-memory virtual projects only. No AE, local evidence or installed runtime needed.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const Timing=require('../Dove/js/timing-plan.js'),{compare,setup}=require('../qa/audio-night-guard-test.cjs');
const {synthetic}=require('../qa/audio-night-window.cjs');
const base=path.resolve(__dirname,'..');
test('current source, frame, project, ticket and routing are required before timing may reach a layer',async()=>{
 const current=await compare(base);
 for(const [k,r]of Object.entries(current.prepare)){
  assert.equal(r.code,'AUDIO_TARGET_CHANGED',k);assert.ok(!r.ok&&!r.created,k);
 }
 for(const [k,r]of Object.entries(current.build)){
  assert.equal(r.code,'AUDIO_TARGET_CHANGED',k);assert.ok(!r.ok&&!r.created,k);
 }
 for(const [k,r]of Object.entries(current.valid))assert.ok(r.ok&&r.peak===r.expected&&r.created===1,k);
 for(const k of ['stale','reuse']){
  const r=current.replacement[k];assert.ok(!r.ok&&r.unchanged&&r.kept&&r.code==='AUDIO_TARGET_CHANGED',k);
 }
 assert.ok(current.replacement.healthy.ok&&current.replacement.healthy.done);
 assert.ok(current.replacement.legacyRefresh.ok&&current.replacement.legacyDirect.ok);
 assert.ok(Object.values(current.ui).every(Boolean)&&Object.values(current.delayed).every(Boolean));
});
test('CEPs reuse numeric layer IDs across projects, never a checked audio witness',()=>{
 const h=setup(base),q=h.select({lock:true});q.rust.identity.project='different-project';q.expect.projectKey='different-project';
 assert.equal(h.prepare(q).code,'AUDIO_TARGET_CHANGED');
 const next=h.select({lock:true}),p=h.prepare(next);assert.ok(p.ok&&!p.data.done,p.error);
 next.rust.identity.project='different-project';
 assert.equal(h.build(p,next).code,'AUDIO_TARGET_CHANGED');
 assert.deepEqual(h.e.transitions().map(l=>l.id),[]);
});
test('a consumed ticket cannot be presented for a second edit or silently reused with another audio source',()=>{
 const h=setup(base),q=h.select({sourceId:h.e.A.id});h.e.A.stretch=150;
 assert.equal(h.prepare(q).code,'AUDIO_TARGET_CHANGED');
 h.e.A.stretch=100;assert.equal(h.prepare(q).code,'AUDIO_TARGET_CHANGED');
 const renewed=h.select({sourceId:h.e.A.id});assert.ok(h.prepare(renewed).ok);
});
test('opposite-phase hits survive overlapping 8 s AE windows and narrow half-frame cases',()=>{
 const r=synthetic();
 assert.deepEqual([r.expected,r.missing,r.duplicate,r.extra,r.frameErrors],[216,0,0,0,0]);
 for(const q of r.series)assert.ok(Object.values(q.wholeFile).every(v=>v===0));
});
test('first sample matches rational AE clocks including rounded serialized values',()=>{
 const rates=[8000,16000,22050,24000,32000,44100,48000,88200,96000];
 for(const [n,d] of [[25,1],[24,1],[30,1],[60,1],[2997,100],[30000,1001],[24000,1001],[60000,1001]]){
  for(const sr of rates)for(let i=0;i<Math.floor(n*3600/d);i+=157){
    const t=i*d/n;assert.equal(Timing.firstSample(Number(t.toPrecision(14)),sr),Math.ceil(i*sr*d/n));
  }
 }
 assert.equal(Timing.firstSample(0,48000),0);
});
