'use strict';
// Only the designated operator may run the real host path. Cancel is a local
// marker checked between requests. It never connects to CEP or AE.
// node qa/legacy-bpc.cjs ae501 b01 run 32 pilot
// node qa/legacy-bpc.cjs ae501 b02 run 8,16,32 ten
// node qa/legacy-bpc.cjs ae501 b02 cancel|status|restore
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {source}=require('./legacy-bpc-host.cjs');
const m=require('./legacy-bpc-metric.cjs');
const {mainFixture,close}=require('./legacy-keyframes-run.cjs');
const {journal,lock,now}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs');
const {randomUUID}=require('node:crypto');
const jsOf=(fn,...args)=>'('+fn.toString()+')('+args.map(a=>JSON.stringify(a)).join(',')+')';
const same=(a,b)=>!!a&&!!b&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const delay=n=>new Promise(r=>setTimeout(r,n));
const stages=[
 ['outside',11,'opaque'],['first',12,'opaque'],['before',17,'opaque'],['peak',18,'opaque'],['after',19,'opaque'],['last',23,'opaque'],
 ['half',18,'half'],['clear',18,'clear'],['edge',18,'edge']
];
function hashFile(file){
 const stat=fs.lstatSync(file);A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
 const h=require('node:crypto').createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.allocUnsafe(1024*1024);
 try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}
 finally{fs.closeSync(fd);}
 return h.digest('hex');
}
function paths(n,label,make=false){
 A.match(label,/^[A-Za-z0-9_-]{1,28}$/);A.match(n.cfg.content,/^[a-f0-9]{8}$/);
 A.equal(n.cfg.fixture,path.join(n.out,'fixture.aep'));
 const key='bpc/'+n.cfg.content+'/'+label,local=child(n.out,key,make),proof=child(n.cfg.proof,key,make);
 return {local,proof,trial:child(local,'chart.aep'),original:child(proof,'original.json'),stop:child(local,'cancel.json')};
}
function cancel(run,label){
 const cfg=require('./studio-assets.cjs').config(run);
 const base=child(cfg.output,'bpc/'+cfg.content,false);
 A.match(label,/^[A-Za-z0-9_-]{1,28}$/);
 const local=child(base,label);
 A.ok(fs.existsSync(child(local,'operator.lock')),'此标签没有正在运行的校验');
 const stop=child(local,'cancel.json');
 if(!fs.existsSync(stop))write(stop,{label,at:now(),cancel:true});
 console.log('已请求停止。等当前回执后自动还原，未向 AE 发送命令。');
}
async function test(n,label,action='run',bits='8,16,32',group='ten'){
 A.ok(['run','status','restore'].includes(action));
 const plan=m.options(bits,group);
 const {cfg,host,js}=n,l=paths(n,label,action==='run'),log=journal(l.local);
 const env={trial:l.trial,main:cfg.fixture,content:cfg.content,proof:l.proof,target:null};
 const report={run:cfg.run,label,content:cfg.content,plan,start:now(),proof:l.proof,trial:l.trial,items:[],base:[],tickets:[],frames:0};
 const call=async(op,fields={})=>JSON.parse(await host(source({...env,op,...fields})));
 const record=(name,v)=>write(child(l.proof,name+'.json'),v);
 const status=async()=>{
  const q=await call('status');A.ok(q.ok,q.error);
  return {doc:q.data,panel:await js(jsOf(panelInfo)),log:log.state(),proof:l.proof,trial:l.trial,cancel:fs.existsSync(l.stop)};
 };
 if(action==='status'){console.log(JSON.stringify(await status()));return;}
 A.ok(fs.existsSync(l.local)&&fs.existsSync(l.proof),'试验目录不存在');
 A.ok(!log.state().hold,'存在未知回执，请核查状态，禁止重发');
 if(action==='run')A.ok(!fs.existsSync(l.original)&&!fs.existsSync(l.trial)&&!fs.existsSync(l.stop),'已有记录，请换用新标签');
 const release=lock(l.local);
 let aborted=false,seq=0,original,attempted=false,failed=null,restored=false,unsafe=false;
 function abort(){aborted=true;}
 function gate(){
  if(aborted||fs.existsSync(l.stop))throw Object.assign(Error('已请求终止'),{cancelled:true});
 }
 function inactive(q){
  A.ok(q.panel.connected&&!q.panel.busy&&!q.panel.editing&&!q.panel.locked&&!q.panel.uncertain&&!q.doc.rendering);
  A.ok(q.panel.rust?.alive&&!q.panel.pending.length);A.equal(q.panel.rust.content,cfg.content);A.equal(q.panel.rust.abi,10001);
  A.equal(q.doc.content,cfg.content);A.equal(q.doc.session,q.panel.session);
 }
 async function stable(){
  for(let i=0;i<20;i++){
   const q=await status();
   if(q.panel.uncertain||q.panel.locked||q.panel.pending.length)throw Error('宿主状态尚未核实');
   if(!q.panel.busy&&!q.panel.editing){inactive(q);return q;}
   await delay(120);
  }
  throw Error('面板仍繁忙，不操作工程');
 }
 async function invoke(op,fields={},allowRestore=false){
  if(!allowRestore)gate();
  const name=String(++seq).padStart(4,'0')+'-'+op,request={...env,...fields,op};
  const receipt=await log.send(op,{epoch:env.epoch,uid:env.target?.uid||null,record:name,request:sha(JSON.stringify(request))},()=>call(op,fields));
  record(name,{request,data:receipt.data});return receipt.data;
 }
 async function command(op,fields){
  gate();const req={compId:env.ids.shot,expect:{projectKey:env.epoch},...fields};
  const name=String(++seq).padStart(4,'0')+'-'+op;
  const r=await log.send(op,{epoch:env.epoch,uid:env.target?.uid||null,record:name,request:sha(JSON.stringify(req))},()=>js(jsOf(rpc,op,req)));
  record(name,{req,ticket:r.ticket,data:r.data});A.equal(r.ticket.action,op);A.ok(!r.ticket.code&&!r.ticket.query);
  report.tickets.push(r.ticket);return r.data;
 }
 async function restore(){
  A.ok(original&&!log.state().hold&&!unsafe);
  const s=await stable();A.equal(s.doc.session,original.session);A.equal(s.doc.content,cfg.content);
  A.equal(original.main,cfg.fixture);A.equal(hashFile(cfg.fixture),original.sha,'原试验副本已改变');
  if(same(s.doc.file,l.trial)){
   if(env.ids)A.equal(env.epoch,s.doc.epoch);
   env.session=original.session;env.epoch=s.doc.epoch;
   const ack=await invoke('restore',{original},true);
   A.ok(same(ack.file,cfg.fixture));A.notEqual(ack.epoch,env.epoch);
  }else A.ok(same(s.doc.file,cfg.fixture),'当前既非基线也非本试验工程，保留现场');
  const end=await stable();A.ok(same(end.doc.file,cfg.fixture));A.equal(end.doc.id,2);
  for(const key of ['bpc','workingSpace','linear'])A.equal(end.doc[key],original[key],'原工程 '+key);
  const after=await mainFixture(n);A.equal(after.layers,original.layers);A.equal(after.sha,original.sha);
  A.equal(after.dirty,original.dirty);A.deepEqual(after.selection,original.selection);A.deepEqual(after.resolution,original.resolution);
  A.ok(close(after.time,original.time));
  report.returned={...after,bpc:end.doc.bpc,workingSpace:end.doc.workingSpace,linear:end.doc.linear};
  record('returned-'+Date.now(),report.returned);restored=true;
 }
 async function capture(id,spec,raw,rawMode=false){
  const [key,frame,mode]=spec,file=child(l.proof,'b'+env.beforeBits+'-'+id+'-'+key+'.png');
  A.ok(!fs.existsSync(file),'输出文件已存在');
  const ack=await invoke('frame',{output:file,frame,mode});A.ok(same(ack.output,file));
  A.equal(ack.epoch,env.epoch);A.equal(ack.comp,env.ids.shot);A.equal(ack.mode,mode);A.equal(ack.bpc,env.beforeBits);
  A.equal(ack.frame,frame);A.deepEqual(ack.target,env.target);
  // saveFrameToPng may finish flushing after the scripting callback.
  let settled=null;
  for(let j=0;j<360;j++){
   try{
    const stat=fs.lstatSync(file);A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
    const b=fs.readFileSync(file);
    if(b.length>64&&b.length===stat.size&&b.toString('hex',b.length-8)==='49454e44ae426082'){
     if(settled===b.length)break;settled=b.length;
    }else settled=null;
   }catch(e){if(!['EBUSY','ENOENT','EPERM','EACCES'].includes(e.code))throw e;settled=null;}
   await delay(40);
   if(j===359)throw Error('No stable PNG after frame receipt');
  }
  const {image,summary}=m.identify(file,settled);summary.bytesAtReply=ack.bytes;
  const reference=key==='zero'||key==='removed'?'peak':key;
  if(rawMode){m.baseline(mode,frame,summary,env.beforeBits);raw[key]={image,summary};}
  const ref=raw[reference];
  report.frames++;
  return {key,frame,mode,...summary,reference:ref.summary.sha,delta:m.compare(ref.image,image)};
 }
 async function sample(){
  if(env.beforeBits!==32)return null;
  const spots={},errors=[];
  for(const points of [m.spots.slice(0,2),m.spots.slice(2)]){
   const stamp=randomUUID().replace(/-/g,'').slice(0,12),op=await invoke('sample',{frame:m.F,points,stamp});
   A.equal(op.epoch,env.epoch);A.equal(op.comp,env.ids.shot);A.deepEqual(op.target,env.target);
   const r=m.parseFloatPoints(op,stamp,points);
   if(r.valid)Object.assign(spots,r.spots);else errors.push(r.error);
  }
  return {...m.floatStatus(spots),errors};
 }
 async function checkTarget(){
  const ctl=await invoke('check');
  A.equal(ctl.doc.epoch,env.epoch);A.equal(ctl.shot,env.ids.shot);A.equal(ctl.plate,env.ids.plate);
  A.deepEqual(ctl.target,env.target);A.equal(ctl.doc.bpc,env.beforeBits);return ctl;
 }
 async function readTarget(){
  const target=env.target;
  const reply=await command('read',{targetId:target.id});
  A.equal(reply.compId,env.ids.shot);A.equal(reply.targetId,target.id);A.equal(reply.mode,'fx');
  A.equal(reply.instanceUid,target.uid);A.equal(reply.fx,target.type);A.equal(reply.state,'ready');
  A.ok(reply.sig&&reply.active);A.equal(reply.scope.mode,'full');A.equal(reply.params.amount,target.amount);
  A.equal(reply.params.durationFrames,12);A.equal(reply.params.peak,50);A.equal(Math.round(reply.cut*30),m.F);
  A.deepEqual(reply.window.map(t=>Math.round(t*30)),[12,23]);return reply;
 }
 async function card(d,raw,base){
  const {type,amount}=d;
  const reply=await command('stack',{fx:type,atCti:true,scope:'full',frames:12,params:{peak:50,sustain:0,amount},
   expect:{projectKey:env.epoch,time:m.F/30}});
  A.equal(reply.preset,'fx-'+type);A.equal(reply.compId,env.ids.shot);A.ok(reply.instanceUid&&reply.targetId);
  env.target={type,id:reply.targetId,uid:reply.instanceUid,amount,first:12,last:23};
  const ctl=await checkTarget(),active=await readTarget();
  const row={bits:env.beforeBits,type,backend:ctl.backend,target:{...env.target},params:active.params,frames:[],float:null};
  for(const spec of stages)row.frames.push(await capture(type,spec,raw));
  row.float=await sample();
  const zero=await command('update',{targetId:env.target.id,expectSig:active.sig,params:{...active.params,amount:0}});
  A.equal(zero.targetId,env.target.id);A.equal(zero.params.amount,0);
  env.target.amount=0;
  const muted=await readTarget();
  row.frames.push(await capture(type,['zero',18,'opaque'],raw));
  const remove=await command('remove',{targetId:env.target.id,expectSig:muted.sig});
  A.ok(remove.removed);A.equal(remove.targetId,env.target.id);
  env.target=null;await checkTarget();
  row.frames.push(await capture(type,['removed',18,'opaque'],raw));
  row.issues=m.flags(base.float,row);
  record('b'+env.beforeBits+'-'+type,row);
  report.items.push(row);console.log('bpc',row.bits,type,row.issues.length,'checks flagged');
 }
 process.on('SIGINT',abort);
 try{
  const start=await stable(),s=start.panel;
  env.session=s.session;env.epoch=start.doc.epoch;report.session=s.session;report.rust=s.rust;report.ae=start.doc.ae;
  const idle=await js(jsOf(rpc,'recoveryState',{}));
  A.ok(idle.ok&&Object.values(idle.data.counts).every(x=>x===0),'宿主任务未结束');
  if(action==='restore'){
   original=read(l.original);A.equal(original.session,s.session);A.equal(original.content,cfg.content);
   seq=log.history().filter(q=>q.type==='start').length;
   await restore();console.log('restored',report.returned.layers,report.returned.bpc,'bpc');return;
  }
  A.ok(same(start.doc.file,cfg.fixture)&&start.doc.id===2&&!start.doc.dirty,'请保存并激活 47 层试验副本');
  original={...await mainFixture(n),bpc:start.doc.bpc,workingSpace:start.doc.workingSpace,linear:start.doc.linear};
  A.equal(original.epoch,start.doc.epoch);A.equal(original.dirty,false);A.equal(original.content,cfg.content);
  env.tag='Dove channels '+label+' '+randomUUID().slice(0,8);
  record('original',original);record('plan',{plan,tag:env.tag,content:cfg.content,sources:Object.fromEntries(
   ['legacy-bpc','legacy-bpc-host','legacy-bpc-metric','legacy-proof','legacy-keyframes-run','legacy-run'].map(k=>[k,hashFile(path.join(__dirname,k+'.cjs'))]))});
  attempted=true;
  const created=await invoke('create',{bits:plan.bits[0]});
  A.ok(same(created.doc.file,l.trial)&&!created.doc.dirty);A.notEqual(created.doc.epoch,env.epoch);
  env.ids=created.ids;env.epoch=created.doc.epoch;env.beforeBits=created.doc.bpc;
  report.ids=env.ids;report.epoch=env.epoch;
  for(const bpc of plan.bits){
   if(bpc!==env.beforeBits){
    const r=await invoke('depth',{bits:bpc});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bpc);env.beforeBits=bpc;
   }
   await checkTarget();
   const raw={},base={bits:bpc,frames:[]};
   for(const spec of stages)base.frames.push(await capture('raw',spec,raw,true));
   base.float=await sample();report.base.push(base);record('b'+bpc+'-raw',base);
   for(const d of plan.cards)await card(d,raw,base);
  }
 }catch(e){
  failed=e;unsafe=!!log.state().hold;
 }finally{
  if(action==='run'&&attempted&&!unsafe){
   try{await restore();}catch(e){failed=Error((failed?failed.message+'；':'')+'恢复待核查 '+e.message);}
  }
  process.removeListener('SIGINT',abort);release();
 }
 if(action==='restore'){if(failed)throw failed;return;}
 report.end=now();report.restored=restored;report.cancelled=!!failed?.cancelled;report.error=failed?.message||null;
 report.hold=log.state().hold;report.issues=report.items.reduce((n,q)=>n+q.issues.length,0);
 record(failed?(report.cancelled?'cancelled':'interrupted')+'-'+Date.now():'summary',report);
 console.log('bpc',report.items.length,'cards',report.frames,'frames',report.issues,'flags','restored',restored,l.proof);
 if(failed&&!report.cancelled)throw failed;
}
if(require.main===module){
 const [run,label,action,bits,group]=process.argv.slice(2);
 if(action==='cancel')cancel(run,label);
 else{
  A.ok(!action||['run','restore','status'].includes(action));m.options(bits,group);
  const n=require('./native-lib.cjs');n.main(()=>test(n,label,action,bits,group));
 }
}
module.exports={paths,cancel,stages,test};
