'use strict';
// Offline, read-only physical file inventory. Native source footage is not read.
// Scope is two completed atlas exercises, the staged clips, and the Roto /
// camera model output folders. Output and read-only inputs are kept separate.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),{resources}=require('./studio-cam-vintage.cjs');
const {ledger}=require('./studio-ledger.cjs');
async function check(){
 const cfg=d.config('ae501'),base=cfg.output,records=[],entries=new Map(),uids=new Set(),groups={};
 function scan(folder,name){
  const st=fs.lstatSync(folder);a(st.isDirectory()&&!st.isSymbolicLink());
  const tally=groups[name]??={files:0,png:0,bytes:0};
  for(const file of fs.readdirSync(folder,{withFileTypes:true})){
   a(!file.isSymbolicLink());const f=path.join(folder,file.name);
   if(file.isDirectory()){scan(f,name);continue;}
   const info=fs.lstatSync(f,{bigint:true});
   a(info.isFile()&&info.nlink===1n&&!info.isSymbolicLink()&&info.ino>0n,'expected unlinked ordinary file');
   const key=info.dev+':'+info.ino;
   a(!entries.has(key),'duplicate physical output '+entries.get(key));entries.set(key,path.relative(base,f));
   records.push([path.relative(base,f),key,Number(info.size)]);tally.files++;tally.bytes+=Number(info.size);
   if(file.name.endsWith('.png'))tally.png++;
  }
 }
 for(const [content,tag,count] of [['cef97d98','b1',124],['aac7bada','b2',37]]){
  const folder=d.child(base,['pending','studio',content,tag]);
  const context=d.read(path.join(folder,'context.json'));
  a.equal(context.run,cfg.run);a.equal(context.tag,tag);a.equal(context.content,content);
  a.equal(context.input,d.inputDigest);const book=ledger(folder,context);
  const dirs=fs.readdirSync(folder,{withFileTypes:true}).filter(t=>t.isDirectory());a.equal(dirs.length,count);
  for(const dir of dirs){
   d.child(folder,[dir.name]);const uid=book.receipt(dir.name,'apply').target.uid;
   a(uid&&!uids.has(uid),'shared output UID');uids.add(uid);
  }
  scan(folder,tag);await new Promise(done=>setTimeout(done,35));
 }
 for(const k of ['studio-input-v1','studio-twins-v1']){
  const f=path.join(base,k);if(fs.existsSync(f))scan(f,k);
 }
 for(const [key,folder] of [['Roto','fixture 德芙Roto'],['Cam','fixture 德芙运镜']]){
  const dir=path.join(base,folder);
  for(const owner of resources(base)[key])scan(d.child(dir,[owner]),key);
 }
 const counts=Object.fromEntries(Object.entries(resources(base)).map(([k,v])=>[k,v.length]));
 return {scope:'Historical b1/b2, staged clips, model output folders. File identity and size only. Shared append-only logs and other projects are outside scope.',
  groups,counts,targets:uids.size,files:entries.size,identity:d.sha(JSON.stringify(records.sort())),linkedOrRepeated:0};
}
module.exports={check};
if(require.main===module)check().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e.stack);process.exitCode=1;});
