'use strict';
const fs=require('node:fs'),p=require('node:path'),png=require('../Dove/js/png.js'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [id,rev,tag,act='fit']=process.argv.slice(2),dir=p.join(process.env.DOVE_LAB,id,'pending','flash-draft',rev,tag);
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(p.join(dir,f+'.json'),'utf8'));
const r=read('complete'),start=read('start'),cfg=start.start.p;
assert.equal(r.content,rev);assert.equal(start.source,r.source);
const decode=(name,sha)=>{const buf=fs.readFileSync(p.join(dir,name+'.png'));assert.equal(digest(buf),sha);const pic=png.decode(buf);assert.equal(pic.channels,4);assert.equal(pic.depth,8);return pic;};
const raw=decode('raw',r.raw.sha),base=decode('baseline',r.base.sha);
const {width:w,height:h}=raw,N=w*h,a=raw.data;
const observations=r.observed.map(o=>{const b=decode(o.g,o.view.sha);assert.equal(b.width,w);assert.equal(b.height,h);assert.deepEqual(o.host,o.values);assert.equal(o.uid,start.init.live.uid);assert.equal(o.events.length,2);return {...o,z:b.data}});
const sat=x=>Math.min(1,Math.max(0,x));
const entries=(act==='fit') ? observations.filter(o=>o.key==='flash'&&[0,10,25,40,55,75,90].includes(o.n)) : observations;
let crops=entries.map(o=>{
 let [m,f,v,s]=o.values,cc=cfg.lightColor.map(x=>x*m*f*.000075);
 const source=new Float32Array(N*3),lum=new Float32Array(N);
 for(let i=0;i<N;i++){
  for(let k=0;k<3;k++){
   const u=a[i*4+k];source[i*3+k]=Math.min(255,u+cc[k]*(s?255-u:255));
  }
 }
 const glow=m*.01*.63*v*.01*(.48+.0052*v);
 return {o,source,lum,glow};
});
function sum3(x,y,z){return x+y+z;}
const tmp=new Float32Array(N),mask=new Float32Array(N*3),gains=new Float32Array(N*3);
function box(src,dst,width,height,step,b,count,add=0){
 const dp=step===1?width:1;
 for(let line=0,lineOffset=add;line<height;line++,lineOffset+=dp){
  let sum=0;
  for(let i=-b;i<=b;i++)sum+=src[lineOffset+Math.min(width-1,Math.max(0,i))*step];
  for(let at=0,pos=lineOffset;at<width;at++,pos+=step) {
   dst[pos]=sum/(2*b+1);
   sum+=src[lineOffset+Math.min(width-1,at+b+1)*step]-src[lineOffset+Math.max(0,at-b)*step];
  }
 }
}
function luma(method,R,G,B){
 if(method==='pal')return R*.299+G*.587+B*.114;
 if(method==='hd')return R*.2126+G*.7152+B*.0722;
 if(method==='max')return Math.max(R,G,B);
 if(method==='mean')return (R+G+B)/3;
 return G;
}
function test(opt){
 const {threshold,radius,method,knee,color}=opt;
 let err=0,count=0,mx=0,scores=[];
 for(let {o,source:S,lum,glow} of crops){
  for(let i=0;i<N;i++){
   const R=S[i*3],G=S[i*3+1],B=S[i*3+2],v=luma(method,R,G,B);
   const q=knee===0?+(v>=threshold):sat(.5+(v-threshold)/knee);
   for(let c=0;c<3;c++)mask[c*N+i]=q*(color===0?255:color===1?S[i*3+c]:Math.min(255,S[i*3+c]*255/threshold));
  }
  for(let c=0;c<3;c++){
   let src=mask.subarray(c*N,c*N+N),dst=gains.subarray(c*N,c*N+N);
   for(let b of radius) {
    box(src,tmp,w,h,1,b);
    box(tmp,dst,h,w,w,b);src=dst;
   }
  }
  let mae=0,diffs=new Uint32Array(256),d=0,peak=0;
  for(let i=0;i<N;i++){
   for(let k=0;k<3;k++){
    const actual=o.z[i*4+k],pred=Math.min(255,Math.round(S[i*3+k]+glow*gains[k*N+i]));
    let u=Math.abs(actual-pred);mae+=u;d+=actual-pred;mx=Math.max(mx,u);peak=Math.max(peak,u);diffs[u]++;
   }
  }
  let q99=0;for(let n=0;n<N*3*.99;){n+=diffs[q99];if(n<N*3*.99)q99++;}
  scores.push([o.g,mae/N/3,q99,peak,d/N/3]);
  err+=mae;count+=N*3;
 }
 return {opt,err:err/count,mx,mean99:scores.reduce((u,v)=>u+v[2],0)/scores.length,scores};
}
if(require.main===module){
 let results=[];
 if(act==='fit'){
 for(let radius of [[1,2],[1,1,1],[2,2]])for(let color of [0,2])for(let knee of [8,24,40,56,72])for(let threshold of [155,160,165])for(let method of ['pal','hd','mean','max','green']){
 results.push(test({threshold,radius,method,knee,color}));}
 results.sort((a,b)=>a.err-b.err);console.log(JSON.stringify(results.slice(0,6).map(({scores,...rest})=>rest)));
 }else{
 const choice=JSON.parse(process.argv[6]);const r=test(choice);console.log(JSON.stringify({...r,scores:r.scores.filter(q=>/-0(55|01|10|25|00|40|90)|-100/.test(q[0]))}));
 }
}
module.exports={test,read,observations,base,raw,cfg,digest,r,w,h};
