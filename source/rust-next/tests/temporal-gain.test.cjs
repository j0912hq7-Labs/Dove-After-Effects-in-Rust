'use strict';
// Verify the actual writer and edits in the local AE fixture.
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
function opacity(d,m,value,peak) {
 const code=item(d,m.assets.output).layer(FX).property('ADBE Transform Group').property('ADBE Opacity').expression;
 const knob={valueOf:()=>value,valueAtTime:t=>{assert.ok(Math.abs(t-(m.envelope?.plan?.peak??m.cut))<1e-6);return peak;}};
 return require('node:vm').runInNewContext(code,{Math,thisComp:{layer:()=>({effect:()=>()=>knob})}});
}
function mounted(type){
 const d=cleanClips(fixture()),r=card(d,type);assert.ok(r.ok,r.error);
 const id=r.data.targetId;return {d,id,m:meta(d,id)};
}
for(const shot of ['timeslice','datamosh']){
 test(shot+' bounds different-side samples by the chosen maximum',()=>{
   const {d,id,m}=mounted(shot);
   assert.equal(opacity(d,m,1,1),1);assert.equal(opacity(d,m,.1,1),1);
   assert.equal(opacity(d,m,0,100),0);assert.equal(opacity(d,m,5,100),100);
   assert.equal(opacity(d,m,15,5),15);assert.equal(opacity(d,m,201,150),100);
   assert.equal(m.adapter.temporalGain,1);
   const u=update(d,id,{[shot==='timeslice'?'count':'rate']:5});assert.ok(u.ok,u.error);
   assert.equal(opacity(d,meta(d,id),2,5),5);
 });
 test(shot+' a new temporal instance retains bounded opacity after refresh',()=>{
   const {d,id}=mounted(shot);let q=d.refresh(id,d.c.id);assert.ok(q.ok,q.error);
   const m=meta(d,q.data.targetId);assert.equal(m.adapter.temporalGain,1);assert.equal(opacity(d,m,25,43),43);
 });
 test(shot+' a legacy continuous job keeps its old mapping after refresh',()=>{
   const {d,id,m}=mounted(shot);delete m.adapter.temporalGain;d.g.DoveBridge.save(layerOf(d,id),m);
   const q=d.refresh(id,d.c.id);assert.ok(q.ok,q.error);
   const m2=meta(d,q.data.targetId);assert.ok(!m2.adapter.temporalGain);assert.equal(opacity(d,m2,1,1),100);
 });
}
for(const type of ['whip','zoom','pixelstretch','lumasplit','weather','fracture'])test(type+' retains its continuous amplitude',()=>{
 const {d,id,m}=mounted(type);assert.ok(!m.adapter.temporalGain);assert.equal(opacity(d,m,1,1),100);assert.equal(opacity(d,m,0,100),0);
});

for(const shot of ['timeslice','datamosh']){
 for(const disabled of [false,true])test(shot+' respects '+(disabled?'disabled':'custom')+' FX opacity through two updates',()=>{
  const {d,id,m}=mounted(shot);
  const fx=item(d,m.assets.output).layer(FX);
  const alpha=fx.property('ADBE Transform Group').property('ADBE Opacity');
  if(disabled)alpha.expressionEnabled=false;
  else alpha.expression='35+Math.cos(time);';
  const keep=alpha.expression;
  const next=update(d,id,{[shot==='timeslice'?'count':'rate']:6});
  assert.ok(next.ok,next.error);
  const again=update(d,id,{[shot==='timeslice'?'count':'rate']:4});
  assert.ok(again.ok,again.error);
  const current=meta(d,id);
  const prop=item(d,current.assets.output).layer(FX).property('ADBE Transform Group').property('ADBE Opacity');
  assert.equal(prop.expression,keep);
  if(disabled)assert.equal(prop.expressionEnabled,false);
 });
}
