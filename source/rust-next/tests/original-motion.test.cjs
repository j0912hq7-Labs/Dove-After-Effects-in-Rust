'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const file=path.resolve(__dirname,'../Dove/js/presets.js'),win={};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{window:win});
function stage(h){
 for(const layer of [h.A,h.B]){
  layer.stretch=100;layer.timeRemapEnabled=true;layer.source.frameDuration=1/30;
  const tr=layer.property('ADBE Transform Group'),p=layer.property('ADBE Time Remapping');
  for(const [name,value] of [['ADBE Anchor Point',[960,540]],['ADBE Position',[960,540]],['ADBE Scale',[100,100]],['ADBE Rotate Z',0]])tr.property(name).setValue(value);
  p.canSetExpression=true;p.setValueAtTime(0,0);p.setValueAtTime(4,3.4);p.valueAtTime=t=>.85*t;
 }
}
function host(id='similar',time=2,extra={}){
 const e=edit();stage(e);e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 ok(e.card(req));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),patch=(params,expected=read().sig)=>call('update',{params,expectSig:expected});
 const apply=(params)=>ok(patch(params));
 return {e,item,meta,layer,read,patch,apply};
}


const look=(h,keep)=>win.DovePresets.brightLook(h.read().params,false,true,keep);
const expr=(h,name)=>h.item('output').layer(name).property('ADBE Transform Group').property('ADBE Opacity').expression;
const keys=h=>[h.e.A,h.e.B].map(l=>{const p=l.property('ADBE Time Remapping');return [l.inPoint,l.outPoint,l.timeRemapEnabled,p.expression,...Array.from({length:p.numKeys},(_,i)=>[p.keyTime(i+1),p.keyValue(i+1)])]});
test('the motion-preserving reflection turns off the offset bases alone',()=>{
 const h=host('bright'),before=keys(h),m=h.meta(),normal=h.apply(look(h,false)),old=[expr(h,'Dove Run A'),expr(h,'Dove Run B')];
 assert.equal(normal.stills.inside,true);assert.match(old[1],/\.effect\("M"\)/);
 const out=h.apply(look(h,true));assert.equal(out.params.keepMotion,1);
 assert.equal(out.stills.keepsMotion,true);
 for(const id of ['A','B']){
   assert.equal(expr(h,'Dove Run '+id),'0;');
   assert.match(expr(h,id+' · 定格'),/\.effect\("M"\)/);
   assert.match(h.item('output').layer(id+' · 定格').property('ADBE Time Remapping').expression,/valueAtTime/);
 }
 assert.deepEqual(keys(h),before);assert.equal(h.meta().uid,m.uid);
 assert.deepEqual(out.window,normal.window);assert.deepEqual(out.cue,normal.cue);
 const back=h.apply(look(h,false));assert.equal(back.stills.keepsMotion,false);
 assert.deepEqual(back.params,normal.params);
 assert.deepEqual([expr(h,'Dove Run A'),expr(h,'Dove Run B')],old);assert.deepEqual(keys(h),before);
});
test('original motion survives a zero, fine tuning and duration edit but never sticks to classic',()=>{
 const h=host('bright'),want=keys(h);h.apply(look(h,true));
 for(const patch of [{master:0},{master:63},{edgeGlow:42},{outLight:4},{inLight:17},{bloom:8},{durationFrames:16},{durationFrames:12}]){
   let z=h.apply(patch);assert.equal(z.params.keepMotion,1);assert.equal(expr(h,'Dove Run B'),'0;');assert.deepEqual(keys(h),want);
 }
 for(const classic of [true,false]){
  h.apply(look(h,true));const after=h.apply(win.DovePresets.brightLook(h.read().params,classic,false));
  assert.equal(after.params.keepMotion,0);assert.equal(after.params.reflection,0);assert.equal(after.params.master,63);
  assert.notEqual(expr(h,'Dove Run A'),'0;');
 }
});
test('timing, curve and colour are preserved and the high-contrast look has no added bloom',()=>{
 const h=host('bright');h.apply({master:34,lightColor:[.8,.96,1,1],curve:[[0,0],[.35,.15],[.8,.95],[1,1]],shakeAmp:9});
 const a=h.read().params,b=h.apply(look(h,true)).params;
 for(const key of ['curve','master','durationFrames','peak','lightColor','shakeAmp','shakeOn','levelsLow','levelsHigh','leak','flash'])assert.deepEqual(a[key],b[key],key);
 assert.equal(b.bloom,0);assert.equal(b.outLight,0);assert.ok(b.inLight>0);assert.equal(b.reflection,1);
});
test('an unsupported shot cannot acknowledge the original motion mode',()=>{
 const h=host('bright'),m=h.meta();
 m.running=null;h.e.g.DoveBridge.save(h.layer(),m);
 const before=h.layer().comment;
 const r=h.patch({reflection:1,keepMotion:1});assert.equal(r.code,'MOTION_SOURCE');assert.equal(h.layer().comment,before);
});
test('the real panel controller writes the selected motion recipe and labels the source',async()=>{
 for(const valid of [true,false]){
   const p=require('./cep-harness.cjs').panel({live:true,time:2,select:null});if(valid)stage(p.host);
   await p.settle();p.card('bright').click();await p.settle();
   const group=()=>p.document.getElementById('groups');
   const find=(el,key)=>el.attributes['data-bright']===key?el:el.children.map(child=>find(child,key)).find(Boolean);
   const button=find(group(),'original');
   assert.equal(!!button,valid);
   if(!valid)continue;
   button.click();await p.settle();
   assert.equal(p.calls.filter(x=>x.action==='update').at(-1)?.payload.params.keepMotion,1);
   assert.match(p.document.getElementById('cutCue').textContent,/保留原运动/);
   assert.equal(find(group(),'original').getAttribute('aria-pressed'),'true');
   assert.equal(find(group(),'reflection').getAttribute('aria-pressed'),'false');
   find(group(),'reflection').click();await p.settle();
   assert.equal(p.calls.filter(x=>x.action==='update').at(-1)?.payload.params.keepMotion,0);
   assert.equal(find(group(),'reflection').getAttribute('aria-pressed'),'true');
 }
});


// New intent flows from a confirmed host pair. No path, frame number, timebase,
// source identity or clip-specific colour samples participate in the recipe.
test('only a verified new pair may request the original-motion Rust recipe',()=>{
 const rust=require('../Dove/js/rust-kernel.cjs').open(),ps=win.DovePresets.find('bright');
 const params={...ps.params,shakeOn:0};
 const sample=valid=>{
  const e=edit();if(valid)stage(e);e.c.time=2;e.select();
  const reply=e.dispatch('prepare',{compId:e.c.id,scope:'full',stack:true,atCti:true,pair:true,frames:12,expect:{time:2},params,preset:{id:'bright',name:ps.name}});
  assert.ok(reply.ok,reply.error);
  const out=reply.data.data;assert.equal(out.brightMotionReady,valid);
  const q={op:'recipe',params,identity:{action:'build'},card:'bright',motionLight:out.brightMotionReady};
  const applied=rust.call(q).params;
  const wanted=valid?{...params,...win.DovePresets.brightLook(params,false,true,true)}:params;
  assert.deepEqual(applied,JSON.parse(JSON.stringify(wanted)));
  e.flushFrames();e.panelStills(out.job,{depth:false});
  const r=e.dispatch('build',{job:out.job.id,preset:{id:'bright',name:ps.name},compId:e.c.id,params:applied});
  assert.ok(r.ok,r.error);assert.equal(r.data.params.keepMotion,valid?1:0);
  return q;
 };
 sample(false);const q=sample(true);
 for (const key of ['edgeGlow','mapSimilar','mapLuma','inLight','keepMotion','bloom','edgeWidth']){
  const custom={...params,[key]:params[key]+1};
  assert.deepEqual(rust.call({...q,params:custom}).params,JSON.parse(JSON.stringify(custom)));
 }
 for(const action of ['prepare','update','adapt','restyle']){
  assert.deepEqual(rust.call({...q,identity:{action}}).params,JSON.parse(JSON.stringify(params)));
 }
});

