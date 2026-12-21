'use strict';
// Run with node --test tests/audio-sweep-choice.test.cjs. No CEP, AE, device or disk audio.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const T=require('../Dove/js/timing-plan.js'),A=require('../Dove/js/audio-analysis.js'),{wave}=require('../audio-core/qa/common.cjs');
const code=fs.readFileSync(require.resolve('../Dove/js/audio-ui.js'),'utf8');
const rate=48000,fd=1/30,head=206,total=420;
function model(){
 const controls={};let heard=0;
 function node(){
  const events={};
  return {children:[],hidden:false,appendChild(n){this.children.push(n);if(n.id)controls[n.id]=n},
   setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},getBoundingClientRect:()=>({left:0,width:224}),
   addEventListener(k,fn){events[k]=fn},click(x){events.click.call(this,{clientX:x})}};
 }
 for(const k of ['beatBox','beatWave','beatSummary','beatOffset'])controls[k]=node();
 controls.beatOffset.value=0;
 const s={session:'test',projectKey:'p',compId:3,frame:head,frameDuration:fd,frameCount:total,origin:0,audioSource:'mix',beat:true};
 const window={DoveTimingPlan:T,DoveStudioState:()=>s,document:{getElementById:k=>controls[k],createElement:node},
  AudioContext:function(){heard++;throw Error('playback forbidden')}};
 vm.runInNewContext(code,{window});
 const u=window.DoveAudioUI,cue=()=>JSON.parse(JSON.stringify(u.cue()));
 return {d:controls,s,cue,played:()=>heard,show(r){u.render({...r,scope:u.snapshot(s,'mix')})}};
}
function fixture(){
 // Two 8 s scans and one centred 8 s focus. Deterministic antiphase decays, ~-29 dBFS.
 const b=wave(rate,14,[]),levels=[.051,.043,.032,.048,.036,.045,.043];
 for(let j=0;j<7;j++){
  const start=(196+j*5)*1600+800,hz=[80,155,315,570,1330,2780,3200][j],offset=(j+49)*.24;
  for(let i=0;i<5700;i++){
   const u=i/rate,env=Math.min(1,(i+1)/334)*Math.exp(-u*34);
   const v=Math.round(32000*levels[j]*env*(.73*Math.sin(2*Math.PI*hz*u+offset)+.27*Math.sin(2*Math.PI*hz*u*3.1)));
   b.writeInt16LE(v,44+(start+i)*4);b.writeInt16LE(-v,46+(start+i)*4);
  }
 }
 const sweep={frameDuration:fd,frameCount:total,duration:14,windows:0,signature:'all',events:[],envelope:[],checked:true};
 function take(center){
  const f=center-120,w=wave(rate,8,[]);b.copy(w,44,44+f*6400,44+(f+240)*6400);
  const context={cut:head*fd,pointer:head*fd,frameDuration:fd,firstFrame:0,lastFrame:total,trimmedStart:f>0,trimmedEnd:f+240<total};
  const info={frameCount:total,sourceId:'mix',signature:'local',cacheable:true,scanSignature:'all',scanFrame:center,
   windowStart:f*fd,windowEnd:(f+240)*fd,duration:8,context};
  const features=T.alignMix(A.analyze(w,{frameDuration:fd,timeOrigin:info.windowStart}),info);
  return {info,features};
 }
 for(const slot of T.scanWindows(total,fd)){
  const {info,features}=take(slot.scanFrame);T.appendWindow(sweep,slot,info,features);
 }
 const {info,features}=take(head),f=T.forWindow(features,info.context,info);
 const opts={enabled:true,frames:12,lengthMode:'manual',tempo:1,rule:'nearest',offsetFrames:0};
 const timing=A.plan(info.context,T.eligible(f,opts),opts);
 return {features:f,info,sweep,timing};
}
const original=fixture();
test('separately measured 211 and 212 cannot cross-select or replace a lock; exact 217 remains selectable',()=>{
 const {d,cue,show,played}=model(),frozen=JSON.stringify(original);
 show(original);
 const start=cue();assert.equal(start.target,206);assert.equal(start.locked,null);
 assert.deepEqual(start.candidates,[197,202,206,212,217,222,227]);
 d.audioSweep.click(113);
 assert.equal(d.audioSweepStatus.textContent,'总览 211 帧 · 本窗 212 帧 · 未换拍');
 assert.deepEqual(cue(),start);assert.equal(d.audioPick.value,'nearest');
 d.audioSweep.click(115);
 assert.equal(d.audioPick.value,'208801');assert.equal(cue().candidate,217);assert.equal(cue().target,null);
 assert.equal(d.audioSweepStatus.textContent,'217 帧 · 90% · 量化 +16.65 ms · 可锁拍');
 d.audioLock.click();const lock=cue();assert.equal(lock.target,217);assert.equal(lock.locked,217);
 d.audioSweep.click(113);assert.deepEqual(cue(),lock);assert.equal(played(),0);
 assert.equal(JSON.stringify(original),frozen);
});
test('closest same-frame sample wins over a nearer cross-frame and a further same-frame candidate. Exactly 12 ms stays outside',()=>{
 const {d,show,played}=model(),at=338410;
 const local=(p,conf)=>({sample:p-137600,time:p/rate,confidence:conf,strength:.7,kind:'beat'});
 const hit={time:at/rate,frame:212,confidence:.83,quantizationMs:1000*(212*fd-at/rate)};
 const pick=set=>{show({...original,sweep:{...original.sweep,events:[hit]},features:{...original.features,candidates:set,details:[]}});
  d.audioSweep.click(113);return d.audioPick.value};
 // The split is at sample 338400. 338398 and 338562 are both closer than 12 ms.
 assert.equal(pick([local(338398,.96),local(338640,.89),local(338562,.73)]),'200962');
 assert.match(d.audioSweepStatus.textContent,/^212 帧 · 73%/);
 assert.equal(pick([local(at+576,.90)]),'nearest');assert.match(d.audioSweepStatus.textContent,/移到该帧后分析/);
 assert.equal(pick([local(at+575,.90)]),String(at+575-137600));
 hit.time=338920/rate;
 assert.equal(pick([local(338640,.99),local(338872,.63)]),'201272');
 assert.match(d.audioSweepStatus.textContent,/^212 帧 · 63%/);assert.equal(played(),0);
});
test('a local measurement cannot revalidate a whole scan, including dynamic sources and identical local signatures',()=>{
 for(const before of [false,true])for(const after of [false,true])for(const signature of ['local','new']){
  const {d,show,cue}=model();
  show({...original,sweep:{...original.sweep,checked:before},info:{...original.info,cacheable:before}});
  assert.equal(d.audioSweep.hidden,false);
  if(!before)assert.match(d.audioSweepStatus.textContent,/不缓存动态音频/);
  show({...original,sweep:null,info:{...original.info,cacheable:after,signature,scanFrame:null,scanSignature:null}});
  const point=cue();assert.equal(point.target,206);assert.equal(d.audioSweep.hidden,true);
  d.audioSweep.click(115);assert.deepEqual(cue(),point);assert.equal(d.audioSweepStatus.textContent,'按合成长度，可中止');
 }
});
test('moving the pointer or changing the source invalidates both selection and map',()=>{
 for(const change of [{frame:207},{audioSource:'42'},{projectKey:'other'}]){
  const {s,d,show,cue}=model();show(original);Object.assign(s,change);
  assert.equal(cue(),null);assert.equal(d.audioSweep.hidden,true);assert.equal(d.audioStamp.textContent,'');
 }
});
