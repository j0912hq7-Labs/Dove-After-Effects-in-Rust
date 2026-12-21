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
 const e=edit();stage(e);if(typeof extra==='function'){extra=extra(e)||{};if(typeof extra!=='object'||extra.constructor!==Object)extra={};}e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 ok(e.card(req));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),patch=(params,expected=read().sig)=>call('update',{params,expectSig:expected});
 const apply=(params)=>ok(patch(params));
 return {e,item,meta,layer,read,patch,apply};
}



const revised=["mist","ink","portal","slit","pip","supercar","burn","flash","leak","silhouette","liquid","wriggle","rgb","slices","lens","glow","match","matchleak"];
const inputs=[['Dove Run A','A'],['Dove Run B','B'],['A · 定格','A'],['B · 定格','B'],['B · 剪影','B'],['B · 开窗','B']];
const keys=h=>[h.e.A,h.e.B].map(l=>{const p=l.property('ADBE Time Remapping');return [l.source.id,l.inPoint,l.outPoint,l.timeRemapEnabled,l.audioEnabled,p.expression,...Array.from({length:p.numKeys},(_,i)=>[p.keyTime(i+1),p.keyValue(i+1)])]});
const clock=l=>l.property('ADBE Time Remapping').expression;
for(const card of revised)test(card+' uses real, muted sides of the time-remapped edit in a new transition',()=>{
 const h=host(card,2,d=>{d.A.audioEnabled=true;d.B.audioEnabled=true;d.B.hasAudio=true;});
 const original=keys(h),m=h.meta(),out=h.item('output'),fd=h.e.c.frameDuration;
 assert.equal(h.read().stills.inside,true);assert.equal(h.read().stills.heldPair,false);
 assert.equal(m.movingSides,1);assert.equal(m.solidPair,1);
 const expected={};
 for(const [name,key] of inputs){
   const l=out.layer(name),src=h.e[key];
   assert.equal(l.source.id,src.source.id,name);assert.equal(l.timeRemapEnabled,true);
   assert.equal(!!l.audioEnabled,false);assert.match(clock(l),/valueAtTime/);
   const fn=t=>vm.runInNewContext(clock(l),{time:t,Math,thisComp:{layer:()=>({effect:()=>()=>({valueOf:()=>100,valueAtTime:()=>100})})},thisProperty:{valueAtTime:t=>t}});
   const vals=Array.from({length:10},(_,i)=>fn(m.cut+(i-5)*fd));assert.equal(new Set(vals).size,10);
   assert.ok(vals.every((t,j)=>t>=src.inPoint-1e-6&&t<src.outPoint&&(!j||t>vals[j-1])),name);
   assert.ok(key==='A'?Math.max(...vals)<=m.cut-fd+1e-6:Math.min(...vals)>=m.cut-1e-6);
   if(expected[key])assert.deepEqual(vals,expected[key]);else expected[key]=vals;
 }
 for(const master of [0,13,93,100]){
  assert.equal(h.apply({master}).params.master,master);
  assert.equal(h.meta().uid,m.uid);
 }
 assert.deepEqual(keys(h),original);
});
for(const [label,change] of Object.entries({
 alpha:d=>d.A.source.mainSource.hasAlpha=true,
 proxy:d=>d.B.source.useProxy=true,
 masked:d=>d.B.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),
 overlay:d=>{const l=d.c.layers.add(new d.FootageItem('keep'));l.inPoint=1.94;l.outPoint=2.41;},
 mix:d=>d.B.property('ADBE Transform Group').property('ADBE Opacity').setValue(84),
 expression:d=>d.A.property('ADBE Time Remapping').expressionEnabled=true,
 uncertain:d=>d.A.property('ADBE Time Remapping').valueAtTime=t=>Math.abs(t-(2-2/24))<1e-5?401:t,
 matte:d=>d.B.hasTrackMatte=true,
 missingAlpha:d=>delete d.B.source.mainSource.hasAlpha
}))test('a '+label+' picture must use captured pixels, never direct unverified clip copies',()=>{
 const h=host('pip',2,change);assert.ok(!h.meta().movingSides);assert.ok(!h.read().stills.inside);
 const before=keys(h),m=h.meta(),k=h.item('output'),s=h.read().stills,fd=h.e.c.frameDuration;
 assert.equal(s.heldPair,false);assert.equal(s.captured,true);assert.equal(s.running,true);
 assert.ok(!k.layer('Dove Run A')&&!k.layer('Dove Run B'));
 assert.equal(m.rawSequence,true);assert.equal(m.running.mode,'captured');assert.ok(!m.solidPair);
 assert.equal(m.stills.last-m.stills.first+1,12);assert.equal(h.read().picture,'frames');
 for(const [name,side] of inputs.slice(2)){
  const layer=k.layer(name);assert.equal(layer.source.id,m.assets.seq);assert.equal(!!layer.audioEnabled,false);
  assert.equal(layer.timeRemapEnabled,true);assert.notEqual(layer.source.id,h.e[side].source.id);
  const evaluate=new vm.Script(clock(layer)),t=Array.from({length:45},(_,j)=>m.running.first+evaluate.runInNewContext({Math,time:m.window[0]+j*fd/4,thisComp:{layer:()=>({effect:()=>()=>({valueOf:()=>100,valueAtTime:()=>100})})}}));
  assert.ok(t.every((x,j)=>!j||x>t[j-1]),name);
  assert.ok(t.every(x=>side==='A'?x>=m.window[0]-1e-7&&x<=m.cut-fd+1e-7:x>=m.cut-1e-7&&x<=m.window[1]+1e-7),name);
 }
 assert.deepEqual(keys(h),before);
});
test('a shorter valid frame window retimes all copies without modifying the original source keys',()=>{
 const h=host('portal'),before=keys(h),pre=h.item('output'),frame=inputs.map(([k])=>clock(pre.layer(k)));
 const result=h.apply({durationFrames:10});assert.equal(result.params.durationFrames,10);
 const post=h.item('output');inputs.forEach(([k],i)=>assert.notEqual(clock(post.layer(k)),frame[i]));
 assert.deepEqual(keys(h),before);
});


for(const effect of ['portal','pip','match']){
 test(effect+' refresh keeps an existing static look static even if the footage now qualifies',()=>{
  // Load the legacy, non-CTI builder's original static pair metadata.
  const h=host(effect,2,d=>{delete d.A.source.mainSource.hasAlpha;d.select(d.A,d.B);return {atCti:false,expect:undefined};});
  assert.ok(!h.meta().motionV);
  assert.equal(h.read().stills.heldPair,true);h.e.A.source.mainSource.hasAlpha=false;
  const b=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(b.ok,b.error);
  assert.equal(b.data.stills.inside,false);assert.equal(b.data.stills.heldPair,true);
 });
 test(effect+' refresh of a new moving instance keeps the source clocks',()=>{
  const h=host(effect),before=keys(h),b=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(b.ok,b.error);
  assert.equal(b.data.stills.inside,true);assert.equal(b.data.stills.heldPair,false);
  assert.deepEqual(before,keys(h));
 });
}
for(const effect of ['flash','leak']){
 test(effect+' does not change the speed of the picture below the light',()=>{
  const h=host(effect);for(const key of ['A','B']){
   const p=h.item('output').layer('Dove Run '+key).property('ADBE Transform Group').property('ADBE Opacity');
   assert.equal(p.expression,'0;');
   assert.match(clock(h.item('output').layer(key+' · 定格')),/valueAtTime/);
  }
 });
}

for(const mode of ['captured','inside']) {
 for(const action of ['custom','disabled']) test(mode+' clock '+action+' survives light-only controls and refuses a destructive retime, refresh or replacement',()=>{
   const h=host('pip',2,d=>{if(mode==='captured')d.B.source.useProxy=true;});
   const m=h.meta(),q=()=>h.item('output').layer('B · 开窗').property('ADBE Time Remapping');
   assert.equal(m.running.mode,mode);assert.equal(q().expressionEnabled,true);
   if(action==='custom')q().expression='valueAtTime(time - 0.001);';else q().expressionEnabled=false;
   const original=[q().expression,q().expressionEnabled];
   h.apply({bloom:13});
   assert.equal(h.meta().params.bloom,13);
   assert.deepEqual([q().expression,q().expressionEnabled],original);
   const s=h.layer().comment,l=h.layer().id;
   assert.equal(h.patch({durationFrames:10}).code,'CUSTOM_REMAP');
   assert.equal(h.e.refresh(l,h.e.c.id).code,'CUSTOM_REMAP');
   assert.equal(h.e.dispatch('prepare',{preset:{id:'similar',name:'similar'},compId:h.e.c.id,atCti:true,pair:true,expect:{time:2},stack:false,frames:24,params:{}}).code,'CUSTOM_REMAP');
   assert.equal(h.layer().comment,s);assert.equal(h.layer().id,l);assert.deepEqual([q().expression,q().expressionEnabled],original);
 });
 test(mode+' clock changes during refresh are protected before the new layer can replace the old one',()=>{
  const h=host('portal',2,d=>{if(mode==='captured')d.B.source.useProxy=true;}),e=h.e;
  const r=e.dispatch('prepare',{compId:e.c.id,refreshId:h.layer().id});
  assert.ok(r.ok,r.error);const j=r.data.data.job;e.flushFrames();e.panelStills(j,{depth:false});
  const prop=h.item('output').layer('A · 定格').property('ADBE Time Remapping'),id=h.layer().id;
  prop.expression='value+0.001;';
  const receipt=e.dispatch('build',{job:j.id,compId:e.c.id,depth:false});
  assert.ok(!receipt.ok&&['CUSTOM_REMAP','SOURCE_CHANGED'].includes(receipt.code),JSON.stringify(receipt).slice(0,120));
  assert.equal(e.transitions().length,1);assert.equal(h.layer().id,id);assert.equal(prop.expression,'value+0.001;');
 });
}
test('composite length edits keep the old instance until a complete 20-frame replacement exists',()=>{
 const h=host('pip',2,d=>{d.B.source.useProxy=true;});
 const e=h.e,orig=h.layer().comment,uid=h.meta().uid;
 const r=h.patch({durationFrames:20});assert.equal(r.code,'NEEDS_FRAMES');
 assert.equal(h.layer().comment,orig);
 const b=e.refresh(h.layer().id,e.c.id,{frames:20,params:{durationFrames:20}});
 assert.ok(b.ok,b.error);const m=h.meta();assert.notEqual(m.uid,uid);
 assert.equal(m.params.durationFrames,20);assert.equal(m.stills.last-m.stills.first,19);
 assert.equal(h.item('seq')._frames,20);assert.equal(b.data.stills.captured,true);
});
for(const fault of ['proxy','moved','short','fps','par','alpha','middle'])test('captured sequence protects old instance from '+fault,()=>{
 const h=host('pip',2,d=>{d.B.source.useProxy=true;}),e=h.e,m=h.meta(),src=h.item('seq'),orig=h.layer().comment;
 assert.equal(h.read().state,'ready');
 switch(fault) {
   case 'proxy':src.useProxy=true;break;
   case 'moved':src.file=e.project.itemByID(m.assets.stillB).file;break;
   case 'short':src.duration-=e.c.frameDuration;break;
   case 'fps':src.frameDuration=1/30;break;
   case 'par':src.pixelAspect=1.25;break;
   case 'alpha':src.mainSource.alphaMode='IGNORE';break;
   case 'middle':{const f=[...e.disk.files.keys()].find(f=>/f_0*45\.png$/.test(f));assert.ok(f);e.disk.files.set(f,'short');}
 }
 assert.equal(h.read().code,'FRAMES_MISSING');assert.equal(h.patch({master:11}).code,'FRAMES_MISSING');
 assert.equal(h.layer().comment,orig);assert.equal(e.transitions().length,1);
});
test('a two-shot flash can pass the entire timeline through, without ever displaying two held shots',()=>{
 const h=host('flash',2,d=>{d.B.source.useProxy=true;}),m=h.meta();
 assert.equal(m.currentLight,1);assert.equal(h.read().stills.heldPair,false);
 assert.equal(m.stills.last-m.stills.first,1);assert.ok(!m.running);
 for(const name of ['A · 定格','B · 定格','B · 剪影','B · 开窗'])assert.equal(h.item('output').layer(name).enabled,false,name);
 const old=h.layer().comment;assert.equal(h.patch({match:55}).code,'NEEDS_FRAMES');assert.equal(h.layer().comment,old);
});
