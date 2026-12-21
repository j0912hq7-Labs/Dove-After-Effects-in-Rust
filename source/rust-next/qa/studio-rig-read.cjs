'use strict';
// Single-instance read experiment in a self-made 640x360 chart. No product
// file is changed. Read phases never mutate the document or memory settings.
// node qa/studio-rig-read.cjs ae501 rgrd01 run
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {journal,lock,now}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs'),{mainFixture,close}=require('./legacy-keyframes-run.cjs');
const coord=require('./studio-rig-latency.cjs'),chart=require('./legacy-chart-host.cjs'),inner=require('./studio-rig-read-host.cjs');
const crypto=require('node:crypto');
const baseline='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const script=(fn,...v)=>'('+fn.toString()+')('+v.map(x=>JSON.stringify(x)).join(',')+')';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),round=n=>Math.round(n*1000)/1000;
function hash(f){require('./studio-assets.cjs').regular(f);return sha(fs.readFileSync(f));}
function layout(){
 return [
  {key:'baseline',mode:'pair',n:40,gap:45,timed:false},
  {key:'watched',mode:'pair',n:40,gap:45,timed:true},
  {key:'dense',mode:'bound',n:42,gap:1,timed:true},
  {key:'paced',mode:'bound',n:42,gap:45,timed:true},
  {key:'control',mode:'plain',n:28,gap:1,timed:true},
  {key:'return',mode:'pair',n:40,gap:45,timed:false}
 ];
}
function fixtureSpec(state){
 return {compId:state.ids.shot,atCti:true,picture:'stills',directLight:true,stack:true,scope:'full',pair:false,
  preset:{id:'flash',name:'闪白'},params:{flash:55,highlightSafe:0,bloom:0,shakeOn:0},frames:12,retainMode:true,
  expect:{time:.6,dt:1/30,projectKey:state.epoch,selection:'',doveId:null}};
}
async function observe(job,o){
 const tr=window.DoveTransport,detail=()=>DoveRust.details(),delay=ms=>new Promise(r=>setTimeout(r,ms));
 const rows=[],scheduled=performance.now();
 function memory(){
  const b=performance.memory||{},v=[b.usedJSHeapSize||null,b.totalJSHeapSize||null,b.jsHeapSizeLimit||null];
  try{
   const p=window.cep_node&&window.cep_node.process;
   if(p&&p.memoryUsage){const h=p.memoryUsage();v.push(h.heapUsed,h.heapTotal,h.external,h.rss);}
  }catch(ignore){}
  return v;
 }
 if(!['pair','plain','bound'].includes(job.mode)||job.n>42||job.n<20)throw Error('invalid trial');
 for(let i=0;i<job.n;i++){
  const prior=performance.now();
  while(tr.observationPending()||detail().pending){
   if(performance.now()-prior>7500)return {ok:false,error:'still observing',unknown:true,data:{rows}};
   await delay(13);
  }
  const s=DoveStudioState(),d=detail();
  if(!s||d.content!==o.content||s.projectKey!==o.epoch||s.session!==o.session||s.compId!==o.comp||s.frame!==18||
     s.selection!==''||s.bound||s.busy||s.editing||s.locked||s.uncertain||tr.unsettled().length)
   return {ok:false,error:'fixture state changed',data:{rows}};
  const high=Math.max(0,...d.timings.map(q=>q.seq||0));
  const live=job.mode==='bound'||job.mode==='pair'&&(i%4===0||i%4===3);
  const row={i,live,before:memory(),prior,request:performance.now(),attempts:1};
  rows.push(row);
  let value;
  try{value=await tr.request('selected',live?{targetId:o.id}:{},8000,'studio-observe',true);}
  catch(e){
   row.end=performance.now();row.after=memory();row.code=e.code||'UNKNOWN';
   row.denied=e.code==='BUSY'&&!e.unknownOutcome&&String(e.stack).includes('at observation (');
   row.uncertain=!!e.unknownOutcome||!row.denied;
   return {ok:false,error:'read stopped before next request: '+row.code,unknown:row.uncertain,data:{rows}};
  }
  row.end=performance.now();row.after=memory();
  const a=detail().timings.filter(t=>t.seq>high&&t.action==='selected');
  row.status={count:a.length,open:tr.unsettled().length,computing:detail().pending};
  if(a.length!==1||a[0].code||a[0].query||row.status.open||!value||value.doveId!==null||value.frame!==18||
    value.compId!==o.comp||value.projectKey!==o.epoch||value.sig!==(live?o.sig:null))
   return {ok:false,error:'mismatched selected receipt',unknown:true,data:{rows}};
  const t=a[0];row.ticket={id:t.id,serial:t.seq,rust:t.rustMs,total:t.totalMs,code:t.code,query:t.query,host:t.hostMs};
  row.ms=row.end-row.request;row.sig=value.sig;
  if(i+1<job.n)await delay(job.gap);
 }
 return {ok:true,data:{rows,job,scheduled,end:performance.now(),origin:performance.timeOrigin}};
}
function parse([run,label,op,...rest]){
 A.equal(run,'ae501');A.match(label,/^rgrd[a-z0-9]{2,9}$/);
 A(['run','status','peek','release','cancel'].includes(op)&&!rest.length);
 return {run,label,op};
}
function makeArgs(h,a){
 const cfg=h.cfg;
 A.equal(process.env.DOVE_WRITE_LOCAL,'1');A.equal(cfg.run,a.run);
 A.equal(cfg.extension,path.join(process.env.APPDATA,'Adobe','CEP','extensions','DoveRustLab_ae501'));
 A.equal(path.resolve(cfg.output),path.resolve(process.env.DOVE_LAB,'ae501'));
 A.match(cfg.installed['wasm/engine.wasm'],/^[a-f0-9]{64}$/);
 return coord.paths(h,a.label,a.op==='run');
}
async function run(h,a){
 const {cfg,js,host}=h,loc=makeArgs(h,a),book=journal(loc.local);
 const save=(k,z)=>write(child(loc.proof,k+'.json'),z);
 const origin={kind:'rig',profile:'read',initial:false,trial:loc.trial,main:cfg.fixture,content:cfg.content,
   token:crypto.randomBytes(16).toString('hex'),tag:'DR-'+cfg.content+'-'+crypto.randomBytes(4).toString('hex')};
 let count=0,started=false,installed=false,stopping=false,uncertain=false,initial,known;
 const record={label:a.label,content:cfg.content,at:now(),events:[],reads:[],returned:null,failed:null};
 const stop=()=>{stopping=true;};
 async function inspect(){
  try{
   const r=JSON.parse(await host(inner.source({op:'status'})));A(r.ok,r.error);return r.data;
  }catch(e){uncertain=true;throw e;}
 }
 if(a.op==='peek'){
  A(!fs.existsSync(loc.lock));console.log(JSON.stringify({journal:book.state(),doc:await inspect(),panel:await js(script(panelInfo))}));return;
 }
 if(a.op==='release'){
  A(!fs.existsSync(loc.lock));A(fs.existsSync(loc.created),'no timing scope receipt');
  const doc=await inspect(),prior=read(loc.created);A.equal(doc.content,cfg.content);A.equal(doc.session,prior.session);
  A(prior.profile==='read'&&prior.trial===loc.trial&&doc.timingInstalled);
  const answer=JSON.parse(await host(inner.source({...prior,op:'release'})));
  save('release-audit-'+Date.now(),answer);A(answer.ok&&answer.data.restored,'release not confirmed');
  console.log('timing references restored, inspect receipts and state before any subsequent operation');return;
 }
 A.equal(a.op,'run');A(!fs.existsSync(loc.trial)&&!fs.existsSync(loc.cancel)&&!fs.readdirSync(loc.proof).length&&!book.history().length,'fresh label only');
 const unlock=lock(loc.owner);
 function gate(){
  A(!stopping&&!fs.existsSync(loc.cancel),'stopped before a new operation');
  A.equal(require('./studio-assets.cjs').config(a.run).content,cfg.content);
 }
 async function stable(){
  for(let i=0;i<60;i++){
   const q=await js(script(panelInfo));A(q.connected&&!q.uncertain&&!q.locked&&!q.pending.length&&q.rust?.alive,'busy or unavailable');
   A.equal(q.rust.content,cfg.content);A.equal(q.rust.sha,cfg.installed['wasm/engine.wasm']);
   if(initial)A.equal(q.session,initial.session);
   if(!q.busy&&!q.editing&&!q.observing&&!q.rust.pending)return q;
   await wait(100);
  }
  throw Error('unfinished operation');
 }
 async function clean(){
  const q=await js(script(rpc,'recoveryState',{}));A(q.ok,q.error);A.equal(q.data.session,origin.session);
  A.equal(q.data.schema,33);A(Object.values(q.data.counts).every(n=>n===0),'incomplete jobs');
 }
 async function issue(name,type,text,cleanup=false){
  if(!cleanup)gate();
  const k=String(++count).padStart(3,'0')+'-'+name,request={name,type,epoch:origin.epoch,token:origin.token,sha:sha(text)};
  const ack=await book.send(name,request,async()=>{
   const started=performance.now();
   const r=type==='host'?JSON.parse(await host(text)):await js(text);
   if(!r||typeof r.ok!=='boolean')throw Error('unknown receipt');
   save(k,{request,reply:r,wall:round(performance.now()-started)});
   return r;
  });
  record.events.push({name,k,hash:hash(child(loc.proof,k+'.json'))});
  return ack.data;
 }
 const local=(op,fields={},name=op,cleanup=false)=>issue(name,'host',inner.source({...origin,op,...fields}),cleanup);
 const chartOp=(op,fields,cleanup=false)=>issue(op,'host',chart.source({...origin,op,...fields}),cleanup);
 const action=(verb,params)=>issue(verb,'cep',script(rpc,verb,params));
 async function removeHooks(){
  if(!installed)return;
  const x=await local('release',{},'release',true);
  A(x.restored,'instrumentation did not restore original references');installed=false;
  A(!x.fault&&!x.expired,'timing window expired');
 }
 async function restore(){
  A(!installed&&!book.state().hold&&!uncertain,'time probe or receipt still active');
  await stable();await clean();
  A.equal(hash(cfg.fixture),initial.sha);A.equal(hash(loc.trial),origin.trialSHA);
  const final=await local('check',{},'last-check',true);
  A(final.file===loc.trial&&final.id===origin.ids.shot&&final.epoch===origin.epoch&&final.idle);
  if(known)for(const k of ['layers','items','chars','keys','hostLayer','at','output'])A.equal(final[k],known[k],k+' changed');
  const back=await chartOp('restore',{original:initial},true);
  A(back.file===cfg.fixture&&!back.dirty&&back.id===2&&back.epoch!==origin.epoch);
  started=false;
  await stable();const doc=await inspect(),r=await mainFixture(h);
  coord.verifyBase(r,doc,cfg);
  for(const k of ['sha','count','layers','selection','resolution','dirty','content','session'])A.deepEqual(r[k],initial[k]);
  for(const k of ['bpc','workingSpace','linear','disabled'])A.deepEqual(doc[k],initial[k]);
  A(!doc.timingInstalled);A(close(r.time,initial.time));record.returned={r,doc};save('returned-'+Date.now(),record.returned);
 }
 async function block(job){
  await stable();
  const payload={epoch:origin.epoch,content:cfg.content,session:origin.session,comp:origin.ids.shot,...origin.owner};
  const r=await issue(job.key,'cep',script(observe,job,payload));
  A.equal(r.rows.length,job.n);
  const detail={key:job.key,attempts:r.rows.length,delays:r.rows.filter(x=>x.ms>50).length,
   slowestMs:round(Math.max(...r.rows.map(x=>x.ms)))};
  record.reads.push(detail);console.log(job.key,detail.attempts,'reads, >50ms',detail.delays,'max',detail.slowestMs);
 }
 process.on('SIGINT',stop);
 try{
  const pane=await stable(),start=await inspect();
  A(!start.timingInstalled&&!start.dirty&&start.id===2&&start.file===cfg.fixture&&start.session===pane.session);
  initial={...await mainFixture(h),bpc:start.bpc,workingSpace:start.workingSpace,linear:start.linear,disabled:start.disabled};
  coord.verifyBase(initial,start,cfg);A.equal(initial.sha,baseline);A.equal(hash(cfg.fixture),baseline);
  origin.session=initial.session;origin.epoch=start.epoch;save('original',initial);
  const modes=['comment','json','metadata','fresh','held','fresh'];
  const pc={version:1,at:now(),tag:origin.tag,script:hash(__filename),host:hash(require.resolve('./studio-rig-read-host.cjs')),
   fixture:hash(require.resolve('./legacy-chart-host.cjs')),layout:layout(),modes,engine:pane.rust};
  save('plan',pc);await clean();
  const chartData=await chartOp('create',{charts:[{name:'rig',a:[['slate',0,0,640,360,[.19,.33,.56]]]}]});
  const {doc,sets}=chartData;
  A(doc.file===loc.trial&&!doc.dirty&&sets.length===1&&sets[0].shot===doc.id&&doc.epoch!==origin.epoch);
  A.equal(doc.session,origin.session);A.equal(doc.content,cfg.content);
  Object.assign(origin,{ids:sets[0],epoch:doc.epoch,trialSHA:hash(loc.trial)});
  started=true;save('created',origin);
  const blank=await local('check');A.equal(blank.layers,1);A(blank.idle);
  await h.js('window.dispatchEvent(new Event("focus"));true');
  await h.until('DoveStudioState().compId==='+doc.id+'&&DoveStudioState().frame===18&&DoveStudioState().projectKey==='+JSON.stringify(doc.epoch),20000);
  const state=await h.js('DoveStudioState()');A(!state.bound&&!state.silk&&!state.beat&&!state.selection&&state.scope==='full');
  const spec=fixtureSpec(origin);await stable();
  const prep=await action('prepare',spec);
  A(!prep.done&&prep.data.job.directLight&&prep.data.job.id);
  const q=await action('build',{compId:doc.id,job:prep.data.job.id,params:spec.params,preset:spec.preset});
  A(q.instanceUid===prep.data.job.id&&q.targetId&&q.sig&&q.compId===doc.id&&q.preset==='flash');
  origin.owner={id:q.targetId,uid:q.instanceUid,sig:q.sig};
  save('owner',origin.owner);
  await stable();known=await local('check',{},'before');
  A.equal(known.layers,2);A(known.chars&&known.keys&&!known.timingInstalled&&known.idle);
  const jobs=layout();await block(jobs[0]);
  try{
   await stable();const installedInfo=await local('attach');installed=true;A(installedInfo.active);
   for(const job of jobs.filter(t=>t.timed))await block(job);
  }finally{
   if(installed&&!book.state().hold){await stable();await removeHooks();}
  }
  A(!(await inspect()).timingInstalled);
  await block(jobs.at(-1));
  for(const [i,mode] of modes.entries()){
   await stable();
   const w=await local('local',{mode,n:42},'local-'+i+'-'+mode);
   A.equal(w.rows.length,42);A(w.before.idle&&w.after.idle);
   console.log('local',mode,'max ms',round(Math.max(...w.rows.map(x=>x[1]))/1000));
  }
 }catch(e){record.failed=String(e.message).slice(0,320);}
 finally{
  try{
   if(installed&&!book.state().hold&&!uncertain){
    record.failed=(record.failed||'')+' instrumentation needs inspection before restoration';
   }
   if(started&&!book.state().hold&&!uncertain&&!installed)await restore();
  }catch(e){record.failed=(record.failed||'')+' restore: '+String(e.message).slice(0,320);}
  finally{
   process.removeListener('SIGINT',stop);record.finished=now();record.pending=!!book.state().hold||started||installed||uncertain;
   try{
    save(record.returned&&!record.failed&&!record.pending?'summary':'interrupted-'+Date.now(),record);
    console.log('read study',a.label,'returned',!!record.returned,'pending',record.pending,'receipts',record.events.length);
   }finally{unlock();}
  }
 }
 if(record.failed||record.pending)throw Error(record.failed||'pending receipt');
 return record;
}
function main(argv){
 const a=parse(argv);
 if(a.op==='status'||a.op==='cancel'){
  const c=require('./studio-assets.cjs').config(a.run),cfg={...c,proof:path.join(c.output,'pending')};
  const q=makeArgs({cfg,out:cfg.output},a),s=coord.localStatus(q);
  if(a.op==='cancel'){A(s.lock&&!s.cancel&&!s.summary&&!s.hold?.reason);write(q.cancel,{at:now(),token:s.lock.token});}
  console.log(JSON.stringify(s));return;
 }
 const h=require('./controls.cjs');h.main(()=>run(h,a));
}
module.exports={layout,observe,fixtureSpec,run,makeArgs,parse};
if(require.main===module)main(process.argv.slice(2));
