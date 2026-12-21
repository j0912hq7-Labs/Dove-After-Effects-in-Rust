'use strict';
// Release card filmstrips. Read-only. No IPC, service or path arguments.
// The caller supplies exactly one release ID and its expected digest from the sealed catalog.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {promises:io}=fs,root=path.resolve(__dirname,'..');
const header=Buffer.from('89504e470d0a1a0a0000000d49484452000006c0000001440802000000','hex');
function insist(test,why){if(!test)throw Error(why);}
function valid(id){
 return typeof id==='string'&&/^[A-Za-z0-9][\w-]{0,63}$/.test(id)&&!/^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)$/i.test(id);
}
function bounded(s){return s.isFile()&&s.nlink===1&&s.size>=45&&s.size<=2*1024*1024;}
function checked(bytes,sha){
 insist(Buffer.isBuffer(bytes)&&bytes.length>=45&&bytes.length<=2*1024*1024,'oversize');
 insist(bytes.subarray(0,header.length).equals(header),'bad PNG geometry');
 insist(typeof sha==='string'&&/^[0-9a-f]{64}$/.test(sha)&&crypto.createHash('sha256').update(bytes).digest('hex')===sha,'wrong SHA-256');
 return bytes;
}
async function read(id,sha){
 insist(valid(id)&&typeof sha==='string'&&/^[0-9a-f]{64}$/.test(sha),'bad catalog entry');
 const base=await io.realpath(root),candidate=path.join(base,'img','studio',id+'.png');
 const links=await Promise.all([io.lstat(path.join(base,'img')),io.lstat(path.join(base,'img','studio')),io.lstat(candidate)]);
 insist(links[0].isDirectory()&&links[1].isDirectory()&&bounded(links[2]),'unsafe image');
 insist(await io.realpath(candidate)===candidate,'non-canonical path');
 const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0),fd=await io.open(candidate,flags);
 try{
  const stat=await fd.stat();
  insist(bounded(stat)&&stat.size===links[2].size&&stat.dev===links[2].dev&&stat.ino===links[2].ino,'wrong file');
  const buf=Buffer.alloc(stat.size);
  let offset=0;
  while(offset<buf.length){
   const count=(await fd.read(buf,offset,buf.length-offset,offset)).bytesRead;
   insist(count>0,'truncated image');offset+=count;
  }
  const final=await fd.stat();
  insist(final.size===stat.size&&final.mtimeMs===stat.mtimeMs&&final.nlink===1,'image changed');
  return checked(buf,sha);
 }finally{await fd.close();}
}
module.exports=Object.freeze({read,checked,valid});
