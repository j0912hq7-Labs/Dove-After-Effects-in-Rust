'use strict';
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const [r26,raw,out]=process.argv.slice(2);
const base=p.join(r26,'Dove/js');
const old=f=>require(p.join(base,f+'.js'));
const T=old('subject-temporal32'),F=old('subject-fields32'),P=old('png'),S=old('stills');
const refDepth=()=>{
 const file=p.join(base,'depth-onnx.js'),mod={exports:{}};
 const text=fs.readFileSync(file,'utf8').replace('return {run:run, N:N};','return {run:run,N:N,upsample:upsample};');
 new Function('module','require',text)(mod,require('module').createRequire(file));return mod.exports;
};
const D=refDepth(),V=require('../Dove/js/vision-engine.cjs').open();
const sha=a=>crypto.createHash('sha256').update(a).digest('hex');
const take=(x,shape)=>({shape,sha:sha(x),bytes:x.byteLength});
let seed=9876551;
const rn=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const stats=xs=>{
 const t=xs.slice().sort((a,b)=>a-b),i=t.length/2;
 return {median:(t[Math.floor(i)]+t[Math.ceil(i)-1])/2,p95:t[Math.ceil(t.length*.95)-1],max:t.at(-1)};
};
function same(a,b,label){
 const x=Buffer.from(a.buffer,a.byteOffset,a.byteLength),y=Buffer.from(b.buffer,b.byteOffset,b.byteLength);
 if(!x.equals(y)){const i=x.findIndex((v,j)=>v!==y[j]);throw Error(label+' offset '+i+': '+x[i]+' vs '+y[i]);}
}
const report={platform:process.platform,node:process.version,vision:V.sha,results:{},speed:{},start:new Date().toISOString()};
function interleave(name,oldFn,newFn,compare,n=20){
 const pairs=[];
 for(let i=-2;i<n;i++){
   let ti=performance.now(),a,b,m;
   if(i%2===0){a=oldFn();m=performance.now();b=newFn();}else{b=newFn();m=performance.now();a=oldFn();}
   const end=performance.now();
   compare(a,b,name+i);
   if(i>=0)pairs.push(i%2===0?[m-ti,end-m]:[end-m,m-ti]);
 }
 const old=stats(pairs.map(p=>p[0])),current=stats(pairs.map(p=>p[1]));
 report.speed[name]={pairs,old,current,speedup:old.median/current.median};
 console.log(name,old.median,current.median,old.median/current.median);
}
function field(a,b,c,w,h){
 const n=w*h,site=new Uint16Array(n),mask=new Uint8Array(n);let cx=0,cy=0,cover=0;
 for(let i=0;i<n;i++){
   const v=Math.max(Math.min(a[i],b[i]),Math.min(Math.max(a[i],b[i]),c[i]));mask[i]=v;site[i]=v>=128?65535:0;
   cover+=v;cx+=(i%w+.5)*v;cy+=(Math.floor(i/w)+.5)*v;
 }
 const d=F.distances(site,w,h,true),dist=new Uint16Array(n);
 for(let i=0;i<n;i++)dist[i]=Math.round(Math.min(1,Math.sqrt(d[i])/Math.max(w,h))*65535);
 return {mask,dist,coverage:cover/255/n,cx:cover?cx/cover/w:.5,cy:cover?cy/cover/h:.5};
}
function sameField(a,b,name){
 same(a.dist,b.dist,name+' dist');same(a.mask,b.mask,name+' mask');
 for(const key of ['cx','cy','coverage'])assert.equal(a[key],b[key],name+' '+key);
}
function test(){
 const shapes=[[1,1],[4,4],[5,5],[11,9],[37,133],[256,144],[144,256],[255,255]];
 report.results.flow=[];report.results.mask=[];
 for(const [w,h] of shapes){
   const n=w*h,a=Float32Array.from({length:n},rn);
   for(const shift of [0,-3,4,9]){
     const b=Float32Array.from(a,(_,i)=>a[(i+n*50-shift)%n]);
     const old=()=>T.expandFlow(T.blockFlow(a,b,w,h),w,h,w,h),next=()=>V.forward(a,b,w,h);
     const y=next();same(old(),y,'flow '+w+'x'+h+' '+shift);
     report.results.flow.push({...take(y,[w,h]),shift});
     if(w===256&&shift===4)interleave('flow-256x144',old,next,same);
   }
 }
 for(const [w,h] of [...shapes,[577,1023],[1024,576]]){
   const n=w*h,a=Uint8Array.from({length:n},(_,i)=>((i%w/w-.52)**2+(Math.floor(i/w)/h-.5)**2)<.07?255:0);
   const b=Uint8Array.from({length:n},()=>Math.floor(256*rn())),c=Uint8Array.from(a,(_,i)=>a[(i+n-1)%n]);
   const old=()=>field(a,b,c,w,h),next=()=>V.fields(a,b,c,w,h),v=next();
   sameField(old(),v,'mask '+w+'x'+h);report.results.mask.push(take(v.dist,[w,h]));
   if(w===1024)interleave('field-1024x576',old,next,sameField);
 }
 const map=Float32Array.from({length:D.N*D.N},()=>rn()*20-1.5),prev=Float32Array.from({length:1024*576},rn);
 const old=()=>{
   const plane=D.upsample(map,1024,576),gray=new Uint16Array(plane.length);
   for(let i=0;i<gray.length;i++){plane[i]=.6*plane[i]+.4*prev[i];gray[i]=Math.round(Math.max(0,Math.min(1,plane[i]))*65535);}
   return {plane,gray};
 };
 const next=()=>V.depth(V.upsample(map,D.N,1024,576),prev,1024,576);
 interleave('depth-1024x576',old,next,(a,b,label)=>{same(a.plane,b.plane,label);same(a.gray,b.gray,label);});
 report.results.depth=take(next().gray,[1024,576]);
 report.results.resize=[];
 for(const [w,h] of [[39,23],[2160,3840],[3840,2160]]){
   for(const depth of [8,16])for(const channels of (w===39?[1,2,3,4]:[4])){
     const data=(depth===16?Uint16Array:Uint8Array).from({length:w*h*channels},()=>Math.floor(65536*rn()));
     const img={width:w,height:h,depth,channels,data},ww=w===39?17:(w===2160?576:1024),hh=w===39?19:(w===2160?1024:576);
     for(const gain of [1,10]){
       const y=V.resize(img,ww,hh,gain);
       same(S.shrink(img,ww,hh,gain),y,'resize '+w+' '+depth+' '+channels+' '+gain);
       report.results.resize.push({...take(y,[w,h,ww,hh]),depth,channels,gain});
     }
   }
 }
 const file=fs.readFileSync(raw),x=P.decode(file);
 assert.equal(x.width,2160);assert.equal(x.height,3840);
 report.input=sha(file);
 interleave('4k-61-box-rgb',()=>S.shrink(x,576,1024,1),()=>V.resize(x,576,1024,1),same);
 report.results.real=take(V.resize(x,576,1024,1),[576,1024]);
 report.end=new Date().toISOString();report.engine=V.stats();
 fs.writeFileSync(out,JSON.stringify(report,null,1),{flag:'wx'});
}
test();