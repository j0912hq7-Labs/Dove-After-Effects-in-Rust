'use strict';
// Offline remeasurement, current source-side formula and independent marker centroid.
// Runtime receipts are data, never compiled or sent to AE.
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs');
const {ledger,rootSignature}=require('./studio-ledger.cjs');
const meter=require('./studio-shake-measure.cjs'),{fields}=require('./studio-shake-fixture.cjs');
const P=require('../Dove/js/png.js');
const content='6bfe5a8a',tags=['sk01','sk02a','sk03','sk04','sm51','sm52'];
const baseline='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const signature='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const hash=f=>sha(fs.readFileSync(f)),plain=v=>JSON.parse(JSON.stringify(v));
function updates(prev,next){
 let i=Math.min(prev.length,next.length);
 while(i&&JSON.stringify(prev.slice(-i))!==JSON.stringify(next.slice(0,i)))i--;
 A(i>0,'disjoint panel journals');
 const calls=next.slice(i).filter(q=>q.action==='update');A(calls.every(x=>x.code==='ok'&&x.ms>=0));
 return calls.map(x=>x.ms);
}
function imageMetrics(file){
 const b=fs.readFileSync(file),q=P.decode(b);
 A.deepEqual([q.width,q.height,q.depth,q.channels],[640,360,8,4]);
 const d=q.data;
 let s=0,x=0,y=0,count=0,minAlpha=255,crop=0;
 for(let i=0;i<d.length;i+=4){
  const u=i/4%640,v=Math.floor(i/2560);
  minAlpha=Math.min(minAlpha,d[i+3]);
  const k=Math.min(d[i+1],d[i+2])-d[i];
  if(k<=48)continue;
  if(u===0||u===639||v===0||v===359)crop++;
  s+=k;x+=(u+.5)*k;y+=(v+.5)*k;count++;
 }
 A.equal(minAlpha,255);A.equal(crop,0);A(count>50);
 return {sha:sha(b),bytes:b.length,count,crop,minAlpha,center:[x/s,y/s]};
}
function branch(tag,r,c){
 const dir=child(current,'ae501/history/'+content),get=k=>read(child(dir,'branch-sk-'+tag+'-'+k+'.json'));
 const i=get('intent'),saved=get('receipt'),reopen=get('openIntent'),back=get('restored');
 A.equal(i.info.active,r.active);A.equal(i.info.tag,r.activeMark);A.equal(i.info.epoch,c.epoch);
 A(i.info.dirty&&!i.info.rendering);A.equal(i.before,signature);
 A.equal(saved.res.file,i.side);A(!saved.res.dirty);A.equal(saved.sha,reopen.sha);A.equal(i.side,reopen.side);
 A.equal(back.after.base,i.base);A.equal(back.signed,signature);
 for(const v of [i.originalSha,reopen.originalSha,back.sha,r.fixture,c.fixture])A.equal(v,baseline);
 A.deepEqual([back.after.active,back.after.items,back.after.layerCount,back.after.dirty],[2,85,47,false]);
 A.equal(new Set([c.epoch,saved.res.epoch,back.after.epoch]).size,3);
 return {branchSHA:saved.sha,epochBefore:c.epoch,epochAfter:back.after.epoch,restoredSHA:back.sha,
   signature:back.signed,active:back.after.active,layers:back.after.layerCount,items:back.after.items};
}
function verifySuite(tag){
 A(tags.includes(tag));const dir=child(current,'ae501/studio-shake/'+content+'/'+tag),file=name=>child(dir,name+'.json');
 const c=read(file('context')),r=read(file('report')),j=ledger(dir,c);
 A.equal(c.content,content);A.equal(c.run,'ae501');A.equal(c.group,r.group);A.equal(c.tag,tag);A.equal(r.tag,tag);
 A.deepEqual(j.outstanding(),[]);
 const frozen=read(child(current,'ae501/hot-18/frozen.json'));A.equal(frozen.content,content);
 for(const [name,value] of Object.entries(c.hashes))A.equal(value,frozen.snap[name],name+' not frozen');
 for(const name of ['js/shake-math.js','js/peak-time.js','js/curve-model.js'])A.equal(hash(child(path.resolve(__dirname,'../Dove'),name)),c.hashes[name]);
 const seen=new Set(),receiptHashes={},out=[];
 const suite={tag,group:c.group,source:hash(file('report')),context:hash(file('context')),branch:branch(tag,r,c),rows:out,receiptHashes};
 let count=0;
 for(const run of r.results){
  A.match(run.key,/^s[01]b[01]$/);
  const pkey=run.key+'--',card={beat:run.key[3]==='1',shake:run.key[1]==='1'};
  function load(k){
   const key=pkey+k;A(!seen.has(key));seen.add(key);
   const request=j.intent(key,'apply'),v=j.receipt(key,'apply');
   const f=file(key+'/apply.receipt'),reply=read(f);
   A(!reply.recovered);A(Date.parse(reply.received)>=Date.parse(request.sent));receiptHashes[key]=hash(f);
   return {request,data:v};
  }
  const name='__DoveShakeQA_ae501_'+tag+'_'+run.key,fixture={name,mark:name+' @ '+content};
  const created=load('create').data.reply,setup=load('configure').data;
  A.equal(setup.state.id,created.id);A.equal(setup.state.id,run.comp);A.equal(created.name,name);
  meter.check(setup.state,c,fixture);
  A.equal(setup.state.live.length,0);A.equal(setup.p.shake,card.shake);A.equal(setup.p.beat,card.beat);
  A.equal(setup.p.frames,12);A(!setup.p.silk);A.equal(setup.p.scope,'full');
  if(card.beat){A.equal(setup.p.cue.candidate,155);A.equal(setup.p.cue.target,155);}
  const records=[],values=new Map(),times=[],caps=[];
  let prior=setup,target=null,active=0,samples=0,scalars=0,maxError=0,noUpdate=0;
  function measure(label,expected,initial=false){
   const {request,data}=load(label),{p,state}=data;
   meter.check(state,c,fixture,setup.state,target);A.equal(rootSignature(state),c.rootSignature);
   const live=state.live[0],raw=live.measurement,params=raw.params;
   A.equal(p.epoch,c.epoch);A.equal(p.session,c.session);A.equal(p.target,live.id);A.equal(p.uid,live.uid);
   A.equal(p.comp,run.comp);A.equal(p.shake,card.shake);A.equal(p.beat,card.beat);A.equal(p.frame,153);
   A(!p.uncertain&&!p.locked&&!p.silk);
   for(const k of fields.concat('shakeLoop','shakeIso'))A.equal(p.params[k],params[k],label+' '+k);
   const observed=meter.verify(state,card,{initial}),a=plain(observed);
   if(initial){A.deepEqual(a,expected);target=live;}
   else{
    const {label:step,writes,command,readback,...described}=expected;A.equal(step,label);A.deepEqual(a,described);
    A.deepEqual(live.window,target.window);A.equal(live.timing?.sample,target.timing?.sample);
    const ms=updates(prior.p.journal,p.journal);times.push(...ms);A.equal(ms.length,writes||0,label);
    if(command){
     A.equal(command,label==='undo'?16:2035);A.equal(data.reply.command,command);
     A.equal(readback,params.shakeEnv);A.equal(request.details.uid,live.uid);
     A.deepEqual(request.details.from,prior.state.live[0].measurement.params);
     A.deepEqual(request.details.to,params);
    }else{
     A.equal(request.details.expectedUpdates,writes);A.equal(request.details.uid,live.uid);
     if(!writes){A.deepEqual(raw,prior.state.live[0].measurement);noUpdate++;}
    }
   }
   if(raw.position){active++;A.equal(raw.values.length,27);samples+=raw.values.length;}
   maxError=Math.max(a.delta,maxError);
   for(const z of raw.values)scalars+=z.values.flat().length;
   values.set(label,raw);records.push({label,delta:a.delta,active:a.active,peak:a.strongest??null,iso:a.shakeIso,loop:a.shakeLoop,
    expressionDigest:a.expressionDigest,peakValue:a.peakValue,axes:a.axes,points:a.points,writes:expected.writes,command:expected.command});
   prior=data;
  }
  measure('apply',run.applied,true);
  for(const step of run.steps)measure(step.label,step);
  const history=run.steps.filter(x=>x.command);
  if(history.length){
   A.deepEqual(history.map(y=>y.command),[16,2035]);A.equal(run.steps.length,4);
   A.deepEqual(values.get('undo'),values.get(run.steps[0].label));A.deepEqual(values.get('redo'),values.get(run.steps[1].label));
  }
  for(const row of run.captures||[]){
   A.match(row.image.file,/^axis-[a-z]+\.png$/);
   const key=row.image.file.slice(5,-4),cap=load('capture-'+key),f=child(dir,row.image.file);
   const z=imageMetrics(f);A.deepEqual(cap.data.image,row.image);
   A.equal(z.sha,row.image.sha256);A.equal(z.bytes,row.image.bytes);
   A.equal(cap.request.details.uid,target.uid);A.equal(cap.data.reply.frame,card.beat?155:153);
   A.equal(cap.data.reply.uid,target.uid);A.equal(cap.data.reply.id,run.comp);
   A.deepEqual(meter.measured(f).marker,row.marker);
   const reference=row.marker.marks.cyan;
   z.methodDifference=Math.hypot(z.center[0]-reference.x,z.center[1]-reference.y);
   A(z.methodDifference<.7,'centroid sensitivity');
   caps.push({key,...z});
  }
  const row={key:run.key,uid:target.uid,comp:run.comp,peak:run.applied.expected,window:run.applied.window,
   strongest:run.applied.strongest??null,active,samples,scalars,maxError,history:history.length,noUpdate,
   writes:times.length,updateMs:times,records,caps};
  if(tag==='sk02a'){
   A.deepEqual(caps.map(x=>x.key),['off','half','full']);
   const [ref,half,full]=caps;
   const delta=z=>z.center.map((n,j)=>n-ref.center[j]);
   row.displacement=[delta(half),delta(full)];row.ratio=Math.hypot(...delta(half))/Math.hypot(...delta(full));
   A(Math.abs(row.ratio-.5)<.01);
   row.errors=row.displacement.map((v,i)=>{
    const [p,scale,angle]=run.captures[i+1].formula.peakValue;A.equal(angle,0);
    const predicted=[320,180].map((o,j)=>p[j]-o+(ref.center[j]-o)*(scale/100-1));
    return Math.hypot(v[0]-predicted[0],v[1]-predicted[1]);
   });
   A(Math.max(...row.errors)<.5);
  }
  if(tag==='sm51'){
   A.deepEqual(caps.map(x=>x.key),['reference','loop','x','y','z','restore']);
   A.equal(new Set(caps.map(x=>x.sha)).size,5);A.equal(caps[1].sha,caps[5].sha);
   const a=values.get('periodic-on'),b=values.get('pair-restore'),end=values.get('periodic-off');
   A.deepEqual(a.values,b.values);A.deepEqual(a.expressions,b.expressions);
   A.deepEqual(values.get('motion-shakeRz').values,end.values);
   for(let i=1;i<=3;i++){
    const z=values.get('pair-'+'xyz'[i-1]);
    A.equal(z.params.shakeIso,i);A.equal(z.params.shakeLoop,1);
    for(const k of ['shakeX','shakeY','shakeZ','shakeRx','shakeRy','shakeRz'])A.equal(z.params[k],a.params[k]);
    for(const q of z.values){
     const [point,scale,angle]=q.values;
     if(i!==1)A(Math.abs(point[0]-320)<.02);
     if(i!==2)A(Math.abs(point[1]-180)<.02);
     if(i!==3)A(Math.abs(angle)<.02);
     if(i===3)A.equal(q.values.length,3);
    }
   }
  }
  out.push(row);count+=records.length;
 }
 const dirs=fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.name!=='audio'&&d.isDirectory()).map(d=>d.name).sort();
 A.deepEqual([...seen].sort(),dirs);suite.receipts=seen.size;suite.measurements=count;
 return suite;
}

function main([tag,...rest]){
 A(!rest.length);if(tag)A.match(tag,/^[a-z][a-z0-9-]{2,18}$/);
 const report={content,at:new Date().toISOString(),tool:hash(__filename),groups:[],notes:[
 'Archived ae501 only. No host access or interpretation of archived expression strings as code.',
 'Native expressions compared against a freshly generated local source and samples at half-frame steps. Scalar error excludes rendering.',
 'Second marker detector uses a fixed cyan threshold. PNG alpha is checked for every pixel.',
 'Update timings are journal entries, not display measurements. Command readback is specific to this disposable fixture.']};
 for(const name of tags){
  const z=verifySuite(name);report.groups.push(z);
  console.log(name,'receipts',z.receipts,'measurements',z.measurements,'writes',z.rows.map(o=>o.writes).join('/'));
 }
 const rows=report.groups.flatMap(g=>g.rows),sum=(list,k)=>list.reduce((n,r)=>n+r[k],0);
 const summary={cases:rows.length,receipts:sum(report.groups,'receipts'),measurements:sum(report.groups,'measurements'),
  active:sum(rows,'active'),samples:sum(rows,'samples'),scalars:sum(rows,'scalars'),maxError:Math.max(...rows.map(y=>y.maxError)),
  pngs:rows.reduce((n,x)=>n+x.caps.length,0),updates:sum(rows,'writes'),unchanged:sum(rows,'noUpdate'),history:sum(rows,'history')};
 report.summary=summary;console.log(JSON.stringify(summary));
 if(tag){
  const file=child(child(current,'studio/rig',true),'shake-'+tag+'.json');write(file,report);console.log(hash(file));
 }
 return report;
}
module.exports={verifySuite,main,updates};
if(require.main===module)main(process.argv.slice(2));
