'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{rig}=require('./lens-host.cjs');
function sample(card='match',change=()=>{},bits=32) {
 return rig(card,false,{},{before:e=>{
  e.project.bitsPerChannel=bits;
  for(let i=1;i<=e.c.numLayers;i++){
   const l=e.c.layer(i),t=l.property('ADBE Transform Group');
   l.source.frameDuration=e.c.frameDuration;
   t.property('ADBE Anchor Point').setValue([960,540]);
   t.property('ADBE Position').setValue([960,540]);
   t.property('ADBE Scale').setValue([100,100]);
   t.property('ADBE Rotate Z').setValue(0);
   t.property('ADBE Opacity').setValue(75);
  }
  change(e,e.c.layer(1),e.c.layer(2));
 }});
}
const red='A · 定格',blue=['B · 定格','B · 剪影','B · 开窗'];
test('signed colour uses original media through a local two-sided clock and a separate matte',()=>{
 for(const card of ['match','pip','slit','portal','matchleak']){
  const h=sample(card),m=h.meta(),s=m.running;
  a.equal(m.floatMatte,1);a.ok(s.nativeColor);a.notEqual(s.nativeColor,s.source);
  a.equal(s.source,m.assets.seq);a.ok(m.assets.extra.includes(s.nativeColor));
  const strip=h.e.project.itemByID(s.nativeColor);a.equal(strip.duration,s.end-s.first);
  const [b,r,data]=strip._layers;
  a.deepEqual([r.inPoint,r.outPoint,b.inPoint,b.outPoint],[0,.25,.25,.5]);
  for(const [l,id] of [[r,m.aId],[b,m.bId]]){
   const media=h.e.c._layers.find(x=>x.id===id);
   a.equal(l.source.id,media.source.id);a.equal(l.startTime+s.first,media.startTime);
   a.notEqual(l.id,media.id);a.equal(l.audioEnabled,false);
   a.equal(l.property('ADBE Transform Group').property('ADBE Opacity').value,75);
  }
  a.equal(data.source.id,s.source);a.equal(data.enabled,false);a.equal(data.audioEnabled,false);
  const left=h.out().layer(red);
  a.equal(left.trackMatteLayer.name,m.params.reveal?'Dove · 窗口 A':'Dove · 衔接遮罩 B');
  a.equal(h.prop(red,'衔接').enabled,false);
  const q=h.out().layer('Dove · 衔接遮罩 B');a.equal(h.prop(q.name,'衔接').enabled,true);
  for(const name of [red,...blue]){
   const l=h.out().layer(name);
   a.equal(l.audioEnabled,false);a.equal(l.source.id,strip.id);a.ok(l.timeRemapEnabled);
   a.equal(l.property('ADBE Time Remapping').expression,m.sideClock[name===red?0:1]);
   a.ok(!h.e.g.DoveBridge.tools.named(l,'Dove 还原亮度'));
  }
  for(const master of [1,0,50,100]){
   h.apply({master});a.equal(h.read().state,'ready');a.equal(h.meta().params.master,master);
   a.equal(h.prop(red,'衔接').enabled,false);
  }
  const inputs=h.e.c._layers.filter(l=>l.id===m.aId||l.id===m.bId);
  const removed=h.e.dispatch('remove',{targetId:h.layer().id,compId:h.e.c.id,expectSig:h.read().sig});
  a.ok(removed.ok);a.ok(!h.e.project.itemByID(strip.id));a.ok(!h.e.project.itemByID(s.source));
  for(const shot of inputs){a.ok(h.e.project.itemByID(shot.source.id));a.ok(h.e.c._layers.includes(shot));}
 }
});
test('an unsupported timeline never passes through a native colour copy',()=>{
 for(const patch of [
  (_,l)=>l.source.useProxy=true,(_,l)=>l.source.frameDuration=.04,(e,l)=>l.parent=e.c.layer(4),
  (_,l)=>l.property('ADBE Effect Parade').addProperty('ADBE Tint'),
  (_,l)=>{const p=l.property('ADBE Transform Group').property('ADBE Opacity');p.expression='value;';p.expressionEnabled=false;},
  (_,l)=>l.property('ADBE Transform Group').property('ADBE Anchor Point').setValue([971,540]),
  e=>e.c.layer(3).inPoint=1.7
 ]){
  let n=0;
  const h=sample('match',(e,l,b)=>{
   patch(e,l,b);
   for(const layer of [l,b])layer.copyToComp=()=>{n++;throw Error('tried to copy an ineligible source');};
  });
  a.equal(h.meta().running.nativeColor,undefined);a.equal(n,0);
  a.equal(h.out().layer(red).source.id,h.meta().assets.seq);
  a.ok(h.prop(red,'还原亮度').enabled);a.equal(h.read().state,'ready');
 }
 for(const depth of [8,16]){
  const h=sample('match',()=>{},depth);
  a.equal(h.meta().floatMatte,undefined);a.equal(h.meta().running.nativeColor,undefined);
  a.ok(h.prop(red,'衔接').enabled);
 }
});
test('reject changed colour plate or a re-enabled wipe, preserve the edit',()=>{
 for(const damage of [
  (_,s)=>s.layer(3).enabled=true,(_,s)=>s.layer(1).audioEnabled=true,
  (_,s)=>s.layer(1).outPoint=.3,(_,s)=>s.layer(2).comment='user',
  (_,s)=>s.layer(2).property('ADBE Effect Parade').addProperty('ADBE Tint'),
  h=>h.prop(red,'衔接').enabled=true,h=>h.out().layer(red).removeTrackMatte()
 ]){
  const h=sample('match'),s=h.e.project.itemByID(h.meta().running.nativeColor);
  damage(h,s);
  const before=h.layer().comment,ans=h.send({master:15});
  a.equal(ans.ok,false);a.match(ans.code,/FRAMES_MISSING|OWNERSHIP_CONFLICT/);
  a.equal(h.layer().comment,before);a.equal(h.meta().params.master,100);
 }
});
