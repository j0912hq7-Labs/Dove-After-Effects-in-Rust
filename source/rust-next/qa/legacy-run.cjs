'use strict';
/*
  Run from rust-next. Only the designated AE operator runs this script.
  node qa/legacy-stage.cjs ae501             (offline)
  node qa/legacy-run.cjs ae501 status
  node qa/legacy-run.cjs ae501 run ae350 1    (first unfinished case)
  node qa/legacy-run.cjs ae501 run all        (resume, then restore)
  node qa/legacy-run.cjs ae501 restore         (known trial only)
  node qa/legacy-report.cjs ae501
*/
const {fs,path,A,sha,read,write,child,manifestSHA,playlist,stage,locations}=require('./legacy-plan.cjs');
const {item,script,slash}=require('./legacy-host.cjs');
const {now,journal,lock,begin,frame,finish,completed}=require('./legacy-proof.cjs');
function panelInfo(){
 const t=window.DoveTransport,s=window.DoveStudioState(),d=window.DoveRust.details(),ui=window.DovePanelInfo();
 return {connected:ui.connected,busy:s.busy,locked:s.locked,uncertain:s.uncertain,editing:s.editing,session:t.session(),
  pending:t.unsettled(),observing:t.observationPending(),rust:d&&{alive:d.alive,sha:d.sha,abi:d.abi,content:d.content,pending:d.pending,pid:d.pid}};
}
async function rpc(action,payload){
 const t=window.DoveTransport,details=()=>window.DoveRust.details(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const start=Date.now();
 while(t.observationPending()||details().pending){
  if(Date.now()-start>16000)return {ok:false,error:'panel still busy before '+action};
  await sleep(70);
 }
 const s=window.DoveStudioState();
 if(s.busy||s.locked||s.uncertain||s.editing||t.unsettled().length)return {ok:false,error:'panel state changed before '+action};
 const before=new Set(details().timings.map(x=>x.id));
 let data;
 try{data=await t.request(action,payload,125000,'legacy',true);}
 catch(e){
  return {ok:false,unknown:!!e.unknownOutcome||!!t.unsettled().length||/TIMEOUT|NATIVE|OUTCOME|TRANSPORT/.test(e.code||''),
   error:(e.code||'error')+' '+String(e.message||e),pending:t.unsettled()};
 }
 const stop=Date.now()+7500;
 while(Date.now()<stop){
  const fresh=details().timings.filter(x=>x.action===action&&!before.has(x.id));
  if(fresh.length===1){
   const ticket=fresh[0];
   if(ticket.query||ticket.code)return {ok:false,unknown:true,error:'unsettled Rust ticket '+ticket.id};
   return {ok:true,data,ticket};
  }
  if(fresh.length>1)break;
  await sleep(18);
 }
 return {ok:false,unknown:true,error:'cannot bind Rust receipt for '+action};
}
const jsOf=(fn,...args)=>'('+fn.toString()+')('+args.map(a=>JSON.stringify(a)).join(',')+')';
function fileHash(file){
 const h=require('node:crypto').createHash('sha256'),fd=fs.openSync(file,'r');
 try{
  const buf=Buffer.allocUnsafe(1024*1024);
  let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));
 }finally{fs.closeSync(fd);}
 return h.digest('hex');
}
const eqPath=(x,y)=>!!x&&!!y&&path.resolve(x).toLowerCase()===path.resolve(y).toLowerCase();
function context(n){
 const {cfg,js,host,wait}=n,loc=locations(cfg),log=journal(loc.lab),stop=path.join(loc.lab,'pause.txt');
 const project=(doc)=>({file:slash(doc.file),epoch:doc.epoch,session:doc.session,content:cfg.content});
 const invoke=async args=>JSON.parse(await host(script(args)));
 const query=async args=>{const r=await invoke(args);if(!r.ok)throw Error(r.error+' line '+r.line);return r.data;};
 const state=()=>query({op:'status'});
 const panel=()=>js(jsOf(panelInfo));
 const check=async()=>{
  const b=log.state();A.ok(!b.hold,'有未确认回执，先执行 status，禁止重试');
  const start=Date.now();let s;
  do{s=await panel();if(!s.observing&&!s.rust?.pending)break;await wait(100);}while(Date.now()-start<12000);
  A.ok(s.connected&&!s.busy&&!s.locked&&!s.uncertain&&!s.editing&&!s.observing&&s.rust?.alive&&!s.rust.pending,'面板未空闲');
  A.deepEqual(s.pending,[]);A.equal(s.rust.abi,10001);A.equal(s.rust.content,cfg.content);
  const doc=await state();A.equal(doc.build,'com.local.dove.rust/3.4.0');A.equal(doc.content,cfg.content);
  A.ok(!doc.rendering&&s.session&&doc.session===s.session);
  if(b.active){
   A.ok(eqPath(doc.file,b.active.doc.file));A.equal(doc.epoch,b.active.doc.epoch);A.equal(doc.session,b.active.doc.session);
  }else{A.ok(eqPath(cfg.fixture,doc.file),'不是当前验证工作副本');A.equal(doc.active,2);}
  const recovery=await js(jsOf(rpc,'recoveryState',{}));
  A.ok(recovery.ok,recovery.error);
  A.equal(recovery.data.session,doc.session);A.equal(recovery.data.schema,33);
  A.ok(Object.values(recovery.data.counts).every(x=>x===0),'宿主尚有未完成任务');
  return {doc,rust:s.rust,active:b.active};
 };
 function staged(g){
  const fixture=stage(loc.lab,g,false);
  A.deepEqual(read(child(loc.lab,g.id+'/stage.json')),{run:cfg.run,content:cfg.content,manifestSHA,...fixture});
  return fixture;
 }
 async function switchTo(from,main,g,next){
  const toMain=!g,fromMain=eqPath(from.file,cfg.fixture);
  const args={op:'switch',...project(from),bytes:fs.statSync(from.file).size,fromMain,toMain,
              next:slash(next),nextBytes:fs.statSync(next).size,restore:main.doc};
  const detail={group:g?.id||null,from:from.file,to:next,epoch:from.epoch,main};
  const reply=await log.send('switch',detail,()=>invoke(args),doc=>{
   A.ok(eqPath(next,doc.file));A.equal(doc.content,cfg.content);A.equal(doc.session,from.session);
   A.notEqual(doc.epoch,from.epoch);
   return toMain?null:{doc,main,group:g.id};
  });
  return reply.data;
 }
 async function restore(){
  const {doc,active}=await check();
  if(!active)return doc;
  const g=playlist(active.group)[0],part=staged(g);
  A.ok(eqPath(doc.file,part.fixture));A.ok(eqPath(active.main.doc.file,cfg.fixture));
  A.equal(fileHash(cfg.fixture),active.main.sha,'原试验工程发生过外部改写');
  const home=await switchTo(doc,active.main,null,cfg.fixture);
  A.equal(home.active,active.main.doc.active);A.deepEqual(home.selected,active.main.doc.selected);
  A.ok(Math.abs(home.position-active.main.doc.position)<1e-7);
  console.log('restored',home.file,home.epoch,'dirty',home.dirty);
  return home;
 }
 async function open(g){
  const part=staged(g),start=await check(),from=start.doc;
  A.ok(!start.active&&!from.dirty,'先保存并激活试验工作副本');
  A.ok(fs.lstatSync(cfg.fixture).isFile()&&fs.lstatSync(cfg.fixture).nlink===1);
  const main={doc:from,sha:fileHash(cfg.fixture)};
  const doc=await switchTo(from,main,g,part.fixture);
  const audit=await query({op:'audit',...project(doc),cards:g.cards.map(item)});
  const allowed=new Set();
  for(const f of Object.keys(g.seal.files)){
   for(const root of [g.source,path.dirname(part.fixture)])allowed.add(path.resolve(root,f).toLowerCase());
  }
  for(const x of audit.files)A.ok(allowed.has(path.resolve(x.file).toLowerCase()),'素材不在已核验清单 '+x.file);
  A.deepEqual(audit.cards.map(x=>x.uid),g.cards.map(c=>c.identity.uid));
  const dest=child(loc.proof,g.id,true);
  const key='open-'+Date.now()+'.json';
  write(child(dest,key),{run:cfg.run,content:cfg.content,project:part.project,source:g.parent,main,doc,audit});
  console.log('opened',g.id,doc.epoch,audit.files.length,'source references',g.cards.length,'instances');
  return {doc,rust:start.rust,audit:key};
 }
 async function capture(g,c,opened){
  const {doc,rust,audit}=opened,base=project(doc),spec=item(c),job=begin(loc,g,c);
  const rec={run:cfg.run,id:g.id,card:c.card,content:cfg.content,manifestSHA,project:g.proof.source,identity:c.identity,
   start:now(),session:doc.session,epoch:doc.epoch,rust,audit,before:null,calls:[],images:{},edits:[]};
  const ref=c.ref,kind=ref.kind,knob=ref.knob;
  const detail={attempt:job.attempt,group:g.id,card:c.card,epoch:doc.epoch,target:spec.target,uid:spec.uid};
  const control=async(op,x={})=>(await log.send(op,{...detail,series:x.series},()=>invoke({...base,op,card:spec,...x}))).data;
  async function request(action,fields){
   const req={compId:spec.comp,targetId:spec.target,expect:{projectKey:doc.epoch},...fields};
   const key={...detail,target:req.targetId,expectSig:req.expectSig,request:sha(JSON.stringify(req))};
   const reply=await log.send(action,key,()=>js(jsOf(rpc,action,req)));
   rec.calls.push({action,req,ticket:reply.ticket,reply:reply.data});
   return reply.data;
  }
  async function mirror(rig=false){
   const id=rig?spec.rig:spec.target,reply=await request('read',{targetId:id});
   A.equal(reply.targetId,id);A.equal(reply.compId,spec.comp);A.ok(reply.sig&&reply.params);
   A.equal(reply.mode,rig?'cam-rig':kind);A.equal(reply.state,'ready',c.card+' '+reply.reason);
   if(spec.rig)A.equal(reply.rig?.id,spec.rig);
   else A.equal(reply.instanceUid,spec.uid);
   return reply;
  }
  async function series(name){
   const list=c.pictures[name].map(({name,f})=>({name,f}));
   for(const e of list)A.ok(!fs.existsSync(child(job.dest,e.name)));
   const response=await control('render',{series:name,removed:name==='removed',images:list,dir:slash(job.dest),stop:slash(stop)});
   A.deepEqual(response.images.map(({f,name})=>({f,name})),list);
   rec.images[name]=response.images.map(e=>({...e,sha:frame(child(job.dest,e.name),e.bytes)}));
   write(child(job.dest,name+'.json'),{response,calls:rec.calls.slice(-2),images:rec.images[name]});
   return response;
  }
  try{
   rec.before=await control('select');let cur=rec.loaded=await mirror();
   const params=cur.params;
   A.ok(Number.isFinite(params[knob]),'该历史实例没有目标参数 '+knob);
   await series('loaded');
   for(const name of c.groups.slice(1,-1)){
    const mode=name==='direct'||name==='relative',requestValue=name==='low'?ref.lo:name==='high'?ref.hi:params[knob];
    const patch=kind==='bridge'?{}:{...params};patch[knob]=requestValue;
    const payload=mode?{similarityMode:name}:{params:patch};
    await query({...base,op:'guard',card:spec});
    const resp=await request('update',{expectSig:cur.sig,...payload});
    A.equal(resp.targetId,spec.target);A.equal(resp.compId,spec.comp);
    cur=await mirror();
    if(mode){
     rec[name]=cur;A.equal(cur.similarityMode,name);
    }else{
     rec.edits.push({name,knob,asked:requestValue,echo:resp.params[knob],read:cur.params[knob],same:cur.targetId===spec.target,
      expected:name==='reset'?ref.back:requestValue,ok:resp.params[knob]===requestValue&&cur.params[knob]===requestValue});
     if(name==='reset')rec.restored=cur;
    }
    await series(name);
   }
   const target=spec.rig?await mirror(true):cur;
   rec.beforeRemove=await query({...base,op:'guard',card:spec});
   rec.removeReply=await request('remove',{targetId:target.targetId,expectSig:target.sig});
   A.ok(rec.removeReply.removed&&rec.removeReply.targetId===target.targetId);
   rec.removed=await series('removed');rec.end=now();
   const done=finish(loc,job,g,c,cfg,rec);
   console.log('checkpoint',g.id,c.card,done.images,rec.edits.map(x=>x.ok?'ok':'diff').join('/'),done.digest);
  }catch(e){
   write(child(job.dest,'interrupted.json'),{at:now(),error:e.message,record:rec});
   throw e;
  }
 }
 async function run(which='all',count='50'){
  A.match(count,/^[1-9]\d?$/);A.ok(+count<=50);
  A.ok(!log.state().hold,'有未知回执，先执行 status，禁止重发');
  const groups=playlist(which);let left=Number(count);
  if(log.state().active)await restore();
  for(const g of groups){
   const todo=g.cards.filter(c=>!completed(loc,g,c,cfg)).slice(0,left);
   if(!todo.length)continue;
   if(fs.existsSync(stop))break;
   const f=fs.statfsSync(loc.proof);A.ok(f.bavail*f.bsize>1024**3,'证据目录剩余空间不足 1 GiB');
   const opened=await open(g);
   for(const c of todo){
    if(fs.existsSync(stop))break;
    await capture(g,c,opened);left--;
   }
   const home=await restore();
   if(!left||fs.existsSync(stop)||home.dirty)break;
  }
  return {executed:+count-left,paused:fs.existsSync(stop),remainingLimit:left};
 }
 async function status(){
  const b=log.state(),s=await panel(),doc=await state();
  return {run:cfg.run,content:cfg.content,panel:s,doc,checkpoint:b,stop,paused:fs.existsSync(stop),lab:loc.lab,proof:loc.proof};
 }
 return {run,restore,status,loc};
}
async function main(n,op,which,count){
 const ctx=context(n);
 if(op==='status'){console.log(JSON.stringify(await ctx.status()));return;}
 A.ok(op==='run'||op==='restore');
 const release=lock(ctx.loc.lab);
 try{console.log(JSON.stringify(await (op==='run'?ctx.run(which,count):ctx.restore())));}
 finally{release();}
}
module.exports={context,main,rpc,panelInfo};
if(require.main===module){
 const [id,op,which,count]=process.argv.slice(2);
 if(op==='stage'){const s=require('./legacy-stage.cjs');s.prepare(s.config(id),which);}
 else{
  A.ok(['run','status','restore'].includes(op));
  const native=require('./native-lib.cjs');native.main(()=>main(native,op,which,count));
 }
}
