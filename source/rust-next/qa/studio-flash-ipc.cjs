'use strict';
// One isolated worker at a time. This is a Node-process readiness/IPC
// benchmark; no CEF, extension discovery, browser, UI, install, or AE calls.
// node qa/studio-flash-ipc.cjs [--reverse] [--archive=<8 hex>] [--record=<new identifier>]
const {A,path,child,sha,current,write,fs}=require('./legacy-plan.cjs');
const {W,H,N,CONTENT,bytes,inputs,options,probe,stats,verifyInput}=require('./studio-flash-run.cjs');
const {performance}=require('node:perf_hooks'),cp=require('node:child_process');
const allow={
 'Dove/js/rust-worker.cjs':'32df7159cea5d7cd35980e3ee0850528aa0ae33ea6a962acbd848f76eaf2144b',
 'Dove/js/rust-kernel.cjs':'3ddd4e7132104f5d035dc3a9aa1b8d8f7ec2d3706c3febc133c63dfc820b0d7f'
};
function start(child){
 return new Promise((ok,fail)=>{
  let done=false,buf='';
  const timer=setTimeout(()=>finish(Error('worker startup timeout')),12000);
  function finish(err,data){
   if(done)return;done=true;clearTimeout(timer);child.stdout.off('data',dataReady);
   if(err)fail(err);else ok(data);
  }
  function dataReady(s){
   try{
    buf+=s;if(buf.length>4096)throw Error('unexpected worker banner');
    if(buf.includes('\n'))finish(null,JSON.parse(buf));
   }catch(e){finish(e);}
  }
  child.once('error',e=>finish(e));
  child.once('exit',()=>finish(Error('worker exited before ready')));
  child.stdout.setEncoding('utf8');child.stdout.on('data',dataReady);
 });
}
function ack(worker,id){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{worker.removeListener('message',done);reject(Error('unconfirmed close'));},5000);
  function done(r){
   if(r?.draft===1&&r.id===id){worker.removeListener('message',done);clearTimeout(timer);
    if(r.result===true)resolve();else reject(Error('worker rejected close'));
   }
  }
  worker.on('message',done);
 });
}
async function once(ctx,dir,i,seed,values,expected){
 const engine=ctx.wasm[i].digest;
 for(const [k,v]of Object.entries({...allow,...ctx.meta.deps,'Dove/wasm/engine.wasm':engine}))bytes(dir,k,v);
 const script=child(dir,'Dove/js/rust-worker.cjs'),env={};
 for(const k of ['SystemRoot','WINDIR','SystemDrive','TEMP','TMP','Path','LANG'])if(process.env[k])env[k]=process.env[k];
 env.UV_THREADPOOL_SIZE='1';
 const dst=Buffer.alloc(N),at=performance.now();
 const worker=cp.spawn(process.execPath,['--max-old-space-size=48','--v8-pool-size=1',script],{
  cwd:path.dirname(script),stdio:['pipe','pipe','pipe','ipc'],shell:false,env,windowsHide:true,serialization:'json'});
 const closed=new Promise(resolve=>worker.once('close',(code,signal)=>resolve({code,signal})));
 let stderr=0;
 worker.stderr.on('data',b=>stderr+=b.length);
 worker.stdin.on('error',()=>{});
 const lane=ctx.pipe.client(worker),result={};
 let replies=0;
 worker.on('message',r=>{if(r?.draft===1)replies++;});
 try{
  const hello=await start(worker);
  result.processReady=performance.now()-at;
  A(hello.ready&&hello.abi===10001&&/^[a-f0-9]{24}$/.test(hello.page)&&hello.sha===engine);
  for(const prefix of ['fresh','warm']){
   const slot=lane.open(engine),begin=performance.now();
   const ok=await slot.attach(W,H,seed.raw.url,seed.baseline.url,seed.seed);
   result[prefix+'Bind']=performance.now()-begin;A(ok);const elapsed=[];
   for(const [j,args]of values.entries()){
    const t=performance.now(),painted=await slot.paint(dst,...args),u=performance.now();
    A(painted);elapsed.push(u-t);
    if(!j&&prefix==='fresh')result.processToFirst=u-at;
    A(dst.equals(expected[j]),'output from this worker must match direct WASM');
   }
   result[prefix+'FirstPaint']=elapsed[0];
   result[prefix+'Sum11']=elapsed.reduce((a,b)=>a+b,0);
   result[prefix+'MeanAfterFirst']=(result[prefix+'Sum11']-elapsed[0])/10;
   const done=ack(worker,replies+1);slot.clear();await done;
  }
  A.equal(replies,26);
 }finally{
  lane.stop();if(worker.stdin.writable)worker.stdin.end();
  const exit=await closed;A.deepEqual(exit,{code:0,signal:null});
 }
 A.equal(stderr,0);return result;
}
async function compare(ctx,reverse=false){
 const at=new Date().toISOString(),lab=process.env.DOVE_LAB,dirs=[child(lab,'backup/'+CONTENT),
  ctx.meta.archive==='local'?path.dirname(__dirname):child(lab,'backup/'+ctx.meta.archive)];
 const quick=ctx.audit.samples.filter(z=>z.kind==='quick'),seed=ctx.seed('add1'),rows=[];
 A.equal(quick.length,20);
 for(const [j,s]of quick.entries()){
  const {seq}=verifyInput(ctx,seed,s.key),order=(j+Number(reverse))%2?[1,0]:[0,1],results=[];
  A.equal(seq.length,11);
  for(const i of order){
   const e=probe(ctx,seed,i);e.attach();const expected=seq.map(v=>Buffer.from(e.draw(v)));e.close();
   results[i]=await once(ctx,dirs[i],i,seed,seq,expected);
  }
  rows.push({gesture:s.key,order,old:results[0],candidate:results[1]});
 }
 const summary={};
 for(const k of Object.keys(rows[0].old))summary[k]={
  old:stats(rows.map(z=>z.old[k])),candidate:stats(rows.map(z=>z.candidate[k])),
  difference:stats(rows.map(z=>z.candidate[k]-z.old[k]))};
 return {at,end:new Date().toISOString(),meta:ctx.meta,allow,reverse,rows,summary,
  conditions:'Forty sequential isolated Node worker starts with the production worker, kernel, private IPC and base64 monitor client. Each process completes, acknowledges two stream closes, and exits before the next. Twenty AB/BA pairs. Each pair has the same 11 samples on a new stream, then another stream in the same worker. Time in ms. Source hashes are read just before each spawn. No OS caches were cleared. Runtime is the testing Node, not the CEP runtime. No application, CEF, AE, GPU or IPC transport outside these local workers.'};
}
async function main(argv){
 const reverse=argv[0]==='--reverse';
 const {archive,record}=options(reverse?argv.slice(1):argv),ctx=inputs(archive),report=await compare(ctx,reverse);
 for(const [k,t] of Object.entries(report.summary))
  console.log(k,t.old.n,...[t.old.p50,t.old.p95,t.candidate.p50,t.candidate.p95,t.difference.p50].map(x=>x.toFixed(4)));
 if(record){
  const f=child(current,'studio/rig/flash-ipc-'+record+'.json');
  write(f,report);console.log(path.basename(f),sha(fs.readFileSync(f)));
 }
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
