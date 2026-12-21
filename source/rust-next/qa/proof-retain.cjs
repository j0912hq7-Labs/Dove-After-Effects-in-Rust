'use strict';
// Only byte-identical private test PNGs, after a second verified E: copy.
// Original image paths remain readable to all historical QA drivers.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),c=require('node:crypto');
const base=String.raw`C:\DoveLab\RN20261219`,archive=String.raw`E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust\ae501`;
const lab=p.join(base,'ae501'),local=p.join(lab,'pending'),book=p.join(archive,'sessions');
a.equal(process.env.DOVE_LAB,base);a.equal(process.platform,'win32');
const mode=process.argv[2];a.ok(['check','link'].includes(mode));
const hex=d=>c.createHash('sha256').update(d).digest('hex');
const file=f=>fs.readFileSync(f);
function isDir(f){
 const st=fs.lstatSync(f);a.ok(!st.isSymbolicLink()&&st.isDirectory());a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());
}
const checked=new Set();
function root(d){for(let f=d;!checked.has(f);f=p.dirname(f)){isDir(f);checked.add(f);if(p.dirname(f)===f)break;}}
function same(f,row){
 root(p.dirname(f));
 const v=fs.lstatSync(f);a.ok(v.isFile()&&!v.isSymbolicLink());a.equal(v.size,row.bytes);
 const h=hex(file(f));a.equal(h,row.sha256);return v;
}
const current=()=>JSON.parse(file(p.join(lab,'cep-stage.json'))).content;
const live=current(),allow=new Set(['3cba135b','9676d4c6','5d817ddd','ad6853e7','6bfe5a8a','1684170f','cef97d98','aac7bada','bca35d06','ecb82ae2','08bc943c','0258767e']);
allow.delete(live);root(local);root(book);
const byFile=new Map(),ledger=[];
for(const content of Array.from(allow).sort()) {
 const dir=p.join(book,content);if(!fs.existsSync(dir))continue;
 root(dir);
 for(const tag of fs.readdirSync(dir).sort()){
  a.match(tag,/^[A-Za-z0-9_-]+$/);const f=p.join(dir,tag,'checksums.json');
  if(!fs.existsSync(f))continue;
  root(p.dirname(f));a.ok(fs.lstatSync(f).isFile());
  const raw=file(f),info=JSON.parse(raw);a.equal(info.version,content);a.equal(info.id,'ae501');a.equal(info.tag,tag);a.equal(info.files,info.table.length);
  ledger.push([f,hex(raw)]);
  for(const row of info.table){
   const parts=row.file.split('/');if(!['images','history','studio','chart'].includes(parts[0])||parts[1]!==content||!row.file.endsWith('.png'))continue;
   a.ok(parts.every(k=>k&&k!=='..'&&k!=='.'&&!/[\\:]/.test(k)));a.match(row.sha256,/^[0-9a-f]{64}$/);
   const origin=p.resolve(local,...parts);a.ok(origin.startsWith(local+p.sep));if(!fs.existsSync(origin))continue;
   if(byFile.has(origin)){a.deepEqual(byFile.get(origin),row);continue;}
   byFile.set(origin,row);
  }
 }
}
const groups=new Map();
for(const [origin,row] of byFile){
 const data=fs.lstatSync(origin);a.ok(data.isFile()&&!data.isSymbolicLink());if(data.nlink!==1)continue;
 const l=groups.get(row.sha256)||[];groups.set(row.sha256,l);l.push({origin,row});
}
const links=[];
for(const rows of groups.values()){
 if(rows.length<2)continue;
 const first=rows[0];a.ok(rows.length<1000);
 for(const entry of rows){
  const {origin,row}=entry;
  const st=same(origin,row);a.equal(st.nlink,1);
  same(p.join(archive,row.file),row);
  if(entry!==first)links.push({first:first.origin,origin,row});
 }
}
const info={at:new Date().toISOString(),live,mode,ledger,links,count:links.length,expectedBytes:links.reduce((n,v)=>n+v.row.bytes,0)};
const save=s=>fs.writeFileSync(p.join(base,'stage-'+s+'-'+Date.now()+'.json'),JSON.stringify(info,null,1),{flag:'wx'});
console.log({mode,live,objects:byFile.size,duplicated:links.length,bytes:info.expectedBytes});save(mode+'-intent');
if(mode==='link'&&links.length){
 a.equal(live,current());for(const [f,h] of ledger)a.equal(hex(file(f)),h);
 for(const {first,origin,row} of links){
  a.equal(live,current());a.ok(!row.file.includes('/'+live+'/'));a.ok(p.resolve(local,row.file)===origin);
  const temp=origin+'.verified';a.ok(!fs.existsSync(temp));a.equal(same(origin,row).nlink,1);
  const st=same(first,row);a.ok(st.nlink<1000&&st.nlink>0);
  fs.linkSync(first,temp);a.equal(same(temp,row).ino,st.ino);
  fs.renameSync(temp,origin);a.equal(same(origin,row).ino,st.ino);
 }
 info.completed=new Date().toISOString();save('ok');console.log('done',fs.statfsSync(local).bavail*fs.statfsSync(local).bsize/1048576);
}