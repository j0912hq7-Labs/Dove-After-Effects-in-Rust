'use strict';
// Numeric checks for same-frame comparisons. No decoded image leaves the
// process. They flag where to look; they do not infer product acceptance.
const A=require('node:assert/strict');
const W=640,H=360,N=W*H;
const round=(v,d=4)=>Number.isFinite(v)?Number(v.toFixed(d)):null;
const median=values=>values.length?values.slice().sort((a,b)=>a-b)[values.length>>1]:null;
const angleTables=new Map();
function luma(rgb) {
 A.equal(rgb.length,N*3);
 const y=new Uint8Array(N);
 for(let i=0,j=0;i<N;i++,j+=3)y[i]=(54*rgb[j]+183*rgb[j+1]+19*rgb[j+2]+128)>>8;
 return y;
}
function effectiveLevels(counts){
 const sum=counts.reduce((a,b)=>a+b,0);if(!sum)return null;
 let entropy=0;
 for(const n of counts)if(n)entropy-=n/sum*Math.log2(n/sum);
 return round(2**entropy,2);
}
// Strong repeated horizontal or vertical edges indicate a regular grid.
// Evaluate the line projection at all integer spatial frequencies. Prefer
// the fundamental when a harmonic is almost as strong.
function pitch(values){
 const n=values.length,sum=values.reduce((a,b)=>a+b,0);
 if(!sum)return {cells:null,spacing:null,coherence:0};
 let table=angleTables.get(n);
 if(!table){
  const cs=new Float64Array(n),sn=new Float64Array(n);
  for(let i=0;i<n;i++){cs[i]=Math.cos(i*2*Math.PI/n);sn[i]=Math.sin(i*2*Math.PI/n);}
  angleTables.set(n,table=[cs,sn]);
 }
 const [cs,sn]=table,spectrum=[];
 for(let cells=5;cells<=n/2;cells++){
  let a=0,b=0;
  for(let i=1,j=cells;i<n;i++,j=(j+cells)%n){
   a+=values[i]*cs[j];b+=values[i]*sn[j];
  }
  spectrum.push({cells,v:Math.hypot(a,b)/sum});
 }
 const max=Math.max(...spectrum.map(x=>x.v)),best=spectrum.find(x=>x.v>=max*.92);
 return {cells:best.v>=.13?best.cells:null,spacing:best.v>=.13?round(n/best.cells,2):null,coherence:round(best.v)};
}
function region(){return {n:0,y:0,total:0,headroom:0,warmth:0};}
function finish(r){
 return {pixels:r.n,meanY:round(r.y/r.n),meanAbsY:round(r.total/r.n),
  headroom:round(r.y/r.headroom),redMinusBlue:round(r.warmth/r.n)};
}
function metric(raw,fx,grid=false) {
 const src=luma(raw),dst=luma(fx),center=region(),corner=region(),all=region();
 const col=new Float64Array(W),row=new Float64Array(H),hist=new Uint32Array(256);
 let shadow=0,bright=0,bloom=0,dark=0,ex=0,ey=0,edge0=0,change=0,
   warm=0,gain=0,gainX=0,gainY=0,saturated=0,clip0=0,chroma=0,rawChroma=0;
 for(let y=0,j=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++,j+=3){
  const xx=2*(x+.5)/W-1,yy=2*(y+.5)/H-1,z=xx*xx+yy*yy;
  const a=src[i],b=dst[i],d=b-a,e=Math.abs(d);
  const r=fx[j]-raw[j],g=fx[j+1]-raw[j+1],blue=fx[j+2]-raw[j+2];
  const ab=Math.abs(r)+Math.abs(g)+Math.abs(blue);
  change+=ab;warm+=r-blue;
  all.n++;all.y+=d;all.total+=e;all.warmth+=r-blue;all.headroom+=255-a;
  const zone=z<.08?center:z>1.25?corner:null;
  if(zone){zone.n++;zone.y+=d;zone.total+=e;zone.warmth+=r-blue;zone.headroom+=255-a;}
  hist[fx[j+1]]++;
  if(d>0){gain+=d;gainX+=d*(x+.5);gainY+=d*(y+.5);}
  if(a>178){bright++;bloom+=d;}else if(a<73){shadow++;dark+=d;}
  saturated+=b>=251;clip0+=a>=251;
  chroma+=Math.max(fx[j],fx[j+1],fx[j+2])-Math.min(fx[j],fx[j+1],fx[j+2]);
  rawChroma+=Math.max(raw[j],raw[j+1],raw[j+2])-Math.min(raw[j],raw[j+1],raw[j+2]);
  if(x){
   const v=Math.abs(b-dst[i-1]);col[x]+=v;ex+=v;
   edge0+=Math.abs(a-src[i-1]);
  }
  if(y){
   const v=Math.abs(b-dst[i-W]);row[y]+=v;ey+=v;
   edge0+=Math.abs(a-src[i-W]);
  }
 }
 return {all:finish(all),center:finish(center),corner:finish(corner),mae:round(change/N/3),warmth:round(warm/N),
  bright:round(bloom/bright),shadow:round(dark/shadow),clipDelta:round((saturated-clip0)/N,6),
  lightX:round(gainX/gain/W),lightY:round(gainY/gain/H),edgeRatio:round((ex+ey)/edge0),xSlope:round(ex/(N-H)),ySlope:round(ey/(N-W)),
  chromaDelta:round((chroma-rawChroma)/N),greenLevels:effectiveLevels(hist),distinctGreen:hist.filter(n=>n>0).length,
  grid:grid?{x:pitch(col),y:pitch(row)}:null};
}
// Texture tracking on a sparse lattice. Patches without enough texture or
// correlation have no estimated direction. Large displacements can saturate
// the finite search window, so preserve support counts and the boundary flag.
function displacement(raw,fx){
 const a=luma(raw),b=luma(fx),offsets=[];
 for(let i=-6;i<=6;i+=2)for(let j=-6;j<=6;j+=2)offsets.push(i*W+j);
 const count=offsets.length;
 let eligible=0,stable=0,boundary=0;
 const dx=[],dy=[],motion=[],residual=[],scores=[];
 for(let y=33;y<H-32;y+=49)for(let x=33;x<W-32;x+=54){
  const p=y*W+x;
  let a1=0,a2=0;
  for(const k of offsets){const v=a[p+k];a1+=v;a2+=v*v;}
  const energy=a2-a1*a1/count;
  if(energy<12*12*count)continue;
  eligible++;
  const match=(u,v)=>{
   let sum=0,sq=0,mul=0;const q=p+v*W+u;
   for(let j=0;j<count;j++){const k=offsets[j],n=b[q+k];sum+=n;sq+=n*n;mul+=a[p+k]*n;}
   const e=sq-sum*sum/count;
   return e>16*count?(mul-a1*sum/count)/Math.sqrt(energy*e):-1;
  };
  let base=match(0,0),best=base,ux=0,uy=0;
  for(let v=-24;v<=24;v+=3)for(let u=-24;u<=24;u+=3){
   const c=match(u,v);if(c>best){best=c;ux=u;uy=v;}
  }
  const x0=ux,y0=uy;
  for(let v=y0-2;v<=y0+2;v++)for(let u=x0-2;u<=x0+2;u++){
   const c=match(u,v);if(c>best){best=c;ux=u;uy=v;}
  }
  if(best<.78)continue;
  scores.push(best);
  if(best<base+.05){stable++;continue;}
  if(Math.abs(ux)>=24||Math.abs(uy)>=24)boundary++;
  dx.push(ux);dy.push(uy);motion.push(Math.hypot(ux,uy));
 }
 const mx=median(dx),my=median(dy);
 for(let i=0;i<dx.length;i++)residual.push(Math.hypot(dx[i]-mx,dy[i]-my));
 return {eligible,supported:scores.length,stable,changed:motion.length,boundary,correlation:round(median(scores)),
  medianX:mx,medianY:my,medianShift:round(median(motion)),deviation:round(median(residual)),search:26};
}
function signature(raw,fx){
 A.equal(raw.length,N*3);A.equal(fx.length,N*3);
 const samples=[];
 for(let y=3;y<H;y+=8)for(let x=3;x<W;x+=8){
  const i=(y*W+x)*3;
  for(let k=0;k<3;k++)samples.push(fx[i+k]-raw[i+k]);
 }
 return Int16Array.from(samples);
}
function compare(a,b) {
 A.equal(a.length,b.length);
 let x=0,y=0,p=0,e=0;
 for(let i=0;i<a.length;i++){x+=a[i]*a[i];y+=b[i]*b[i];p+=a[i]*b[i];e+=Math.abs(a[i]-b[i]);}
 return {direction:round(p/Math.sqrt(x*y),6),difference:round(e/a.length),energyRatio:round(Math.sqrt(x/y))};
}
module.exports={W,H,N,luma,metric,displacement,compare,signature,pitch,effectiveLevels,round};

