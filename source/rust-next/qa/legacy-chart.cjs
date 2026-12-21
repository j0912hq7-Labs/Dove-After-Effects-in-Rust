'use strict';
// Operator only. All paths except cancel use the one native-lib connection.
// node qa/legacy-chart.cjs ae501 LABEL run probe[-pilot] | radiance[-pilot] | overlay[-pilot|-all] | bands[-pilot]
// node qa/legacy-chart.cjs ae501 LABEL status | restore | cancel
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {journal,lock,now}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs'),{randomUUID}=require('node:crypto');
const {mainFixture,close}=require('./legacy-keyframes-run.cjs');
const metric=require('./legacy-chart-metric.cjs'),hostChart=require('./legacy-chart-host.cjs');
const jsOf=(fn,...args)=>'('+fn.toString()+')('+args.map(v=>JSON.stringify(v)).join(',')+')';
const same=(a,b)=>!!a&&!!b&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const delay=n=>new Promise(r=>setTimeout(r,n));
function options(group){
 if(/^floatgw(?:-before|-analysis|-contrast)?$/.test(group))return require('./legacy-chart-floatgw.cjs').options(group);
 if(/^float(?:-signed|-before)?$/.test(group))return require('./legacy-chart-float.cjs').options(group);
 if(/^prism(?:-fov|-delta|-split(?:-native|-pilot|-points|-glint|-barrier|-layers|-toggle|-branch(?:-pilot)?)?|-finish(?:-pilot)?|-pilot|-float|-vr|-edge|-live|-live-pilot|-crt|-crt-motion|-crt-motion8|-plain|-plain-pilot|-pack|-native)?$/.test(group))return require('./legacy-chart-prism.cjs').options(group);
 if(/^alpha51(?:-pilot|-optics|-pt|-mix|-verify|-levels|-flat)?$/.test(group))return require('./legacy-chart-alpha51.cjs').options(group);
 if(/^prism8x(?:-layer|-adjust|-trace)?$/.test(group))return require('./legacy-chart-prism8x.cjs').options(group);
 if(/^prism8c(?:-pilot|-[1-9]|-[1-3]\d|-4[01])?$/.test(group))return require('./legacy-chart-prism8c.cjs').options(group);
 if(/^prism8s/.test(group))throw Error('The 16-bit Calculations trial is disabled after an AE crash. Retain existing receipts. No retry.');
 if(/^prism8r(?:-pilot|-fractions)?$/.test(group))return require('./legacy-chart-prism8r.cjs').options(group);
 if(/^prism8k(?:-matrix|-double)?$/.test(group))return require('./legacy-chart-prism8k.cjs').options(group);
 if(/^prism8q(?:-alpha)?$/.test(group))return require('./legacy-chart-prism8q.cjs').options(group);
 if(/^prism8n(?:-pilot|-motion|-trace)?$/.test(group))return require('./legacy-chart-prism8n.cjs').options(group);
 if(/^prism8m(?:-pilot|-motion|-trace)?$/.test(group))return require('./legacy-chart-prism8m.cjs').options(group);
 if(/^prism8(?:-pilot|-motion|-trace)?$/.test(group))return require('./legacy-chart-prism8.cjs').options(group);
 if(/^finish8(?:-pilot|-alpha|-analysis|-veil)?$/.test(group))return require('./legacy-chart-finish8.cjs').options(group);
 if(/^finishdiag(?:-alpha|-opacity|-opacity-alpha|-edge)?$/.test(group))return require('./legacy-chart-finishdiag.cjs').options(group);
 if(/^finish(?:-pilot|-alpha|-analysis|-native|-direct)?$/.test(group))return require('./legacy-chart-finish.cjs').options(group);
 if(/^gradient(?:-pilot|-analysis)?$/.test(group))return require('./legacy-chart-gradient.cjs').options(group);
 if(/^faultline-(vr|gate)(?:-pilot)?$/.test(group))return require('./legacy-chart-poles.cjs').options(group);
 if(/^crtlive(?:-pilot|-components|-precision|-alpha)?$/.test(group))return require('./legacy-chart-crtlive.cjs').options(group);
 if(group==='faultline-crt')return require('./legacy-chart-crt.cjs').options(group);
 if(/^faultline(?:-pilot|-deep|-glow|-roll|-probe|-native|-hdr|-bands)?$/.test(group))return require('./legacy-chart-faultline.cjs').options(group);
 if(/^maskfx(?:-add)?(?:-pilot)?$/.test(group))return require('./legacy-chart-maskfx.cjs').options(group);
 if(/^optics-bypass(?:-pilot)?$/.test(group))return require('./legacy-chart-optical-bypass.cjs').options(group);
 if(/^optics(?:-pilot)?$/.test(group))return require('./legacy-chart-optics.cjs').options(group);
 if(/^radiance(?:-pilot|-lens)?$/.test(group))return require('./legacy-chart-radiance.cjs').options(group);
 if(/^probe(?:-pilot)?$/.test(group))return require('./legacy-chart-probe.cjs').options(group);
 return metric.options(group);
}
function hash(file){
 const stat=fs.lstatSync(file);A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
 const h=require('node:crypto').createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.allocUnsafe(1<<20);
 try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}
 finally{fs.closeSync(fd);}
 return h.digest('hex');
}
function paths(n,label,make=false){
 A.match(label,/^[A-Za-z0-9_-]{1,28}$/);A.match(n.cfg.content,/^[a-f0-9]{8}$/);
 A.equal(n.cfg.fixture,path.join(n.out,'fixture.aep'));A.equal(n.cfg.proof,path.join(n.out,'pending'));
 const key='chart/'+n.cfg.content+'/'+label,local=child(n.out,key,make),proof=child(n.cfg.proof,key,make);
 return {local,proof,original:child(proof,'original.json'),trial:child(local,'chart.aep'),stop:child(local,'cancel.json')};
}
function cancel(run,label){
 const cfg=require('./studio-assets.cjs').config(run);A.match(label,/^[A-Za-z0-9_-]{1,28}$/);
 const local=child(cfg.output,'chart/'+cfg.content+'/'+label);
 A.ok(fs.existsSync(child(local,'operator.lock')),'该标签没有运行中的校验');
 const marker=child(local,'cancel.json');
 if(!fs.existsSync(marker))write(marker,{label,at:now(),cancel:true});
 console.log('停止标记已写。等当前回执后恢复副本，未向 AE 另发请求。');
}
async function test(n,label,action,group){
 A.ok(['run','status','restore'].includes(action));
 const {cfg,host,js}=n,loc=paths(n,label,action==='run'),log=journal(loc.local);
 const plan=action==='run'?options(group):null;
 const isProbe=!!plan&&/^(probe|radiance|optics|maskfx|faultline|crtlive|prism|floatgw(?:-before|-analysis|-contrast)?$|float(?:-signed|-before)?$)/.test(plan.group);
 const polar=!!plan&&/^faultline-(vr|gate)(?:-pilot)?$/.test(plan.group);
 const optical=!!plan&&plan.group.startsWith('optics-bypass');
 const crt=!!plan&&plan.group==='faultline-crt';
 const generator=polar?require('./legacy-chart-poles.cjs').source:crt?require('./legacy-chart-crt.cjs').source:optical?require('./legacy-chart-optical-bypass.cjs').source:
 (isProbe||plan?.group.startsWith('bands')||plan?.group.startsWith('gradient')||plan?.group.startsWith('finish')||plan?.group.startsWith('alpha51'))?require('./legacy-chart-'+plan.group.split('-')[0]+'.cjs').source:hostChart.source;
 const env={trial:loc.trial,main:cfg.fixture,proof:loc.proof,content:cfg.content,target:null};
 const report={run:cfg.run,content:cfg.content,label,proof:loc.proof,trial:loc.trial,plan,start:now(),frames:0,tickets:[],items:[],issues:[]};
 const hostCall=async(op,extras={})=>JSON.parse(await host(generator({...env,...extras,op})));
 const record=(file,obj)=>write(child(loc.proof,file+'.json'),obj);
 async function status(){
  const q=await hostCall('status');A.ok(q.ok,q.error);
  return {doc:q.data,panel:await js(jsOf(panelInfo)),log:log.state(),trial:loc.trial,proof:loc.proof,cancel:fs.existsSync(loc.stop)};
 }
 if(action==='status'){console.log(JSON.stringify(await status()));return;}
 A.ok(fs.existsSync(loc.local)&&fs.existsSync(loc.proof));
 A.ok(!log.state().hold,'存在未知回执，先查 status，不得重发');
 if(action==='run')A.ok(!fs.existsSync(loc.original)&&!fs.existsSync(loc.stop)&&!fs.existsSync(loc.trial),'已有试验，请更换标签');
 const release=lock(loc.local);
 let original,failed=null,attempted=false,seq=0,aborted=false,restored=false;
 function abort(){aborted=true;}
 function gate(){
  if(aborted||fs.existsSync(loc.stop))throw Object.assign(Error('终止标记已确认'),{cancelled:true});
 }
 async function stable(){
  for(let i=0;i<35;i++){
   const s=await status(),p=s.panel;
   A.ok(p.connected&&!p.locked&&!p.uncertain&&!p.pending.length&&!s.doc.rendering,'面板或宿主存在未决任务');
   A.ok(p.rust?.alive&&p.rust.abi===10001);A.equal(p.rust.content,cfg.content);
   A.equal(s.doc.content,cfg.content);A.equal(s.doc.session,p.session);
   if(!p.editing&&!p.busy&&!p.rust.pending&&!p.observing)return s;
   await delay(120);
  }
  throw Error('宿主仍忙，未继续操作');
 }
 async function invoke(op,fields={},recovery=false){
  if(!recovery)gate();
  const name=String(++seq).padStart(5,'0')+'-'+op,request={...env,...fields,op};
  const result=await log.send(op,{epoch:env.epoch,uid:env.target?.uid||null,record:name,request:sha(JSON.stringify(request))},()=>hostCall(op,fields));
  record(name,{request,data:result.data});return result.data;
 }
 async function command(op,fields={},recovery=false){
  if(!recovery)gate();else A.equal(op,'cancel');
  const req={compId:env.ids.shot,expect:{projectKey:env.epoch},...fields},name=String(++seq).padStart(5,'0')+'-'+op;
  const result=await log.send(op,{epoch:env.epoch,uid:env.target?.uid||null,record:name,request:sha(JSON.stringify(req))},
   ()=>js(jsOf(rpc,op,req)));
  record(name,{req,ticket:result.ticket,data:result.data});
  A.equal(result.ticket.action,op);A.ok(!result.ticket.query&&!result.ticket.code);
  report.tickets.push(result.ticket);return result.data;
 }
 async function waitShot(prep,fn){
  gate();
  const name=String(++seq).padStart(5,'0')+'-waitShot';
  const res=await log.send('waitShot',{epoch:env.epoch,record:name,job:prep.job.id,request:sha(JSON.stringify(prep))},
   ()=>js(jsOf(fn,prep)));
  record(name,{data:res.data,job:prep.job});return res.data;
 }
 async function check(){
  const r=await invoke('check');
  A.equal(r.doc.epoch,env.epoch);A.equal(r.doc.id,env.ids.shot);A.equal(r.doc.bpc,env.beforeBits);A.deepEqual(r.target,env.target);
  return r;
 }
 async function frame(key,index){
  A.match(key,/^[a-z0-9_-]{1,90}$/);
  const output=child(loc.proof,key+'.png');A.ok(!fs.existsSync(output),'已有同名帧');
  const ack=await invoke('frame',{frame:index,output});A.ok(same(ack.output,output));
  A.equal(ack.epoch,env.epoch);A.equal(ack.frame,index);A.equal(ack.bpc,env.beforeBits);
  A.equal(ack.comp,env.ids.shot);A.deepEqual(ack.target,env.target);
  const f=await metric.completed(output);report.frames++;
  Object.assign(f.meta,{frame:index,bytesAtReply:ack.bytes,read:ack.read});return f;
 }
 async function restore(){
  A.ok(original&&!log.state().hold);
  const s=await stable();A.equal(s.doc.session,original.session);A.equal(s.doc.content,cfg.content);
  A.equal(original.main,cfg.fixture);A.equal(hash(cfg.fixture),original.sha,'基线文件变化');
  if(same(s.doc.file,loc.trial)){
   if(env.ids)A.equal(s.doc.epoch,env.epoch);
   env.session=original.session;env.epoch=s.doc.epoch;
   const result=await invoke('restore',{original},true);A.ok(same(result.file,cfg.fixture));A.notEqual(result.epoch,env.epoch);
  }else A.ok(same(s.doc.file,cfg.fixture),'当前工程与本测试不符，保留现场');
  const end=await stable();A.ok(same(end.doc.file,cfg.fixture));A.equal(end.doc.id,2);
  const after=await mainFixture(n);
  for(const k of ['sha','layers','count','dirty','selection','resolution','content'])A.deepEqual(after[k],original[k]);
  A.ok(close(after.time,original.time));
  report.returned={...after};
  for(const k of ['bpc','workingSpace','linear']){A.equal(end.doc[k],original[k]);report.returned[k]=end.doc[k];}
  record('returned-'+Date.now(),report.returned);restored=true;
 }
 const api={env,report,plan,loc,invoke,command,frame,record,check,stable,gate,delay:async ms=>{await delay(ms);gate();},waitShot,
  held:()=>!!log.state().hold,cancelJob:job=>command('cancel',{job},true),
  flag:(id,reason)=>report.issues.push({id,reason})};
 if(plan?.history)api.timings=()=>js('window.DoveRust.details().timings.slice(-48)');
 if(plan?.group.startsWith('gradient'))api.gradientPatch=async(target,patch)=>{
  gate();
  // Pure snapshot of the real panel's guide controls. Only command('update')
  // below this call is allowed to mutate and is journalled with the payload.
  return js(jsOf(require('./legacy-chart-gradient.cjs').panelPatch,target,patch));
 };
 process.on('SIGINT',abort);
 try{
  const start=await stable();
  env.session=start.panel.session;env.epoch=start.doc.epoch;
  report.session=env.session;report.rust=start.panel.rust;report.ae=start.doc.ae;
  const idle=await js(jsOf(rpc,'recoveryState',{}));
  A.ok(idle.ok&&Object.values(idle.data.counts).every(v=>v===0),'宿主任务未结束');
  if(action==='restore'){
   original=read(loc.original);A.equal(original.session,env.session);A.equal(original.content,cfg.content);
   seq=log.history().filter(q=>q.type==='start').length;
   await restore();console.log('restored',report.returned.layers);return;
  }
  A.ok(same(start.doc.file,cfg.fixture)&&start.doc.id===2&&!start.doc.dirty,'请保存并激活 47 层试验副本');
  original={...await mainFixture(n),bpc:start.doc.bpc,workingSpace:start.doc.workingSpace,linear:start.doc.linear};
  A.equal(original.epoch,env.epoch);A.equal(original.dirty,false);A.equal(original.content,cfg.content);
  env.tag='Dove chart '+label+' '+randomUUID().slice(0,8);
  const driver=group.split('-')[0],files=['legacy-chart','legacy-chart-host','legacy-chart-metric','legacy-chart-'+driver,
   'legacy-proof','legacy-keyframes-run','legacy-run'];
  if(isProbe)files.push('legacy-bpc-host','legacy-bpc-metric');
  if(group==='prism-fov')files.push('legacy-chart-prism-fov');
  if(group==='prism-delta')files.push('legacy-chart-prism-delta');
  if(/^prism-split/.test(group))files.push('legacy-chart-prism-split');
 if(/^prism-split-branch(?:-pilot)?$/.test(group))files.push('legacy-chart-prism-branch');
  if(/^prism-finish/.test(group))files.push('legacy-chart-prism-finish');
  if(driver==='float')files.push('legacy-chart-prism','legacy-chart-gradient','legacy-chart-bands','legacy-chart-probe');
  if(driver==='gradient')files.push('legacy-chart-bands');
  if(driver==='floatgw')files.push('legacy-chart-prism','legacy-chart-gradient','legacy-chart-bands','legacy-chart-probe');
 if(driver==='finish'||driver==='finishdiag'||driver==='alpha51')files.push('legacy-chart-gradient','legacy-chart-bands');
 if(driver==='finish8')files.push('legacy-chart-gradient','legacy-chart-bands');
  if(driver==='finishdiag'||driver==='alpha51')files.push('legacy-chart-finish');
 if(driver==='radiance'||driver==='optics'||driver==='maskfx'||driver==='crtlive'||driver==='prism')files.push('legacy-chart-probe');
 if(group==='prism-live'||group==='prism-live-pilot'||group==='prism-crt'||group==='prism-plain'||group==='prism-plain-pilot'||group==='prism-pack')files.push('legacy-chart-gradient','legacy-chart-bands');
  if(driver==='optics')files.push('legacy-chart-optical-bypass');
  if(driver==='faultline')files.push('legacy-chart-probe','legacy-chart-optical-bypass');
  if(driver==='prism8x')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8-source');
  if(driver==='prism8c')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8-source');
  if(driver==='prism8r')files.push('legacy-chart-probe');
  if(driver==='prism8k')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8n-source');
  if(driver==='prism8q')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8n-source');
  if(driver==='prism8n')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8n-source');
  if(driver==='prism8m')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8m-source');
  if(driver==='prism8')files.push('legacy-chart-probe','legacy-chart-prism-finish','legacy-prism8-source');
  if(crt)files.push('legacy-chart-crt');
   if(polar)files.push('legacy-chart-poles');
   const executor=polar?require('./legacy-chart-poles.cjs'):crt?require('./legacy-chart-crt.cjs'):optical?require('./legacy-chart-optical-bypass.cjs'):require('./legacy-chart-'+driver+'.cjs');
  record('original',original);record('plan',{plan,tag:env.tag,content:cfg.content,
   sources:Object.fromEntries(files.map(k=>[k,hash(path.join(__dirname,k+'.cjs'))]))});
  if(!isProbe)env.kind=plan.charts[0].name;
  attempted=true;
  const created=await invoke('create',isProbe?{bits:32}:{charts:plan.charts});
  A.ok(same(created.doc.file,loc.trial)&&!created.doc.dirty);A.notEqual(created.doc.epoch,env.epoch);
  env.ids=isProbe?created.ids:created.sets[0];env.epoch=created.doc.epoch;env.beforeBits=created.doc.bpc;
  report.epoch=env.epoch;report.sets=created.sets||[created.ids];
  A.equal(env.beforeBits,isProbe?32:8);await check();await executor.run(api);await check();
 }catch(e){failed=e;}
 finally{
  if(action==='run'&&attempted&&!log.state().hold){
   try{await restore();}catch(e){failed=Error((failed?failed.message+'；':'')+'恢复待核查 '+e.message);}
  }
  process.removeListener('SIGINT',abort);release();
 }
 if(action==='restore'){if(failed)throw failed;return;}
 report.end=now();report.restored=restored;report.hold=log.state().hold;report.cancelled=!!failed?.cancelled;
 report.error=failed?.message||null;
 record(failed?(report.cancelled?'cancelled':'interrupted')+'-'+Date.now():'summary',report);
 console.log(group,report.items.length,'items',report.frames,'frames',report.issues.length,'flags','restored',restored,loc.proof);
 if(failed&&!report.cancelled)throw failed;
 return report;
}
if(require.main===module){
 const [run,label,action,group]=process.argv.slice(2);
 A.match(run,/^ae[0-9]+$/);A.match(label,/^[a-z0-9_-]{1,28}$/);A.ok(['run','status','restore','cancel'].includes(action));
 if(action==='cancel')cancel(run,label);
 else{
  A.equal(process.env.DOVE_WRITE_LOCAL,'1','本机验证只写 pending');
  if(action==='run')options(group);
  const n=require('./native-lib.cjs');n.main(()=>test(n,label,action,group));
 }
}
module.exports={test,options,paths,cancel};
