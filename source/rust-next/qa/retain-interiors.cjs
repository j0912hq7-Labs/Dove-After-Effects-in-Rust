'use strict';
// Laboratory only, no runtime dependency. Only retired numbered sequences
// generated in this test run. Never touch still/entry/end or imported AEPs.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const base='C:/DoveLab/RN20261219',lab=p.resolve(base,'ae501'),root=p.join(lab,'fixture 德芙画面'),repo=p.resolve('E:/德芙开发/3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/ae501');
a.equal(process.platform,'win32');a.equal(process.env.DOVE_LAB,p.resolve(base));
const list='Dove_mxup5lpoc3,Dove_mxup7c3zfk,Dove_mxup8a73yd,Dove_mxup9hi3wp,Dove_mxupa7brds,Dove_mxupayvfcv,Dove_mxupbzkkj3,Dove_mxupgzxsca,Dove_mxupiun8bo,Dove_mxupk39m8a,Dove_mxupkze7k8,Dove_mxuplwntdn,Dove_mxupn0moz4,Dove_mxuqony2oc,Dove_mxuqqf6csi,Dove_mxuqreidzk,Dove_mxuqskqies,Dove_mxuqti22zg,Dove_mxuqueuule,Dove_mxuqvmr130,Dove_mxuz75dmwm,Dove_mxuz8ov1op'.split(',');
const op=process.argv[2];a(['plan','keep','share','verify'].includes(op));
const home=p.join(repo,'sessions','stage-preserve-20261219'),book=p.join(home,'index.json');
function dir(f){
 for(;;){
  const q=fs.lstatSync(f);a(q.isDirectory()&&!q.isSymbolicLink());a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());
  if(p.dirname(f)===f)return;f=p.dirname(f);
 }
}
function read(f,rec){
 const s=fs.lstatSync(f);a(s.isFile()&&!s.isSymbolicLink());const b=fs.readFileSync(f),d=crypto.createHash('sha256').update(b).digest('hex');
 if(rec){a.equal(d,rec.hash);a.equal(s.size,rec.bytes);}
 return {hash:d,bytes:s.size,at:s.mtimeMs,ino:s.ino,n:s.nlink};
}
const write=(name,x)=>fs.writeFileSync(p.join(home,name+'.json'),JSON.stringify(x,null,2),{flag:'wx'});
dir(root);dir(p.dirname(home));
function identity(){
 a.equal(read(p.join(lab,'fixture.aep')).hash,'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f');
 const cfg=JSON.parse(fs.readFileSync(p.join(lab,'cep-stage.json')));a.equal(cfg.run,'ae501');a.equal(cfg.output,lab);
 if(op==='share'||op==='keep')a.equal(cfg.content,'ecb82ae2');
 return cfg.content;
}
identity();
const rows=[],first=new Map();
for(const name of list){
 const d=p.join(root,name);dir(d);a.match(name,/^Dove_mxu[pqz][a-z0-9]+$/);const born=fs.statSync(d).birthtimeMs;
 a(born>Date.parse('2026-12-19T17:30Z')&&born<Date.parse('2026-12-19T22:30Z'));
 const seq=fs.readdirSync(d).filter(q=>/^f_.*[.]png$/.test(q)).sort();
 a.deepEqual(seq,Array.from({length:12},(_,i)=>'f_0000'+(55+i)+'.png'));
 for(const frame of [56,57,58,59,62,63,64,65]){
  const file=p.join(d,'f_0000'+frame+'.png'),r=read(file),key=frame+'-'+r.hash;
  if(op!=='verify')a.equal(r.n,1);
  if(!first.has(key))first.set(key,file);
  rows.push({...r,file,first:first.get(key),frame});
 }
}
a.equal(rows.length,176);
const dup=rows.filter(v=>v.first!==v.file);
console.log(op,'frames',rows.length,'repeated',dup.length,'bytes',dup.reduce((v,x)=>v+x.bytes,0));
if(op==='plan')process.exit(0);
if(op==='keep'){fs.mkdirSync(home);dir(home);write('index',rows);}
dir(home);const info=JSON.parse(fs.readFileSync(book));a.equal(info.length,rows.length);
if(op!=='verify')a.deepEqual(rows,info);
for(const r of rows){
 const f=p.join(home,r.hash+'.png');
 if(op==='keep'&&!fs.existsSync(f))fs.copyFileSync(r.file,f,fs.constants.COPYFILE_EXCL);
 read(f,r);
}
if(op==='keep')write('backed-up',{index:read(book).hash,at:Date.now()});
if(op==='share'){
 a.equal(process.argv[3],read(book).hash);
 a.equal(JSON.parse(fs.readFileSync(p.join(home,'backed-up.json'))).index,read(book).hash);
 for(const r of rows){dir(p.dirname(r.file));a.equal(read(r.file,r).n,1);a(!fs.existsSync(r.file+'.paired'));}
 identity();write('hold',{at:Date.now(),index:read(book).hash});
 for(const r of dup){
  const t=r.file+'.paired';dir(p.dirname(r.file));dir(p.dirname(r.first));
  a.equal(read(r.file,r).n,1);const q=read(r.first,r);a(q.n<=list.length);
  fs.linkSync(r.first,t);a.equal(read(t,r).ino,q.ino);fs.renameSync(t,r.file);a.equal(read(r.file,r).ino,q.ino);
 }
 write('complete',{at:Date.now(),count:dup.length,index:read(book).hash});
}
if(op==='verify'){
 for(let i=0;i<rows.length;i++){
  const r=rows[i];for(let k of ['hash','bytes','first','frame','file'])a.equal(r[k],info[i][k]);
  a.equal(read(r.first,r).ino,r.ino);
 }
}
console.log(read(book).hash,'C free MiB',Math.round(fs.statfsSync(root).bsize*fs.statfsSync(root).bavail/1048576));