'use strict';
// Compare the archived and trial dispatchers without AE. Both harnesses have virtual projects and virtual files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const [before,after]=process.argv.slice(2).map(v=>path.resolve(v));
const R=(base,f)=>require(path.join(base,f)),source=(base,f)=>fs.readFileSync(path.join(base,'Dove',f),'utf8');
function setup(base){
 const {edit}=R(base,'tests/host-harness.cjs'),a=R(base,'Dove/js/audio-analysis.js'),{wave}=R(base,'audio-core/qa/common.cjs');
 const e=edit(),c=e.c; c.time=2;e.A.hasAudio=true;e.A.audioEnabled=true;
 const state={session:e.g.DoveSession,project:e.g.DoveSession};
 const who=()=>({client:'0'.repeat(24),comp:c.id,frame:Math.round(c.time/c.frameDuration),...state});
 const req=()=>({compId:c.id,scope:'full',pair:true,expect:{time:c.time,projectKey:state.project},rust:{identity:who()}});
 function select(opts={}){
  const target=req(),audio={sourceId:opts.sourceId||'mix'};
  const check=e.dispatch('audioInspect',{...target,atPlayhead:true,audio});
  assert.ok(check.ok,check.error);
  const info=check.data;
  if(!info.available)return {info};
  const f=a.analyze(wave(48000,info.duration,[2.0,2.083333333333]),{timeOrigin:info.windowStart,frameDuration:c.frameDuration});
  const o={lengthMode:'manual',frames:12,offsetFrames:opts.offset||0};
  if(opts.lock)o.lockedSample=f.candidates.at(-1).sample;
  else o.rule=opts.rule||'nearest';
  const beat=a.plan(info.context,f.candidates,o);
  assert.ok(beat.synced);
  const proof={token:info.audioTicket,sourceId:info.sourceId,sampleRate:f.sampleRate};
  return {...target,atCti:true,beat,params:{master:opts.master||55},preset:{id:'bright',name:'test'},...(info.audioTicket?{audioProof:proof}:{})};
 }
 function prepare(q){ return e.dispatch('prepare',q); }
 function build(p,q,change){
  if(!p.ok||p.data.done)return p;
  const job=p.data.data.job;e.flushFrames();e.panelStills(job,{depth:false});
  if(change)change();
  return e.dispatch('build',{compId:c.id,job:job.id,params:q.params,preset:q.preset,rust:q.rust});
 }
 return {e,c,state,select,prepare,build,req};
}
function ui(base){
 const s={beat:true,session:'H',projectKey:'P',frame:48,compId:1,frameDuration:1/24,frameCount:192,origin:100,audioSource:'mix'};
 const window={DoveStudioState:()=>s,document:{getElementById:()=>null}};
 vm.runInNewContext(source(base,'js/audio-ui.js'),{window});
 const api=window.DoveAudioUI,scope=api.snapshot({compId:1,projectKey:'P'},'mix'),out={};
 for(const [k,value] of Object.entries({frameCount:193,origin:108000,frame:49,compId:2,projectKey:'p2',session:'h2',audioSource:'7',beat:false,frameDuration:1/30})){
  const prev=s[k];s[k]=value;out[k]=!api.valid(scope);s[k]=prev;
 }
 return out;
}
async function delayed(base){
 const script=source(base,'js/panel.js');
 const start=script.includes('var audioRequestId=')?script.indexOf('  var audioRequestId='):script.indexOf('  function renderAudioSources(list)');
 const end=script.indexOf('  // what the last analysis heard:',start);assert.ok(start>0&&end>start);
 const node={options:[],appendChild(o){this.options.push(o);},set textContent(x){this.options=[];}},calls=[];
 const state={connected:true,compId:1,projectKey:'P'},settings={beat:true,audioSource:42};
 const ctx={state,settings,PREVIEW:false,$:()=>node,el:(t,c,text)=>({text}),hostSession:()=> 'H',saveSettings(){},request:()=>new Promise(r=>calls.push(r))};
 vm.runInNewContext(script.slice(start,end),ctx);
 if('audioOwner' in ctx)ctx.audioOwner=ctx.sourceOwner();
 ctx.loadAudioSources();state.compId=2;state.projectKey='Q';ctx.loadAudioSources();
 calls[1]({sources:[{id:'mix',name:'current'},{id:42,name:'current42'}],projectKey:'Q',compId:2});await Promise.resolve();
 const reconfirmSameId=node.value==='';
 calls[0]({sources:[{id:'mix',name:'stale'}],projectKey:'P',compId:1});await Promise.resolve();
 const rejectedOld=!node.options.some(o=>o.text==='stale')&&settings.audioSource===42;
 ctx.loadAudioSources();ctx.loadAudioSources();
 calls[3]({sources:[{id:'mix',name:'newest'}]});await Promise.resolve();
 calls[2]({sources:[{id:'mix',name:'older'}]});await Promise.resolve();
 const newest=node.options.some(o=>o.text==='newest')&&!node.options.some(o=>o.text==='older');
 return {reconfirmSameId,rejectedOld,newest,sourceKept:settings.audioSource===42};
}
function shot(p){return {ok:p.ok,code:p.code||null,done:p.data?.done||false,peak:p.data?.cue?.peak??p.data?.data?.cue?.peak??null};}
async function compare(base){
 const changes={
  mute:h=>{h.e.A.audioEnabled=false;},stretch:h=>{h.e.A.stretch=150;},
  startTime:h=>{h.e.A.startTime=-1;},solo:h=>{h.e.B.solo=true;},
  duration:h=>{h.c.duration+=.5;},switchSource:(h,q)=>{if(q.audioProof)q.audioProof.sourceId=h.e.A.id;},
  client:(h,q)=>{q.rust.identity.client='a'.repeat(24);},lostProof:(h,q)=>{delete q.audioProof;},
  newerInspect:h=>{h.select();},badSample:(h,q)=>{q.beat.sample+=1;},
  staleSession:(h,q)=>{q.rust.identity.session='stale';}
 };
 const out={ui:ui(base),delayed:await delayed(base),prepare:{},build:{},valid:{},replacement:{}};
 for(const [key,change] of Object.entries(changes)){
  const h=setup(base),q=h.select();change(h,q); const p=h.prepare(q);
  out.prepare[key]={...shot(p),created:h.e.transitions().length};
 }
 for(const [key,change] of Object.entries(changes).slice(0,5)){
  const h=setup(base),q=h.select({lock:true}),p=h.prepare(q);assert.ok(p.ok&&!p.data.done,p.error);
  const b=h.build(p,q,()=>change(h,q));
  out.build[key]={...shot(b),created:h.e.transitions().length};
 }
 for(const [label,opts] of Object.entries({nearest:{},strongest:{rule:'strongest'},manualLock:{lock:true},offsetLock:{lock:true,offset:-1},single:{sourceId:20}})){
  const h=setup(base),q=h.select({...opts,sourceId:opts.sourceId?h.e.A.id:undefined}),p=h.prepare(q),b=h.build(p,q);
  out.valid[label]={...shot(b),expected:Math.round(q.beat.peak/h.c.frameDuration),created:h.e.transitions().length};
 }
 for(const mode of ['stale','healthy','reuse','legacyRefresh','legacyDirect']){
  const h=setup(base),q=h.select();
  if(mode==='legacyDirect'){delete q.rust;delete q.audioProof;}
  const p=h.prepare(q),b=h.build(p,q);assert.ok(b.ok,b.error);
  const layer=h.e.transitions()[0],original=layer.comment,id=layer.id;
  let r;
  if(mode==='legacyRefresh')r=h.e.refresh(id,h.c.id);
  else if(mode==='legacyDirect')r=b;
  else {
   const next=mode==='reuse'?q:h.select({lock:true,master:42});
   if(mode==='stale') h.e.A.audioEnabled=false;
   r=h.prepare(next);
  }
  out.replacement[mode]={...shot(r),unchanged:layer.comment===original,kept:h.e.transitions().some(l=>l.id===id)};
 }
 return out;
}
module.exports={compare,setup,ui,delayed};
if(require.main===module)(async()=>{
 const old=await compare(before),trial=await compare(after);
 const result={scope:'Mock AE only. Uses production JSX and a partial panel DOM.',old,trial};
 console.log(JSON.stringify(result,null,2));
 for(const k of ['mute','stretch','startTime','duration'])assert.ok(old.prepare[k].ok);
 assert.equal(old.prepare.solo.code,'PAIR_NEEDS_CUT');
 assert.equal(old.build.stretch.code,'SHOT_CHANGED');assert.equal(old.build.startTime.code,'SHOT_CHANGED');
 assert.ok(old.build.mute.ok&&old.replacement.stale.ok);
 for(const v of Object.values(trial.prepare))assert.ok(!v.ok&&v.code==='AUDIO_TARGET_CHANGED'&&!v.created);
 for(const v of Object.values(trial.build))assert.ok(!v.ok&&v.code==='AUDIO_TARGET_CHANGED'&&!v.created);
 for(const v of Object.values(trial.valid))assert.ok(v.ok&&v.peak===v.expected&&v.created===1);
 for(const key of ['stale','reuse']){
  const r=trial.replacement[key];assert.ok(!r.ok&&r.unchanged&&r.kept&&r.code==='AUDIO_TARGET_CHANGED');
 }
 assert.ok(trial.replacement.healthy.ok&&trial.replacement.healthy.done&&trial.replacement.legacyRefresh.ok&&trial.replacement.legacyDirect.ok);
 assert.ok(!old.ui.frameCount&&!old.ui.origin&&!old.delayed.rejectedOld);
 assert.ok(Object.values(trial.ui).every(Boolean)&&Object.values(trial.delayed).every(Boolean));
})().catch(e=>{console.error(e);process.exitCode=1;});
