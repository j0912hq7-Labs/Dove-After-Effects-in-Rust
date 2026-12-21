'use strict';
// Offline arithmetic reference only. No filesystem, host API, image export or
// render promises. F32 rounding is explicit at each Rust operation. The caller
// must establish an eligible, opaque reference before trying a candidate mode.
const A=require('node:assert/strict');
function checkSize(w,h){
 A(Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>=16&&h>=16&&w<=1280&&h<=1280&&w*h<=262144);
}
const modes=['repeat','zero','first','second','wide'];
function padBlur(w,h,a,b){
 // Both box convolutions have finite support. A halo of the SECOND
 // radius is enough to retain light from the first pass at the edge.
 const W=w+2*b,H=h+2*b,big=new Float32Array(W*H),other=new Float32Array(W*H);
 return input=>{
  big.fill(0);
  for(let j=0;j<h;j++)big.set(input.subarray(j*w,(j+1)*w),(j+b)*W+b);
  for(const r of [a,b]){
   blur(big,other,W,H,r,false,true);
   blur(other,big,W,H,r,true,true);
  }
  for(let j=0;j<h;j++)input.set(big.subarray((j+b)*W+b,(j+b)*W+b+w),j*w);
  return input;
 };
}

const F=Math.fround,R=Math.round;
const mul=(x,y)=>F(F(x)*F(y));
function strength(m,b){
 const q=mul(b,.01);
 return mul(mul(mul(mul(m,.01),.63),q),F(F(.48)+mul(.52,q)));
}
function blur(a,b,w,h,r,vertical,zero){
 const [n,m,step,skip]=vertical?[h,w,w,1]:[w,h,1,w],inv=F(1/(2*r+1));
 for(let k=0;k<m;k++){
  const o=k*skip;let sum=zero?0:F(a[o]*r);
  for(let j=0;j<=r;j++)sum=F(sum+a[o+step*j]);
  for(let j=0;j<n;j++){
   b[o+step*j]=F(sum*inv);
   const l=j-r,u=j+1+r;
   const past=l<0?(zero?0:a[o]):a[o+l*step];
   const next=u>=n?(zero?0:a[o+(n-1)*step]):a[o+u*step];
   sum=F(sum+F(next-past));
  }
 }
}
function kernel(w,h,seed,raw,confirmed,mode){
 checkSize(w,h); A(modes.includes(mode));A.equal(raw.length,w*h*4);A.equal(confirmed.length,w*h*4);
 for(let i=3;i<raw.length;i+=4)A(raw[i]===255&&confirmed[i]===255);
 const total=w*h,output=new Uint8Array(total*4),line=new Float32Array(total),mask=new Float32Array(total);
 const rgb=seed.lightColor.slice(0,3).map(c=>R(mul(c,255))),safe=!!seed.highlightSafe;
 const radii=[.017,.010].map(v=>Math.max(1,Math.min(w-1,h-1,R(mul(w,v)))));
 const wide=mode==='wide'?padBlur(w,h,...radii):null;
 const m0=F(seed.master),f0=F(seed.flash),b0=F(seed.bloom),g0=strength(m0,b0);
 return (m,f,b)=>{
  m=F(m);f=F(f);b=F(b);
  if(![m,f,b].every(Number.isFinite)||m<0||m>200||f<0||f>100||b<0||b>100)return null;
  const count=+(m!==m0)+ +(f!==f0)+ +(b!==b0);
  if(!count)return confirmed;
  if(count>1)return null;
  if(m===0)return raw;
  const g=strength(m,b),align=b0!==b&&g0>=F(.085),ratio=align?F(g/g0):1;
  if(g>F(.20)&&!align)return null;
  const opacity=R(mul(255,Math.min(1,mul(m,mul(f,.000075)))));
  const add=rgb.map(k=>R(F(k*opacity/255)));
  for(let i=0;i<total;i++){
   for(let c=0;c<3;c++){
    const j=i*4+c,v=raw[j],p=add[c];
    output[j]=safe?R(F(v+mul(p,F(1-F(v/255))))):Math.min(255,v+p);
   }
   output[i*4+3]=255;
  }
  if(!g)return output;
  for(let c=0;c<3;c++){
   for(let i=0;i<total;i++)mask[i]=255*Math.max(0,Math.min(1,(output[4*i+c]-144)/32));
   if(wide)wide(mask);
   else for(let pass=0;pass<2;pass++){
    const zero=mode==='zero'||mode==='first'&&pass===0||mode==='second'&&pass===1;
    blur(mask,line,w,h,radii[pass],false,zero);
    blur(line,mask,w,h,radii[pass],true,zero);
   }
   for(let i=0;i<total;i++){
    const j=4*i+c,s=output[j],ref=confirmed[j];
    let v=F(s+mul(g,mask[i]));
    if(align){
     if(ref<255)v=F(s+mul(Math.max(0,ref-s),ratio));
     else if(ratio>=1)v=255;
     else v=Math.max(v,F(s+mul(255-s,ratio)));
    }
    output[j]=Math.max(0,Math.min(255,R(v)));
   }
  }
  return output;
 };
}

function compare(truth,pred,w,h){
 checkSize(w,h);A.equal(truth.length,w*h*4);A.equal(pred.length,truth.length);
 const counts=new Uint32Array(256),bands=Array.from({length:5},()=>({samples:0,abs:0,gt8:0,peak:0}));
 let max=0,sum=0,over=0,under=0,peakAt=null,n=3*w*h;
 for(let i=0;i<w*h;i++){
  const x=i%w,y=Math.floor(i/w),r=Math.min(x,y,w-1-x,h-1-y),bucket=bands[Math.min(r,4)];
  const j=i*4;A.equal(pred[j+3],truth[j+3]);A.equal(pred[j+3],255);
  for(let c=0;c<3;c++){
   const e=pred[j+c]-truth[j+c],d=Math.abs(e);
   sum+=d;counts[d]++;bucket.samples++;bucket.abs+=d;bucket.peak=Math.max(bucket.peak,d);
   if(d>max){max=d;peakAt={x,y,c:'RGB'[c],sign:e>0?1:-1};}
   if(d>8){bucket.gt8++;if(e>0)over++;else under++;}
  }
 }
 let total=0;const p99=counts.findIndex(v=>(total+=v)>=n*.99);
 return {n,mae:sum/n,max,p99,over,under,gt8:over+under,peakAt,bands};
}
module.exports={modes,blur,padBlur,kernel,compare};
