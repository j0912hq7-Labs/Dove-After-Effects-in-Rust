'use strict';
// Optional proof for a captured full-frame stack. Never fill a partly transparent
// or uncertain input. Limit memory to one frame plus the bounded Wasm scratch.
const fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),path=require('path');
const png=require('./png.js'),{frameFile}=require('./stills.js');
const MAX=320*1024*1024,signature=Buffer.from([137,80,78,71,13,10,26,10]);
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('/');
function testFrame(b,w,h,vision){
 if(!Buffer.isBuffer(b)||b.length<64||b.length>MAX||!signature.equals(b.subarray(0,8))||
    !Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>16384||h>16384||w*h>33554432)return false;
 let depth=0,n=8,length=0;
 const parts=[];
 while(n+12<=b.length){
   const k=b.readUInt32BE(n),type=b.readUInt32BE(n+4),start=n+8,end=start+k;
   if(end+4>b.length)return false;
   const crc=zlib.crc32?zlib.crc32(b.subarray(n+4,end)):png.crc32(b,n+4,end);
   if(crc!==b.readUInt32BE(end))return false;
   if(n===8){
     depth=b[start+8];
     if(type!==0x49484452||k!==13||b.readUInt32BE(start)!==w||b.readUInt32BE(start+4)!==h||
        (depth!==8&&depth!==16)||b[start+9]!==6||b[start+10]||b[start+11]||b[start+12])return false;
   }else if(type===0x49444154){
     if(parts.length>=65536)return false;
     parts.push(b.subarray(start,end));length+=k;
   }else if(type===0x49454e44&&k===0&&end+4===b.length&&length>0){
     const limit=(w*(depth/2)+1)*h;
     const compressed=parts.length===1?parts[0]:Buffer.concat(parts,length);
     const result=zlib.inflateSync(compressed,{maxOutputLength:limit,info:true});
     return result.engine.bytesWritten===length&&result.buffer.length===limit&&
            vision.opaqueRows(result.buffer,w,h,depth)===true;
   }else return false;
   n=end+4;
 }
 return false;
}
async function check(o,id){
 try{
   const {dir,first,last,size,vision,stopped}=o,[w,h]=size;
   if(path.basename(dir)!==id||!/^Dove_[a-z0-9]{5,48}$/.test(id)||
      !Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<0||last<first||last-first>=120)return null;
   const parent=fs.lstatSync(dir);
   if(!parent.isDirectory()||parent.isSymbolicLink())return null;
   const bytes=[],times=[],sha=crypto.createHash('sha256'),seen=[],start=Date.now();
   sha.update(JSON.stringify([1,id,first,last,w,h]));
   for(let i=first;i<=last;i++){
     if(stopped())return null;
     const f=frameFile(dir,i),s=fs.lstatSync(f);
     if(!s.isFile()||s.isSymbolicLink()||s.size<64||s.size>MAX)return null;
     const b=await fs.promises.readFile(f);
     if(stopped()||b.length!==s.size||stamp(fs.lstatSync(f))!==stamp(s)||!testFrame(b,w,h,vision))return null;
     seen.push([f,stamp(s)]);bytes.push(s.size);times.push(Math.floor(s.mtimeMs/1000));
     sha.update(String(b.length)+'/');sha.update(b);
   }
   if(stopped()||stamp(parent)!==stamp(fs.lstatSync(dir))||
      seen.some(([f,key])=>stamp(fs.lstatSync(f))!==key))return null;
   return {schema:1,id,first,last,w,h,sha:sha.digest('hex'),bytes,times,ms:Date.now()-start};
 }catch(_){return null;}
}
module.exports={check,testFrame};
