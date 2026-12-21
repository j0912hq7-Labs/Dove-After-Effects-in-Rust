'use strict';
// Offline verification of a native wrapper microtrial. No project or panel calls.
// node qa/studio-rig-copy-review.cjs ecb82ae2 rgcp01 [--record=rgcp01]
const {fs,path,A,child,sha,read,write,current}=require('./legacy-plan.cjs');
const {journal}=require('./legacy-proof.cjs'),{phases,matrix,image,checkState}=require('./studio-rig-copy.cjs');
const hash=f=>sha(fs.readFileSync(f)),round=n=>Math.round(n*1000)/1000;
const stages=['base-18','add-13','add-18','add-repeat','revert-18','copy-13','copy-18','copy-repeat','undo-18','redo-13','redo-18'];
function steps(n){
 A([1,29].includes(n));const grow=n===1?[]:Array.from({length:7},(_,i)=>'grow-'+4*(i+1));
 return ['create','blank','prepare','build','seed',...grow,'focus','frame-base-18','construct-add','read-add','frame-add-13',
  'frame-add-18','frame-add-repeat','baseline-undo','read-baseline-undo','frame-revert-18','construct-copy','read-copy',
  'frame-copy-13','frame-copy-18','frame-copy-repeat','copy-undo','read-copy-undo','frame-undo-18','copy-redo','read-copy-redo',
  'frame-redo-13','frame-redo-18','read-end','last-check','restore'];
}
function chronology(s,events,c,o){
 let shell=events.seed.shell;
 A.equal(shell.priors.length,0);A.equal(events.seed.state.order[0][0],o.id);A.equal(events.seed.state.order[0][1],shell.output);
 for(let to=4;to<s.count;to+=4){
  const t=events['grow-'+to].shell;A.equal(t.priors.length,to);
  A.deepEqual({...t,priors:t.priors.slice(0,to-4)},shell);shell=t;
 }
 const state={...c,owner:o,shell},base=events.focus,add=events['construct-add'],copy=events['construct-copy'];
 checkState(base,state,null,null);A.deepEqual(base.order,s.order);A.deepEqual(base.selected,s.selection);
 for(const [key,v]of [['add',add],['copy',copy]]){
  A.equal(v.method,key);A.deepEqual(phases(v),s[key]);A(v.state.extra>0);
  A.equal(v.firstWas,base.order[0][0]);checkState(v.state,state,null,v.state.extra);
  checkState(events['read-'+key],state,v.state,v.state.extra);
 }
 A.deepEqual(copy.state.newFlags,add.state.newFlags);
 const history=[];
 for(const [key,cmd,from,to]of [['baseline-undo',16,add.state,base],['copy-undo',16,copy.state,base],['copy-redo',2035,base,copy.state]]){
  A.equal(events[key].command,cmd);A.deepEqual(events[key].from,from.order);A.equal(events[key].doc.epoch,c.epoch);
  checkState(events['read-'+key],state,to,to.extra);
  history.push({key,cmd,order:to.order,selection:to.selected});
 }
 A.deepEqual(s.history,history);checkState(events['read-end'],state,copy.state,copy.state.extra);
 A.deepEqual(Object.keys(s.samples),stages);A.deepEqual(matrix(s.samples),s.images);
 const times={};
 for(const k of stages){
  const z=s.samples[k],v=events['frame-'+k],which=k.split('-')[0];
  const t=which==='add'?add.state:['copy','redo'].includes(which)?copy.state:base;
  checkState(v.state,state,t,t.extra);
  A.equal(v.name,k);A.equal(v.frame,z.f);A.equal(v.steps.length,1);A.equal(v.steps[0][0],'saveFrame');
  A.equal(round(v.steps[0][1]/1000),z.save);A.equal(v.wall,z.wall);
  A(z.readback>=z.save-3&&z.save>=0&&z.wall>=0);times[k]={save:z.save,waitAndDecode:z.readback};
 }
 A.equal(s.delta,round(s.add.ms-s.copy.ms));
 return {add:s.add,copy:s.copy,delta:s.delta,shape:shell.flags,pixels:s.images,history,selection:s.selection,times};
}
function verify(content,label){
 A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^rgcp[a-z0-9]{2,9}$/);A(process.env.DOVE_LAB);
 const rel='studio-rig/'+content+'/'+label,local=child(process.env.DOVE_LAB,'ae501/'+rel);
 const archive=child(current,'ae501/'+rel),folder=fs.existsSync(child(archive,'summary.json'))?archive:child(process.env.DOVE_LAB,'ae501/pending/'+rel);
 const file=k=>child(folder,k+'.json'),get=k=>read(file(k)),log=journal(local),history=log.history();
 const s=get('summary'),initial=get('original'),c=get('created'),o=get('owner'),plan=get('plan');
 A(s.returned&&!s.failed&&!s.pending&&!log.state().hold);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(initial.sha,'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f');
 A.equal(initial.layers,'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2');
 A.equal(plan.count,s.count);A.equal(c.count,s.count);A.equal(c.content,content);A.equal(c.tag,plan.tag);
 A.equal(c.session,initial.session);A.equal(c.trial,child(local,'rig.aep'));A.equal(c.trialSHA,hash(c.trial));A.equal(c.main,initial.main);
 A.equal(c.profile,'copy');A.equal(c.kind,'rig');A.equal(c.initial,false);
 for(const [key,src]of [['script','studio-rig-copy'],['host','studio-rig-copy-host'],['fixture','legacy-chart-host'],['driver','studio-rig-read']])
  A.equal(plan[key],hash(require.resolve('./'+src+'.cjs')),key+' source changed');
 const ev={},hashes=[],list=steps(s.count);A.equal(s.events.length,list.length);A.equal(history.length,list.length*2);
 for(const [i,name]of list.entries()){
  const e=s.events[i],a=history[i*2],b=history[i*2+1];
  A.equal(e.name,name);A.equal(e.k,String(i+1).padStart(3,'0')+'-'+name);A.equal(hash(file(e.k)),e.hash);
  const {request,reply}=get(e.k);A(a.type==='start'&&a.op===name&&b.type==='ack'&&a.token===b.token&&b.ok&&reply.ok);
  A.deepEqual(request,a.detail);A.equal(request.token,c.token);A.equal(request.epoch,i?c.epoch:initial.epoch);
  A.equal(request.type,['prepare','build'].includes(name)?'cep':'host');A.equal(request.name,name);A.match(request.sha,/^[a-f0-9]{64}$/);
  ev[name]=reply.data;hashes.push(e.hash);
 }
 A.equal(ev.prepare.data.job.id,o.uid);A.equal(ev.prepare.data.job.directLight,true);A.equal(ev.build.targetId,o.id);
 A.equal(ev.build.instanceUid,o.uid);A.equal(ev.build.compId,c.ids.shot);A.equal(ev.build.sig,o.sig);
 A.deepEqual(ev.create.sets,[c.ids]);A.equal(ev.blank.id,c.ids.shot);A.equal(ev['last-check'].epoch,c.epoch);
 A.equal(get('donor').sha,sha(ev.seed.shell.text));
 const details=chronology(s,ev,c,o);
 for(const k of stages){
  const f=child(local,k+'.png');require('./studio-assets.cjs').regular(f);
  for(const [field,value]of Object.entries(image(f)))A.deepEqual(value,s.samples[k][field],k+' '+field);
 }
 A.equal(ev.restore.id,2);A.equal(ev.restore.file,initial.main);A.equal(ev.restore.epoch,s.returned.r.epoch);
 A.equal(new Set([initial.epoch,c.epoch,s.returned.r.epoch]).size,3);
 for(const [key,v]of Object.entries(initial)){
  if(key==='epoch')continue;
  const obj=['bpc','workingSpace','linear','disabled'].includes(key)?s.returned.doc:s.returned.r;
  if(key==='time')A(Math.abs(obj[key]-v)<1e-5);else A.deepEqual(obj[key],v);
 }
 return {at:new Date().toISOString(),label,content,summarySHA:hash(file('summary')),hashes,events:list.length,
  returned:s.returned.r.sha,trialSHA:c.trialSHA,doc:s.facts,...details};
}
function cli([content,label,flag,...rest]){
 A(!rest.length);const z=verify(content,label);
 console.log(label,z.events,'receipts,',z.history.length,'native history operations, 11 frames;',z.add.ms,'->',z.copy.ms,'ms, delta',z.delta);
 if(flag){
  A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const file=child(child(current,'studio/rig',true),'copy-'+flag.slice(9)+'.json');write(file,z);console.log(hash(file));
 }
}
module.exports={verify,chronology,steps};
if(require.main===module)cli(process.argv.slice(2));
