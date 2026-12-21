'use strict';
// Offline timings only. The residue outside begin/finish includes the bridge,
// host parser and serializer as well as CEP and Rust. No GC attribution.
const {fs,path,A,child,sha,read,write,current}=require('./legacy-plan.cjs');
const {stats}=require('./studio-rig-latency.cjs'),{layout}=require('./studio-rig-read.cjs');
const {journal}=require('./legacy-proof.cjs');
const hash=f=>sha(fs.readFileSync(f)),r=v=>Math.round(v*1000)/1000;
const sample=items=>items.length?stats(items):null,delta=(a,b)=>r(a-b);
const MiB=1024*1024;
function memory(rows){
 const a=rows.filter(x=>Number.isFinite(x.a)&&Number.isFinite(x.b));
 if(!a.length)return null;
 const values=a.flatMap(x=>[x.a,x.b]),drops=a.filter(x=>x.b<x.a);
 return {n:a.length,min:Math.min(...values),max:Math.max(...values),distinct:new Set(values).size,
  peakRise:Math.max(0,...a.map(x=>x.b-x.a)),peakDrop:Math.max(0,...a.map(x=>x.a-x.b)),
  crossing32:a.filter(x=>x.a<32*MiB&&x.b>=32*MiB).length,
  crossing32Down:a.filter(x=>x.b<32*MiB&&x.a>=32*MiB).length,
  drop32:drops.filter(x=>x.a-x.b>=32*MiB).length,drop32Slow:drops.filter(x=>x.a-x.b>=32*MiB&&x.ms>50).length,
  dropAny:drops.length,dropAnySlow:drops.filter(x=>x.ms>50).length};
}
function wrap(h){
 const parts={};
 A(h.us.length>=2&&h.us[0][0]==='entered'&&h.us.at(-1)[0]==='end');
 let sum=0;
 for(const [k,n]of h.us){
  A(['entered','lookup','bridge','identity','envelope','end'].includes(k)&&Number.isFinite(n)&&n>=0);
  parts[k]=(parts[k]||0)+n;sum+=n;
 }
 if(h.targeted)for(const k of ['lookup','bridge','identity','envelope'])A(Object.hasOwn(parts,k),'missing phase '+k);
 for(const key of Object.keys(parts))parts[key]=r(parts[key]/1000);
 const ms=r(sum/1000);A(Number.isFinite(h.wall)&&Math.abs(ms-h.wall)<Math.max(30,ms*.12),'unreliable clock');
 return {parts,ms,wall:h.wall,app:{a:h.before[0],b:h.after[0],ms},cache:[h.before[1],h.after[1]]};
}

function pattern(rows){
 const markers=rows.map((v,i)=>v.ms>50?i:-1).filter(i=>i!==-1),cycles=[];
 const series={app:x=>[x.app?.a,x.app?.b],browserUsed:x=>[x.cep?.[0]?.[0],x.cep?.[1]?.[0]],
  browserTotal:x=>[x.cep?.[0]?.[1],x.cep?.[1]?.[1]],nodeUsed:x=>[x.cep?.[0]?.[3],x.cep?.[1]?.[3]],
  external:x=>[x.cep?.[0]?.[5],x.cep?.[1]?.[5]],rss:x=>[x.cep?.[0]?.[6],x.cep?.[1]?.[6]]};
 for(let j=1;j<markers.length;j++){
  const l=markers[j-1],h=markers[j],a=rows[l],b=rows[h];
  const cycle={start:l,end:h,count:h-l,gapMs:finitePair(a.request,b.request)?delta(b.request,a.request):null,
   approvals:finitePair(a.serial,b.serial)?b.serial-a.serial:null,observed:{}};
  for(const [k,get]of Object.entries(series)){
   const first=get(a)[1],next=get(b),other=rows.slice(l+1,h).flatMap(get);
   const window=[first,...other,next[0]];
   if(![...window,next[1]].every(Number.isFinite))continue;
   const floor=Math.min(...window),top=Math.max(...window);
   cycle.observed[k]={priorEnd:first,netToSlow:next[0]-first,atSlow:next[1]-next[0],
    span:top-floor,peakVsPrior:top-first,peakToExit:top-next[1],distinct:new Set(window).size};
  }
  cycles.push(cycle);
 }
 function finitePair(a,b){return Number.isFinite(a)&&Number.isFinite(b);}
 const method={};
 for(const k of Object.keys(series)){
  const measured=cycles.map(v=>v.observed[k]).filter(Boolean);
  if(!measured.length)continue;
  method[k]={cycles:measured.length,flat:measured.filter(x=>x.distinct===1).length,
   rise32:measured.filter(x=>x.peakVsPrior>=32*MiB).length,
   span32:measured.filter(x=>x.span>=32*MiB).length,
   immediateDrop32:measured.filter(x=>x.atSlow<=-32*MiB).length,
   riseAndFall32:measured.filter(x=>x.peakVsPrior>=32*MiB&&x.peakToExit>=32*MiB).length,
   maxNetRise:Math.max(...measured.map(v=>v.peakVsPrior)),maxIntraDrop:Math.max(0,...measured.map(v=>-v.atSlow))};
 }
 const durations={};
 for(const field of ['inside','outside',...new Set(rows.flatMap(v=>Object.keys(v.phases||{})))]){
  const slow=[],quick=[];
  for(const point of rows){
   const q=field==='inside'||field==='outside'?point[field]:point.phases?.[field];
   if(Number.isFinite(q))(point.ms>50?slow:quick).push(q);
  }
  if(!slow.length||!quick.length)continue;
  durations[field]={regular:stats(quick),delayed:stats(slow),difference:delta(stats(slow).median,stats(quick).median)};
 }
 return {gaps:cycles,measurements:method,conditional:durations};
}
function block(records,live){
 const rows=live===null?records:records.filter(x=>x.live===live);if(!rows.length)return null;
 const times=rows.map(x=>x.ms),slow=[],gaps=[],fields={};
 for(const [i,x] of rows.entries()){
  if(x.ms>50){
   const last=slow.at(-1);
   if(last)gaps.push([i-last.index,x.request!=null?delta(x.request,last.request):null]);
   slow.push({index:i,seq:x.serial||null,request:x.request==null?null:r(x.request),ms:x.ms,trace:x.phases||null,inside:x.inside??null,outside:x.outside??null});
  }
 }
 for(const f of ['inside','outside','rust','wait','ticket','nativeWall']){
  const z=sample(rows.map(t=>t[f]).filter(Number.isFinite));if(z)fields[f]=z;
 }
 const pieces=[...new Set(rows.flatMap(x=>Object.keys(x.phases||{})))];
 const phases=Object.fromEntries(pieces.map(k=>[k,stats(rows.map(x=>x.phases[k]||0))]));
 const snapshots={};
 for(const [i,k]of ['browserUsed','browserTotal','browserLimit','nodeUsed','nodeTotal','external','rss'].entries()){
  const m=memory(rows.filter(x=>x.cep).map(x=>({a:x.cep[0][i],b:x.cep[1][i],ms:x.ms})));
  if(m)snapshots[k]=m;
 }
 snapshots.app=memory(rows.filter(x=>x.app).map(x=>x.app));
 snapshots.scriptCache=[...new Set(rows.flatMap(x=>x.cache||[]))];
 return {duration:stats(times),slow,spacing:gaps,over100:times.filter(x=>x>100).length,phases,fields,snapshots,pattern:pattern(rows)};
}
function controls(set,inner,owner){
 const known=new Map(inner.rows.map(x=>[x.id,x]));
 A(inner.restored&&!inner.expired&&!inner.fault&&known.size===inner.rows.length);
 const data=[],receiptIDs=new Set();let last=0,issued=0;
 for(const job of layout()){
  const v=set[job.key];A.deepEqual(v.job,job);A.equal(v.rows.length,job.n);
  const records=[];
  for(const [i,row]of v.rows.entries()){
   const h=known.get(row.ticket.id);A.equal(row.i,i);A.equal(!!h,job.timed);
   A(!receiptIDs.has(row.ticket.id));receiptIDs.add(row.ticket.id);
   A(row.ticket.serial>last&&row.attempts===1&&row.status.count===1&&!row.status.open&&!row.ticket.query&&!row.ticket.code);
   A(row.end>=row.request&&row.request>=row.prior&&Math.abs(row.end-row.request-row.ms)<.001);
   A.equal(row.live,job.mode==='bound'||job.mode==='pair'&&(i%4===0||i%4===3));
   A.equal(row.sig,row.live?owner.sig:null);A(row.ticket.total>=row.ticket.rust&&row.ticket.rust>=0);
   const out={i,serial:row.ticket.serial,live:row.live,request:row.request,ms:r(row.ms),rust:r(row.ticket.rust),
    ticket:r(row.ticket.total),wait:delta(row.request,row.prior),cep:[row.before,row.after]};
   if(h){
    A.equal(h.targeted,row.live);
    const q=wrap(h);
    Object.assign(out,{phases:q.parts,inside:q.ms,nativeWall:q.wall,outside:delta(out.ms,q.ms),app:q.app,cache:q.cache});
    A(out.outside>=-2,'host interval outside request clock');
   }
   records.push(out);last=row.ticket.serial;issued++;
  }
  data.push({name:job.key,timed:job.timed,targeted:block(records,true),plain:block(records,false),records});
 }
 const other=inner.rows.filter(x=>!receiptIDs.has(x.id)).map(t=>({id:t.id,target:t.targeted,ms:r(t.us.reduce((n,y)=>n+y[1],0)/1000)}));
 return {issued,instrumented:known.size-other.length,additional:other,data};
}
function local(z){
 A(z.before.idle&&z.after.idle);A.equal(z.rows.length,42);
 const records=z.rows.map(([i,micro,wall,a,b,ca,cb],j)=>{
  A.equal(i,j);A(Number.isFinite(micro)&&micro>=0);const ms=r(micro/1000);
  A(Math.abs(wall-ms)<Math.max(30,ms*.12));return {i,ms,app:{a,b,ms},cache:[ca,cb]};
 });
 return {mode:z.mode,group:block(records,null),records};
}
function verify(content,label){
 A.match(content,/^[0-9a-f]{8}$/);A.match(label,/^rgrd[a-z0-9]{2,9}$/);A(process.env.DOVE_LAB);
 const k='studio-rig/'+content+'/'+label,arch=child(current,'ae501/'+k),home=child(process.env.DOVE_LAB,'ae501/'+k);
 const folder=fs.existsSync(child(arch,'summary.json'))?arch:child(process.env.DOVE_LAB,'ae501/pending/'+k);
 const file=k=>child(folder,k+'.json'),get=k=>read(file(k));
 const s=get('summary'),plan=get('plan'),owner=get('owner'),initial=get('original'),created=get('created'),log=journal(home);
 A(s.returned&&!s.pending&&!s.failed);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(initial.sha,'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f');
 A.equal(initial.layers,'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2');
 A.equal(plan.script,hash(require.resolve('./studio-rig-read.cjs')));
 A.equal(plan.host,hash(require.resolve('./studio-rig-read-host.cjs')));
 A.equal(plan.fixture,hash(require.resolve('./legacy-chart-host.cjs')));
 A.deepEqual(plan.layout,layout());A.equal(created.tag,plan.tag);A.equal(created.content,content);
 A(!log.state().hold);const history=log.history();A.equal(history.length,2*s.events.length);
 const events={},keys=[],expect=['create','check','prepare','build','before','baseline','attach','watched','dense','paced','control','release','return',
  ...plan.modes.map((x,i)=>'local-'+i+'-'+x),'last-check','restore'];
 for(const [j,e]of s.events.entries()){
  A.equal(e.name,expect[j]);A.equal(e.k,String(j+1).padStart(3,'0')+'-'+e.name);
  A.equal(hash(file(e.k)),e.hash);const {request,reply}=get(e.k);
  const a=history[2*j],b=history[2*j+1];A(a.type==='start'&&b.type==='ack'&&a.token===b.token&&b.ok&&reply.ok);
  A.deepEqual(a.detail,request);A.equal(request.token,created.token);
  A.equal(request.epoch,j===0?initial.epoch:created.epoch);A.equal(a.op,e.name);
  events[e.name]=reply.data;keys.push(e.hash);
 }
 A.equal(keys.length,expect.length);A.equal(events.build.targetId,owner.id);A.equal(events.build.instanceUid,owner.uid);
 A.equal(events.build.sig,owner.sig);A.equal(events.build.instanceUid,events.prepare.data.job.id);
 A.deepEqual(events.create.sets,[created.ids]);A(events.attach.active);
 for(const field of ['layers','items','chars','keys','hostLayer','id','at','inPoint','outPoint','session','epoch','output','bpc'])
  A.deepEqual(events.before[field],events['last-check'][field]);
 A.equal(events.before.hostLayer,owner.id);A.equal(events.before.layers,2);
 A(events.before.idle&&events['last-check'].idle&&!s.returned.doc.timingInstalled&&!s.returned.doc.dirty);
 A.equal(events.restore.id,2);A.equal(events.restore.file,initial.main);
 A.equal(new Set([events.restore.epoch,initial.epoch,created.epoch]).size,3);
 for(const k of ['sha','count','layers','selection','resolution','dirty','content','session'])A.deepEqual(s.returned.r[k],initial[k]);
 const summary=controls(events,events.release,owner),isolated=plan.modes.map((x,i)=>local(events['local-'+i+'-'+x]));
 return {at:new Date().toISOString(),label,content,summarySHA:hash(file('summary')),keys,restored:events.release.restored,
  returned:s.returned.r.sha,clockSHA:plan.host,chars:events.before.chars,keysLength:events.before.keys,summary,isolated,
  assumptions:['The observed host interval starts inside RustHost.begin and ends inside RustHost.finish.',
   'The remaining elapsed time includes the native bridge, dispatch, parsing, serialization and CEP. It is not an isolated CEP slice.',
   'Local loops share one host call. The held case retains exactly one withViews scope for all 42 iterations.',
   'app.memoryInUse reports the application, $.memCache is a cache setting. Neither is a live ExtendScript heap counter.',
   'No process was forced to collect garbage or clear a cache.']};
}
function main([content,tag,flag,...rest]){
 A(!rest.length);const z=verify(content,tag);
 console.log(z.label,z.summary.issued,'requests, instrumented',z.summary.instrumented,'other reads',z.summary.additional.length);
 for(const q of z.summary.data)console.log(q.name,q.targeted?.duration,q.plain?.duration,'over 50ms',q.targeted?.slow.length);
 for(const q of z.isolated)console.log('host',q.mode,q.group.duration,'over 50ms',q.group.slow.length);
 if(flag){
  A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const f=child(child(current,'studio/rig',true),'read-'+flag.slice(9)+'.json');write(f,z);console.log(hash(f));
 }
}
module.exports={verify,controls,memory,wrap,block,local,pattern};
if(require.main===module)main(process.argv.slice(2));
