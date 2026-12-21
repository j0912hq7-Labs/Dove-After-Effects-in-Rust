'use strict';
// Real local worker tests. The optional second media root can be on exFAT.
// Each test owns a fresh folder. No caller path is erased recursively.
const {test,after}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRequire}=require('node:module'),{wave}=require('../audio-core/qa/common.cjs');
const modulePath=require.resolve('../Dove/js/audio-runner.js'),source=fs.readFileSync(modulePath,'utf8'),local=createRequire(modulePath);
const audio=require('../Dove/js/audio-analysis.js');
os.setPriority(0,10);
const temp=fs.realpathSync(os.tmpdir()),media=fs.realpathSync(process.env.DOVE_PREVIEW_TEST_MEDIA||temp);
const root=fs.mkdtempSync(path.join(temp,'Dove-preview-runtime-')),js=path.join(root,'js');
const bin=process.platform==='win32'?['bin','win','node']:['bin','mac','node',process.arch];
const exe=path.join(root,...bin,process.platform==='win32'?'node.exe':'node');
fs.mkdirSync(path.dirname(exe),{recursive:true});fs.mkdirSync(js);
try{fs.linkSync(process.execPath,exe);}catch(e){fs.copyFileSync(process.execPath,exe,fs.constants.COPYFILE_EXCL);}
const scripts=['audio-analysis.js','audio-worker.js'];
for(const name of scripts)fs.copyFileSync(path.join(path.dirname(modulePath),name),path.join(js,name),fs.constants.COPYFILE_EXCL);
after(()=>{
 assert.equal(fs.realpathSync(root),root);assert.equal(path.dirname(root),temp);
 for(const name of scripts)fs.unlinkSync(path.join(js,name));fs.rmdirSync(js);
 fs.unlinkSync(exe);
 for(let i=bin.length;i>=0;i--)fs.rmdirSync(path.join(root,...bin.slice(0,i)));
});
const raw=wave(44100,.32,[.1,.2]),expected=audio.pcm16Wav(raw);
const bad=code=>Object.assign(Error(code),{code});
const noHardlink={linkSync(){throw bad('EISDIR');}};
function runner(methods={}){
 const io=Object.assign(Object.create(fs),methods),exports={};
 const scope={module:{exports},exports,process,Buffer,console,setTimeout,clearTimeout,setImmediate,clearImmediate,
   __dirname:path.dirname(modulePath),require:k=>k==='fs'?io:local(k)};
 vm.runInNewContext(source,scope,{filename:modulePath});return scope.module.exports;
}
function fixture(t){
 const parent=fs.mkdtempSync(path.join(media,'Dove-preview-proof-')),dir=path.join(parent,'owner'),retired=path.join(parent,'retired');
 const file=path.join(dir,'input.wav'),output=path.join(dir,'preview.wav');
 fs.mkdirSync(dir);fs.writeFileSync(file,raw,{flag:'wx'});
 t.after(()=>{
  assert.equal(fs.realpathSync(parent),parent);assert.equal(path.dirname(parent),media);
  for(const folder of [dir,retired]){
   if(!fs.existsSync(folder))continue;
   assert.equal(fs.realpathSync(folder),folder);
   for(const item of fs.readdirSync(folder)){
    assert.match(item,/^(?:input\.wav|preview\.wav|marker|\.dove-audio-preview-[0-9a-f]{24}\.tmp)$/);
    const p=path.join(folder,item),info=fs.lstatSync(p);
    if(info.isDirectory()){
     assert.equal(p,output);if(fs.existsSync(path.join(p,'marker')))fs.unlinkSync(path.join(p,'marker'));
     fs.rmdirSync(p);
    }else fs.unlinkSync(p);
   }
   fs.rmdirSync(folder);
  }
  fs.rmdirSync(parent);
 });
 return {dir,output,file,retired,opts:{root,file,output},temps:()=>fs.readdirSync(dir).filter(n=>n.endsWith('.tmp'))};
}
test('real media filesystem observed publication, verified bytes, existing name and retry',async t=>{
 const r=runner(),f=fixture(t);let publication;
 assert.equal(await r.previewWav(f.opts,p=>{if(p.stage==='preview'&&p.done===1)publication=p.publication;}),f.output);
 assert.deepEqual(fs.readFileSync(f.output),expected);assert.deepEqual(fs.readFileSync(f.file),raw);assert.deepEqual(f.temps(),[]);
 assert(['exclusive','link'].includes(publication));t.diagnostic('real filesystem publication '+publication);
 await assert.rejects(r.previewWav(f.opts),e=>e.code==='AUDIO_PREVIEW_EXISTS');assert.deepEqual(fs.readFileSync(f.output),expected);
});
for(const force of [false,true])test('cancel after publication and retry, fallback forced='+force,async t=>{
 const f=fixture(t),r=runner(force?noHardlink:{});let job,seen=false;
 job=r.previewWav(f.opts,p=>{if(p.stage==='preview'&&p.done===1){seen=fs.readFileSync(f.output).equals(expected);job.cancel();}});
 await assert.rejects(job,e=>e.code==='AUDIO_CANCELLED');assert(seen);assert(!fs.existsSync(f.output));assert.deepEqual(f.temps(),[]);
 await r.previewWav(f.opts);assert.deepEqual(fs.readFileSync(f.output),expected);
});
for(const kind of ['beforeFile','beforeDirectory','beforeDirectoryChange','afterReplacement','afterTruncate','afterDirectory','afterJobChange','tempReplacement','sourceChange']){
 test('keep unowned resource '+kind,async t=>{
  const f=fixture(t);let job,worked=false,blocked=null;
  const r=runner({...noHardlink,lstatSync(p,opt){
    const st=fs.lstatSync(p,opt);
    if(blocked&&p===f.dir&&opt&&opt.bigint)st.ino+=1n;
    return st;
  }}),target=kind.startsWith('after')?'preview':'worker';
  job=r.previewWav(f.opts,p=>{
    if(worked||p.stage!==target||target==='preview'&&p.done!==1)return;
    try{
    if(kind==='beforeFile')fs.writeFileSync(f.output,'other',{flag:'wx'});
    if(kind==='beforeDirectory'||kind==='afterDirectory'){
     if(kind==='afterDirectory')fs.unlinkSync(f.output);
     fs.mkdirSync(f.output);fs.writeFileSync(path.join(f.output,'marker'),'other',{flag:'wx'});
    }
    if(kind==='beforeDirectoryChange'||kind==='afterJobChange'){
     fs.renameSync(f.dir,f.retired);fs.mkdirSync(f.dir);fs.writeFileSync(f.file,'other',{flag:'wx'});
     fs.writeFileSync(f.output,'other',{flag:'wx'});
    }
    if(kind==='afterReplacement'){fs.unlinkSync(f.output);fs.writeFileSync(f.output,'other',{flag:'wx'});}
    if(kind==='afterTruncate')fs.truncateSync(f.output,0);
    if(kind==='tempReplacement'){
      const target=path.join(f.dir,f.temps()[0]);fs.unlinkSync(target);fs.writeFileSync(target,'other',{flag:'wx'});
    }
    if(kind==='sourceChange')fs.writeFileSync(f.file,'other');
    }catch(e){
      if(!['beforeDirectoryChange','afterJobChange','tempReplacement'].includes(kind)||!['EBUSY','EPERM','EACCES','EEXIST'].includes(e.code))throw e;
      blocked=e.code;t.diagnostic(kind+' blocked by filesystem '+e.code+'; simulating changed directory identity');
    }
    worked=true;if(target==='preview')job.cancel();
  });
  await assert.rejects(job,e=>['AUDIO_PREVIEW_EXISTS','AUDIO_CHANGED','AUDIO_CANCELLED','AUDIO_INPUT'].includes(e.code)||Boolean(blocked&&e.code==='AUDIO_PREVIEW_WRITE'));
  assert(worked);
  if(blocked){assert.deepEqual(fs.readFileSync(f.file),raw);return;}
  if(kind==='beforeDirectory'||kind==='afterDirectory')assert.equal(fs.readFileSync(path.join(f.output,'marker'),'utf8'),'other');
  else if(kind==='afterTruncate')assert.equal(fs.statSync(f.output).size,0);
  else if(kind==='sourceChange')assert.equal(fs.readFileSync(f.file,'utf8'),'other');
  else if(kind==='tempReplacement')assert.equal(fs.readFileSync(path.join(f.dir,f.temps()[0]),'utf8'),'other');
  else assert.equal(fs.readFileSync(f.output,'utf8'),'other');
 });
}
test('partial reads and writes complete with exclusive creation before notification',async t=>{
 const f=fixture(t);let reads=0,writes=0;
 const r=runner({...noHardlink,
  readSync(fd,b,off,len,at){reads++;return fs.readSync(fd,b,off,Math.min(len,313),at);},
  writeSync(fd,b,off,len,at){writes++;return fs.writeSync(fd,b,off,Math.min(len,271),at);}});
 await r.previewWav(f.opts);assert(reads>10&&writes>10);assert.deepEqual(fs.readFileSync(f.output),expected);
});
for(const mode of ['zeroWrite','shortRead','noSpace','checksum','changedBytes','denied'])test('fail closed before notification '+mode,async t=>{
 const f=fixture(t);let done=false,count=0;
 const r=runner({...noHardlink,
  openSync(p,flags,...args){if(mode==='denied'&&p===f.output&&flags==='wx+')throw bad('EACCES');return fs.openSync(p,flags,...args);},
  writeSync(fd,b,off,len,at){
    if(mode==='zeroWrite'||mode==='noSpace'){
      if(count++===0)return fs.writeSync(fd,b,off,Math.min(len,500),at);
      if(mode==='noSpace')throw bad('ENOSPC');return 0;
    }
    if(mode==='changedBytes'){const c=Buffer.from(b);c[0]^=1;return fs.writeSync(fd,c,off,len,at);}
    return fs.writeSync(fd,b,off,len,at);
  },
  readSync(fd,b,off,len,at){
    if(mode==='shortRead')return 0;
    const n=fs.readSync(fd,b,off,len,at);if(mode==='checksum')b[0]^=1;return n;
  }});
 const job=r.previewWav(f.opts,p=>{if(p.stage==='preview'&&p.done===1)done=true;});
 await assert.rejects(job,e=>['AUDIO_CHANGED','AUDIO_PREVIEW_READ','AUDIO_PREVIEW_WRITE','AUDIO_PREVIEW_VERIFY'].includes(e.code));
 assert.equal(done,false);assert.deepEqual(fs.readFileSync(f.file),raw);
 if(mode==='changedBytes'){assert(!fs.readFileSync(f.output).equals(expected));}
 else assert(!fs.existsSync(f.output));
});
test('reject preexisting destination directory even without reading media',async t=>{
 const f=fixture(t);fs.mkdirSync(f.output);
 await assert.rejects(runner().previewWav(f.opts),e=>e.code==='AUDIO_PREVIEW_EXISTS');assert(fs.statSync(f.output).isDirectory());
});
