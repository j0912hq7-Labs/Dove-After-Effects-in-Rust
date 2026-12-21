'use strict';
// Trusted disposable ae501 only. This CLI has no launch, file-open, project-save or close action.
// Browser/host calls are imported only after the lab identity and fixture hashes agree.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),a=require('node:assert/strict');
const cases=require('./gop-cases.cjs'),proof=require('./gop-review.cjs');
const HOME='C:\\DoveLab\\RN20261219',BASE=p.join(HOME,'ae501');
const SIG='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const now=()=>new Date().toISOString();
function dir(dirName){
 const stat=fs.lstatSync(dirName);a(stat.isDirectory()&&!stat.isSymbolicLink());
 a.equal(fs.realpathSync.native(dirName).toLowerCase(),p.resolve(dirName).toLowerCase());return dirName;
}
function enter(root){
 a.equal(process.platform,'win32');a.equal(root,BASE);dir(HOME);dir(BASE);
 const cwd=dir(p.join(BASE,'pending'));return cwd;
}
function preflight(argv,env){
 a.equal(process.platform,'win32');a.equal(argv.length,5);a.equal(argv[2],'ae501');
 a.equal(env.DOVE_LAB,HOME);a.equal(env.DOVE_WRITE_LOCAL,'1');
 const [tag,action]=argv.slice(3);
 a(['status','run','resume','zero','resume-zero','back'].includes(action),'explicit action required');
 const pending=enter(BASE),cfg=proof.load(p.join(BASE,'cep-stage.json')),s=cases.config(cfg,HOME,tag);
 a.equal(cfg.proof,p.join(proof.HOME,'ae501'));
 a.equal(proof.sha(proof.read(cfg.fixture,64*1024*1024)),cases.AEP);
 a.equal(proof.read(p.join(BASE,'layer-signature.txt')).toString('utf8'),SIG);
 a.equal(s.root,p.join(pending,'gop',cfg.content,tag));
 for(const f of [p.join(pending,'gop'),p.dirname(s.root),s.root]){
  if(fs.existsSync(f))dir(f);
 }
 return {tag,action,s,cfg,ref:proof.reference()};
}
function ledger(root){
 function member(name){a.match(name,/^[a-z0-9-]{1,48}$/);return p.join(root,name+'.json');}
 function save(name,v){dir(root);fs.writeFileSync(member(name),JSON.stringify(v,null,1)+'\n',{flag:'wx'});}
 function load(name){return proof.load(member(name));}
 function has(name){return fs.existsSync(member(name));}
 function status(){
  if(!fs.existsSync(root))return {present:false};
  const all=fs.readdirSync(dir(root)),unsettled=all.filter(n=>n.endsWith('-intent.json')&&!all.includes(n.replace(/-intent\.json$/,'-reply.json')));
  const unfinished=all.filter(n=>/^(base|zero)-\d{3}-reply\.json$/.test(n)&&!all.includes(n.replace(/-reply\.json$/,'-done.json')));
  return {present:true,unsettled,unfinished,done:all.filter(n=>n.endsWith('-done.json')).length,base:has('base-summary'),zero:has('zero-summary'),back:has('back-intent')};
 }
 return {save,load,has,status};
}
function decide(state,q,existing,phase){
 const key=phase+'-'+String(q.n).padStart(3,'0');
 const i=state.has(key+'-intent'),r=state.has(key+'-reply'),d=state.has(key+'-done');
 a(!i||r,'unsettled intent: stop, do not repeat '+key);a(!r||i);a(!d||r);
 if(d){a(existing);return 'completed';}
 if(r)return 'collect';
 a(!existing,'image already present without receipt '+key);return 'issue';
}
function scriptFunction(fn){return '('+fn.toString()+')';}
function run(ctx,C){
 const {tag,action,s,cfg,ref}=ctx,{main,js,probe,literal,wait}=C;
 const root=s.root,log=ledger(root),clip=p.join(root,'long-gop.mp4');
 const phase=action==='zero'||action==='resume-zero'?'zero':'base';
 const sequence=phase==='base'?cases.plan():cases.follow();
 const frozen=p.join(BASE,'cep-stage.json');
 const parentScript=proof.sha(proof.read(__filename)),rules=proof.sha(proof.read(p.join(__dirname,'gop-cases.cjs')));
 const score=proof.sha(proof.read(p.join(__dirname,'gop-review.cjs')));
 const environment='if(!g.DoveRustHost||g.DoveContent!=='+literal(s.content)+'||g.DoveBuild!=="com.local.dove.rust/3.4.0"||app.version!=="27.0x78"||p.renderQueue.rendering||app.disableRendering||c.numLayers!==47||c.id!==2)throw Error("lab environment");';
 function room(){
  const info=fs.statfsSync(BASE);a(info.bavail*info.bsize>7*2**30,'C disk reserve');a(os.freemem()>8*2**30,'RAM reserve');
  a(!fs.existsSync(p.join(root,'pause.txt')),'operator pause requested');
  a.equal(proof.load(frozen).content,s.content);
 }
 function checkpoint(){a.equal(proof.sha(proof.read(cfg.fixture,64*1024*1024)),cases.AEP);}
 async function idle(){
  const start=performance.now();
  while(performance.now()-start<22000){
   const state=await js('(()=>{const d=DoveRust.details(),h=DovePanelInfo(),s=DoveStudioState();return {connected:h.connected,content:d.content,sha:d.sha,id:s.compId,epoch:s.projectKey,busy:!!(d.pending||s.busy||s.editing||s.locked||s.uncertain||h.progress||DoveTransport.unsettled().length||DoveTransport.observationPending())}})()');
   a.equal(state.content,s.content);a.equal(state.sha,s.engine);a(state.connected);
   if(!state.busy)return state;
   await wait(57);
  }
  throw Error('panel not idle, no dispatch');
 }
 async function context(){
  const info=await probe(environment+'var fresh=[],j,ks,t;for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(g.DoveBridge.isBridge(l)||g.DoveStack.isFx(l))throw Error("non-base layer");'+
   'ks=[];if(l.timeRemapEnabled){t=l.property("ADBE Time Remapping");for(j=1;j<=t.numKeys;j++)ks.push([t.keyTime(j),t.keyValue(j)]);}fresh.push([l.id,l.source?l.source.id:null,l.inPoint,l.outPoint,l.startTime,l.stretch,!!l.enabled,!!l.locked,!!l.solo,!!l.timeRemapEnabled,!!l.audioEnabled,ks]);}'+
   'return {layers:fresh,id:p.activeItem?p.activeItem.id:null,n:p.numItems,epoch:g.DoveRustHost.epoch(),bits:p.bitsPerChannel,dirty:p.dirty,queue:p.renderQueue.numItems,access:app.preferences.getPrefAsLong("Main Pref Section v2","Pref_SCRIPTING_FILE_NETWORK_SECURITY"),at:c.time,fd:c.frameDuration,origin:c.displayStartFrame};',{quiet:true});
  info.source=proof.sha(Buffer.from(JSON.stringify(info.layers)));delete info.layers;
  a.equal(info.source,SIG);a.equal(info.access,1);a.equal(info.bits,8);
  return info;
 }
 function code(op,q,prior,file){
  const args=[s,op,q,prior,file&&file.replace(/\\/g,'/')].map(literal);
  return environment+'return '+scriptFunction(cases.host)+'(p,g,c,'+args.join(',')+');';
 }
 async function guard(expectedId){
  room();dir(root);a.equal(proof.sha(proof.read(clip)),cases.MOV);
  const st=await idle();a.equal(st.id,expectedId);a.equal(st.epoch,s.epoch);
 }
 async function invoke(key,op,q,prior,file){
  const initial=op==='create';await guard(initial?2:prior.master);
  if(file)a(!fs.existsSync(file),'capture already exists');
  a(!log.has(key+'-intent')&&!log.has(key+'-reply'),'duplicate intent');
  const sent=now(),began=performance.now();
  log.save(key+'-intent',{q,prior,op,content:s.content,epoch:s.epoch,sent});
  const response=await probe(code(op,q,prior,file),{quiet:true});
  const reply={...response,replyMs:performance.now()-began,received:now()};
  log.save(key+'-reply',reply);
  a.equal(reply.epoch,s.epoch);if(prior)a.equal(reply.ids.master,prior.master);
  if(q){a.equal(reply.active,reply.ids.master);a.equal(reply.at,q.f);a(Math.abs(reply.mapping-q.stored)<.000005);}
  return {reply,began};
 }
 async function image(name,q,file,reply,began){
  const until=Date.now()+90000;
  while(Date.now()<until){
   if(fs.existsSync(file)){
    let data;
    try{
     const stat=fs.lstatSync(file);a(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size<4*1024*1024);
     if(stat.size>66)data=fs.readFileSync(file);
    }catch(e){if(!['EACCES','EBUSY','EPERM'].includes(e.code))throw e;}
    if(data&&data.toString('hex',data.length-12)==='0000000049454e44ae426082'){
     const fileMs=began===null?null:performance.now()-began;
     const t=performance.now(),v=proof.measure(data,q,ref),row={...v,fileMs,replyMs:reply.replyMs,requestMs:reply.requestMs,
      analysisMs:performance.now()-t,received:now(),recovered:began===null};
     log.save(name+'-done',row);return row;
    }
   }
   await wait(35);
  }
  throw Error('image incomplete, keep original record; never reissue '+name);
 }
 async function go(){
  const panel=await idle(),initial=await context();
  a.equal(panel.epoch,initial.epoch);a.equal(panel.id,initial.id);
  s.epoch=initial.epoch;s.media=clip.replace(/\\/g,'/');s.folder=root.replace(/\\/g,'/');
  if(action==='status'){
   console.log(JSON.stringify({content:s.content,tag,panel,initial,ledger:log.status()},null,2));return;
  }
  checkpoint();room();
  if(action==='run'){
   a.equal(initial.id,2);a.equal(initial.n,85);a.equal(initial.dirty,false);a(!fs.existsSync(root),'existing run');
   for(const where of [p.dirname(p.dirname(root)),p.dirname(root),root]){
    if(!fs.existsSync(where))fs.mkdirSync(where);
    dir(where);
   }
   fs.writeFileSync(clip,ref.clip,{flag:'wx'});a.equal(proof.sha(proof.read(clip)),cases.MOV);
  }
  const state=log.status();
  a(state.present&&!state.back&&state.unsettled.length===0,'not open for more sends');
  const meta={at:now(),raw:'ae501',tag,content:s.content,epoch:s.epoch,note:s.note,source:initial.source,initial,
    engine:s.engine,manifest:cases.SHA,clip:cases.MOV,aep:cases.AEP,script:parentScript,rules,score,phase,plan:sequence};
  let ids=null;
  if(action!=='run'){
   const first=log.load('base-start'),r=log.load('base-000-reply');
   a.equal(first.content,s.content);a.equal(first.epoch,s.epoch);a.equal(first.script,parentScript);a.equal(first.rules,rules);a.equal(first.score,score);
   a.equal(first.source,initial.source);a.equal(first.manifest,cases.SHA);a.equal(r.epoch,s.epoch);
   ids=r.ids;a.equal(initial.id,ids.master);await guard(ids.master);
   const v=await probe(code('inspect',null,ids,null),{quiet:true});a.equal(v.active,ids.master);
   if(action==='back'){
    a(state.base&&!state.unfinished.length&&!state.unsettled.length,'incomplete, do not switch automatically');
    const answer=await invoke('back','back',null,ids,null);
    a.equal(answer.reply.active,2);checkpoint();
    const z=await context();a.equal(z.id,2);a.equal(z.epoch,initial.epoch);a.equal(z.source,initial.source);
    console.log('Returned to #2. Fixture remains unsaved.');return;
   }
  }
  if(phase==='zero')a(state.base&&!state.zero&&state.unfinished.length<=1,'base must be complete');
  else a(!state.base&&!state.zero);
  const resume=action.startsWith('resume');
  if(resume){
   const previous=log.load(phase+'-start');
   a.deepEqual(previous.plan,sequence);a.equal(previous.script,parentScript);a.equal(previous.epoch,s.epoch);
  }else log.save(phase+'-start',meta);
  const rows=[];let previous=null;
  for(const q of sequence){
   const key=phase+'-'+String(q.n).padStart(3,'0'),file=cases.safeFile(root,phase,q);
   const todo=decide(log,q,fs.existsSync(file),phase);
   let reply,began=null;
   if(todo!=='issue'){
    a(resume,'already sent');const request=log.load(key+'-intent');a.deepEqual(request.q,q);a.equal(request.epoch,s.epoch);
    reply=log.load(key+'-reply');a.equal(reply.epoch,s.epoch);a.equal(reply.at,q.f);a.equal(reply.ids.master,ids.master);
   }else{
    if(q.holdMs)await wait(q.holdMs);
    if(previous)s.priorCursor=previous.cursor;
    const op=q.kind==='cold'?'create':phase==='zero'?'zero':'sample';
    const issued=await invoke(key,op,q,ids,file);
    reply=issued.reply;began=issued.began;
   }
   if(!ids)ids=reply.ids;
   a.equal(reply.ids.master,ids.master);
   if(phase==='zero'){a(reply.zero&&reply.zero.uid);if(!s.zeroUid)s.zeroUid=reply.zero.uid;a.equal(reply.zero.uid,s.zeroUid);}
   let row;
   if(todo==='completed'){
    row=log.load(key+'-done');a.equal(row.sha256,proof.sha(proof.read(file)));a.deepEqual(row.q,q);
   }else row=await image(key,q,file,reply,began);
   rows.push(row);previous=reply;
   if(!(q.n%10)||q.kind==='stop'||!row.picture.ok)console.log(key,q.kind,q.f,'label',row.picture.reported,'expected',q.expected,row.picture.flags);
  }
  checkpoint();
  const after=await context();a.equal(after.id,ids.master);a.equal(after.source,initial.source);a.equal(after.epoch,s.epoch);
  const metrics=proof.summarize(rows);
  log.save(phase+'-summary',{metrics,source:after.source,at:now(),ids,epoch:after.epoch,original:after.at});
  const verified=proof.audit(root,phase);a.equal(verified.pixelPass,metrics.pixelPass);
  console.log(JSON.stringify(verified,null,2));
  if(!verified.pixelPass)process.exitCode=2;
 }
 return main(async()=>{
  try{await go();}
  catch(e){
   if(action!=='status'&&fs.existsSync(root)){
    try{log.save('interrupted-'+Date.now(),{at:now(),action,phase,state:log.status(),reason:String(e.message).slice(0,220)});}catch{}
   }
   throw e;
  }
 });
}
module.exports={decide,ledger,preflight};
if(require.main===module){
 const ctx=preflight(process.argv,process.env);
 run(ctx,require('./native-lib.cjs'));
}
