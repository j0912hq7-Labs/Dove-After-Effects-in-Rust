'use strict';
// Verify only the quarantined, already returned failed attempts. No issue,
// resend, connect, operator, frame collection or project access under #2.
// node qa/studio-rig-failures.cjs [--record]
const {fs,sha,write,child,A,current,read}=require('./legacy-plan.cjs');
const {journal}=require('./legacy-proof.cjs');
const lab=process.env.DOVE_LAB,root=child(current,'studio/rig'),content='ecb82ae2';
const fingerprint='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const layers='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const reason={
 rgrd01:'h.until is not a function',
 rgcp01:'seed Error: donor rejected: unknown indexed group ADBE Marker',
 rgcp02:'seed Error: donor rejected: unknown indexed group ADBE Data Group',
 rgcp03:'seed Error: donor rejected: modified ADBE Source Options Group',
 rgcp04:'seed Error: donor rejected: unknown source value ADBE Source Options Group/ADBE Layer Source Alternate',
 rgcp05:'seed Error: color layer',
 rgcp06:'construct-add Error: candidate stole selection'
};
const hash=f=>sha(fs.readFileSync(f));
function review(label){
 A(lab);A(Object.hasOwn(reason,label));
 const rel='studio-rig/'+content+'/'+label,local=child(lab,'ae501/'+rel),approved=child(current,'ae501/'+rel);
 const folder=fs.existsSync(child(approved,'plan.json'))?approved:child(lab,'ae501/pending/'+rel);
 const files=fs.readdirSync(folder),file=k=>child(folder,k+'.json'),get=k=>read(file(k));
 const only=rx=>{const v=files.filter(f=>rx.test(f));A.equal(v.length,1);return v[0].slice(0,-5);};
 A(!files.includes('summary.json'));
 const bad=only(/^interrupted-\d+\.json$/),back=only(/^returned-\d+\.json$/);
 const z=get(bad),orig=get('original'),s=get('created'),p=get('plan'),returned=get(back);
 const log=journal(local),history=log.history();
 A.equal(z.label,label);A.equal(z.content,content);A.equal(z.pending,false);A(z.failed.startsWith(reason[label]));
 A(!log.state().hold);A.deepEqual(z.returned,returned);
 A.equal(orig.sha,fingerprint);A.equal(orig.layers,layers);A.equal(orig.count,47);
 A.equal(orig.main,child(lab,'ae501/fixture.aep'));A.equal(orig.content,content);A.equal(orig.dirty,false);
 A.equal(s.content,content);A.equal(s.main,orig.main);A.equal(s.session,orig.session);A.equal(s.tag,p.tag);
 A.equal(s.trial,child(local,'rig.aep'));A.equal(s.trialSHA,hash(s.trial));A.equal(s.initial,false);
 A.equal(p.engine.content,content);A.equal(p.engine.pending,0);A.equal(p.engine.alive,true);
 A.equal(p.engine.sha,'6ae1cefa5d638608e6e4a09353d7bd2c7076534bd82a954b52bc50662e6194f2');
 A.equal(p.fixture,hash(require.resolve('./legacy-chart-host.cjs')));
 const first=label==='rgrd01',last=label==='rgcp06';
 const script=f=>hash(child(root,f+'.cjs.txt'));
 if(first){
  A.equal(s.profile,'read');A.equal(p.script,script('offline05/sources/studio-rig-read'));
  A.equal(p.host,script('offline05/sources/studio-rig-read-host'));A.equal(z.reads.length,0);
 }else{
  A.equal(s.profile,'copy');A.equal(p.count,1);A.equal(s.count,1);
  A.equal(p.script,script('rgcp01-sources/studio-rig-copy'));
  A.equal(p.driver,script('rgcp01-sources/studio-rig-read'));
  A.equal(p.host,script(label+'-sources/studio-rig-copy-host'));
  A.deepEqual(z.history,[]);A.deepEqual(Object.keys(z.samples),last?['base-18']:[]);
  if(last)A.equal(hash(child(local,'base-18.png')),z.samples['base-18'].sha);
 }
 const route=first?['create','check']:['create','blank','prepare','build','seed'];
 if(last)route.push('focus','frame-base-18','construct-add');
 route.push('last-check','restore');
 const tickets=route.map((v,i)=>String(i+1).padStart(3,'0')+'-'+v);
 A.equal(history.length,route.length*2);
 A.deepEqual(files.filter(f=>/^\d{3}-.+\.json$/.test(f)).sort(),tickets.map(t=>t+'.json'));
 const digest=[],good=[],data={};let failed=null;
 for(const [i,k]of tickets.entries()){
  const name=route[i],v=get(k),a=history[2*i],b=history[2*i+1],ok=first||i!==route.length-3;
  A.equal(a.type,'start');A.equal(a.op,name);A.equal(b.type,'ack');A.equal(a.token,b.token);A.equal(b.ok,ok);A.equal(v.reply.ok,ok);
  A.deepEqual(v.request,a.detail);A.equal(v.request.name,name);A.equal(v.request.token,s.token);A.equal(v.request.epoch,i?s.epoch:orig.epoch);
  A.equal(v.request.type,['prepare','build'].includes(name)?'cep':'host');A.match(v.request.sha,/^[0-9a-f]{64}$/);
  const h=hash(file(k));digest.push({k,hash:h,ok});
  if(ok){good.push({name,k,hash:h});data[name]=v.reply.data;}
  else{failed=name+' '+v.reply.error;A.equal(z.failed,failed.slice(0,320));}
 }
 A.deepEqual(z.events,good);
 A.deepEqual(data.create.sets,[s.ids]);A.equal(data.create.doc.id,s.ids.shot);
 A.equal(data.create.doc.file,s.trial);A.equal(data.create.doc.epoch,s.epoch);
 A.equal(data['last-check'].file,s.trial);A.equal(data['last-check'].epoch,s.epoch);
 A.equal(data['last-check'].id,s.ids.shot);A.equal(data['last-check'].timingInstalled,false);
 if(!first){
  const o=get('owner');A.equal(data.build.targetId,o.id);A.equal(data.prepare.data.job.id,o.uid);
  A.equal(data.build.instanceUid,o.uid);A.equal(data.build.sig,o.sig);A.equal(data.build.compId,s.ids.shot);
  A.equal(data.prepare.data.job.directLight,true);
 }
 A.equal(data.restore.id,2);A.equal(data.restore.epoch,returned.r.epoch);A.equal(data.restore.file,orig.main);
 A.equal(new Set([orig.epoch,s.epoch,returned.r.epoch]).size,3);
 for(const [k,v] of Object.entries(data.restore))A.deepEqual(returned.doc[k],v);
 A.equal(returned.doc.timingInstalled,false);A.equal(returned.doc.rendering,false);
 for(const [k,v]of Object.entries(orig)){
  if(k==='epoch')continue;const src=['bpc','workingSpace','disabled','linear'].includes(k)?returned.doc:returned.r;
  if(k==='time')A(Math.abs(src[k]-v)<1e-5);else A.deepEqual(src[k],v);
 }
 return {label,at:p.at,host:p.host,script:p.script,content,reason:failed||z.failed,reasonSHA:hash(file(bad)),
  planSHA:hash(file('plan')),restoreSHA:hash(file(back)),receipts:digest,acknowledged:history.length/2,
  rejected:failed?1:0,successEvents:good.length,returned:returned.r.sha,subject:returned.r.layers,pending:z.pending};
}
function run(){
 const rows=Object.keys(reason).map(review);const sum=k=>rows.reduce((n,z)=>n+z[k],0);
 const totals={acknowledged:sum('acknowledged'),rejected:sum('rejected'),success:sum('successEvents')};
 A.equal(totals.success+totals.rejected,totals.acknowledged);
 return {rows,totals,note:'Quarantined attempts with verified restoration only. No latency result or product pass is inferred.'};
}
function main(argv){
 const z=run();for(const r of z.rows)console.log(r.label,r.acknowledged,r.rejected,r.host.slice(0,8),r.reason.split(' roots')[0].slice(0,105));
 console.log(z.totals);
 if(argv.length){A.deepEqual(argv,['--record']);const f=child(root,'failures-ecb82ae2.json');write(f,z);console.log(hash(f));}
}
module.exports={review,run};
if(require.main===module)main(process.argv.slice(2));
