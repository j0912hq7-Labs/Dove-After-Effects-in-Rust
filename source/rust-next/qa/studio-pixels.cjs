'use strict';
// Disk-only processing for the 640×360 native QA capture. Downsample each
// frame in linear light, before laying out the cells, so neighboring frames
// can never contaminate the kernel. The sheet preserves chronological order.
const z=require('node:zlib'),a=require('node:assert/strict');
const png=require('../Dove/js/png.js');
const {sha,profile}=require('./studio-assets.cjs');
const W=640,H=360,[w,h]=profile.cell,columns=6,count=12;
const layout={source:[W,H],width:w*columns,height:h*(count/columns),cell:[w,h],columns,count,fps:30};
const transfer=Float32Array.from({length:65536},(_,index)=>{
 const v=index/65535;
 return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
});
const display=Uint8Array.from({length:65536},(_,index)=>{
 const v=index/65535;
 return Math.round((v<=.0031308?v*12.92:(1.055*Math.pow(v,1/2.4)-.055))*255);
});
const sinc=t=>Math.abs(t)<1e-10?1:Math.sin(t*Math.PI)/(t*Math.PI);
function table(n,m,stride){
 const scale=n/m;
 return Array.from({length:m},(_,i)=>{
  const mid=(i+.5)*scale-.5;
  const offsets=[],weights=[];
  let total=0;
  for(let j=Math.ceil(mid-3*scale);j<=Math.floor(mid+3*scale);j++){
   const d=(mid-j)/scale,v=sinc(d)*sinc(d/3);
   offsets.push(Math.min(n-1,Math.max(0,j))*stride);
   weights.push(v);total+=v;
  }
  return [Int32Array.from(offsets),Float32Array.from(weights,v=>v/total)];
 });
}
const horizontal=table(W,w,3),vertical=table(H,h,3*w);
// An AE cutout-only export can store RGB premultiplied against black in
// encoded space. Only accept this path with an exact opaque reference and
// verify every channel, even at alpha zero. The original PNG is untouched.
function convert(pic,linear=true,checker=false,straightRef=null) {
 a.equal(pic.width,W);a.equal(pic.height,H);
 const {data,depth,channels:c}=pic;
 a([8,16].includes(depth)&&[3,4].includes(c));
 if(straightRef!==null){
  a(checker&&depth===8&&c===4&&Buffer.isBuffer(straightRef)&&straightRef.length===W*H*3,
    'premultiplied cutout needs the full 8-bit reference');
 }
 const max=depth===16?65535:255,step=depth===16?1:257;
 const rgb=Buffer.allocUnsafe(W*H*3),light=linear?new Float32Array(W*H*3):null;
 let translucent=0,transparent=0,minimum=max,maximum=0;
 for(let j=0,i=0;j<data.length;j+=c){
  const code=c===4?data[j+3]:max,alpha=code/max;
  minimum=Math.min(minimum,code);maximum=Math.max(maximum,code);
  // Background appears only in the derived cutout thumbnail. Native alpha,
  // raw comparisons and all other effects keep their original treatment.
  const px=j/c,x=px%W,y=Math.floor(px/W);
  const matte=checker&&alpha<1?(1-alpha)*transfer[((Math.floor(x/28)+Math.floor(y/28))%2?121:88)*257]:0;
  if(alpha<1)translucent++;
  if(!alpha)transparent++;
  for(let channel=0;channel<3;channel++,i++){
   let color=data[j+channel];
   if(straightRef!==null){
    const straight=straightRef[i];
    if(color!==Math.round(straight*code/255))throw Error('cutout RGB mismatched at channel '+i);
    color=straight;
   }
   const quantized=color*step;
   const value=transfer[quantized]*alpha;
   if(linear)light[i]=value+matte;
   rgb[i]=alpha===1?Math.round(quantized/257):display[Math.round(value*65535)];
  }
 }
 return {rgb,light,transparent,translucent,alpha:{depth,min:minimum,max:maximum}};
}
function resize(src){
 const temp=new Float32Array(w*H*3),out=Buffer.allocUnsafe(w*h*3);
 for(let x=0;x<w;x++){
  const [offsets,weights]=horizontal[x];
  for(let y=0;y<H;y++){
   const start=y*W*3;
   let r=0,g=0,b=0;
   for(let t=0;t<weights.length;t++){
    const index=start+offsets[t],k=weights[t];
    r+=src[index]*k;g+=src[index+1]*k;b+=src[index+2]*k;
   }
   const i=(y*w+x)*3;
   temp[i]=r;temp[i+1]=g;temp[i+2]=b;
  }
 }
 for(let y=0;y<h;y++){
  const [offsets,weights]=vertical[y];
  for(let x=0;x<w*3;x++){
   let v=0;
   for(let t=0;t<weights.length;t++)v+=temp[offsets[t]+x]*weights[t];
   out[y*3*w+x]=display[Math.min(65535,Math.max(0,Math.round(v*65535)))];
  }
 }
 return out;
}
function delta(one,two){
 a.equal(one.length,two.length);
 let total=0,maximum=0,different=0;
 for(let i=0;i<one.length;i++){
  const v=Math.abs(one[i]-two[i]);
  if(v>maximum)maximum=v;
  if(v)different++;
  total+=v;
 }
 return {mae:total/one.length,maximum,different};
}
function correlation(one,two){
 a.equal(one.length,two.length);
 let sx=0,sy=0,xx=0,yy=0,xy=0;
 for(let i=0;i<one.length;i+=3){
  const x=one[i]+2*one[i+1]+one[i+2],y=two[i]+2*two[i+1]+two[i+2];
  sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
 }
 const n=one.length/3;
 return (xy*n-sx*sy)/Math.sqrt((xx*n-sx*sx)*(yy*n-sy*sy));
}
function chunk(kind,data){
 const buf=Buffer.allocUnsafe(12+data.length);
 buf.writeUInt32BE(data.length,0);
 buf.write(kind,4,4,'ascii');data.copy(buf,8);
 buf.writeUInt32BE(z.crc32(buf.subarray(4,-4)),buf.length-4);
 return buf;
}
function encodeRGB(width,height,data){
 a.equal(data.length,width*height*3);
 const head=Buffer.alloc(13);head.writeUInt32BE(width);head.writeUInt32BE(height,4);head[8]=8;head[9]=2;
 const stride=width*3,raw=Buffer.allocUnsafe((stride+1)*height);
 for(let y=0;y<height;y++){
  // RGB Paeth prediction keeps the lossless footprint small.
  const k=(stride+1)*y;
  raw[k]=4;
  for(let x=0;x<stride;x++){
   const i=y*stride+x,l=x<3?0:data[i-3],u=y===0?0:data[i-stride],d=x<3||y===0?0:data[i-stride-3];
   const dl=Math.abs(u-d),du=Math.abs(l-d),dd=Math.abs(l+u-2*d);
   raw[k+1+x]=data[i]-(dl<=du&&dl<=dd?l:du<=dd?u:d);
  }
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('sRGB',Buffer.of(0)),
   chunk('IDAT',z.deflateSync(raw,{level:8})),chunk('IEND',Buffer.alloc(0))]);
}
function sheet(cells){
 a.equal(cells.length,count);
 const {width,height}=layout;
 const bytes=Buffer.allocUnsafe(width*height*3);
 for(const [i,cell]of cells.entries()){
  a.equal(cell.length,w*h*3);
  for(let row=0;row<h;row++)cell.copy(bytes,((Math.floor(i/columns)*h+row)*width+(i%columns)*w)*3,row*w*3,(row+1)*w*3);
 }
 const data=encodeRGB(width,height,bytes);
 const output=png.decode(data);
 a.deepEqual([output.width,output.height,output.depth,output.channels],[width,height,8,3]);
 a.equal(sha(output.data),sha(bytes));
 return data;
}
module.exports={layout,convert,resize,delta,correlation,sheet,encodeRGB};
