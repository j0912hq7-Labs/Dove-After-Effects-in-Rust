'use strict';
// Sole operator only. "plan" and "cancel" never instantiate native-lib.
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {journal,lock,now}=require('./legacy-proof.cjs'),{mainFixture,close}=require('./legacy-keyframes-run.cjs');
const {panelInfo,rpc}=require('./legacy-run.cjs'),{waitShot}=require('./legacy-chart-bands.cjs');
const scenario=require('./ownership-cases.cjs'),host=require('./ownership-host.cjs'),fault=require('./ownership-fault.cjs'),picture=require('./legacy-chart-metric.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const jsOf=(f,...a)=>'('+f.toString()+')('+a.map(v=>JSON.stringify(v)).join(',')+')';
const same=(x,y)=>!!x&&!!y&&path.resolve(x).toLowerCase()===path.resolve(y).toLowerCase();
const allowed=/^(trial|baseline|saved|same-id|custom)\.aep$/;
function fileHash(file){
 const st=fs.lstatSync(file);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1,'只接受普通单链接文件');
 const h=require('node:crypto').createHash('sha256'),b=Buffer.allocUnsafe(1048576),fd=fs.openSync(file,'r');
 try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)h.update(b.subarray(0,n));}
 finally{fs.closeSync(fd)}
 return h.digest('hex');
}
function locations(n,label,make=false){
 const cfg=n.cfg;A.match(cfg.run,/^ae[0-9]+$/);A.match(cfg.content,/^[0-9a-f]{8}$/);A.match(label,/^[a-z0-9_-]{1,24}$/);
 A.equal(cfg.fixture,path.join(n.out,'fixture.aep'));A.equal(cfg.proof,path.join(n.out,'pending'));
 const key='ownership/'+cfg.content+'/'+label,local=child(n.out,key,make),proof=child(cfg.proof,key,make);
 return {local,proof,trial:child(local,'trial.aep'),stop:child(local,'cancel.json'),original:child(proof,'original.json'),plan:child(proof,'plan.json')};
}
function cancel(run,label){
 const cfg=require('./studio-assets.cjs').config(run);
 const loc=locations({cfg:{...cfg,proof:path.join(cfg.output,'pending')},out:cfg.output},label);
 A.ok(fs.existsSync(child(loc.local,'operator.lock')),'没有正在运行的操作');
 if(!fs.existsSync(loc.stop))write(loc.stop,{cancel:true,label,at:now()});
 console.log('已标记。等当前回执返回后恢复验收副本。');
}
async function panelRequest(action,request){
 const t=window.DoveTransport,d=()=>window.DoveRust.details(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),start=Date.now();
 while(t.observationPending()||d().pending){if(Date.now()-start>15000)return {ok:false,error:'panel busy'};await sleep(60);}
 const panel=window.DoveStudioState();
 if(panel.busy||panel.locked||panel.uncertain||panel.editing||t.unsettled().length)return {ok:false,error:'pending client state'};
 const seen=new Set(d().timings.map(v=>v.id));let data=null,code='',error='',unknown=false;
 try{data=await t.request(action,request,125000,'ownership',true)}
 catch(e){
  code=e.code||'ERROR';error=String(e.message||e);
  unknown=!!e.unknownOutcome||/TIMEOUT|NATIVE|OUTCOME|TRANSPORT|WORKER/.test(code);
 }
 if(unknown)return {ok:false,unknown:true,error:code+' '+error};
 for(let i=0;i<240;i++){
  const list=d().timings.filter(v=>v.action===action&&!seen.has(v.id));
  if(list.length===1){
   const ticket=list[0];
   if(ticket.query||ticket.code!==code||t.unsettled().length)return {ok:false,unknown:true,error:'uncertain ticket '+ticket.id};
   return {ok:true,ticket,data,code,error};
  }
  if(list.length>1)break;
  await sleep(25);
 }
 return {ok:false,unknown:true,error:'receipt not bound '+action};
}
async function waitCapture(p){
 try{
  const written=await window.DoveGenerate.waitFrames(p.job,{stallMs:30000,firstMs:60000});
  return {ok:true,data:{written}};
 }catch(e){return {ok:false,error:String(e.message||e)}}
}
function safeInside(base,dir){
 const rel=path.relative(base,path.resolve(dir));
 A.ok(rel&&!rel.startsWith('..')&&!path.isAbsolute(rel),'只允许临时试验目录');
 A.ok(same(child(base,rel.split(path.sep).join('/')),dir));return dir;
}
function verifyJob(loc,env,q,kind){
 A.ok(q&&q.dir);safeInside(loc.local,q.dir);
 const root=path.basename(env.trial,'.aep');
 if(kind==='capture'){
  A.match(q.id,/^Dove_[a-z0-9]+$/);
  A.ok(same(q.dir,path.join(loc.local,root+' 德芙画面',q.id)),'取帧目录与本次副本不符');
 }else{
  A.equal(kind,'roto');A.match(q.job,/^Roto_[a-z0-9]+$/);
  A.ok(same(q.dir,path.join(loc.local,root+' 德芙Roto',q.job))&&same(q.inDir,path.join(q.dir,'frames'))&&same(q.outDir,path.join(q.dir,'out')));
  safeInside(loc.local,q.inDir);safeInside(loc.local,q.outDir);
 }
}
async function fullRoto(q){
 const list=[];
 for(const side of ['a','b'])for(let i=0;i<q.frames;i++)list.push(side+'_'+String(i).padStart(4,'0')+'.png');
 let previous='';
 for(let j=0;j<500;j++){
  const sizes=list.map(n=>{const f=child(q.inDir,n);if(!fs.existsSync(f))return 0;
   const st=fs.lstatSync(f);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);return st.size;});
  const tag=sizes.join(',');
  if(tag===previous&&sizes.every(z=>z>48)){
   const out=[];
   for(const n of list){
    const b=fs.readFileSync(child(q.inDir,n));
    if(b.toString('hex',0,8)!=='89504e470d0a1a0a'||b.toString('hex',b.length-8)!=='49454e44ae426082')break;
    out.push({name:n,bytes:b.length,sha:sha(b)});
   }
   if(out.length===list.length)return out;
  }
  previous=tag;await delay(100);
 }
 throw Error('Roto 试验帧尚未稳定，未提交生成');
}
async function run(n,label,action,group){
 A.ok(['run','restore','status'].includes(action));
 const {cfg}=n,loc=locations(n,label,action==='run'),log=journal(loc.local);
 const env={content:cfg.content,proof:loc.proof,main:cfg.fixture,trial:loc.trial,tag:'OWN-'+label,kind:'owned',target:null};
 const status=async()=>{
  const panel=await n.js(jsOf(panelInfo));
  const q=JSON.parse(await n.host(host.source({...env,op:'status'})));A.ok(q.ok,q.error);
  return {panel,doc:q.data,receipts:log.state(),cancelled:fs.existsSync(loc.stop),proof:loc.proof};
 };
 if(action==='status'){console.log(JSON.stringify(await status()));return;}
 A.ok(fs.existsSync(loc.local)&&fs.existsSync(loc.proof));A.ok(!log.state().hold,'未知回执，先查 status，禁止重发');
 if(action==='run')A.ok(!fs.readdirSync(loc.local).length&&!fs.readdirSync(loc.proof).length,'试验标签已有记录，请更换标签');
 const plan=action==='run'?scenario.plan(group):read(loc.plan).plan;
 const writer=fault.build(cfg.extension),release=lock(loc.local);
 const report={run:cfg.run,content:cfg.content,label,start:now(),plan,proof:loc.proof,
  writer:{sha:writer.sha,live:writer.live,bridge:writer.bridge,functions:writer.functions},tickets:[],frames:[],files:[],checks:[],flags:[]};
 let attempted=false,restored=false,aborted=false,error=null,original,pending=null;
 let seq=log.history().filter(r=>r.type==='start').length;
 const stop=()=>{aborted=true};
 const gate=()=>{if(aborted||fs.existsSync(loc.stop))throw Object.assign(Error('停止标记已确认'),{cancelled:true})};
 const record=(name,data)=>write(child(loc.proof,name+'.json'),data);
 const num=op=>String(++seq).padStart(5,'0')+'-'+op;
 function owner(file){
  A.match(path.basename(file),allowed);A.ok(same(path.dirname(file),loc.local));safeInside(loc.local,file);return file;
 }
 async function stable(){
  for(let i=0;i<55;i++){
   const s=await status(),p=s.panel;
   A.ok(p.connected&&!p.locked&&!p.uncertain&&!p.pending.length&&!s.doc.rendering,'存在未决操作');
   A.equal(s.doc.session,p.session);A.equal(s.doc.content,cfg.content);
   A.ok(p.rust?.alive&&p.rust.abi===10001&&p.rust.content===cfg.content,'Rust 内容不符');
   if(!p.editing&&!p.busy&&!p.rust.pending&&!p.observing)return s;
   await delay(100);
  }
  throw Error('等待面板空闲超时');
 }
 async function invoke(op,fields={},recovery=false){
  if(!recovery)gate();
  const req={...env,...fields,op},script=host.source(req,writer),name=num(op==='owned'?fields.phase:op);
  const t=Date.now();
  const q=await log.send(op,{record:name,epoch:env.epoch,input:sha(script)},async()=>{
   const v=JSON.parse(await n.host(script));if(!v.ok)record(name,{req,reply:v});return v;
  });
  record(name,{req,data:q.data,ms:Date.now()-t});return q.data;
 }
 async function command(op,fields={},allow=[],recovery=false){
  if(!recovery)gate();
  const req={compId:env.ids.shot,expect:{projectKey:env.epoch},...fields};
  const name=num(op),t=Date.now();
  const v=await log.send(op,{record:name,epoch:env.epoch,input:sha(JSON.stringify(req))},()=>n.js(jsOf(panelRequest,op,req)));
  A.equal(v.ticket.action,op);A.equal(v.ticket.code,v.code);A.ok(!v.ticket.query);
  const row={req,code:v.code,error:v.error,allowed:allow,ticket:v.ticket,data:v.data,ms:Date.now()-t};
  record(name,row);report.tickets.push(v.ticket);
  if(allow.length){A.ok(allow.includes(v.code),op+' 应拒绝 '+allow.join('/')+'，返回 '+(v.code||'成功')+' '+v.error);return v;}
  A.ok(!v.code,op+' '+v.code+' '+v.error);return v.data;
 }
 async function wait(p,roto){
  gate();const name=num('waitFrames');
  const q=await log.send('waitFrames',{record:name,epoch:env.epoch,job:p.job.id},()=>n.js(jsOf(roto?waitCapture:waitShot,p)));
  record(name,{job:p.job.id,data:q.data});A.equal(q.data.written,p.job.last-p.job.first+1);return q.data;
 }
 function track(q,kind){
  verifyJob(loc,env,q,kind);pending={kind,q,epoch:env.epoch};
 }
 async function waitRoto(q){
  verifyJob(loc,env,q,'roto');const frames=await fullRoto(q);record('written-'+q.job,{frames});
 }
 function seed(q){
  gate();
  A.ok(plan.replacement&&pending&&pending.kind==='roto'&&pending.q===q&&pending.epoch===env.epoch);
  verifyJob(loc,env,q,'roto');
  A.ok(!pending.seed);const fields=pending.seed=[];
  require('./ownership-roto.cjs').createFields(q,fields);
  record('synthetic-'+q.job,{synthetic:true,kind:'ownership-only',size:q.size,fields});
  gate();return fields;
 }
 async function cancelJob(){
  if(!pending)return;
  A.ok(!log.state().hold);const {q,kind,epoch}=pending;verifyJob(loc,env,q,kind);A.equal(epoch,env.epoch);
  const live=await stable();A.ok(same(live.doc.file,env.trial)&&live.doc.epoch===epoch&&live.doc.session===env.session);
  if(kind==='roto'){
   if(plan.replacement&&pending.seed)require('./ownership-roto.cjs').verifyFields(q,pending.seed);
   else A.ok(fs.readdirSync(q.outDir).length===0,'无模型的试验输出目录出现未知文件，保留现场');
   A.ok(fs.readdirSync(q.inDir).every(t=>/^[ab]_[0-9]{4}\.png$/.test(t)));
   A.ok(fs.readdirSync(q.dir).every(t=>t==='frames'||t==='out'));
  }
  const d=await command(kind==='roto'?'rotoCancel':'cancel',{job:kind==='roto'?q.job:q.id},[],true);
  A.ok(d.cancelled,'临时任务未结束');pending=null;
 }
 async function frame(name,index){
  gate();A.match(name,/^[a-z0-9_-]+$/);
  const output=child(loc.proof,name+'.png');A.ok(!fs.existsSync(output));
  const ack=await invoke('frame',{frame:index,output});
  A.ok(same(ack.output,output));A.equal(ack.epoch,env.epoch);A.equal(ack.frame,index);
  A.equal(ack.comp,env.ids.shot);A.deepEqual(ack.target,env.target);A.equal(ack.bpc,8);
  const f=await picture.completed(output);f.meta.bytesAtReply=ack.bytes;report.frames.push(f.meta);return f;
 }
 async function open(phase,file){
  const next=owner(child(loc.local,file));A.ok(!pending);
  const old=env.trial,oldEpoch=env.epoch,copy=phase==='fork'?fileHash(old):null;
  if(phase==='saveAs'||phase==='fork')A.ok(!fs.existsSync(next));
  else A.ok(same(next,old)&&fs.existsSync(next));
  const q=await invoke('owned',{phase,next,sourceCase:plan.sources});
  A.ok(same(q.file,next));A.equal(q.session,env.session);A.equal(q.content,cfg.content);
  env.trial=next;env.epoch=q.epoch;A.notEqual(q.epoch,oldEpoch);A.equal(q.id,env.ids.shot);
  const hash=fileHash(next);if(copy)A.equal(hash,copy);
  report.files.push({phase,epoch:q.epoch,file:next,sha:hash});return q;
 }
 async function cycle(){
  A.ok(plan.cycle&&!pending&&!log.state().hold);
  const before=await stable(),origin=await n.js('window.performance.timeOrigin');
  const name=num('cycle');
  const v=await log.send('cycle',{record:name,epoch:env.epoch},async()=>{
    await n.call('Page.reload',{ignoreCache:true});
    for(let i=0;i<100;i++){
      await delay(250);
      let ready;try{ready=await n.js('window.DovePanelInfo&&window.DovePanelInfo().connected&&window.performance.timeOrigin')}catch(e){continue;}
      if(!ready||origin===ready)continue;
      const after=await stable();
      if(after.doc.epoch!==before.doc.epoch||after.panel.session!==env.session)return {ok:false,unknown:true,error:'重载后会话已变化'};
      return {ok:true,data:{before:origin,after:ready,session:after.panel.session,epoch:after.doc.epoch}};
    }
    return {ok:false,unknown:true,error:'重载回执未确认'};
  });record(name,v.data);
 }
 async function restore(){
  A.ok(original&&!log.state().hold&&!pending);const s=await stable();
  A.equal(s.doc.session,original.session);A.equal(s.doc.content,original.content);
  A.equal(cfg.fixture,original.main);A.equal(fileHash(cfg.fixture),original.sha,'原验收副本文件已改变');
  if(!same(s.doc.file,cfg.fixture)){
   owner(s.doc.file);A.equal(s.doc.epoch,env.epoch);A.ok(same(s.doc.file,env.trial),'工程已切换，保留现场');
   const ack=await invoke('restore',{original},true);A.ok(same(ack.file,cfg.fixture));A.notEqual(ack.epoch,env.epoch);
  }
  const active=await stable();A.ok(same(active.doc.file,cfg.fixture));A.equal(active.doc.id,2);
  const returned=await mainFixture(n);
  for(const key of ['sha','layers','count','dirty','selection','resolution','content','session'])A.deepEqual(returned[key],original[key]);
  for(const key of ['bpc','workingSpace','linear']){A.equal(active.doc[key],original[key]);returned[key]=original[key]}
  A.ok(close(returned.time,original.time));record('returned-'+Date.now(),returned);report.returned=returned;restored=true;
 }
 process.on('SIGINT',stop);
 try{
  const s=await stable();env.session=s.panel.session;env.epoch=s.doc.epoch;
  report.rust=s.panel.rust;report.session=env.session;report.ae=s.doc.ae;
  const idle=await n.js(jsOf(rpc,'recoveryState',{}));
  A.ok(idle.ok&&Object.values(idle.data.counts).every(v=>v===0),'宿主仍有活动任务');
  if(action==='restore'){
   original=read(loc.original);if(!same(s.doc.file,cfg.fixture))env.trial=owner(s.doc.file);
   await restore();return report;
  }
  A.ok(same(s.doc.file,cfg.fixture)&&!s.doc.dirty&&s.doc.id===2,'请先激活保存完好的 47 层试验副本');
  A.match(String(s.doc.ae),/^27\./);
  original={...await mainFixture(n),bpc:s.doc.bpc,workingSpace:s.doc.workingSpace,linear:s.doc.linear};
  A.equal(original.epoch,env.epoch);A.equal(original.dirty,false);A.equal(original.session,env.session);
  const sources={};
  for(const file of ['host.jsx','bridge.jsx','live.jsx','rust-host.jsx','roto.jsx','capture.jsx'])sources[file]=fileHash(path.join(cfg.extension,'jsx',file));
  for(const file of ['ownership-run','ownership-cases','ownership-host','ownership-fault','legacy-chart-host','legacy-chart-bands','legacy-keyframes-run','legacy-proof'])sources[file]=fileHash(path.join(__dirname,file+'.cjs'));
  if(plan.replacement)sources['ownership-roto']=fileHash(path.join(__dirname,'ownership-roto.cjs'));
  A.equal(sources['live.jsx'],writer.live);A.equal(sources['bridge.jsx'],writer.bridge);
  record('original',original);record('plan',{plan,writer:report.writer,run:cfg.run,content:cfg.content,trial:loc.trial,label,sources});
  gate();attempted=true;
  const created=await invoke('create',{charts:[plan.chart]});A.ok(same(created.doc.file,loc.trial));A.notEqual(created.doc.epoch,env.epoch);
  env.epoch=created.doc.epoch;env.ids=created.sets[0];A.equal(created.doc.id,env.ids.shot);A.equal(created.doc.bpc,8);
  await scenario.run({env,plan,report,record,invoke,command,frame,wait,waitRoto,seed,cycle,open,delay,track,cancelJob,done(){pending=null}});
 }catch(e){error=e;}
 finally{
  if(action==='run'&&attempted&&!log.state().hold){
   let cancelError;
   try{await cancelJob()}catch(e){cancelError=e}
   if(cancelError)error=Error((error?error.message+'；':'')+'停止临时任务待核查 '+cancelError.message);
   if(!pending&&!log.state().hold)try{await restore()}catch(e){error=Error((error?error.message+'；':'')+'恢复待核查 '+e.message);}
  }
  process.removeListener('SIGINT',stop);release();
 }
 if(action==='restore'){if(error)throw error;return report;}
 report.finish=now();report.restored=restored;report.hold=log.state().hold;report.cancelled=!!error?.cancelled;report.error=error?.message||null;
 record(error?(report.cancelled?'cancelled':'interrupted')+'-'+Date.now():'summary',report);
 console.log(JSON.stringify({group,label,checks:report.checks.length,tickets:report.tickets.length,frames:report.frames.length,
  flags:report.flags,restored,hold:!!report.hold,proof:loc.proof}));
 if(error&&!report.cancelled)throw error;
 if(report.flags.length)process.exitCode=2;
 return report;
}
module.exports={run,locations,verifyJob,fullRoto,panelRequest};
if(require.main===module){
 const [runId,label,action,group]=process.argv.slice(2);
 A.match(runId,/^ae[0-9]+$/);A.match(label,/^[a-z0-9_-]{1,24}$/);A.ok(['plan','run','status','restore','cancel'].includes(action));
 if(action==='plan')console.log(JSON.stringify({plan:scenario.plan(group),writer:fault.build().sha,offline:true}));
 else if(action==='cancel')cancel(runId,label);
 else{
  A.equal(process.env.DOVE_WRITE_LOCAL,'1','只允许本机验收目录 pending');
  if(action==='run')scenario.plan(group);
  const n=require('./native-lib.cjs');n.main(()=>run(n,label,action,group));
 }
}

