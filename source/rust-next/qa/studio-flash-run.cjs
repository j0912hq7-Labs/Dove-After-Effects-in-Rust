'use strict';
// Local, read-only, single-process comparison. No panel or AE connections.
// node qa/studio-flash-run.cjs [--archive=<8 hex>] [--record=<new identifier>]
const {fs,path,A,child,sha,write,current}=require('./legacy-plan.cjs');
const {performance}=require('node:perf_hooks');
const OLD='6ae1cefa5d638608e6e4a09353d7bd2c7076534bd82a954b52bc50662e6194f2';
const NEW='5c3b0819d43ea435292d6158cc3493382f3441846e7e5ab1e5fd880697d3327d';
const SOURCE='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const CONTENT='ecb82ae2', W=120,H=214,N=W*H*4;
const refs={
 add1:['673fb9fb6cf235793ab6289961b10f681ecce7357840d46dfa115e03edec1dc0','631bfc761c502c14e72195085ee9b4a33f374b5273b20a4ac0760a46a3242b56'],
 screen1:['86147b358c480d5e10370991d8b642a1fa3d1d6f32e3cf4e043baf521c215ea5','7e8acb48a29f742b69012bff3292bf9174aab22382191c365e41dc48b50dab5b']
};
const deps={
 'Dove/js/png.js':'79abfd0c7eab56b3b90e4c0f0b55ec8aefd6b61e551d2ae92642a32c3f2426a2',
 'Dove/js/monitor-wasm.cjs':'ffdbb03e5d09e128987103ca1666f9679feed3d8099a9f12536ccfc2f133f062',
 'Dove/js/monitor-pipe.cjs':'b960660c3cbf9997c14053c7e23ec12ce8e82b8f3c788f06c58d156fdc205964'
};
const root=path.dirname(__dirname);
function bytes(dir,file,hash){
 const f=child(dir,file),s=fs.lstatSync(f);
 A(s.isFile()&&s.size>0&&s.size<=2200000);
 const b=fs.readFileSync(f);if(hash)A.equal(sha(b),hash,file+' differs from the approved sample');
 return b;
}
function json(dir,file,hash){return JSON.parse(bytes(dir,file+'.json',hash).toString('utf8'));}
function options(argv){
 let archive,record;
 for(const flag of argv){
  if(/^--archive=[a-f0-9]{8}$/.test(flag)&&!archive)archive=flag.slice(10);
  else if(/^--record=[a-z][a-z0-9-]{1,18}$/.test(flag)&&!record)record=flag.slice(9);
  else throw Error('Only pinned local inputs and a new evidence name are allowed');
 }
 return {record,archive};
}
function evidence(prefix,record,z){
 A(['speed','review'].includes(prefix));
 if(!record)return;
 A.match(record,/^[a-z][a-z0-9-]{1,18}$/);
 const f=child(current,'studio/rig/flash-'+prefix+'-'+record+'.json');
 write(f,z);console.log('evidence',path.basename(f),sha(fs.readFileSync(f)));
}
function inputs(archive){
 const lab=process.env.DOVE_LAB;A(lab&&path.isAbsolute(lab));
 if(archive)A.match(archive,/^[a-f0-9]{8}$/);
 const backup=child(lab,'backup/'+CONTENT),source=archive?child(lab,'backup/'+archive):root;
 const pending=child(lab,'ae501/pending');
 const directory=(kind,version,trial)=>{const rel=kind+'/'+version+'/'+trial;
  return fs.existsSync(child(pending,rel))?child(pending,rel):child(current,'ae501/'+rel);};
 const live=directory('flash-live',CONTENT,'f17d');
 const dir=path.dirname(live),old=bytes(backup,'Dove/wasm/engine.wasm',OLD),fresh=bytes(source,'Dove/wasm/engine.wasm',NEW);
 for(const [file,hash]of Object.entries(deps)){bytes(root,file,hash);bytes(backup,file,hash);}
 const png=require('../Dove/js/png.js'),monitor=require('../Dove/js/monitor-wasm.cjs'),pipe=require('../Dove/js/monitor-pipe.cjs');
 const wasm=[old,fresh].map(b=>{
  const mod=new WebAssembly.Module(b);A.equal(WebAssembly.Module.imports(mod).length,0);
  return {mod,digest:sha(b),memory:()=>new WebAssembly.Instance(mod).exports};
 });
 const audit=json(dir,'audit-f17q','eabfa5a9c8193022748ec1968527650105b2e3fc6ab93270c8c28df532ef5fd7');
 A.equal(audit.content,CONTENT);A.equal(audit.completed,24);
 function pic(d,f,hash){
  const b=bytes(d,f+'.png',hash);A.equal(b.readUInt32BE(16),W);A.equal(b.readUInt32BE(20),H);A.equal(b[24],8);
  const p=png.decode(b);A.equal(p.width,W);A.equal(p.height,H);A.equal(p.depth,8);A([3,4].includes(p.channels));
  let rgba=Buffer.alloc(N,255);
  if(p.channels===4)rgba=Buffer.from(p.data);
  else for(let i=0;i<N;i++)if((i&3)!==3)rgba[i]=p.data[i-Math.floor(i/4)];
  A.equal(rgba.length,N);for(let i=3;i<N;i+=4)A.equal(rgba[i],255);
  return {b,rgba,url:'data:image/png;base64,'+b.toString('base64')};
 }
 function seed(tag){
  A(Object.hasOwn(refs,tag));const d=directory('flash-draft','9676d4c6',tag),[a,b]=refs[tag];
  const f=json(d,'start',a),r=json(d,'complete',b);
  A.equal(f.start.s.frame,155);A.equal(f.source,SOURCE);A.equal(r.source,SOURCE);A.equal(r.content,'9676d4c6');
  const raw=pic(d,'raw',r.raw.sha),baseline=pic(d,'baseline',r.base.sha);
  return {dir:d,seed:f.start.p,initial:f,full:r,raw,baseline};
 }
 return {live:dir,seed,pic,audit,wasm,monitor,pipe,meta:{content:CONTENT,source:SOURCE,old:OLD,candidate:NEW,
  archive:archive||'local',oldSource:sha(bytes(backup,'core/src/draft.rs')),candidateSource:sha(bytes(source,'core/src/draft.rs')),
  deps,dimensions:[W,H],frame:155,refs,node:process.version,platform:process.platform,arch:process.arch}};
}
function stats(x){
 A(x.length>0&&x.every(Number.isFinite));
 const z=x.slice().sort((a,b)=>a-b),n=z.length,q=p=>z[Math.ceil(n*p)-1];
 return {n,min:z[0],mean:z.reduce((u,v)=>u+v,0)/n,p50:(z[n>>1]+z[(n-1)>>1])/2,p95:n<20?null:q(.95),p99:n<100?null:q(.99),max:z[n-1]};
}
function match(a,b){A(Math.fround(a)===Math.fround(b));}
function params(seed,k,v){
 A(['master','flash','bloom'].includes(k));A(Number.isFinite(v));
 const p={...seed,[k]:v};return [p.master,p.flash,p.bloom];
}
function probe(ctx,sample,version){
 const {raw,baseline,seed}=sample,{memory,digest}=ctx.wasm[version];
 const x=memory(),mon=ctx.monitor.fromExports(x,digest),serve=ctx.pipe.server(mon);
 const dst=Buffer.allocUnsafe(N),values={master:seed.master,flash:seed.flash,bloom:seed.bloom,
  highlightSafe:seed.highlightSafe,lightColor:seed.lightColor.slice(0,3)};
 let n=0,key=0;
 function attach(){
  const ok=serve({op:'bind',key:++key,digest,w:W,h:H,params:values,raw:raw.url,actual:baseline.url});A.equal(ok,true);
 }
 function draw([m,f,b]){
  const p=x.dove_draft_draw(m,f,b);if(!p)return null;
  return Buffer.from(x.memory.buffer,p,N);
 }
 function packed([m,f,b]){
  const r=serve({op:'draw',key,n:++n,digest,m,f,b});A.equal(typeof r,'string');
  const u=Buffer.from(r,'base64');A.equal(u.length,N);dst.set(u);return dst;
 }
 function close(){A(serve({op:'close',key,digest}));A.equal(x.dove_draft_draw(100,55,30),0);}
 return {attach,draw,packed,close,allocated:()=>x.memory.buffer.byteLength};
}
function verifyInput(ctx,seed,k){
 const r=json(ctx.live,k+'/request'),t=json(ctx.live,k+'/trace');
 A.equal(r.tag,k);A.equal(r.content,CONTENT);A.equal(r.src,SOURCE);A.equal(r.frame,'155');A.equal(r.init.s.frame,155);
 A.deepEqual(r.original.live.params,seed.seed);A.deepEqual(r.init.s.displayProfile,seed.initial.start.s.displayProfile);
 A.equal(r.init.s.bound.cue.peak,155);A.equal(r.init.s.bound.uid,t.after.live.uid);A.equal(r.init.s.bound.preset,'flash');
 const samples=t.trace.inputs;A(samples.length>0);
 const seq=samples.map((e,i)=>{
  A(e.held&&e.visible&&e.same&&e.v===e.draw&&e.rev===e.sequence&&e.rev===r.init.s.revision+i+1&&e.field===r.key);
  return params(seed.seed,r.key,e.v);
 });
 match(samples.at(-1).v,t.after.live.params[r.key]);return {r,t,seq};
}
function pairedBench(ctx){
 const started=new Date().toISOString(),sample=ctx.seed('add1'),eng=ctx.wasm.map((_,i)=>probe(ctx,sample,i));
 const quick=ctx.audit.samples.filter(x=>x.key.startsWith('f17q')).map(x=>verifyInput(ctx,sample,x.key).seq);
 A.equal(quick.length,20);A(quick.every(v=>v.length===11));
 const long=verifyInput(ctx,sample,'f17d').seq;A.equal(long.length,973);
 const endpoint=long.at(-1),short=quick[0].at(-1),timers={},health=[0,0];
 const nodes=[0,1];
 function time(i,fn){
  const start=performance.now(),value=fn(eng[i]),ms=performance.now()-start;
  if(value)health[i]=(health[i]+value[N-4]+value[0])%65536;
  return ms;
 }
 function pair(name,count,fn,div=1){
  const timings=[[],[]],paired=[];
  for(let j=0;j<count;j++){
   const order=j%2?[1,0]:nodes;
   for(const i of order)timings[i].push(time(i,e=>fn(e,j))/div);
   paired.push(timings[1][j]-timings[0][j]);
  }
  return timers[name]={count,old:stats(timings[0]),candidate:stats(timings[1]),difference:stats(paired),rows:timings};
 }
 for(const e of eng){
  e.attach();
  for(let j=0;j<10;j++){e.attach();for(const args of quick[j])e.draw(args);e.packed(endpoint);}
  for(const args of [short,endpoint])A(e.draw(args).equals(e.packed(args)));
 }
 const warm=eng.map(e=>e.allocated());
 pair('bindWithTwoPng',40,e=>e.attach());
 pair('drawQuickEnd',80,e=>e.draw(short));
 pair('drawScrubEnd',80,e=>e.draw(endpoint));
 pair('packedScrubEnd',40,e=>e.packed(endpoint));
 pair('quick11',20,(e,j)=>{let got;for(const args of quick[j])got=e.draw(args);return got;});
 pair('packedQuick11',20,(e,j)=>{let got;for(const args of quick[j])got=e.packed(args);return got;});
 pair('scrub973',long.length,(e,j)=>e.draw(long[j]));
 const final=eng.map(e=>e.allocated());A.deepEqual(warm,final);for(const e of eng)e.close();
 return {started,ended:new Date().toISOString(),meta:ctx.meta,health,warm,final,timers,
  conditions:'One Node process, two pinned WASM modules, sequential calls alternating first engine, 10 warmups, PNG and base64 via original monitor. Per-event timing in ms. No IPC, browser, refresh, host, or product rendering. quick11 and packedQuick11 are totals over the 11 recorded inputs of each of 20 live gestures. scrub973 uses 973 recorded inputs of one gesture, not 973 host runs.'};
}
function main(argv){
 const {archive,record}=options(argv),z=pairedBench(inputs(archive));
 for(const [k,t]of Object.entries(z.timers))console.log(k,t.count,...[t.old.p50,t.old.p95,t.candidate.p50,t.candidate.p95,t.difference.p50].map(x=>x.toFixed(4)));
 console.log('memory after warmup (bytes)',z.warm,'at end',z.final);
 evidence('speed',record,z);
}
module.exports={W,H,N,CONTENT,SOURCE,inputs,bytes,json,options,evidence,stats,params,match,probe,verifyInput,pairedBench};
if(require.main===module)main(process.argv.slice(2));
