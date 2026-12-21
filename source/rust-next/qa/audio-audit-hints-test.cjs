'use strict';
// No CEP, filesystem mutation, public test WAV, or network required.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os');
const {wave}=require('../audio-core/qa/common.cjs');
const root=path.resolve(__dirname,'../Dove'),js=k=>path.join(root,'js',k+'.js');
const Audio=require(js('audio-analysis')),Timing=require(js('timing-plan')),Hints=require(js('audio-hints'));
const source=fs.readFileSync(js('audio-ui'),'utf8'),adapter=fs.readFileSync(js('audio-hints'),'utf8');
const copy=v=>JSON.parse(JSON.stringify(v));
const beat=[.2,.55,1,1.17,1.75,2.05,2.5,3,3.5,4,4.5,5,5.5,6,6.5,7,7.5];
const feature=Audio.analyze(wave(48000,8,beat),{frameDuration:1/30});
const wait=()=>new Promise(resolve=>setImmediate(resolve));
function windowTest({method='nearest',lengthMode='manual',module=Hints,noLoader=false,weak=false,frame=30,sourceFeature=feature,context,audition}={}){
 const nodes={},reads=[],events=[];
 function element(tag){
  const attrs={},callbacks={};
  let text='';
  return {tag,children:[],style:{},clientWidth:246,hidden:false,disabled:false,value:'',className:'',
   set textContent(x){text=String(x);this.children=[];},get textContent(){return text;},
   appendChild(v){this.children.push(v);if(v.id)nodes[v.id]=v;return v;},
   setAttribute(k,v){attrs[k]=v;},getAttribute(k){return attrs[k];},removeAttribute(k){delete attrs[k];},
   addEventListener(k,cb){(callbacks[k]??=[]).push(cb);},event(k){for(const fn of callbacks[k]||[])fn.call(this,{});}};
 }
 for(const k of ['beatBox','beatOffset','beatWave','beatSummary','bMinus','bPlus','beatAuto','beatSwitch','audioReload','audioSource','audioAnalyze'])nodes[k]=element('div');
 nodes.beatOffset.value='0';
 const state={session:'s',projectKey:'project',compId:5,frame,frameDuration:1/30,frameCount:240,origin:0,audioSource:'mix',beat:true,busy:false,locked:false};
 const w={AudioContext:context,document:{createElement:element,getElementById:k=>nodes[k]},setTimeout:fn=>fn(),DoveStudioState:()=>state,DoveTimingPlan:Timing};
 if(!noLoader){
  w.DoveTransport={root:()=>root};
  w.cep_node={require:name=>{
    reads.push(name);assert.equal(name,root+'/js/audio-runner.js');
    if(module instanceof Error)throw module;
    return {inspectHints(o){assert.equal(o.root,root);return module.inspect(o.features,o.context);}};
  }};
 }
 vm.runInNewContext(source,{window:w,console});
 const ui=w.DoveAudioUI;
 const f=copy(sourceFeature);
 if(weak){
   f.candidates=f.candidates.filter(t=>Math.abs(t.time-1)>.20||[30,35].includes(t.frame));
   const hit=f.candidates.find(t=>t.frame===30);assert(hit);
   hit.confidence=.59;assert(f.candidates.some(t=>t.frame===35&&t.confidence>=.6));
 }
 const ctx={frameDuration:1/30,cut:frame/30,pointer:frame/30,firstFrame:0,lastFrame:240};
 const info={context:ctx,signature:'x',sourceId:'mix',windowStart:0,windowEnd:8};
 const options={enabled:true,rule:method,lengthMode,frames:12,offsetFrames:0,presetPeak:50};
 const scope=()=>ui.snapshot({compId:state.compId,projectKey:state.projectKey},'mix');
 const rerender=()=>{
  const timing=Audio.plan(ctx,f.candidates,options);
  ui.render({scope:scope(),info,features:f,timing,audition});
 };
 rerender();
 const select=value=>{nodes.audioPick.value=value;nodes.audioPick.event('change');};
 const labels=()=>nodes.audioPick.children.map(t=>[t.value,t.textContent]);
 function snapshot(){
   const value=ui.selection(scope(),info,f);
   const opt={...options,...value};
   return copy({cue:ui.cue(),mode:value,timing:Audio.plan(ctx,f.candidates,opt),features:f,
      selected:nodes.audioPick.value,offset:nodes.beatOffset.value,choiceValues:labels().map(t=>t[0]),source:state.audioSource});
 }
 return {state,nodes,reads,events,ui,f,rerender,select,labels,snapshot};
}
function delay(){
 let resolve;const p=new Promise(r=>resolve=r);
 return {inspect:()=>p,finish:resolve};
}
test('direct anti-phase audio, module ABI, no waveform or candidate mutation',async()=>{
 const before=JSON.stringify(feature),ctx={frameDuration:1/30,frame:30,nearest:true,selected:feature.candidates[0].sample};
 const a=await Hints.inspect(feature,ctx),b=await Hints.inspect(feature,ctx);
 assert.deepEqual(a,b);assert.deepEqual(Object.keys(a),['pulse','weak']);
 assert(a.pulse.length&&a.pulse.every(x=>feature.candidates.some(v=>v.sample===x&&v.confidence>=.6)));
 assert.equal(JSON.stringify(feature),before);
});
for(const lengthMode of ['manual','auto'])test('explicit hint display and hide preserve all '+lengthMode+' timing fields and selected rule',async()=>{
 for(const rule of ['nearest','strongest']){
  const h=windowTest({lengthMode});
  if(rule==='strongest')h.select(rule);
  assert.equal(h.reads.length,0);assert.equal(h.labels().at(-1)[0],'hints');
  const before=h.snapshot(),labels=h.labels();
  h.select('hints');await wait();await wait();
  assert.equal(h.reads.length,1);assert.deepEqual(h.snapshot(),before);
  assert.equal(h.labels().at(-1)[1],'隐藏节拍提示');
  h.select('hints');assert.deepEqual(h.snapshot(),before);assert.deepEqual(h.labels(),labels);
 }
});
test('same frame weak event remains manual; display does not promote it or unlock a preview',async()=>{
 const h=windowTest({weak:true}),before=h.snapshot();
 assert.equal(before.cue.candidate,35);
 h.select('hints');await wait();
 assert(h.nodes.audioStamp.textContent.includes('指针同帧有弱拍'));
 assert.equal(h.labels().filter(x=>x[1].startsWith('同帧弱拍')).length,1);
 assert.deepEqual(h.snapshot(),before);
 const sample=h.f.candidates.find(a=>a.frame===30).sample;
 h.select(String(sample));assert.equal(h.ui.cue().target,null);
 assert(!h.nodes.audioStamp.textContent.includes('指针同帧有弱拍'));
 h.nodes.audioLock.event('click');
 const locked=h.snapshot();assert.equal(locked.cue.locked,30);
 h.select('hints');h.select('hints');await wait();
 assert.deepEqual(h.snapshot(),locked);assert.equal(h.nodes.audioPick.value,String(sample));
 assert(!h.labels().some(x=>x[1].startsWith('同帧弱拍')));
});
test('unaltered labels with no loader, missing optional module, asynchronous rejection and busy panel',async()=>{
 const plain=windowTest({noLoader:true});
 assert(!plain.labels().some(x=>x[0]==='hints'));
 for(const module of [Error('absent'),{inspect:async()=>{throw Error('unavailable');}}]){
   const h=windowTest({module}),before=h.snapshot();
   h.select('hints');await wait();assert.equal(h.labels().at(-1)[1],'重试节拍提示');
   assert.deepEqual(h.snapshot(),before);
 }
 const h=windowTest();h.state.busy=true;h.select('hints');assert.equal(h.reads.length,0);
 assert.equal(h.nodes.audioPick.value,'nearest');
});
test('wrong, truncated and symlink artifacts fail before compilation',async()=>{
 for(const reason of ['altered','short','link','missing']){
   let compiled=0;
   const env={module:{exports:{}},__dirname:path.dirname(js('audio-hints')),WebAssembly:{instantiate(){compiled++;}},require(name){
    if(name!=='fs')return require(name);
    return {lstat:(p,cb)=>cb(reason==='missing'?Error():null,{size:reason==='short'?1:36727,isFile:()=>true,isSymbolicLink:()=>reason==='link'}),
     readFile:(p,cb)=>cb(null,Buffer.alloc(36727))};
   }};
   vm.runInNewContext(adapter,env);
   await assert.rejects(env.module.exports.inspect(feature,{frame:30,frameDuration:1/30}));
   assert.equal(compiled,0);
 }
});
test('formerly valid source, composition, project, timebase, clock or frame changed while hints pending',async()=>{
 for(const [k,v] of Object.entries({session:'renewed',projectKey:'another',audioSource:'7',frame:31,compId:99,frameCount:241,frameDuration:1/25,origin:5,beat:false})){
  const m=delay(),h=windowTest({module:m});
  h.select('hints');h.state[k]=v;m.finish({pulse:[48000],weak:[]});await wait();
  assert.equal(h.ui.cue(),null);assert.equal(h.labels().length,0);assert.equal(h.nodes.audioStamp.textContent,'');
 }
 for(const [id,event] of [['audioReload','click'],['audioSource','change'],['beatSwitch','click']]){
   const m=delay(),h=windowTest({module:m});h.select('hints');h.nodes[id].event(event);
   m.finish({pulse:[48000],weak:[]});await wait();assert.equal(h.ui.cue(),null);assert.equal(h.labels().length,0);
 }
});
test('cancel, redraw, manual choice and offset change invalidate delayed output',async()=>{
 for(const what of ['cancel','redraw','offset','choose','strongest','lock']){
  const m=delay(),h=windowTest({module:m});
  h.select('hints');
  if(what==='cancel')h.select('hints');
  if(what==='redraw')h.rerender();
  if(what==='offset'){h.nodes.beatOffset.value='1';h.nodes.bPlus.event('click');}
  if(what==='choose')h.select(String(h.f.candidates.find(t=>t.frame===35).sample));
  if(what==='strongest')h.select('strongest');
  if(what==='lock')h.nodes.audioLock.event('click');
  const old=h.snapshot();m.finish({pulse:[48000],weak:[]});await wait();
  assert.deepEqual(h.snapshot(),old);assert.equal(h.labels().at(-1)[1],'查看节拍提示');
 }
});
test('invalid inputs, over-budget records and mismatched clocks rejected, no worker access',async()=>{
 const ctx={frame:30,frameDuration:1/30};
 for(const patch of [{windows:2},{abi:10004},{frameStep:.03},{timeOrigin:10},{sampleRate:99999},{sampleCount:1},{silent:true},
  {candidates:Array(193).fill(feature.candidates[0])},{envelope:[]},{candidates:[{...feature.candidates[0],confidence:NaN}]},
  {candidates:[{...feature.candidates[0],frame:350}]}]){
   await assert.rejects(Hints.inspect({...feature,...patch},ctx));
 }
 assert.deepEqual(await Hints.inspect({...feature,candidates:[]},ctx),{pulse:[],weak:[]});
 assert(!require.cache[require.resolve(js('audio-runner'))]);
});

function device(record){
 return class Context {
  constructor(){this.state='running';this.destination={};}
  createBuffer(total,count,rate){
   const channels=Array.from({length:total},()=>new Float32Array(count));
   return {duration:count/rate,rate,getChannelData:n=>channels[n]};
  }
  createBufferSource(){
   return {connect(){},disconnect(){},stop(){record.stopped++;},
    start(z,at,duration){assert.equal(z,0);record.ranges.push([Math.round(at*this.buffer.rate),Math.round(duration*this.buffer.rate)]);}};
  }
  close(){record.closed++;this.state='closed';}
 };
}
function fixture(hits,frame=37){
 const bytes=wave(48000,8,hits),pcm=Audio.decode(bytes),sourceFeature=Audio.analyze(bytes,{frameDuration:1/30});
 const record={stopped:0,closed:0,decodes:0,ranges:[]};
 const audition={timeOrigin:0,sampleRate:48000,frameCount:pcm.frameCount,expired:()=>false,
  decode(){record.decodes++;return pcm;}};
 const h=windowTest({frame,sourceFeature,audition,context:device(record)});
 return {...h,record,audition};
}
const hear=['audioHearBefore','audioHear','audioHearAfter'];
test('adjacent frame audition at exact half and ±1 sample uses integer targets including ±1-frame offset; expiry disables all starts',async()=>{
 for(const delta of [-1,0,1]){
  const sample=63200+delta;
  const {nodes,ui,record,audition,select}=fixture([sample/48000]);
  const frame=delta<0?39:40;
  assert.equal(ui.cue().candidate,frame);assert.match(nodes.audioStamp.textContent,/临界拍/);
  select('hints');await wait();await wait();
  for(const shift of [-1,0,1]){
   nodes.beatOffset.value=String(shift);nodes.beatOffset.event('change');
   assert.equal(ui.cue().target,frame+shift);
   for(const [i,k] of hear.entries()){
    const target=frame+shift+i-1;
    assert.equal(nodes[k].disabled,false);
    nodes[k].event('click');
    assert.deepEqual(record.ranges.at(-1),[target*1600,20160]);
    assert(nodes.audioStamp.textContent.includes('从 '+target+' 帧试听'));
    assert.equal(ui.cue().target,frame+shift);
   }
  }
  assert.equal(record.decodes,1);assert.equal(record.ranges.length,9);
  audition.onrelease();
  assert.equal(record.closed,1);assert.equal(record.stopped,record.ranges.length);
  for(const k of hear){assert(nodes[k].disabled);nodes[k].event('click');}
  assert.equal(record.ranges.length,9);assert(nodes.audioStamp.textContent.includes('重新分析可试听'));
 }
});
test('nearest three play from raw attack less 60 ms; no implicit lock, retained explicit lock until replacement, removed on source change',async()=>{
 const {nodes,ui,record,audition,select,snapshot}=fixture([32/30,39/30,42/30]);
 const raw=[1,2,3].map(i=>nodes['audioNear'+i]);assert(raw.every(b=>!b.disabled&&!b.hidden));
 const before=snapshot();
 for(const b of raw){
  b.event('click');
  assert.deepEqual(record.ranges.at(-1),[+b.getAttribute('data-sample')-2880,20160]);
  assert.deepEqual(snapshot().timing,before.timing);
 }
 select('nearest');nodes.audioLock.event('click');const lock=snapshot();
 assert.equal(lock.cue.locked,39);
 const alt=raw.find(b=>+b.getAttribute('data-sample')===42*1600);assert(alt);
 alt.event('click');assert.equal(nodes.audioLock.textContent,'改锁');assert.deepEqual(snapshot().timing,lock.timing);
 select('hints');await wait();await wait();assert.deepEqual(snapshot().timing,lock.timing);
 nodes.audioLock.event('click');assert.equal(ui.cue().locked,42);assert.equal(snapshot().timing.candidateFrame,42);
 nodes.audioSource.event('change');assert.equal(ui.cue(),null);assert.equal(nodes.audioStamp.textContent,'');assert.equal(record.closed,1);
 audition.onrelease();assert.equal(record.closed,1);for(const b of raw)b.event('click');assert.equal(record.ranges.length,4);
});
test('silence offers neither hint nor active audition',()=>{
 const {ui,record,nodes,labels}=fixture([]);
 assert(nodes.audioFine.hidden);assert(!labels().some(v=>v[0]==='hints'));
 for(const k of hear){assert(nodes[k].disabled);nodes[k].event('click');}
 assert.equal(record.ranges.length,0);assert(!ui.cue()?.target);
});
