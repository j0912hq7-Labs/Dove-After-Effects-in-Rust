'use strict';
// NTFS compression only. Never delete a file or follow a link. Restrict to older
// standalone QA documents and compiler intermediates from this lab.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const base=String.raw`C:\DoveLab\RN20261219`,hash=x=>crypto.createHash('sha256').update(x).digest('hex');
a.equal(process.env.DOVE_LAB,base);a.equal(process.platform,'win32');
const mode=process.argv[2];a.equal(process.argv.length,3);a(['check','compress'].includes(mode));
function dir(d) {
 for(;;){const s=fs.lstatSync(d);a(!s.isSymbolicLink()&&s.isDirectory());a.equal(fs.realpathSync.native(d).toLowerCase(),d.toLowerCase());if(p.dirname(d)===d)return;d=p.dirname(d);}
}
const live=()=>JSON.parse(fs.readFileSync(p.join(base,'ae501/cep-stage.json'))).content;
const content=live();a(/^[a-f0-9]{8}$/.test(content));dir(base);
const sets=['rust-build/debug','aegp-dev/target/release','audio-target','studio-motion/target','ae501/pending/history'],book=[];
const seen=new Set();
function collect(r,d){
 dir(d);for(let f of fs.readdirSync(d,{withFileTypes:true})){
  if(f.isSymbolicLink())continue;
  const name=p.join(d,f.name),rel=p.relative(base,name).replace(/\\/g,'/');
  a(name.startsWith(base+'\\')&&rel.startsWith(r+'/'));
  if(f.isDirectory()){if(r==='ae501/pending/history'&&f.name===content)continue;collect(r,name);continue;}
  if(!f.isFile())continue;
  if(r==='ae501/pending/history'){
   if(!/^ae501\/pending\/history\/[a-f0-9]{8}\/[a-zA-Z0-9_-]+\.aep$/.test(rel))continue;
  }else if(!/\.(?:rmeta|rlib|a|o|bin|dll|exe|pdb)$/.test(f.name))continue;
  if(!/^[\w .\\/-]+$/.test(rel))continue;
  const s=fs.lstatSync(name,{bigint:true});if(s.size<131072n||s.nlink!==1n)continue;
  if(seen.has(s.ino))continue;seen.add(s.ino);
  a.equal(fs.realpathSync.native(name).toLowerCase(),name.toLowerCase());
  book.push({rel,bytes:Number(s.size),sha:hash(fs.readFileSync(name)),inode:s.ino.toString()});
 }
}
for(let r of sets)collect(r,p.join(base,r));
function verify(t){
 const path=p.join(base,t.rel);dir(p.dirname(path));
 const st=fs.lstatSync(path,{bigint:true});a(st.isFile()&&!st.isSymbolicLink());a.equal(st.nlink,1n);
 a.equal(st.ino.toString(),t.inode);a.equal(Number(st.size),t.bytes);a.equal(hash(fs.readFileSync(path)),t.sha);return path;
}
const clock=Date.now(),free=()=>{let s=fs.statfsSync(base);return s.bsize*s.bavail;},initial=free();
const record={at:new Date().toISOString(),content,initial,book};
const write=(k,x)=>fs.writeFileSync(p.join(base,'retained-tested-'+clock+'-'+k+'.json'),JSON.stringify(x,null,1),{flag:'wx'});
console.log(mode,book.length,book.reduce((n,v)=>n+v.bytes,0),Math.round(initial/1048576));
if(mode==='compress'){
 write('check',record);
 for(let i=0;i<book.length;i+=30){
  a.equal(content,live());let rows=book.slice(i,i+30),names=rows.map(verify);
  cp.execFileSync('C:\\Windows\\System32\\compact.exe',['/C','/Q',...names],{windowsHide:true,maxBuffer:400000});
  rows.forEach(verify);
 }
 const final=free();write('verified',{...record,final});console.log('MiB',Math.round(final/1048576),Math.round((final-initial)/1048576));
}
