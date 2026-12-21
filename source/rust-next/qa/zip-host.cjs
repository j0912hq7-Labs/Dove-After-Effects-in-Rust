'use strict';
// Windows lab only. The public installer does not consume or copy this file.
// 1. Quiesce the temporary lab and move it out of CEP.
// 2. Independently check a normal managed installation against the archive.
// 3. Use the lab's loopback marker for the instrumented session, then put
//    it back in the test folder before running any other installer action.
const fs=require('node:fs'),p=require('node:path'),C=require('node:crypto'),cp=require('node:child_process'),a=require('node:assert/strict');
const bench=String.raw`C:\DoveLab\RN20261219`,lab=p.join(bench,'ae501');
const root=String.raw`E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust\ae501`;
const profile=String.raw`C:\Users\Administrator\AppData\Roaming`,cep=p.join(profile,'Adobe/CEP/extensions'),test=p.join(cep,'DoveRustLab_ae501'),dest=p.join(cep,'DoveRust'),home=p.join(profile,'DoveRust-Packages');
const config=p.join(lab,'cep-stage.json'),marker='c771a5c4cc40141bf490632f7d9c1b9bdd5140447a700663a6cad42dd5a50e36';
function good(f,isDir=false){
 const s=fs.lstatSync(f);
 a(!s.isSymbolicLink()&&(isDir?s.isDirectory():s.isFile()&&s.nlink===1),f);
 a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());
 return f;
}
function parents(f){for(;;){good(f,true);if(p.dirname(f)===f)return;f=p.dirname(f);}}
const bytes=f=>fs.readFileSync(good(f)),sha=f=>C.createHash('sha256').update(bytes(f)).digest('hex'),read=f=>JSON.parse(bytes(f));
const save=(f,data)=>fs.writeFileSync(f,JSON.stringify(data,null,2)+'\n',{flag:'wx',flush:true});
function scan(dir){
 const files={};parents(dir);
 function rec(d,prefix){
  for(const n of fs.readdirSync(d,{withFileTypes:true})){
   const file=p.join(d,n.name),name=prefix+n.name;
   if(n.isDirectory()){good(file,true);rec(file,name+'/');}else files[name]=sha(file);
  }
 }
 rec(dir,'');return files;
}
function idle(){
 const list=cp.execFileSync(String.raw`C:\Windows\System32\tasklist.exe`,['/fo','csv','/nh'],{windowsHide:true,encoding:'utf8'});
 a(list.includes('System')&&list.includes('node.exe'));
 a(!/^"(?:AfterFX|aerender|aerendercore|AfterFX\.com)(?:\.exe)?"/im.test(list),'AE is running');
}
function checkId(v,content){
 a.equal(process.platform,'win32');a.equal(process.env.DOVE_LAB,bench);a.equal(process.env.APPDATA,profile);
 a.equal(v.run,'ae501');a.equal(v.content,content);a.equal(v.port,51298);a.equal(v.proof,root);
 a.equal(v.output,lab);a.equal(v.fixture,p.join(lab,'fixture.aep'));
 a.equal(sha(v.fixture),'ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f');
 a.deepEqual(scan(p.join(cep,'Dove')),v.baseline);a.deepEqual(scan(p.join(cep,'DoveNext')),v.next);
}
function checkArchive(old,receipt,zip){
 const z=read(receipt),expected={...old.installed};a.equal(expected['.debug'],marker);delete expected['.debug'];
 a.equal(z.sha256,zip);a.equal(z.identity.content,old.content);
 a.deepEqual(z.payload,expected,'payload differs from the lab or inherited runtime');
 return expected;
}
// Retain all three managed revisions, including the first chocolate edition.
// Only the exact verified disabled index can precede a new art pass.
function disabledArchive(){
 const manifest=p.join(home,'index.json');
 const prior=p.join(root,'zip-bf3735c0'),legacy=p.join(root,'zip-dc35a8da'),ack=read(p.join(prior,'pause-wide.result.json'));parents(legacy);
 parents(home);parents(prior);parents(p.join(home,'versions'));
 a.deepEqual(fs.readdirSync(home).sort(),['index.json','versions']);
 const expected='4c9a92302b291e1c68c9b02c126fb5a387f3022d4d320b25b7153e83610b9175';
 a.equal(sha(manifest),expected);a.equal(ack.after.index.toLowerCase(),expected);a.equal(ack.code,0);
 const state=read(manifest).state;
 a.equal(state.host,'win32');a.equal(state.active,null);a.equal(ack.after.visible,false);
 const receipts=[
  [state.disabled,'2b91785823e1a6646e8d12c3cea0706beb7b4d6a69770d82e2903fd22cb10051','bf3735c0','verification.json','6156b0efbdf6d4bd3e67ed6d09f3bd694696744891d207b17b17d2b00a7439af'],
  [state.previous,'2cb68b2551a29cdf6a14dadbb926124fa7df717e5827b99b889e4c8be847ae1e','dc35a8da','verification.json','943c702f5e0957ff904f6b832c81c27be9ffddea2d1c50ba7dffd17cec1ba526'],
  [Object.keys(state.versions).find(k=>state.versions[k].code==='027029e8'),'85c8df96db37f3c65ba0ec170f3d4798546b1e6b816c950c86d36bbed2006e81','027029e8','verification-prior.json','329077b1aea65116838e3d44e846c57db80e0f008d6d618c816aed2a63694117']
 ];
 a.deepEqual(fs.readdirSync(p.join(home,'versions')).sort(),receipts.map(r=>r[1]).sort());
 for(const [found,id,code,name,digest] of receipts){
  a.equal(found,id);const z=read(p.join(code==='bf3735c0'?prior:legacy,name));a.equal(z.sha256,digest);a.equal(z.identity.content,code);
  a.deepEqual(state.versions[id],{code,files:z.payload});
  a.deepEqual(scan(p.join(home,'versions',id)),z.payload);
 }
 a.equal(ack.archive,receipts[0][4]);a.equal(ack.after.disabled,state.disabled);
 a.equal(sha(manifest),expected);
 return {index:expected,disabled:state.disabled,previous:state.previous};
}
function confirm(content,zip,op){
 a.match(content,/^[a-f0-9]{8}$/);a.match(zip,/^[a-f0-9]{64}$/);a(['retire','verify','attach','check','detach'].includes(op));
 parents(lab);parents(root);parents(cep);const meta=read(config);checkId(meta,content);
 const oldDir=p.join(lab,'retired-'+content),record=p.join(root,'zip-'+content);
 if(op!=='check')idle();
 if(op==='retire'){
  a.equal(meta.extension,test);a(!meta.zip);a.equal(meta.installed['.debug'],marker);
  for(const f of [dest,record,oldDir])a(!fs.existsSync(f),f);
  const earlier=fs.existsSync(home)?disabledArchive():null;
  if(earlier){
   a(meta.installed['img/dove-script.svg']&&meta.installed['css/atelier.css']&&meta.installed['js/card-previews.js']);
   a.equal(Object.keys(meta.installed).filter(k=>/^img\/studio\/[-\w]+\.png$/.test(k)).length,121);
  }
  const slot=p.join(root,'hot-'+meta.hot);parents(slot);
  a.deepEqual(meta,read(p.join(slot,'cep-stage.json')));
  a.deepEqual(scan(test),meta.installed);fs.mkdirSync(record);parents(record);
  save(p.join(record,'lab.json'),meta);save(p.join(record,'retire.intent.json'),{content,zip,to:oldDir,earlier,at:new Date()});
  a.equal(p.dirname(oldDir),lab);a.equal(p.dirname(test),cep);a.equal(p.parse(test).root,p.parse(oldDir).root);
  if(earlier)a.deepEqual(disabledArchive(),earlier);else a(!fs.existsSync(home));
  a(!fs.existsSync(dest));a(!fs.existsSync(oldDir));idle();
  fs.renameSync(test,oldDir);a.deepEqual(scan(oldDir),meta.installed);
  save(p.join(record,'retired.json'),{content,zip,at:new Date()});return {content,op};
 }
 parents(record);a.equal(read(p.join(record,'retired.json')).zip,zip);a(!fs.existsSync(test));
 const old=read(p.join(record,'lab.json'));a.equal(old.extension,test);a.deepEqual(scan(oldDir),old.installed);
 const receipt=p.join(record,'verification.json'),expected=checkArchive(old,receipt,zip);
 const statePath=p.join(home,'index.json');parents(home);const state=read(statePath).state;
 a.equal(state.host,'win32');a(state.active&&!state.disabled);
 const current=state.versions[state.active];a.equal(current.code,content);
 a.deepEqual(current.files,expected);a.equal(current.files['.debug'],undefined);
 const date=new Date(),info={op,at:date,zip,content,receipt:sha(receipt),index:sha(statePath),revision:state.active,installed:Object.keys(expected).length};
 const clean={...old,extension:dest,zip,installed:expected};
 const instrumented={...clean,installed:{...expected,'.debug':marker}};
 if(op==='check'){
  a.deepEqual(meta,instrumented);a.deepEqual(scan(dest),instrumented.installed);
  a.equal(read(p.join(record,'attach.json')).index,info.index);return info;
 }
 if(op==='verify'||op==='attach'){
  a.deepEqual(meta,old);a.deepEqual(scan(dest),expected);
  if(op==='verify'){save(p.join(record,'verify.json'),info);return info;}
  a.equal(read(p.join(record,'verify.json')).index,info.index);
  save(p.join(record,'attach.intent.json'),info);idle();
  fs.copyFileSync(p.join(oldDir,'.debug'),p.join(dest,'.debug'),fs.constants.COPYFILE_EXCL);
  a.deepEqual(scan(dest),instrumented.installed);
 }else{
  a.deepEqual(meta,instrumented);a.deepEqual(scan(dest),instrumented.installed);
  a.equal(read(p.join(record,'attach.json')).index,info.index);
  const to=p.join(lab,'returned-'+content+'.debug');a(!fs.existsSync(to));save(p.join(record,'detach.intent.json'),info);idle();
  a.equal(sha(p.join(dest,'.debug')),marker);fs.renameSync(p.join(dest,'.debug'),to);
  a.equal(sha(to),marker);a.deepEqual(scan(dest),expected);
 }
 const stage=p.join(lab,'stage-'+content+'-'+op+'.json');save(stage,op==='attach'?instrumented:clean);
 a.deepEqual(read(config),meta);fs.renameSync(stage,config);a.deepEqual(read(config),op==='attach'?instrumented:clean);
 save(p.join(record,op+'.json'),info);return info;
}
// Enter a fresh no-gallery lab after a ZIP-based test. The old catalogue is
// preserved in retired-<code>. Only the lab-owned runtime is reused.
function joinLab(source,newCode,zip,op){
 a.match(newCode,/^[0-9a-f]{8}$/);a(['lab-plan','lab-stage'].includes(op));
 const content='bf3735c0',oldDir=p.join(lab,'retired-'+content),record=p.join(root,'zip-'+content);
 const original=read(p.join(record,'lab.json')),index=p.join(home,'index.json');
 parents(oldDir);parents(cep);parents(home);parents(record);parents(source);idle();
 const disabled='2b91785823e1a6646e8d12c3cea0706beb7b4d6a69770d82e2903fd22cb10051';
 function verify(){
  idle();
  for(const name of [test,dest])a(!fs.existsSync(name),name);
  a.equal(sha(index),'4c9a92302b291e1c68c9b02c126fb5a387f3022d4d320b25b7153e83610b9175');
  const state=read(index).state;a(!state.active&&state.disabled===disabled);
  a.equal(read(p.join(record,'detach.json')).zip,zip);
  a.equal(read(p.join(record,'retired.json')).zip,zip);
  const installed=checkArchive(original,p.join(record,'verification.json'),zip);
  a.deepEqual(installed,state.versions[disabled].files);
  a.deepEqual(read(config),{...original,extension:dest,zip,installed});
  a.deepEqual(read(p.join(root,'hot-'+original.hot,'cep-stage.json')),original);
  a.equal(original.extension,test);checkId(original,content);
  a.equal(sha(p.join(lab,'returned-'+content+'.debug')),marker);
 }
 verify();a.equal(disabledArchive().disabled,disabled);a.deepEqual(scan(oldDir),original.installed);
 a.equal(source,p.join(bench,'backup',newCode,'Dove'));
 const all=read(p.join(bench,'backup',newCode+'-sha256.json'));
 const snap=scan(source);a.deepEqual(Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('Dove/')).map(([k,v])=>[k.slice(5),v])),snap);
 a.equal(snap['CSXS/manifest.xml'],original.installed['CSXS/manifest.xml']);
 a(snap['img/dove-script.svg']&&snap['css/atelier.css']&&!snap['js/card-previews.js']);
 a(!Object.keys(snap).some(k=>/^img\/studio\/|^bin\/|^\./.test(k)));
 const oldBin=p.join(oldDir,'bin');parents(oldBin);const runtime=scan(oldBin);
 a.deepEqual(Object.fromEntries(Object.entries(original.installed).filter(([k])=>k.startsWith('bin/')).map(([k,h])=>[k.slice(4),h])),runtime);
 const extra=Object.fromEntries(Object.entries(original.installed).filter(([k])=>k.startsWith('bin/')||k==='.debug'));
 const next=fs.readdirSync(root).filter(k=>/^hot-\d+$/.test(k)).length+1;
 const folder=p.join(root,'hot-'+next),tmp=p.join(lab,'atelier-'+newCode),staged=p.join(lab,'atelier-'+newCode+'.json');
 a.equal(p.dirname(folder),root);a.equal(p.dirname(oldDir),lab);a.equal(p.dirname(tmp),lab);
 a.equal(p.dirname(test),cep);a.equal(p.dirname(oldBin),oldDir);a.equal(p.parse(oldDir).root,p.parse(test).root);
 for(const f of [folder,tmp,staged])a(!fs.existsSync(f),f);
 const meta={...original,content:newCode,hot:next,installed:{...snap,...extra}};
 const plan={op,at:new Date(),from:content,to:newCode,zip,hot:next,product:Object.keys(snap).length,runtime:Object.keys(runtime).length};
 if(op==='lab-plan')return plan;
 const seal=p.join(source,'../qa/seal.cjs');
 for(const [name,expected] of Object.entries(all))if(name.startsWith('qa/'))a.equal(sha(p.join(p.dirname(source),name)),expected);
 fs.mkdirSync(folder);parents(folder);
 const out=p.join(folder,'frozen.json');
 cp.execFileSync(process.execPath,[seal,out],{windowsHide:true});
 const sealed=read(out);a.deepEqual(sealed.snap,snap);a.equal(sealed.content,newCode);
 fs.mkdirSync(tmp);parents(tmp);
 for(const k of Object.keys(snap)){
  const file=p.join(tmp,k);a(file.startsWith(tmp+p.sep));fs.mkdirSync(p.dirname(file),{recursive:true});
  fs.copyFileSync(p.join(source,k),file,fs.constants.COPYFILE_EXCL);
 }
 fs.copyFileSync(p.join(oldDir,'.debug'),p.join(tmp,'.debug'),fs.constants.COPYFILE_EXCL);
 a.deepEqual(scan(tmp),{...snap,'.debug':marker});save(staged,meta);
 save(p.join(folder,'cep-stage.json'),meta);save(p.join(folder,'before.json'),read(config));
 save(p.join(folder,'intent.json'),{...plan,oldDir,oldBin,tmp,test,config});
 verify();a.deepEqual(scan(oldDir),original.installed);a.equal(fs.realpathSync.native(oldBin),oldBin);
 const newBin=p.join(tmp,'bin');a.equal(p.dirname(newBin),tmp);a(!fs.existsSync(newBin));
 fs.renameSync(oldBin,newBin);
 a.deepEqual(scan(tmp),meta.installed);verify();parents(tmp);parents(cep);
 idle();fs.renameSync(tmp,test);a.deepEqual(scan(test),meta.installed);
 a.deepEqual(read(staged),meta);a.deepEqual(read(config),read(p.join(folder,'before.json')));
 fs.renameSync(staged,config);a.deepEqual(read(config),meta);checkId(meta,newCode);idle();
 save(p.join(folder,'receipt.json'),{...plan,done:new Date(),config:sha(config)});
 return plan;
}
module.exports={confirm,checkArchive,joinLab,disabledArchive};
if(require.main===module) {
 if(/^lab-/.test(process.argv[4]))console.log(joinLab(p.join(bench,'backup',process.argv[2],'Dove'),...process.argv.slice(2)));
 else console.log(confirm(...process.argv.slice(2)));
}