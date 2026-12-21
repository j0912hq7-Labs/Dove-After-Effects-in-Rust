'use strict';
// Copies immutable evidence out of the scratch directory. Existing files must
// already be byte-identical. The original is never moved, deleted or overwritten.
const fs=require('fs'),p=require('path'),assert=require('assert/strict'),h=require('crypto');
const [id,version,tag,official]=process.argv.slice(2);
assert(/^ae5\d\d$/.test(id));assert(/^[0-9a-f]{8}$/.test(version));assert(/^[A-Za-z0-9_-]+$/.test(tag));
const lab=p.resolve(process.env.DOVE_LAB,id),cfg=JSON.parse(fs.readFileSync(p.join(lab,'cep-stage.json'))),target=p.join(official,id);
assert.equal(lab,cfg.output);assert.equal(target,cfg.proof);assert.equal(cfg.run,id);
const slot=p.join(target,'sessions',version,tag),table=[];
const digest=f=>h.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function checkDir(f){const s=fs.lstatSync(f);assert(!s.isSymbolicLink()&&s.isDirectory(),f)}
function save(from,to){
 for(const x of [from,to])assert(!p.relative(x===to?target:lab,x).startsWith('..'));
 const s=fs.lstatSync(from);assert(!s.isSymbolicLink()&&s.isFile()&&s.size>0,from);
 const hex=digest(from);fs.mkdirSync(p.dirname(to),{recursive:true});checkDir(p.dirname(to));
 if(!fs.existsSync(to))fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
 assert(!fs.lstatSync(to).isSymbolicLink());assert.equal(digest(to),hex,to);
 table.push({file:p.relative(target,to).replace(/\\/g,'/'),sha256:hex,bytes:s.size});
}
const pending=[];
function visit(dir,dest){
 checkDir(dir);for(const n of fs.readdirSync(dir,{withFileTypes:true})){
  const src=p.join(dir,n.name),out=p.join(dest,n.name);
  if(n.isDirectory())visit(src,out);else pending.push([src,out]);
 }
}
checkDir(lab);checkDir(target);
// The resource TSV and native log may still grow while auditing a previous
// content. Capture complete lines once, then copy from immutable scratch files.
const snapshot=p.join(lab,'snapshots',version,tag);
fs.mkdirSync(p.dirname(snapshot),{recursive:true});checkDir(p.dirname(snapshot));fs.mkdirSync(snapshot);
for(const name of fs.readdirSync(lab,{withFileTypes:true})){
 if(!name.isFile()||!(/\.(?:png|jpg|json|jsonl|tsv|txt|jsx)$/i.test(name.name)))continue;
 const source=p.join(lab,name.name),target=p.join(snapshot,name.name);
 if(/\.(jsonl|tsv)$/.test(name.name)){
  const data=fs.readFileSync(source),end=data.lastIndexOf(10);
  assert(end>0);fs.writeFileSync(target,data.subarray(0,end+1),{flag:'wx'});
 }else fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
}
console.log('point in time',snapshot);
for(const name of fs.readdirSync(snapshot))save(p.join(snapshot,name),p.join(slot,name));
for(const name of fs.readdirSync(p.join(lab,'pending'))){
 if(!/^[A-Za-z0-9_-]+$/.test(name))throw Error(name);
 const dir=p.join(lab,'pending',name,version);if(fs.existsSync(dir))visit(dir,p.join(target,name,version));
}
console.log('session captured',table.length,pending.length);
for(const [src,dest] of pending)save(src,dest);
const info={id,version,tag,utc:new Date().toISOString(),files:table.length,bytes:table.reduce((n,m)=>n+m.bytes,0)};
fs.writeFileSync(p.join(slot,'checksums.json'),JSON.stringify({...info,table},null,2),{flag:'wx'});console.log(info);