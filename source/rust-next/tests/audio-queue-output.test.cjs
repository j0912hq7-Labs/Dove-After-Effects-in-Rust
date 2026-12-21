'use strict';
// Reproduces the observed 24-fps AE queue side effect only after assigning
// the output path. All file, composition and queue operations are in memory.
const test=require('node:test'),assert=require('node:assert/strict');
const {edit}=require('./host-harness.cjs'),T=require('../Dove/js/timing-plan');
const hz=30720,fd24=1/24;
function run({dt=fd24,frame=240,display=0,alter='',path='native',format='AIFF'}={}){
 const e=edit(),c=e.c,l=e.A;
 c.frameDuration=dt;c.time=30*dt;c.duration=Math.floor(21/dt+1e-6)*dt;c.displayStartTime=display;
 l.hasAudio=true;l.inPoint=0;l.outPoint=c.duration;e.select();
 const prior={count:e.project.numItems,time:c.time},traces=[],rows=[];
 let requested=null,foreign=null,rendered=null;
 function state(name,x){traces.push([name,...x]);}
 const rq={rendering:false,get numItems(){return rows.length;},item:i=>rows[i-1],items:{add(source){
  let a=0,n=source.duration,output=null,action=null;
  function range(){return [a,n];}
  function checked(x,y){
   assert(x>=0&&y>0&&x+y<=source.duration+1e-9,'no transient out-of-range write');
  }
  const om={
   templates:[format+' 48kHz'],applyTemplate(){},
   getSettings(){
    return {Format:output&&alter==='format'?'QuickTime':format,'Video Output':!!(output&&alter==='video'),'Audio Output':!(output&&alter==='mute')};
   },
   set file(f){
    output=f;state('file',range());
    if(alter==='move')a+=1/hz;
    if(alter==='trim')n-=1/(2*hz);
    if(alter==='foreign'){
      e.writeFile(f.fsName,'unrelated');foreign=f;
    }
   },
   get file(){
    if(!output||alter==='missing')return null;
    if(alter==='alias')return {fsName:output.fsName,alias:true};
    if(alter==='wrong')return {fsName:output.fsName+'.another'};
    if(alter==='case')return {fsName:output.fsName.replace('sound','Sound').replace('dove-audio','Dove-audio')};
    if(path==='copy')return new e.File(output.fsName);
    return output;
   },
   set postRenderAction(x){
    action=x;state('post-action',range());
    if(alter==='lateShift')n-=1/hz;
   },
   get postRenderAction(){return alter==='action'?'IMPORT':action;}
  };
  const m={render:false,status:'QUEUED',comp:source,setSettings(){},outputModule(){return om;},
   getSettings(){return {'Proxy Use':'Current Settings',Effects:'Current Settings','Solo Switches':'Current Settings'};},
   get timeSpanStart(){state('read-start',range());return a;},
   set timeSpanStart(v){
    checked(v,n);a=v;requested={start:v,span:n};
    // 08bc943c film-clock-04: 8+8/30720 becomes 8+7.5/30720.
    if(output&&v>0)n=Math.round(n*24*1024)/(24*1024);
    if(alter==='early')n-=1/hz;
    state('start',range());
   },
   get timeSpanDuration(){state('read-duration',range());return n;},
   set timeSpanDuration(v){checked(a,v);n=v;state('duration',range());},
   remove(){const i=rows.indexOf(m);assert.notEqual(i,-1);rows.splice(i,1);}
  };
  rows.push(m);return m;
 }},render(){
   const row=rows.find(v=>v.render);assert(row&&!rendered);const om=row.outputModule(1);
   assert.equal(om.postRenderAction,'NONE');assert(om.file&&!om.file.alias);
   rendered={start:row.timeSpanStart,span:row.timeSpanDuration,wrapped:row.comp!==c};
   state('render',[rendered.start,rendered.span]);
   e.writeFile(om.file.fsName,'FORM'+' '.repeat(88));row.status='DONE';
 }};
 Object.assign(e.context,{GetSettingsFormat:{STRING:'STRING'},PostRenderAction:{NONE:'NONE'},RQItemStatus:{DONE:'DONE'}});
 e.project.renderQueue=rq;
 const r=e.dispatch('audioRender',{compId:c.id,atPlayhead:true,expect:{time:c.time},audio:{sourceId:'mix',scanFrame:frame}});
 assert.equal(e.project.numItems,prior.count);assert.equal(rows.length,0);assert.equal(c.time,prior.time);
 assert.equal(c.displayStartTime,display);
 return {r,traces,requested,rendered,foreign};
}
test('film #15865 before moving the output: 245768 queue ticks must survive frame 240',()=>{
 const {r,traces,rendered,requested}=run();
 assert(r.ok,r.error+' '+JSON.stringify(traces));
 assert.deepEqual(requested,{start:6,span:245768/hz});
 assert.deepEqual(rendered,{...requested,wrapped:false});
 T.verifyWindow(r.data,r.data);
 const names=traces.map(t=>t[0]),at=k=>names.indexOf(k);
 assert(at('duration')<at('start'));assert(at('start')<at('file'));assert(at('file')<at('post-action'));
 for(const name of ['read-start','read-duration']){
  assert(names.slice(at('start')+1,at('file')).includes(name));
  assert(names.slice(at('post-action')+1,at('render')).includes(name));
 }
 assert.equal(names.filter(k=>k==='render').length,1);
});
test('the original and serialized clocks keep direct, tail and offset logical coverage with no extra render',()=>{
 for(const dt of [1001/24000,.04170837504171,1/24,.04166666666667,.04,1001/30000,.03336670003337,1/30,.02,1001/60000,.01668335001668,1/60]){
  const count=Math.floor(21/dt+1e-6),slots=T.scanWindows(count,dt);
  for(const [i,slot] of slots.entries()){
   const {r,rendered,traces}=run({dt,frame:slot.scanFrame,format:i%2?'WAV':'AIFF'});
   assert(r.ok,r.error+' '+[dt,i]);T.verifyWindow(r.data,r.data);
   assert.equal(r.data.windowStart,slot.first*dt);assert.equal(r.data.windowEnd,slot.last*dt);
   const w=r.data.pcmWindow;
   assert.equal(w.anchor,Math.floor(w.first+1e-9));
   assert.equal(rendered.start,w.wrapped?0:w.anchor);assert.equal(rendered.span,w.ticks/hz);
   assert.equal(traces.filter(t=>t[0]==='file').length,1);
  }
  const wrap=run({dt,frame:slots[1].scanFrame,display:3603.6});
  assert(wrap.r.ok,wrap.r.error);assert(wrap.rendered.wrapped);
 }
});
test('the first validation rejects a displaced range before assigning a path',()=>{
 const x=run({alter:'early'});assert.equal(x.r.code,'AUDIO_RANGE');assert(!x.rendered);
 assert(!x.traces.some(t=>t[0]==='file'));
});
for(const alter of ['move','trim','lateShift','wrong','alias','missing','action','format','video','mute','case','foreign']){
 test('reject a changed output before rendering and restore the queue: '+alter,()=>{
  const x=run({alter});assert(!x.r.ok,alter);assert.equal(x.rendered,null);
  assert.equal(x.r.code,['move','trim','lateShift'].includes(alter)?'AUDIO_RANGE':'AUDIO_TARGET_CHANGED');
  if(alter==='foreign'){assert.equal(x.foreign.exists,true);assert.equal(x.foreign.length,9);}
 });
}
