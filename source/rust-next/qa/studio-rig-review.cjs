'use strict';
// Read-only receipt replay, no native module or project connection.
// node qa/studio-rig-review.cjs <content> rg01 [--record=pilot01]
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs');
const {journal}=require('./legacy-proof.cjs');
const api=require('./studio-rig-latency.cjs');
const builders={controls:require('./legacy-chart-host.cjs'),pilot:require('./studio-rig-latency-host.cjs'),load:require('./studio-rig-load-host.cjs'),sides:require('./studio-rig-sides-host.cjs')};
const hash=f=>sha(fs.readFileSync(f));
function paths(content,label){
 A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^rg[a-z0-9-]{1,18}$/);
 A(process.env.DOVE_LAB);
 const rel='studio-rig/'+content+'/'+label;
 const saved=child(current,'ae501/'+rel),local=child(process.env.DOVE_LAB,'ae501/'+rel),pending=child(process.env.DOVE_LAB,'ae501/pending/'+rel);
 return {local,proof:fs.existsSync(child(saved,'summary.json'))?saved:pending};
}
function verifySources(plan){
 const out=[];
 for(const [name,expected] of Object.entries(plan.hashes)){
  A.match(name,/^[a-z-]+$/);A.match(expected,/^[a-f0-9]{64}$/);
  const f=child(__dirname,name+'.cjs'),archived=['rg01','rg03'].map(id=>child(current,'studio/rig/'+id+'-sources/'+name+'.cjs.txt'));
  const digest=hash(f),match=digest===expected?'current':archived.some(f=>fs.existsSync(f)&&hash(f)===expected)?'archive':'historical only';
  if(['legacy-chart-host','studio-rig-latency-host','studio-rig-sides-host','studio-rig-load-host'].includes(name))A.equal(match,'current','host source changed, do not reserialize');
  out.push({name,expected,digest,match});
 }
 return out;
}
function verifyReturned(before,after,doc){
 A.equal(before.count,47);A.equal(before.dirty,false);A.equal(before.disabled,false);
 A.equal(before.sha,'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f');
 A.equal(before.layers,'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2');
 A.notEqual(before.epoch,after.epoch);A.equal(doc.epoch,after.epoch);
 for(const k of Object.keys(before)){
  if(k==='time')A(Math.abs(before.time-after.time)<.00001);
  else if(k!=='epoch')A.deepEqual(after[k],before[k],'restoration '+k);
 }
 A.equal(doc.file,before.main);A.equal(doc.id,2);A(!doc.rendering&&!doc.dirty);
 for(const k of ['session','content','bpc','linear','workingSpace'])A.deepEqual(doc[k],before[k]);
}
function verify(content,label){
 const loc=paths(content,label),file=name=>child(loc.proof,name+'.json'),get=name=>read(file(name));
 const j=journal(loc.local);A(!j.state().hold);const events=j.history();
 const cfg=get('plan'),s=get('summary'),created=get('created'),seed=get('seed'),before=get('original');
 const sides=created.profile==='sides',load=created.profile==='load'?require('./studio-rig-load.cjs'):null;
 let shell=null;
 A(s.run==='ae501'&&s.label===label&&s.content===content&&s.returned&&!s.failed&&!s.cancelled&&!s.pending);
 A(s.engine.alive&&s.engine.abi===10001&&s.engine.content===content&&!s.engine.pending);
 A.deepEqual(cfg.list,api.plan(s.mode));A.deepEqual(cfg.environment,s.environment);
 A.equal(s.rows.length,cfg.list.jobs.length);A.equal(s.planned,s.rows.length);
 A.equal(created.tag,cfg.tag);A.equal(created.session,before.session);A.equal(created.kind,'rig');A.equal(created.initial,false);
 A.equal(created.content,content);A.equal(before.content,content);A.notEqual(before.epoch,created.epoch);
 A.equal(created.trial,path.join(loc.local,'rig.aep'));A.equal(created.main,before.main);
 const sources=verifySources(cfg);
 const ops=['create','check','seed',...s.rows.map(()=>'row'),'check','restore'];
 A.equal(events.length,ops.length*2);
 const seq=[],tokens=new Set(),ids=new Set();
 for(const [k,op]of ops.entries()){
  const id=String(k+1).padStart(4,'0')+'-'+op,entry=get(id);
  const x=events[k*2],y=events[k*2+1],q=entry.request,r=entry.reply;
  A(x.type==='start'&&y.type==='ack'&&x.token===y.token&&y.ok===true&&!tokens.has(x.token));tokens.add(x.token);
  A.equal(x.op,op);A.equal(x.detail.id,id);A.equal(x.detail.epoch,q.epoch);
  A.equal(q.epoch,k===0?before.epoch:created.epoch);
  A.equal(q.content,content);A.equal(q.session,created.session);A.equal(q.trial,created.trial);A.equal(q.op,op);
  const provider=(op==='create'||op==='restore')?'controls':load?'load':sides?'sides':'pilot';
  A.equal(sha(builders[provider].source(q)),x.detail.request,'request digest '+id);
  A(entry.hostMs>0);A(Date.parse(y.at)>=Date.parse(x.at));
  if(k)A(Date.parse(x.at)>=Date.parse(events[2*k-1].at));
  if(op==='create'){
   A.equal(s.createMs,entry.hostMs);A.equal(r.doc.file,created.trial);A.equal(r.doc.epoch,created.epoch);
   A.deepEqual(r.sets,[created.ids]);
  }else{
   A.deepEqual(q.ids,created.ids);A.equal(q.items,created.items);
   if(k>2)A.equal(q.seed,seed.id);
  }
  if(op==='row'||op==='seed'){
   const job=op==='row'?cfg.list.jobs[k-3]:{block:0,variant:load?'loadSeed':sides?'inputs':'ordered',disable:false,index:0};
   const row={...api.sample(job,r,seed.shape),hostMs:entry.hostMs};
   A.deepEqual(row,op==='row'?s.rows[k-3]:s.seed);
   if(op==='seed')A.deepEqual(seed,r);
   else for(const name of Object.keys(job))A.equal(q[name],job[name]);
   if(load){
    if(k>2)A.deepEqual(q.shell,shell);
    load.transition(shell,job,r,created.items);shell=r.shell;
   }
   if(!load||job.variant==='probe'){A(!ids.has(r.id),'duplicate output ID');ids.add(r.id);}
  }
  if(op==='check'||op==='row'||op==='seed'){
   const d=r.doc||r;
   A.equal(d.epoch,created.epoch);A.equal(d.content,content);A.equal(d.session,before.session);A.equal(d.file,created.trial);
   A.equal(d.id,created.ids.shot);A.equal(d.disabled,false);A.equal(d.rendering,false);A.equal(d.bpc,8);
   if(load&&shell){
    A.equal(d.items,created.items+4+3*shell.rows.length);
    if(op==='check')A.deepEqual(q.shell,shell);
   }else A.equal(d.items,created.items+(k>=2?1:0));
  }
  if(op==='restore'){A.deepEqual(q.original,before);verifyReturned(before,s.returned,r);}
  seq.push({id,sha:hash(file(id)),request:x.detail.request,start:x.at,end:y.at,hostMs:entry.hostMs});
 }
 const returned=fs.readdirSync(loc.proof).filter(x=>/^returned-\d+\.json$/.test(x));
 A.equal(returned.length,1);A.deepEqual(s.returned,read(child(loc.proof,returned[0])));
 A.deepEqual(api.summarize(s.rows,s.seed),s.results);
 return {at:new Date().toISOString(),content,label,mode:s.mode,proof:loc.proof,summarySHA:hash(file('summary')),
  planSHA:hash(file('plan')),receiptsSHA:hash(child(loc.local,'receipts.jsonl')),sources,seq,returned:s.returned,
  setup:s.seed,results:s.results,environment:s.environment};
}
function main([content,label,flag,...rest]){
 A(!rest.length);
 const checked=verify(content,label);
 console.log(label,checked.mode,'receipts',checked.seq.length,'rows',checked.seq.length-5,'restored',checked.returned.count,'layers');
 if(checked.results.savedMs)console.log(JSON.stringify({savedMs:checked.results.savedMs,parts:checked.results.components}));
 if(flag){
  A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const f=child(child(current,'studio/rig',true),'review-'+flag.slice(9)+'.json');write(f,checked);
  console.log(f,hash(f));
 }
}
module.exports={verify,verifyReturned,verifySources};
if(require.main===module)main(process.argv.slice(2));
