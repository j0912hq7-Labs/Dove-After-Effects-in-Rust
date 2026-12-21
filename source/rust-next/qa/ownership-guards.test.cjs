'use strict';
const A=require('node:assert/strict'),{test}=require('node:test');
const {scene,setup,good}=require('./ownership-fixture.cjs'),offline=require('./ownership-offline.cjs');
test('six actual stored float32 values and both adjacent shoulder steps',()=>{
 const r=offline.amplitudes();A.ok(r.every(x=>x.pass));for(const k of [-1,1])A.ok(offline.shoulder(k).pass);
});
test('enabled state, interpolation, ease and comment survive rollback or announce incomplete recovery',()=>{
 for(const k of ['mid','disabled','comment','mismatch']){
  const v=require('./ownership-fixture.cjs').failOnce(scene(),k);
  A.ok(v.thrown&&!v.ok&&v.comment&&v.enabled&&v.sameAnimation);
  if(k==='mismatch')A.ok(!v.rolledBack&&v.unknown);else A.ok(v.keys&&v.label===9&&v.rolledBack&&!v.unknown);
 }
});
test('path cache changes without losing the document, stale same-path roots are rejected, incomplete M is never signed',()=>{
 A.ok(offline.identities().pass);A.ok(offline.stale().pass);
 const {h,read}=scene(),before=read().sig;
 // Sequential access to an old invalid root can itself throw in ExtendScript.
 Object.defineProperty(h.g.RustEpoch,'root',{configurable:true,get(){throw Error('obsolete AE root')},set(v){Object.defineProperty(this,'root',{configurable:true,writable:true,value:v})}});
 A.notEqual(read().sig,before);
});
test('client-side edits and peak-only edits preserve source animation; stale, copied and locked targets refuse writes',()=>{
 A.ok(offline.motions().every(x=>x.pass));
 for(const k of ['value','time','delete','text','enabled','type','ease','label','lock','copy','name'])A.ok(offline.conflict(k).pass,k);
});
const tr=l=>l.property('ADBE Transform Group').property('ADBE Opacity');
function change(h,k){
 const b=h.B,d=h.D;
 if(k==='parent'){b.parent=d;return ()=>tr(d).setValue(23)}
 if(k==='matte'){b.trackMatteLayer=d;return ()=>tr(d).setValue(33)}
 if(k==='indirect'){
  tr(b).expression='thisComp.layer("D").transform.opacity';tr(b).expressionEnabled=true;
  return ()=>tr(d).setValue(43);
 }
 if(k==='external'){
  const comp=new h.CompItem('source composition'),ref=comp.layers.add(d.source);
  tr(ref).setValue(29);tr(b).expression='comp("source composition").layer(1).transform.opacity';tr(b).expressionEnabled=true;
  return ()=>tr(ref).setValue(57);
 }
 if(k==='nested'){
  const comp=new h.CompItem('nested');const ref=comp.layers.add(d.source);tr(ref).setValue(53);
  b.replaceSource(comp,false);return ()=>tr(ref).setValue(29);
 }
 if(k==='fx'||k==='fx-switch'){
  const fx=b.property('ADBE Effect Parade').addProperty('ADBE Slider Control');
  fx.property(1).setValue(19);return k==='fx'?()=>fx.property(1).setValue(20):()=>{fx.enabled=false};
 }
 if(k==='mask'||k==='shape'){
  const mask=b.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');mask.maskMode='ADD';
  const shape=mask.property('ADBE Mask Shape');shape.setValue({closed:true,vertices:[[0,0],[95,0],[82,100]]});
  return k==='mask'?()=>{mask.maskMode='SUBTRACT'}:()=>shape.setValue({closed:true,vertices:[[19,0],[95,0],[82,100]]});
 }
 if(k==='expression'||k==='disabled'){
  tr(b).expression='value * 0.90;';tr(b).expressionEnabled=true;
  return k==='expression'?()=>{tr(b).expression='value * 0.80;'}:()=>{tr(b).expressionEnabled=false};
 }
 if(k==='proxy'||k==='file'){
  const f={fsName:'/virtual/existing.jpg',exists:true,length:501,modified:new Date(1000)};
  if(k==='proxy'){b.source.useProxy=true;b.source.proxySource={file:f}}
  else b.source.mainSource.file=f;
  return ()=>{f.modified=new Date(1002)};
 }
 if(k==='rotation-ease'){
  const r=b.property('ADBE Transform Group').property('ADBE Rotate Z');
  r.setValueAtTime(1,9);r.setValueAtTime(3,17);
  const pair=s=>[{speed:s,influence:50}];r.setTemporalEaseAtKey(1,pair(5),pair(15));
  return ()=>r.setTemporalEaseAtKey(1,pair(6),pair(15));
 }
 if(k==='save-as')return ()=>{h.project.file=new h.File('/virtual/own-c.aep')};
 if(k==='reopen')return ()=>{h.project.rootFolder=new h.FolderItem('other opened project')};
 if(k==='switch')return ()=>{b.enabled=false};
 if(k==='time')return ()=>{b.startTime+=.5};
 if(k==='stretch')return ()=>{b.stretch=96};
 if(k==='remap'){
   b.timeRemapEnabled=true;
   const p=b.property('ADBE Time Remapping');p.setValueAtTime(2,.5);p.setValueAtTime(4,2);
   return ()=>p.setValueAtKey(2,2.1);
 }
 if(k==='move-playhead')return ()=>{h.c.time+=h.c.frameDuration};
 if(k==='irrelevant')return ()=>tr(d).setValue(61);
 throw Error('unknown test '+k);
}
function run(kind,step,roto){
 const {h}=setup(),act=change(h,kind);
 const props={compId:h.c.id,frames:12},look={preset:{id:'mist',name:'Mist'},params:{}};
 let req,prepared;
 if(roto){
  const cap=good(h.dispatch('rotoCapture',{...props,params:{style:2}}));h.flushFrames();
  req={compId:h.c.id,capture:cap.job.id,params:{style:2}};
  if(step==='pre'){act();return {response:h.dispatch('rotoPrepare',req),reached:false}}
  prepared=good(h.dispatch('rotoPrepare',req));req={...look,compId:h.c.id,job:prepared.job};
 }else{
  prepared=good(h.dispatch('prepare',{...props,...look,atCti:true})).data;h.flushFrames();h.panelStills(prepared.job,{depth:false});
  req={...look,compId:h.c.id,job:prepared.job.id};
 }
 let reached=false;
 const target=roto?h.g.DoveRoto:h.g.DoveLive;
 target.build=()=>{reached=true;throw Error('fixture-before-materialize')};
 if(step==='late'){
  const analyze=h.g.DoveBridge.analyze;
  h.g.DoveBridge.analyze=function(){const v=analyze.apply(this,arguments);act();return v};
 }else act();
 const count=h.c.numLayers,before=h.transitions().length;
 const response=h.dispatch(roto?'rotoBuild':'build',req);
 A.equal(h.c.numLayers,count);A.equal(h.transitions().length,before);
 return {response,reached};
}
for(const k of ['time','stretch','switch','remap','parent','matte','indirect','external','nested','fx','fx-switch','mask','shape','expression','disabled','proxy','file','rotation-ease','save-as','reopen']){
 test('changed source cannot reach a writer: '+k,()=>{
  for(const [step,roto]of [['pre',true],['post',true],['post',false]]){
   const r=run(k,step,roto);A.equal(r.reached,false);A.ok(!r.response.ok);
   A.ok(['SHOT_CHANGED','SOURCE_CHANGED','JOB_FOREIGN'].includes(r.response.code),r.response.code+' '+r.response.error);
  }
 });
}
test('an edit after ordinary analysis is caught immediately before commit',()=>{
 const q=run('fx','late',false);A.ok(!q.reached);A.equal(q.response.code,'SOURCE_CHANGED');
});
test('playhead and unrelated off-window changes do not trigger false source conflicts',()=>{
 for(const k of ['move-playhead','irrelevant'])for(const r of [false,true])A.ok(run(k,'post',r).reached);
});
test('preview and selection polls do not enumerate source effects or masks',()=>{
 const {h,l}=scene();let count=0;const prop=h.B.property;
 h.B.property=function(k){if(k==='ADBE Effect Parade'||k==='ADBE Mask Parade')count++;return prop.call(this,k)};
 for(const action of ['status','selected'])good(h.dispatch(action,{boundId:l.id,compId:h.c.id}));A.equal(count,0);
});

