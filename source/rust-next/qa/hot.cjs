'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto'),cp=require('child_process');
const [home,run,prev,id,number,action]=process.argv.slice(2);
assert(/^ae5\d\d$/.test(id));
const root=path.resolve(__dirname,'..','Dove'),out=path.join(home,id),cep=path.join(process.env.APPDATA,'Adobe/CEP/extensions'),dest=path.join(cep,'DoveRustLab_'+id),prefs=path.join(process.env.APPDATA,'Adobe/After Effects/27.0');
const proof=path.join(run,id);
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function save(filename,obj){fs.writeFileSync(filename,JSON.stringify(obj,null,2),{flag:'wx'});}
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
function inventory(dir){
 const result={};
 function visit(at,prefix){
  assert(!fs.lstatSync(at).isSymbolicLink());
  for(const t of fs.readdirSync(at,{withFileTypes:true})){
   assert(!t.isSymbolicLink());const name=prefix+t.name,f=path.join(at,t.name);
   if(t.isDirectory())visit(f,name+'/');else {assert(t.isFile()); result[name]=sha(f);}
  }
 }
 visit(dir,'');return result;
}


const old=read(path.join(out,'cep-stage.json'));
assert.equal(old.extension,dest);assert.equal(proof,old.proof);assert.equal(out,old.output);assert.equal(old.run,id);
assert.deepEqual(inventory(dest),old.installed);
assert.deepEqual(inventory(path.join(cep,'DoveNext')),old.next);
assert.deepEqual(inventory(path.join(cep,'Dove')),old.baseline);
const next=fs.readdirSync(proof).filter(k=>/^hot-\d+$/.test(k)).length+1;
const slot=path.join(proof,'hot-'+next);
fs.mkdirSync(slot);
cp.execFileSync(process.execPath,[path.join(__dirname,'seal.cjs'),path.join(slot,'frozen.json')],{windowsHide:true});
const manifest=read(path.join(slot,'frozen.json')),original=inventory(root);
assert.deepEqual(original,manifest.snap);
const fixed=Object.fromEntries(Object.entries(old.installed).filter(([k])=>k.startsWith('bin/')||k==='.debug'));
const newer={...manifest.snap,...fixed};
assert.equal(newer['CSXS/manifest.xml'],old.installed['CSXS/manifest.xml']);
for(const k in old.installed)assert(k in newer,'removed files require cold start '+k);
const delta=Object.keys(manifest.snap).filter(k=>old.installed[k]!==newer[k]);
assert(delta.length && delta.includes('jsx/bootstrap.jsx'));
const archive=path.join(slot,'old');
const staging=path.join(out,'staged-'+next);
for(const k of delta){
 const to=path.join(staging,k);
 fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(root,k),to,fs.constants.COPYFILE_EXCL);assert.equal(sha(to),newer[k]);
 if(k in old.installed){
  fs.mkdirSync(path.join(archive,path.dirname(k)),{recursive:true});fs.copyFileSync(path.join(dest,k),path.join(archive,k),fs.constants.COPYFILE_EXCL);assert.equal(sha(path.join(archive,k)),old.installed[k]);
 }
}
const config={...old,hot:next,content:manifest.content,installed:newer};
save(path.join(slot,'cep-stage.json'),config);
assert.deepEqual(inventory(dest),old.installed);
for(const k of delta.filter(k=>k!=='jsx/bootstrap.jsx').concat('jsx/bootstrap.jsx')){
 fs.mkdirSync(path.join(dest,path.dirname(k)),{recursive:true});fs.copyFileSync(path.join(staging,k),path.join(dest,k));
}
assert.deepEqual(inventory(dest),newer);
fs.writeFileSync(path.join(out,'cep-stage.json'),JSON.stringify(config,null,2));
console.log(old.content,config.content,delta);
