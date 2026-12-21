'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./studio-rig-read-host.cjs'),m=require('./studio-rig-read.cjs');
function fixture(tag='test'){
 const o={op:'check',trial:'own/rig.aep',token:'study',tag,content:'aaabbbcc',session:'active',epoch:'active.2',
  ids:{kind:'rig',shot:5,left:6,charts:[{comp:4,layers:[[7,8]]}]},owner:{id:9,uid:'u',sig:'s'}};
 const plate={numLayers:1,id:4,comment:tag+' A rig',layer(){return {id:7,enabled:true,comment:tag+' slate',source:{id:8},property:()=>({numProperties:0})};}};
 const sentinel={enabled:true,id:6,source:plate,comment:tag+' left rig'};
 const c={id:5,width:640,height:360,time:.6,frameDuration:1/30,resolutionFactor:[1,1],comment:tag+' shot rig',selectedLayers:[],numLayers:2,
  layer:i=>c.numLayers===2&&i===1?l:sentinel};
 const metadata={uid:'u',directLight:true,preset:'flash',params:{flash:55,master:100,durationFrames:12},assets:{output:10}};
 const l={id:9,enabled:true,containingComp:c,source:{id:10},comment:'DOVE'+JSON.stringify(metadata)};
 const p={file:{fsName:o.trial},bitsPerChannel:8,activeItem:c,renderQueue:{rendering:false},numItems:13,itemByID:n=>n===4?plate:c};
 let fault=null;
 const br={metadata:()=>metadata,withViews:fn=>fn(),isBridge(x){if(fault==='check')throw Error('check');return x===l;}};
 const live={envelopeText(y){if(fault==='envelope')throw Error('envelope');return y===l?'stable':'';}};
 const h={epoch:()=>o.epoch,begin(req){if(fault==='begin')throw Error('begin');return req.requestId;},
  finish(){if(fault==='finish')throw Error('finish');return 'done';}};
 const g={DoveLive:live,DoveJSON:JSON,DoveSession:o.session,DoveBridge:br,DoveContent:o.content,DoveRustHost:h};
 const dollar={global:{__DoveBuilds:{'com.local.dove.rust/3.4.0':g}},get hiresTimer(){return 42;},get memCache(){return 33554432;}};
 const env={app:{project:p,get memoryInUse(){return 1288490188;},get disableRendering(){return false;}},$:dollar,File:function(fn){this.fsName=fn;}};
 const call=(op,arg={})=>JSON.parse(vm.runInNewContext(source({...o,op,...arg}),env,{timeout:220}));
 const prior=[h.begin,h.finish,br.isBridge,live.envelopeText];
 function run(id,targeted=true){
  const req={action:'selected',requestId:id,rust:{serial:1},...targeted?{targetId:9}:{}};
  try{
   a.equal(h.begin(req),id);
   if(targeted){a(br.isBridge(l));a.equal(live.envelopeText(l),'stable');}
   a.equal(h.finish(),'done');
  }finally{h.finish();}
 }
 function ok(){a.deepEqual([h.begin,h.finish,br.isBridge,live.envelopeText],prior);a(!g.__DoveReadTiming);}
 return {o,call,g,ok,run,change:q=>{fault=q;},p};
}
test('scope is fenced to the disposable chart and cannot install in another epoch',()=>{
 const f=fixture();a(f.call('check').ok);
 for(const x of [{epoch:'other'},{session:'stale'},{content:'fff'},{trial:'unowned'},{tag:'foreign'}]){
  a(!f.call('attach',x).ok);f.ok();
 }
 a(f.call('attach').ok);a(!f.call('attach').ok);a(!f.call('release',{token:'alien'}).ok);
 f.run('a');f.run('b',false);
 const r=f.call('release');a(r.ok);a(r.data.restored);f.ok();
 a.deepEqual(r.data.rows.map(x=>x.us.map(y=>y[0])),[['entered','lookup','bridge','identity','envelope','end'],['entered','end']]);
 a.deepEqual(r.data.rows.map(x=>x.id),['a','b']);
});
test('normal return, thrown calls and an expired timer restore exact functions',()=>{
 for(const stage of ['check','envelope','begin','finish']){
  const f=fixture();a(f.call('attach').ok);f.change(stage);a.throws(()=>f.run('bad'));
  f.change(null);const result=f.call('release');a(result.ok&&result.data.restored);f.ok();
 }
 const f=fixture();a(f.call('attach').ok);f.g.__DoveReadTiming.start-=50000;f.run('expired');
 const r=f.call('release');a(r.ok&&r.data.expired);a.equal(r.data.rows.length,0);f.ok();
});
test('instrument remains read-only and synchronous measurements preserve the same metadata',()=>{
 const f=fixture();const script=source(f.o);
 a(!/\.memCache\s*=(?!=)|\.gc\(|\.save\(|\.open\(|disableRendering\s*=(?!=)|\.setValue\(|\.remove\(|\.executeCommand/.test(script));
 for(const mode of ['comment','json','metadata','fresh','held']){
  const v=f.call('local',{mode,n:42});a(v.ok,v.error);a.equal(v.data.rows.length,42);
  a.equal(v.data.rows[0][5],33554432);a.deepEqual(v.data.before,v.data.after);f.ok();
 }
 a(!f.call('local',{mode:'invalid',n:42}).ok);
});
test('CEP paired reads bind a single ticket, while admission rejection and timeouts are never retried',async()=>{
 for(const kind of ['none','timeout','busy','wrong']){
  const z=fixture(),ref={...z.o,...z.o.owner,comp:5};
  let t=0,n=0;const timings=[];
  const transport={unsettled:()=>[],observationPending:()=>false,async request(verb,q,timeout,group,noRestart){
   n++;a.equal(verb,'selected');a(noRestart);
   if(kind==='timeout')throw Object.assign(Error('deadline'),{code:'TIMEOUT'});
   if(kind==='busy')throw {stack:'at observation (x)',code:'BUSY'};
   timings.push({id:'r'+n,seq:n,action:'selected',rustMs:1,totalMs:4,query:false,code:''});
   return {sig:q.targetId?ref.sig:null,projectKey:ref.epoch,frame:18,compId:kind==='wrong'?7:5,doveId:null};
  }};
  const env={window:{DoveTransport:transport},performance:{timeOrigin:3,now:()=>++t},Date,setTimeout:q=>q(),
   DoveRust:{details:()=>({timings,content:ref.content,pending:0})},DoveStudioState:()=>({projectKey:ref.epoch,session:ref.session,compId:5,frame:18,selection:''})};
  const result=await vm.runInNewContext('('+m.observe.toString()+')('+JSON.stringify(m.layout()[0])+','+JSON.stringify(ref)+')',env);
  a.equal(result.ok,kind==='none');a.equal(n,kind==='none'?40:1);
  if(kind==='none')a.equal(result.data.rows.filter(x=>x.live).length,20);
  else a.equal(result.unknown,kind!=='busy');
 }
});

test('in-memory read coordinator restores hooks after cancellation or a known denial, and stops on uncertain outcome',async()=>{
 const fs=require('node:fs'),path=require('node:path').posix,plan=require('./legacy-plan.cjs'),{controls}=require('./studio-rig-read-review.cjs');
 const src=require.resolve('./studio-rig-read.cjs'),code=fs.readFileSync(src,'utf8'),compiled=vm.compileFunction(code,['require','module','__filename','process','console']);
 const baseline=code.match(/const baseline='([a-f0-9]{64})';/)[1],fixturePath='lab/ae501/fixture.aep',trial='own/rig.aep';
 const cfg={run:'ae501',content:'aaabbbcc',installed:{'wasm/engine.wasm':'9'.repeat(64)},output:'lab/ae501',
  fixture:fixturePath,extension:'local/Adobe/CEP/extensions/DoveRustLab_ae501'};
 const ctxProcess={on(){},removeListener(){},env:{DOVE_WRITE_LOCAL:'1',DOVE_LAB:'lab',APPDATA:'local'}};
 const panel={connected:true,pending:[],session:'active',rust:{alive:true,abi:10001,content:cfg.content,sha:cfg.installed['wasm/engine.wasm'],pending:0}};
 const loc={owner:'own',trial,local:'own',proof:'proof',lock:'lock',cancel:'cancel'};
 for(const fail of ['','cancel','busy','timeout']){
  let active=false,locked=false,epoch='before',calls=0,tick=0,sim,clock=0;
  const records=new Map(),bytes=new Map(),send=[],cert={hold:null},history=[];
  const orig=()=>({file:fixturePath,id:2,session:'active',epoch,content:cfg.content,dirty:false,available:true,
   disabled:false,rendering:false,bpc:8,workingSpace:'None',linear:false});
  const marker=Buffer.from('synthetic preflight fixture');bytes.set(fixturePath,marker);
  const inMemory={existsSync:k=>records.has(k)||bytes.has(k),readdirSync:()=>[],readFileSync(k){
   if(bytes.has(k))return bytes.get(k);
   if(records.has(k))return Buffer.from(JSON.stringify(records.get(k)));
   if([src,require.resolve('./studio-rig-read-host.cjs'),require.resolve('./legacy-chart-host.cjs')].includes(k))return fs.readFileSync(k);
   throw Error('unrecognized object '+k);
  }};
  const local={...plan,path,fs:inMemory,child:(d,k)=>path.join(d,k),write(k,v){a(!records.has(k));records.set(k,structuredClone(v));},
   sha:b=>b===marker?baseline:plan.sha(b)};
  const mockLog={history:()=>[],state:()=>cert,async send(name,detail,action){
   a(!cert.hold);cert.hold=name;send.push(name);
   const r=await action();if(r.unknown)throw Error('uncertain');cert.hold=null;
   if(!r.ok)throw Error(r.error);return r;
  }};
  const mockRequire=(id)=>{
   if(id==='./legacy-plan.cjs')return local;
   if(id==='./legacy-proof.cjs')return {journal:()=>mockLog,now:()=>new Date().toISOString(),lock:()=>{a(!locked);locked=true;return ()=>locked=false;}};
   if(id==='./legacy-keyframes-run.cjs')return {close:(a,b)=>a===b,mainFixture:async()=>({...orig(),sha:baseline,main:fixturePath,count:47,time:1.1})};
   if(id==='./studio-assets.cjs')return {regular(){},config:()=>cfg};
   if(id==='./studio-rig-latency.cjs')return {...require(id),paths:()=>loc};
   if(['./legacy-run.cjs','./legacy-chart-host.cjs','./studio-rig-read-host.cjs','node:crypto'].includes(id))return require(id);
   throw Error('unexpected transport or import '+id);
  };
  mockRequire.resolve=require.resolve;
  const m={exports:{}};compiled(mockRequire,m,src,ctxProcess,{log(){}});
  const env={
   window:{DoveTransport:{unsettled:()=>[],observationPending:()=>false,request:async(action,q)=>{
    a.equal(action,'selected');calls++;
    if(calls===52&&fail==='busy')throw {stack:'at observation (mock)',code:'BUSY'};
    if(calls===52&&fail==='timeout')throw {code:'TIMEOUT'};
    const id='req'+calls;
    sim.run(id,!!q.targetId);history.push({id,seq:calls,action,rustMs:.01,totalMs:.4,query:false,code:''});
    return {sig:q.targetId?'s':null,projectKey:'active.2',frame:18,compId:5,doveId:null};
   }}},
   DoveStudioState:()=>({projectKey:'active.2',session:'active',compId:5,frame:18,selection:''}),DoveRust:{details:()=>({content:cfg.content,timings:history,pending:0})},
   setTimeout:(f,n)=>{clock+=n;f();},performance:{now:()=>++clock,timeOrigin:1}
  };
  const n={cfg,until:async()=>{},js:async script=>{
   if(script.includes('function panelInfo'))return panel;
   if(script.includes('window.dispatchEvent'))return true;
   if(script==='DoveStudioState()')return {scope:'full'};
   if(script.endsWith('("recoveryState",{})'))return {ok:true,data:{schema:33,session:'active',counts:{}}};
   if(script.includes('})("prepare",'))return {ok:true,data:{data:{job:{directLight:true,id:'u'}}}};
   if(script.includes('})("build",')){
    sim.p.activeItem.numLayers=2;return {ok:true,data:{targetId:9,instanceUid:'u',compId:5,preset:'flash',sig:'s'}};
   }
   a(script.startsWith('(async function observe'));
   return structuredClone(await vm.runInNewContext(script,env,{timeout:800}));
  },host:async script=>{
   const q=JSON.parse(script.slice(script.lastIndexOf('})(')+3,-1)),good=data=>JSON.stringify({ok:true,data});
   if(q.op==='status'&&!active)return good(orig());
   if(q.op==='create'){
    active=true;sim=fixture(q.tag);sim.p.activeItem.numLayers=1;
    bytes.set(trial,Buffer.from('isolated disposable chart only'));
    return good({sets:[sim.o.ids],doc:{...sim.call('status').data,dirty:false}});
   }
   a(active);
   if(q.op==='restore'){sim.ok();active=false;epoch='after';return good(orig());}
   const result=sim.call(q.op,{...q,owner:q.owner});
   if(q.op==='attach'&&fail==='cancel')bytes.set('cancel',Buffer.from('stop'));
   return JSON.stringify(result);
  }};
  const run=()=>m.exports.run(n,m.exports.parse(['ae501','rgrd01','run']));
  if(fail)await a.rejects(run);else{
   const s=await run(),events=Object.fromEntries(s.events.map(e=>[e.name,records.get('proof/'+e.k+'.json').reply.data]));
   const v=controls(events,events.release,sim.o.owner);a.equal(v.issued,232);a.equal(v.instrumented,152);
   a.equal(s.events.length,21);a(s.returned&&!s.pending&&!s.failed);
  }
  a(!locked);a.equal(calls,{cancel:40,busy:52,timeout:52,'':232}[fail]);
  if(fail==='timeout'){
   a(active&&sim.g.__DoveReadTiming);a.equal(cert.hold,'watched');a.equal(send.at(-1),'watched');a(!send.includes('restore'));
   const request=records.get('proof/created.json');a(sim.call('release',request).ok);sim.ok();
  }else{
   a(!active&&!cert.hold);a.equal(send.filter(k=>k==='release').length,1);a.equal(send.at(-1),'restore');sim.ok();
  }
 }
});

