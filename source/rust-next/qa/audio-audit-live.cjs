'use strict';
// Explicit isolated live test only. No generation or save.
// node qa/audio-audit-live.cjs ae5xx inspect|create|analyze|restore|recover|verify tail EVIDENCE_DIR [recoverStep]
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {registered,guard}=require('./audio-audit-plan.cjs'),{sha,digest}=require('./audio-audit-predict.cjs');
const PLAN='61979135b6244a2f402644394e5314b9093bdbaa57dd1f0a4ac8a4eb728b473c';
const allowed=['tail','interior','guitarHit','guitarMiss'],stages=['create','analyze','restore'];
const now=()=>new Date().toISOString(),hash=x=>sha(Buffer.from(JSON.stringify(x)));
const q=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const save=(p,x)=>fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{flag:'wx'});
const load=p=>{guard(p);return JSON.parse(fs.readFileSync(p));};
function caseInfo(dir,id,content,which){
 assert.match(id,/^ae5\d\d$/);assert.match(content,/^[0-9a-f]{8}$/);assert(allowed.includes(which));
 const r=registered(dir);assert.equal(r.digest,PLAN);
 const spec=r.plan.specs[which],asset=r.plan.assets[spec.stem];
 const wav=path.join(r.inputs,asset.wav);guard(wav);assert.equal(digest(wav),asset.source.sha256);
 const name='__DoveRustMusic_'+id+'_'+content+'_'+which;
 return {id,content,which,wav,spec,name,mark:name+' @ '+PLAN.slice(0,16),bytes:asset.source.bytes,sha256:asset.source.sha256};
}
function fragment(s){
 const {name,mark,spec}=s,rate=spec.num/spec.den;
 const find=`
   var tag=${q(mark)},name=${q(name)},expected=${q(s.content)},fileToUse=new File(${q(s.wav.replace(/\\/g,'/'))});
   var rq=p.renderQueue,qa=null,recording=null,it,j,a,queue=[],root=[],shadow=[],active=p.activeItem;
   if(g.DoveContent!==expected)throw Error('different host content');
   if(rq.rendering)throw Error('queue busy');
   for(i=1;i<=p.numItems;i++){
     it=p.item(i);
     if(it.name==='__Dove_Audio_Window')shadow.push(it.id);
     if(it.name===name||it.comment===tag){
       if(qa||it.name!==name||it.comment!==tag||!(it instanceof CompItem))throw Error('ambiguous fixture');
       qa=it;
     }
     if(it.name===name+'_wav'||it.comment===tag+'_wav'){
       if(recording||it.name!==name+'_wav'||it.comment!==tag+'_wav'||!(it instanceof FootageItem))throw Error('ambiguous import');
       recording=it;
     }
   }
   for(i=1;i<=rq.numItems;i++){it=rq.item(i);queue.push([it.comp.id,!!it.render,Number(it.status),it.timeSpanStart,it.timeSpanDuration]);}
   for(i=1;i<=c.numLayers;i++){
    l=c.layer(i);root.push([l.id,l.source?l.source.id:null,l.inPoint,l.outPoint,l.startTime,l.stretch,!!l.enabled,!!l.audioEnabled,!!l.solo,!!l.locked,!!l.selected]);
   }
   if((!!qa)!==(!!recording))throw Error('partial fixture, inspect manually');
   if(qa){
     if(!recording.file||recording.file.fsName!==fileToUse.fsName||!recording.file.exists||recording.file.length!==${s.bytes})throw Error('audio changed');
     if(qa.width!==640||qa.height!==360||qa.numLayers!==1||Math.round(qa.duration/qa.frameDuration)!==${spec.total}||
       Math.abs(qa.frameDuration-${spec.fd})>1e-10||Math.abs(qa.displayStartTime)>1e-8)throw Error('QA duration/format changed');
     a=qa.layer(1);
     if(!a.source||a.source.id!==recording.id||a.name!==name+'_track'||!a.hasAudio||!a.audioEnabled||!a.locked||a.solo||
       a.stretch!==100||a.timeRemapEnabled||Math.abs(a.startTime)>1e-8||Math.abs(a.inPoint)>1e-8||Math.abs(a.outPoint-qa.duration)>0.00001)
       throw Error('audio layer changed');
   }
`;
 const read=find+`
   var win=null;
   if(qa){
      var oi=g.DoveAudio.inspect(qa,{time:qa.time},{sourceId:'mix'});
      win={available:oi.available,first:Math.round(oi.windowStart/qa.frameDuration),end:Math.round(oi.windowEnd/qa.frameDuration),source:oi.sourceId,
         seconds:oi.duration,signature:oi.signature,frameCount:oi.frameCount,selectedLayers:qa.selectedLayers.length,choices:oi.sources.length};
   }
   return {content:g.DoveContent,base:c.id,baseTime:c.time,baseLayers:root,queue:queue,temporary:shadow,items:p.numItems,
      active:active?active.id:null,activeFrame:active&&active instanceof CompItem?Math.round(active.time/active.frameDuration):null,
      id:qa?qa.id:null,frame:qa?Math.round(qa.time/qa.frameDuration):null,layer:qa?a.id:null,source:recording?recording.id:null,
      duration:qa?qa.duration:null,fd:qa?qa.frameDuration:null,win:win};
`;
 const create=find+`
   if(qa||!active||active.id!==c.id||shadow.length)throw Error('requires original copied fixture only');
   if(!fileToUse.exists||fileToUse.length!==${s.bytes}||fileToUse.alias)throw Error('public WAV unavailable');
   app.beginUndoGroup('Dove Rust Music QA '+name);
   try{
    qa=p.items.addComp(name,640,360,1,${spec.total}*${spec.fd},${rate});
    qa.comment=tag;
    if(Math.round(qa.duration/qa.frameDuration)!==${spec.total}||Math.abs(qa.frameDuration-${spec.fd})>1e-10)throw Error('clock drift');
    qa.displayStartTime=0;
    recording=p.importFile(new ImportOptions(fileToUse));recording.name=name+'_wav';recording.comment=tag+'_wav';
    a=qa.layers.add(recording);a.name=name+'_track';a.startTime=0;a.inPoint=0;a.outPoint=qa.duration;a.audioEnabled=true;
    if(a.selected)a.selected=false;
    a.locked=true;
    qa.openInViewer();qa.time=${spec.pointer}*qa.frameDuration;
    return {id:qa.id,layer:a.id,source:recording.id};
   }finally{app.endUndoGroup();}
`;
 const restore=v=>{
  assert(Number.isInteger(v.id)&&v.id>2&&Number.isInteger(v.layer)&&Number.isInteger(v.source));
  return find+`
   if(!qa||qa.id!==${v.id}||!active||active.id!==qa.id||a.id!==${v.layer}||recording.id!==${v.source}||shadow.length)throw Error('session changed');
   c.openInViewer();return {id:c.id};
`;
 };
 return {read,create,restore};
}
function stable(base,v){
 assert.equal(v.base,2);assert.equal(v.baseTime,base.baseTime);assert.equal(v.baseHash,base.baseHash,'original layer state changed');
 assert.deepEqual(v.temporary,[],'orphaned temporary view');assert.deepEqual(v.queue,base.queue,'queue affected');
 assert.equal(v.content,base.content);assert.equal(v.items,base.items+2,'unexpected project item count');
}
function valid(s,v){
 const a=s.spec;
 assert(v.id&&v.id!==2&&v.layer&&v.source&&v.win.available);
 assert.equal(v.frame,a.pointer);assert(Math.abs(v.fd-a.fd)<1e-10);
 assert.equal(v.win.first,a.first);assert.equal(v.win.end,a.end);assert.equal(v.win.frameCount,a.total);
 assert.equal(v.win.source,'mix');assert.equal(v.win.selectedLayers,0);
}
function result(s,p){
 const x=s.spec,c=p.cue,t=x.reference,source=x.nativePCM.manual12;
 assert(p.beat&&p.source==='mix');assert(c,'analysis receipt missing');
 assert.equal(c.windowStart,x.first);assert.equal(c.windowEnd,x.end-1);assert.equal(c.locked,null);
 const actual=c.candidate;
 assert(actual===null||Number.isInteger(actual));if(actual!==null)assert.equal(c.target,actual+p.offset);
 const raw=p.stamp.match(/采样\s+([0-9.]+)\s*ms/);
 const sampleMs=raw?Number(raw[1]):null;assert(actual===null||Number.isFinite(sampleMs));
 const picked=actual===null?null:actual-t.frame;
 return {reference:t,window:[x.first,x.end],rawSourceFrame:source.frame??null,selectedFrame:actual,
  frameDelta:picked,sourceDelta:actual!==null&&source.frame!==undefined?actual-source.frame:null,
  sampleMs,sampleDeltaMs:sampleMs===null?null:sampleMs-t.seconds*1000,offset:p.offset,target:c.target,
  rawFrameAgreement:actual!==null&&source.frame===actual,exactBeat:picked===0,
  role:'Live panel selection. Actual AE export may resample. Not a visual peak or listening score.'};
}
const panelExpr=`(()=>{
 const s=DoveStudioState(),d=id=>document.getElementById(id),p=DovePanelInfo(),r=DoveRust.details(),tx=id=>d(id)&&d(id).textContent||"";
 return {session:s.session,project:s.projectKey,comp:s.compId,frame:s.frame,busy:s.busy,locked:s.locked,uncertain:s.uncertain,editing:s.editing,
   page:p.page,progress:p.progress,content:r.content,connected:p.connected,alive:r.alive,source:s.audioSource,beat:s.beat,scope:s.scope,
   cue:DoveAudioUI.cue(s),offset:Number(d("beatOffset").value),stamp:tx("audioStamp"),summary:tx("beatSummary"),pick:d("audioPick")&&d("audioPick").value,
   temp:window.cep_node.require("os").tmpdir(),journal:DoveTransport.journal().filter(x=>/^audio|prepare|build/.test(x.action))};
})()`;
function healthy(s,v,p){
 assert(!p.locked&&!p.busy&&!p.progress&&!p.uncertain&&!p.editing,'panel unsettled');
 assert(p.connected&&p.alive&&p.session&&p.project&&p.content===s.content,'panel content or project changed');
 assert.equal(v.active,p.comp);assert.equal(v.activeFrame,p.frame);assert.equal(v.content,s.content);
 assert.equal(p.page,'library','open Library first');assert.equal(String(p.source),'mix','choose composition mix before running');
 assert.deepEqual(v.temporary,[]);
}
function where(dir,id,content){
 let folder=path.resolve(dir);
 for(const part of ['live',id,content]){
   folder=path.join(folder,part);
   if(!fs.existsSync(folder))fs.mkdirSync(folder);
   const st=fs.lstatSync(folder);assert(st.isDirectory()&&!st.isSymbolicLink()&&fs.realpathSync(folder)===folder);
 }
 return folder;
}
function launch(){
 const [id,op,which,arg,recover]=process.argv.slice(2);
 assert.match(id,/^ae5\d\d$/);assert(allowed.includes(which));
 assert(['inspect',...stages,'recover','verify'].includes(op));
 if(op==='recover')assert(stages.includes(recover));else assert.equal(recover,undefined);
 assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const lab=path.resolve(process.env.DOVE_LAB);assert.equal(fs.realpathSync(lab),lab);
 assert.equal(lab,'C:\\DoveLab\\RN20261219');
 const out=path.join(lab,id),dir=path.resolve(arg);
 assert.equal(fs.realpathSync(out),out);assert.equal(fs.realpathSync(dir),dir);
 const cfg=load(path.join(out,'cep-stage.json'));
 assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.run,id);assert.equal(cfg.output,out);
 const s=caseInfo(dir,id,cfg.content,which),code=fragment(s),script=digest(__filename);
 const folder=where(dir,id,cfg.content);
 const record=(k,x)=>path.join(folder,which+'.'+k+'.'+x+'.json');
 const read=(stage,kind='receipt')=>{
  const x=load(record(stage,kind));
  assert.equal(x.id,id);assert.equal(x.which,which);assert.equal(x.plan,PLAN);assert.equal(x.content,s.content);
  assert.equal(x.stage,stage);assert.equal(x.asset,s.sha256);
  return x;
 };
 const meta=stage=>({utc:now(),stage,id,which,content:s.content,script,plan:PLAN,asset:s.sha256});
 if(op==='verify'){
  const b=read('create','intent'),create=read('create'),a=read('analyze'),r=read('restore');
  for(const x of [create,a,r]){
    assert.equal(x.intent,hash(read(x.stage,'intent')));stable(b.host,x.host);valid(s,x.host);
    assert.equal(x.host.id,create.host.id);assert.equal(x.panel.session,b.panel.session);
  }
  assert.equal(r.panel.comp,2);assert.equal(r.panel.beat,b.panel.beat);
  assert.deepEqual(result(s,a.panel),a.measurement);
  console.log(JSON.stringify({which,content:s.content,restored:true,measurement:a.measurement,watched:a.temp}));return;
 }
 const C=require('./controls.cjs');
 const panel=()=>C.js(panelExpr);
 const host=async()=>{
  const v=await C.probe(code.read,{quiet:true});
  v.baseHash=hash(v.baseLayers);delete v.baseLayers;return v;
 };
 const idle=async()=>{
  await C.until('!DoveStudioState().busy&&!DovePanelInfo().progress',22000);
  const p=await panel(),v=await host();healthy(s,v,p);return {host:v,panel:p};
 };
 const baseline=()=>{
  const b=read('create','intent');assert.equal(b.host.active,2);assert.equal(b.host.id,null);
  return b;
 };
 const bound=(b,v,p,stage)=>{
  stable(b.host,v);valid(s,v);assert.equal(p.session,b.panel.session);
  if(stage!=='create'){
   const t=read('create').host;
   for(const k of ['id','source','layer','frame','duration','fd'])assert.equal(v[k],t[k]);
   assert.deepEqual(v.win,t.win,'source window signature changed');
  }
  assert.equal(v.active,stage==='restore'?2:v.id);
 };
 const activate=async(id,frame)=>{
  await C.focus();
  await C.until('DoveStudioState().compId==='+Number(id)+'&&DoveStudioState().frame==='+Number(frame)+'&&!DoveStudioState().busy',25000);
 };
 const beat=async value=>{
  if(!!(await panel()).beat!==value){
   await C.click('#beatSwitch');
   await C.until('DoveStudioState().beat==='+String(value)+'&&!DoveStudioState().busy',12000);
  }
 };
 const observe=async(stage,intent,recovered,temp)=>{
  const v=await idle(),x={...meta(stage),intent:hash(intent),recovered,temp,...v};
  save(record(stage,'observed-'+Date.now()),x);
  const p=v.panel,b=baseline();
  bound(b,v.host,p,stage);
  if(stage==='analyze'){
   const journal=(p,a)=>JSON.stringify(p.journal.filter(r=>r.action===a));
   assert.notEqual(journal(p,'audioInspect'),journal(intent.panel,'audioInspect'),'no new inspection');
   assert.notEqual(journal(p,'audioRender'),journal(intent.panel,'audioRender'),'no observed new render');
   assert(!p.pick||p.pick==='nearest','not the default chooser');
   if(temp)assert.deepEqual(temp.remaining,[]);
   x.measurement=result(s,p);
  }else if(stage==='restore'){
   assert.equal(v.host.active,2);assert.equal(p.beat,b.panel.beat);
   assert.equal(p.frame,b.panel.frame);assert.equal(p.source,b.panel.source);assert.equal(p.offset,b.panel.offset);
   assert(!p.cue,'stale analysis still visible on original');
  }
  save(record(stage,'receipt'),x);
  console.log(JSON.stringify({which,stage,recovered,active:p.comp,frame:p.frame,fixture:v.host.id,measurement:x.measurement,temp}));
 };
 C.main(async()=>{
  if(op==='inspect'){
   const v=await idle();console.log(JSON.stringify({id,which,content:s.content,plan:PLAN,host:v.host,page:v.panel.page,beat:v.panel.beat,priorCue:!!v.panel.cue,
     status:stages.map(k=>[k,...['intent','receipt'].map(kind=>fs.existsSync(record(k,kind)))])}));return;
  }
  const stage=op==='recover'?recover:op;
  assert(!fs.existsSync(record(stage,'receipt')),'receipt already exists, refusing replay');
  if(op==='recover'){
   const intent=read(stage,'intent'),f=record(stage,'temp');
   await observe(stage,intent,true,fs.existsSync(f)?load(f):null);return;
  }
  assert(!fs.existsSync(record(stage,'intent')),'prior dispatch uncertain. Only inspect, then recover.');
  const before=await idle(),p=before.panel,v=before.host;
  if(stage==='create'){
    assert.equal(v.id,null);assert.equal(v.active,2);assert(!p.cue,'an existing analysis is active');
    for(const k of stages.slice(1))assert(!fs.existsSync(record(k,'intent')));
  }else{
    bound(baseline(),v,p,'analyze');
    assert(!fs.existsSync(record('restore','intent')),'already restoring');
    if(stage==='analyze')assert(!p.cue,'unexpected existing analysis');
    else if(fs.existsSync(record('analyze','intent')))read('analyze');
  }
  assert.equal(digest(s.wav),s.sha256);
  const intent={...meta(stage),...before};
  save(record(stage,'intent'),intent); // after this, never re-dispatch an uncertain operation
  let temp=null;
  if(stage==='create'){
   const r=await C.probe(code.create,{quiet:true});save(record(stage,'reply'),r);await activate(r.id,s.spec.pointer);
  }else if(stage==='restore'){
   const b=baseline();await beat(!!b.panel.beat);
   const r=await C.probe(code.restore(v),{quiet:true});save(record(stage,'reply'),r);await activate(2,b.panel.frame);
  }else{
   await beat(true);
   const active=await idle();bound(baseline(),active.host,active.panel,'analyze');
   assert.equal(path.resolve(active.panel.temp),path.resolve(cfg.temp),'only isolated temporary directories accepted');
   const names=new Set(),warnings=[];
   const watch=fs.watch(cfg.temp,(ev,n)=>{if(n&&/^DoveAudio-[0-9a-f]{32}$/.test(n))names.add(n);});
   watch.on('error',e=>warnings.push(e.message));
   try{
    const old=JSON.stringify(active.panel.journal.filter(t=>t.action==='audioInspect'));
    await C.click('#audioAnalyze');
    await C.until('JSON.stringify(DoveTransport.journal().filter(x=>x.action==="audioInspect"))!=='+q(old)+'&&!DovePanelInfo().progress&&!DoveStudioState().busy',150000);
   }finally{
    await C.wait(140);watch.close();
    const observed=Array.from(names);
    temp={observed,remaining:observed.filter(n=>fs.existsSync(path.join(cfg.temp,n))),warnings};
    save(record(stage,'temp'),temp);
   }
  }
  await observe(stage,intent,false,temp);
 });
}
module.exports={caseInfo,fragment,stable,valid,healthy,result,panelExpr,PLAN};
if(require.main===module){os.setPriority(0,10);launch();}
