'use strict';
// For the authorized operator only. Run after audio-audit-live analyze,
// before restore. Uses trusted End key events, never synthetic select.change.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),os=require('node:os');
const {caseInfo,fragment,valid,healthy,PLAN}=require('./audio-audit-live.cjs');
const {guard}=require('./audio-audit-plan.cjs'),{digest,sha}=require('./audio-audit-predict.cjs');
const hash=o=>sha(Buffer.from(JSON.stringify(o)));
const read=p=>{guard(p);return JSON.parse(fs.readFileSync(p,'utf8'));};
const write=(p,o)=>fs.writeFileSync(p,JSON.stringify(o,null,2)+'\n',{flag:'wx'});
const now=()=>new Date().toISOString(),q=JSON.stringify;
const state=`(()=>{
 const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details(),d=id=>document.getElementById(id),pick=d('audioPick'),lock=d('audioLock');
 const frame=d('frames'),value=id=>d(id)?d(id).value:null,txt=id=>d(id)?d(id).textContent:null;
 const visible=!!(pick&&!pick.disabled&&pick.getClientRects().length&&getComputedStyle(pick).visibility!=='hidden');
 return {session:s.session,project:s.projectKey,comp:s.compId,frame:s.frame,busy:s.busy,locked:s.locked,uncertain:s.uncertain,editing:s.editing,
  page:p.page,progress:p.progress,content:r.content,connected:p.connected,alive:r.alive,source:s.audioSource,beat:s.beat,scope:s.scope,
  cue:DoveAudioUI.cue(s),offset:Number(value('beatOffset')),stamp:txt('audioStamp'),summary:txt('beatSummary'),
  selected:pick&&pick.value,options:pick?Array.from(pick.options).map(x=>[x.value,x.textContent]):[],visible,
  frames:frame&&[frame.value,frame.disabled,frame.readOnly,d('framesRow').className,txt('framesHint')],
  lock:lock&&[lock.textContent,lock.disabled,lock.getAttribute('aria-pressed')],sourceValue:value('audioSource'),
  near:[1,2,3].map(k=>{let b=d('audioNear'+k);return b&&[b.textContent,b.hidden,b.disabled,b.getAttribute('data-sample')];}),
  actions:DoveTransport.journal().filter(x=>/^audio|prepare|build/.test(x.action)).map(x=>[x.action,x.id||x.requestId||null,x.t,x.ms,x.code])};
})()`;
function begin(token){
 return `(()=>{
  const key=${q(token)},e=document.getElementById("audioPick");
  if(window[key]||!e||e.disabled||!e.getClientRects().length||!e.options.length||e.options[e.options.length-1].value!=="hints")throw Error("picker unavailable");
  const r={e,prior:document.activeElement,scroll:[],events:[],journal:DoveTransport.journal()};
  for(let x=e.parentElement;x;x=x.parentElement)r.scroll.push([x,x.scrollLeft,x.scrollTop]);
  r.listen=x=>r.events.push({trusted:x.isTrusted,action:x.target.value});
  window[key]=r;e.addEventListener("change",r.listen,true);e.scrollIntoView({block:"nearest"});e.focus({preventScroll:true});
  return document.activeElement===e;
 })()`;
}
function finish(token){
 return `(()=>{
  const key=${q(token)},r=window[key];if(!r)return null;
  try{
   r.e.removeEventListener("change",r.listen,true);
   if(r.prior&&r.prior.isConnected&&r.prior.focus)r.prior.focus({preventScroll:true});
   r.scroll.forEach(row=>{if(row[0].isConnected){row[0].scrollLeft=row[1];row[0].scrollTop=row[2];}});
   // journal() returns a shallow copy. The entries in bridge.js have no request
   // identity; compare live object references. A full rollover is inconclusive.
   const old=r.journal,fresh=DoveTransport.journal();
   const end=old.length?fresh.lastIndexOf(old[old.length-1]):-1;
   const matched=old.length>0&&end>=0&&end<old.length&&fresh.slice(0,end+1).every((x,i)=>old[old.length-1-end+i]===x);
   const added=matched?fresh.slice(end+1):[];
   const watched=added.filter(x=>/^audio|prepare|build/.test(x.action)).map(x=>[x.action,x.id||x.requestId||null,x.t,x.ms,x.code]);
   return {keys:r.events,journal:{matched,prior:old.length,now:fresh.length,overlap:end+1,appended:added.length,watched}};
  }finally{delete window[key];}
 })()`;
}
function confirmJournal(audit){
 assert(audit&&audit.matched,'no same-object journal overlap, action history unavailable');
 const {prior,now,overlap,appended,watched}=audit;
 assert([prior,now,overlap,appended].every(Number.isSafeInteger));
 assert(prior>=overlap&&overlap>0&&now===overlap+appended&&appended>=0);
 assert.deepEqual(watched,[],'unexpected audio or generation action');
}
function same(a,b,allowExpiry=false){
 if(allowExpiry){
  assert(Array.isArray(a.actions)&&Array.isArray(b.actions)&&b.actions.length<=a.actions.length);
  assert.deepEqual(b.actions,a.actions.slice(a.actions.length-b.actions.length),'new or changed audio/generation action');
 }else assert.deepEqual(b.actions,a.actions,'changed actions');
 for(const k of ['session','project','comp','frame','source','sourceValue','beat','scope','cue','offset','selected','summary','frames','lock','near','content'])
  assert.deepEqual(b[k],a[k],'changed '+k);
 const raw=v=>v.options.slice(0,-1).map(([value,t])=>[value,t.replace(/^(?:节拍倾向|同帧弱拍) · /,'')]);
 assert.deepEqual(raw(a),raw(b),'raw candidate labels or identifiers changed');
}
function mode(p){
 assert(p.visible,'expand audio controls');
 const opt=p.options.at(-1);
 assert(opt&&opt[0]==='hints','missing new picker entry');
 return opt[1];
}
function compare(stage,before,after,events){
 const checked=events&&!Array.isArray(events);
 if(checked)confirmJournal(events.journal);
 same(before,after,checked);
 assert.deepEqual(checked?events.keys:events,[{trusted:true,action:'hints'}],'one real keyboard selection required');
 assert.equal(mode(before),stage==='show'?'查看节拍提示':'隐藏节拍提示');
 assert.equal(mode(after),stage==='show'?'隐藏节拍提示':'查看节拍提示');
 const badges=after.options.filter(x=>/^(节拍倾向|同帧弱拍) · /.test(x[1]));
 if(stage==='show')assert.match(after.stamp,/节拍倾向|指针同帧有弱拍/);
 else {assert.equal(badges.length,0);assert(!/节拍倾向|指针同帧有弱拍/.test(after.stamp));}
 return {count:badges.length,labels:badges,unchanged:true,action:mode(after),selected:after.selected};
}
async function run(){
 os.setPriority(0,10);
 const [id,cmd,which,arg,recover]=process.argv.slice(2);
 assert.match(id,/^ae5\d\d$/);assert(['inspect','show','hide','recover','verify'].includes(cmd));
 if(cmd==='recover')assert(['show','hide'].includes(recover));else assert.equal(recover,undefined);
 assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const lab=path.resolve(process.env.DOVE_LAB),root=path.join(lab,id);
 assert.equal(lab,'C:\\DoveLab\\RN20261219');assert.equal(fs.realpathSync(root),root);
 const cfg=read(path.join(root,'cep-stage.json'));assert.equal(cfg.run,id);assert.equal(cfg.output,root);
 assert.equal(cfg.fixture,path.join(root,'fixture.aep'));guard(cfg.fixture);
 const dir=path.resolve(arg),s=caseInfo(dir,id,cfg.content,which),fragmentCode=fragment(s);
 const out=path.join(dir,'live',id,cfg.content);assert.equal(fs.realpathSync(out),out);
 const artifact=(stage,k)=>path.join(out,which+'.'+stage+'.'+k+'.json');
 const data=read(artifact('analyze','receipt')),prior=read(artifact('analyze','intent'));
 assert.equal(data.intent,hash(prior));assert.equal(data.plan,PLAN);assert.equal(data.asset,s.sha256);
 assert.equal(data.content,cfg.content);assert.equal(data.id,id);assert.equal(data.which,which);
 const load=(k,type='receipt')=>{
   const z=read(artifact('hints-'+k,type));
   assert.equal(z.basis,hash(data));assert.equal(z.stage,k);assert.equal(z.plan,PLAN);return z;
 };
 if(cmd==='verify'){
   const summary={};
   for(const k of ['show','hide']){
     const r=load(k),intent=load(k,'intent');assert.equal(r.intent,hash(intent));
     assert.deepEqual(r.before,intent.before);assert.deepEqual(r.host,data.host);
     summary[k]=compare(k,r.before,r.after,r.events);
   }
   assert.deepEqual(load('show').before.options,load('hide').after.options);
   assert.equal(load('show').before.stamp,load('hide').after.stamp);
   console.log(JSON.stringify(summary));return;
 }
 assert(!fs.existsSync(artifact('restore','intent')),'already restoring');
 const C=require('./controls.cjs');
 const snapshot=async()=>{
  const p=await C.js(state),v=await C.probe(fragmentCode.read,{quiet:true});
  v.baseHash=hash(v.baseLayers);delete v.baseLayers;
  healthy(s,v,p);valid(s,v);
  assert.deepEqual(v,data.host,'fixture, queue, source or cursor changed');
  for(const k of ['session','project','comp','frame','source','beat','scope','offset','cue'])assert.deepEqual(p[k],data.panel[k],'current analysis differs '+k);
  return {p,v};
 };
 C.main(async()=>{
  const {p,v}=await snapshot();
  assert(p.cue&&p.cue.candidates.every(frame=>Number.isInteger(frame)&&frame>=p.cue.windowStart&&frame<=p.cue.windowEnd),
    'out-of-bounds candidate must stay off the ruler');
  if(cmd==='inspect'){
   console.log(JSON.stringify({which,content:cfg.content,frame:p.frame,alive:p.alive,visible:p.visible,picker:p.options.at(-1),
    selected:p.selected,entries:p.options.length,cue:p.cue,stages:['show','hide'].map(k=>[k,...['intent','receipt'].map(t=>fs.existsSync(artifact('hints-'+k,t)))])}));return;
  }
  const stage=cmd==='recover'?recover:cmd;
  const file=k=>artifact('hints-'+stage,k);
  assert(!fs.existsSync(file('receipt')),'already complete');
  let intent,events;
  if(cmd==='recover'){
    intent=load(stage,'intent');events=read(file('keys'));
  }else{
    assert(!fs.existsSync(file('intent')),'dispatch already recorded, use inspect then recover only');
    assert.equal(mode(p),stage==='show'?'查看节拍提示':'隐藏节拍提示');
    if(stage==='hide')same(load('show').after,p,true);
    const token='__doveMusicAudit'+crypto.randomBytes(16).toString('hex');
    intent={stage,basis:hash(data),plan:PLAN,utc:now(),script:digest(__filename),before:p,host:v,token};
    write(file('intent'),intent);
    try{
     assert.equal(await C.js(begin(token)),true,'failed to focus picker');
     const key={key:'End',code:'End',windowsVirtualKeyCode:35,nativeVirtualKeyCode:35,modifiers:0};
     await C.call('Input.dispatchKeyEvent',{...key,type:'rawKeyDown'});
     await C.call('Input.dispatchKeyEvent',{...key,type:'keyUp'});
     await C.until('document.getElementById("audioPick").options[document.getElementById("audioPick").options.length-1].textContent==='+q(stage==='show'?'隐藏节拍提示':'查看节拍提示'),12000);
    }finally{
     events=await C.js(finish(token));write(file('keys'),events);
    }
  }
  const {p:after,v:host}=await snapshot();
  write(file('observed-'+Date.now()),{after,host,events,utc:now()});
  assert(intent.script===digest(__filename)&&events&&events.journal,'missing action witness, keep as unverified');
  const check=compare(stage,intent.before,after,events);
  const receipt={stage,plan:PLAN,basis:hash(data),intent:hash(intent),utc:now(),before:intent.before,after,host,events,check,recovered:cmd==='recover'};
  write(file('receipt'),receipt);console.log(JSON.stringify(check));
 });
}
module.exports={state,begin,finish,compare,same,mode};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
