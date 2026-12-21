'use strict';
const {read,observations,base,raw,cfg,digest,r,w,h}=require('./flash-response.cjs');
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const [id,rev,tag,mode,moduleName,save='']=process.argv.slice(2);
a.equal(mode,'wasm');a.ok([tag,id,rev].every(k=>/^[\w-]+$/.test(k)));
function stats(x) {
 const y=x.slice().sort((a,b)=>a-b),n=y.length,round=x=>Math.round(x*1000)/1000;
 return {n,mean:round(y.reduce((u,z)=>u+z,0)/n),p50:round((y[(n-1)>>1]+y[n>>1])/2),p95:round(y[Math.ceil(.95*n)-1]),max:round(y[n-1])};
}
function pixels(x,y) {
 const hist=new Uint32Array(256);let sum=0,few=0,max=0;
 const n=w*h*3;
 for(let i=0;i<x.length;i++){
   if(i%4===3){a.equal(x[i],y[i]);continue;}
   const d=Math.abs(x[i]-y[i]);hist[d]++;sum+=d;if(d>8)few++;max=Math.max(max,d);
 }
 function quantile(t){let n0=0;for(let i=0;i<256;i++)if((n0+=hist[i])>=t*n)return i;return 255;}
 return {mae:sum/n,q95:quantile(.95),q99:quantile(.99),max,over8:few/n};
}
const b=fs.readFileSync(moduleName),runtime=new WebAssembly.Instance(new WebAssembly.Module(b)),exports0=runtime.exports;
const op=exports0.dove_draft_open(w,h),cp=exports0.dove_draft_confirmed();
a.ok(cp&&op&&cp!==op);
const put=(ptr,x)=>new Uint8Array(exports0.memory.buffer,ptr,x.length).set(x);
put(op,raw.data);put(cp,base.data);
const accept=exports0.dove_draft_bind(cfg.master,cfg.flash,cfg.bloom,cfg.highlightSafe,...cfg.lightColor.slice(0,3));a.equal(accept,1);
const summary={},rows=[];
for(const o of observations){
 const at=performance.now(),ptr=exports0.dove_draft_draw(...o.values.slice(0,3)),ms=performance.now()-at;
 const t={key:o.key,value:o.n,id:o.g,host:o.events[0].totalMs,peak:o.events[1].totalMs,observed:o.ms,ms,accepted:!!ptr};
 if(ptr){
  const bytes=new Uint8Array(exports0.memory.buffer,ptr,w*h*4);
  t.error=pixels(bytes,o.z);t.predicted=digest(bytes);t.truth=o.view.sha;
  if(o.key==='master'&&o.n===0)a.deepEqual(bytes,raw.data);
  if(o.n===cfg[o.key])a.deepEqual(bytes,base.data);
 }
 rows.push(t);
}
for(const k of ['master','flash','bloom']){
 const selected=rows.filter(x=>x.key===k),used=selected.filter(x=>x.accepted);
 const flat={};for(const key of ['ms','host','peak','observed'])flat[key]=stats((key==='ms'?used:selected).map(x=>x[key]));
 for(const e of ['mae','q95','q99','max','over8'])flat[e]=stats(used.map(x=>x.error[e]));
 summary[k]={accepted:used.length,rejected:selected.filter(x=>!x.accepted).map(x=>x.value),...flat};
 console.log(tag,k,selected.length,used.length,'ms',flat.ms.p50,flat.ms.p95,'mae(max)',flat.mae.mean,flat.mae.max,'worst-p99',flat.q99.max,'max',flat.max.max,'observed',flat.observed.p50,flat.observed.p95);
}
exports0.dove_draft_clear();a.equal(exports0.dove_draft_draw(100,55,30),0);
const result={id,rev,tag,src:r.source,name:p.basename(moduleName),wasm:digest(b),raw:r.raw,base:r.base,cfg,summary,rows};
if(save)fs.writeFileSync(save,JSON.stringify(result,null,2),{flag:'wx'});
