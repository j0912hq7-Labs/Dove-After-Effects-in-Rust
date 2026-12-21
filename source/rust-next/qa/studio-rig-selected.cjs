'use strict';
// Replay only archived scalar timings. No CEP, viewer or footage access.
const {fs,path,A,child,read,write,sha,current}=require('./legacy-plan.cjs');
const {stats}=require('./studio-rig-latency.cjs');
const cases=['41db1d86/ld08','9085bf9b/ld16','9085bf9b/ld32','bca35d06/lg01'];
const hash=f=>sha(fs.readFileSync(f));
const r=v=>Math.round(v*1000)/1000;
function directories(kind,content,label){
 A(['cadence','history'].includes(kind));A.match(content,/^[0-9a-f]{8}$/);A.match(label,/^l[a-z0-9]{2,12}$/);
 const k=kind+'/'+content+(kind==='history'?'':'/'+label),v=kind==='history'?'branch-'+label+'-restored.json':'report.json';
 const root=child(current,'ae501/'+k);
 if(fs.existsSync(child(root,v)))return root;
 A(process.env.DOVE_LAB);
 return child(process.env.DOVE_LAB,'ae501/pending/'+k);
}
function verifyBranch(content,label,doc){
 const root=directories('history',content,label),file=n=>child(root,'branch-'+label+'-'+n+'.json');
 const receipts=['intent','receipt','openIntent','restored'].map(n=>file(n)),[a,b,c,d]=receipts.map(read);
 A(a.at<=b.at&&b.at<=c.at&&c.at<=d.at);
 A(a.info.dirty&&!a.info.rendering&&!b.res.dirty&&!d.after.dirty);
 A.equal(a.info.epoch,doc.initial.epoch);A.equal(a.info.active,doc.scenes.at(-1).info.id);
 A.equal(a.info.tag,'Dove cadence ae501 '+content+' '+label+' '+doc.scenes.at(-1).s.name);
 A.equal(a.base,c.base);A.equal(b.res.file,a.side);A.equal(c.side,a.side);A.equal(a.base,d.after.base);
 A.equal(new Set([a.info.epoch,b.res.epoch,d.after.epoch]).size,3);
 A.equal(b.sha,c.sha);A.equal(c.originalSha,a.originalSha);A.equal(d.sha,a.originalSha);
 A.equal(a.originalSha,doc.initial.home);A.equal(a.before,d.signed);A.equal(a.before,doc.initial.source);
 A.deepEqual([d.after.active,d.after.items,d.after.layerCount],[2,85,47]);
 return {hashes:receipts.map(hash),returnedDocSHA:d.sha,source:d.signed,epoch:d.after.epoch};
}
function cross(rows,sig){
 A.match(sig,/^[a-f0-9]{8}$/);A.equal(rows.length,40);
 const wake=[],gaps=[],data=[],pair=[];
 let last=0,priorSlow=null;
 for(const [i,row] of rows.entries()){
  A(Number.isFinite(row.ms)&&row.ms>0);A(Number.isInteger(row.serial)&&row.serial>last);
  A.equal(row.i,i);A.equal(row.live,i%4===0||i%4===3);
  A.equal(row.sig,row.live?sig:null);
  A(row.denied===undefined||Number.isInteger(row.denied)&&row.denied>=0);
  const interposed=i?row.serial-last-1:null;
  const entry={i,live:row.live,ms:r(row.ms),serial:row.serial,denied:row.denied??null,interposed};
  last=row.serial;
  data.push(entry);
  if(row.ms>100){
   if(priorSlow!==null)gaps.push(i-priorSlow);
   priorSlow=i;wake.push(entry);
  }
  if(i%2){
   const values=rows.slice(i-1,i+1);
   pair.push(r(values.find(x=>x.live).ms-values.find(x=>!x.live).ms));
  }
 }
 const by=live=>stats(rows.filter(t=>t.live===live).map(t=>t.ms));
 return {bound:by(true),plain:by(false),diff:stats(pair),data,wake,gaps};
}
function calc(content,label){
 const root=directories('cadence',content,label),file=n=>child(root,n+'.json');
 const report=read(file('report'));
 A.equal(report.label,label);A.equal(report.content,content);A.equal(report.kind,'load');A.deepEqual(report.flags,[]);
 const scope=verifyBranch(content,label,report),trials=[];
 for(const [i,s] of report.scenes.entries()){
  A.deepEqual(s.selected.map(t=>t.count),[1,10,30]);
  for(const t of s.selected){
   const build=report.checks[i*30+t.count-1],caseKey=t.key+'-selected';
   A.equal(t.key,build.name);
   const n=read(file(caseKey)),rep=read(file(build.build+'-reply')).reply;
   A.equal(n.count,t.count);A.equal(n.layer,build.layer.id);A.equal(n.raw.job,content);
   A.equal(rep.result.targetId,n.layer);A.equal(rep.result.instanceUid,build.layer.uid);
   const u=n.raw.s;
   A.equal(u.frame,build.expected.f);A.equal(u.projectKey,report.initial.epoch);
   A.equal(u.compId,s.info.id);A.equal(u.displayProfile.bpc,s.s.bpc);
   const data=cross(n.raw.data,rep.result.sig);
   for(const f of ['bound','plain'])for(const k of ['n','median','p95','max'])A.equal(data[f][k],r(t[f][k]));
   trials.push({name:s.s.name,content,label,width:s.s.width,height:s.s.height,bpc:s.s.bpc,count:n.count,
    receipt:hash(file(caseKey)),buildSHA:hash(file(build.build+'-reply')),...data});
  }
 }
 const all=trials.flatMap(z=>z.data),slow=trials.flatMap(z=>z.wake);
 return {content,label,report:hash(file('report')),scope,trials,n:all.length,delays:{
  targeted:slow.filter(z=>z.live).length,plain:slow.filter(z=>!z.live).length,
  admissionCountAvailable:slow.filter(z=>z.denied!==null).length,admissionDenied:slow.filter(z=>z.denied>0).length,
  serialGap:slow.filter(z=>z.interposed>0).length,spacing:trials.flatMap(z=>z.gaps)}};
}
function main([group,flag,...rest]){
 A(!rest.length);const set=group==='all'?cases:[group];
 const all=set.map(k=>calc(...k.split('/')));
 const result={at:new Date().toISOString(),source:hash(__filename),all,notes:[
  'Times include Rust authorization and AE callback. A selected read does not imply that an image has changed.',
  'Spacing uses index differences inside each 40-observation sequence, including untargeted reads.',
  'A gap between serial numbers does not establish a cause. Earlier instruments did not count admission denials.']};
 for(const x of all)console.log(x.content,x.label,x.n,'over 100 ms',JSON.stringify(x.delays));
 if(flag){A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const f=child(child(current,'studio/rig',true),'selected-'+flag.slice(9)+'.json');write(f,result);console.log(hash(f));}
}
module.exports={cross,calc,verifyBranch};
if(require.main===module)main(process.argv.slice(2));
