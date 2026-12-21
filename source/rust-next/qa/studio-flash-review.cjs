'use strict';
// Independent endpoint audit. Compare local archived monitor inputs with
// two SHA-pinned WASM engines. No application connection or pixel export.
// node qa/studio-flash-review.cjs [--archive=<8 hex>] [--record=<new identifier>]
const {A,sha}=require('./legacy-plan.cjs');
const {W,H,inputs,bytes,json,options,evidence,stats,params,match,probe,verifyInput}=require('./studio-flash-run.cjs');
const {kernel,compare,modes}=require('./studio-flash-kernel.cjs');
const hash=buf=>sha(Buffer.from(buf)),measure=(a,b)=>compare(a,b,W,H);
function concise({n,mae,max,p99,gt8,over,under}){return {n,mae,max,p99,gt8,over,under};}
function metricsFor(r,t){
 const g=t.trace,z=g.decoded.at(-1),up=g.ups.at(-1).t,start=g.starts[0].t,v=g.inputs,first=v[0];
 const trace=state=>state.tx.filter(e=>!r.init.tx.some(i=>i.id===e.id));
 A.deepEqual(trace(t.held),[]);const tx=trace(t.finalState);A.deepEqual(tx.map(e=>e.action),['update','previewPeak']);
 A.equal(tx[1].seq,tx[0].seq+1);
 for(const e of tx){
  A(e.id&&e.uid===r.init.s.bound.uid&&e.rev===z.rev&&e.frame===155&&!e.code&&!e.query);
  A(e.hostMs.length&&e.hostMs.at(-1)[0]==='reply');
  A(e.rustMs>=0&&e.totalMs>=e.rustMs);let prev=0;
  for(const [name,cumulative] of e.hostMs){A(name&&cumulative>=prev);prev=cumulative;}
 }
 const [a,b]=tx;
 const d={startInput:first.t-start,startVisible:first.first-start,startNext:first.paint-start,gesture:up-start,
   lastInputToRelease:up-v.at(-1).t,update:a.totalMs,preview:b.totalMs,issueUpdate:a.rustMs,issuePreview:b.rustMs,
   hostUpdate:a.hostMs.at(-1)[1],hostPreview:b.hostMs.at(-1)[1],
   unassigned:z.t-up-a.totalMs-b.totalMs,load:z.t-up,loadToRaf:z.rAF-z.t,confirmed:z.rAF-up};
 A(d.unassigned>=0);
 for(const [i,[key,end]]of a.hostMs.entries())d['update_'+key]=end-(i?a.hostMs[i-1][1]:0);
 return d;
}
function timeline(req,t,pending,audit){
 const g=t.trace,i=g.inputs,st=req.init.s,b=st.bound;
 A.deepEqual(i,pending.inputs);A.deepEqual(pending.ups,[]);A.deepEqual(pending.decoded,[]);
 A.equal(g.starts.length,1);A.equal(g.ups.length,1);A.equal(g.decoded.length,1);
 A(g.starts[0].trusted&&g.starts[0].type==='mousedown'&&g.ups[0].trusted&&g.ups[0].type==='mouseup');
 A.equal(g.changes.length,1);A(g.changes[0].trusted);match(g.changes[0].v,t.held.value);
 A(req.init.monitor.ready&&!req.init.monitor.visible&&t.held.monitor.visible&&!t.finalState.monitor.visible);
 A(!t.finalState.err&&!t.finalState.s.uncertain&&t.finalState.visible&&t.held.s.editing);
 A(st.projectKey&&st.session&&st.compId===b.compId&&b.uid&&b.targetId&&b.engine==='live'&&b.picture==='stills'&&
    b.active&&b.scope.mode==='full'&&b.dataState==='none'&&!b.roto);
 A.equal(req.original.live.id,b.targetId);A.equal(req.original.live.uid,b.uid);A.equal(b.sig,t.held.s.bound.sig);
 for(const s of [t.held.s,t.finalState.s]){
  for(const k of ['session','compId','projectKey','displayProfile','frame'])A.deepEqual(s[k],st[k]);
  for(const k of ['targetId','uid','compId','window'])A.deepEqual(s.bound[k],b[k]);
  A.equal(s.revision,i.at(-1).rev);
 }
 A.equal(i.length,audit.rendered);A.equal(audit.trusted,i.filter(x=>x.trusted).length);
 for(const [k,j]of i.entries()){
  A(j.first>=j.t&&j.t>=(k?i[k-1].t:g.starts[0].t)&&j.paint>=j.first&&j.paint<g.ups[0].t);
  A(!j.superseded&&j.attempts>0&&j.visible&&j.same&&j.held);
  A(j.rect[2]>0&&j.rect[3]>0&&j.rect.every((x,n)=>Math.abs(x-j.grid[n])<1.2));
  A.deepEqual(j.shape,[W,H]);
  if(!j.trusted){A.match(j.stack,/move [^\r\n]*studio-input\.js/);match(j.v,req.init.value);}
 }
 A.equal(i.at(-1).v,t.held.value);match(t.held.value,t.finalState.value);
 const z=g.decoded[0],v=t.after.live.params[req.key];
 A(z.visible&&g.ups[0].t<z.t&&z.rAF>=z.t&&z.rev===i.at(-1).rev&&z.w===W&&z.h===H);
 match(z.v,v);match(v,audit.to);match(v,t.held.value);
 const t0=metricsFor(req,t);
 for(const [a,b]of [['update','host'],['load','decode'],['confirmed','confirmed'],['startVisible','startToFirst']])A.equal(t0[a],audit[b]);
 const gap=i.slice(1).map((x,j)=>[x.first-i[j].first,x.t-i[j].t,i[j].v,x.v]);
 const first=i.map(x=>x.first-x.t),next=i.map(x=>x.paint-x.t),attempts=i.map(x=>x.attempts);
 return {n:i.length,distinct:new Set(i.map(x=>x.v)).size,untrusted:i.filter(x=>!x.trusted).length,
  first:stats(first),next:stats(next),attempts:stats(attempts),gaps:stats(gap.map(x=>x[0])),
  inputGaps:stats(gap.map(x=>x[1])),largest:gap.sort((a,b)=>b[0]-a[0]).slice(0,4),timing:t0};
}
function variant(engines,sample,probes){
 const models=modes.map(k=>kernel(W,H,sample.seed,sample.raw.rgba,sample.baseline.rgba,k));
 const first=modes.indexOf('repeat'),last=modes.indexOf('wide');
 return function evaluate(v,ref,held,extra=false){
  const old=engines[0].draw(v),candidate=engines[1].draw(v);
  if(!old||!candidate){
   A.equal(old,null);A.equal(candidate,null);A(!held);for(const fn of models)A.equal(fn(...v),null);
   return {accepted:false};
  }
  if(held)A(old.equals(held),'replay bytes differ from archived monitor');
  const values=models.map(fn=>fn(...v));
  A(old.equals(values[first]),'reference arithmetic mismatch');A(candidate.equals(values[last]),'padded arithmetic mismatch');
  const results=values.map(b=>measure(ref,b));
  probes.count++;probes.channels+=W*H*3;
  const original=results[first],proposed=results[last];
  A(proposed.max<=original.max&&proposed.mae<=original.mae,'regression on the pinned sample');
  const data={accepted:true,original:extra?original:concise(original),candidate:extra?proposed:concise(proposed),
   alternatives:Object.fromEntries(results.map((z,i)=>[modes[i],concise(z)]))};
  if(extra){data.truth=hash(ref);data.oldHash=hash(old);data.newHash=hash(candidate);}
  return data;
 };
}

function reduce(records){
 const all=records.filter(r=>r.accepted),reference=all.map(z=>z.original),current=all.map(z=>z.candidate);
 const group=list=>({mae:stats(list.map(x=>x.mae)),max:Math.max(...list.map(x=>x.max)),highestP99:Math.max(...list.map(x=>x.p99)),over8:list.reduce((n,x)=>n+x.gt8,0)});
 return {tested:records.length,accepted:all.length,rejected:records.filter(x=>!x.accepted).map(x=>x.key),
  old:group(reference),candidate:group(current),reduced:all.filter(x=>x.original.mae>x.candidate.mae).length};
}
function sweep(ctx,tag,probes){
 const s=ctx.seed(tag),engines=[0,1].map(i=>probe(ctx,s,i));
 for(const e of engines)e.attach();
 const evaluate=variant(engines,s,probes),records=[];
 for(const o of s.full.observed){
  A.match(o.g,/^(master|flash|bloom)-\d{3}$/);A.equal(o.uid,s.initial.init.live.uid);
  A.deepEqual(o.host,o.values);A.deepEqual(o.values.slice(0,3),params(s.seed,o.key,o.n));
  A.equal(o.values[3],s.seed.highlightSafe);
  A.deepEqual(o.events.map(t=>t.action),['update','previewPeak']);
  A.equal(o.view.w,W);A.equal(o.view.h,H);
  const ref=ctx.pic(s.dir,o.g,o.view.sha).rgba;
  records.push({key:o.g,param:o.key,value:o.n,truth:o.view.sha,...evaluate(o.values.slice(0,3),ref,null)});
 }
 for(const e of engines)e.close();
 const groups=Object.fromEntries(['master','flash','bloom'].map(k=>[k,reduce(records.filter(v=>v.param===k))]));
 const overall=reduce(records);A.equal(overall.tested,tag==='add1'?73:72);A.equal(overall.accepted,tag==='add1'?73:61);
 return {groups,overall,records};
}
function series(ctx,sample,probes){
 const engines=[0,1].map(i=>probe(ctx,sample,i)),evaluate=variant(engines,sample,probes);
 const endpoint=ctx.audit.samples,records=[],first=[],next=[];
 A.deepEqual(endpoint.map(r=>r.key),['f17a','f17b','f17c','f17d',...Array.from({length:20},(_,i)=>'f17q'+String(i+1).padStart(2,'0'))]);
 for(const row of endpoint){
  const k=row.key,{r,t,seq}=verifyInput(ctx,sample,k),z=timeline(r,t,json(ctx.live,k+'/pending'),row);
  A.deepEqual(t.held,json(ctx.live,k+'/held'));A.equal(t.trace.inputs.length,json(ctx.live,k+'/complete').metrics.visible);
  const hashes=Object.fromEntries(['request','pending','held','complete','trace','release-intent'].map(f=>[f,sha(bytes(ctx.live,k+'/'+f+'.json'))]));
  const held=ctx.pic(ctx.live,k+'/held',row.pair.held).rgba,truth=ctx.pic(ctx.live,k+'/final',row.pair.confirmed).rgba;
  for(const e of engines)e.attach();
  const seen=new Map();
  for(const request of seq){
   const v=engines.map(e=>hash(e.draw(request))),key=request.join('/');
   if(seen.has(key))A.deepEqual(v,seen.get(key),'identical settings drifted during drag');
   else seen.set(key,v);
  }
  const data=evaluate(seq.at(-1),truth,held,true);
  A.equal(data.original.mae,row.pair.pixelRgbMae);A.equal(data.original.max,row.pair.max);
  A.equal(data.original.p99,row.pair.p99);A.equal(data.original.gt8/data.original.n,row.pair.fracOver8);
  A.equal(row.pair.alphaMismatch,0);A.equal(seq.length,z.n);A.equal(z.distinct,seen.size);
  if(k==='f17d'){
   A.equal(seq.length,973);A.deepEqual(seq[0],seq.at(-1));A.equal(z.distinct,86);
   A.equal(data.original.bands[0].gt8,852);A.equal(data.original.bands[1].gt8,2);
   A.equal(data.original.gt8,854);A.equal(data.original.under,0);A.equal(data.original.max,17);
   A.equal(data.candidate.gt8,0);A.equal(data.candidate.max,2);
   const near=sample.full.observed.find(x=>x.g==='master-090'),prior=ctx.pic(sample.dir,near.g,near.view.sha);
   data.at90=concise(measure(truth,prior.rgba));A.equal(data.at90.max,1);
  }
  if(k.startsWith('f17q')){
   A.equal(r.kind,'quick');A.equal(r.key,'master');A.equal(seq.length,11);
   A.equal(r.init.value,100);match(row.to,4.979);
   for(const i of t.trace.inputs){A(i.trusted);first.push(i.first-i.t);next.push(i.paint-i.t);}
  }
  records.push({key:k,kind:r.kind,from:r.init.value,field:r.key,to:t.held.value,trace:z,hashes,...data});
  for(const e of engines)e.close();
 }
 const quick=records.filter(z=>z.kind==='quick'),q=quick.map(z=>z.trace.timing);
 const d=Object.fromEntries(Object.keys(q[0]).map(k=>[k,stats(q.map(z=>z[k]))]));
 A.equal(q.length,20);A.equal(first.length,220);
 for(const [x,y]of [['update','host'],['confirmed','confirmed'],['startVisible','startToFirst'],['load','decode']]){
  const pinned=ctx.audit.summary[y];for(const k of ['min','max','p50','p95'])A.equal(d[x][k],pinned[k]);
 }
 return {records,quick:{stats:d,repeatedConfirmed:new Set(quick.map(v=>v.truth)).size,first:stats(first),next:stats(next)},
  events:records.reduce((n,x)=>n+x.trace.n,0),overall:reduce(records),distinctTruth:new Set(records.map(x=>x.truth)).size,
  note:'Only held endpoint PNGs have AE truth. Other recorded inputs were checked for sequence, timing and deterministic same-value replay; they have no recorded intermediate pixel truth.'};
}
function review(ctx){
 const at=new Date().toISOString(),probes={count:0,channels:0};
 const live=series(ctx,ctx.seed('add1'),probes),add=sweep(ctx,'add1',probes),screen=sweep(ctx,'screen1',probes);
 A.equal(probes.count,158);A.equal(live.events,1355);A.equal(live.quick.repeatedConfirmed,1);
 A.equal(live.distinctTruth,4);A.equal(add.overall.candidate.over8+screen.overall.candidate.over8+live.overall.candidate.over8,0);
 return {at,metadata:ctx.meta,probes,live,add,screen,caveats:[
  '24 completed records. fast01 interrupted before an independent endpoint was saved. The 20 quick confirmations share a single image.',
  'The older 9676d4c6 inputs are used only in memory. Frame, project source seal, monitor settings, profile and all initial parameters match the 24 newer recordings. The old pinned engine reproduces every newer held endpoint byte for byte.',
  'Unassigned release time includes queueing, display-file readiness, checks and image loading; a separate timer is required to break it down.',
  'All endpoint pairs use the same vertical footage, 8 bpc, no colour transform. No interpolation to another frame, comp, profile, platform or full-resolution preview.'
 ]};
}
function cli(argv){
 const {archive,record}=options(argv),z=review(inputs(archive));
 for(const item of z.live.records.slice(0,4))console.log(item.key,item.trace.n,item.original.max,item.candidate.max,item.original.mae,item.candidate.mae);
 for(const [key,v]of Object.entries({live:z.live,add:z.add,screen:z.screen})){
  const g=v.overall;console.log(key,g.accepted,g.tested,'old',g.old.max,g.old.over8,'new',g.candidate.max,g.candidate.over8,'lower mae',g.reduced);
 }
 console.log('inputs',z.live.events,'distinct live outputs',z.live.distinctTruth,'accepted comparisons',z.probes.count);
 evidence('review',record,z);
}
module.exports={metricsFor,timeline,variant,reduce,review};
if(require.main===module)cli(process.argv.slice(2));
