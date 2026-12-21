'use strict';
// Local lab staging only. Archive on E: is never written by this job.
// Use two full SHA checks and keep every per-frame pathname, including repeats.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const test=String.raw`C:\DoveLab\RN20261219`,branch='ae501/films/027029e8',batch='turn-tn1';
const evidence=String.raw`E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust`;
const local=p.join(test,branch,batch),arch=p.join(evidence,branch,batch),path=p.join(evidence,branch,batch+'-evidence.json');
const sig=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=f=>sig(fs.readFileSync(f));
a.equal(process.platform,'win32');a.equal(process.env.DOVE_LAB,test);
const [how]=process.argv.slice(2);a.ok(['check','link'].includes(how));
function trusted(dir){
 for(let d=dir;;d=p.dirname(d)){
  const s=fs.lstatSync(d);a(s.isDirectory()&&!s.isSymbolicLink());a.equal(fs.realpathSync.native(d).toLowerCase(),d.toLowerCase());
  if(p.dirname(d)===d)return;
 }
}
trusted(arch);trusted(local);
a.equal(hash(path),'beffbb5746a8e40a38c584cf3227cc803b80d34dc4a602f76093355e2de60eb5');
const book=JSON.parse(fs.readFileSync(path));a.equal(book.batch,batch);a.equal(book.content,'027029e8');
const rows=book.table.filter(r=>/^(raw|live|sub|rawsub)\/frame-\d{4}\.png$/.test(r.file));
a.equal(rows.length,2104);a.equal(new Set(rows.map(x=>x.file)).size,rows.length);
const first=new Map(),dupes=[];
function check(file,row){
 const s=fs.lstatSync(file);a(s.isFile()&&!s.isSymbolicLink());a.equal(s.size,row.bytes);
 a.equal(hash(file),row.sha256);return s;
}
for(const k of new Set(rows.map(r=>p.dirname(r.file)))){trusted(p.join(arch,k));trusted(p.join(local,k));}
for(const row of rows){
 const file=p.join(local,row.file),s=check(file,row);
 check(p.join(arch,row.file),row);
 const match=first.get(row.sha256);
 if(!match)first.set(row.sha256,{file,ino:s.ino});
 else if(match.ino!==s.ino){a.equal(s.nlink,1);if(fs.lstatSync(match.file).nlink<1000)dupes.push({file,row,match});}
}
a.equal(first.size,535);
const record={at:new Date(),source:hash(path),local,verified:rows.length,independent:arch,unique:first.size,shared:dupes.length,bytes:dupes.reduce((n,q)=>n+q.row.bytes,0)};
console.log(how,record);
if(how==='link'&&dupes.length){
 const journal=p.join(test,'film-stage-027029e8-'+Date.now());
 fs.writeFileSync(journal+'-intent.json',JSON.stringify({record,dupes}),{flag:'wx'});
 for(const {file,row,match} of dupes){
  a.equal(p.dirname(p.dirname(file)),local);a.equal(p.dirname(p.dirname(match.file)),local);
  const scratch=file+'.verified';
  a(!fs.existsSync(scratch));a.equal(check(file,row).nlink,1);a.equal(check(match.file,row).ino,match.ino);
  fs.linkSync(match.file,scratch);a.equal(check(scratch,row).ino,match.ino);
  fs.renameSync(scratch,file);a.equal(check(file,row).ino,match.ino);
 }
 for(const row of rows){const m=first.get(row.sha256),st=check(p.join(local,row.file),row);a(st.ino===m.ino||fs.lstatSync(m.file).nlink>=1000);}
 record.finished=new Date();record.freeMiB=fs.statfsSync(test).bavail*fs.statfsSync(test).bsize/1048576;
 fs.writeFileSync(journal+'-ok.json',JSON.stringify(record),{flag:'wx'});console.log('verified',journal,record.freeMiB);
}