'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {rig}=require('./lens-host.cjs');function fixture(smooth=false,change=()=>{},bits=32){return rig('gradientwipe',smooth,{rgb:0,lensCA:0,blur:0,wriggle:0,flow:0,glow:0,bloom:0,mapSubject:0,match:0,flash:0},{adapter:'gradientwipe',before:e=>{
 for(const n of ['../js/heritage.js','heritage.jsx','stack.jsx','adapter33.jsx','host.jsx'])e.load(n);e.project.bitsPerChannel=bits;
 for(const l of e.c._layers){
  const t=l.property('ADBE Transform Group');l.source.frameDuration=e.c.frameDuration;
  for(const [key,v] of [['Anchor Point',[960,540]],['Position',[960,540]],['Scale',[100,100]],['Rotate Z',0],['Opacity',75]])t.property('ADBE '+key).setValue(v);
 }
 change(e,e.c.layer(1),e.c.layer(2));
}});}
const sides=['A · 定格','B · 定格','B · 剪影','B · 开窗'];
const comp=(h,id)=>h.e.project.itemByID(id);
const fxLayers=(h)=>['a','b'].map(side=>comp(h,h.meta().adapter.assets[side]).layer(1));
const readTime=(l,time)=>vm.runInNewContext(l.property('ADBE Time Remapping').expression,{time});
for(const smooth of [false,true])test('32 bpc gradient uses native signed colour and retains '+(smooth?'the original sequence clock':'canonical still holds'),()=>{
 const h=fixture(smooth),m=h.meta(),r=m.gradientColor;
 a.equal(m.adapter.gradientVersion,1);
 a.ok(r,'missing native plate');a.equal(r.version,1);a.equal(r.fixed,true);a.equal(m.running,null);
 a.equal(m.stills.last-m.stills.first+1,smooth?12:2);
 a.equal(m.picture,smooth?'sequence':'stills');a.ok(!m.rawSequence);
 const strip=comp(h,r.nativeColor);a.equal(strip.numLayers,3);a.equal(strip.preserveNestedFrameRate,true);
 a.ok(m.assets.extra.includes(strip.id));a.equal(strip.layer(3).source.id,smooth?m.assets.seq:m.assets.stillA);
 a.equal(strip.layer(3).enabled,false);a.equal(strip.layer(3).audioEnabled,false);
 for(const [source,slot] of [[m.aId,2],[m.bId,1]]){
  const l=strip.layer(slot),raw=h.e.c._layers.find(z=>z.id===source);
  a.equal(l.source.id,raw.source.id);a.notEqual(l.id,raw.id);a.equal(l.audioEnabled,false);
  a.ok(Math.abs(l.startTime+r.first-raw.startTime)<1e-7);a.equal(l.property('ADBE Transform Group').property('ADBE Opacity').value,75);
 }
 const nodes=[...sides.map(n=>h.out().layer(n)),...fxLayers(h)];
 for(const l of nodes){
  a.equal(l.source.id,strip.id);a.ok(l.timeRemapEnabled);a.equal(l.audioEnabled,false);
  a.ok(!h.e.g.DoveBridge.tools.named(l,'Dove 还原亮度'));
 }
 const fd=h.e.c.frameDuration;
 for(let i=0;i<nodes.length;i++)for(let f=42;f<=53;f++){
  const expected=i===0||i===4?(i<4||!smooth?47:Math.min(f,47)):(i<4||!smooth?48:Math.max(f,48));
  a.equal(Math.floor((readTime(nodes[i],f*fd)+r.first)/fd),expected);
 }
 for(const patch of [{master:1},{master:0},{master:100},{guideMode:1},{guideMode:2},{wipeAngle:85}]){
  h.apply(patch);a.equal(h.read().state,'ready');a.equal(h.meta().gradientColor.nativeColor,strip.id);
  for(const l of fxLayers(h))a.equal(l.source.id,strip.id);
 }
 const removed=h.e.dispatch('remove',{targetId:h.layer().id,compId:h.e.c.id,expectSig:h.read().sig});
 a.ok(removed.ok,removed.error);a.ok(!comp(h,strip.id));
 for(const l of [h.e.A,h.e.B]){a.ok(comp(h,l.source.id));a.ok(h.e.c._layers.includes(l));}
});
test('8/16-bit material, proxies, effects, animation and overlapping sources do not switch colours',()=>{
 for(const depth of [8,16])for(const smooth of [true,false]){
  const h=fixture(smooth,()=>{},depth);
  a.equal(h.meta().gradientColor,undefined);a.equal(h.meta().adapter.gradientColor,undefined);
  a.equal(h.read().state,'ready');
 }
 for(const change of [
  (e,l)=>l.source.useProxy=true,(e,l)=>l.source.frameDuration=.04,
  (e,l)=>l.property('ADBE Effect Parade').addProperty('ADBE Tint'),
  (e,l)=>l.property('ADBE Transform Group').property('ADBE Opacity').expression='value;',
  (e,l)=>l.property('ADBE Transform Group').property('ADBE Position').setValue([940,540]),
  (e,l)=>l.property('ADBE Transform Group').property('ADBE Opacity').setValueAtTime(2,75),
  e=>e.c.layer(3).inPoint=1.8,
  e=>{e.g.DoveHeritage.guideDefs=null;e.load('adapter33.jsx');e.load('host.jsx');}
 ]){
  let calls=0;
  const h=fixture(false,(e,l,b)=>{change(e,l,b);for(const z of [l,b])z.copyToComp=()=>{calls++;throw Error('unsafe copy');};});
  a.equal(calls,0);a.equal(h.meta().gradientColor,undefined);a.equal(h.meta().adapter.gradientColor,undefined);
  a.equal(h.read().state,'ready');a.equal(fxLayers(h)[0].source.id,h.meta().assets.stillA);
  a.ok(h.prop(sides[0],'还原亮度').enabled);
 }
});
test('edits to colour inputs are blocked before patching master or the guide',()=>{
 for(const damage of [
  (h,strip)=>strip.layer(1).comment='手改', (h,strip)=>strip.layer(1).audioEnabled=true,
  (h,strip)=>strip.layer(2).locked=true,(h,strip)=>strip.layer(3).enabled=true,
  (h,strip)=>strip.layer(2).property('ADBE Effect Parade').addProperty('ADBE Tint'),
  (h,strip)=>strip.layer(1).outPoint-=.005, (h,strip)=>strip.preserveNestedFrameRate=false,
  (h,strip)=>strip.useProxy=true, (h,strip)=>strip.layer(1).moveToEnd(),
  (h,strip)=>strip.layer(2).property('ADBE Transform Group').property('ADBE Scale').setValue([101,100]),
  h=>fxLayers(h)[0].property('ADBE Time Remapping').expressionEnabled=false,
  h=>fxLayers(h)[1].property('ADBE Time Remapping').expression='time+.1;',
  h=>fxLayers(h)[1].property('ADBE Time Remapping').setValueAtTime(.5,.123),
  h=>fxLayers(h)[1].audioEnabled=true,h=>fxLayers(h)[0].comment='user',
  h=>h.out().layer(sides[1]).property('ADBE Time Remapping').expression='value;',
  h=>h.out().layer(sides[0]).replaceSource(comp(h,h.meta().assets.stillA)),
  h=>h.out().layer(sides[2]).audioEnabled=true
 ]){
  const h=fixture(false),m=h.meta(),strip=comp(h,m.gradientColor.nativeColor);
  damage(h,strip);
  const saved=h.layer().comment;
  for(const patch of [{master:14},{wipeAngle:50}]){
   const ans=h.send(patch);
   a.equal(ans.ok,false,damage.toString());a.match(ans.code,/OWNERSHIP_CONFLICT|FRAMES_MISSING|NEEDS_REFRESH/);
   a.equal(h.layer().comment,saved);a.equal(h.meta().params.master,100);
  }
 }
});
test('saved normal instance and source clocks survive reconnect',()=>{
 const h=fixture(false),color=h.meta().gradientColor,verified=h.meta().adapter.gradientColor.graph;
 h.e.reconnect();h.apply({master:25});a.equal(h.read().state,'ready');
 a.equal(h.meta().gradientColor.nativeColor,color.nativeColor);a.equal(h.meta().adapter.gradientColor.graph,verified);
});
test('changed source colour comp cannot create a partially published transition',()=>{
 let failed=0;
 a.throws(()=>fixture(false,(e,a,b)=>{
  const copy=b.copyToComp;
  b.copyToComp=function(dest){failed++;copy.call(this,dest);dest.layer(1).locked=true;};
 }),/REMAP_COPY|原生浮点/);
 a.equal(failed,1);
});
