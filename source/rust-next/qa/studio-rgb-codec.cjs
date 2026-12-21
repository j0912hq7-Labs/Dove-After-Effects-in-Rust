'use strict';
// Independent decoder for the generated 384x192 calibration charts only.
// No color conversion, network, CEP, child process or file writes.
const A = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {inflateSync}=require('node:zlib'), {createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const points={black:48,white:95,grey:144,high:240,negative:336,rim:382};
const floats=['black','grey','high','negative'];
const table=Uint32Array.from({length:256},(_,i)=>{
  let v=i;
  for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);
  return v;
});
function crc(b,a,end){
  let v=0xffffffff;
  for(let n=a;n<end;n++)v=table[(v^b[n])&255]^(v>>>8);
  return (v^0xffffffff)>>>0;
}
function safeFile(dir,name,limit=4<<20){
  A.match(name,/^[A-Za-z0-9_-]+(?:\.(?:check|intent|receipt))?\.(png|json|cjs|jsx|js|wasm)$/);
  const parent=fs.lstatSync(dir); A.ok(parent.isDirectory()&&!parent.isSymbolicLink());
  const file=path.join(dir,name), before=fs.lstatSync(file);
  A.ok(before.isFile()&&!before.isSymbolicLink()&&before.nlink===1&&before.size>0&&before.size<=limit);
  const fd=fs.openSync(file,'r');
  try{
    const matches=s=>s.isFile()&&s.dev===before.dev&&s.ino===before.ino&&s.size===before.size&&
      s.nlink===1&&s.mtimeMs===before.mtimeMs&&s.ctimeMs===before.ctimeMs;
    A.ok(matches(fs.fstatSync(fd)));
    const bytes=Buffer.alloc(before.size);
    let offset=0;
    while(offset<bytes.length){
      const n=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
      A.ok(n>0); offset+=n;
    }
    A.ok(matches(fs.fstatSync(fd))&&matches(fs.lstatSync(file)));
    return bytes;
  }finally{fs.closeSync(fd);}
}
const json=(dir,name)=>JSON.parse(safeFile(dir,name,16<<20).toString('utf8').replace(/^\uFEFF/,''));
function unfilter(b,stride,h,bpp){
  A.equal(b.length,(stride+1)*h);
  const result=Buffer.alloc(stride*h);
  for(let y=0;y<h;y++){
    const f=b[y*(stride+1)]; A.ok(f<=4);
    for(let x=0;x<stride;x++){
      const at=y*stride+x;
      const left=x<bpp?0:result[at-bpp],up=y?result[at-stride]:0;
      const corner=x<bpp||!y?0:result[at-bpp-stride];
      let pred=0;
      if(f===1)pred=left;
      if(f===2)pred=up;
      if(f===3)pred=(left+up)>>>1;
      if(f===4){
        const pa=Math.abs(up-corner),pb=Math.abs(left-corner),pc=Math.abs(left+up-2*corner);
        pred=pa<=pb&&pa<=pc?left:pb<=pc?up:corner;
      }
      result[at]=(b[y*(stride+1)+1+x]+pred)&255;
    }
  }
  return result;
}
function decode(bytes){
  A.ok(Buffer.isBuffer(bytes)&&bytes.length>=68&&bytes.length<=4<<20);
  A.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const chunks=[],parts=[],color={};
  let depth=0,width=0,height=0,c=0,done=false,pos=8,ended=false;
  while(pos<bytes.length){
    A.ok(!done&&pos+12<=bytes.length);
    const n=bytes.readUInt32BE(pos),type=bytes.toString('latin1',pos+4,pos+8),e=pos+8+n;
    A.match(type,/^[A-Za-z]{4}$/); A.ok(e+4<=bytes.length);
    A.equal(crc(bytes,pos+4,e),bytes.readUInt32BE(e),'PNG CRC '+type);
    const data=bytes.subarray(pos+8,e);
    if(!chunks.length)A.equal(type,'IHDR');
    if(type==='IHDR'){
      A.equal(chunks.length,0); A.equal(n,13);
      width=data.readUInt32BE(0); height=data.readUInt32BE(4); depth=data[8];
      A.deepEqual([width,height],[384,192],'calibration chart only');
      A.ok(depth===8||depth===16); A.ok([2,6].includes(data[9]));
      c=data[9]===6?4:3; A.equal(data.toString('hex',10),'000000');
    }else if(type==='IDAT'){
      A.ok(!ended);parts.push(data);
    }else if(type==='IEND'){
      A.equal(n,0); A.ok(parts.length); done=true;
    }else{
      if(parts.length)ended=true;
      A.ok(type[0]===type[0].toLowerCase()||type==='PLTE','unknown critical PNG chunk');
      A.notEqual(type,'tRNS','unsupported alpha extension');
      if(['cHRM','gAMA','sRGB','iCCP','cICP','mDCv','cLLi','sBIT'].includes(type)){
        A.ok(!color[type]);color[type]={bytes:n,sha:sha(data)};
        if(type==='gAMA'){A.equal(n,4);color[type].gamma=data.readUInt32BE(0)/100000;}
      }
    }
    chunks.push(type);pos=e+4;
  }
  A.ok(done&&pos===bytes.length);
  const step=c*depth/8,stride=width*step,length=(stride+1)*height,compressed=Buffer.concat(parts);
  const packed=inflateSync(compressed,{maxOutputLength:length,info:true});
  A.equal(packed.engine.bytesWritten,compressed.length);
  const raw=unfilter(packed.buffer,stride,height,step),max=2**depth-1;
  const data=depth===8?new Uint8Array(raw):new Uint16Array(width*height*c);
  if(depth===16)for(let i=0;i<data.length;i++)data[i]=raw.readUInt16BE(i*2);
  function code(x,y=96){
    A.ok(Number.isSafeInteger(x)&&x>=0&&x<width&&Number.isSafeInteger(y)&&y>=0&&y<height);
    const i=(width*y+x)*c;return [data[i],data[i+1],data[i+2],c===4?data[i+3]:max];
  }
  const samples=Object.fromEntries(Object.entries(points).map(([k,x])=>[k,code(x).map(v=>v/max)]));
  return {width,height,depth,channels:c,data,max,chunks,color,samples,code,sha:sha(bytes)};
}
function sample(stamp,expected,text,error){
  A.match(stamp,/^[a-f0-9]{12}$/); A.equal(error,'');
  A.ok(text.startsWith(stamp+'|')); A.ok(expected.length>=1&&expected.length<=2);
  const values=text.slice(stamp.length+1).split(',');
  A.equal(values.length,expected.length*4);
  const nums=values.map(s=>{A.match(s,/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i);const v=Number(s);A.ok(Number.isFinite(v));return v;});
  return Object.fromEntries(expected.map((x,i)=>{
    const key=Object.keys(points).find(k=>points[k]===x);A.ok(key);
    return [key,nums.slice(i*4,i*4+4)];
  }));
}
function compare(samples,reference,gain){
  A.ok(gain===1||gain===10);
  let kept=0,negative=0,above=0,worst=0,alphaError=0,negativeLoss=0,aboveLoss=0;
  for(const name of Object.keys(reference)){
    const from=samples[name],to=reference[name];A.ok(Array.isArray(from)&&from.length===4&&to.length===4);
    A.ok(from.every(Number.isFinite)&&to.every(Number.isFinite));
    alphaError=Math.max(alphaError,Math.abs(to[3]-from[3]));
    for(let k=0;k<3;k++){
      const err=Math.abs(from[k]*gain-to[k]);
      if(to[k]<0){negative++;negativeLoss=Math.max(negativeLoss,err);}
      else if(to[k]>gain){above++;aboveLoss=Math.max(aboveLoss,err);}
      else{kept++;worst=Math.max(worst,err);}
    }
  }
  return {kept,negative,above,worst,alphaError,negativeLoss,aboveLoss};
}
module.exports={decode,safeFile,sha,json,points,floats,sample,compare,crc};
