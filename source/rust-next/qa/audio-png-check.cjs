'use strict';
// Independent 8-bit RGBA PNG decode, per-pixel brightness and QA marker tracking.
// No image file is modified. The luma coefficients match qa/pixel-proof.
const z=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function paeth(a,b,c){
 const p=a+b-c;
 const x=Math.abs(p-a),y=Math.abs(p-b),w=Math.abs(p-c);
 return x<=y&&x<=w?a:y<=w?b:c;
}
function decode(png){
 assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
 const compressed=[];
 const w=640,h=360,row=w*4,len=(row+1)*h;
 let at=8,done=false;
 while(at+12<=png.length){
  const n=png.readUInt32BE(at),type=png.toString('ascii',at+4,at+8);
  assert(n<=8*1024*1024&&at+n+12<=png.length);
  const data=png.subarray(at+8,at+8+n);
  assert.equal(z.crc32(png.subarray(at+4,at+n+8)),png.readUInt32BE(at+8+n),'chunk CRC '+type);
  if(at===8)assert.equal(type,'IHDR');
  if(type==='IHDR'){
   assert.equal(at,8);assert.equal(data.length,13);
   assert.equal(data.readUInt32BE(0),w);assert.equal(data.readUInt32BE(4),h);
   assert.equal(data.toString('hex',8),'0806000000');
  }
  if(type==='IDAT')compressed.push(data);
  at+=12+n;
  if(type==='IEND'){assert.equal(n,0);done=true;break;}
 }
 assert(done&&at===png.length&&compressed.length>0);
 const raw=z.inflateSync(Buffer.concat(compressed),{maxOutputLength:len});
 assert.equal(raw.length,len);
 const pic=Buffer.alloc(w*h*4);
 let i=0,j=0;
 for(let y=0;y<h;y++){
  const filter=raw[i++];assert.ok(filter<=4);
  for(let x=0;x<row;x++,i++,j++){
   const l=x>=4?pic[j-4]:0,u=y?pic[j-row]:0,c=x>=4&&y?pic[j-row-4]:0;
   const prior=filter===4?paeth(l,u,c):filter===3?(l+u)>>1:filter===2?u:filter===1?l:0;
   pic[j]=(raw[i]+prior)&255;
  }
 }
 return pic;
}
function stats(a,b){
 let bright=0,alpha=0,gaps=0,changed=0,total=0;
 for(let i=0;i<a.length;i+=4){
  const d0=b[i]-a[i],d1=b[i+1]-a[i+1],d2=b[i+2]-a[i+2];
  bright+=2126*d0+7152*d1+722*d2;
  if(d0||d1||d2){changed++;total+=Math.abs(d0)+Math.abs(d1)+Math.abs(d2);}
  if(b[i+3]!==a[i+3])alpha++;
  if(b[i+3]<a[i+3])gaps++;
 }
 const count=a.length/4;
 return {ref:sha(a),dest:sha(b),dY:bright/(count*10000),changed,alpha,gaps,mae:total/(count*3)};
}
// Each precomp contains one solid marker. Use the dominant red-minus-blue
// level as the neutral background. Track the warm or cool side separately.
// Ignore points within 20 code values of the background or alpha below 250.
function track(data){
 const hist=new Uint32Array(511);
 for(let i=0;i<data.length;i+=4)hist[255+data[i]-data[i+2]]++;
 let mode=0;
 for(let i=1;i<hist.length;i++)if(hist[i]>hist[mode])mode=i;
 const marks=[];
 for(const sign of [1,-1]){
  let weight=0,sx=0,sy=0,n=0;
  const top=sign===1?0:180,left=sign===1?0:320;
  for(let y=top;y<top+180;y++)for(let x=left;x<left+320;x++){
   const i=(y*640+x)*4;
   const d=sign*(255+data[i]-data[i+2]-mode);
   if(d<20||data[i+3]<250)continue;
   weight+=d;sx+=d*(x+.5);sy+=d*(y+.5);n++;
  }
  if(n>=40)marks.push({side:sign===1?'A':'B',x:sx/weight,y:sy/weight,n});
 }
 return marks;
}
module.exports={decode,stats,track,sha};
