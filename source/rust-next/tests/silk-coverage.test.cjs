'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const file=path.resolve(__dirname,'../Dove/js/presets.js'),win={};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{window:win});
function stage(h){
 for(const layer of [h.A,h.B]){
  layer.stretch=100;layer.source.mainSource.hasAlpha=false;layer.timeRemapEnabled=true;layer.source.frameDuration=1/30;
  const tr=layer.property('ADBE Transform Group'),p=layer.property('ADBE Time Remapping');
  for(const [name,value] of [['ADBE Anchor Point',[960,540]],['ADBE Position',[960,540]],['ADBE Scale',[100,100]],['ADBE Rotate Z',0]])tr.property(name).setValue(value);
  p.canSetExpression=true;p.setValueAtTime(0,0);p.setValueAtTime(4,3.4);p.valueAtTime=t=>.85*t;
 }
}
function host(id='similar',time=2,extra={}){
 const e=edit();stage(e);if(typeof extra==='function'){extra(e);extra={}}e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 req.picture='sequence';
 const ready=ok(e.dispatch('prepare',req));e.flushFrames();
 const job=ready.data.job;e.panelStills(job,{depth:false});
 ok(e.dispatch('build',{job:job.id,compId:req.compId,params:req.params,preset:req.preset,data:require('./smooth-fixture.cjs').forCapture(e,job)}));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),patch=(params,expected=read().sig)=>call('update',{params,expectSig:expected});
 const apply=(params)=>ok(patch(params));
 return {e,item,meta,layer,read,patch,apply};
}


function post(h){
 const a=h.item('output').layer('Dove · 后期');
 return a.property('ADBE Effect Parade').children;
}
function guard(h){return post(h).find(v=>v.name==='Dove Preserve Coverage')}
const opacity=h=>h.item('output').layer('Dove · 后期').property('ADBE Transform Group').property('ADBE Opacity');

for(const preset of ['smart','bright','pip','flash','mist','portal','leak','matchleak','liquid','rgb','burn','silhouette','slices','match']){
 test('verified analysis keeps its inputs and protects opaque '+preset,()=>{
   const h=host(preset);const x=h.meta(),r=h.read();
   assert.equal(x.picture,'sequence');assert.equal(r.dataState,'ready');assert.equal(x.running?.mode,'inside');assert.equal(x.solidPair,1);
   assert.equal(h.e.g.DoveLive.clipStream(h.e.c,x,h.layer().id,null,false),null);
   assert.equal(h.e.g.DoveLive.pairClips(h.e.c,x,h.layer().id,null),null);
   const ids=Object.entries(x.assets.data).map(([k,v])=>k+v).sort();assert.equal(ids.length,4);
   const f=guard(h);assert.ok(f);assert.equal(f.enabled,true);assert.equal(post(h).at(-1),f);
   assert.equal(f.property('ADBE Shift Channels-0001').value,9);
   for(const master of [0,100]){
     h.apply({master});
     assert.deepEqual(Object.entries(h.meta().assets.data).map(([k,v])=>k+v).sort(),ids);
     const value=vm.runInNewContext(opacity(h).expression,{Math,thisComp:{layer:()=>({effect:()=>()=>master})}});
     assert.equal(value,master?100:0);
   }
 });
}
for(const [why,touch] of Object.entries({
 alphaA:d=>d.A.source.mainSource.hasAlpha=true,alphaB:d=>d.B.source.mainSource.hasAlpha=true,
 unknown:d=>delete d.A.source.mainSource.hasAlpha,
 'half alpha':d=>d.A.property('ADBE Transform Group').property('ADBE Opacity').setValue(65),
 'track matte':d=>d.B.hasTrackMatte=true,
 'mask on A':d=>d.A.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),
 'motion blur':d=>d.B.motionBlur=true,
 'unrelated foreground':d=>{const z=d.c.layers.add(new d.FootageItem('Over'));z.inPoint=1.93;z.outPoint=2.06;},
 'untrusted effect':d=>d.A.property('ADBE Effect Parade').addProperty('ADBE Fill'),
 'animated expressions':d=>d.A.property('ADBE Time Remapping').expressionEnabled=true,
 'remap at missing sample':d=>{const p=d.A.property('ADBE Time Remapping');p.valueAtTime=t=>Math.abs(t-(2-2/24))<1e-5?401:t;},
}))test('silk retains native alpha for '+why,()=>{
 const h=host('pip',2,touch);assert.ok(!h.meta().solidPair);assert.ok(!guard(h));
});
test('opacity guard must not remain active after losing a full-frame source on a write',()=>{
 const h=host('pip');assert.equal(guard(h).enabled,true);h.e.B.source.mainSource.hasAlpha=true;
 const res=h.patch({winZoom:38});if(res.ok)assert.equal(guard(h).enabled,false);else assert.ok(['NEEDS_REFRESH','STALE','TARGET_CHANGED'].includes(res.code),res.code);
});
test('first release of the coverage guard does not affect a direct single shot',()=>{
 const h=host('flash',1.1);assert.ok(!h.meta().solidPair);assert.ok(!guard(h));
});

test('opaque input never overrides the alpha of a proxy or stale source',()=>{
 for(const change of [d=>d.B.source.useProxy=true,d=>d.A.source.mainSource.hasAlpha=undefined,d=>d.A.source.mainSource.hasAlpha=0,d=>d.A.source.duration=0]){
    let h=host('edges',2,change);assert.ok(!h.meta().solidPair);assert.ok(!guard(h));
 }
});
test('legacy transition with no marker acquires no channel effect on a regular edit',()=>{
 const h=host('edges',2,d=>d.A.source.mainSource.hasAlpha=true);assert.equal(h.meta().solidPair,undefined);h.e.A.source.mainSource.hasAlpha=false;
 h.apply({edgeGlow:67});assert.ok(!guard(h));
});
test('renaming a private coverage step is detected without replacing the artist edit',()=>{
 const h=host('edges'),f=guard(h);f.name='edited elsewhere';
 const before=h.layer().comment,err=h.patch({edgeGlow:32});
 assert.equal(err.ok,false);assert.equal(err.code,'NEEDS_REFRESH');assert.equal(h.layer().comment,before);assert.equal(f.name,'edited elsewhere');
});
test('a manually edited channel source is not overwritten',()=>{
 const h=host('pip'),f=guard(h);f.property('ADBE Shift Channels-0001').setValue(1);
 const before=h.layer().comment,err=h.patch({winZoom:36});assert.equal(err.ok,false);assert.equal(err.code,'NEEDS_REFRESH');
 assert.equal(h.layer().comment,before);assert.equal(f.property('ADBE Shift Channels-0001').value,1);
});
