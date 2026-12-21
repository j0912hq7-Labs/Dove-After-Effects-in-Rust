'use strict';
// Fit the per-channel response on a declared subset of one recorded sequence.
// Do not include screen or any other shot or master/bloom sweeps.
const {observations,raw,cfg,w,h,digest}=require('./flash-response.cjs');
const a=require('node:assert/strict'),fs=require('node:fs');
a.equal(process.argv[4],'add1');a.equal(cfg.highlightSafe,0);
const train=[0,10,25,40,55,75,90],N=w*h;
const samples=observations.filter(o=>o.key==='flash'&&train.includes(o.n));
a.equal(samples.length,train.length);
const groups=samples.flatMap(o=>[0,1,2].map(c=>{
 const [m,f,b]=o.values;
 const add=Math.round(Math.round(cfg.lightColor[c]*255)*Math.round(Math.min(1,m*f*.000075)*255)/255);
 const glow=m*.01*.63*b*.01*(.48+.0052*b);
 const y=new Uint8Array(N),x=new Uint8Array(N);
 for(let i=0;i<N;i++){y[i]=o.z[i*4+c];x[i]=Math.min(255,raw.data[i*4+c]+add);}
 return {x,y,glow};
}));
const mask=new Float32Array(N),tmp=new Float32Array(N),lut=new Float32Array(256);
function line(s,t,w,h,r,c){
 const row=c===1?w:1,div=1/(1+2*r);
 for(let i=0,x=0;i<h;i++,x+=row){
  let sum=s[x]*r;
  for(let j=0;j<=r;j++)sum+=s[x+j*c];
  for(let j=0;j<w;j++){
    t[x+j*c]=sum*div;sum+=s[x+Math.min(w-1,j+1+r)*c]-s[x+Math.max(0,j-r)*c];
  }
 }
}
function test(t,knee,rad,kind){
 for(let i=0;i<256;i++) {
   const frac=knee===0?+(i>=t):Math.min(1,Math.max(0,.5+(i-t)/knee));
   lut[i]=frac*(kind===0?255:kind===1?i:Math.min(255,i*255/t));
 }
 let diff=0,loss=0,max=0,far=0;
 for(const {x,y,glow} of groups){
  for(let i=0;i<N;i++)mask[i]=lut[x[i]];
  for(const r of rad){line(mask,tmp,w,h,r,1);line(tmp,mask,h,w,r,w);}
  for(let i=0;i<N;i++){
    const e=Math.abs(Math.min(255,Math.round(x[i]+glow*mask[i]))-y[i]);
    diff+=e;loss+=e*e;max=Math.max(max,e);far+=+(e>8);
  }
 }
 const n=N*groups.length;
 return {t,knee,rad,kind,mae:diff/n,rms:Math.sqrt(loss/n),max,far:far/n,loss:(loss+diff*8)/n};
}
const pool=[];
for(const radii of [[1],[2],[1,1],[1,2],[2,2],[1,1,1],[1,1,2],[1,2,2],[2,1],[3],[1,3]])for(const t of [155,160,165])for(const knee of [0,16,32,48,72])for(const kind of [0,2])pool.push(test(t,knee,radii,kind));
pool.sort((a,b)=>a.loss-b.loss);
console.log(pool.length,pool.slice(0,3));
const sets=new Set();
for(const a of pool.slice(0,4))for(let t=a.t-4;t<=a.t+4;t++)for(let k=Math.max(a.knee-12,0);k<=a.knee+12;k+=4){
 const key=JSON.stringify([t,k,a.rad,a.kind]);if(sets.has(key))continue;sets.add(key);pool.push(test(t,k,a.rad,a.kind));
}
pool.sort((a,b)=>a.loss-b.loss);
console.log(pool.length,pool.slice(0,3));
if(process.argv[6])fs.writeFileSync(process.argv[6],JSON.stringify({cfg,train,inputs:samples.map(o=>[o.key,o.n,digest(o.z)]),pool},null,1),{flag:'wx'});