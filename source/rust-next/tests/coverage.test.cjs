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
 ok(e.card(req));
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
for(const card of ['edges','pip','match','burn','bright','portal'])test(card+' on two verified opaque time-remapped clips protects alpha at the last stage',()=>{
 const h=host(card),f=guard(h);assert.ok(f);assert.equal(h.meta().solidPair,1);
 assert.equal(f.matchName,'ADBE Shift Channels');
 assert.equal(post(h).at(-1),f);assert.equal(f.property('ADBE Shift Channels-0001').value,9);
 assert.ok(!f.children.some(x=>/000[2-4]$/.test(x.matchName)),'RGB stays at AE defaults');
 assert.match(opacity(h).expression,/effect\("M"\)/);
 for(const master of [0,27,100]){
   h.apply({master});assert.equal(guard(h)?.enabled,true);assert.equal(post(h).filter(x=>x.name===f.name).length,1);
   const v=vm.runInNewContext(opacity(h).expression,{Math,thisComp:{layer:()=>({effect:()=>()=>master})}});
   assert.equal(v,master>0?100:0);
 }
});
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
}))test('coverage stays native for '+why,()=>{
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


function remappedBoundary(mode){
 return host('edges',2,d=>{
  const l=d.B,r=l.property('ADBE Time Remapping'),t0=l.inPoint,fd=d.c.frameDuration;
  l.source.duration=3.03636970303637;const end=l.source.duration;
  r.keyTime=i=>i===1?t0+(mode==='no-boundary-key'?fd/2:0):t0+8*fd;
  r.keyValue=i=>i===1?(mode==='no-key-value'?NaN:end-(mode==='different-key'?fd:0)):.25;
  r.valueAtTime=t=>{
   const f=(t-t0)/fd;
   if(mode==='interior')return Math.abs(f-1)<.00001?end:end-.5-f*.15;
   if(mode==='held'&&f<.65)return end;
   if(mode==='overshot'&&f<.001)return end+.000003;
   if(mode==='poisoned'&&Math.abs(f-.5)<.001)return NaN;
   if(mode==='reverse-held'&&f>.74&&f<1.1)return end;
   return end-f*.28;
  };
 });
}
test('AE reverse shot starts exactly on the source duration at the cut',()=>{
 const h=remappedBoundary('reverse');assert.ok(guard(h));assert.equal(guard(h).enabled,true);
});
for(const mode of ['held','no-boundary-key','different-key','interior','overshot','poisoned','reverse-held']){
 test('an ambiguous duration sample cannot enable coverage: '+mode,()=>{
  const h=remappedBoundary(mode);assert.ok(!guard(h));
 });
}


test('the input fingerprint rejects a corrupt key even before the coverage test',()=>{
 assert.throws(()=>remappedBoundary('no-key-value'),e=>e.code==='ERR_ASSERTION'&&/时间重映射有变化/.test(e.message));
});

function wrapped(d,change=()=>{}){
 for(const x of [d.A,d.B]){
  const source=x.source,pre=new d.CompItem('one neutral layer',1920,1080,1,8,d.c.frameRate);
  const l=pre.layers.add(source),tr=l.property('ADBE Transform Group');
  l.inPoint=0;l.startTime=0;l.outPoint=8;source.frameDuration=pre.frameDuration;
  for(const [k,v] of [['ADBE Anchor Point',[960,540]],['ADBE Position',[960,540]],['ADBE Scale',[100,100]],['ADBE Rotate Z',0],['ADBE Opacity',100]])tr.property(k).setValue(v);
  l.stretch=100;l.timeRemapEnabled=false;
  x.source=pre;x.startTime=0;x.timeRemapEnabled=false;
  if(x===d.B)change(pre,l,source);
 }
}
test('a nested 1:1 opaque movie remains continuous and coverage-safe',()=>{
 const h=host('pip',2,d=>wrapped(d));
 assert.ok(guard(h));assert.equal(h.meta().solidPair,1);assert.ok(h.meta().running);
});
for(const [tag,touch] of Object.entries({
 'transparent input':(p,l,s)=>s.mainSource.hasAlpha=true,
 'unproven alpha':(p,l,s)=>delete s.mainSource.hasAlpha,
 'motion blur inside':(p,l)=>l.motionBlur=true,
 'proxy inside':(p,l,s)=>s.useProxy=true,
 'too short':(p,l)=>l.outPoint=4,
 'extra visible media':(p,l,s)=>p.layers.add(s),
 'time offset':(p,l)=>l.startTime=.25,
 'rate change':(p,l,s)=>s.frameDuration=1/30,
 'edge hole':(p,l)=>l.property('ADBE Transform Group').property('ADBE Position').setValue([959.99,540]),
 'animated alpha':(p,l)=>l.property('ADBE Transform Group').property('ADBE Opacity').setValueAtTime(0,50),
 'mask':(p,l)=>l.property('ADBE Mask Parade').addProperty('ADBE Mask Atom')
}))test('nested coverage rejects '+tag,()=>{
 const h=host('pip',2,d=>wrapped(d,touch));assert.ok(!guard(h));assert.ok(!h.meta().solidPair);
});


for(const nested of [false,true])for(const depth of [8,16,32]){
 test('opaque plates '+(nested?'nested':'direct')+' '+depth+' bpc preserve intentional cutout transparency only',()=>{
  const {init,make}=require('../inventory/motion-harness.cjs');
  for(const id of ['roto-cutout','roto-bg-blur']){
   const e=init();stage(e);if(nested)wrapped(e);e.context.app.project.bitsPerChannel=depth;
   const trial=make(e,id);assert.ok(trial.result.ok,trial.result.error);
   const layer=trial.layer,meta=()=>e.g.DoveBridge.metadata(layer);
   assert.equal(meta().preset,id);
   const output=e.project.itemByID(meta().assets.output);
   const gate=()=>output.layer('Dove · 后期').property('ADBE Effect Parade').children.find(v=>v.name==='Dove Preserve Coverage');
   const testGraph=()=>{
    if(id==='roto-cutout'){
     assert.ok(!gate(),'a forced opaque post effect fills the removed background');
     assert.equal(meta().solidPair,undefined);
     const effect=output._layers.find(l=>l.source&&l.source.id===trial.fx.id);
     assert.ok(effect);assert.equal(effect.blendingMode,e.context.BlendingMode.SILHOUETE_ALPHA);
    }else{
     assert.equal(meta().solidPair,1);assert.ok(gate().enabled);
    }
   };
   testGraph();
   for(const master of [0,23,100]){
    const reply=e.dispatch('update',{compId:e.c.id,targetId:layer.id,params:{master}});
    assert.ok(reply.ok,reply.error);testGraph();
   }
  }
 });
}
