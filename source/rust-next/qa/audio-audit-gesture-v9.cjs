'use strict';
// Optional operator only, scoped to ae501. The default controls do NOT play sound.
// Creation and restore switch views only inside the staged fixture. Every mutating
// stage gets a durable unique intent before any click, key or host operation.
// Unknown operations have read-only recovery. No render of a visual effect,
// desktop audio capture, microphone access, volume change or system setting change.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');

const F=require('./audio-audit-gesture-v8-cases.cjs');
const {locks,checked,folder}=F;
const PLAN='c4719659a279a4fafb8eaf573148ee1e963df51116bb943488b7dc2b279a45ce';
const V8PLAN='4d90a8d483d9e1cb8d3fcd6931b089ef3319fd48867947472010122b4b750051';
const INDEX='6d826dd068c6f28066679b85845960e54cef031209508013872dfb63799a2f81';
function space(dir){
 const d=F.space(dir),study=folder(path.join(d.root,'integer-anchor-v9'));
 return {...d,study,v8:d.out,out:folder(path.join(study,'field'))};
}
function checkContent(v){
 assert.match(v||'',/^[a-f0-9]{8}$/,'set DOVE_AUDIO_CONTENT to the exact new lab build');
 assert(!['bca35d06','ecb82ae2'].includes(v),'reserved counterexamples');
 return v;
}
function checkedProduct(root,d){
 const p=load(checked(d.out,'plan.json',PLAN));
 assert.equal(p.schema,'DoveGesture-v9');assert.equal(p.inputs.v8Plan,V8PLAN);
 const old=load(checked(d.v8,'plan.json',V8PLAN));
 assert.equal(Object.keys(p.programs).length,10);
 assert.deepEqual(Object.keys(p.programs).sort(),Object.keys(old.programs).sort());
 for(const [k,v] of Object.entries(p.programs))checked(root,k,v);
 return p.programs;
}
function checkedLab(arg,content){
 const d=space(arg);checkContent(content);
 const frozen=path.join('C:\\DoveLab\\RN20261219','backup',content,'Dove');
 const programs=checkedProduct(frozen,d);
 assert.deepEqual(checkedProduct(path.resolve(__dirname,'../Dove'),d),programs);
 return programs;
}

const {guard}=require('./audio-audit-plan.cjs'),{digest,sha}=require('./audio-audit-predict.cjs');
const {fragment,stable,valid,healthy,panelExpr}=require('./audio-audit-live.cjs');
const G=require('./audio-audit-gesture.cjs');
const {scope,panel,allowed,confirmHost,validate,decide,begin,finish,checkChoice,controls,playback,order}=G;

const pinned={
 'audio-audit-gesture.cjs':'7490edfa18350a09f1db9372b0a610c057bee1429b8724e9911ad16b3e963688',
 'audio-audit-gesture-v8-cases.cjs':'3b3c33270544862a1b4adc742e67f334f6ca15b00215d80b9356ab7e332251de',
 'audio-audit-live.cjs':'e4b04f8d83f95de6af3625c9ef3c4ce69e3281e537cbf1aba322a1f554d1aef6',
 'audio-audit-hints-native.cjs':'fe83f42b2dbad6dfadd10a3b3fcdd7e4966ed9e9376b6214d366f3a7fdc078a9'
};
const quote=JSON.stringify,hash=v=>sha(Buffer.from(quote(v))),now=()=>new Date().toISOString();
function load(p){guard(p);return JSON.parse(fs.readFileSync(p,'utf8'));}
function save(p,x){fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{flag:'wx'});}
function args(argv){
 const [id,op,key,arg,opt,extra]=argv;
 assert.equal(id,'ae501');assert.equal(argv.length,opt===undefined?4:5);
 assert(Object.hasOwn(locks,key)&&arg&&!extra);
 assert(['inspect','verify','controls','recover','retire',...order].includes(op));
 if(playback.includes(op))assert.equal(opt,'--play','P1–P5 each require the explicit --play option');
 else if(op==='recover')assert(order.includes(opt));
 else if(op==='retire')assert(['analyze',...controls,...playback,'nearest'].includes(opt));
 else assert.equal(opt,undefined);
 return {id,op,key,arg,opt};
}
function fixture(dir,key,content){
 const d=space(dir);checkContent(content);for(const [k,v] of Object.entries(pinned))checked(__dirname,k,v);assert(Object.hasOwn(locks,key));
 checked(d.out,'plan.json',PLAN);
 const plan=load(checked(d.v8,'plan.json',V8PLAN)),cfg=plan.cases[key];
 assert.equal(plan.script,digest(require.resolve('./audio-audit-gesture-v8-cases.cjs')));
 const id='ae501',name='__DoveGesture_v9_'+content+'_'+key;
 assert.equal(cfg.key,key);assert.equal(cfg.wav,'Gesture-v8-'+key+'.wav');assert.equal(locks[key],cfg.sha256);
 return {...cfg,id,content,which:key,key:key==='exact'?'exact':'weak',wav:checked(d.v8,cfg.wav,cfg.sha256),mark:name+' @ '+PLAN.slice(0,16),name};
}
function ledger(home,s,mk=false){
 let p=home;
 for(const name of ['live',s.id,s.content]){
  p=path.join(p,name);
  if(mk||fs.existsSync(p))folder(p,mk);
 }
 const record=(stage,type='receipt')=>{assert(order.includes(stage));assert(/^(intent|declined|receipt|temp|observed-\d+|reply|keys|interim)$/.test(type));return path.join(p,s.which+'.'+stage+'.'+type+'.json');};
 const exists=(step,type='receipt')=>fs.existsSync(record(step,type));
 const read=(stage,type='receipt')=>{
  const file=record(stage,type),a=load(file);assert.equal(a.content,s.content);
  assert.equal(a.script,digest(__filename));
  assert.equal(a.key,s.which);assert.equal(a.asset,s.sha256);assert.equal(a.plan,PLAN);assert.equal(a.stage,stage);
  if(type==='receipt')assert.equal(a.intent,hash(read(stage,'intent')));
  return a;
 };
 const meta=stage=>({utc:now(),content:s.content,stage,key:s.which,plan:PLAN,script:digest(__filename),asset:s.sha256});
 const pending=()=>order.filter(k=>exists(k,'intent')&&!exists(k)&&!exists(k,'declined'));
 return {record,exists,read,meta,pending};
}

// Score the rendered control against its original fixed window. Every nearby
// candidate must retain its local sample number and its frame. A one-sample
// shift is reported, including when it changes a landing by an entire frame.
function strict(s,p){
 const x=s.spec,reference=x.choices.map(v=>[v.sample,v.frame]);
 const seen=p.picker.options.filter(v=>/^\d+$/.test(v[0])).map(v=>{
  const m=v[1].match(/^(\d+) 帧 /);assert(m);return [Number(v[0]),Number(m[1])];
 });
 const same=JSON.stringify(reference)===JSON.stringify(seen);
 const differences=seen.map(([n,f],i)=>reference[i]?[n-reference[i][0],f-reference[i][1]]:null);
 const displayOK=s.which!=='exact'||p.stamp.includes('量化 0.00 ms');
 return {reference,seen,differences,displayOK,chosen:p.pick,matched:same&&displayOK&&p.pick==='nearest'&&G.measure(s,p).matched};
}
function priorState(stage,s,L,before){
 G.priorState(stage,s,L,before);
 if(!['create','restore','analyze'].includes(stage)){
  const a=L.read('analyze');assert.deepEqual(a.strict,strict(s,a.panel));assert(a.strict.matched,'preserve the sample discrepancy, restore only');
 }
}
function finalReview(s,L){
 assert.deepEqual(L.pending(),[]);
 const done={};
 for(const k of order){
  if(!L.exists(k))continue;
  const row=L.read(k),intent=L.read(k,'intent');priorState(k,s,L,intent);
  const measured=validate(s,L,k,intent,row);assert.deepEqual(measured,row.measurement);
  if(k==='analyze')assert.deepEqual(row.strict,strict(s,row.panel));
  for(const [f,t] of [['events','keys'],['temp','temp'],['interim','interim']]){
   if(row[f])assert.deepEqual(row[f],load(L.record(k,t)));
  }
  done[k]=measured;
 }
 assert(done.create&&done.analyze&&done.restore);
 const a=L.read('analyze').strict;
 if(!a.matched){
  assert.deepEqual(Object.keys(done),['create','analyze','restore']);
  return {case:s.which,content:s.content,status:'mismatch',strict:a,restored:done.restore};
 }
 if(s.which==='grid'||done.show){
  assert(done.nearest,'explicit original rule not restored');G.finalReview(s,L);
 }
 return {case:s.which,content:s.content,status:'matched',strict:a,checks:done,restored:done.restore,
  acoustics:'Not observed'};
}
async function launch(){
 const {id,op,key,arg,opt}=args(process.argv.slice(2)),d=space(arg);
 const lab='C:\\DoveLab\\RN20261219';assert.equal(process.env.DOVE_LAB,lab);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const out=folder(path.join(lab,id)),cfg=load(path.join(out,'cep-stage.json'));
 assert.equal(cfg.run,id);assert.equal(cfg.output,out);assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 assert.equal(path.join(path.dirname(cfg.proof),'audio-audit'),d.root);
 const s=fixture(d.root,key,cfg.content);
 assert.equal(cfg.content,checkContent(process.env.DOVE_AUDIO_CONTENT));
 checkedLab(arg,s.content);
 const L=ledger(d.out,s,op==='create'),code=fragment(s),{record,exists,read,meta}=L;
 if(op==='verify'){const r=finalReview(s,L);console.log(JSON.stringify(r));if(r.status!=='matched')process.exitCode=2;return;}
 const C=require('./controls.cjs');
 const readPanel=()=>C.js(panel),view=async()=>{
  const p=await readPanel(),v=await C.probe(code.read,{quiet:true});
  v.baseHash=hash(v.baseLayers);delete v.baseLayers;
  healthy(s,v,p);scope(s,p);return {panel:p,host:v};
 };
 const idle=async()=>{
  await C.until('!DoveStudioState().busy&&!DovePanelInfo().progress',30000);
  return view();
 };
 const activate=async(id,frame)=>{
  await C.focus();await C.until('DoveStudioState().compId==='+Number(id)+'&&DoveStudioState().frame==='+Number(frame)+'&&!DoveStudioState().busy',25000);
 };
 const press=async(key,code)=>{
  const data={key,code:key,nativeVirtualKeyCode:code,windowsVirtualKeyCode:code,modifiers:0};
  await C.call('Input.dispatchKeyEvent',{...data,type:'rawKeyDown'});
  await C.call('Input.dispatchKeyEvent',{...data,type:'keyUp'});
 };
 const setBeat=async desired=>{
  if((await readPanel()).beat===desired)return;
  await C.click('#beatSwitch');await C.until('DoveStudioState().beat==='+String(desired)+'&&!DoveStudioState().busy',20000);
  await C.wait(160);
 };
 const hostAction=async(stage,intent)=>{
  if(stage==='create'){
   const r=await C.probe(code.create,{quiet:true});save(record(stage,'reply'),r);await activate(r.id,s.spec.pointer);return;
  }
  const b=read('create','intent').panel;
  if(stage==='restore'){
   const p=intent.panel;
   if(p.saved.offset!==b.saved.offset){
    assert(Math.abs(p.offset)<=1&&b.offset===0);
    if(b.saved.offset===null)await C.click('#beatAuto');
    else{assert.notEqual(p.offset,0);await C.click(p.offset===-1?'#bPlus':'#bMinus');}
    await C.wait(150);assert.equal((await readPanel()).saved.offset,b.saved.offset);
   }
   await setBeat(false);
   const ready=await idle();confirmHost(s,L,'analyze',ready);
   const r=await C.probe(code.restore(ready.host),{quiet:true});save(record(stage,'reply'),r);await activate(2,b.frame);return;
  }
  assert.equal(stage,'analyze');await setBeat(true);
  const ready=await idle();confirmHost(s,L,'analyze',ready);assert(!ready.panel.cue);
  assert.equal(path.resolve(ready.panel.temp),path.resolve(cfg.temp));
  folder(path.resolve(cfg.temp));
  const observed=new Set(),warnings=[];
  const watch=fs.watch(cfg.temp,(ev,n)=>{if(n&&/^DoveAudio-[a-f0-9]{32}$/.test(n))observed.add(n);});
  watch.on('error',e=>warnings.push(e.message));
  try{
   await C.click('#audioAnalyze');
   await C.until('!!DoveAudioUI.cue(DoveStudioState())&&!DovePanelInfo().progress&&!DoveStudioState().busy',60000);
  }finally{
   await C.wait(140);watch.close();
   save(record(stage,'temp'),{observed:[...observed],remaining:[...observed].filter(n=>fs.existsSync(path.join(cfg.temp,n))),warnings});
  }
 };
 const control=async(stage,intent)=>{
  const {action:a,token}=intent;
  try{
   assert.equal(await C.js(begin(token,a)),true,'did not enter the intended audio control');
   if(a.mode){
    for(let i=0;i<a.n;i++){
     await press(a.key,a.code);
     if(a.mode==='select')assert.equal((await readPanel()).pick,a.values[i]);
    }
    if(a.mode==='hint')await C.until('document.getElementById("audioPick").options[document.getElementById("audioPick").options.length-1].textContent==='+quote(stage==='show'?'隐藏节拍提示':'查看节拍提示'),11000);
   }else{
    await C.click('#'+a.id);
    if(playback.includes(stage))await C.wait(620);
    if(a.finish){
     const middle=await readPanel();save(record(stage,'interim'),middle);
     checkChoice(middle,s,s.spec.alternate,s.spec.selected,0);
     if(a.finish==='Escape'){
      assert.equal(await C.js('document.activeElement.id'),a.id);
      await press('Escape',27);
     }else await C.click('#audioLock');
    }
   }
   await C.wait(110);
  }finally{save(record(stage,'keys'),await C.js(finish(token)));}
 };
 const observe=async(stage,intent,recovered)=>{
  const snapshot=await idle(),row={...meta(stage),intent:hash(intent),recovered,...snapshot};
  for(const key of ['temp','keys','interim'])if(exists(stage,key))row[key==='keys'?'events':key]=load(record(stage,key));
  save(record(stage,'observed-'+Date.now()),row);
  row.measurement=validate(s,L,stage,intent,row);if(stage==='analyze')row.strict=strict(s,row.panel);
  save(record(stage),row);console.log(JSON.stringify({content:s.content,key,stage,recovered,result:row.measurement,strict:row.strict}));
 };
 async function run(stage){
  allowed(stage,L);
  const before=await idle();priorState(stage,s,L,before);
  const intent={...meta(stage),...before},local=controls.includes(stage)||playback.includes(stage)||stage==='nearest';
  if(local){
   intent.action=decide(stage,s,before.panel,L.read('create','intent').panel);intent.token='__doveGesture'+crypto.randomBytes(16).toString('hex');
  }
  guard(s.wav);assert.equal(digest(s.wav),s.sha256);
  save(record(stage,'intent'),intent);
  if(local)await control(stage,intent);else await hostAction(stage,intent);
  await observe(stage,intent,false);
 }
 await C.main(async()=>{
  if(op==='inspect'){
   const {host:v,panel:p}=await view();
   console.log(JSON.stringify({key,content:s.content,active:v.active,frame:p.frame,fixture:v.id,temp:v.temporary,queue:v.queue,
    selected:p.pick,offset:p.offset,beat:p.beat,stamp:p.stamp,cue:p.cue,buttons:p.hear,pending:L.pending(),receipts:order.filter(k=>exists(k))}));return;
  }
  if(op==='retire'){
   assert.deepEqual(L.pending(),[opt]);
   const intent=read(opt,'intent'),v=await view();
   confirmHost(s,L,'analyze',v);
   // Retire a completed and observed control failure only. An active
   // render, unresolved AE write, switched fixture or missing proof blocks it.
   if(opt==='analyze'){
    const temp=load(record(opt,'temp')),row=v.panel.journal.filter(x=>x.action==='audioRender').at(-1);
    assert(row&&row.code&&!/TIMEOUT|UNKNOWN|UNCERTAIN/.test(row.code));
    assert(temp.observed.length===1&&!temp.remaining.length&&!temp.warnings.length);
    assert.deepEqual(v.host,intent.host);
    assert(v.panel.cue||row.code!=='ok');
   }else{
    const events=load(record(opt,'keys'));
    assert(events&&events.journal&&events.journal.matched&&!events.journal.watched.length);
    assert.deepEqual(v.host,intent.host);
    assert(!(await C.js('Boolean(window['+quote(intent.token)+'])')));
   }
   save(record(opt,'declined'),{...meta(opt),...v,intent:hash(intent),passed:false});
   console.log('retired failure; restore only',opt);return;
  }
  if(op==='recover'){
   assert.deepEqual(L.pending(),[opt]);await observe(opt,read(opt,'intent'),true);return;
  }
  if(op==='controls'){
   for(const stage of controls){if(exists(stage))read(stage);else await run(stage);}
   return;
  }
  await run(op);
 });
}
module.exports={PLAN,V8PLAN,INDEX,checkContent,checkedProduct,checkedLab,space,fixture,ledger,args,priorState,strict,finalReview,pinned};
if(require.main===module){os.setPriority(0,10);launch().catch(e=>{console.error(e);process.exitCode=1;});}