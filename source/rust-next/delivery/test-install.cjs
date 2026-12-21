'use strict';
// Dedicated lab only. No real CEP, task list, system settings or Adobe calls.
// The Windows Check/Status wrappers really run; version-switch operations use the
// exact extracted setup.cjs with a deterministic idle probe instead of querying AE.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const [label]=process.argv.slice(2);
assert.equal(process.argv.length,3);
assert.equal(process.platform,'win32');
assert.match(label,/^(win|mac)-local-\d\d$/);
const kind=label.slice(0,3),mac=kind==='mac';
const sandbox='C:\\DoveLab\\RN20261219\\installer-test';
const lab=path.join(sandbox,label);
for(let p=lab;p!==path.dirname(p);p=path.dirname(p)){
 const st=fs.lstatSync(p);
 assert(st.isDirectory()&&!st.isSymbolicLink());
}
assert.equal(fs.realpathSync.native(lab).toLowerCase(),lab.toLowerCase());
const runId=Date.now().toString(36);
const out=path.join(lab,'result-'+runId+'.jsonl');
const log=fs.openSync(out,'wx');
const record=row=>{const s=JSON.stringify(row);fs.writeSync(log,s+'\n');console.log(s)};
const metadata=JSON.parse(fs.readFileSync(path.join(lab,'fixture.json'),'utf8'));
assert.equal(metadata.kind,kind);
assert.equal(metadata.prior,'Previous');
assert.equal(metadata.current,'Candidate (Dove & Rust!)');
const newer=path.join(lab,'Candidate (Dove & Rust!)'),older=path.join(lab,metadata.prior);
const home=path.join(lab,'隔离用户 (甲) AppData '+runId),oldSupport=path.join(home,'Adobe','CEP','extensions');
const live=path.join(oldSupport,'DoveRust'),owner=path.join(home,'DoveRust-Packages');
const sources=[newer,older];
for(const [d,row] of [[newer,metadata.source],[older,metadata.previous]]){
 for(const p of [d,path.join(d,'Installer')]){
  assert(!fs.lstatSync(p).isSymbolicLink());assert.equal(fs.realpathSync.native(p).toLowerCase(),p.toLowerCase());
 }
 assert.equal(checksum(path.join(d,'Installer','setup.cjs')),row.setup);
}
assert.equal(checksum(path.join(newer,'SHA256SUMS.txt')),metadata.source.sums);
const modules=sources.map(d=>require(path.join(d,'Installer','setup.cjs')));
const [next,prior]=modules;
assert.equal(next.code,metadata.source.code);
assert.equal(prior.code,metadata.previous.code);
assert.equal(next.host,mac?'darwin':'win32');
assert.equal(prior.host,next.host);
assert.notEqual(next.revision,prior.revision);
assert.equal(fs.existsSync(home),false);
const vault=path.join(lab,'哨兵'+runId);
const write=(p,b)=>fs.writeFileSync(p,b,{flag:'wx'});
fs.mkdirSync(vault);
write(path.join(vault,'do-not-change'),'protected');
const oldPrograms=[['Dove','com.local.dove.panel'],['DoveNext','com.local.dove.next'],['other','org.example.plugin']];
const original=new Map();
for(const [n,id] of oldPrograms){
 const d=path.join(oldSupport,n,'CSXS');fs.mkdirSync(d,{recursive:true});
 const f=path.join(d,'manifest.xml'),value='<ExtensionManifest ExtensionBundleId="'+id+'"/>';
 write(f,value);original.set(f,value);
}
const oldCheck=()=>{
 assert.equal(fs.readFileSync(path.join(vault,'do-not-change'),'utf8'),'protected');
 for(const [file,bytes]of original)assert.equal(fs.readFileSync(file,'utf8'),bytes);
 assert.deepEqual(fs.readdirSync(oldSupport).filter(n=>n!=='DoveRust').sort(),oldPrograms.map(x=>x[0]).sort());
};
const marker='dedicated sandbox sentinel\n',activeIndex=path.join(owner,'index.json');
function disk(){
 let b=0;
 function add(p){const s=fs.lstatSync(p);if(s.isSymbolicLink())return;
  if(s.isDirectory())for(const n of fs.readdirSync(p))add(path.join(p,n));else b+=s.size}
 add(lab);return b;
}
function checksum(p){return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}
function proof(){
 const data=fs.existsSync(activeIndex)?JSON.parse(fs.readFileSync(activeIndex,'utf8')).state:null;
 if(data){
  if(data.active)assert.equal(checksum(path.join(live,'jsx','bootstrap.jsx')),data.versions[data.active].files['jsx/bootstrap.jsx']);
  else assert.equal(fs.existsSync(live),false);
  assert.equal(fs.existsSync(path.join(owner,'Pending')),false);
 }
 return data?{active:data.active&&data.versions[data.active].code,disabled:data.disabled&&data.versions[data.disabled].code,backup:data.previous&&data.versions[data.previous].code,index:checksum(activeIndex)}:{active:null};
}
let passed=0;
function test(name,body){
 const t=Date.now();
 try{
  const extra=body()||{};
  oldCheck();
  const state=proof();
  record({name,ok:true,ms:Date.now()-t,...state,...extra});passed++;
 }catch(e){record({name,ok:false,reason:e.message,stack:e.stack,ms:Date.now()-t});throw e}
}
function rejected(job,re){
 let error;try{job()}catch(e){error=e}
 assert.ok(error,'Expected rejection');assert.match(error.message,re);
 return {rejected:error.message.split('\n')[0]};
}
function manifest(root){
 const rows=fs.readFileSync(path.join(root,'SHA256SUMS.txt'),'utf8').trimEnd().split('\n');
 return Object.fromEntries(rows.map(row=>[row.slice(66),row.slice(0,64)]));
}
function reclaimPriorRuntime(){
 // Keep the installer and manifests for review, reclaim only the already
 // verified duplicate runtime bytes once the previous version is installed.
 prior.verifyPackage(older);
 const root=path.join(older,'DoveRust'),base=path.join(root,'bin');
 const dirs=new Set([base]);
 for(const [name,hash] of Object.entries(manifest(older))){
   if(!name.startsWith('DoveRust/bin/'))continue;
   const file=path.resolve(older,name);
   assert(file.startsWith(base+path.sep)&&fs.realpathSync.native(file).toLowerCase()===file.toLowerCase());
   assert.equal(fs.lstatSync(file).nlink,1);assert.equal(checksum(file),hash);
   for(let d=path.dirname(file);d!==base;d=path.dirname(d))dirs.add(d);
   fs.unlinkSync(file);
 }
 for(const d of [...dirs].sort((a,b)=>b.length-a.length))fs.rmdirSync(d);
}
function run(action,result,unit=next){
 const r=unit.deploy(home,sources[modules.indexOf(unit)],action,()=>{});
 assert.equal(r.result,result);
 return {operation:r.result,expected:unit.code};
}
const invoke=(idle=()=>{},services={},action='install')=>next.deploy(home,newer,action,idle,services);
function altered(file,action){
 const tmp=path.join(vault,'held');
 fs.renameSync(file,tmp);write(file,marker);
 try{return action()}finally{
   assert.equal(fs.readFileSync(file,'utf8'),marker);fs.unlinkSync(file);fs.renameSync(tmp,file);
 }
}
function extra(file,job){
 write(file,marker);
 try{return job()}finally{assert.equal(fs.readFileSync(file,'utf8'),marker);fs.unlinkSync(file)}
}
function linked(link,target,job){
 fs.symlinkSync(target,link,'junction');
 try{return job()}finally{assert(fs.lstatSync(link).isSymbolicLink());fs.unlinkSync(link)}
}
function wrapper(which,expected,alias=false){
 assert(!mac&&['校验文件.cmd','查看状态.cmd'].includes(which));
 const env={...process.env,APPDATA:home,LOCALAPPDATA:lab,USERPROFILE:lab,TMP:lab,TEMP:lab,DOVE_RUST_QUIET:'1'};
 delete env.NODE_OPTIONS;delete env.NODE_PATH;
 const r=cp.spawnSync(path.join(process.env.SystemRoot,'System32','cmd.exe'),['/D','/V:OFF','/Q','/C',alias?'AliasRoot\\'+which:which],{
   cwd:alias?lab:newer,env,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:120000,windowsHide:true});
 assert.equal(r.status,expected,[r.error,r.stdout,r.stderr].join(' '));
 return {wrapper:which,exit:r.status,stdout:r.stdout.trim().slice(0,220)};
}
function readOnly(fn){
 const names=['writeFileSync','appendFileSync','writeSync','copyFileSync','unlinkSync','renameSync','rmdirSync','mkdirSync','rmSync','chmodSync','linkSync','symlinkSync','truncateSync','openSync'];
 const old=Object.fromEntries(names.map(n=>[n,fs[n]])),events=[];
 try{
   for(const name of names)fs[name]=function(file,flags){
    if(name==='openSync'&&(flags==='r'||typeof flags==='number'&&!(flags&(fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_RDWR|fs.constants.O_WRONLY))))return old[name].apply(this,arguments);
    events.push(name);throw Error('status wrote '+name);
   };
   return fn();
 }finally{Object.assign(fs,old);assert.deepEqual(events,[])}
}
function interrupted(phase,action='install'){
 const orig={renameSync:fs.renameSync,unlinkSync:fs.unlinkSync};
 const beforeHash=checksum(activeIndex),pending=path.join(owner,'Pending'),ticket=path.join(pending,'operation.json');
 let calls=0,simulated=0;
 fs.renameSync=function(a,b){
  if(phase==='between'&&b===live ||phase==='precommit'&&(b===activeIndex||a===live||b===live&&action==='disable')){
    // For precommit, allow the planned first move out of the live directory.
    if(!(phase==='precommit'&&a===live&&String(b).startsWith(path.join(owner,'versions'))&&simulated===0)){
      simulated++;throw Error('simulated unfinished rename');
    }
  }
  return orig.renameSync.apply(this,arguments);
 };
 fs.unlinkSync=function(f){
  if(phase==='staged'&&f.startsWith(path.join(pending,'New'))||phase==='committed'&&f===path.join(pending,'index.before')){
    simulated++;throw Error('simulated interrupted cleanup');
  }
  return orig.unlinkSync.apply(this,arguments);
 };
 try{
  rejected(()=>invoke(()=>{if(phase==='staged'&&++calls===2)throw Error('simulated cancelled install')},{},action),/自动恢复无法确认|请保留现场/);
 }finally{Object.assign(fs,orig)}
 assert(simulated>=1);
 const report=readOnly(()=>invoke(undefined,{},'status'));
 assert.equal(report.result,phase==='committed'?'pending-confirm':'pending-revert');
 const pendingHash=checksum(ticket);
 const inject=alive=>({ownerAlive(pid){assert.equal(pid,process.pid);return alive}});
 const resume=alive=>invoke(undefined,inject(alive),'restore');
 rejected(()=>resume(true),/仍在运行/);
 assert.equal(checksum(ticket),pendingHash);
 rejected(()=>invoke(),/正在运行/);
 extra(path.join(pending,'foreign'),()=>{
  assert.equal(readOnly(()=>invoke(undefined,{},'status')).result,'blocked');
  rejected(()=>resume(false),/未知条目/);
 });
 altered(ticket,()=>{
  assert.equal(readOnly(()=>invoke(undefined,{},'status')).result,'blocked');
  rejected(()=>resume(false),/JSON|Unexpected token|无效|中断/);
 });
 assert.equal(checksum(ticket),pendingHash);
 const result=resume(false).result;
 assert.equal(result,phase==='committed'?'confirmed':'recovered');
 if(result==='recovered')assert.equal(checksum(activeIndex),beforeHash);
 assert.equal(fs.existsSync(pending),false);
 if(phase==='committed')prior.verify(live);
 else if(action==='install')prior.verify(live);
 else next.verify(live);
 return {simulation:phase,action,diagnosis:report.result,readOnly:true,ownerBusyRejected:true,unknownRejected:true,result};
}

function failmove(stage){
 const old=fs.renameSync;
 let fired=0;
 const before=checksum(activeIndex);
 fs.renameSync=function(a,b){
   if(!fired&&((stage==='activation'&&b===live)||(stage==='index'&&b===activeIndex))){
    fired++;throw Error('simulated '+stage+' failure');
   }
   return old.apply(this,arguments);
 };
 try{
   const r=rejected(()=>invoke(),/simulated/);
   assert.equal(checksum(activeIndex),before);
   assert.equal(fired,1);prior.verify(live);
   return r;
 }finally{fs.renameSync=old}
}
record({kind:'begin',macSimulated:mac,host:'win32',node:process.version,source:metadata.source,installationScripts:metadata.source.scope,
 prior:metadata.previous,productionScript:checksum(path.join(newer,'Installer','setup.cjs')),idleProbe:'deterministic, no process inspection',cwd:'lab only'});
if(!mac){
 test('Windows CMD, .NET SHA256, extracted CJK-safe install path',()=>wrapper('校验文件.cmd',0));
 test('Windows CMD rejects linked package root',()=>linked(path.join(lab,'AliasRoot'),newer,()=>wrapper('校验文件.cmd',3,true)));
 test('Windows CMD rejects changed script before launching Node',()=>altered(path.join(newer,'Installer','setup.cjs'),()=>wrapper('校验文件.cmd',3)));
 test('Windows CMD rejects changed runtime before launch',()=>altered(path.join(newer,'DoveRust','bin','win','node','node.exe'),()=>wrapper('校验文件.cmd',3)));
}
test('package check',()=>run('check','checked'));
test('status on clean support',()=>run('status','status'));
test('disable when absent',()=>run('disable','absent'));
test('reject unknown action',()=>rejected(()=>invoke(undefined,{},'../other'),/未知操作/));
test('do not query or modify external folders',()=>rejected(()=>next.deploy(home,newer,'install',()=>{throw Error('simulated busy')}),/simulated busy/));
test('idle probe parsing',()=>{
 const idle=mac?'Finder\nTerminal\n':'"explorer.exe","1234"\r\n';next.idleText(idle);
 const busy=mac?['Adobe After Effects 2027','After Effects','aerendercore']:['AfterFX.exe','AfterFX.com','aerender.exe','aerendercore.exe'];
 for(const key of busy)assert.throws(()=>next.idleText(idle+(mac?key:'"'+key+'","48"')),/后台渲染/);
 assert.throws(()=>next.idleText(''),/无法确认/);return {busyNames:busy.length};
});
test('reject traversal path in checksum manifest',()=>{
 const file=path.join(newer,'SHA256SUMS.txt'),before=fs.readFileSync(file);
 try{
  fs.appendFileSync(file,'0'.repeat(64)+'  ../outside\n');
  return rejected(()=>invoke(),/不安全/);
 }finally{fs.writeFileSync(file,before)}
});
test('reject extra source file',()=>extra(path.join(newer,'DoveRust','.debug'),()=>rejected(()=>invoke(),/未知文件/)));
test('reject source bin override',()=>altered(path.join(newer,'DoveRust',mac?'bin/mac/PeiBaoFlowRoto':'bin/win/dove-headroom.exe'),()=>rejected(()=>invoke(),/校验失败/)));
test('reject changed checksums',()=>altered(path.join(newer,'SHA256SUMS.txt'),()=>rejected(()=>invoke(),/清单条目/)));
test('reject missing source',()=>{
 const x=path.join(newer,'DoveRust','camera.html'),temp=path.join(lab,'temp');
 fs.renameSync(x,temp);
 try{return rejected(()=>invoke(),/缺少文件/)}finally{fs.renameSync(temp,x)}
});
test('reject source directory junction',()=>linked(path.join(newer,'DoveRust','foreign'),vault,()=>rejected(()=>invoke(),/链接/)));
test('reject hardlinked source file',()=>{
 const x=path.join(newer,'DoveRust','index.html'),y=path.join(vault,'hardlink');
 fs.linkSync(x,y);
 try{return rejected(()=>invoke(),/硬链接/)}finally{fs.unlinkSync(y)}
});
test('reject linked support',()=>linked(path.join(lab,'alias'),home,()=>rejected(()=>next.deploy(path.join(lab,'alias'),newer,'install',()=>{}),/链接/)));
test('reject escaped support path',()=>rejected(()=>next.deploy(home+'\\..\\哨兵',newer,'install',()=>{}),/绝对路径/));
test('reject conflicting extension ID',()=>{
 const dup=path.join(oldSupport,'Duplicate'),dir=path.join(dup,'CSXS'),file=path.join(dir,'manifest.xml');
 fs.mkdirSync(dup);fs.mkdirSync(dir);write(file,'<ExtensionBundle ExtensionBundleId="com.local.dove.rust"/>');
 try{return rejected(()=>invoke(),/相同标识/)}finally{fs.unlinkSync(file);fs.rmdirSync(dir);fs.rmdirSync(dup)}
});
test('reject target junction',()=>linked(live,vault,()=>rejected(()=>invoke(),/链接/)));
test('reject unknown same-name folder',()=>{
 fs.mkdirSync(live);
 try{return extra(path.join(live,'foreign.txt'),()=>rejected(()=>invoke(),/未知文件/))}finally{fs.rmdirSync(live)}
});
test('unexpected live directory at the switch is kept intact',()=>{
 let calls=0;
 const victim=path.join(live,'unmanaged.txt');
 try{
  const result=rejected(()=>invoke(()=>{if(++calls===2){fs.mkdirSync(live);write(victim,marker)}}),/安装途中/);
  assert.equal(fs.readFileSync(victim,'utf8'),marker);return result;
 }finally{if(fs.existsSync(victim)&&fs.readFileSync(victim,'utf8')===marker){fs.unlinkSync(victim);fs.rmdirSync(live)}}
});
test('prior installation coexists with three external extensions',()=>run('install','installed',prior));
test('same content reinstallation retains original live directory',()=>{
 const ino=fs.statSync(live).ino,idx=checksum(activeIndex);
 const r=run('install','same',prior);assert.equal(ino,fs.statSync(live).ino);assert.equal(idx,checksum(activeIndex));return r;
});
const galleryRoot=path.join(newer,'DoveRust/img/studio');
const galleryFiles=fs.existsSync(galleryRoot)?fs.readdirSync(galleryRoot):[];
const cap=!mac&&fs.existsSync(path.join(newer,'DoveRust/css/atelier.css'))&&
 fs.existsSync(path.join(newer,'DoveRust/img/dove-script.svg'))&&fs.existsSync(path.join(newer,'DoveRust/js/card-previews.js'))&&
 galleryFiles.length===121&&!galleryFiles.some(name=>/^(?:pip|slit|portal)\.png$/i.test(name))?1664*1024**2:Math.floor(1.4*1024**3);
const beforeRelease=disk();assert(beforeRelease<=cap);reclaimPriorRuntime();
test('reject changed installed runtime',()=>altered(path.join(live,mac?'bin/mac/PeiBaoFlowRoto':'bin/win/dove-headroom.exe'),()=>rejected(()=>invoke(),/校验失败/)));
test('reject unknown live file',()=>extra(path.join(live,'.debug'),()=>rejected(()=>invoke(),/未知文件/)));
test('reject unknown live folder',()=>{
 const p=path.join(live,'Extra');fs.mkdirSync(p);
 try{return rejected(()=>invoke(),/未知子目录/)}finally{fs.rmdirSync(p)}
});
test('reject pending lock',()=>{
 const p=path.join(owner,'Pending');fs.mkdirSync(p);
 try{return rejected(()=>invoke(),/正在运行/)}finally{fs.rmdirSync(p)}
});
test('reject changed record',()=>altered(activeIndex,()=>rejected(()=>invoke(),/JSON|Unexpected token|Invalid|管理记录格式无效/)));
test('reject valid-checksum record replacing trusted binary',()=>{
 const backup=fs.readFileSync(activeIndex),{state}=JSON.parse(backup),row=state.versions[state.active];
 const sha=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
 row.files[mac?'bin/mac/PeiBaoFlowRoto':'bin/win/dove-headroom.exe']='0'.repeat(64);
 state.active=sha(row);state.versions={[state.active]:row};
 fs.writeFileSync(activeIndex,JSON.stringify({state,sha256:sha(state)})+'\n');
 try{return rejected(()=>invoke(),/运行文件清单/)}finally{fs.writeFileSync(activeIndex,backup)}
});
test('reject active edits before moving a previously verified tree',()=>{
 const before=fs.statSync(live,{bigint:true}).ino,x=path.join(live,'foreign');
 let calls=0;
 try{
  const result=rejected(()=>invoke(()=>{if(++calls===2)write(x,marker)}),/未知文件/);
  assert.equal(fs.statSync(live,{bigint:true}).ino,before);
  assert.equal(fs.readFileSync(x,'utf8'),marker);return result;
 }finally{if(fs.existsSync(x)&&fs.readFileSync(x,'utf8')===marker)fs.unlinkSync(x)}
});
test('abort empty stage before writing',()=>rejected(()=>invoke(()=>{},{copy(){throw Error('simulated lack of space')}}),/lack of space/));
test('busy after staging, old installation preserved',()=>{
 let calls=0;const r=rejected(()=>invoke(()=>{if(++calls===2)throw Error('simulated AE restart')}),/simulated AE restart/);
 assert.equal(calls,2);prior.verify(live);return r;
});
test('abort after previous version was moved',()=>failmove('activation'));
test('abort after candidate was moved, before state commit',()=>failmove('index'));
for(const point of ['staged','between','precommit'])test('simulated interruption '+point,()=>interrupted(point));
test('managed upgrade',()=>run('install','upgraded'));
test('idempotent after upgrade',()=>run('install','same'));
test('separate exact admission leaves the service paths alone until install',()=>{
 const own=path.join(lab,'adoption '+runId),target=path.join(own,'Adobe','CEP','extensions','DoveRust');
 const service=path.join(own,'DoveRust-Packages');
 fs.mkdirSync(path.dirname(target),{recursive:true});
 const request=action=>next.deploy(own,newer,action,()=>{});
 // Temporarily re-home only our already verified test copy. Verify its exact
 // identity before and after the isolated admission case.
 next.verify(live);fs.renameSync(live,target);
 try{
  assert.equal(readOnly(()=>request('status')).result,'unmanaged');
  assert.equal(readOnly(()=>request('restore')).result,'unmanaged');
  assert.equal(fs.existsSync(service),false);
  const before=fs.statSync(target,{bigint:true}).ino;
  assert.equal(request('install').result,'same');assert(fs.existsSync(path.join(service,'index.json')));
  assert.equal(fs.statSync(target,{bigint:true}).ino,before);
  assert.equal(request('disable').result,'disabled');
  assert.equal(request('restore').result,'restored');next.verify(target);
 }finally{if(fs.existsSync(target)&&!fs.existsSync(live))fs.renameSync(target,live)}
});
test('runtime files in both copies validated',()=>{
 next.verify(live);prior.verify(path.join(owner,'versions',prior.revision));return {labBytes:disk()};
});
test('reject different manifest registration with UTF16 big endian',()=>{
 const dup=path.join(oldSupport,'OtherDove'),dir=path.join(dup,'CSXS'),file=path.join(dir,'manifest.xml');
 fs.mkdirSync(dup);fs.mkdirSync(dir);write(file,Buffer.from('\ufeff<Extension Id="com.local.dove.rust.panel"/>','utf16le').swap16());
 try{return rejected(()=>invoke(),/相同标识/)}finally{fs.unlinkSync(file);fs.rmdirSync(dir);fs.rmdirSync(dup)}
});
test('reject altered backup',()=>altered(path.join(owner,'versions',prior.revision,'index.html'),()=>rejected(()=>invoke(undefined,{},'rollback'),/校验失败/)));
test('interrupted disable',()=>interrupted('precommit','disable'));
test('postcommit rollback confirmed without repeat',()=>interrupted('committed','rollback'));
test('rollback to tested version',()=>run('rollback','rolled-back'));
test('disabled',()=>run('disable','disabled'));
test('disable while absent',()=>run('disable','absent'));
test('a foreign folder appearing while disabled does not get overwritten',()=>{
 fs.mkdirSync(live);
 try{return extra(path.join(live,'external'),()=>rejected(()=>invoke(undefined,{},'restore'),/停用后/))}finally{fs.rmdirSync(live)}
});
test('status when stopped',()=>run('status','status'));
test('restore exact prior location',()=>run('restore','restored'));
test('restore while active',()=>run('restore','already-active'));
test('rollback to previous package',()=>run('rollback','rolled-back'));
test('rollback reversal',()=>run('rollback','rolled-back'));
test('install checks same content after rollback pair',()=>run('install','same'));
if(!mac)test('real status launcher sees only isolated user',()=>wrapper('查看状态.cmd',0));
test('final byte proof',()=>{next.verify(live);prior.verify(path.join(owner,'versions',prior.revision));return {labBytes:disk()}});
assert(disk()<=cap);
record({kind:'done',passed,runId,labBytes:Math.max(beforeRelease,disk()),externalSentinels:original.size,actualMac:false,hostApplicationTouched:false});fs.closeSync(log);
