'use strict';
// 3.3 S5, after review r1 (reports/S5-review-runtime-r1.md F1–F8; S5-review-patch-tests-r1.md §3's surviving mutants): what
// tests/new-effects-adapter33 did not pin — each case a mutant that survived or a defect the reviewers reproduced. The same fixture:
// the real host, live engine, adapter and the three writers over tests/ae-mock.cjs through tests/host-harness.cjs; the panel through
// tests/cep-harness.cjs. No AE process.
const test = require('node:test'), assert = require('node:assert/strict');
const {edit} = require('./host-harness.cjs');
const PARAMS = {whip:{shift:60, angle:0}, zoom:{zoom:50}, cardflip:{turn:180}, timeslice:{count:8, frames:3, axis:0}, datamosh:{count:8, frames:3, seed:7, rate:3, axis:0},
  lumasplit:{distance:45, angle:0, threshold:50, softness:15}, pixelstretch:{centerX:50, centerY:50, axis:0, band:3, stretch:60}, gradientwipe:{guideMode:0, wipeAngle:0, softness:12},
  cells:{seed:7, radius:35}, fracture:{count:24, shift:35, seed:7}, weather:{size:60, shift:35, angle:0, seed:7}};
const PAIR = {cardflip:1, gradientwipe:1, cells:1};
const FX = '德芙 · 特效';
function fixture(bpc, time) {
  const d = edit();
  for (const f of ['../js/particle-layout32.js', 'native-extra33.jsx', 'native-style32.jsx', 'native-particles.jsx', 'adapter33.jsx']) d.load(f);
  d.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};   // the card flip's camera
  if (bpc) d.project.bitsPerChannel = bpc;
  d.select(); d.c.time = time === undefined ? 2 : time;
  return d;
}
function card(d, type, extra = {}) {
  const req = {compId:d.c.id, atCti:true, frames:12, scope:'full', stack:true, preset:{id:type, name:type}, params:Object.assign({}, PARAMS[type] || {}), pair:!!PAIR[type], adapter:type, ...extra};
  const p = d.dispatch('prepare', req); if (!p.ok) return p;
  d.flushFrames(); d.panelStills(p.data.data.job, {depth:false});
  return d.dispatch('build', {job:p.data.data.job.id, compId:d.c.id, params:req.params, preset:req.preset, adapter:req.adapter, data:require('./smooth-fixture.cjs').forCapture(d,p.data.data.job)});
}
const layerOf = (d, id) => d.c._layers.find(l => l.id === id);
const meta = (d, id) => d.g.DoveBridge.metadata(layerOf(d, id));
const item = (d, id) => d.project.itemByID(id);
const named = (comp, name) => { for (let i = 1; i <= comp.numLayers; i++) if (comp.layer(i).name === name) return comp.layer(i); return null; };
const effectNamed = (l, name) => { for (const p of l.property('ADBE Effect Parade').children || []) if (p.name === name) return p; return null; };
const fxLayers = out => { const r = []; for (let i = 1; i <= out.numLayers; i++) if (out.layer(i).name === FX) r.push(out.layer(i)); return r; };
const proxyExpr = (d, m) => String(effectNamed(named(item(d, m.adapter.assets.fx), 'Dove Control'), 'E').property(1).expression);
const solids = d => d.items.filter(i => i instanceof d.FootageItem && i.mainSource instanceof d.SolidSource).length;
const update = (d, id, params) => d.dispatch('update', {targetId:id, compId:d.c.id, params});
const read = (d, id) => d.dispatch('read', {targetId:id, compId:d.c.id});
function cleanClips(d,remap=true) {
 for(const shot of [d.A,d.B]){
  const g=shot.property('ADBE Transform Group');
  for(const [k,v] of Object.entries({'ADBE Anchor Point':[960,540],'ADBE Position':[960,540],'ADBE Scale':[100,100],'ADBE Rotate Z':0,'ADBE Opacity':100}))g.property(k).setValue(v);
  shot.source.mainSource.hasAlpha=false;shot.source.frameDuration=1/24;shot.hasAudio=true;
  if(remap){
   shot.timeRemapEnabled=true;const q=shot.property('ADBE Time Remapping');q.canSetExpression=true;
   q.setValueAtTime(shot.inPoint,1);q.setValueAtTime(shot.outPoint,4);q.valueAtTime=t=>1+(t-shot.inPoint)*1.5;
  }
 }
 return d;
}
function coverAlpha(d,m,v){
 const prop=item(d,m.assets.output).layer(FX).property('ADBE Transform Group').property('ADBE Opacity');
 assert.match(String(prop.expression),/effect\("M"\)/);
 return require('node:vm').runInNewContext(prop.expression,{Math,thisComp:{layer:()=>({effect:()=>()=>v})}});
}
function unwrap(d,m,which){
 const src=item(d,m.adapter.assets[which.toLowerCase()]);
 const wrappers=m.adapter.assets.owned.map(z=>item(d,z)).filter(x=>x&&x.numLayers===1&&x.layer(1).source?.id===src.id);
 assert.equal(wrappers.length,1,which);return wrappers[0].layer(1);
}
const timing=l=>l.property('ADBE Time Remapping').expression;
for(const kind of Object.keys(PAIR)){
 test(kind+' new motion pair keeps opposite moving within the correct trim and muted',()=>{
  const d=cleanClips(fixture()),before=d.items.length,r=card(d,kind);assert.ok(r.ok,r.error);assert.equal(r.data.adapter.input,'pairClips');
  const id=r.data.targetId,m=meta(d,id);assert.equal(m.adapter.stream.kind,'pairClips');
  assert.equal(coverAlpha(d,m,0),0);assert.equal(coverAlpha(d,m,31),31);assert.equal(coverAlpha(d,m,100),100);
  const memo=[];
  for(const key of ['A','B']){
    const x=item(d,m.adapter.assets[key.toLowerCase()]);assert.equal(x.numLayers,1);const input=x.layer(1),o=d[key];
    assert.equal(input.source.id,o.source.id);assert.equal(input.timeRemapEnabled,true);
    assert.deepEqual([input.inPoint,input.outPoint,input.startTime],[o.inPoint,o.outPoint,o.startTime]);
    assert.equal(input.audioEnabled,false);assert.ok(o.audioEnabled);
    const w=unwrap(d,m,key);assert.equal(w.audioEnabled,false);assert.equal(w.timeRemapEnabled,true);memo.push(timing(w));
    const frames=Array.from({length:12},(_,i)=>require('vm').runInNewContext(timing(w),{time:m.window[0]+i*d.c.frameDuration,Math}));
    assert.equal(new Set(frames).size,12);assert.ok(frames.every((t,i)=>t>=o.inPoint-1e-6&&t<o.outPoint&&(!i||t>frames[i-1])));
    const onCut=frames.slice(4,8);assert.ok(frameMin(onCut)>=o.inPoint-1e-6&&Math.max(...onCut)<o.outPoint);
  }
  function frameMin(f){return Math.min(...f)}
  const s=update(d,id,{durationFrames:16});assert.ok(s.ok,s.error);const w=meta(d,id);
  assert.deepEqual([w.adapter.assets.a,w.adapter.assets.b],[m.adapter.assets.a,m.adapter.assets.b]);
  for(const [i,k] of ['A','B'].entries())assert.notEqual(timing(unwrap(d,w,k)),memo[i]);
  const pre=layerOf(d,id).comment,reply=update(d,id,{durationFrames:4});assert.equal(reply.ok,false);assert.equal(layerOf(d,id).comment,pre);
  const rm=d.dispatch('remove',{targetId:id, compId:d.c.id});assert.ok(rm.ok,rm.error);
  assert.equal(d.transitions().length,0);assert.equal(d.items.length,before);
 });
 test(kind+' keeps paired sequence frames in enhanced mode',()=>{
  const d=cleanClips(fixture()),r=card(d,kind,{picture:'sequence'});assert.ok(r.ok,r.error);
  assert.equal(r.data.adapter.input,'sequence');assert.ok(!meta(d,r.data.targetId).adapter.stream);
 });
 for(const [label,modify] of Object.entries({proxy:d=>d.A.source.useProxy=true,alpha:d=>d.B.source.mainSource.hasAlpha=true,
  expression:d=>d.A.property('ADBE Time Remapping').expressionEnabled=true,hidden:d=>d.A.source.mainSource.hasAlpha=undefined,
  crop:d=>d.B.property('ADBE Mask Parade').addProperty('ADBE Mask Atom')
 }))test(kind+' with '+label+' cannot silently take a pair shortcut',()=>{
  const d=cleanClips(fixture());modify(d);const r=card(d,kind);assert.ok(r.ok,r.error);assert.equal(r.data.adapter.input,'held');assert.ok(!meta(d,r.data.targetId).adapter.stream);
 });
}
test('the second source may fail without leaving partial input comps',()=>{
 const d=cleanClips(fixture());const n=d.items.length;d.B.copyToComp=()=>{throw Error('simulated failure on B')};
 const r=card(d,'cardflip');assert.equal(r.ok,false);assert.match(r.error,/simulated failure on B/);assert.equal(d.items.length,n);assert.equal(d.transitions().length,0);
});


for(const key of Object.keys(PAIR)){
 for(const live of [false,true])test(key+' keeps its initial paired input strategy upon refresh: '+live,()=>{
  const d=cleanClips(fixture());if(!live)delete d.B.source.mainSource.hasAlpha;
  const r=card(d,key);assert.ok(r.ok,r.error);assert.equal(r.data.adapter.input,live?'pairClips':'held');
  d.B.source.mainSource.hasAlpha=false;
  const refreshed=d.refresh(r.data.targetId,d.c.id);
  assert.ok(refreshed.ok,refreshed.error);assert.equal(refreshed.data.adapter.input,r.data.adapter.input);
 });
}
test('injected failure while drawing the second clock wrapper leaves the source intact',()=>{
 const d=cleanClips(fixture()),start=d.items.length;const create=d.g.DoveBridge.tools.newComp;
 const snapshot=()=>d.c._layers.map(x=>[x.id,x.source?.id,x.inPoint,x.outPoint,x.enabled,x.audioEnabled,x.comment]);
 const before=snapshot();
 d.g.DoveBridge.tools.newComp=function(parent,c,name){
  if(/_Clock_B$/.test(name))throw Error('clock B failed');
  return create.apply(this,arguments);
 };
 const r=card(d,'gradientwipe');assert.equal(r.ok,false);assert.match(r.error,/clock B failed/);
 assert.equal(d.items.length,start);assert.equal(d.transitions().length,0);assert.deepEqual(snapshot(),before);
});
