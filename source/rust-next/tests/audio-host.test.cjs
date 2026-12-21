'use strict';
// 丝滑卡点's audio export (jsx/audio.jsx) through the host's entry point: with one track chosen, the others are muted for
// the export only and every switch ends as it was, a locked layer's too.
const test = require('node:test');
const assert = require('node:assert/strict');
const {edit} = require('./host-harness.cjs');

// AE's render queue, as much of it as audio.jsx uses: items, an AIFF template, the file written when an item renders.
// `rendered` records what each layer's audio and solo switches were while AE rendered.
function renderQueue(e) {
  const rq = {rendering:false, list:[], rendered:[], get numItems() { return this.list.length; }, item(i) { return this.list[i - 1]; }};
  rq.items = {add(c) {
    const om = {templates:['AIFF 48kHz'], file:null, postRenderAction:null, applyTemplate() {}, getSettings() { return {Format:'AIFF', 'Video Output':false, 'Audio Output':true}; }};
    const it = {comp:c, render:false, status:'QUEUED', om, setSettings() {}, outputModule() { return om; }, remove() { rq.list.splice(rq.list.indexOf(it), 1); },
      getSettings() { return {'Proxy Use':'Current Settings', Effects:'Current Settings', 'Solo Switches':'Current Settings'}; }};
    rq.list.push(it); return it;
  }};
  rq.render = () => {
    for (const it of rq.list) if (it.render) { rq.rendered.push(e.c._layers.map(l => [l.name, l.audioEnabled, l.solo].join(':'))); e.writeFile(it.om.file.fsName, 'FORM' + ' '.repeat(80)); it.status = 'DONE'; }
  };
  Object.assign(e.context, {GetSettingsFormat:{STRING:'STRING'}, PostRenderAction:{NONE:'NONE'}, RQItemStatus:{DONE:'DONE'}});
  e.project.renderQueue = rq;
  return rq;
}
// what AE does with a locked layer: any change is refused, even writing back the value it has
function lock(l) {
  for (const key of ['solo', 'audioEnabled']) {
    let v = l[key];
    Object.defineProperty(l, key, {get:() => v, set:x => { if (l.locked) throw Error('layer is locked'); v = x; }, configurable:true});
  }
  l.locked = true;
}

test('丝滑卡点 on one track: the others are muted for the export only, a locked one is unlocked for it and locked again', () => {
  const e = edit(), rq = renderQueue(e);
  for (const l of [e.A, e.B, e.C, e.D]) l.hasAudio = true;
  lock(e.C);
  e.select(e.B);
  const r = e.dispatch('audioRender', {compId:e.c.id, audio:{sourceId:e.B.id}});
  assert.equal(r.ok, true, r.error);
  assert.ok(r.data.file);
  assert.deepEqual(rq.rendered, [['A:false:false', 'B:true:false', 'C:false:false', 'D:false:false']], 'only B heard');
  for (const l of [e.A, e.B, e.C, e.D]) assert.equal(l.audioEnabled, true, l.name + ' is heard again');
  assert.equal(e.C.locked, true, 'C is locked again');
  assert.equal(rq.numItems, 0, 'the render queue as it was');
});

test('丝滑卡点 on the composition mix changes no switch at all', () => {
  const e = edit(), rq = renderQueue(e);
  for (const l of [e.A, e.B, e.C, e.D]) l.hasAudio = true;
  lock(e.A); lock(e.C);
  e.select(e.B);
  const r = e.dispatch('audioRender', {compId:e.c.id, audio:{sourceId:'mix'}});
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(rq.rendered, [['A:true:false', 'B:true:false', 'C:true:false', 'D:true:false']]);
});

test('the sound\'s signature follows the parameters of audio effects (Parametric EQ and Tone included) and only the switches of video ones', () => {
  const e = edit();
  for (const l of [e.A, e.B, e.C, e.D]) l.hasAudio = true;
  e.select(e.B);
  const sig = () => { const r = e.dispatch('audioInspect', {compId:e.c.id, audio:{sourceId:'mix'}}); assert.equal(r.ok, true, r.error); return r.data.signature; };
  const parade = e.B.property('ADBE Effect Parade'), eq = parade.addProperty('ADBE Param EQ'), tone = parade.addProperty('ADBE Tone'), blur = parade.addProperty('ADBE Gaussian Blur 2');
  eq.property('ADBE Param EQ-0001').setValue(3); tone.property('ADBE Tone-0001').setValue(440); blur.property('ADBE Gaussian Blur 2-0001').setValue(10);
  const s0 = sig();
  eq.property('ADBE Param EQ-0001').setValue(5); const s1 = sig(); assert.notEqual(s1, s0, 'an EQ change is a different sound');
  tone.property('ADBE Tone-0001').setValue(880); const s2 = sig(); assert.notEqual(s2, s1, 'a Tone change too');
  blur.property('ADBE Gaussian Blur 2-0001').setValue(40); assert.equal(sig(), s2, 'a blur value is not the sound\'s business');
  blur.enabled = false; assert.notEqual(sig(), s2, 'an effect switched off is seen (cheaply)');
});


// AE closes undo groups when the queue renders and warns if the requested
// relative start precedes the composition's nonzero displayStartTime.
for(const start of [0,3603.6,-10])test('audio respects a relative pickup at display start '+start,()=>{
 const e=edit(),rq=renderQueue(e),app=e.context.app;let level=0,levelInRender=null,job;
 e.c.displayStartTime=start;e.c.duration=14;e.c.time=6; e.select();e.A.hasAudio=true;e.A.outPoint=12;
 const n=e.project.numItems,orig=e.c.displayStartTime;
 const original=rq.render;rq.render=()=>{const it=rq.list.find(it=>it.render);
  job={source:it.comp,at:it.timeSpanStart,len:it.timeSpanDuration};levelInRender=level;original()};
 app.beginUndoGroup=()=>level++;app.endUndoGroup=()=>level--;
 const reply=e.dispatch('audioRender',{compId:e.c.id,atPlayhead:true,audio:{sourceId:'mix'}});
 assert.ok(reply.ok,reply.error);assert.ok(reply.data.available);assert.ok(job);
 assert.equal(levelInRender,0);assert.equal(level,0);assert.equal(e.c.displayStartTime,orig);assert.equal(e.project.numItems,n);
 assert.equal(rq.numItems,0);assert.ok(reply.data.windowStart>0);
 assert.equal(job.len,reply.data.pcmWindow.ticks/30720);
 assert.ok(job.len>=reply.data.duration&&job.len<reply.data.duration+1.001);
 if(start){
  assert.notEqual(job.source,e.c);assert.equal(job.at,0);assert.equal(job.source.displayStartTime,0);
  assert.equal(job.source.layer(1).source,e.c);assert.ok(Math.abs(job.source.layer(1).startTime+reply.data.pcmWindow.anchor)<1e-6);
 }else{assert.equal(job.source,e.c);assert.equal(job.at,reply.data.pcmWindow.anchor);}
});
test('a failed offset export restores prior queue, source flags and removes only its private comp',()=>{
 const e=edit(),rq=renderQueue(e);e.c.displayStartTime=3600;e.c.duration=13;e.c.time=5;
 for(const l of [e.A,e.B,e.C]){l.hasAudio=true;l.outPoint=11;}
 lock(e.C);e.C.enabled=false;
 const n=e.project.numItems,existing=rq.items.add(e.c);existing.render=true;let working;
 rq.render=()=>{working=rq.list[1].comp;throw Error('injected failure')};
 const x=e.dispatch('audioRender',{compId:e.c.id,atPlayhead:true,audio:{sourceId:e.B.id}});
 assert.equal(x.ok,false);assert.match(x.error,/injected/);assert.ok(working&&working!==e.c);
 assert.equal(e.project.numItems,n);assert.equal(e.c.displayStartTime,3600);assert.equal(rq.list.length,1);
 assert.equal(existing.render,true);assert.equal(rq.item(1),existing);assert.equal(e.C.locked,true);
 for(const l of [e.A,e.B,e.C])assert.equal(l.audioEnabled,true);
});


// Reproduced in AE 27.0x78 with the parent composition at 108153.
// Rendering a nested audio-only view moved the parent CTI back to zero.
for (const start of [0,3603.6,-10])for(const fail of [false,true])test('preserve subframe position after render '+[start,fail],()=>{
 const e=edit(),rq=renderQueue(e);
 e.c.displayStartTime=start;e.c.duration=14;e.c.time=5.105375;e.select();e.A.hasAudio=true;e.A.outPoint=12;
 const at=e.c.time,render=rq.render,n=e.project.numItems;
 rq.render=()=>{e.c.time=0;if(fail)throw Error('cancelled test');render()};
 const r=e.dispatch('audioRender',{compId:e.c.id,atPlayhead:true,audio:{sourceId:'mix'}});
 assert.equal(r.ok,!fail);if(fail)assert.match(r.error,/cancelled test/);
 assert.equal(e.project.numItems,n);assert.equal(e.c.displayStartTime,start);assert.equal(rq.numItems,0);assert.equal(e.c.time,at);
});
test('a rejected CTI restore is explicit and still cleans the temporary view',()=>{
 const e=edit(),rq=renderQueue(e);e.c.displayStartTime=3603.6;e.c.duration=14;e.c.time=6;e.A.hasAudio=true;e.A.outPoint=12;
 const render=rq.render,n=e.project.numItems;
 rq.render=()=>{render();Object.defineProperty(e.c,'time',{get(){return 0},set(x){},configurable:true})};
 const r=e.dispatch('audioRender',{compId:e.c.id,atPlayhead:true,audio:{sourceId:'mix'}});
 assert.equal(e.project.numItems,n);assert.equal(rq.numItems,0);assert.equal(r.ok,false);assert.equal(r.code,'AUDIO_CLEANUP');
});


for(const display of [0,108000])for(const pointer of [1,420,900,998])test('valid queue during whole export setup '+[display,pointer],()=>{
 const d=edit(),q=renderQueue(d),fd=100/2997,add=q.items.add;
 const c=d.c;c.frameDuration=fd;c.displayStartTime=display*fd;c.time=pointer*fd;c.duration=1000*fd;d.select();
 d.A.hasAudio=true;d.A.inPoint=0;d.A.outPoint=c.duration;
 let range=null;
 q.items.add=function(source){
  const entry=add(source);let start=0,len=source.duration;
  const check=()=>{if(start+len>source.duration || len<=0)throw Error('invalid timeSpan: would trigger a modal');};
  Object.defineProperties(entry,{
   timeSpanStart:{get(){return start},set(v){start=v;check()}},
   timeSpanDuration:{get(){return len},set(v){len=v;check()}}
  });
  return entry;
 };
 const original=q.render;q.render=()=>{const e=q.list[0];range={source:e.comp,start:e.timeSpanStart,len:e.timeSpanDuration};original()};
 const input={compId:c.id,atPlayhead:true,audio:{sourceId:'mix'}};
 const res=d.dispatch('audioRender',input);
 assert.ok(res.ok,res.error);assert.ok(range);
 const start=Math.max(0,pointer-119),end=Math.min(1000,pointer+119);
 assert.ok(Math.abs(res.data.windowStart-start*fd)<1e-8);assert.ok(Math.abs(res.data.duration-(end-start)*fd)<1e-8);
 const anchor=Math.floor(start*fd);
 assert.equal(range.len,res.data.pcmWindow.ticks/30720);
 assert.ok(range.len>=fd*end-anchor&&range.len-(fd*end-anchor)<.0003);
 if(display || end===1000) {
   assert.notEqual(range.source,c);assert.equal(range.start,0);
   assert.ok(range.source.duration-range.len>=fd*0.99);assert.equal(range.source.layer(1).outPoint,Math.min(range.len,c.duration-anchor));
   assert.equal(range.source.layer(1).startTime,-anchor);
 } else {assert.equal(range.source,c);assert.equal(range.start,anchor);}
 assert.equal(q.numItems,0);assert.equal(c.time,pointer*fd);assert.equal(c.duration,1000*fd);
});
