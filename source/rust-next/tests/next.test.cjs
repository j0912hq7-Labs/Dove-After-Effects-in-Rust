'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const root=path.resolve(__dirname,'../Dove');
const win={};
for(const f of ['presets','camera-presets','generate'])vm.runInNewContext(fs.readFileSync(path.join(root,'js',f+'.js'),'utf8'),{window:win});
const preset=id=>win.DovePresets.find(id);
function build(id,at=1,frames=12,options={},e=edit()) {
 e.c.time=at;
 const ps=preset(id), req={compId:e.c.id,preset:{id,name:ps.name},pair:!!ps.pair,atCti:true,frames,expect:{time:at},params:{...ps.params,shakeOn:0},...options};
 const r=e.card(req); assert.equal(r.ok,true,r.error||r.code);
 const layer=e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer),out=e.project.itemByID(meta().assets.output);
 const update=patch=>{const res=e.dispatch('update',{targetId:layer.id,compId:e.c.id,params:{...meta().params,...patch}});assert.equal(res.ok,true,res.error);return res.data};
 return {e,req,layer,out,meta,update};
}
function progress(out,t){
 const control=out._layers.find(l=>l.name==='Dove Control');
 const expr=control.property('ADBE Effect Parade').property('P').property(1).expression;
 return vm.runInNewContext(expr,{time:t,Math});
}
test('classic overlay effects remain separately addressable with original controls',()=>{
 const ids=win.DovePresets.libraryPresets.map(p=>p.id);
 assert.equal(ids.length,new Set(ids).size);
 for(const id of ['fx-glow','fx-blur','fx-leak','fx-flash','fx-slices'])assert.ok(ids.includes(id),id);
 assert.equal(win.DoveCamPresets.moves.length,17);
});
test('no implicit music advance at any supported project rate',()=>{
 for(const fps of [23.976,24,25,29.97,30,50,59.94,60])assert.equal(win.DoveGenerate.defaultOffset(fps),0);
});
test('a closer reliable beat wins over a louder distant one, the cut stays fixed',()=>{
 const T=require('../Dove/js/timing-plan.js');
 const b=(time,confidence)=>({time,confidence,attack:.05,decay:.2});
 const r=T.resolve({cut:2,frameDuration:1/60,firstFrame:0,lastFrame:480},
   {version:1,candidates:[b(2.16,.99),b(2.007,.8)]},{enabled:true,offsetFrames:0,lengthMode:'manual',frames:30});
 assert.equal(r.peak,2); assert.equal(r.synced,true); assert.equal(r.cut,2);
});
test('sampled P crosses exactly halfway at the indicator even with asymmetric curve and an even window',()=>{
 for(const id of ['bright','dark','similar','flash']){
  const {meta,out}=build(id,2); assert.ok(Math.abs(progress(out,2)-.5)<1e-7,id+' '+progress(out,2));
  assert.equal(meta().envelope.plan.peak,2);
 }
});
test('single moving source never reveals a second, frozen copy, including after a live edit',()=>{
 for(const id of ['flash','leak','rgb','slices','liquid','wriggle','lens','supercar']){
  const {out,meta,update}=build(id); assert.equal(meta().aId,null);
  for(const v of [0,80]){
   update({master:v}); assert.equal(meta().params.master,v);
   for(const n of ['A · 定格','B · 定格','B · 剪影','B · 开窗']){
    assert.equal(out._layers.find(l=>l.name===n).enabled,false,id+' '+n);
   }
  }
 }
});
test('a genuine two-source wipe still uses A and B and can be re-edited',()=>{
 const {out,meta,update}=build('similar',2);assert.ok(meta().aId);
 for(const n of ['A · 定格','B · 定格'])assert.equal(out._layers.find(l=>l.name===n).enabled,true);
 update({softness:12});assert.equal(meta().params.softness,12);
});
test('a stale request cannot move to a new playhead',()=>{
 const e=edit(); e.c.time=2.25;
 const r=e.dispatch('prepare',{compId:e.c.id,atCti:true,expect:{time:2},frames:12,preset:{id:'flash',name:'flash'},params:{}});
 assert.equal(r.code,'TARGET_MOVED');assert.equal(e.transitions().length,0);
});
test('an overlay on a single shot stays at the pointer instead of snapping to a cut a second away',()=>{
 const e=edit();e.c.time=1;
 for(const fx of ['flash','leak','slices','glow','blur']){
  const r=e.dispatch('stack',{compId:e.c.id,fx,atCti:true,expect:{time:1},frames:12,params:{amount:50},scope:'full'});
  assert.ok(r.ok,r.error);assert.equal(r.data.cut,1,fx);
 }
});
test('stale overlay requests are rejected without changing the composition',()=>{
 const e=edit();e.c.time=1;
 const before=e.c.numLayers;
 for(const expect of [{time:2},{time:1,bId:-1},null]){
  const r=e.dispatch('stack',{compId:e.c.id,fx:'flash',atCti:true,expect,frames:12,scope:'full'});
  assert.equal(r.code,'TARGET_MOVED');
  assert.equal(e.c.numLayers,before);
 }
});
test('a new Silk request can never reuse a two-still instance in place',()=>{
 const {e,req}=build('flash',1);
 const r=e.dispatch('prepare',{...req,stack:false,picture:'sequence'});
 assert.equal(r.ok,true,r.error);assert.equal(r.data.done,false);assert.equal(r.data.data.job.picture,'sequence');
});
test('a long single-source effect is continuous and keeps the same peak when shortened',()=>{
 const {update,out,meta}=build('rgb',1,24);
 update({durationFrames:8});assert.ok(Math.abs(progress(out,1)-.5)<1e-7);assert.equal(meta().envelope.plan.peak,1);
});


test('both sides of a two-shot wipe disappear at master zero and return progressively',()=>{
 const {out,update}=build('bright',2);
 for(const m of [0,32,100]){
  update({master:m});
  for(const name of ['A · 定格','B · 定格','B · 开窗']){
   const prop=out._layers.find(l=>l.name===name).property('ADBE Transform Group').property('ADBE Opacity');
   assert.ok(prop.expression && prop.expression.includes('effect("M")'),name);
   const result=vm.runInNewContext(prop.expression,{Math,thisComp:{layer:()=>({effect:()=>()=>m})}});
   assert.equal(result,m,name);
  }
 }
});
test('a missing analysis is a failed Silk request and does not replace the previous card',()=>{
 const {e,req,layer}=build('flash',1);
 const r=e.card({...req,stack:false,picture:'sequence'});
 assert.equal(r.ok,false);
 assert.equal(r.code,'SILK_INCOMPLETE');
 assert.deepEqual(e.transitions().map(l=>l.id),[layer.id]);
});


test('opening can be dismissed, search finds both flash cards and classic options without writing to AE',async()=>{
 const p=require('./cep-harness.cjs').panel();await p.settle();const $=id=>p.document.getElementById(id);
 assert.ok($('firstCutTip')&&!$('firstCutTip').hidden);
 $('dismissTip').emit('click');assert.ok($('firstCutTip').hidden);
 const count=()=>$('grid').children.filter(c=>!c.hidden).length;
 assert.equal(count(),41);
 $('moreLibrary').emit('click');assert.equal($('libraryTools').hidden,false);
 $('moreLibrary').emit('click');assert.equal($('libraryTools').hidden,true);
 p.calls.length=0;
 $('cardSearch').value='闪白';$('cardSearch').emit('input');assert.equal(count(),2);
 $('cardSearch').value='柔焦';$('cardSearch').emit('input');assert.equal(count(),1);assert.equal($('showClassic').hidden,true);
 $('cardSearch').value='经典';$('cardSearch').emit('input');assert.equal(count(),5);
 $('clearSearch').emit('click');assert.equal(count(),41);
 assert.equal(p.calls.filter(c=>/prepare|build|update|stack/i.test(c.action)).length,0);
});
test('frame readout distinguishes the visible cut and the musical peak on the host receipt',()=>{
 const {e}=build('dark',2,12,{beat:{version:1,cut:2,peak:50/24,t0:44/24,t1:55/24,frames:12,synced:true,confidence:.9,offsetFrames:-1}});
 const r=e.dispatch('read',{targetId:e.transitions()[0].id,compId:e.c.id});
 assert.ok(r.ok,r.error);
 assert.equal(r.data.cue.cut,48);assert.equal(r.data.cue.peak,50);assert.equal(r.data.cue.beat,51);
});

test('a user who intentionally hid classic extras can still recover them from search',async()=>{
 const p=require('./cep-harness.cjs').panel({storage:{'dove.settings.next':JSON.stringify({classicExtras:false})}});await p.settle();
 const $=id=>p.document.getElementById(id);
 const count=()=>$('grid').children.filter(c=>!c.hidden).length;
 assert.equal(count(),39);
 $('cardSearch').value='柔焦';$('cardSearch').emit('input');assert.equal(count(),0);assert.equal($('showClassic').hidden,false);
 $('showClassic').emit('click');assert.equal(count(),1);
});


test('a named flash starts with its own light and bloom without silently adding RGB, warp or focus changes',()=>{
 for(const at of [1,2]){
  const {meta,update}=build('flash',at);
  const d=meta().params;
  assert.equal(d.flash,55);assert.equal(d.bloom,30);
  for(const k of ['flow','wriggle','rgb','blur','lensCA'])assert.equal(d[k],0,k);
  update({wriggle:21,flow:50,blur:3});
  assert.equal(meta().params.wriggle,21);assert.equal(meta().params.flow,50);assert.equal(meta().params.blur,3);
 }
});

test('the host carries timeline origin and format independently of the relative edit',()=>{
 const {e,layer}=build('bright',2);e.c.displayStartTime=700/24;e.c.displayStartFrame=108000;e.c.dropFrame=true;
 let d=e.dispatch('read',{compId:e.c.id,targetId:layer.id}).data;
 assert.equal(d.cue.startFrame,108000);assert.equal(d.cue.peak,48);assert.equal(d.cue.drop,true);
 delete e.c.displayStartFrame;e.c.displayStartTime=-15/24;e.c.dropFrame=false;
 d=e.dispatch('read',{compId:e.c.id,targetId:layer.id}).data;
 assert.equal(d.cue.startFrame,-15);assert.equal(d.cue.drop,false);assert.equal(d.cue.peak,48);
});
test('neutral master bypasses adjustment rasterization on the live and post layers without muting the user layer',()=>{
 const {out,update,layer}=build('bright',2);
 for(const master of [0,10,100]){
  update({master});
  assert.equal(layer.enabled,true);
  for(const name of ['Dove · 实时','Dove · 后期']){
   const prop=out._layers.find(l=>l.name===name).property('ADBE Transform Group').property('ADBE Opacity');
   assert.ok(prop.expression.includes('effect("M")'),name);
   const val=vm.runInNewContext(prop.expression,{thisComp:{layer:()=>({effect:()=>()=>master})}});
   assert.equal(val,master?100:0);
  }
 }
});

test('flash precision input: bad suffix and escape never write, arrows commit once, reset returns to card 55',async()=>{
 const p=require('./cep-harness.cjs').panel({live:true,time:1,select:null});
 await p.settle();p.card('flash').click();await p.settle();
 function lookup(el){if(el.attributes['data-param']==='flash')return el;for(const l of el.children){const r=lookup(l);if(r)return r;}}
 const row=()=>lookup(p.document.getElementById('groups'));
 const value=()=>row().children[1],range=()=>row().children[2];
 const upd=()=>p.calls.filter(c=>c.action==='update').map(c=>c.payload.params.flash);
 p.calls.length=0;
 assert.equal(+range().value,55);
 value().focus();value().value='16abc';value().blur();await p.settle();
 value().focus();value().value='12';value().emit('keydown',{key:'Escape'});await p.settle();
 assert.deepEqual(upd(),[]);assert.equal(+range().value,55);
 value().focus();value().emit('keydown',{key:'ArrowUp',shiftKey:true});
 value().emit('keydown',{key:'ArrowDown'});assert.deepEqual(upd(),[]);
 value().emit('keydown',{key:'Enter'});await p.settle();assert.deepEqual(upd(),[64]);
 range().emit('dblclick');await p.settle();assert.deepEqual(upd(),[64,55]);
 value().focus();value().value='７３';value().blur();await p.settle();assert.deepEqual(upd(),[64,55,73]);
 row().children[0].children[0].click();await p.settle();assert.deepEqual(upd(),[64,55,73,55]);
});
test('status exposes origin independently from playhead seconds for the library chip',()=>{
 const e=edit();e.c.displayStartFrame=108000;e.c.dropFrame=false;e.c.time=2;
 const st=e.dispatch('status',{});
 assert.ok(st.ok,st.error);assert.equal(st.data.origin.startFrame,108000);assert.equal(st.data.time,2);
});

test('a fresh one-shot flash has a single real reference; recapture pairs, adapters and Silk as needed',()=>{
 function ask(id,at,override={}) {
  const e=edit();e.c.time=at;const card=preset(id);
  const req={atCti:true,compId:e.c.id,expect:{time:at},picture:'stills',preset:{id,name:card.name},frames:12,params:card.params,pair:!!card.pair,...override};
  const r=e.dispatch('prepare',req);assert.equal(r.ok,true,r.error||id);
  const j=r.data.data.job;return [j.first,j.last];
 }
 assert.deepEqual(ask('flash',1),[24,24]);
 assert.deepEqual(ask('flash',2),[47,48]);
 assert.deepEqual(ask('flash',1,{picture:'sequence'}),[18,29]);
 assert.deepEqual(ask('flash',1,{params:{wriggle:33}}),[23,24]);
 assert.deepEqual(ask('wriggle',1),[23,24]);
 const {e,req,meta}=build('flash',1);
 assert.equal(meta().stills.first,meta().stills.last);
 const r=e.dispatch('prepare',{...req,params:preset('smart').params,preset:{id:'smart',name:'智能衔接'}});
 assert.ok(r.ok,r.error);assert.ok(!r.data.done);assert.equal(r.data.data.job.last-r.data.data.job.first,1);
});


test('explicit two selected shots bind their own edit, never an unrelated cut, and require a genuine intersection',()=>{
 const e=edit();e.A.outPoint=2.25;
 const f=(t,...layers)=>e.g.DoveCuts.anchorAt(e.c,t,layers.map(l=>l.id),11/24);
 const r=f(2,e.B,e.A);assert.equal(r.cut.time,2);assert.equal(r.cut.anchor,2);assert.equal(r.cut.bId,e.B.id);
 assert.equal(f(4,e.A,e.B).code,'SELECTION');
 assert.equal(f(2,e.A,e.B,e.C).code,'SELECTION');
 assert.equal(f(4,e.A,e.C).code,'SELECTION');
 assert.equal(f(2,e.A,e.C).code,'SELECTION');
 assert.equal(f(0,e.A,e.B).code,'NO_CUT');
});
test('changing from an inside-remap card to a flash requests new inputs before touching the active instance',()=>{
 const {e,req,meta}=build('bright',2,12,{},require('./host-harness.cjs').editablePair(true));
 assert.equal(meta().running.mode,'inside');
 const card=preset('flash'),r=e.dispatch('prepare',{...req,preset:{id:card.id,name:card.name},params:card.params,pair:false});
 assert.ok(r.ok,r.error);assert.equal(r.data.done,false);assert.equal(meta().preset,'bright');
});


test('rebuilt replacements preserve a read-back master, auto length and compatible manual subject parameters',()=>{
 const {e,req,update}=build('flash',1);
 update({master:23,durationFrames:16,matchAX:37});
 const card=preset('rgb');
 const r=e.card({...req,stack:false,frames:null,params:card.params,preset:{id:card.id,name:card.name}});
 assert.ok(r.ok,r.error);assert.equal(e.transitions().length,1);
 const q=r.data.params;assert.equal(q.master,23);assert.equal(q.durationFrames,16);
 assert.equal(q.matchAX,37);assert.equal(q.rgb,75);
});
test('a substitute look at a different anchor never inherits the old peak',()=>{
 const {e,req,update}=build('bright',2);
 update({master:77});
 e.c.time=2+1/24;
 const card=preset('dark');
 const r=e.card({...req,stack:false,params:card.params,expect:{time:e.c.time},preset:{id:card.id,name:card.name}});
 assert.ok(r.ok,r.error);assert.equal(r.data.cue.cut,48);assert.equal(r.data.cue.peak,49);
 assert.equal(r.data.params.master,77);
});
test('adding a stage remains independent from the previous intensity',()=>{
 const {e,req,update}=build('flash',1);
 update({master:23,durationFrames:16});
 const r=e.card({...req,stack:true});
 assert.ok(r.ok,r.error);assert.equal(e.transitions().length,2);
 assert.equal(r.data.params.master,100);assert.equal(r.data.params.durationFrames,12);
});
test('the panel really sends the time it displayed for overlays, including in selected-layer mode',async()=>{
 for(const scope of ['full','layer']){
  const p=require('./cep-harness.cjs').panel({live:true,time:1,storage:{'dove.settings.next':JSON.stringify({scope})}});
  await p.settle();p.card('fx-flash').click();await p.settle();
  const call=p.calls.find(t=>t.action==='stack');
  assert.equal(call.payload.expect?.time,1);
  if(scope==='layer')assert.equal(call.payload.expect.selection,String(p.host.A.id));
 }
});
test('a selected-layer overlay cannot switch to another selected layer at the same time',()=>{
 const e=edit();e.A.outPoint=2.5;e.c.time=2.1;e.select(e.A);
 const hint=e.dispatch('status',{}).data;e.select(e.B);
 const r=e.dispatch('stack',{compId:e.c.id,atCti:true,scope:'layer',fx:'flash',expect:{time:hint.time,selection:hint.selection}});
 assert.equal(r.code,'TARGET_MOVED');assert.equal(e.c.numLayers,4);
});
test('the exact flash recipe can be reset and previewed without adding an unrelated distortion',()=>{
 for(const id of ['flash','rgb','wriggle','liquid'])for(const key of ['flow','wriggle','rgb','blur','lensCA','glow','bloom']){
  assert.equal(typeof preset(id).params[key],'number',id+' '+key);
 }
 for(const k of ['flow','wriggle','rgb','blur','lensCA','glow'])assert.equal(preset('flash').params[k],0,k);
});
test('master and its envelope actions are accessible for flip and fusion cards in the real panel controller',async()=>{
 for(const id of ['cardflip','cells','gradientwipe']){
  const p=require('./cep-harness.cjs').panel({live:true,time:2,select:null});
  p.host.context.AutoOrientType={NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};
  await p.settle();p.card(id).click();await p.settle();
  const find=el=>el.attributes['data-param']==='master'?el:el.children.map(find).find(Boolean);
  const row=find(p.document.getElementById('groups'));assert.ok(row,id+' missing master');
  const range=row.children[2];range.value='0';range.emit('input');range.emit('change');await p.settle();
  const edit=p.calls.filter(x=>x.action==='update').at(-1);assert.equal(edit?.payload.params.master,0,id);
 }
});


test('short overlay extreme peaks round-trip at the exact anchor even after a resize',()=>{
 for(const peak of [10,90]){
  const e=edit();e.c.time=1;
  const r=e.dispatch('stack',{compId:e.c.id,fx:'flash',atCti:true,expect:{time:1},frames:4,params:{peak}});
  assert.ok(r.ok,r.error);assert.equal(r.data.cut,1);
  const up=e.dispatch('update',{targetId:r.data.targetId,compId:e.c.id,params:{...r.data.params,durationFrames:12}});
  assert.ok(up.ok,up.error);assert.ok(Math.abs(up.data.cut-1)<1e-7);
 }
});
test('overlays reject an impossible edge instead of shifting the requested peak',()=>{
 const e=edit();e.c.time=1/24;
 const r=e.dispatch('stack',{compId:e.c.id,atCti:true,expect:{time:e.c.time},fx:'flash',frames:12,params:{peak:50}});
 assert.equal(r.code,'NO_FRAMES');assert.equal(e.c.numLayers,4);
});
test('near a long overlap the real out edge remains available to an explicit layer pair',()=>{
 const e=edit();e.A.outPoint=3;e.B.inPoint=1.5;
 const v=e.g.DoveCuts.anchorAt(e.c,3,[e.A.id,e.B.id],11/24);
 assert.equal(v.cut?.time,3);assert.equal(v.cut?.edge,'out');assert.equal(v.cut.aId,e.A.id);
});
test('new single-reference flash rejects a late switch to a picture-dependent texture',()=>{
 const {e,layer,meta}=build('flash',1);
 const r=e.dispatch('update',{compId:e.c.id,targetId:layer.id,params:{...meta().params,reveal:1}});
 assert.equal(r.code,'NEEDS_PAIR');assert.equal(meta().params.reveal,0);
});
test('a changed source after capture cannot be attached to an old analysis',()=>{
 const e=edit();e.c.time=2;const card=preset('bright');
 const req={atCti:true,compId:e.c.id,expect:{time:2},preset:{id:card.id,name:card.name},frames:12,params:card.params,pair:true};
 const pp=e.dispatch('prepare',req);assert.ok(pp.ok,pp.error);e.flushFrames();e.panelStills(pp.data.data.job,{depth:false});
 e.A.startTime+=1/24;
 const r=e.dispatch('build',{job:pp.data.data.job.id,compId:e.c.id,params:card.params,preset:req.preset});
 assert.equal(r.code,'SHOT_CHANGED');assert.equal(e.transitions().length,0);
});
test('a replaced layer edited while capture is running cannot be discarded',()=>{
 const {e,req,layer,meta,update}=build('flash',1);
 const next={...req,preset:{id:'rgb',name:'rgb'},params:preset('rgb').params};
 const pp=e.dispatch('prepare',next);assert.ok(pp.ok,pp.error);e.flushFrames();e.panelStills(pp.data.data.job,{depth:false});
 update({master:32});
 const r=e.dispatch('build',{job:pp.data.data.job.id,compId:e.c.id,params:next.params,preset:next.preset});
 assert.equal(r.code,'TARGET_CHANGED');assert.equal(e.transitions()[0],layer);assert.equal(meta().params.master,32);
});
test('a custom master envelope cannot be silently discarded on recapture',()=>{
 const {e,req,layer}=build('flash',1);
 const saved=e.dispatch('customEnvelope',{compId:e.c.id,targetId:layer.id});assert.ok(saved.ok,saved.error);
 const s=e.dispatch('prepare',{...req,preset:{id:'rgb',name:'rgb'},params:preset('rgb').params});
 assert.equal(s.code,'CUSTOM_CURVE');assert.equal(e.transitions()[0],layer);
});

test('bright opens with a clear shoulder, keeps the older recipe and never changes shot, shake, or manual curves on toggle',()=>{
 const card=preset('bright'), d=card.params,b=card.classic;
 assert.deepEqual([d.bloom,d.edgeGlow,d.mapLuma,d.mapSimilar,d.smooth,d.softness,d.flow,d.rgb,d.blur,d.lensCA],[12,20,84,16,36,24,0,0,0,0]);
 assert.deepEqual([b.bloom,b.edgeGlow,b.mapLuma,b.mapSimilar,b.smooth,b.softness,b.flow,b.rgb,b.blur,b.lensCA],[28,45,70,30,35,38,18,12,12,15]);
 const {update,meta}=build('bright',2,12,{},require('./host-harness.cjs').editablePair());
 assert.ok(meta().running.end>=4);
 const c={...meta().params,master:43,matchAX:34,shakeOn:1,durationFrames:16,curve:[[0,0],[0.35,0.22],[1,1]]};
 const changed=win.DovePresets.brightLook(c,true);
 for(const k of ['master','matchAX','shakeOn','durationFrames','curve','mapSubject','mapDepth','leak','flash'])assert.equal(k in changed,false,k);
 update({...c,...changed}); assert.equal(meta().params.mapLuma,70); assert.equal(meta().params.shakeOn,1);
 const restored=win.DovePresets.brightLook(meta().params,false);
 update(restored);assert.equal(meta().params.mapLuma,84);assert.equal(meta().params.matchAX,34);
 assert.deepEqual(JSON.parse(JSON.stringify(meta().params.curve)),c.curve);
 const builtin=win.DovePresets.brightLook(d,true);
 assert.equal(JSON.stringify(builtin.curve),JSON.stringify(b.curve));
});

test('connection diagnoses AE script permissions read-only and unknown hosts do not get a false warning',()=>{
 const e=edit(),hello=()=>e.dispatch('hello',{}).data.scriptAccess;
 let writes=0;
 const prefs=e.context.app.preferences={savePrefAsLong(){writes++}};
 assert.equal(hello(),null);
 for(const n of [1,0]){prefs.getPrefAsLong=(section,key)=>{if(section!=='Main Pref Section v2'||key!=='Pref_SCRIPTING_FILE_NETWORK_SECURITY')throw Error('bad');return n};assert.equal(hello(),!!n)}
 prefs.getPrefAsLong=()=>{throw Error('unavailable')};assert.equal(hello(),null);
 assert.equal(writes,0);
});

test('preview reads exactly the bound peak without moving the playhead or overwriting a file',()=>{
 const {e,layer}=build('bright',2), token='b'.repeat(32);
 e.c.time=.2; const old=e.c.resolutionFactor;
 const got=e.dispatch('read',{targetId:layer.id,compId:e.c.id}).data;
 const a={targetId:layer.id,compId:e.c.id,expectSig:got.sig,token};
 const ctx=e.context;
 new ctx.Folder('/virtual/Temp/DoveView-'+token).create();
 let shots=0;
 e.c.saveFrameToPng=(t,file)=>{shots++;assert.ok(Math.abs(t-2)<1e-6);assert.equal(file.fsName,'/virtual/Temp/DoveView-'+token+'/peak.png');e.writeFile(file.fsName,'done');};
 assert.equal(e.dispatch('previewPeak',{...a,token:'../other'}).ok,false);
 assert.equal(e.dispatch('previewPeak',{...a,expectSig:'changed'}).code,'TARGET_CHANGED');
 const b=e.dispatch('previewPeak',a);assert.ok(b.ok,b.error);
 assert.equal(b.data.frame,48);assert.equal(b.data.targetId,layer.id);
 assert.equal(e.dispatch('previewPeak',a).ok,false);assert.equal(shots,1);
 assert.equal(e.c.time,.2);assert.equal(e.c.resolutionFactor,old);
});
test('12 frames means six before, the sampled peak, then five after, short status is independent of the file name',async()=>{
 const p=require('./cep-harness.cjs').panel({live:true,time:1,select:null});
 await p.settle();const $=id=>p.document.getElementById(id);
 $('frames').focus();$('frames').value='12';$('frames').blur();await p.settle();
 p.card('flash').click();await p.settle();
 assert.match($('legendPre').textContent,/峰前 6 帧/);
 assert.match($('legendPost').textContent,/峰后 5 帧/);
 assert.ok(!$('toast').textContent.includes('→'));assert.equal($('toast').textContent.includes('秒'),false);
});

test('bright has reproducible initial contrast and light, preserves manual levels across refresh and retains explicit Adapt',()=>{
 const {e,layer,meta,update}=build('bright',2);
 const held=()=>{const m=meta();return [m.levelsMode,m.params.levelsLow,m.params.levelsHigh,...m.params.lightColor]};
 assert.deepEqual(held(),['recipe',20,80,1,.98,.96,1]);
 update({levelsLow:21,levelsHigh:87,mapLuma:74,lightColor:[.5,.8,.6,1]});
 assert.deepEqual(held(),['recipe',21,87,.5,.8,.6,1]);
 const r=e.refresh(layer.id,e.c.id);
 assert.equal(r.ok,true,r.error);
 const newer=e.transitions()[0], current=()=>e.g.DoveBridge.metadata(newer);
 assert.equal(current().levelsMode,'recipe');
 assert.deepEqual([current().params.levelsLow,current().params.levelsHigh],[21,87]);
 const fit=e.dispatch('adapt',{compId:e.c.id,targetId:newer.id,params:{}});
 assert.ok(fit.ok,fit.error);assert.notEqual(current().levelsMode,'recipe');
});
test('history link follows exactly the pair AE rebuilt. Other selections, wrong uid, comp or a new session are excluded',()=>{
 const {e,layer,meta}=build('flash',1);
 const before={targetId:layer.id,uid:meta().uid,compId:e.c.id};
 const r=e.refresh(layer.id,e.c.id,{params:{edgeGlow:23}});
 assert.ok(r.ok,r.error);
 const newer=e.transitions()[0], m=e.g.DoveBridge.metadata(newer);
 assert.equal(m.uid,r.data.instanceUid);
 assert.notEqual(newer.id,layer.id);
 const query=(s={})=>e.dispatch('status',{targetId:before.targetId,boundUid:before.uid,boundComp:before.compId,...s}).data.restored;
 assert.equal(query().targetId,newer.id);assert.equal(query().uid,m.uid);
 assert.equal(query({boundUid:'other'}),null);
 assert.equal(query({boundComp:before.compId+1}),null);
 assert.equal(query({boundUid:null}),null);
 e.c.layer(e.c.numLayers).selected=true;
 assert.equal(query(),null);e.c.layer(e.c.numLayers).selected=false;
 const copy=m.uid;m.uid='different-instance';e.g.DoveBridge.save(newer,m);assert.equal(query(),null);
 m.uid=copy;e.g.DoveBridge.save(newer,m);
 assert.equal(query().targetId,newer.id);
 e.reconnect();assert.equal(query(),null);
});
test('after-build pressure uses the same cooldown, busy and low thresholds as the ongoing image guard',()=>{
 const M=require('../Dove/js/memory-watch.js'), gb=1048576;
 const s={now:85000,freeKB:8*gb,totalKB:32*gb,lastPurge:1,mode:'auto'};
 assert.equal(M.afterBuild(s),null);
 assert.equal(M.afterBuild({...s,freeKB:2*gb}).why,'low');
 assert.equal(M.afterBuild({...s,freeKB:gb}).target,'image');
 for(const flags of [{lastPurge:84000},{busy:true},{mode:'off'}])assert.equal(M.afterBuild({...s,freeKB:gb,...flags}),null);
});

function planDirect(extra={}){
 const e=edit(),c=e.c;c.time=1;c.width=2160;c.height=3840;c.resolutionFactor=[18,18];
 const req={compId:c.id,preset:{id:'flash',name:'Flash'},atCti:true,picture:'stills',directLight:true,expect:{time:1},frames:12,params:{...preset('flash').params,shakeOn:0},...extra};
 let reads=0,save=c.saveFrameToPng.bind(c);c.saveFrameToPng=(...args)=>{++reads;return save(...args)};
 const start=e.dispatch('prepare',req);
 assert.ok(start.ok,start.error);
 const job=start.data.data.job;
 function finish(patch={}){
    return e.dispatch('build',{compId:c.id,job:job.id,preset:req.preset,params:req.params,...patch});
 }
 return {e,c,job,finish,reads:()=>reads};
}
test('light-only flash builds an editable real-light OUT without requesting, importing or reading a still',()=>{
 const {e,c,job,finish,reads}=planDirect();
 assert.equal(reads(),0);assert.equal(job.directLight,true);assert.equal(job.dir,'');assert.equal(job.askedMs>=0,true);
 const existing=c.numLayers,n=e.project.numItems,r=finish();assert.ok(r.ok,r.error);assert.equal(r.data.state,'ready');assert.equal(r.data.stills.a,'');
 const m=()=>e.g.DoveBridge.metadata(e.transitions()[0]),id=r.data.targetId,query={targetId:id,compId:c.id};
 assert.ok(!m().assets.stillA&&!m().assets.smallB&&!m().assets.map);
 const out=e.project.itemByID(m().assets.output);assert.equal(out.numLayers,4);
 assert.equal(e.dispatch('update',{...query,params:{master:45,flash:17,bloom:14}}).ok,true);
 assert.equal(m().params.flash,17);assert.equal(m().params.master,45);
 assert.equal(e.dispatch('update',{...query,params:{durationFrames:16}}).ok,true);
 assert.equal(e.dispatch('update',{...query,params:{lightColor:[.85,.72,.41,1]}}).ok,true);
 assert.ok(m().directLight);assert.equal(reads(),0);assert.deepEqual(c.resolutionFactor,[18,18]);
 for(const k of ['mapDepth','edgeGlow','flow','wriggle','rgb','blur','sliceShift']){
   assert.equal(e.dispatch('update',{...query,params:{[k]:13}}).code,'NEEDS_FRAMES',k);
   assert.equal(m().params[k],0,k);
 }
 assert.equal(e.dispatch('sample',{...query,side:'B'}).code,'NEEDS_FRAMES');
 assert.equal(e.dispatch('adapt',{...query}).code,'NEEDS_FRAMES');
 assert.equal(reads(),0);assert.equal(e.c.numLayers,existing+1);
 const upgraded=e.refresh(id,c.id,{params:{edgeGlow:23}});
 assert.ok(upgraded.ok,upgraded.error);assert.equal(reads(),2);
 assert.ok(!m().directLight);assert.equal(m().params.edgeGlow,23);assert.equal(m().params.flash,17);assert.equal(m().params.master,45);
 e.g.DoveBridge.remove(e.transitions()[0]);assert.equal(e.project.numItems,n);
});
test('light-only route rejects switched inputs before mutation and cancels without a folder',()=>{
 const {e,job,finish,reads}=planDirect();assert.equal(reads(),0);
 assert.equal(finish({params:{edgeGlow:30}}).code,'NEEDS_REFRESH');
 assert.equal(finish({params:{blur:10}}).code,'NEEDS_REFRESH');
 assert.equal(finish({params:{mapSlices:1}}).code,'NEEDS_REFRESH');
 assert.equal(finish({preset:{id:'rgb'}}).code,'NEEDS_REFRESH');
 assert.equal(e.transitions().length,0);assert.equal(e.g.DoveCapture.cancel(job.id),true);assert.equal(e.g.DoveCapture.outstanding().frames,0);
});
test('light-only is opt-in. Sequence and texture shots still acquire required source material',()=>{
 for(const [extra,count] of [[{directLight:false},1],[{picture:'sequence'},12],[{params:{edgeGlow:21}},2],[{params:{blur:20}},1],[{params:{mapDepth:20}},2],[{params:{mapSlices:1}},2]]){
   const x=planDirect(extra);assert.equal(x.reads(),count,JSON.stringify(extra));assert.notEqual(x.job.directLight,true);
 }
});


test('history lookup follows more than one verified rebuild before the panel polls',()=>{
 const {e,layer,meta}=build('flash',1);
 const query={targetId:layer.id,boundComp:e.c.id,boundUid:meta().uid};
 const b=e.refresh(layer.id,e.c.id);assert.ok(b.ok,b.error);
 const c=e.refresh(b.data.targetId,e.c.id);assert.ok(c.ok,c.error);
 const ret=e.dispatch('status',query);assert.ok(ret.ok,ret.error);
 assert.equal(ret.data.restored?.targetId,c.data.targetId);
 assert.equal(ret.data.restored?.uid,c.data.instanceUid);
});
test('edited copies of direct flash get their own light solids and automation',()=>{
 const {e,c,finish}=planDirect();
 const r=finish();assert.ok(r.ok,r.error);
 const source=e.transitions()[0],copy=c.layers.add(source.source);
 copy.comment=source.comment;copy.name=source.name;copy.inPoint=source.inPoint;copy.outPoint=source.outPoint;copy.collapseTransformation=true;
 const change=e.dispatch('update',{compId:c.id,targetId:copy.id,params:{lightColor:[.2,.3,.4,1],flash:61,master:38}});
 assert.ok(change.ok,change.error);
 const a=e.g.DoveBridge.metadata(source),b=e.g.DoveBridge.metadata(copy);
 assert.notEqual(a.assets.output,b.assets.output);assert.notEqual(a.uid,b.uid);
 assert.equal(a.params.flash,55);assert.equal(b.params.flash,61);assert.equal(b.params.master,38);
 assert.notEqual(e.project.itemByID(a.assets.output).layer('Dove · 闪白').source.id,e.project.itemByID(b.assets.output).layer('Dove · 闪白').source.id);
});
