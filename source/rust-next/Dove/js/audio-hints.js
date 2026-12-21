/* Read-only hint descriptors. CEP dispatches packed numbers to its audio
   worker. Offline tests may classify locally. No PCM, paths or project data. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const SHA='1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a';
const artifact=path.resolve(__dirname,'../wasm/audio-hints.wasm');
let active=null;
function check(ok){
 if(!ok)throw new Error('AUDIO_HINTS_UNAVAILABLE');
}
function bytes(){
 return new Promise((resolve,reject)=>{
  fs.lstat(artifact,(e,s)=>{
   if(e||!s||!s.isFile()||s.isSymbolicLink()||s.size!==36727)return reject(new Error('AUDIO_HINTS_UNAVAILABLE'));
   fs.readFile(artifact,(err,b)=>{
    if(err)return reject(err);
    resolve(b);
   });
  });
 });
}
function load(){
 if(!active){
  const task=bytes().then(b=>{
   check(crypto.createHash('sha256').update(b).digest('hex')===SHA);
   return WebAssembly.instantiate(b,{});
  }).then(r=>{
   const a=r.instance.exports;
   check(a.hints_abi()===10001&&a.memory&&typeof a.hints==='function'&&typeof a.hints_clear==='function'&&typeof a.hints_reserve==='function');
   return a;
  });
  active=task;
  task.catch(()=>{if(active===task)active=null;});
 }
 return active;
}
function frame(time,fd){
 const raw=time/fd,lower=Math.floor(raw);
 const tolerance=Math.min(5e-7,Math.max(1e-9,Math.abs(raw)*1e-12));
 return lower+Number(raw-lower>=.5-tolerance);
}
function valid01(x){return Number.isFinite(x)&&x>=0&&x<=1;}
async function inspect(f,ctx,dispatch){
 check(f&&f.version===1&&f.engine==='dove-audio-rust-v5'&&f.abi===10005&&f.windows===1&&!f.silent);
 const sr=f.sampleRate,count=f.sampleCount,origin=f.timeOrigin,fd=ctx&&ctx.frameDuration,head=ctx&&ctx.frame;
 check(Number.isInteger(sr)&&sr>=8000&&sr<=96000&&Number.isInteger(count)&&count>0&&count/sr<=8.01);
 check(Number.isFinite(fd)&&fd>=.001&&fd<=1&&Number.isInteger(head)&&Math.abs(head)<=100000000);
 check(Number.isFinite(origin)&&Number.isFinite(f.duration)&&Math.abs(f.duration-count/sr)<=1e-9);
 check(Array.isArray(f.candidates)&&Array.isArray(f.envelope));
 const c=f.candidates,m=f.envelope,n=c.length,step=Math.round(sr/100);
 check(n<=192&&m.length>0&&m.length<=1000&&m.length===Math.ceil(count/step)&&Math.abs(f.frameStep-step/sr)<1e-10);
 if(!n)return {pulse:[],weak:[]};
 const pack=new Float64Array(7*n+3*m.length),samples=[];
 let p=0,previous=-1,pick=-1;
 for(let i=0;i<n;i++){
  const a=c[i];
  check(a&&(a.kind==='beat'||a.kind==='pair')&&Number.isInteger(a.sample)&&a.sample>previous&&a.sample<count);
  check(Number.isFinite(a.time)&&Math.abs(a.time-origin-a.sample/sr)<1e-7&&valid01(a.confidence)&&valid01(a.strength));
  check(Number.isFinite(a.attack)&&Number.isFinite(a.decay)&&a.attack>0&&a.attack<=2&&a.decay>0&&a.decay<=2);
  const position=frame(a.time,fd);
  check(Math.abs(position)<=100000000&&(a.frame===undefined||a.frame===position));
  samples.push(a.sample);previous=a.sample;
  if(ctx.nearest===true&&a.sample===ctx.selected)pick=i;
  pack.set([a.sample/sr,a.confidence,a.strength,a.attack,a.decay,Number(a.kind==='pair'),position],p);p+=7;
 }
 for(const x of m){
  check(x&&[x.rms,x.flux,x.low].every(k=>Number.isFinite(k)&&k>=0&&k<=1e15));
  pack.set([x.rms,x.flux,x.low],p);p+=3;
 }
 // A full 192 x 7 + 1000 x 3 payload stays under the 64 KiB line limit.
 // Preserve f64 values exactly; the reader uses the same machine endianness.
 const flags=dispatch?await dispatch({n,m:m.length,step:step/sr,head,pick,data:Buffer.from(pack.buffer).toString('base64')}):
   await classify(pack,n,m.length,step/sr,head,pick);
 check(typeof flags==='string'&&flags.length===n&&!/[^012]/.test(flags));
 const pulse=[],weak=[];
 for(let i=0;i<n;i++){
  if(flags[i]==='1'){check(pack[7*i+1]>=.6);pulse.push(samples[i]);}
  if(flags[i]==='2'){
   check(pick>=0&&pack[7*pick+1]>=.6&&Math.abs(pack[7*pick+6]-head)>=3&&
    pack[7*i+1]>=.5&&pack[7*i+1]<.6&&pack[7*i+6]===head);
   weak.push(samples[i]);
  }
 }
 return {pulse,weak};
}
async function packed(input){
 check(input&&typeof input==='object');
 const {n,m,step,head,pick,data}=input;
 check(Number.isInteger(n)&&n>0&&n<=192&&Number.isInteger(m)&&m>0&&m<=1000);
 check(Number.isFinite(step)&&step>=.005&&step<=.02&&Number.isInteger(head)&&Math.abs(head)<=100000000);
 check(Number.isInteger(pick)&&pick>=-1&&pick<n);
 const size=7*n+3*m;
 check(typeof data==='string'&&data.length===4*Math.ceil(8*size/3));
 const raw=Buffer.from(data,'base64');
 check(raw.length===8*size&&raw.toString('base64')===data);
 const pack=new Float64Array(size);
 new Uint8Array(pack.buffer).set(raw);
 return classify(pack,n,m,step,head,pick);
}
async function classify(pack,n,m,step,head,pick){
 const api=await load(),size=pack.length,ptr=api.hints_reserve(size);
 check(ptr&&ptr%8===0&&ptr+8*size<=api.memory.buffer.byteLength);
 try{
  new Float64Array(api.memory.buffer,ptr,size).set(pack);
  check(api.hints(n,m,step,head,pick)===n);
  const out=new Float64Array(api.memory.buffer,ptr,n);
  check(out.every(x=>x===0||x===1||x===2));
  return out.join('');
 }finally{api.hints_clear();}
}
module.exports={inspect,packed};
