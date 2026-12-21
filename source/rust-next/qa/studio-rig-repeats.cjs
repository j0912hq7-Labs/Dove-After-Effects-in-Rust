'use strict';
// QA only. Real PNG, current JS runners, and native vision WASM. Inference
// below is deliberately synthetic, deterministic, in memory and single-threaded.
// Historical real-model results are separately audited, not re-labelled.
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs'),vm=require('node:vm');
const {open}=require('../Dove/js/vision-engine.cjs'),P=require('../Dove/js/png.js');
const root=path.resolve(__dirname,'../Dove'),modes=['segment','depth'];
const hash=f=>sha(fs.readFileSync(f));
function historic(){
 const dir=child(current,'rust'),inputs={};
 for(const name of ['vision-inference-1','vision-inference-cpu-1','vision-cpu-dml-1','vision-window-1']){
  const f=child(dir,name+'.json');inputs[name]={sha:hash(f),data:read(f)};
 }
 const [dml,cpu,cross,window]=Object.values(inputs).map(x=>x.data);
 A.deepEqual(dml.input,cpu.input);A.deepEqual(dml.model,cpu.model);
 A.equal(dml.input.length,24);
 for(let i=0;i<24;i++){
  const r=dml.input[i];A.equal(r.i,i);A.equal(r.file,'raw-'+(55+i%12)+'.png');
  for(const key of ['scaled','sha']){A.match(r[key],/^[a-f0-9]{64}$/);A.equal(r[key],dml.input[i%12][key]);}
 }
 A.equal(new Set(dml.input.map(x=>x.scaled)).size,12);
 const groups=[];
 for(const mode of modes){
  const baseline=dml.timing.find(x=>x.version==='baseline'&&x.mode===mode);
  A.equal(baseline.backend,'onnx-dml');A.equal(baseline.frames.length,24);
  for(const q of [dml,cpu]){
   const timing=q.timing.find(x=>x.version==='rust'&&x.mode===mode),stats=q.stats[mode];
   A.equal(stats.hits,12);A.equal(stats.inferences,12);A.equal(stats.sha,window.runtime['wasm/vision.wasm']);
   A.equal(timing.frames.length,24);
   if(q===dml)A.deepEqual(timing.frames,baseline.frames);
   const modified=[];
   for(let i=12;i<24;i++)if(timing.frames[i-12]!==timing.frames[i])modified.push(i);
   A.deepEqual(q.outputs.find(x=>x.mode===mode).repeated,modified);
   const array=cross[mode].perFrame;A.equal(array.length,24);A.equal(array.reduce((p,v)=>p+v,0),cross[mode].changed);
   groups.push({mode,backend:timing.backend,stats,wallMs:timing.wallMs,matchingBaseline:q===dml?24:null,
    changedByPosition:modified,baselineMs:q===dml?baseline.wallMs:null,cpuDML:{changed:cross[mode].changed,mean:cross[mode].mean,max:cross[mode].max}});
  }
 }
 for(const key of ['content','key']){
  A.equal(window.legacy[key],window.rust[key]);A.equal(window.rust[key],window.reuse[key]);A.notEqual(window.swapped[key],window.rust[key]);
 }
 A(!window.rust.reused&&window.reuse.reused&&!window.swapped.reused);A.notEqual(window.rust.id,window.reuse.id);
 return {source:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.sha])),samplesPerModel:1,inputs:dml.input.length,unique:12,
  groups,window:{previous:window.rust.key,reuse:window.reuse.key,reordered:window.swapped.key,cancelWaitMs:window.cancelWaitMs}};
}
const W=64,H=40;
function picture(frame){
 const data=new Uint8Array(W*H*3);
 for(let n=0;n<W*H;n++){data[3*n]=17*frame+21;data[3*n+1]=n%W*3;data[3*n+2]=Math.floor(n/W)*5;}
 return P.encode(W,H,'rgb',data);
}
const id=new Map(),frames=[];
for(let i=0;i<12;i++){
 const b=picture(i);id.set(sha(b),i);frames.push(b);
}
A.equal(id.size,12);
function plane(segment,n,index){
 const out=new Float32Array(n*n);
 for(let y=0;y<n;y++){
  const yy=y/n;
  for(let x=0;x<n;x++){
   const xx=x/n;
   if(segment){
    // A translating, unambiguous subject. Its abrupt reset at the two ends
    // exposes incorrect reuse of a previously median-filtered output.
    const center=.23+index*.046;
    out[y*n+x]=(Math.abs(xx-center)<.15&&yy>.2&&yy<.79)?.9:.04;
   }else out[y*n+x]=.8+xx*(index+1)+yy*(12-index);
  }
 }
 return out;
}
async function attempt(mode,cache,order){
 const segment=mode==='segment',N=segment?1024:518,code=child(root,'js/'+(segment?'roto-seg-onnx.js':'depth-onnx.js'));
 const writes=new Map(),reads=[],calls=[],inputSHA=[],skips=[],inner=open();let last=-1,released=0,resets=0;
 const wrapped={...inner,reset(){resets++;inner.reset();},async infer(bytes,w,h,compute){
  const index=id.get(sha(bytes));A.equal(index,reads.at(-1));last=index;
  const n=calls.length;
  const value=cache?await inner.infer(bytes,w,h,compute):await compute();
  skips.push(calls.length===n);return value;
 }};
 const io={
  existsSync(f){return f==='OUT';},
  readFileSync(f){
   const m=path.basename(f).match(/^a_(\d{4})\.png$/);A(m&&path.dirname(f)==='IN');
   A.equal(+m[1],reads.length);const index=order[+m[1]];reads.push(index);
   return frames[index];
  },
  writeFileSync(f,b){
   A.equal(path.dirname(f),'OUT');const key=path.basename(f);A(!writes.has(key));
   writes.set(key,Buffer.from(b));
  }
 };
 const fakeORT={Tensor:class{constructor(type,data,dims){
  A.equal(type,'float32');A.deepEqual(dims,[1,3,N,N]);A.equal(data.length,3*N*N);
  inputSHA.push(sha(Buffer.from(data.buffer,data.byteOffset,data.byteLength)));
 }},InferenceSession:{create:async()=>({inputNames:['x'],outputNames:['y'],run:async()=>{
    A(Number.isInteger(last)&&last>=0&&last<12);calls.push(last);
    return {y:{data:plane(segment,N,last)}};
  },release:async()=>{released++;}})}};
 const mods=new Map([['path',path],['fs',io],['./png.js',P],['./vision-engine.cjs',{open:()=>wrapped}],['virtual-ort',fakeORT]]);
 const mod={exports:{}};
 const factory=vm.compileFunction(fs.readFileSync(code,'utf8'),['module','require','process'],{filename:code});
 factory(mod,key=>{A(mods.has(key),'unexpected runner dependency '+key);return mods.get(key);},{platform:'win32'});
 const answer=await mod.exports.run({count:24,cpu:true,inDir:'IN',outDir:'OUT',sides:'a',ortDir:'virtual-ort',modelPath:'synthetic-only'});
 A.equal(released,1);A.equal(resets,1);A.equal(inner.stats().residentBytes,0);
 A.deepEqual(reads,order);A.deepEqual(calls,cache?[...new Set(order)]:order);A.equal(new Set(inputSHA).size,12);
 if(cache){A.equal(answer.vision.hits,12);A.equal(answer.vision.inferences,12);}
 const result=[];
 for(let i=0;i<order.length;i++){
  const key=(segment?'amask_':'depth_')+String(i).padStart(4,'0')+'.png',b=writes.get(key);
  A(b&&P.complete(b),key);const z=P.decode(b);A.equal(z.depth,segment?8:16);A.equal(z.width,W);A.equal(z.height,H);
  result.push(sha(b));
 }
 return {mode,cache,calls,skips,result,order,ms:answer.ms,vision:cache?answer.vision:null,
  inputSHA,released,resets};
}

async function invalidation(){
 const q=open();let computed=0;const good=async()=>{computed++;return new Float32Array(W*H);};
 await q.infer(frames[0],W,H,good);await q.infer(frames[0],W,H,good);A.equal(computed,1);
 // The per-model namespace locks dimensions. Reject even equal pixel counts.
 await A.rejects(q.infer(frames[0],H,W,good),e=>e.code==='SMOOTH_INPUT');A.equal(computed,1);
 await A.rejects(q.infer(frames[1],W,H,async()=>{throw Error('synthetic failure');}),/synthetic failure/);
 A.equal(q.stats().hits,0);A.equal(q.stats().residentBytes,0);
 await q.infer(frames[0],W,H,good);A.equal(computed,2);
 await A.rejects(q.infer(frames[1],W,H,async()=>new Float32Array(W*H-1)));
 A.equal(q.stats().residentBytes,0);
 return {dimensionChangeRejected:true,failedInferenceClearedAll:true,invalidOutputClearedAll:true};
}
function products(){
 const x=read(child(current,'ae501/hot-18/frozen.json'));A.equal(x.content,'6bfe5a8a');
 const list=['js/png.js','js/roto-seg-onnx.js','js/depth-onnx.js','js/vision-engine.cjs','wasm/vision.wasm'];
 const digest={};
 for(const f of list){
  digest[f]=hash(child(root,f));A.equal(digest[f],x.snap[f],'current vision changed '+f);
 }
 return {anchor:x.content,sha:digest};
}
async function main([name,...rest]){
 A(!rest.length);A.match(name,/^[a-z][a-z0-9-]{2,20}$/);
 const out=child(child(current,'studio/rig',true),'repeats-'+name+'.json');A(!fs.existsSync(out));
 const log={at:new Date().toISOString(),script:hash(__filename),source:products(),historic:historic(),faults:await invalidation(),
  method:'Synthetic in-memory PNG and fake ONNX response, real input preparation, quantization, selection, temporal filtering, cache and PNG output. No current-model timing or visual quality claims.',
  cases:[]};
 const list=Array.from({length:24},(_,i)=>i%12),moved=list.slice();
 [moved[13],moved[20]]=[moved[20],moved[13]];
 for(const mode of modes){
  const ref=await attempt(mode,false,list),cache=await attempt(mode,true,list);
  A.deepEqual(cache.result,ref.result);A.deepEqual(cache.inputSHA,ref.inputSHA.slice(0,12));
  const repeated=[];for(let i=12;i<24;i++)if(cache.result[i]!==cache.result[i-12])repeated.push(i);
  A(repeated.length,'fixture must distinguish per-position output for '+mode);
  const changed=await attempt(mode,true,moved),changedRef=await attempt(mode,false,moved);
  A.deepEqual(changed.result,changedRef.result);A.notDeepEqual(changed.result,cache.result);
  const different=changed.result.flatMap((x,i)=>x===cache.result[i]?[]:[i]);
  log.cases.push({mode,repeated,different,ref,cache,changed,changedRef});
  console.log(mode,'same pixels',cache.result.length,'calls',cache.calls.length,'hits',cache.vision.hits,'position dependent',repeated.join(','),'swap',different.join(','));
 }
 log.end=new Date().toISOString();A.deepEqual(log.source,products());write(out,log);console.log(hash(out));
}
module.exports={attempt,historic,invalidation,products};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.stack);process.exitCode=1;});
