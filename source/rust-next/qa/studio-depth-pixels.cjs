'use strict';
// Independent decoder and order check for the 640 x 360, 18-slot depth QA chart.
// This module does not import any product, host, panel or image-generation code.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {inflateSync}=require('node:zlib');
const {crc,safeFile,sha,json}=require('./studio-rgb-codec.cjs');
const W=640,H=360,N=18,P=W*H,tick=i=>String(i).padStart(4,'0');
const filename=i=>'depth_'+tick(i)+'.png',output=i=>'slot_'+tick(i)+'.png';
const limits=Object.freeze({maxMean:.5,maxPeak:1,minGap:.75});
function child(parent,...parts){
 let dir=path.resolve(parent);
 for(const p of ['',...parts]){
  if(p){a.match(p,/^[A-Za-z0-9_\- \u4e00-\u9fa5]+$/);dir=path.join(dir,p);}
  const st=fs.lstatSync(dir);a(st.isDirectory()&&!st.isSymbolicLink(),'unexpected path '+dir);
 }
 return dir;
}
function decode(raw,type,bits){
 a(['source','preview','slot'].includes(type));a([8,16].includes(bits));
 a(Buffer.isBuffer(raw)&&raw.length>=68&&raw.length<=4<<20);
 a.equal(raw.toString('hex',0,8),'89504e470d0a1a0a');
 let c=0,n=0,at=8,end=false,closed=false;const parts=[];
 while(at<raw.length&&!end){
  a(++n<512&&at+12<=raw.length);const size=raw.readUInt32BE(at);
  const k=raw.toString('latin1',at+4,at+8),p=at+8,e=p+size;
  a.match(k,/^[A-Za-z]{4}$/);a(e+4<=raw.length);a.equal(crc(raw,at+4,e),raw.readUInt32BE(e),'CRC '+k);
  if(n===1)a.equal(k,'IHDR');
  if(k==='IHDR'){
   a.equal(n,1);a.equal(size,13);a.equal(raw.readUInt32BE(p),W);a.equal(raw.readUInt32BE(p+4),H);
   a.equal(raw[p+8],bits,'depth precision');a.equal(raw.toString('hex',p+10,e),'000000');
   c=({0:1,2:3,6:4})[raw[p+9]];a(type==='slot'?(c===3||c===4):c===1,'wrong channel layout');
   if(type!=='slot')a.equal(bits,type==='source'?16:8);
  }else if(k==='IDAT'){
   a(!closed);parts.push(raw.subarray(p,e));
  }else if(k==='IEND'){
   a.equal(size,0);a(parts.length);end=true;
  }else{
   a(/^[a-z]/.test(k)&&!['tRNS','acTL','fcTL','fdAT'].includes(k),'unsupported PNG chunk '+k);
   if(parts.length)closed=true;
  }
  at=e+4;
 }
 a(end&&at===raw.length);const step=c*(bits/8),stride=step*W,bytes=Buffer.concat(parts);
 const packed=inflateSync(bytes,{info:true,maxOutputLength:(stride+1)*H});
 a.equal(packed.engine.bytesWritten,bytes.length);
 const scan=packed.buffer;a.equal(scan.length,(stride+1)*H);
 const plane=new Uint16Array(P);
 let prior=Buffer.alloc(stride),row=Buffer.alloc(stride);
 for(let y=0;y<H;y++){
  const off=y*(stride+1),f=scan[off];a(f<=4);
  for(let j=0;j<stride;j++){
   const l=j>=step?row[j-step]:0,t=prior[j],u=j>=step?prior[j-step]:0;
   let pred=0;if(f===1)pred=l;else if(f===2)pred=t;else if(f===3)pred=(l+t)>>1;
   else if(f===4){const da=Math.abs(t-u),db=Math.abs(l-u),dc=Math.abs(t+l-u*2);
    pred=da<=db&&da<=dc?l:db<=dc?t:u;}
   row[j]=(scan[off+j+1]+pred)&255;
  }
  for(let x=0;x<W;x++){
   const j=x*step,code=bits===8?row[j]*257:row.readUInt16BE(j);plane[y*W+x]=code;
   if(c>=3){
    const g=bits===8?row[j+1]*257:row.readUInt16BE(j+2),b=bits===8?row[j+2]*257:row.readUInt16BE(j+4);
    if(code!==g||code!==b)a.fail('depth output has a colour cast at '+x+','+y);
    if(c===4&&(bits===8?row[j+3]*257:row.readUInt16BE(j+6))!==65535)a.fail('nonopaque depth pixel at '+x+','+y);
   }
  }
  const z=prior;prior=row;row=z;
 }
 return {plane,desc:{sha:sha(raw),bytes:raw.length,depth:bits,channels:c,w:W,h:H}};
}
function measure(frame,refs){
 a(frame instanceof Uint16Array&&frame.length===P);a.equal(refs.length,N);
 const peak=[],mean=[];
 for(const q of refs){
  a(q instanceof Uint16Array&&q.length===P);
  let total=0,max=0;
  for(let k=0;k<P;k++){const d=Math.abs(frame[k]-q[k]);total+=d;if(max<d)max=d;}
  mean.push(total/(257*P));peak.push(max/257);
 }
 return {mean,peak};
}
function classify(rows){
 a.equal(rows.length,N);
 for(const [i,row]of rows.entries()){
  a.equal(row.i,i,'output time order');
  for(const v of [row.mean,row.peak]){
   a.equal(v.length,N);for(const n of v)a(Number.isFinite(n)&&n>=0&&n<=255);
  }
  for(let k=0;k<N;k++)a(row.mean[k]<=row.peak[k]);
 }
 const slots=rows.map(({mean,peak},i)=>{
  const mae=mean[i],max=peak[i],nearest=mean.indexOf(Math.min(...mean));
  const rowGap=Math.min(...mean.filter((_,k)=>i!==k))-mae;
  const columnGap=Math.min(...rows.filter((_,k)=>i!==k).map(r=>r.mean[i]))-mae;
  return {i,mae,max,nearest,rowGap,columnGap,pass:nearest===i&&mae<=limits.maxMean&&max<=limits.maxPeak&&
          rowGap>=limits.minGap&&columnGap>=limits.minGap};
 });
 return {pass:slots.every(v=>v.pass),limits,slots,offenders:slots.filter(t=>!t.pass).map(t=>t.i),
  maxOwnMAE:Math.max(...slots.map(v=>v.mae)),maxOwnPeak:Math.max(...slots.map(v=>v.max)),
  minGap:Math.min(...slots.flatMap(v=>[v.rowGap,v.columnGap]))};
}
function references(out,proof){
 const {m,files}=proof,d=m.depth,x=d.footage;
 a.equal(x.frames,N);a.equal(d.stride,1);a.equal(d.count,N);a.equal(d.assets.depth,x.id);a.equal(m.map.source,x.id);
 a.equal(files.asset,x.id);a.equal(m.map.active,false);a.equal(files.samples.length,N);
 a.deepEqual([x.w,x.h],[W,H]);a.match(files.directory,/^Cam_[a-z0-9]+$/);
 const dir=child(out,'fixture \u5fb7\u8299\u8fd0\u955c',files.directory,'out');
 a.equal(path.resolve(x.file),path.join(dir,filename(0)));
 const names=Array.from({length:N},(_,i)=>filename(i));
 const wanted=['depth.json',...names];if(files.preview)wanted.push('depth_preview.png');
 a.deepEqual(fs.readdirSync(dir).filter(k=>/^depth|\.png$/i.test(k)).sort(),wanted.sort());
 const manifest=safeFile(dir,'depth.json',1<<20);a.equal(sha(manifest),files.manifest.sha);
 const meta=JSON.parse(manifest.toString('utf8').replace(/^\uFEFF/,''));
 a.equal(meta.count,N);a.equal(meta.frames.length,N);a.deepEqual(meta.size,[W,H]);a.equal(meta.backend,d.backend);
 a.deepEqual(meta.thresholds,d.thr);if(/^onnx/.test(meta.backend))a(files.preview);
 const refs=names.map((k,i)=>{
  a.equal(meta.frames[i].i,i);const source=files.samples[i];a.equal(source.index,i);a.equal(source.name,k);
  const z=decode(safeFile(dir,k),'source',16);
  for(const key of Object.keys(z.desc))a.equal(z.desc[key],source[key],k+' '+key);
  return z.plane;
 });
 if(files.preview){
  a.equal(files.preview.name,'depth_preview.png');
  const z=decode(safeFile(dir,files.preview.name),'preview',8);a.equal(z.desc.sha,files.preview.sha);
  for(let j=0;j<P;j++)if(z.plane[j]!==Math.round(refs[0][j]/257)*257)a.fail('preview mismatch');
 }
 return refs;
}
function readSlot(dir,i,bits,refs){
 a(Number.isInteger(i)&&i>=0&&i<N);const name=output(i);
 const {plane,desc}=decode(safeFile(dir,name),'slot',bits);
 return {i,name,...desc,...measure(plane,refs)};
}
module.exports={N,W,H,P,tick,output,filename,child,sha,json,safeFile,decode,measure,classify,references,readSlot};
