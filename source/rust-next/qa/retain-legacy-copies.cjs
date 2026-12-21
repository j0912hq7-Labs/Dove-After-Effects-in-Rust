'use strict';
// Retire only the old, closed dial-legacy scratch images that have no
// other file links. Save both a named copy and a content-addressed copy.
const fs=require('fs'),p=require('path'),a=require('assert/strict'),c=require('crypto');
const root='C:\\DoveLab\\RN20261219',tmp=p.join(root,'ae501'),backup='D:\\DoveLab\\RN20261219\\preserved\\ae501\\png-sha256',src=p.join(root,'preserved/ae501/png-sha256');
const [action,run,key]=process.argv.slice(2);
a.equal(process.platform,'win32');a.equal(process.env.DOVE_LAB,root);
a.equal(run,'E:\\德芙开发\\3.3开发记录\\2026-10-29-dove33-implementation\\continuation\\20261219-rust');
const ver='7fac62c0',id='ae501',tag='dial-legacy',sig='309a8d07fdfdf598666a2653ad1e9c07f1a64cd32a6bb329460f4b78e8455ba3';
a.ok(['plan','copy','retire','verify'].includes(action));
const cache=p.join(tmp,'pending/images',ver),archive=p.join(run,id),book=p.join(archive,'sessions',ver,tag),index=p.join(book,'checksums.json');
const first=p.join(book,'secondary-20.json'),done=p.join(book,'redundant-stage-20.json');
const raw=f=>fs.readFileSync(f),sha=b=>c.createHash('sha256').update(b).digest('hex'),read=f=>JSON.parse(raw(f)),readSHA=f=>sha(raw(f));
const dirs=f=>{for(;;){const d=fs.lstatSync(f);a.ok(d.isDirectory()&&!d.isSymbolicLink());a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());if(f===p.dirname(f))return;f=p.dirname(f)}};
const available=f=>{let s=fs.statfsSync(f);return s.bavail*s.bsize;};
const entry=(f,row,full=true)=>{
 const s=fs.lstatSync(f,{bigint:true});a.ok(s.isFile()&&!s.isSymbolicLink());a.equal(Number(s.size),row.bytes);a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());if(full)a.equal(readSHA(f),row.sha256);return s;
};
function safe(){
 for(const x of [book,p.join(archive,'images',ver),cache,src,backup])dirs(x);
 const state=read(p.join(tmp,'cep-stage.json'));a.equal(state.run,id);a.equal(state.output,tmp);a.equal(state.proof,archive);a.match(state.content,/^[0-9a-f]{8}$/);a.notEqual(state.content,ver);
 a.equal(readSHA(index),sig);const owner=read(p.join(book,'retained-images-consolidate.json'));
 a.equal(owner.createdBy,'RN20261219');a.equal(owner.revision,ver);a.equal(owner.store,src);a.equal(owner.relinked,309);a.equal(owner.manifest.toLowerCase(),sig);
}
safe();const log=read(index);a.equal(log.tag,tag);a.equal(log.version,ver);a.equal(log.id,id);
const groups=new Map(),names=new Set();
for(const row of log.table){
 if(!row.file.startsWith('images/'+ver+'/'))continue;
 a.match(row.file,/^images\/7fac62c0\/[A-Za-z0-9_-]+\.png$/);a.match(row.sha256,/^[0-9a-f]{64}$/);
 a(!names.has(row.file));names.add(row.file);const list=groups.get(row.sha256)||[];list.push(row);groups.set(row.sha256,list);
}
a.equal(groups.size,242);a.equal(names.size,309);
function paths(h){const g=groups.get(h);a(g);return {data:g[0],g,copy:p.join(backup,h+'.png'),set:[p.join(src,h+'.png'),...g.map(row=>p.join(cache,p.basename(row.file)))]};}
const exclusive=(h,full)=>{
 const {data,g,set}=paths(h);let ino;
 for(const f of set){const s=entry(f,data,full);if(s.nlink!==BigInt(set.length))return null;if(ino)a.equal(s.ino,ino);ino=s.ino}
 return String(ino);
};
function extras(h,transfer){
 const {data,g,copy,set}=paths(h);
 for(const r of g)entry(p.join(archive,r.file),r);
 if(transfer&&!fs.existsSync(copy)){a(available(backup)>12*2**30+data.bytes);fs.copyFileSync(set[0],copy,fs.constants.COPYFILE_EXCL);}
 entry(copy,data);
}
if(action==='plan'||action==='copy'){
 a(!fs.existsSync(first)&&!fs.existsSync(done));let rows=[],bytes=0,required=0;
 for(const h of groups.keys()){const inode=exclusive(h,false);if(!inode)continue;const {data,g,copy}=paths(h);rows.push({h,inode,files:g.map(q=>q.file),bytes:data.bytes});bytes+=data.bytes;if(!fs.existsSync(copy))required+=data.bytes;}
 const current=available(backup);console.log({entries:rows.length,bytes,required,current});
 a.ok(rows.length>0&&current-required>12*2**30);
 if(action==='copy'){
  for(const r of rows){a.equal(exclusive(r.h,true),r.inode);extras(r.h,true);}
  safe();fs.writeFileSync(first,JSON.stringify({sig,backup,tag,ver,rows,bytes,at:new Date().toISOString()},null,1),{flag:'wx'});console.log(readSHA(first));
 }
}else{
 a.match(key,/^[a-f0-9]{64}$/);a.equal(readSHA(first),key);const v=read(first);a.equal(v.sig,sig);a.equal(v.backup,backup);a.equal(v.ver,ver);a.equal(v.tag,tag);a.equal(v.rows.length,new Set(v.rows.map(t=>t.h)).size);
 const ready=action==='retire';if(ready)a(!fs.existsSync(done));let bytes=0;
 for(const r of v.rows){
  const {data,set,g}=paths(r.h);a.equal(data.bytes,r.bytes);a.deepEqual(g.map(row=>row.file),r.files);bytes+=r.bytes;
  extras(r.h,false);if(ready)a.equal(exclusive(r.h,true),r.inode);else for(const f of set)a(!fs.existsSync(f));
 }
 a.equal(bytes,v.bytes);
 if(ready){
  safe();a.equal(readSHA(first),key);
  for(const r of v.rows){
   const {set,copy,data}=paths(r.h);dirs(cache);dirs(src);entry(copy,data);a.equal(exclusive(r.h,true),r.inode);
   for(const [i,f] of [...set].reverse().entries()){
    a.equal(p.dirname(f),f===set[0]?src:cache);a.notEqual(read(p.join(tmp,'cep-stage.json')).content,ver);
    const s=entry(f,data);a.equal(s.nlink,BigInt(set.length-i));a.equal(String(s.ino),r.inode);
    fs.unlinkSync(f);
   }
  }
  fs.writeFileSync(done,JSON.stringify({key,sig,bytes,groups:v.rows.length,at:new Date().toISOString()}),{flag:'wx'});
 }
 console.log(action,v.rows.length,bytes,available(tmp));
}
