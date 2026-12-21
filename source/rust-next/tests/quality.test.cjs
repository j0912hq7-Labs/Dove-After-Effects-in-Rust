'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const file=path.resolve(__dirname,'../Dove/js/presets.js'),win={};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{window:win});
function host(id='similar',time=2,extra={}){
 const e=edit();e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 ok(e.card(req));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const update=patch=>ok(e.dispatch('update',{targetId:layer().id,compId:e.c.id,params:{...meta().params,...patch}}));
 const range=()=>{
  const lv=item('map').layer('Dove · 塑形').property('ADBE Effect Parade').property('Dove 拉伸');
  return [6,7].map(k=>lv.property('ADBE Easy Levels2-000'+k).value);
 };
 const check=(lo,hi)=>{const r=range();assert.ok(Math.abs(lo-r[0])<1e-7&&Math.abs(hi-r[1])<1e-7,'expected endpoints '+[lo,hi]+' vs '+r);};
 const refresh=()=>ok(e.refresh(layer().id,e.c.id));
 const changeTo=k=>{const c=win.DovePresets.find(k);return ok(e.card({...req,stack:false,frames:null,params:c.params,preset:{id:c.id,name:c.name}}));};
 return {e,check,update,item,meta,layer,range,refresh,changeTo};
}
test('single guide maps similarity strength to output contrast without changing the default shape',()=>{
 const h=host();assert.equal(h.meta().similarityControl,1);h.check(0,1);
 for(const v of [14,86,0,25,100,0,100]) {
  h.update({mapSimilar:v});const lo=(100-v)/200;h.check(lo,1-lo);
  assert.equal(h.meta().params.mapSimilar,v);
  assert.equal(h.item('map').layer('Dove · similar').enabled,true);
  const luma=h.item('map').layer('Dove · luma');assert.ok(!luma||!luma.enabled);
 }
});
test('additional guide restores relative weighting and switching it off restores contrast',()=>{
 const h=host();h.update({mapSimilar:14});h.check(.43,.57);
 h.update({mapLuma:86});h.check(0,1);
 const op=k=>h.item('map').layer('Dove · '+k).property('ADBE Transform Group').property('ADBE Opacity').value;
 assert.ok(Math.abs(op('luma')-86)<1e-6);assert.ok(Math.abs(op('similar')-14)<1e-6);
 h.update({mapLuma:0});h.check(.43,.57);
 h.update({mapLuma:100,mapSimilar:0});h.check(0,1);
});
test('refresh preserves signed-up controls without silently upgrading a legacy instance',()=>{
 const h=host();h.update({mapSimilar:14});h.refresh();h.check(.43,.57);
 const o=host();const m=o.meta();delete m.similarityControl;o.e.g.DoveBridge.save(o.layer(),m);
 o.update({mapSimilar:14});o.check(0,1);assert.equal(o.meta().similarityControl,undefined);
 o.refresh();assert.notEqual(o.meta().similarityControl,1);
});
test('changing a card cannot leave a compressed level range on other presets',()=>{
 const h=host();h.update({mapSimilar:14});h.changeTo('bright');h.check(0,1);
 assert.notEqual(h.meta().similarityControl,1);
 h.changeTo('similar');h.update({mapSimilar:14});h.check(.43,.57);
});
test('screen and additive looks keep the same editable host and all unrelated properties',()=>{
 const h=host('flash',1,{directLight:true,picture:'stills'});
 assert.ok(h.meta().directLight);
 const uid=h.meta().uid, flash=()=>h.item('output').layer('Dove · 闪白');
 const id=h.layer().id;assert.equal(flash().blendingMode,'ADD');
 h.update({master:43,peak:48,lightColor:[.6,.92,1,1]});
 const p=h.meta().params;
 for(const enabled of [true,true,false,true,false]){
  h.update(win.DovePresets.flashLook(enabled));
  assert.equal(h.layer().id,id);assert.equal(h.meta().uid,uid);
  assert.equal(flash().blendingMode,enabled?'SCREEN':'ADD');
  assert.equal(h.item('output').numLayers,4);
  assert.equal(!!h.meta().screenFlash,enabled);
  const now=h.meta().params;
  assert.equal(now.highlightSafe,+enabled);assert.equal(now.flash,enabled?90:55);
  assert.equal(now.bloom,enabled?0:30);
  for(let k of Object.keys(p))if(!['flash','bloom','highlightSafe'].includes(k))assert.equal(JSON.stringify(now[k]),JSON.stringify(p[k]),k);
 }
});
test('an old hand-edited blend mode is preserved until protection is explicitly enabled',()=>{
 const h=host('flash',1);
 const l=h.item('output').layer('Dove · 闪白');l.blendingMode='LIGHTEN';
 const m=h.meta();delete m.params.highlightSafe;h.e.g.DoveBridge.save(h.layer(),m);
 h.update({master:82});assert.equal(l.blendingMode,'LIGHTEN');assert.equal(h.meta().params.highlightSafe,0);
 h.update(win.DovePresets.flashLook(true));assert.equal(l.blendingMode,'SCREEN');
 h.update(win.DovePresets.flashLook(false));assert.equal(l.blendingMode,'ADD');
});
test('a cancelled write after a blend change restores the former operator',()=>{
 const h=host('flash',1);
 const l=h.item('output').layer('Dove · 闪白'),src=l.source.mainSource;
 const old=h.layer().comment, rgb=src.color;
 Object.defineProperty(src,'color',{get:()=>rgb,set:()=>{throw Error('test rejection')},configurable:true});
 const r=h.e.dispatch('update',{targetId:h.layer().id,compId:h.e.c.id,params:{...h.meta().params,...win.DovePresets.flashLook(true),lightColor:[.18,.2,.3,1]}});
 assert.equal(r.ok,false);assert.equal(l.blendingMode,'ADD');assert.equal(h.layer().comment,old);
});
test('refresh keeps protection and a replacement does not inherit it',()=>{
 const h=host('flash',1);
 h.update(win.DovePresets.flashLook(true));h.refresh();assert.equal(h.meta().params.highlightSafe,1);
 assert.equal(h.item('output').layer('Dove · 闪白').blendingMode,'SCREEN');
 h.changeTo('rgb');assert.equal(h.meta().params.highlightSafe,0);assert.notEqual(h.meta().screenFlash,1);
 assert.equal(h.item('output').layer('Dove · 闪白').blendingMode,'ADD');
});
test('new color mattes remove selected colours. They must not restore a nonexistent key',()=>{
 const h=host('color');
 const key=()=>h.item('map').layer('Dove · color').property('ADBE Effect Parade');
 const mode=()=>key().property('Dove 先行颜色').property('ADBE Linear Color Key2-0007').value;
 assert.equal(h.meta().keyColorVersion,1);assert.equal(mode(),1);
 assert.equal(key().property('Dove 反相').enabled,false);
 h.update({colorRange:14});assert.ok(Math.abs(key().property('Dove 先行颜色').property('ADBE Linear Color Key2-0005').value-8.4)<.0001);
 h.refresh();assert.equal(mode(),1);assert.equal(h.meta().keyColorVersion,1);
});
test('a legacy instance does not change operation on load or a refresh',()=>{
 const h=host('color');
 const m=h.meta();delete m.keyColorVersion;h.e.g.DoveBridge.save(h.layer(),m);
 const key=()=>h.item('map').layer('Dove · color').property('ADBE Effect Parade');
 const mode=()=>key().property('Dove 先行颜色').property('ADBE Linear Color Key2-0007');
 mode().setValue(2);key().property('Dove 反相').enabled=true;
 h.update({softness:29});assert.equal(mode().value,2);
 h.refresh();assert.equal(mode().value,2);assert.equal(key().property('Dove 反相').enabled,true);
});
test('a cropped analysis edge remains available separately and never steals a real cut',()=>{
 const T=require('../Dove/js/timing-plan.js');
 const candidate=time=>({time,confidence:.95,attack:.01,decay:.1});
 const record={timeOrigin:3,duration:4,version:1,candidates:[3,3.003,3.020,3.11,6.965,6.98,6.999].map(candidate)};
 const before=JSON.stringify(record),plan={trimmedStart:true,trimmedEnd:true};
 const f=T.forWindow(record,plan);
 assert.deepEqual(f.candidates.map(x=>x.time),[3.02,3.11,6.965]);
 assert.deepEqual(f.edgeCandidates.map(x=>x.time),[3,3.003,6.98,6.999]);
 assert.equal(T.forWindow(record,{}),record);
 assert.equal(JSON.stringify(record),before);
 const prefs={enabled:true,offsetFrames:0,lengthMode:'manual',frames:12};
 const ctx={frameDuration:1/60,firstFrame:0,lastFrame:800,cut:3};
 assert.equal(T.resolve(ctx,record,prefs).peak,3);
 assert.equal(T.resolve({...ctx,...plan},record,prefs).peak,181/60);
 const empty=T.resolve({...ctx,...plan},{...record,candidates:[candidate(3.001)]},prefs);
 assert.equal(empty.synced,false);assert.equal(empty.peak,3);
});

// Reproduce the CEP path (panel.js drops frames as soon as a beat has supplied the window).
function atBeat(delta,id='flash',selection=[],patch={}){
 const e=edit(),fd=e.c.frameDuration,at=2+delta*fd,preset=win.DovePresets.find(id),T=require('../Dove/js/timing-plan.js');
 e.c.time=at;e.select(...selection.map(k=>e[k]));
 const beat=T.resolve({frameDuration:fd,firstFrame:0,lastFrame:191,cut:at},{version:1,candidates:[{time:at,confidence:.95,attack:.01,decay:.12}]},{enabled:true,offsetFrames:0,lengthMode:'manual',frames:12});
 assert.equal(beat.synced,true);
 const out=e.card({compId:e.c.id,atCti:true,pair:!!preset.pair,expect:{time:at},scope:selection.length?'layer':'full',params:{...preset.params,shakeOn:0},preset:{id,name:preset.name},beat:{...beat,...patch}});
 const layer=e.transitions()[0];
 return {e,out,fd,at,beat,m:layer?e.g.DoveBridge.metadata(layer):null};
}
test('a beat window excludes distant edits, including a start boundary, on either side',()=>{
 for(const delta of [7,9,6,-7,-6]){
  const {e,m,at,out,beat,fd}=atBeat(delta);
  assert.equal(out.ok,true,delta+' '+out.error);assert.equal(m.aId,null);
  assert.equal(m.bId,(delta>0?e.B:e.A).id);assert.equal(m.params.durationFrames,12);
  assert.equal(Math.round(m.peak/fd),Math.round(at/fd));assert.equal(Math.round(m.cut/fd),Math.round(at/fd));
  assert.deepEqual(Array.from(m.window).map(t=>Math.round(t/fd)),[beat.t0,beat.t1].map(t=>Math.round(t/fd)));
 }
});
test('an in-window edit still binds A and B at the real cut while the beat holds the peak',()=>{
 for(const delta of [0,1,-1,5,-4]){
  const {e,m,at,out,fd}=atBeat(delta,'bright');
  assert.equal(out.ok,true,out.error);assert.equal(m.aId,e.A.id);assert.equal(m.bId,e.B.id);
  assert.equal(Math.round(m.peak/fd),Math.round(at/fd));assert.equal(m.cut,2);
 }
});
test('never guess a second shot or replace an explicit pair to satisfy a beat',()=>{
 const one=atBeat(7,'flash',['B']);assert.equal(one.out.ok,true,one.out.error);
 assert.equal(one.m.bId,one.e.B.id);assert.equal(one.m.aId,null);
 for(const sel of [[],['B']]){
  const {out,m}=atBeat(7,'bright',sel);assert.equal(out.code,'PAIR_NEEDS_CUT');assert.equal(m,null);
 }
 const {out,m}=atBeat(7,'flash',['A','B']);assert.equal(out.code,'TIMING_CONFLICT');assert.equal(m,null);
});
test('bad beat peaks are still rejected before any write',()=>{
 // A single shot ending at the last sample cannot supply the full window.
 const short=atBeat(-5);assert.equal(short.out.code,'TIMING_CONFLICT');assert.equal(short.m,null);
 const {out,m}=atBeat(0,'flash',[],{peak:0});assert.equal(out.code,'TIMING_CONFLICT');assert.equal(m,null);
});
function reflectedSides(h){
 const layer=id=>h.item('output').layer(id+' · 定格'),expression=id=>layer(id).property('ADBE Transform Group').property('ADBE Opacity').expression;
 return {layer,expression,blend:()=>[layer('A').blendingMode,layer('B').blendingMode]};
}
test('reflection has independent light before and after the cut, preserving timing, colour and custom curves',()=>{
 const h=host('bright'),fx=reflectedSides(h),uid=h.meta().uid,pid=h.layer().id;
 h.update({master:43,lightColor:[.5,.86,1,1],levelsLow:21,peak:51,curve:[[0,0],[.35,.15],[.8,.95],[1,1]]});
 const prev=h.meta().params;
 h.update(win.DovePresets.brightLook(prev,false,true));
 assert.deepEqual(fx.blend(),['SCREEN','SCREEN']);
 assert.equal(h.meta().screenSides,1);assert.equal(h.meta().params.edgeGlow,28);
 for(const k of ['master','curve','peak','durationFrames','levelsLow','lightColor','shakeOn'])
  assert.equal(JSON.stringify(h.meta().params[k]),JSON.stringify(prev[k]),k);
 for(const [a,b] of [[0,65],[100,0],[13,95],[42,28]]){
  h.update({outLight:a,inLight:b});
  const oa=fx.expression('A'),ob=fx.expression('B');
  for(const [x,z] of [[oa,a],[ob,b]]){
   assert.match(x,/Math.max/);assert.match(x,/M/);
   assert.equal(Number(x.slice(x.lastIndexOf('*')+1,-1)),z/100);
  }
 }
 h.update(win.DovePresets.brightLook(h.meta().params,true));
 assert.deepEqual(fx.blend(),['NORMAL','NORMAL']);assert.equal(h.meta().screenSides,undefined);
 assert.equal(h.meta().uid,uid);assert.equal(h.layer().id,pid);
 assert.equal(fx.expression('A'),fx.expression('B'));
});
test('reflection survives refresh and cannot leak to the next card',()=>{
 const h=host('bright'),fx=reflectedSides(h);
 h.update(win.DovePresets.brightLook(h.meta().params,false,true));h.update({inLight:56,outLight:11,master:0});h.refresh();
 assert.equal(h.meta().params.master,0);assert.deepEqual(fx.blend(),['SCREEN','SCREEN']);
 assert.equal(h.meta().params.inLight,56);assert.equal(h.meta().params.outLight,11);
 h.changeTo('similar');assert.deepEqual(fx.blend(),['NORMAL','NORMAL']);
 assert.equal(h.meta().params.reflection,0);
});
test('a custom second blend aborts reflection and rolls back both generated sides',()=>{
 const h=host('bright'),fx=reflectedSides(h);fx.layer('B').blendingMode='MULTIPLY';h.update({master:31});
 const old=h.layer().comment,oa=fx.expression('A');
 const r=h.e.dispatch('update',{targetId:h.layer().id,compId:h.e.c.id,params:{...h.meta().params,...win.DovePresets.brightLook(h.meta().params,false,true)}});
 assert.equal(r.ok,false);assert.equal(r.code,'CUSTOM_BLEND');
 assert.deepEqual(fx.blend(),['NORMAL','MULTIPLY']);assert.equal(h.layer().comment,old);assert.equal(fx.expression('A'),oa);
});
test('never silently grow a three-frame request or truncate an infeasible duration',()=>{
 const e=edit();e.c.time=2;
 const p=win.DovePresets.find('flash');
 const a={compId:e.c.id,atCti:true,params:p.params,preset:{id:p.id,name:p.name}},count=e.c.numLayers;
 for(const frames of [3,3.9,0,121,12.5,'12']){
  for(const method of ['prepare','stack','rotoCapture']){
   const fail=e.dispatch(method,{...a,frames});assert.equal(fail.code,'TIMING_INVALID',method+' '+frames+' '+fail.error);
   assert.equal(e.c.numLayers,count);assert.deepEqual(e.transitions(),[]);
  }
 }
 for(const frames of [4,5])assert.equal(e.dispatch('rotoCapture',{...a,frames}).code,'TIMING_INVALID');
 const first=e.card({...a,frames:4});assert.equal(first.ok,true,first.error);
 const l=e.transitions()[0],before=l.comment;
 assert.equal(e.card({...a,frames:3}).code,'TIMING_INVALID');assert.equal(l.comment,before);
});
