'use strict';
// Single operator only. CLI never called by the offline test runner.
// $env:DOVE_WRITE_LOCAL='1'
// node qa/studio-rig-latency.cjs ae501 rg01 run pilot
// node qa/studio-rig-latency.cjs ae501 rg01 status
// status/report are file-only. observe is a read-only host check after disconnection.
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {journal,now,lock}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs');
const {mainFixture,close}=require('./legacy-keyframes-run.cjs');
const chart=require('./legacy-chart-host.cjs'),rig=require('./studio-rig-latency-host.cjs');
const {randomUUID,createHash}=require('node:crypto');
const sides=require('./studio-rig-sides.cjs');
const load=require('./studio-rig-load.cjs');
const operations=['inline','bulk','ordered','duplicate','clone'];
const script=(fn,...args)=>'('+fn.toString()+')('+args.map(q=>JSON.stringify(q)).join(',')+')';
const same=(a,b)=>!!a&&!!b&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const round=x=>Math.round(x*1000)/1000;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function plan(mode){
 if(Object.hasOwn(load.modes,mode))return load.plan(mode);
 if(Object.hasOwn(sides.modes,mode))return sides.plan(mode);
 A(['pilot','pair','full'].includes(mode));const blocks={pilot:1,pair:2,full:20}[mode],jobs=[];
 for(let k=0;k<blocks;k++){
  const block=[];
  for(let i=0;i<5;i++){
   const variant=operations[(i+Math.floor(k/2))%5];
   const first=(i+Math.floor(k/10))%2===1;
   for(const disable of [first,!first])block.push({block:k+1,variant,disable});
  }
  if(k%2)block.reverse();
  jobs.push(...block);
 }
 return {mode,blocks,jobs:jobs.map((x,i)=>({...x,index:i+1}))};
}
function stats(values){
 const x=values.slice().sort((a,b)=>a-b),n=x.length;
 A(n&&x.every(v=>typeof v==='number'&&Number.isFinite(v)));
 const pct=q=>round(x[Math.ceil(n*q)-1]);
 return {n,median:round((x[(n-1)>>1]+x[n>>1])/2),p95:n>=20?pct(.95):null,p99:n>=100?pct(.99):null,min:round(x[0]),max:round(x[n-1])};
}
function sample(job,data,shape){
 if(['loadSeed','grow','change','probe'].includes(job.variant))return load.sample(job,data,shape);
 if(['direct','partial','inputs'].includes(job.variant))return sides.sample(job,data,shape);
 A.deepEqual(data.shape,shape);A.equal(data.kind,job.variant);A.equal(data.disable,job.disable);
 A.equal(data.before,false);A.equal(data.after,false);A.equal(data.doc.disabled,false);
 const values={},fx={};let sum=0;
 for(const step of data.steps){
  const [k,name,layer,us]=step;
  A(typeof k==='string'&&Number.isFinite(us)&&us>=0&&Number.isInteger(layer)&&layer>=0&&layer<=3);
  sum+=us;values[k]=(values[k]||0)+us;
  if(k==='addEffect'||k==='setEffect')fx[name]=(fx[name]||0)+us;
  if(k==='switch')values[name]=us;
 }
 A.equal(sum,data.us);A(Number.isFinite(data.wallMs)&&data.wallMs>=0);
 A.equal(data.steps[0][0],'switch');A.equal(data.steps.at(-1)[1],'leave');
 const count=k=>data.steps.filter(r=>r[0]===k).length;
 A.equal(count('switch'),2);A.equal(count('wire'),3);
 A.equal(count('layer'),job.variant==='clone'?0:3);
 A.equal(count('moveEffect'),['inline','bulk'].includes(job.variant)?3:0);
 A.equal(count('addEffect'),(job.variant==='clone'?0:job.variant==='duplicate'?1:3)*data.effects);
 A.equal(count('setEffect'),count('addEffect'));
 const convert=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,round(v/1000)]));
 return {...job,ms:round(sum/1000),wall:data.wallMs,work:round((sum-values.switch)/1000),stage:convert(values),fx:convert(fx),
  removeMs:round((data.removeUs||0)/1000),verifyMs:data.verifyMs,memorySamples:[data.memBefore,data.memBuilt,data.memAfter]};
}
function summarize(rows,seed){
 if(seed&&seed.variant==='loadSeed')return load.summarize(rows,seed,stats);
 if(seed&&seed.variant==='inputs')return sides.summarize(rows,seed,stats);
 const out=[],groups=[],deltas=[];
 for(const variant of operations){
  const pair=[];
  for(const disable of [false,true]){
   const picks=rows.filter(r=>r.variant===variant&&r.disable===disable);
   if(!picks.length)continue;
   const group=(field)=>Object.fromEntries([...new Set(picks.flatMap(r=>Object.keys(r[field])))].map(k=>[k,stats(picks.map(r=>r[field][k]||0))]));
   const row={variant,disable,total:stats(picks.map(r=>r.ms)),work:stats(picks.map(r=>r.work)),wall:stats(picks.map(r=>r.wall)),
    cleanup:stats(picks.map(r=>r.removeMs)),transportAndHost:stats(picks.map(r=>r.hostMs)),stage:group('stage'),fx:group('fx')};
   row.longest=Object.entries(row.stage).filter(([k])=>!['enter','leave'].includes(k)).sort((a,b)=>b[1].median-a[1].median)[0]?.[0];
   row.heaviest=Object.entries(row.fx).sort((a,b)=>b[1].median-a[1].median)[0]?.[0]||null;
   out.push(row);pair.push(row);
  }
  if(pair.length===2)groups.push([variant,variant,false,true,'pause']);
 }
 for(const disable of [false,true])for(const [before,after,name]of [
  ['inline','bulk','layer order'],['bulk','ordered','effect order'],['ordered','duplicate','layer duplication'],
  ['ordered','clone','template reuse'],['inline','duplicate','combined']])groups.push([before,after,disable,disable,name]);
 for(const [before,after,a,b,name] of groups){
  const baseline=rows.filter(r=>r.variant===before&&r.disable===a);
  const gaps=baseline.map(r=>{const alt=rows.find(x=>x.variant===after&&x.block===r.block&&x.disable===b);return alt?r.ms-alt.ms:null;}).filter(n=>n!==null);
  if(!gaps.length)continue;
  const gap=stats(gaps);
  deltas.push({name,before,after,disableBefore:a,disableAfter:b,savedMs:gap,faster:gaps.filter(t=>t>0).length,
    paybackUses:name==='template reuse'&&gap.median>0&&seed?Math.ceil(seed.ms/gap.median):null});
 }
 return {units:'ms, positive savedMs means lower measured cost in the second arm. Switch entry and exit included.',
  limits:'Hidden 640x360 synthetic, no viewer raster. Fixed source, 3 FX layers + guide. Host roundtrip includes verification and deletion. First template and warm trials separated. Not a release speedup.',
  peakObservedAEBytes:Math.max(0,...rows.flatMap(r=>r.memorySamples)),arms:out,deltas};
}
function hashFile(file){
 const stat=fs.lstatSync(file);A(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'expected independent ordinary file');
 const dig=createHash('sha256'),b=Buffer.allocUnsafe(1024*1024),fd=fs.openSync(file,'r');
 try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)dig.update(b.subarray(0,n));}finally{fs.closeSync(fd);}
 return dig.digest('hex');
}
function paths(n,label,make=false){
 const cfg=n.cfg;A.equal(cfg.run,'ae501');A.equal(path.resolve(n.out),path.resolve(cfg.output));A.equal(cfg.fixture,path.join(n.out,'fixture.aep'));
 A.equal(cfg.proof,path.join(n.out,'pending'));A.match(cfg.content,/^[a-f0-9]{8}$/);
 A.match(label,/^rg[a-z0-9-]{1,18}$/);
 const owner=child(n.out,'studio-rig',make),key='studio-rig/'+cfg.content+'/'+label;
 const local=child(n.out,key,make),proof=child(cfg.proof,key,make);
 return {local,proof,owner,trial:child(local,'rig.aep'),cancel:child(local,'cancel.json'),lock:child(owner,'operator.lock'),
  original:child(proof,'original.json'),plan:child(proof,'plan.json'),created:child(proof,'created.json'),seed:child(proof,'seed.json')};
}
function verifyBase(original,s,cfg){
 A(same(s.file,cfg.fixture)&&s.id===2&&!s.dirty&&!s.rendering,'activate saved #2, 47-layer test copy only');
 A.equal(original.main,cfg.fixture);A.equal(original.count,47);A.equal(original.dirty,false);
 A.equal(s.content,cfg.content);A.equal(original.content,cfg.content);A.equal(s.epoch,original.epoch);A.equal(s.session,original.session);
 A(s.available&&s.disabled===false,'cannot safely alternate app.disableRendering');
}
function localStatus(loc){
 const j=journal(loc.local).state(),file=child(loc.proof,'summary.json');
 return {lock:fs.existsSync(loc.lock)?read(loc.lock):null,trial:fs.existsSync(loc.trial),cancel:fs.existsSync(loc.cancel),
  events:j.events,hold:j.hold,summary:fs.existsSync(file)?file:null,
  control:fs.existsSync(loc.proof)?fs.readdirSync(loc.proof).filter(k=>/^(?:returned|interrupted|cancelled)-/.test(k)):[]};
}
function deployCheck(n){
 const cfg=n.cfg;
 A.equal(process.env.DOVE_WRITE_LOCAL,'1','local pending only');
 A.equal(cfg.run,'ae501');A.equal(cfg.output,path.resolve(process.env.DOVE_LAB,'ae501'));A.equal(n.out,cfg.output);
 A.equal(cfg.extension,path.join(process.env.APPDATA,'Adobe','CEP','extensions','DoveRustLab_ae501'));
 A.match(cfg.installed['wasm/engine.wasm'],/^[a-f0-9]{64}$/);
}
async function run(n,label,action,mode='pilot'){
 A(['run','restore','observe'].includes(action));deployCheck(n);
 const {cfg,js,host}=n,loc=paths(n,label,action==='run'),log=journal(loc.local),want=action==='run';
 const writeRecord=(name,v)=>write(child(loc.proof,name+'.json'),v);
 const state={trial:loc.trial,main:cfg.fixture,content:cfg.content,kind:'rig',initial:false};
 const report={run:cfg.run,content:cfg.content,label,start:now(),rows:[],pending:false,returned:null,failed:null,cancelled:false};
 const list=want?plan(mode):null;
 const sideRun=want&&Object.hasOwn(sides.modes,mode);
 if(sideRun){state.profile='sides';report.environment=sides.operator();}
 const loadRun=want&&Object.hasOwn(load.modes,mode);
 if(loadRun){state.profile='load';report.environment=sides.operator();}
 const builder=()=>state.profile==='load'?load.host:state.profile==='sides'?sides.host:rig;
 let uncertain=false,cancelled=false,original,seq=0,switched=false;
 const abort=()=>{cancelled=true;};
 const gate=()=>{if(cancelled||fs.existsSync(loc.cancel))throw Object.assign(Error('cancelled between host calls'),{cancelled:true});};
 async function observe(){
  try{
   const raw=JSON.parse(await host(builder().source({op:'status'})));A.ok(raw.ok,raw.error);
   return {doc:raw.data,panel:await js(script(panelInfo))};
  }catch(e){uncertain=true;throw e;}
 }
 if(action==='observe'){
  A(!fs.existsSync(loc.lock),'coordinator still owns the session');
  console.log(JSON.stringify({...await observe(),journal:log.state(),pending:loc.proof}));return;
 }
 A(!log.state().hold,'unacknowledged host request, inspect local status before any other step');
 if(want)A(!fs.existsSync(loc.trial)&&!fs.existsSync(loc.cancel)&&!fs.readdirSync(loc.proof).length&&!log.history().length,'use a fresh label');
 else A(fs.existsSync(loc.created)&&fs.existsSync(loc.original),'no confirmed trial identity');
 const unlock=lock(loc.owner);
 async function stable(){
  for(let i=0;i<32;i++){
   const s=await observe(),d=s.doc,u=s.panel;
   A(u.connected&&!u.locked&&!u.uncertain&&!u.pending.length&&!d.rendering,'validation panel or host unavailable');
   A(u.rust?.alive&&u.rust.abi===10001);A.equal(u.rust.content,cfg.content);A.equal(u.rust.sha,cfg.installed['wasm/engine.wasm']);
   A(u.session&&d.session===u.session);A.equal(d.content,cfg.content);A(d.available&&d.disabled===false);
   if(!u.busy&&!u.editing&&!u.observing&&!u.rust.pending)return s;
   await delay(125);
  }
  throw Error('validation pane still busy');
 }
 async function idle(){
  const u=await js(script(rpc,'recoveryState',{}));A(u.ok,u.error);
  A.equal(u.data.session,state.session);A.equal(u.data.schema,33);A(Object.values(u.data.counts).every(n=>n===0),'pending native jobs');
 }
 async function invoke(op,fields={}){
  if(op!=='restore'&&op!=='check')gate();
  const request={...state,op,...fields};
  const source=op==='create'||op==='restore'?chart.source(request):builder().source(request);
  const id=String(++seq).padStart(4,'0')+'-'+op;
  let hostMs=0;
  const ack=await log.send(op,{epoch:state.epoch,request:sha(source),id},async()=>{
   const begin=performance.now();
   const raw=await host(source);hostMs=round(performance.now()-begin);
   const reply=JSON.parse(raw);
   if(!reply||typeof reply.ok!=='boolean')throw Error('malformed native response');
   if(!reply.ok)writeRecord(id+'-error',{request,hostMs,reply});
   return reply;
  });
  writeRecord(id,{request,hostMs,reply:ack.data});
  return {value:ack.data,hostMs};
 }
 function trialDoc(v){
  A(same(v.file,loc.trial)&&v.id===state.ids.shot&&v.session===state.session&&v.epoch===state.epoch&&v.content===cfg.content,'trial identity changed');
  A.equal(v.bpc,8);A.equal(v.disabled,false);A.equal(v.rendering,false);
 }
 async function restore(){
  A(original&&switched&&!uncertain&&!log.state().hold,'no confirmed trial');
  A.equal(hashFile(cfg.fixture),original.sha,'main fixture changed');
  A.equal(original.main,cfg.fixture);A.equal(original.content,cfg.content);A.equal(original.session,state.session);
  const before=(await stable()).doc;
  if(same(before.file,loc.trial)){
   trialDoc(before);A.equal(hashFile(loc.trial),state.trialHash,'saved trial was externally changed');
   await idle();
   trialDoc((await invoke('check')).value);
   const closeReply=(await invoke('restore',{original})).value;
   A(same(closeReply.file,cfg.fixture)&&closeReply.id===2&&closeReply.epoch!==state.epoch,'return mismatch');
  }else A(same(before.file,cfg.fixture),'unrecognized project, do not close');
  const end=(await stable()).doc,after=await mainFixture(n);
  verifyBase(after,end,cfg);
  for(const k of ['sha','count','layers','selection','resolution','dirty','content','session'])A.deepEqual(after[k],original[k],'return '+k);
  A(close(original.time,after.time),'pointer time');
  for(const k of ['bpc','workingSpace','linear','disabled'])A.equal(end[k],original[k],k);
  report.returned={...after,bpc:end.bpc,workingSpace:end.workingSpace,linear:end.linear,disabled:end.disabled};
  writeRecord('returned-'+Date.now(),report.returned);switched=false;
 }
 process.on('SIGINT',abort);
 try{
  const start=await stable(),s=start.doc;state.session=start.panel.session;state.epoch=s.epoch;
  report.engine=start.panel.rust;report.ae=s.ae;
  await idle();
  if(!want){
   original=read(loc.original);const prior=read(loc.created);
   A.equal(prior.session,state.session);A.equal(prior.content,cfg.content);A.equal(prior.trial,loc.trial);
   A.equal(prior.main,cfg.fixture);A.equal(prior.initial,false);A.equal(prior.kind,'rig');
   A(!prior.profile||prior.profile==='sides'||prior.profile==='load');Object.assign(state,prior);
   if(fs.existsSync(loc.seed)){const seed=read(loc.seed);state.seed=seed.id;state.vr=seed.vr;
    if(prior.profile==='load'){
     state.shell=seed.shell;
     for(const f of fs.readdirSync(loc.proof).filter(k=>/^\d{4}-row\.json$/.test(k)).sort()){
      const e=read(child(loc.proof,f));A.equal(e.request.epoch,state.epoch);A.deepEqual(e.request.shell,state.shell);
      load.transition(state.shell,e.request,e.reply,state.items);state.shell=e.reply.shell;
     }
    }
   }
   seq=log.history().filter(x=>x.type==='start').length;
   switched=true;await restore();console.log('recovered original fixture',report.returned.layers);
   return;
  }
  A(same(s.file,cfg.fixture)&&s.id===2&&!s.dirty,'activate clean #2 fixture');
  original={...await mainFixture(n),bpc:s.bpc,workingSpace:s.workingSpace,linear:s.linear,disabled:s.disabled};
  verifyBase(original,s,cfg);
  state.tag='DR-'+cfg.content+'-'+randomUUID().slice(0,8);
  writeRecord('original',original);
  const hashes={};
  for(const k of ['studio-rig-latency','studio-rig-latency-host','legacy-chart-host','legacy-proof','legacy-keyframes-run','legacy-run','native-lib','studio-rig-sides','studio-rig-sides-host',...(loadRun?['studio-rig-load','studio-rig-load-host']:[])]){
   hashes[k]=sha(fs.readFileSync(path.join(__dirname,k+'.cjs')));
  }
  writeRecord('plan',{tag:state.tag,content:state.content,session:state.session,list,hashes,at:now(),environment:report.environment});
  const baseline=(await stable()).doc;verifyBase(original,baseline,cfg);A.equal(hashFile(cfg.fixture),original.sha);
  report.blocks=list.blocks;report.mode=list.mode;report.planned=list.jobs.length;
  const made=await invoke('create',{charts:sideRun?sides.fixtures:[{name:'rig',a:[['slate',0,0,640,360,[0.19,0.33,0.56]]]}]});
  const {doc,sets}=made.value;
  A(same(doc.file,loc.trial)&&!doc.dirty&&doc.epoch!==s.epoch&&doc.content===s.content&&doc.session===s.session);
  A(sets&&sets.length===1&&sets[0].shot===doc.id&&sets[0].kind==='rig');
  state.ids=sets[0];state.epoch=doc.epoch;state.items=doc.items;state.trialHash=hashFile(loc.trial);
  switched=true;report.createMs=made.hostMs;writeRecord('created',state);
  trialDoc((await invoke('check')).value);
  const seed=await invoke('seed',{disable:false});
  state.seed=seed.value.id;state.vr=seed.value.vr;trialDoc(seed.value.doc);
  if(loadRun){state.shell=seed.value.shell;load.transition(null,null,seed.value,state.items);}
  report.seed=sample({block:0,variant:loadRun?'loadSeed':sideRun?'inputs':'ordered',disable:false,index:0},seed.value,seed.value.shape);
  report.seed.hostMs=seed.hostMs;writeRecord('seed',seed.value);
  if(loadRun)console.log('four-layer template',report.seed.ms,'ms, active and hidden controls',report.environment.effectControls);
  else if(sideRun)console.log('A/B inputs ready',report.seed.ms,'ms, shared effects',seed.value.common,report.environment.effectControls);
  else console.log('local template',seed.value.effects,'effects per side',report.seed.ms,'ms, VR',state.vr);
  for(const job of list.jobs){
   gate();A.equal(require('./studio-assets.cjs').config(cfg.run).content,state.content);
   const z=await invoke('row',job);
   trialDoc(z.value.doc);
   if(loadRun){
    const previous=state.shell;state.shell=z.value.shell;
    load.transition(previous,job,z.value,state.items);
   }else A.equal(z.value.doc.items,state.items+1);
   const row={...sample(job,z.value,seed.value.shape),hostMs:z.hostMs};
   if(sideRun&&report.rows.length)A.equal(row.shapeSHA,report.rows[0].shapeSHA,'side graph mismatch');
   report.rows.push(row);
   if(loadRun)console.log(row.index+'/'+list.jobs.length,row.variant,row.series||'',row.method||'',row.priors,'prior',row.ms,'ms all',row.attachment,'ms attach','host',row.hostMs);
   else console.log(row.index+'/'+list.jobs.length,row.variant,row.disable?'paused':'normal',row.ms,'ms all',row.work,'ms construction','host',row.hostMs);
  }
  report.results=summarize(report.rows,report.seed);
 }catch(e){report.failed=e.message;report.cancelled=!!e.cancelled;}
 finally{
  try{
   if(want&&switched&&!uncertain&&!log.state().hold)await restore();
  }catch(e){report.failed=(report.failed?report.failed+' / ':'')+'manual review of fixture return required: '+e.message;}
  finally{
   process.removeListener('SIGINT',abort);
   try{
    report.end=now();report.pending=!!log.state().hold||uncertain||switched;
    if(want){
     const complete=report.returned&&!report.failed&&!report.pending&&report.rows.length===report.planned;
     const title=complete?'summary':(report.cancelled?'cancelled-':'interrupted-')+Date.now();
     writeRecord(title,report);
     console.log('rig samples',report.rows.length,'returned',!!report.returned,'pending',report.pending,loc.proof);
    }
   }finally{unlock();}
  }
 }
 if(report.failed&&(!report.cancelled||report.pending))throw Error(report.failed);
 return report;
}
function main([runID,label,action,argument,...extra]){
 A.equal(extra.length,0);A.equal(runID,'ae501');A.match(label,/^rg[a-z0-9-]{1,18}$/);
 A(['run','restore','observe','status','cancel','report','plan'].includes(action));
 if(action==='plan'){console.log(JSON.stringify(plan(argument||'pilot')));return;}
 if(['status','cancel','report'].includes(action)){
  const real=require('./studio-assets.cjs').config(runID),cfg={...real,proof:path.join(real.output,'pending')};
  if(argument){A.match(argument,/^[0-9a-f]{8}$/);cfg.content=argument;}
  const loc=paths({cfg,out:cfg.output},label),s=localStatus(loc);
  if(action==='status'){console.log(JSON.stringify(s));return;}
  if(action==='cancel'){
   A.equal(process.env.DOVE_WRITE_LOCAL,'1');A(s.lock&&!s.summary&&fs.existsSync(loc.plan)&&!s.control.length);
   if(!s.cancel)write(loc.cancel,{at:now(),token:s.lock.token,cancel:true});
   console.log('Cancel marker written. No calls to AE. Await the receipt and the fixture check.');return;
  }
  A(s.summary&&!s.hold);const r=read(s.summary);
  A.equal(r.content,cfg.content);A(r.returned&&!r.failed&&!r.pending);
  A.deepEqual(summarize(r.rows,r.seed),r.results);
  console.log(JSON.stringify({mode:r.mode,count:r.rows.length,setup:r.seed.ms,environment:r.environment,summary:r.results},null,1));
  return;
 }
 if(action==='run')plan(argument||'pilot');else A.equal(argument,undefined);
 A.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const n=require('./native-lib.cjs');deployCheck(n);
 n.main(()=>run(n,label,action,argument));
}
module.exports={plan,stats,sample,summarize,verifyBase,paths,localStatus,run,main};
if(require.main===module)main(process.argv.slice(2));
