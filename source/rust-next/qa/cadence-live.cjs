'use strict';
const C=require('./controls.cjs'),cases=require('./cadence-cases.cjs');
const {id,fs,cfg,out,path:p,assert:a,main,probe,signature,ready,literal,js,focus,until,wait}=C;
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex'),stamp=()=>new Date().toISOString();
const [label,how='status',kind='clock',idx='0',depth='0']=process.argv.slice(3);
const only='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
a.equal(id,'ae501');a.equal(cfg.run,id);a.match(cfg.content,/^[0-9a-f]{8}$/);
a.match(label,/^[a-z][a-z0-9-]{1,12}$/);
a.equal(cfg.proof,p.join(out,'pending'));a.equal(cfg.fixture,p.join(out,'fixture.aep'));
a.equal(p.basename(cfg.extension),'DoveRustLab_ae501');
const specs=String(idx).split(',').map(i=>cases.plan(kind,+i,+depth)),prefix='Dove cadence '+id+' '+cfg.content+' '+label+' ';
a.equal(new Set(specs.map(s=>s.idx)).size,specs.length);
const root=p.join(cfg.proof,'cadence',cfg.content,label);
for(let x=out;x.length<=root.length;){
 if(fs.existsSync(x)){let q=fs.lstatSync(x);a.ok(q.isDirectory()&&!q.isSymbolicLink());}
 if(x===root)break;x=p.join(x,p.relative(x,root).split(p.sep)[0]);
}
const save=(k,d)=>{a.match(k,/^[a-z0-9-]+$/);fs.writeFileSync(p.join(root,k+'.json'),JSON.stringify(d,null,1),{flag:'wx'});};
function room(){
 const s=fs.statfsSync(out),free=Math.floor(s.bavail*s.bsize/1048576);a(free>9480,'C: reserve reached');
 a.ok(!fs.existsSync(p.join(root,'pause.txt')),'deliberate pause requested');return free;
}
const body='if(g.DoveContent!=='+literal(cfg.content)+'||!g.DoveRustHost||c.numLayers!==47||c.id!==2||p.renderQueue.rendering||app.disableRendering||app.version!=="27.0x78")throw Error("guard");';
const base=()=>probe(body+'return {epoch:g.DoveRustHost.epoch(),id:p.activeItem.id,n:p.numItems,note:p.activeItem.comment,dirty:p.dirty,bits:p.bitsPerChannel};',{quiet:true});
const idle=()=>until('DovePanelInfo().connected&&!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()&&!DoveRust.details().pending',18000);
const show=q=>js('('+q.toString()+')()');
const code=(fn,params,args)=>'return ('+fn.toString()+')('+params+','+args.map(literal).join(',')+');';
const ledger={id,content:cfg.content,label,kind,stamp:stamp(),checks:[],flags:[],scenes:[],writes:0},summary=ledger.scenes;
let seq=0,epoch,s,info,count,prior,scene;
const panel=()=>js('({s:DoveStudioState(),d:DoveRust.details().sha,tag:DoveRust.details().content,p:DoveRust.details().pending,q:DoveTransport.unsettled().length,no:DoveTransport.observationPending()})');
async function dispatch(verb,payload){
 const a=window.DoveTransport,d=()=>window.DoveRust.details(),u=window.DoveStudioState(),start=performance.now();
 while(a.observationPending()||d().pending){
   if(performance.now()-start>6000)return {ok:false,blocked:true};
   await new Promise(y=>setTimeout(y,19));
 }
 const latest=DoveStudioState();
 if(latest.compId!==u.compId||latest.projectKey!==u.projectKey||latest.frame!==u.frame||latest.busy||latest.locked||latest.editing||latest.uncertain)return {ok:false,blocked:true};
 if(u.compId!==payload.compId||u.busy||u.uncertain||u.locked||u.editing||a.unsettled().length||d().pending||a.observationPending())return {ok:false,blocked:true};
 const startSeq=Math.max(0,...d().timings.map(t=>t.seq||0));
 let result,err=null;
 try{result=await a.request(verb,payload,125000,'cadence',true);}
 catch(e){err={code:e.code,message:e.message,unknown:!!(e.unknownOutcome||e.partialMutation||/TIMEOUT|TRANSPORT|OUTCOME|NATIVE/.test(e.code||''))};}
 const observed=performance.now()-start;
 if(!err||err.code!=='RUST_PLAN'){
   for(let i=0;i<300&&d().pending;i++)await new Promise(y=>setTimeout(y,13));
 }
 const tickets=d().timings.filter(t=>t.seq>startSeq&&t.action===verb);
 return {ok:!err,err,result,observed,tickets,pending:a.unsettled().length,computing:d().pending};
}
// Each operation records its immutable intent before executing. There are
// no retransmissions even if a readback or the verification itself fails.
async function issue(key,op,request,fn){
 await idle();const space=room();let b=await panel();
 for(let i=0;i<12&&(b.p||b.no);i++){await wait(49);await idle();b=await panel();}
 a.equal(b.s.projectKey,epoch);a.equal(b.tag,cfg.content);a.equal(b.s.compId,prior.id);a(!b.q&&!b.s.bound&&!b.p&&!b.no);
 const file=String(++seq).padStart(4,'0')+'-'+key+'-'+op;save(file+'-intent',{at:stamp(),space,prior,request});
 const t=performance.now(),reply=await fn(),ms=performance.now()-t;
 save(file+'-reply',{at:stamp(),ms,reply});return {file,ms,reply};
}
function guard(q){return body+'if(g.DoveRustHost.epoch()!=='+literal(epoch)+')throw Error("changed epoch");'+q;}
const read=(op,t={},arg={})=>probe(guard(code(cases.inspect,'p,g',[s,info,count,op,t,arg])),{quiet:true});
async function rpc(key,verb,request){
 const ev=await issue(key,verb,request,()=>js('('+dispatch.toString()+')('+literal(verb)+','+literal(request)+')'));
 const q=ev.reply;a.ok(!q.blocked,'panel busy before '+verb+' '+ev.file);a.equal(q.pending,0);a.equal(q.computing,0);a.ok(!q.err?.unknown,'unknown '+ev.file);
 if(!q.err||q.err.code!=='RUST_PLAN'){
  a.equal(q.tickets.length,1);a(!q.tickets[0].query);a.equal(q.tickets[0].action,verb);if(q.ok)a.ok(!q.tickets[0].code);
 }
 if(q.ok)ledger.writes++;
 return ev;
}
function verify(q,why,data){if(!q)ledger.flags.push({scene:s.name,why,data});}
function aimAt(z,f){a.equal(z.epoch,epoch);a(Math.abs(z.at-f)<0.0005,'clock moved');}
async function picture(key,t,f){
 const name=key+'-frame-'+f+'.png',file=p.join(root,name);a(!fs.existsSync(file));
 const ev=await issue(key,'png-'+f,{f,name},()=>read('png',t,{f,name,path:file.replace(/\\/g,'/')}));
 const until=Date.now()+95000;
 while(Date.now()<until){
  if(fs.existsSync(file)){
   let b;
   try {b=fs.readFileSync(file);}catch(e){if(!['EBUSY','EACCES','EPERM'].includes(e.code))throw e;}
   if(b&&b.length>66&&b.toString('hex',b.length-8)==='49454e44ae426082'){
    a.equal(b.readUInt32BE(16),s.width);a.equal(b.readUInt32BE(20),s.height);
    return {file:name,disk:b.length,sha:sha(b),depth:b[24],f,sourceX:ev.reply.sourceX,callerMs:ev.ms,t:stamp()};
   }
  }
  await wait(41);
 }
 throw Error('PNG pending '+file);
}
function summarize(time){
 const x=time.slice().sort((a,b)=>a-b),n=x.length;
 return {n,min:x[0],median:(x[Math.floor((n-1)/2)]+x[Math.floor(n/2)])/2,p95:n>=20?x[Math.ceil(.95*n)-1]:null,p99:n>=100?x[Math.ceil(.99*n)-1]:null,max:x.at(-1)};
}
async function observations(owner,n=20){
 // The idle panel's own selected timer is left enabled. All explicit requests
 // wait for observation tickets and run through the normal Rust transport.
 const measured=await js('('+String(async function(num,owner){
  const data=[],slp=ms=>new Promise(y=>setTimeout(y,ms)),tr=window.DoveTransport,d=()=>DoveRust.details(),s=DoveStudioState();
  for(let i=0;i<num*2;i++){
    const t=Date.now();
    while(tr.observationPending()||d().pending){
      if(Date.now()-t>7500)throw Error('still reading');await slp(18);
    }
    const b=DoveStudioState();
    if(b.busy||b.uncertain||b.locked||b.editing||b.compId!==s.compId||b.projectKey!==s.projectKey||tr.unsettled().length)throw Error('changed during read');
    const live=(i%4===0||i%4===3),q=live?{targetId:owner.id}:{},t0=performance.now();
    let v,denied=0;
    for(;;){
     try{v=await tr.request('selected',q,3000,'cadence',true);break;}
     catch(e){
       // A periodic read can win during authorization. Only a BUSY at
       // admission, before dispatch, permits a new read.
       if(e.code!=='BUSY'||e.unknownOutcome||!String(e.stack).includes('at observation (')||++denied>3)throw e;
       await slp(40);
       while(tr.observationPending()||d().pending){if(Date.now()-t>7500)throw Error('receipt pending');await slp(20);}
       const now=DoveStudioState();
       if(now.busy||now.editing||now.locked||now.uncertain||now.projectKey!==s.projectKey||now.compId!==s.compId||now.frame!==s.frame||tr.unsettled().length)throw e;
     }
    }
    const t1=performance.now();
    if((live&&v.sig!==owner.sig)||(!live&&v.sig!==null)||v.doveId!==null||v.compId!==s.compId||v.frame!==s.frame||v.projectKey!==s.projectKey)throw Error('observation changed');
    data.push({i,live,denied,ms:t1-t0,sig:v.sig,serial:d().timings.slice(-1)[0]?.seq});
    await slp(45);
  }
  return {data,s,job:d().content};
 })+')('+n+','+literal(owner)+')');
 a.equal(measured.job,cfg.content);a.equal(measured.s.projectKey,epoch);
 a.equal(measured.data.length,n*2);
 const g=w=>summarize(measured.data.filter(x=>x.live===w).map(x=>x.ms));
 return {count,layer:owner.id,bound:g(true),plain:g(false),raw:measured,desc:'selected only, explicit transport reads. Latency includes normal Rust authorization plus AE callback, excludes screen presentation.'};
}
async function trial(t){
 const key=s.name+'-'+t.key;
 const before=(await issue(key,'aim',t,()=>read('aim',t))).reply;
 aimAt(before,t.f);
 await focus();await until('DoveStudioState().compId==='+info.id+'&&DoveStudioState().frame==='+t.f,15000);
 const ui=await panel();a.equal(ui.s.selection,'');a.equal(ui.s.frameCount,s.frames);a.equal(ui.s.compId,info.id);
 const spec={compId:info.id,atCti:true,picture:'stills',directLight:true,stack:true,scope:'full',pair:false,
  preset:{id:'flash',name:'闪白'},params:{flash:55,highlightSafe:0,bloom:0,shakeOn:0},frames:t.frames,retainMode:true,
  expect:{time:t.f*info.dt,dt:info.dt,projectKey:epoch,selection:ui.s.selection,doveId:null}};
 const ev=await rpc(key,'prepare',spec),v=ev.reply;
 const check={name:key,count,expected:t,prep:ev.file,prepMs:v.observed};
 if(!v.ok){
  const ref=await read('inventory',t);aimAt(ref,t.f);a.equal(ref.items,before.items);a.equal(ref.n,before.n);
  check.rejected=v.err;verify(t.reject,'unexpected rejection',check);
  if(t.reject){
   verify(t.frames===3?['RUST_PLAN','TIMING_INVALID'].includes(v.err.code)&&/4/.test(v.err.message):
     ['NO_CUT','NO_FRAMES','TOO_SHORT','TIMING_INVALID','RUST_PLAN'].includes(v.err.code),'rejection reason',check);
  }
  ledger.checks.push(check);save(key+'-check',check);
  a.ok(t.reject,'unexpected error '+v.err.message);
  return;
 }
 const d=v.result.data;
 a(!v.result.done&&d?.job?.directLight&&d.job.id,'single-light mode required');
 check.job=d.job.id;check.captured=d.job.frames;check.source=d.bId;
 const b=await rpc(key,'build',{compId:info.id,job:d.job.id,params:spec.params,preset:spec.preset});
 a.ok(b.reply.ok,b.reply.err?.message);const live=b.reply.result;
 a.ok(live.instanceUid&&live.targetId&&live.params&&live.sig&&live.compId===info.id);
 count++;
 check.count=count;check.build=b.file;check.buildMs=b.reply.observed;
 const owner={id:live.targetId,uid:live.instanceUid,sig:live.sig};
 a(!scene.owned.some(l=>l.uid===owner.uid||l.id===owner.id));scene.owned.push(owner);
 await idle();
 const state=await read('layer',t,owner);
 aimAt(state,t.f);check.layer=state.layer;check.items=state.items;
 const z=state.layer,eps=(x,y)=>Math.abs(x-y)<1e-4;
 verify(!t.reject,'accepted impossible request',{target:t,layer:owner});
 verify(z.frames===t.frames&&z.flash===55&&z.master===100&&eps(z.anchor,t.f)&&eps(z.cut,t.f)&&live.cue.peak===t.f,'intent drift',{key,cue:live.cue});
 verify(eps(z.span[0],t.first)&&eps(z.span[1],t.last)&&eps(z.edges[0],t.first+1)&&eps(z.edges[1],t.last),'window edges',key);
 const m=z.mkeys;
 verify(m.every((q,i)=>!i||q[0]>m[i-1][0])&&m.filter(q=>eps(q[0],t.f)).length===1,'missing or overwritten master key',key);
 const best=z.data.reduce((x,y)=>x[3]>y[3]?x:y);
 const second=z.data.filter(q=>q[0]!==t.f).reduce((x,y)=>Math.max(x,y[3]),-1);
 check.max=best;check.next=second;
 verify(best[0]===t.f&&best[3]>second&&Math.abs(best[1]-.5)<.0001&&Math.abs(best[3]-41.25)<.001&&t.f>t.first&&t.f<t.last,'flash peak or plateau',{key,best,second});
 verify(z.data[0][3]<.001&&z.data.at(-1)[3]<.001,'neutral ends',key);
 ledger.checks.push(check);save(key+'-check',check);
 if(t.checkPixels||t.reject){
   const views=[];
   for(const f of new Set(t.renderWindow?Array.from({length:t.frames},(_,i)=>t.first+i):[t.first,Math.max(0,t.f-1),t.f,Math.min(s.frames-1,t.f+1),t.last]))views.push(await picture(key,t,f));
   save(key+'-frames',views);check.pixels=views;
 }
 if((kind==='load'&&[1,10,30].includes(count))||kind==='fast'){
   await idle();const r=await observations(owner);save(key+'-selected',r);
   scene.selected.push({count,bound:r.bound,plain:r.plain,key});
 }
}
async function make(spec){
 s=spec;const comment=prefix+s.name,tag='Test '+s.name;
 const h=await issue(s.name,'create',{s,comment,epoch},()=>probe(guard(code(cases.create,'p,c',[prefix,prior,s,tag,comment])),{quiet:true}));
 info=h.reply;count=0;
 a.equal(info.active,info.id);a.equal(info.layers,1);a.equal(info.note,comment);
 a.equal(info.frames,s.frames);a.equal(info.bpc,s.bpc);a.equal(info.origin,s.origin);a.equal(info.h,s.height);a.equal(info.w,s.width);
 a(Math.abs(info.rate-s.rate)<0.005);a(Math.abs(info.rate*info.dt-1)<.00001);
 prior={id:info.id,n:info.n,note:comment};scene={s,info,owned:[],selected:[]};summary.push(scene);
 await focus();await until('DoveStudioState().compId==='+info.id+'&&!DoveStudioState().bound',18000);
 return finish(0);
}
async function finish(n){
 for(const t of s.tests.slice(n))await trial(t);
 await idle();scene.final=await read('summary');
 a.equal(scene.final.layers.length,count);a.equal(scene.final.epoch,epoch);
 a.deepEqual(scene.final.layers.map(l=>l.slice(0,2)),scene.owned.map(l=>[l.id,l.uid]).reverse());
 prior.n=scene.final.items;scene.finished=stamp();save(s.name+'-closed',scene);
 console.log('cadence',s.name,info.id,info.rate,info.frames,'instances',count,'flags',ledger.flags.length);
}
function files(){
 if(!fs.existsSync(root))return {label,content:cfg.content,exists:false};
 const all=fs.readdirSync(root),ext='-intent.json';
 return {label,content:cfg.content,files:all.length,final:all.includes('report.json'),unfinished:all.filter(f=>f.endsWith(ext)&&!all.includes(f.slice(0,-ext.length)+'-reply.json')),last:all.filter(f=>/^\d{4}-/.test(f)).sort().slice(-5)};
}
async function resume10(b,pan){
 // Resuming one explicit read. Never repeat a write, screenshot or build.
 a.equal(label,'ld08');a.equal(cfg.content,'41db1d86');a.equal(kind,'load');a.equal(idx,'0,1,2');a.equal(depth,'0');
 const x=files();a(!x.final);a.equal(x.unfinished.length,0);a.equal(x.last.at(-1),'0041-load-0-8-10-f192-png-197-reply.json');
 const interrupted=JSON.parse(fs.readFileSync(p.join(root,'interrupted.json')));
 a.match(interrupted.error,/at observation \(/);const q=interrupted.ledger;
 a.equal(q.scenes.length,1);a.equal(q.checks.length,10);a.equal(q.flags.length,0);a.equal(q.writes,20);
 a.deepEqual(q.initial.specs,JSON.parse(JSON.stringify(specs)));a.equal(q.initial.engine,pan.d);
 a.equal(b.epoch,q.initial.epoch);a(b.dirty&&!pan.s.bound&&!pan.s.beat&&!pan.s.silk);a.equal(b.id,15784);a.equal(b.n,149);
 a.equal(b.id,pan.s.compId);a.equal(pan.s.frame,192);
 a.equal(await signature(),q.initial.source);a.equal(b.bits,8);
 epoch=b.epoch;scene=q.scenes[0];s=scene.s;info=scene.info;count=10;seq=41;
 a.equal(info.note,b.note);a.equal(b.note,prefix+s.name);a.equal(info.id,b.id);a.equal(scene.owned.length,count);
 const now=await read('summary');a.equal(now.epoch,epoch);a.equal(now.items,b.n);
 a.deepEqual(now.layers.map(l=>l.slice(0,2)),scene.owned.map(l=>[l.id,l.uid]).reverse());
 prior=b;summary.push(scene);q.scenes=summary;Object.assign(ledger,q);
 const owner=scene.owned.at(-1),last=q.checks.at(-1);
 const recheck=await read('layer',last.expected,owner);a.deepEqual(recheck.layer,last.layer);
 save('verified10',{at:stamp(),x,b,now,from:interrupted.stamp});room();
 try{
   const obs=await observations(owner);save(last.name+'-selected',obs);
   scene.selected.push({count,bound:obs.bound,plain:obs.plain,key:last.name});
   ledger.resumedAt=stamp();await finish(10);
   for(const spec of specs.slice(1))await make(spec);
   const end=await base();a.equal(end.epoch,epoch);a.equal(end.id,info.id);a.equal(end.n,prior.n);
   a.equal(await signature(),q.initial.source);a.equal(sha(fs.readFileSync(cfg.fixture)),only);
   ledger.end=end;ledger.finish=stamp();save('report',ledger);
   console.log('verified checks',ledger.checks.length,'flags',ledger.flags.length,'branch',label,end.id,only,'save');
 }catch(e){save('interrupted2',{stamp:stamp(),error:e.message,stack:e.stack,files:files(),ledger});throw e;}
}
async function resume33(b,pan){
 // Resuming one explicit read. Never repeat a write, screenshot or build.
 a.equal(label,'ld08');a.equal(cfg.content,'41db1d86');a.equal(kind,'load');a.equal(idx,'0,1,2');a.equal(depth,'0');
 const x=files();a(!x.final);a.equal(x.unfinished.length,0);a.equal(x.last.at(-1),'0121-load-1-8-03-f52-build-reply.json');
 const interrupted=JSON.parse(fs.readFileSync(p.join(root,'interrupted2.json')));
 a.match(interrupted.error,/a\(!b.q/);const q=interrupted.ledger;
 a.equal(q.scenes.length,2);a.equal(q.checks.length,33);a.equal(q.flags.length,0);a.equal(q.writes,66);
 a.deepEqual(q.initial.specs,JSON.parse(JSON.stringify(specs)));a.equal(q.initial.engine,pan.d);
 a.equal(b.epoch,q.initial.epoch);a(b.dirty&&!pan.s.bound&&!pan.s.beat&&!pan.s.silk);a.equal(b.id,16473);a.equal(b.n,291);
 a.equal(b.id,pan.s.compId);a.equal(pan.s.frame,52);
 a.equal(await signature(),q.initial.source);a.equal(b.bits,8);
 epoch=b.epoch;scene=q.scenes[1];s=scene.s;info=scene.info;count=3;seq=121;
 a.equal(info.note,b.note);a.equal(b.note,prefix+s.name);a.equal(info.id,b.id);a.equal(scene.owned.length,count);
 const now=await read('summary');a.equal(now.epoch,epoch);a.equal(now.items,b.n);
 a.deepEqual(now.layers.map(l=>l.slice(0,2)),scene.owned.map(l=>[l.id,l.uid]).reverse());
 prior=b;summary.push(...q.scenes);q.scenes=summary;Object.assign(ledger,q);
 const owner=scene.owned.at(-1),last=q.checks.at(-1);
 const recheck=await read('layer',last.expected,owner);a.deepEqual(recheck.layer,last.layer);
 save('verified33',{at:stamp(),x,b,now,from:interrupted.stamp});room();
 try{
   ledger.resumedAgain=stamp();await finish(3);
   for(const spec of specs.slice(2))await make(spec);
   const end=await base();a.equal(end.epoch,epoch);a.equal(end.id,info.id);a.equal(end.n,prior.n);
   a.equal(await signature(),q.initial.source);a.equal(sha(fs.readFileSync(cfg.fixture)),only);
   ledger.end=end;ledger.finish=stamp();save('report',ledger);
   console.log('verified checks',ledger.checks.length,'flags',ledger.flags.length,'branch',label,end.id,only,'save');
 }catch(e){save('interrupted3',{stamp:stamp(),error:e.message,stack:e.stack,files:files(),ledger});throw e;}
}
if(how==='status')console.log(files());
else main(async()=>{
 a.ok(how==='run'||how==='peek'||how==='resume10'||how==='resume33');await idle();a.equal(sha(fs.readFileSync(cfg.fixture)),only);
 const b=await base(),pan=await panel();a.equal(b.epoch,pan.s.projectKey);a.equal(pan.tag,cfg.content);
 if(how==='peek'){console.log({files:files(),b,panel:pan.s.compId,uid:pan.s.bound?.uid,pending:pan.p,outstanding:pan.q});return;}
 if(how==='resume33')return resume33(b,pan);
 if(how==='resume10')return resume10(b,pan);
 a(!b.dirty);a.equal(b.id,2);a.equal(b.n,85);a.equal(b.bits,8);a.equal(pan.s.compId,2);a(!pan.s.bound&&!pan.s.beat&&!pan.s.silk);
 epoch=b.epoch;prior=b;
 const r=await ready(),source=await signature();a.equal(r.layers,47);a.equal(r.instances.length,0);
 ledger.initial={r,source,epoch,b,home:only,engine:pan.d,specs};room();
 fs.mkdirSync(p.dirname(root),{recursive:true});fs.mkdirSync(root);save('request',ledger.initial);
 try{
  for(const x of specs)await make(x);
  const end=await base();a.equal(end.epoch,epoch);a.equal(end.id,info.id);a.equal(end.n,prior.n);
  a.equal(await signature(),source);a.equal(sha(fs.readFileSync(cfg.fixture)),only);
  ledger.end=end;ledger.finish=stamp();save('report',ledger);
  console.log('verified checks',ledger.checks.length,'flags',ledger.flags.length,'branch',label,end.id,only,'save');
 }catch(e){save('interrupted',{stamp:stamp(),error:e.message,stack:e.stack,files:files(),ledger});throw e;}
});
