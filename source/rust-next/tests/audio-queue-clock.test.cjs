'use strict';
// Replays the AE 27 queue readback class on empty mock targets. Real audio exports are tested separately.
const test=require('node:test'),assert=require('node:assert/strict');
const {edit}=require('./host-harness.cjs');
const timing=require('../Dove/js/timing-plan.js');
const hz=30720,grid=t=>Math.round(t*hz)/hz;
const near=(v,e)=>assert.ok(Math.abs(v-e)<1e-9,'expected '+e+', got '+v);
function run({fd=100/2997,frame=900,display=0,read=grid,first=grid,alterTap=0,alterEnd=0,scan}={}){
 const d=edit(),c=d.c,l=d.A;
 c.frameDuration=fd;c.duration=1000*fd;c.displayStartTime=display;c.time=frame*fd;d.select();
 l.hasAudio=true;l.inPoint=0;l.outPoint=c.duration;
 const prior={count:d.project.numItems,time:c.time},rows=[];let rendered=null;
 const create=d.project.items.addComp;
 if(alterTap||alterEnd)d.project.items.addComp=(...args)=>{
  const x=create(...args),add=x.layers.add.bind(x.layers);
  x.layers.add=comp=>{
   const layer=add(comp);let value=layer.startTime;
   Object.defineProperty(layer,'startTime',{get(){return value+alterTap;},set(v){value=v;}});
   let end=layer.outPoint;
   Object.defineProperty(layer,'outPoint',{get(){return end+alterEnd;},set(v){end=v;}});
   return layer;
  };
  return x;
 };
 function sourceMargin(row){return row.comp.duration-row.timeSpanStart-row.timeSpanDuration;}
 const rq={rendering:false,get numItems(){return rows.length;},item:i=>rows[i-1],items:{add(source){
   const om={templates:['AIFF 48kHz'],applyTemplate(){},getSettings(){return {Format:'AIFF','Video Output':false,'Audio Output':true};}};
   let a=0,n=source.duration;
   const check=(x,y)=>{if(x<0||y<=0||x+y>source.duration+1e-9)throw Error('invalid transient queue range');};
   const row={render:false,status:'QUEUED',comp:source,setSettings(){},outputModule(){return om;},
    getSettings(){return {'Proxy Use':'Current Settings',Effects:'Current Settings','Solo Switches':'Current Settings'};},
    get timeSpanStart(){return a;},set timeSpanStart(t){check(t,n);a=first(t);},
    get timeSpanDuration(){return n;},set timeSpanDuration(t){check(a,t);n=read(t);},
    remove(){const i=rows.indexOf(row);assert.notEqual(i,-1);rows.splice(i,1);}};
   rows.push(row);return row;
 }},render(){
   const row=rows.find(v=>v.render);assert(row&&!rendered);
   rendered={start:row.timeSpanStart,length:row.timeSpanDuration,wrapped:row.comp!==c,
    tap:row.comp!==c?row.comp.layer(1).startTime:null,guard:sourceMargin(row)};
   d.writeFile(row.outputModule().file.fsName,'FORM'+' '.repeat(80));row.status='DONE';
 }};
 Object.assign(d.context,{GetSettingsFormat:{STRING:'STRING'},PostRenderAction:{NONE:'NONE'},RQItemStatus:{DONE:'DONE'}});
 d.project.renderQueue=rq;
 const audio={sourceId:'mix'};if(scan!==undefined)audio.scanFrame=scan;
 const r=d.dispatch('audioRender',{compId:c.id,atPlayhead:true,expect:{time:c.time},audio});
 assert.equal(rows.length,0);assert.equal(d.project.numItems,prior.count);assert.equal(c.time,prior.time);assert.equal(c.displayStartTime,display);
 return {r,rendered};
}
function refused(o){
 const {r,rendered}=run(o);assert.equal(r.ok,false);assert.equal(r.code,'AUDIO_RANGE');assert.equal(rendered,null);
}
test('219-frame logical tail has a whole-second anchor and a guarded integer queue end',()=>{
 const {r,rendered}=run();
 assert.ok(r.ok,r.error);near(r.data.duration,7.30730730730731);
 assert.equal(rendered.wrapped,true);assert.equal(rendered.start,0);near(rendered.tap,-26);
 near(rendered.length,(Math.ceil((1000*100/2997-26)*hz)+8)/hz);
 assert(rendered.guard>=100/2997-1e-9);timing.verifyWindow(r.data,r.data);
 near(r.data.windowStart,781*100/2997);near(r.data.windowEnd,1000*100/2997);
});
test('reject old unguarded AE spans, adjacent ticks, neighboring frames and off-grid readings',()=>{
 for(const read of [()=>7.30729166666667,()=>7.30732421875,t=>grid(t)+1/hz,t=>grid(t)-1/hz,t=>t+100/2997,t=>t-100/2997,t=>t+0.000012,t=>t-0.000012,()=>NaN,()=>-1,()=>Infinity])refused({read});
});
test('protect the first sample and clean up a displaced tap independently of range rounding',()=>{
 refused({frame:420,fd:1/30,first:t=>t+1/hz});
 refused({frame:420,fd:1/30,first:t=>t+1/48000});
 refused({frame:421,fd:1/25,display:90,alterTap:1/48000});
 refused({frame:900,alterEnd:-1/48000});
});
test('including exact-time readbacks leaves intact submicrosecond clock accuracy',()=>{
 const {r,rendered}=run({read:t=>t,frame:421});
 assert(r.ok,r.error);near(rendered.length,r.data.pcmWindow.ticks/hz);assert.equal(rendered.start,Math.floor(r.data.windowStart));
 assert.equal(rendered.wrapped,false);assert.equal(rendered.tap,null);
});
for(const [rate,fd] of [[24000/1001,.04170837504171],[24,.04166666666667],[25,.04],[2997/100,.03336670003337],
 [30000/1001,1001/30000],[30,.03333333333333],[50,.02],[60000/1001,1001/60000],[60,.01666666666667]]){
 test('integer boundary is stable across serialized frame durations at '+rate,()=>{
  const win=timing.scanWindows(9350,fd),radius=Math.floor(4*rate),stride=2*(radius-Math.ceil(rate));
  assert.equal(win[0].last,2*radius);assert.equal(win[1].first,stride);
  if(rate===30)assert.equal(win.length,52);
  assert.equal(win.at(-1).last,9350);
  for(const frame of [1,199,420,461,901,998]){
   const {r,rendered}=run({fd,frame});
   assert(r.ok,r.error);const start=Math.max(0,frame-radius)*fd,end=Math.min(1000,frame+radius)*fd;
   near(r.data.windowStart,start);near(r.data.windowEnd,end);near(r.data.duration,end-start);
   const m=r.data.pcmWindow,anchor=Math.floor(start+1e-9);
   assert.equal(m.clock,timing.mixClock);assert.equal(m.wrapped,rendered.wrapped);
   if(rendered.wrapped){near(rendered.tap,-anchor);assert.equal(rendered.start,0);assert(rendered.guard>=fd-1e-9);}
   else{near(rendered.start,anchor);near(grid(rendered.start),rendered.start);}
   near(rendered.length,m.ticks/hz);assert(rendered.length>end-anchor);
   assert(Math.abs(rendered.length-(end-anchor))<=9/hz+1e-9);
   timing.verifyWindow(r.data,r.data);
  }
 });
}
test('legitimate fractional rates near an integer stay fractional',()=>{
 const a=timing.scanWindows(9350,1/30.0001),b=timing.scanWindows(9350,1/29.9999);
 assert.equal(a[0].last,240);assert.equal(a[1].first,178);assert.equal(b[0].last,238);assert.equal(b[1].first,178);
});
test('scan index is distinct from target playhead when the grid forces a zero-based view',()=>{
 const {r,rendered}=run({fd:1/25,frame:37,scan:461,display:3599});
 assert(r.ok,r.error);assert.equal(r.data.scanFrame,461);near(r.data.windowStart,361/25);
 assert(rendered.wrapped);near(rendered.tap,-14);near(r.data.context.cut,37/25);
});
