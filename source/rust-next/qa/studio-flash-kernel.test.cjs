'use strict';
const A=require('node:assert/strict'),test=require('node:test');
const {kernel,padBlur,compare,modes}=require('./studio-flash-kernel.cjs');
const {stats,params,options}=require('./studio-flash-run.cjs');
const {metricsFor,timeline}=require('./studio-flash-review.cjs');
const base={master:100,flash:55,bloom:30,lightColor:[1,.95,.88,1],highlightSafe:0};
const tile=(w,h,x)=>{const bytes=Buffer.alloc(w*h*4,x);for(let i=3;i<bytes.length;i+=4)bytes[i]=255;return bytes;};
function slow(src,w,h,a,b){
 // Direct product of the two 1D kernels. Do not clip the intermediate
 // image at its original rectangle; only original nonzero samples enter.
 const n=a+b,t=new Float64Array(2*n+1),out=new Float64Array(w*h);
 for(let x=-a;x<=a;x++)for(let y=-b;y<=b;y++)t[x+y+n]+=1/((2*a+1)*(2*b+1));
 for(let i=0;i<src.length;i++)if(src[i]){
  const x=i%w,y=Math.floor(i/w);
  for(let dx=-n;dx<=n;dx++)for(let dy=-n;dy<=n;dy++){
   if(x+dx<0||y+dy<0||x+dx>=w||y+dy>=h)continue;
   out[(y+dy)*w+x+dx]+=t[dx+n]*t[dy+n]*src[i];
  }
 }
 return out;
}
test('finite support uses both tails and the second-pass halo even on very short or tall frames',()=>{
 for(const [w,h,a,b] of [[16,16,1,1],[120,214,2,1],[1280,16,15,13],[16,1280,1,1],[92,33,2,2]]){
  const apply=padBlur(w,h,a,b),v=new Float32Array(w*h);
  for(const j of [0,w-1,w*(h-1),w*h-1,Math.floor(w*h/2)])v[j]=255;
  const prior=slow(v,w,h,a,b),q=apply(v);
  for(let i=0;i<q.length;i++)A(Math.abs(q[i]-prior[i])<.00025);
  v.fill(0);A(apply(v).every(x=>x===0),'previous channel leaked through the padded plane');
 }
});
test('flat field retains centre gain, attenuates both edges symmetrically and leaves input and alpha intact',()=>{
 const w=120,h=214,raw=tile(w,h,91),actual=tile(w,h,220);
 const a=kernel(w,h,base,raw,actual,'repeat')(90,55,30),b=kernel(w,h,base,raw,actual,'wide')(90,55,30);
 const at=(v,x,y)=>v[4*(x+w*y)];
 A.equal(at(a,0,0),at(a,50,50));A.equal(at(a,50,50),at(b,50,50));
 A(at(b,0,0)<at(b,50,0)&&at(b,50,0)<at(b,50,50));
 A.equal(at(b,0,0),at(b,w-1,h-1));A.equal(at(b,0,h-1),at(b,w-1,0));
 A(raw.equals(tile(w,h,91))&&actual.equals(tile(w,h,220)));
 A(b.every((v,i)=>i%4!==3||v===255));
});
test('endpoint, unsupported compensation, changing several fields and hidden transparency are explicit',()=>{
 const w=16,h=16,raw=tile(w,h,35),actual=tile(w,h,151);
 for(const mode of modes){
  const run=kernel(w,h,base,raw,actual,mode);
  A.equal(run(100,55,30),actual);A.equal(run(0,55,30),raw);
  A.equal(run(90,60,30),null);A.equal(run(201,55,30),null);
  A.equal(run(NaN,55,30),null);A.equal(run(180,55,30),null);
  A(run(100,55,100));
  const unanchored=kernel(w,h,{...base,bloom:0},raw,actual,mode);
  A.equal(unanchored(100,55,100),null);A(unanchored(100,55,10));
 }
 const bad=Buffer.from(raw);bad[3]=254;
 A.throws(()=>kernel(w,h,base,bad,actual,'wide'));
 A.throws(()=>kernel(w,h,base,raw,actual,'unknown'));
 A.throws(()=>kernel(513,512,base,raw,actual,'wide'));
 A.throws(()=>compare(raw,bad,w,h));
});
test('peak localization counts only RGB channels and keeps the source coordinate and sign',()=>{
 const a=tile(16,16,70),b=Buffer.from(a);b[0]+=9;b[1]-=12;b[(16+1)*4+2]-=11;b[(16*4+5)*4]=78;
 const e=compare(a,b,16,16);A.equal(e.max,12);A.equal(e.n,768);A.equal(e.gt8,3);
 A.equal(e.over,1);A.equal(e.under,2);A.deepEqual(e.peakAt,{x:0,y:0,c:'G',sign:-1});
 A.deepEqual(e.bands.map(v=>v.gt8),[2,1,0,0,0]);A.equal(e.p99,0);A.equal(e.mae,40/768);
});
test('statistics refuse non-finite samples and avoid reporting a P95 of a four-point curve',()=>{
 A.equal(stats([1,4,2,3]).p50,2.5);A.equal(stats([1,4,2,3]).p95,null);
 A.equal(stats(Array.from({length:20},(_,i)=>20-i)).p95,19);
 A.throws(()=>stats([Infinity]));A.throws(()=>stats([]));
 A.deepEqual(options(['--archive=08bc943c','--record=trial01']),{archive:'08bc943c',record:'trial01'});
 for(const flags of [['--archive=../../x'],['--record=../bad'],['run'],['--archive=ecb82ae2','--archive=08bc943c']])A.throws(()=>options(flags));
 A.throws(()=>params(base,'unknown',4));
});
function fake(){
 const b={uid:'identity',targetId:6,active:true,sig:'u',compId:2,scope:{mode:'full'},engine:'live',picture:'stills',dataState:'none',window:[4,6]};
 const state={session:'alive',projectKey:'trial',compId:2,frame:155,revision:9,bound:b};
 const req={init:{value:100,monitor:{ready:true,visible:false},s:state,tx:[]},original:{live:{id:6,uid:'identity'}},key:'master'};
 const input=(j)=>({t:20+j*10,first:23+j*10,paint:26+j*10,trusted:true,shape:[120,214],visible:true,held:true,same:true,v:60-j,attempts:2,rect:[0,0,100,110],grid:[0,0,100,110]});
 const trace={inputs:[input(0),input(1)],starts:[{t:10,trusted:true,type:'mousedown'}],ups:[{t:40,type:'mouseup',trusted:true}],
  changes:[{t:40,v:59,trusted:true}],decoded:[{t:90,rAF:96,visible:true,w:120,h:214,rev:9,v:59}]};
 trace.inputs[1].rev=9;
 const action=(uid,action,id,seq)=>({uid,action,id,seq,frame:155,rev:9,hostMs:[['left',3],['reply',8]],totalMs:11,rustMs:1,code:'',query:false});
 const held={s:{...state,editing:true},value:59,monitor:{visible:true},tx:[]};
 const finalState={s:state,value:59,visible:true,monitor:{visible:false},tx:[action('identity','update','a',8),action('identity','previewPeak','b',9)]};
 return {req,t:{trace,held,finalState,after:{live:{params:{master:59}}}},pending:{inputs:trace.inputs,ups:[],decoded:[]},audit:{to:59,rendered:2,trusted:2,host:11,decode:50,confirmed:56,startToFirst:13}};
}
test('release residual is separate from cumulative host phases, with rejection of stale replies, hidden overlays and duplicate writes',()=>{
 const {req,t,pending,audit}=fake(),d=metricsFor(req,t);
 A.equal(d.update_reply,5);A.equal(d.unassigned,28);A.equal(d.confirmed,56);
 A.equal(timeline(req,t,pending,audit).n,2);
 for(const bad of [
  z=>z.finalState.tx[1].rev--,z=>z.finalState.tx[0].frame--,z=>z.finalState.tx[1].uid='stale',
  z=>z.finalState.tx[1].hostMs.reverse(),z=>z.finalState.tx.push(z.finalState.tx[0]),
  z=>z.held.tx.push(z.finalState.tx[0]),z=>z.trace.inputs[0].same=false,z=>z.trace.decoded[0].visible=false,
  z=>z.trace.ups.push(z.trace.ups[0]),z=>z.finalState.s.projectKey='other',z=>z.held.s.bound.targetId++
 ]){
  const u=structuredClone(t);bad(u);A.throws(()=>timeline(req,u,pending,audit),String(bad));
 }
});
