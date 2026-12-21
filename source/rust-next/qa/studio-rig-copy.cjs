'use strict';
// Single-operator study. No user graph. No duplicate of a previous session's wrapper.
// node qa/studio-rig-copy.cjs ae501 rgcp01 run pilot
// node qa/studio-rig-copy.cjs ae501 rgcp02 run loaded
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {journal,lock,now}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs'),{mainFixture,close}=require('./legacy-keyframes-run.cjs');
const coord=require('./studio-rig-latency.cjs'),chart=require('./legacy-chart-host.cjs'),inner=require('./studio-rig-copy-host.cjs');
const crypto=require('node:crypto');
const baseline='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const script=(fn,...v)=>'('+fn.toString()+')('+v.map(x=>JSON.stringify(x)).join(',')+')';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),round=n=>Math.round(n*1000)/1000;
function hash(f){require('./studio-assets.cjs').regular(f);return sha(fs.readFileSync(f));}
const {fixtureSpec,makeArgs}=require('./studio-rig-read.cjs');

function parse([run,label,op,mode,...rest]){
 A.equal(run,'ae501');A.match(label,/^rgcp[a-z0-9]{2,9}$/);
 A(['run','status','peek','cancel'].includes(op)&&!rest.length);
 if(op==='run')A(['pilot','loaded'].includes(mode),'specify pilot or loaded');
 else A(!mode);
 return {run,label,op,mode,count:mode==='loaded'?29:1};
}
function phases(v){
 const edge=v.method==='copy'?['eligibility','group','duplicate','clearIdentity','replaceSource']:['group','addHost'];
 A(['copy','add'].includes(v.method));
 A.deepEqual(v.steps.map(x=>x[0]),edge.concat(['hostLabel','hostOrder','hostBlend','rangeAndMetadata','preservePick','endGroup']));
 const {original,observed:native,restored}=v.pick;
 A.deepEqual(original,v.state.selected);A.deepEqual(restored,original);
 A.deepEqual({...native,picked:original.picked},original);
 A.equal(original.picked.length,1);A(original.viewer&&original.selectedProperties===0);
 A.equal(new Set(native.picked).size,native.picked.length);
 for(const id of native.picked)A(id===v.state.extra||id===original.picked[0]);
 const detail={};let total=0;
 for(const [k,n]of v.steps){A(Number.isFinite(n)&&n>=0);total+=n;detail[k]=round(n/1000);}
 A(Math.abs(v.wall-total/1000)<=Math.max(80,v.wall*.12),'unreliable host timing');
 return {method:v.method,ms:round(total/1000),detail,wall:v.wall,bytes:[v.beforeBytes,v.afterBytes],pick:v.pick};
}
function checkState(s,origin,ref,extra){
 const u=origin.owner,v=origin.shell,n=origin.count;
 A.equal(s.doc.content,origin.content);A.equal(s.doc.session,origin.session);A.equal(s.doc.epoch,origin.epoch);
 A.equal(s.doc.id,origin.ids.shot);A.equal(s.doc.file,origin.trial);A(!s.doc.timingInstalled&&!s.doc.disabled&&!s.doc.rendering);
 A.equal(s.source,v.output);A.equal(s.doc.bpc,8);A.deepEqual(s.flags,v.flags);
 A.equal(s.extra,extra||null);A.deepEqual(s.newFlags,extra?v.flags:null);
 A.deepEqual(s.selected,{active:origin.ids.shot,picked:[n===1?origin.ids.left:u.id],selectedProperties:0,viewer:true,frame:18});
 const ordered=[...v.priors].reverse().concat([[u.id,v.output],[origin.ids.left,origin.ids.charts[0].comp]]);
 if(extra)ordered.unshift([extra,v.target]);
 A.deepEqual(s.order,ordered);A.equal(s.order.length,n+(extra?2:1));
 A.equal(new Set(s.order.map(x=>x[0])).size,s.order.length);
 A.equal(new Set(s.order.map(x=>x[1])).size,s.order.length);
 if(ref){A.deepEqual(s.order,ref.order);A.deepEqual(s.selected,ref.selected);}
}
function matrix(samples){
 const sample=(key,f)=>{
  const row=samples[key+'-'+f];
  A(row&&row.pixels&&row.bytes>64&&row.dim[0]===640&&row.dim[1]===360&&row.dim[2]===8&&[3,4].includes(row.dim[3]));
  A.equal(row.f,f==='repeat'?18:+f);A.match(row.pixels,/^[0-9a-f]{64}$/);
  return row.pixels;
 };
 const base=sample('base',18),a=sample('add',18),b=sample('add',13);
 A.notEqual(a,b,'two target frames look identical');A.notEqual(base,a,'no visible difference at F18');
 for(const arm of ['add','copy','redo']){
  A.equal(sample(arm,13),b);A.equal(sample(arm,18),a);
  if(arm!=='redo')A.equal(sample(arm,'repeat'),a);
 }
 A.equal(sample('revert',18),base);A.equal(sample('undo',18),base);
 A.equal(Object.keys(samples).length,11);
 return {base18:base,visible18:a,visible13:b};
}
function image(file){
 const png=require('../Dove/js/png.js'),b=fs.readFileSync(file);
 A(b.length<3*1024*1024&&png.complete(b)&&b.readUInt32BE(16)===640&&b.readUInt32BE(20)===360);
 const i=png.decode(b);A.equal(i.width,640);A.equal(i.height,360);A.equal(i.depth,8);
 A([3,4].includes(i.channels)&&i.data.length===640*360*i.channels);
 const pixels=sha(Buffer.from(i.data.buffer,i.data.byteOffset,i.data.byteLength));
 return {pixels,sha:sha(b),bytes:b.length,dim:[i.width,i.height,i.depth,i.channels]};
}
async function readyImage(file){
 for(let i=0;i<160;i++){
  if(fs.existsSync(file)){
   require('./studio-assets.cjs').regular(file);
   if(fs.statSync(file).size>64&&require('../Dove/js/png.js').complete(fs.readFileSync(file)))return image(file);
  }
  await wait(50);
 }
 throw Error('no complete PNG');
}
async function run(h,a){
 const {cfg,js,host}=h,loc=makeArgs(h,a),book=journal(loc.local);
 const save=(k,z)=>write(child(loc.proof,k+'.json'),z);
 const origin={kind:'rig',profile:'copy',count:a.count,initial:false,trial:loc.trial,main:cfg.fixture,content:cfg.content,
   token:crypto.randomBytes(16).toString('hex'),tag:'DR-'+cfg.content+'-'+crypto.randomBytes(4).toString('hex')};
 let count=0,started=false,stopping=false,uncertain=false,initial;
 const record={label:a.label,content:cfg.content,at:now(),events:[],samples:{},history:[],mode:a.mode,count:a.count,returned:null,failed:null};
 const stop=()=>{stopping=true;};
 async function inspect(){
  try{
   const r=JSON.parse(await host(inner.source({op:'status'})));A(r.ok,r.error);return r.data;
  }catch(e){uncertain=true;throw e;}
 }
 if(a.op==='peek'){
  A(!fs.existsSync(loc.lock));console.log(JSON.stringify({journal:book.state(),doc:await inspect(),panel:await js(script(panelInfo))}));return;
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
 async function restore(){
  A(!book.state().hold&&!uncertain,'receipt still active');
  await stable();await clean();
  A.equal(hash(cfg.fixture),initial.sha);A.equal(hash(loc.trial),origin.trialSHA);
  const final=await local('closeCheck',{},'last-check',true);
  A(final.file===loc.trial&&final.id===origin.ids.shot&&final.epoch===origin.epoch&&!final.timingInstalled);
  const back=await chartOp('restore',{original:initial},true);
  A(back.file===cfg.fixture&&!back.dirty&&back.id===2&&back.epoch!==origin.epoch);
  started=false;
  await stable();const doc=await inspect(),r=await mainFixture(h);
  coord.verifyBase(r,doc,cfg);
  for(const k of ['sha','count','layers','selection','resolution','dirty','content','session'])A.deepEqual(r[k],initial[k]);
  for(const k of ['bpc','workingSpace','linear','disabled'])A.deepEqual(doc[k],initial[k]);
  A(!doc.timingInstalled);A(close(r.time,initial.time));record.returned={r,doc};save('returned-'+Date.now(),record.returned);
 }

 async function study(){
  await stable();
  let input=await local('seed');
  origin.shell=input.shell;
  A.equal(input.state.order.length,2);A.equal(input.state.order[0][0],origin.owner.id);
  A.equal(input.state.order[0][1],origin.shell.output);
  A(!origin.shell.priors.length&&origin.shell.target!==origin.shell.output&&origin.shell.text.length>20);
  save('donor',{owner:origin.owner,tag:origin.tag,sha:sha(origin.shell.text),shape:origin.shell.flags});
  for(let from=0;from<a.count-1;from+=4){
   const to=Math.min(a.count-1,from+4);
   await stable();const n=await local('grow',{from,to},'grow-'+to);
   A.equal(n.shell.priors.length,to);A.deepEqual({...n.shell,priors:n.shell.priors.slice(0,from)},origin.shell);
   origin.shell=n.shell;console.log('prior hosts',to+1);
  }
  await stable();
  const base=await local('focus');
  checkState(base,origin,null,null);
  record.selection=base.selected;record.order=base.order;
  async function observe(label,ref){
   await stable();
   const v=await local('read',{extra:ref.extra},'read-'+label);checkState(v,origin,ref,ref.extra);
   return v;
  }
  async function samples(key,ref,frames){
   for(const f of frames){
    await stable();
    const frameName=key+'-'+f,frame=f==='repeat'?18:f,output=child(loc.local,frameName+'.png');
    A(!fs.existsSync(output));const t=performance.now();
    const v=await local('frame',{before:ref.order,extra:ref.extra,folder:loc.local,frame,output,frameName},'frame-'+frameName);
    const png=await readyImage(output);
    checkState(v.state,origin,ref,ref.extra);
    A(v.name===frameName&&v.frame===frame&&v.steps.length===1&&v.steps[0][0]==='saveFrame'&&v.steps[0][1]>=0);
    record.samples[frameName]={f:frame,...png,save:round(v.steps[0][1]/1000),wall:v.wall,readback:round(performance.now()-t)};
   }
  }
  async function history(key,op,from,to){
   const cmd=op==='undo'?16:2035;
   await stable();const ack=await local(op,{extra:from.extra,before:from.order,command:cmd},key);
   A.equal(ack.command,cmd);A.deepEqual(ack.from,from.order);A.equal(ack.doc.epoch,origin.epoch);
   await wait(320);
   await observe(key,to);record.history.push({key,cmd,order:to.order,selection:to.selected});
  }
  async function construct(method,added){
   await stable();
   const v=await local('construct',{method,before:base.order,added},'construct-'+method);
   const s=v.state;A.equal(v.method,method);A.equal(v.firstWas,base.order[0][0]);A(s.extra>0);
   checkState(s,origin,null,s.extra);A.deepEqual(s.order.slice(1),base.order);
   record[method]=phases(v);
   console.log(method,record[method].ms,'ms, selected',s.selected.picked);
   await observe(method,s);
   return s;
  }
  await samples('base',base,[18]);
  const direct=await construct('add',null);
  await samples('add',direct,[13,18,'repeat']);
  await history('baseline-undo','undo',direct,base);
  await samples('revert',base,[18]);
  A.equal(record.samples['base-18'].pixels,record.samples['revert-18'].pixels);
  const fresh=await construct('copy',direct.newFlags);
  await samples('copy',fresh,[13,18,'repeat']);
  for(const i of [13,18,'repeat'])A.equal(record.samples['add-'+i].pixels,record.samples['copy-'+i].pixels,'copy '+i);
  await history('copy-undo','undo',fresh,base);
  await samples('undo',base,[18]);
  A.equal(record.samples['base-18'].pixels,record.samples['undo-18'].pixels);
  await history('copy-redo','redo',base,fresh);
  await samples('redo',fresh,[13,18]);
  await observe('end',fresh);
  record.images=matrix(record.samples);
  record.delta=round(record.add.ms-record.copy.ms);
  record.facts={actor:'Dove direct flash wrapper',newOutput:'synthetic 2-color comp',sourceIdentity:origin.shell.output,
   targetIdentity:origin.shell.target,wrapper:origin.owner.id,priorCount:a.count,
   limits:'Synthetic outer host only. No product installation, timeline-wide compatibility, metadata replacement, fresh product undo, or MFR setting experiment.'};
 }
 process.on('SIGINT',stop);
 try{
  const pane=await stable(),start=await inspect();
  A(!start.timingInstalled&&!start.dirty&&start.id===2&&start.file===cfg.fixture&&start.session===pane.session);
  initial={...await mainFixture(h),bpc:start.bpc,workingSpace:start.workingSpace,linear:start.linear,disabled:start.disabled};
  coord.verifyBase(initial,start,cfg);A.equal(initial.sha,baseline);A.equal(hash(cfg.fixture),baseline);
  origin.session=initial.session;origin.epoch=start.epoch;save('original',initial);
  const pc={version:1,at:now(),tag:origin.tag,script:hash(__filename),host:hash(require.resolve('./studio-rig-copy-host.cjs')),
   fixture:hash(require.resolve('./legacy-chart-host.cjs')),driver:hash(require.resolve('./studio-rig-read.cjs')),count:a.count,engine:pane.rust};
  save('plan',pc);await clean();
  const chartData=await chartOp('create',{charts:[{name:'rig',a:[['slate',0,0,640,360,[.19,.33,.56]]]}]});
  const {doc,sets}=chartData;
  A(doc.file===loc.trial&&!doc.dirty&&sets.length===1&&sets[0].shot===doc.id&&doc.epoch!==origin.epoch);
  A.equal(doc.session,origin.session);A.equal(doc.content,cfg.content);
  Object.assign(origin,{ids:sets[0],epoch:doc.epoch,trialSHA:hash(loc.trial)});
  started=true;save('created',origin);
  const blank=await local('blank');A.equal(blank.id,doc.id);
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
  await study();
 }catch(e){record.failed=String(e.message).slice(0,320);}
 finally{
  try{
   if(started&&!book.state().hold&&!uncertain)await restore();
  }catch(e){record.failed=(record.failed||'')+' restore: '+String(e.message).slice(0,320);}
  finally{
   process.removeListener('SIGINT',stop);record.finished=now();record.pending=!!book.state().hold||started||uncertain;
   try{
    save(record.returned&&!record.failed&&!record.pending?'summary':'interrupted-'+Date.now(),record);
    console.log('wrapper study',a.label,'returned',!!record.returned,'pending',record.pending,'receipts',record.events.length);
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
module.exports={run,parse,phases,matrix,image,checkState};
if(require.main===module)main(process.argv.slice(2));
