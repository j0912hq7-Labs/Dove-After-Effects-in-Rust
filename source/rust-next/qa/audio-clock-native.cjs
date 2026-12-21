'use strict';
// Dedicated ABI 10005 clock proof. Derived from audio-native.cjs but uses a
// unique ledger and exact sample/frame checks. Never replay unknown writes.
// Run one command only after the operator has opened the staged fixture.
// An existing intent with no receipt is never replayed. "recover" only reads.
const C=require('./controls.cjs');
const {fs,id,cfg,out,path,assert,js,wait,focus,until,click,probe,literal,main,log,ensure}=C;
const {make,original,cases,build,sha,ensureFile,verifyAudio}=require('./audio-clock-cases.cjs');
const oldCases=require('./audio-assets.cjs').cases;
const [op='status',caseId='v5-30-half',arg]=process.argv.slice(3);
assert.match(caseId,/^v5-(25|30|2997|499)-(minus|half|plus)$/);
const spec=cases[caseId.slice(3)];
assert.ok(Object.hasOwn(cases,caseId.slice(3)));assert.match(id,/^ae5\d\d$/);ensure(cfg.content);
assert.equal(path.basename(cfg.fixture),'fixture.aep');
assert.equal(path.dirname(cfg.fixture),out);
const official=cfg.officialProof||cfg.proof;
assert.equal(path.basename(official),id);
assert.equal(cfg.run,id);
assert.match(cfg.content,/^[a-f0-9]{8}$/);
// One local immutable ledger irrespective of DOVE_WRITE_LOCAL. archive-proof
// copies pending/audio/<content> as-is. A missing local ledger must never
// re-arm a previously dispatched test just because a new shell was opened.
const label=caseId+'-';
const archive=path.join(out,'pending','audio',cfg.content);
function localFolder(dir){
 if(!fs.existsSync(dir))fs.mkdirSync(dir);
 const s=fs.lstatSync(dir);assert.ok(s.isDirectory()&&!s.isSymbolicLink(),dir);
}
for(const dir of [out,path.join(out,'pending'),path.dirname(archive),archive])localFolder(dir);
const published=[path.join(official,'audio',cfg.content),path.join(path.dirname(official),'audio',id,cfg.content)];
function checkLedger(){
 for(const destination of published){
  if(!fs.existsSync(destination))continue;
  const d=fs.lstatSync(destination);assert.ok(d.isDirectory()&&!d.isSymbolicLink());
  for(const name of fs.readdirSync(destination)){
   if(!name.startsWith(label)&&!name.startsWith('audio-'+label))continue;
   if(!/\.(intent|receipt)\.json$/.test(name))continue;
   const here=path.join(archive,name),there=path.join(destination,name);
   assert.ok(fs.existsSync(here),'published ledger still exists. Do not re-dispatch '+name);
   for(const f of [here,there]){
    const s=fs.lstatSync(f);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1);
   }
   assert.equal(sha(fs.readFileSync(here)),sha(fs.readFileSync(there)),'receipt diverged '+name);
  }
 }
}
if(!['inspect','status','verify'].includes(op))checkLedger();
const sources=path.join(out,'audio-input-v5'),input=tag=>path.join(sources,'v5-'+ensure(tag)+'.wav');
const code=make(id,caseId,cfg.content,input);
const now=()=>new Date().toISOString();
const artifact=(stage,kind)=>path.join(archive,label+ensure(stage)+'.'+kind+'.json');
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2)+'\n',{flag:'wx'});
const hash=x=>sha(Buffer.from(JSON.stringify(x)));
const target=spec.hit===null?spec.pointer:spec.hit+spec.offset;
const changes=['create','aim','analyze','apply'];
function sourceAssets(){
 localFolder(sources);
 return spec.layers.map(([tag])=>{
  const bytes=build(tag);
  const file=ensureFile(input(tag),bytes);
  return {tag,file,sha:sha(bytes)};
 });
}
async function panel(){
 return js('(()=>{const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details(),d=id=>document.getElementById(id),t=id=>d(id)&&d(id).textContent||"";return {session:s.session,project:s.projectKey,comp:s.compId,frame:s.frame,busy:s.busy,editing:s.editing,uncertain:s.uncertain,locked:s.locked,beat:s.beat,scope:s.scope,silk:s.silk,shake:d("shakeSwitch").getAttribute("aria-checked")==="true",bound:s.bound&&s.bound.targetId,progress:p.progress,connected:p.connected,engine:r.alive,content:r.content,source:s.audioSource,library:p.page==="library",offset:Number(d("beatOffset").value),summary:t("beatSummary"),stamp:t("audioStamp"),sweep:t("audioSweepStatus"),cue:DoveAudioUI.cue(s),temp:window.cep_node.require("os").tmpdir(),journal:DoveTransport.journal().filter(x=>/^audio|prepare|build/.test(x.action))};})()');
}
function healthy(p){
 assert(p.connected&&p.engine&&p.content===cfg.content,'wrong or unavailable panel');
 assert(!p.busy&&!p.progress&&!p.uncertain&&!p.locked&&!p.editing,'panel busy, locked or receipt uncertain');
}
async function read(){
 const raw=await probe(code.read,{quiet:true});
 assert(!raw.rendering,'queue busy');
 raw.originalSha=hash(raw.original);delete raw.original;
 return raw;
}
async function idle(){
 await until('!DoveStudioState().busy&&!DovePanelInfo().progress',20000);
 const p=await panel();healthy(p);return p;
}
function baseUnchanged(before,after){
 assert.equal(after.originalSha,before.originalSha,'original layers changed');
 assert.equal(after.originalTime,before.originalTime,'original pointer moved');
 assert.deepEqual(after.queue,before.queue,'queue changed');
}
function validSources(f){
 assert.equal(f.source.length,2+spec.layers.length);
 const shots=f.source.filter(v=>v.shot);
 assert.equal(shots.length,2);
 // In AE an AV layer with no audio stream can report audioEnabled=true.
 assert.ok(shots.every(v=>v.precomp&&v.enabled&&!v.hasAudio));
 const a=shots.find(x=>x.name===code.name+'_A'),b=shots.find(x=>x.name===code.name+'_B');
 assert.ok(a&&b&&a.source!==b.source);
 assert.equal(Math.round(a.to/f.fd),spec.pointer);
 assert.equal(Math.round(b.from/f.fd),spec.pointer);
 assert.equal(f.frame,spec.pointer);assert.equal(f.active,f.id);assert(f.id&&f.id!==2);
 assert(Math.abs(f.fd-spec.d/spec.n)<1e-10,'composition frame rate drift');
 assert(Math.abs(f.origin-spec.origin)<f.fd/2);
 for(const [tag,start,stretch]of spec.layers){
  const v=f.source.find(x=>x.name===code.name+'_'+tag);
  assert(v&&v.locked&&v.heard&&v.hasAudio,tag);
  assert(Math.abs(v.start-start)<1e-6);
  assert.equal(v.stretch,stretch);
 }
}
function previous(stage){
 const data=load(artifact(stage,'receipt'));
 assert.equal(data.content,cfg.content);
 assert.equal(data.caseId,caseId);
 return data;
}
function anchored(f,p){
 assert.equal(p.comp,f.id);
 assert.equal(p.frame,f.frame);
 assert.equal(f.frame,spec.pointer);
 assert.equal(f.active,f.id);
}
function bound(stage,f,p){
 const root=previous('create').after;
 assert.equal(f.id,root.id);baseUnchanged(root,f);
 assert.deepEqual(f.source,root.source,'audio, edit, remap or source changed');
 if(stage!=='aim'){validSources(f);anchored(f,p);}
}
function sourceChoice(f){
 if(!spec.select)return 'mix';
 return f.source.find(x=>x.name===code.name+'_'+spec.select).id;
}
function validAnalysis(p,f,recordMeasurement=false){
 assert.equal(p.beat,!spec.off);assert.equal(p.shake,!!spec.shake);assert.equal(p.scope,'full');assert(!p.silk);
 if(spec.off)return;
 assert.equal(p.offset,spec.offset);
 assert.equal(String(p.source),String(sourceChoice(f)));
 if(spec.hit===null){
  assert.match(p.summary,/静音|没有可用|未找到/);
  assert.ok(!p.cue || p.cue.candidate===null);
 }else{
  assert(p.cue,'no measured cue');
  if(spec.crop){
   assert.equal(p.cue.windowStart,spec.crop.first);
   assert.equal(p.cue.windowEnd,spec.crop.end-1);
  }
  assert.match(p.stamp,/量化/);assert.match(p.stamp,/临界拍/);
  const stamp=p.stamp.match(/采样\s+([0-9.]+)\s*ms/),q=p.stamp.match(/量化\s+([+\-\d.]+)\s*ms/);
  assert(stamp&&q,'clock evidence missing');
  if(spec.crop&&recordMeasurement){
   assert.equal(p.cue.target,p.cue.candidate);
   assert.ok(Number.isInteger(p.cue.candidate));
   const ms=Number(stamp[1]),quant=Number(q[1]);
   const observed={sample:spec.sample,expectedOrigin:spec.crop.expectedOrigin,expectedLocal:spec.crop.local,
     observedSampleMs:ms,observedQuantizationMs:quant,driftSamples:(ms/1000-spec.seconds)*spec.sr,
     expected:spec.hit,observed:p.cue.candidate,actualFd:f.fd};
   observed.pass=observed.expected===observed.observed&&Math.abs(ms-spec.seconds*1000)<.001&&Math.abs(quant-spec.quantizationMs)<.006;
   return observed;
  }
  assert.equal(p.cue.candidate,spec.hit);
  assert.equal(p.cue.target,target);
  assert(Math.abs(Number(stamp[1])-1000*spec.seconds)<.001,'exported sample differs from source');
  assert(Math.abs(Number(q[1])-spec.quantizationMs)<.006,'wrong signed quantization');
 }
 if(spec.scan)assert.match(p.sweep,/4 窗.*8 个可靠拍/);
}
function validApplied(f){
 assert.equal(f.live.length,1);
 const m=f.live[0];
 assert.equal(m.preset,'flash');
 assert(m.active);
 if(spec.hit!==null){
  assert(m.timing&&m.timing.synced);
  assert.equal(m.timing.offsetFrames,spec.offset);
  assert.equal(m.peakFrame,target);
  assert.equal(Math.round(m.timing.peak/f.fd),target);
  assert.equal(Math.round(m.timing.cut/f.fd),spec.pointer);
  assert.equal(m.timing.candidateFrame,spec.hit);
  assert.equal(m.timing.sample,spec.crop?spec.crop.local:spec.sample,'expected the unchanged local 48 kHz sample index');
  assert(Math.abs(m.timing.sampleTime-spec.seconds)<1e-8,'source timestamp changed');
  assert(Math.abs(m.timing.quantizationMs-spec.quantizationMs)<.001,'signed timing mismatch');
  assert.equal(m.timing.rule,'nearest');assert.equal(m.timing.frames,12);
 }else{
  assert(!(m.timing&&m.timing.synced));
  assert.equal(m.peakFrame??m.anchorFrame??Math.round(m.cut/f.fd),target);
 }
 return m;
}
async function activate(id){
 await focus();
 await until('DoveStudioState().compId==='+Number(id)+'&&DoveStudioState().frame==='+spec.pointer+'&&!DoveStudioState().busy',24000);
}
async function toggle(id,on){
 const was=await js('document.getElementById('+JSON.stringify(id)+').getAttribute("aria-checked")==="true"');
 if(was!==on){
  await click('#'+id);
  await until('document.getElementById('+JSON.stringify(id)+').getAttribute("aria-checked")==='+JSON.stringify(String(on)));
 }
}
async function configure(f){
 const p=await idle();
 if(!p.library){await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');}
 if(p.scope!=='full'){await click('#scopeSeg [data-v="full"]');await until('DoveStudioState().scope==="full"');}
 await toggle('smoothSwitch',false);
 await toggle('shakeSwitch',!!spec.shake);
 await toggle('beatSwitch',!spec.off);
 if(spec.off)return;
 await click('#audioReload');
 const wanted=String(sourceChoice(f));
 await until('Array.from(document.getElementById("audioSource").options).some(x=>x.value==='+JSON.stringify(wanted)+')&&!DoveStudioState().busy');
 if(String((await panel()).source)!==wanted){
  // Change the standard select via its DOM event. The actual analysis
  // and transition card below receive real mouse down/up through CDP.
  await js('(()=>{const s=document.getElementById("audioSource");s.value='+JSON.stringify(wanted)+';s.dispatchEvent(new Event("change",{bubbles:true}));})()');
 }
 await click('#beatAuto');
 if(spec.offset)await click(spec.offset<0?'#bMinus':'#bPlus');
 await until('Number(document.getElementById("beatOffset").value)==='+spec.offset+'&&!DoveStudioState().busy');
}
function watchTemp(dir){
 const names=new Set(),warnings=[];
 let watcher;
 if(path.resolve(dir)!==path.resolve(cfg.temp))warnings.push('panel temp differs from isolated stage');
 else{
  try{
   watcher=fs.watch(dir,(event,name)=>{if(name&&/^DoveAudio-[0-9a-f]{32}$/.test(name))names.add(name);});
   watcher.on('error',e=>warnings.push(e.code||e.message));
  }catch(e){warnings.push(e.code||e.message);}
 }
 return async()=>{
  await wait(120);if(watcher)watcher.close();
  const observed=Array.from(names);
  return {observed,remaining:observed.filter(n=>fs.existsSync(path.join(dir,n))),warnings};
 };
}
async function screenshot(stage){
 const dest=path.join(archive,label+ensure(stage)+'.png');
 if(fs.existsSync(dest))return false;
 const answer=await C.call('Page.captureScreenshot',{format:'png',fromSurface:true},10500);
 fs.writeFileSync(dest,Buffer.from(answer.data,'base64'),{flag:'wx'});
 return true;
}
async function observe(stage,intent,temp,recovered){
 let clockMeasurement=null;
 const p=await idle(),f=await read();
 save(artifact(stage+'-observed-'+Date.now(),'audit'),{stage,content:cfg.content,caseId,p,f,spec,temp,recovered:!!recovered});
 assert.equal(p.session,intent.panel.session,'panel session changed');
 baseUnchanged(intent.before,f);
 if(stage==='create'){validSources(f);anchored(f,p);assert.equal(f.live.length,0);}
 else{
  bound(stage,f,p);
  if(stage==='aim')anchored(f,p);
  if(stage==='analyze'){
   assert.equal(f.live.length,0);clockMeasurement=validAnalysis(p,f,true)||null;
   if(!spec.off){
    const audio=p.journal.filter(x=>x.action==='audioInspect');
    assert.ok(audio.length&&audio.at(-1).code==='ok');
    assert.notEqual(JSON.stringify(audio),JSON.stringify(intent.panel.journal.filter(x=>x.action==='audioInspect')));
   }
  }
  if(stage==='apply'){
   const m=validApplied(f);
   assert.equal(p.bound,m.id);
   if(spec.off)assert.deepEqual(p.journal.filter(x=>x.action==='audioRender'),intent.panel.journal.filter(x=>x.action==='audioRender'));
  }
 }
 if(temp)assert.deepEqual(temp.remaining,[],'an observed temporary directory is still live');
 const result={time:now(),stage,content:cfg.content,caseId,spec,after:f,panel:p,temp,recovered:!!recovered};
 if(clockMeasurement)result.clockMeasurement=clockMeasurement;
 save(artifact(stage,'receipt'),result);
 if(clockMeasurement)console.log(JSON.stringify({clockMeasurement}));
 log(clockMeasurement&&!clockMeasurement.pass?'audio-clock-mismatch':'audio-verified',{caseId,stage,id:f.id,target,actual:f.live[0]?.peakFrame,remaining:temp?.remaining});
 if(['analyze','apply'].includes(stage))try{await screenshot(stage);}catch(e){log('audio-shot-missing',String(e));}
 console.log(JSON.stringify({caseId,stage,content:cfg.content,comp:f.id,frame:f.frame,cue:p.cue,live:f.live.length,peak:f.live[0]?.peakFrame,temp}));
}
async function run(stage){
 assert(changes.includes(stage));
 const file=artifact(stage,'intent');
 if(fs.existsSync(file)){
  if(fs.existsSync(artifact(stage,'receipt'))){console.log(stage,'already verified');return;}
  throw Error('Prior '+stage+' dispatch has no receipt. Inspect status or recover read-only. No resend.');
 }
 const p=await idle();
 const before=await read();
 if(stage==='create'){
  assert.equal(before.id,null,'QA composition already exists');
  if(before.active!==2){
   // A previous QA case can stay open, including the failed solid-only v1.
   // Verify the marker and the exact prior creation receipt before switching.
   const allowed=Object.keys(cases).map(k=>'v5-'+k).concat(Object.keys(oldCases).map(k=>'v2-'+k)).some(k=>{
    const expected='__DoveAudioQA_'+id+'_'+k;
    if(before.activeName!==expected)return false;
    const build=String(before.activeComment||'').slice((expected+' @ ').length);
    if(!/^[a-f0-9]{8}$/.test(build)||before.activeComment!==expected+' @ '+build)return false;
    const folder=path.join(out,'pending','audio',build);
    const row=path.join(folder,k+'-create.receipt.json');
    if(!fs.existsSync(row)||fs.lstatSync(folder).isSymbolicLink())return false;
    const stat=fs.lstatSync(row);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)return false;
    const record=load(row);
    return record.caseId===k&&record.content===build&&record.after.id===before.active&&record.after.name===expected;
   });
   assert.ok(allowed,'open the original copied fixture or an owned QA comp first');
  }
 }else{
  bound(stage,before,p);
  if(stage!=='aim')assert.equal(before.live.length,0,'an effect already exists');
  if(stage==='apply'){previous('analyze');validAnalysis(p,before);}
 }
 const assets=stage==='create'?sourceAssets():[];
 const intent={time:now(),id,stage,caseId,spec,before,panel:p,assets,content:cfg.content};
 save(file,intent);
 const finish=watchTemp(p.temp);
 let temp=null;
 try{
  if(stage==='create'||stage==='aim'){
   const reply=await probe(code[stage]);
   log('audio-native-reply',{caseId,stage,reply});
   await activate(reply.id);
  }else if(stage==='analyze'){
   await configure(before);
   if(!spec.off){
    const a=await idle();anchored(before,a);
    const old=JSON.stringify(a.journal.filter(x=>x.action==='audioInspect'));
    await click(spec.scan?'#audioScan':'#audioAnalyze');
    await until('JSON.stringify(DoveTransport.journal().filter(x=>x.action==="audioInspect"))!== '+
      JSON.stringify(old)+'&&!DovePanelInfo().progress&&!DoveStudioState().busy',spec.scan?300000:150000);
   }
  }else if(stage==='apply'){
   assert.ok(p.library,'open the Library first');
   await click('[data-card="flash"]');
   await until('DoveStudioState().bound&&!DovePanelInfo().progress&&!DoveStudioState().busy',150000);
  }
 }finally{
  temp=await finish();
  save(artifact(stage,'temp'),temp);
 }
 await observe(stage,intent,temp,false);
}
async function pixels(after){
 const stage=after?'after':'before';
 const p=await idle(),f=await read();bound('sample',f,p);
 if(spec.crop)assert.ok(previous('analyze').clockMeasurement?.pass,'clock mismatch recorded. No picture write or layer apply');
 if(after){validApplied(f);previous('apply');}else assert.equal(f.live.length,0);
 const frames=Array.from({length:5},(_,i)=>target+i-2);
 const paths=[];
 for(const frame of frames){
  const key='audio-'+caseId+'-'+stage+'-'+frame;
  const flag=path.join(archive,key+'.intent.json'),keyed=key+'-'+cfg.content+'.png';
  const file=path.join(out,fs.existsSync(flag)&&!load(flag).keyed?key+'.png':keyed);
  const dest=path.join(archive,key+'.png');
  if(!fs.existsSync(flag)){
   assert.ok(!fs.existsSync(file)&&!fs.existsSync(dest));
   save(flag,{caseId,stage,frame,content:cfg.content,source:f.id,at:now(),keyed:true});
   await probe(code.requireCase+'var file=new File('+literal(file.replace(/\\/g,'/'))+');'+
    'if(file.exists||qa.id!=='+f.id+'||!p.activeItem||p.activeItem.id!==qa.id||q.rendering)throw Error("capture target changed");'+
    'qa.saveFrameToPng('+frame+'*qa.frameDuration,file);return {frame:'+frame+',id:qa.id};');
  }else{
   const ticket=load(flag);
   assert.equal(ticket.source,f.id);assert.equal(ticket.frame,frame);
   assert.equal(ticket.content,cfg.content);assert.equal(ticket.stage,stage);
  }
  const deadline=Date.now()+60000;
  let valid=false;
  do{
   if(fs.existsSync(file)){
    const s=fs.lstatSync(file);
    assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size<3200000);
    try{
     const b=fs.readFileSync(file);
     if(b.length>80&&b.toString('hex',0,8)==='89504e470d0a1a0a'&&b.toString('hex',b.length-8)==='49454e44ae426082'){
      assert.equal(b.readUInt32BE(16),640);assert.equal(b.readUInt32BE(20),360);
      ensureFile(dest,b);valid=true;break;
     }
    }catch(e){if(!['EBUSY','EACCES','EPERM'].includes(e.code))throw e;}
   }
   await wait(85);
  }while(Date.now()<deadline);
  assert.ok(valid,'frame pending, inspect before resuming');
  paths.push(dest);
 }
 const final=await read();
 assert.equal(final.frame,f.frame);assert.deepEqual(final.source,f.source);baseUnchanged(f,final);
 console.log(JSON.stringify({caseId,stage,frames,paths}));
 if(after && process.env.CARGO_TARGET_DIR){
  const exe=path.join(process.env.CARGO_TARGET_DIR,'release/dove-pixel-proof.exe');
  const pairs=paths.map(file=>[file.replace('-after-','-before-'),file]);
  if(fs.existsSync(exe)&&pairs.every(pair=>fs.existsSync(pair[0]))){
   const raw=require('node:child_process').execFileSync(exe,[],{input:pairs.map(pair=>JSON.stringify(pair)).join('\n')+'\n',windowsHide:true,encoding:'utf8'});
   const stats=raw.trim().split(/\r?\n/).map((l,i)=>({...JSON.parse(l),frame:frames[i]}));
   assert.equal(stats.length,5);
   const peak=stats.reduce((a,b)=>a.dY>b.dY?a:b);
   const dest=artifact('light','measurement');
   ensureFile(dest,Buffer.from(JSON.stringify({target,measured:peak.frame,delta:peak.frame-target,stats},null,2)+'\n'));
   console.log('light',target,peak.frame,stats.map(v=>v.dY));
   assert(peak.dY>0&&peak.frame===target,'metadata and measured brightness differ');
  }
 }
}
main(async()=>{
 const engine=path.join(cfg.extension,'wasm','audio.wasm');
 assert.equal(sha(fs.readFileSync(engine)),'bfef953f12b32998f081ac91c51b333f0d67227b7a0293ab209b4f2daaf5de59','wrong installed audio ABI');
 if(!['status','verify','inspect','recover'].includes(op)){
   verifyAudio(spec.tag);
   const uncertain=fs.readdirSync(archive).filter(x=>/^v5-.+-(create|aim|analyze|apply)\.intent\.json$/.test(x)&&!fs.existsSync(path.join(archive,x.replace('.intent.','.receipt.'))));
   assert.deepStrictEqual(uncertain,[],'existing clock intent without receipt, inspect status or recover first');
   if(op==='measure'||op==='after'){
    assert(process.env.CARGO_TARGET_DIR&&fs.existsSync(path.join(process.env.CARGO_TARGET_DIR,'release/dove-pixel-proof.exe')),'build the pixel proof utility first');
   }
 }
 if(op==='inspect'){
  const p=await idle(),v=await probe(original,{quiet:true});
  v.sha=hash(v.baseLayers);delete v.baseLayers;
  const file=path.join(archive,'v5-inspect-'+Date.now()+'.json');save(file,{v,p,archive});
  console.log(JSON.stringify({file,v}));
 }else if(op==='status'||op==='verify'){
  const p=await panel();
  const f=p.busy||p.progress||p.uncertain ? null : await read();
  if(op==='verify'){
   healthy(p);assert(f);bound('verify',f,p);validApplied(f);
   save(path.join(archive,label+'verify-'+Date.now()+'.json'),{p,f});
  }
  console.log(JSON.stringify({p,f,stages:changes.map(stage=>[stage,fs.existsSync(artifact(stage,'intent')),fs.existsSync(artifact(stage,'receipt'))])}));
 }else if(op==='recover'){
  assert(changes.includes(arg));assert(!fs.existsSync(artifact(arg,'receipt')));
  const intent=load(artifact(arg,'intent'));
  assert.equal(intent.content,cfg.content);assert.equal(intent.caseId,caseId);
  const tmp=artifact(arg,'temp');
  await observe(arg,intent,fs.existsSync(tmp)?load(tmp):null,true);
 }else if(op==='boundary'){
   assert.ok(spec.crop,'boundary mode is only for the 499.5-frame crop fixture');
   await run('create');await run('analyze');
   const m=previous('analyze').clockMeasurement;
   assert.ok(m,'missing clock read-back');
   console.log(JSON.stringify({caseId,clockMeasurement:m,applied:false}));
   if(!m.pass)process.exitCode=3;
 }else if(op==='before'||op==='after')await pixels(op==='after');
 else if(op==='exercise'){
  for(const stage of ['create','analyze','apply'])await run(stage);
 }else if(op==='measure'){
  await run('create');await run('analyze');
  if(!fs.existsSync(artifact('apply','intent')))await pixels(false);
  await run('apply');await pixels(true);
 }else await run(op);
});
