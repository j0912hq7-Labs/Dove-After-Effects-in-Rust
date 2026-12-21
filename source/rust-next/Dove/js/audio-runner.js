/* CEP Node adapter. No AE writes; only this module's own worker can be cancelled. */
'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto'),Audio=require('./audio-analysis.js');
const TIMEOUT_MS=15000,MAX_OUTPUT=1024*1024,HEAP_MB=64;
let active=null;
function error(message,code){const e=new Error(message);e.code=code;return e;}
function progress(callback,value){if(callback)try{callback(value);}catch(ignore){}}
function validFeatures(f,origin,continuous=false,pcmWindow){
 if(!f||f.abi!==Audio.ABI||f.engine!==Audio.ENGINE||!Number.isInteger(f.sampleRate)||f.sampleRate<8000||f.sampleRate>96000||!Number.isInteger(f.sampleCount)||f.sampleCount/f.sampleRate!==f.duration)return false;
 if(!Audio.validCrop(f,pcmWindow))return false;
 if(!f||f.version!==Audio.VERSION||f.timeOrigin!==origin||!Number.isFinite(f.duration)||f.duration<=0||f.duration>(continuous?Audio.LIMITS.maxContinuousSeconds:Audio.LIMITS.maxDuration)||!Number.isFinite(f.frameStep)||f.frameStep<=0||f.frameStep>(continuous?3:.1)||typeof f.silent!=='boolean'||!Array.isArray(f.envelope)||!f.envelope.length||f.envelope.length>2000||!Array.isArray(f.candidates)||f.candidates.length>(continuous?60000:2000)||(f.silent&&f.candidates.length))return false;
 let previous=-Infinity;
 for(const e of f.envelope){if(!e||!Number.isFinite(e.time)||e.time<origin||e.time>=origin+f.duration||e.time<=previous||!['rms','flux','low'].every(k=>Number.isFinite(e[k])&&e[k]>=0&&e[k]<=32))return false;previous=e.time;}
 for(const list of [f.candidates,f.details,f.echoes]){
 if(!Array.isArray(list)||list.length>(continuous?60000:2000))return false;
 previous=-Infinity;
 for(const b of list){if(!b||!Number.isInteger(b.sample)||b.sample<0||b.sample>=f.sampleCount||b.time!==origin+b.sample/f.sampleRate||!Number.isFinite(b.time)||b.time<origin||b.time>=origin+f.duration||b.time<=previous||!['confidence','strength'].every(k=>Number.isFinite(b[k])&&b[k]>=0&&b[k]<=1)||!['attack','decay'].every(k=>Number.isFinite(b[k])&&b[k]>0&&b[k]<=2))return false;previous=b.time;}
 }
 return true;
}
function cacheIdentity(options){
 const o=options||{},origin=o.timeOrigin===undefined?0:o.timeOrigin;
 if(o.cacheKey===undefined||o.cacheKey===null||o.cacheKey==='')return null;
 if(typeof o.cacheKey!=='string'||o.cacheKey.length>4096||typeof o.cacheDir!=='string'||!o.cacheDir||o.cacheDir.length>10000||!Number.isFinite(origin)||Math.abs(origin)>1e9)throw error('Invalid audio cache identity.','AUDIO_INPUT');
 const key=crypto.createHash('sha256').update(JSON.stringify(['DoveAudioFeatures',Audio.VERSION,Audio.ENGINE,Audio.ABI,Audio.PCM_CLOCK,o.pcmWindow,origin,o.frameDuration,o.projectKey,o.cacheKey])).digest('hex');
 return {key,file:path.join(path.resolve(o.cacheDir),key+'.json'),origin};
}
// The CEP cache never writes files. Keep bounded, immutable feature records,
// drop them on source/project changes and expire them without a polling loop.
const sessionCache=new Map(),SESSION_MS=5*60*1000,SESSION_COUNT=8;
function removeSession(key){
 const entry=sessionCache.get(key);
 if(entry)clearTimeout(entry.expire);
 sessionCache.delete(key);
}
let liveClip=null;
function clearSession(){
 for(const key of sessionCache.keys())removeSession(key);
 if(liveClip)liveClip.release();
}
// Only this wrapper reaches the panel. A previous result may still be
// referenced there after a card closes, so explicitly detach raw PCM.
function retainClip(raw){
 if(liveClip)liveClip.release();
 let timer;
 const result={timeOrigin:raw.timeOrigin,sampleRate:raw.sampleRate,frameCount:raw.frameCount,
  expired:()=>!raw,
  decode(){if(!raw)throw error('The audition has expired.','AUDIO_CHANGED');return raw.decode();},
  release(){
   if(!raw)return;
   raw=null;clearTimeout(timer);
   if(liveClip===result)liveClip=null;
   const callback=result.onrelease;result.onrelease=null;
   if(typeof callback==='function')try{callback();}catch(ignore){}
  }};
 timer=setTimeout(result.release,SESSION_MS);
 if(timer.unref)timer.unref();
 liveClip=result;return result;
}
function writeCache(o,identity,features){
 const text=JSON.stringify({version:Audio.VERSION,key:identity.key,features});
 if(Buffer.byteLength(text)>MAX_OUTPUT)return;
 if(o.cacheMode==='session'){
  const key=identity.key;
  removeSession(key);
  while(sessionCache.size>=SESSION_COUNT)removeSession(sessionCache.keys().next().value);
  const entry={text,until:Date.now()+SESSION_MS};
  entry.expire=setTimeout(()=>{if(sessionCache.get(key)===entry)sessionCache.delete(key);},SESSION_MS);
  if(entry.expire.unref)entry.expire.unref();
  sessionCache.set(key,entry);
  return;
 }
 // Standalone R26 callers may opt into a disk cache. Never overwrite
 // a destination or delete a collision, even after exclusive create fails.
 const dir=path.dirname(identity.file);
 fs.mkdirSync(dir,{recursive:true});
 const ds=fs.lstatSync(dir);
 if(!ds.isDirectory()||ds.isSymbolicLink())throw error('Invalid audio cache directory.','AUDIO_IO');
 const temp=identity.file+'.'+process.pid+'.'+crypto.randomBytes(12).toString('hex')+'.tmp';
 let mark,fd;
 try{
  fd=fs.openSync(temp,'wx',0o600);mark=stamp(fd,true);
  fs.writeFileSync(fd,text);fs.closeSync(fd);fd=undefined;
  if(stamp(temp,true)!==mark||fs.lstatSync(temp).nlink!==1)throw error('Audio cache changed.','AUDIO_CHANGED');
  try{fs.linkSync(temp,identity.file);}
  catch(e){
   if(e.code==='EEXIST')return;
   if(!['EPERM','ENOTSUP','EISDIR','EXDEV','ENOSYS'].includes(e.code))throw e;
   fs.copyFileSync(temp,identity.file,fs.constants.COPYFILE_EXCL);
  }
 }finally{
  if(fd!==undefined)try{fs.closeSync(fd);}catch(ignore){}
  if(mark)try{if(stamp(temp,true)===mark)fs.unlinkSync(temp);}catch(ignore){}
 }
}
function readCached(options){
 let descriptor;
 try{
  const identity=cacheIdentity(options);if(!identity)return null;
  if(options.cacheMode==='session'){
   const entry=sessionCache.get(identity.key);
   if(!entry||entry.until<=Date.now()){removeSession(identity.key);return null;}
   const record=JSON.parse(entry.text);
   return record.key===identity.key&&record.version===Audio.VERSION&&validFeatures(record.features,identity.origin,false,options.pcmWindow)?record.features:null;
  }
  const parent=fs.lstatSync(path.dirname(identity.file)),file=fs.lstatSync(identity.file);
  if(!parent.isDirectory()||parent.isSymbolicLink()||!file.isFile()||file.isSymbolicLink()||file.nlink!==1)return null;
  const mark=stamp(identity.file);
  descriptor=fs.openSync(identity.file,'r');const before=fs.fstatSync(descriptor);
  if(stamp(descriptor)!==mark)return null;
  if(!before.isFile()||before.size<2||before.size>MAX_OUTPUT)return null;
  const buffer=Buffer.alloc(before.size);let position=0;
  while(position<buffer.length){const n=fs.readSync(descriptor,buffer,position,buffer.length-position,position);if(!n)break;position+=n;}
  const after=fs.fstatSync(descriptor);if(position!==buffer.length||before.size!==after.size||before.mtimeMs!==after.mtimeMs||stamp(descriptor)!==mark||stamp(identity.file)!==mark)return null;
  const cached=JSON.parse(buffer.toString('utf8'));
  return cached.version===Audio.VERSION&&cached.key===identity.key&&validFeatures(cached.features,identity.origin,false,options.pcmWindow)?cached.features:null;
 }catch(ignore){return null;}finally{if(descriptor!==undefined)try{fs.closeSync(descriptor);}catch(ignore){}}
}
function stop(job,code,message){
 if(!job||job.done||job.stopError)return false;
 job.stopError=error(message,code);
 if(job.child&&!job.closed)try{job.child.kill();}catch(e){job.killError=e.message;}
 return true;
}
// The bundled Node: Windows x64; on a Mac the build for the CPU AE runs on (bin/mac/node/<arch>/node), and on Apple silicon
// the x64 one as a fallback (it runs under Rosetta). Kept executable: a zip opened by another tool may drop the mode.
function workerNode(root,platform,arch){
 if(platform==='win32')return path.join(root,'bin','win','node','node.exe');
 const order=arch==='arm64'?['arm64','x64']:['x64'];
 for(const a of order){const p=path.join(root,'bin','mac','node',a,'node');if(fs.existsSync(p)){return p;}}
 return path.join(root,'bin','mac','node',order[0],'node');
}
// Keep the worker only for consecutive, explicitly requested CEP analyses.
// Each process owns one Wasm instance, each reply belongs to a single nonce.
let warm=null;
// On Windows some libuv versions report dev=0 for lstat(path), while
// fstat(fd) reports the actual volume. Compare open handles across runtimes;
// a path itself must still denote the same ordinary, non-symlink file.
function stamp(handle,fileOnly=false){
 if(typeof handle!=='number'){
  const p=fs.lstatSync(handle,{bigint:true});
  if(!p.isFile()||p.isSymbolicLink())throw Object.assign(Error('Not an ordinary audio file.'),{code:'AUDIO_CHANGED'});
  const fd=fs.openSync(handle,'r');
  try{
   const s=fs.fstatSync(fd,{bigint:true});
   if(!s.isFile()||p.ino!==s.ino||p.birthtimeNs!==s.birthtimeNs||p.dev!==0n&&p.dev!==s.dev)
    throw Object.assign(Error('The audio file changed while opening.'),{code:'AUDIO_CHANGED'});
   return stamp(fd,fileOnly);
  }finally{fs.closeSync(fd);}
 }
 const s=fs.fstatSync(handle,{bigint:true});
 return [s.dev,s.ino,s.birthtimeNs].concat(fileOnly?[]:[s.size,s.mtimeNs,s.ctimeNs]).join(':');
}
function releaseWorker(){
 if(active&&active.hintTask)return stop(active,'AUDIO_CANCELLED','Audio hints were cancelled.');
 return releaseIdle();
}
function releaseIdle(){
 if(!warm)return false;
 const idle=warm;warm=null;clearTimeout(idle.timer);
 if(!idle.child.stdin.destroyed)idle.child.stdin.end();
 return true;
}
function hold(child,keep){
 for(const obj of [child,child.stdin,child.stdout,child.stderr]){
  const op=keep?'ref':'unref';if(typeof obj[op]==='function')obj[op]();
 }
}
function acquire(options){
 const executable=workerNode(options.root,process.platform,process.arch);
 const script=path.join(options.root,'js','audio-worker.js');
 // The runner is part of the same installation, including when the worker
 // is copied to a short test directory to exercise the packaged Node binary.
 const wasm=path.resolve(__dirname,'../wasm/audio.wasm');
 if(!fs.existsSync(executable)||!fs.existsSync(script)||!fs.existsSync(wasm))throw error('The audio worker runtime is unavailable on this platform.','AUDIO_RUNTIME_UNAVAILABLE');
 const hints=options.action==='hints';
 const keep=options.persistent===true&&(!options.action||options.action==='plan'||hints);
 // Missing optional files cannot make the ordinary analysis path fail.
 const hintKey=hints?JSON.stringify([stamp(path.join(options.root,'js','audio-hints.js')),
  stamp(path.join(options.root,'wasm','audio-hints.wasm'))]):null;
 const adapter=path.join(options.root,'js','audio-analysis.js');
 const key=JSON.stringify([executable,stamp(executable),script,stamp(script),adapter,fs.existsSync(adapter)?stamp(adapter):null,wasm,stamp(wasm)]);
 if(warm&&keep&&warm.key===key&&(!hints||!warm.hintKey||warm.hintKey===hintKey)&&!warm.child.killed&&!warm.child.stdin.destroyed&&warm.child.exitCode===null){
  const slot=warm;warm=null;clearTimeout(slot.timer);hold(slot.child,true);slot.reused=true;
  if(hints)slot.hintKey=hintKey;
  return slot;
 }
 releaseIdle();
 const child=cp.spawn(executable,['--max-old-space-size='+HEAP_MB,script,wasm,keep?'live':'once'],{
  windowsHide:true,stdio:['pipe','pipe','pipe'],cwd:options.root});
 const slot={child,key,keep,hintKey,reused:false,current:null,timer:null};
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stdout.on('data',part=>{if(slot.current)slot.current.read(part);else if(warm===slot)releaseIdle();});
 child.stderr.on('data',part=>{if(slot.current)slot.current.stderr(part);});
 function fail(e){if(slot.current)slot.current.fail(e);else if(warm===slot)releaseIdle();}
 child.stdin.on('error',fail);child.stdout.on('error',fail);child.on('error',fail);
 child.on('close',code=>{clearTimeout(slot.timer);if(warm===slot)warm=null;if(slot.current)slot.current.close(code);});
 return slot;
}
function runWorker(job,options,onProgress){
 return new Promise((resolve,reject)=>{
  const slot=acquire(options),child=job.child=slot.child;
  const id=crypto.randomBytes(16).toString('hex');
  const limit=options.action==='continuous'?8*MAX_OUTPUT:MAX_OUTPUT;
  let buffer='',bytes=0,stderr='',result=null,workerError=null,finished=false,timer;
  function finish(e,value){
   if(finished)return;
   finished=true;clearTimeout(timer);slot.current=null;job.closed=true;
   if(e){
    if(stderr)e.stderr=stderr;
    if(!child.stdin.destroyed)child.stdin.end();
    reject(e);return;
   }
   if(slot.keep&&child.exitCode===null&&!child.killed){
    warm=slot;hold(child,false);
    slot.timer=setTimeout(()=>{if(warm===slot)releaseIdle();},15000);
    if(slot.timer.unref)slot.timer.unref();
   }
   resolve(value);
  }
  function close(code){
   if(job.stopError){finish(job.stopError);return;}
   if(workerError){finish(workerError);return;}
   const valid=options.action==='preview'?previewReceipt(result,options):
    options.action==='plan'?validTiming(result,options):
    options.action==='hints'?typeof result==='string'&&result.length===options.hints.n&&!/[^012]/.test(result):
    validFeatures(result,options.timeOrigin,options.action==='continuous',options.pcmWindow);
   if(code!==0||buffer.trim()||!valid){
    finish(error('The audio worker did not return complete valid features.','AUDIO_WORKER'));return;
   }
   finish(null,result);
  }
  function receive(line){
   if(!line.trim())return;
   let message;try{message=JSON.parse(line);}catch(e){stop(job,'AUDIO_PROTOCOL','Invalid audio worker response.');return;}
   if(!message||message.id!==id||result||workerError){stop(job,'AUDIO_PROTOCOL','Mismatched or duplicate audio worker response.');return;}
   if(message.type==='progress')progress(onProgress,{stage:message.stage,done:message.done,total:message.total});
   else if(message.type==='result')result=options.action==='preview'?message:options.action==='plan'?message.timing:options.action==='hints'?message.flags:message.features;
   else if(message.type==='error')workerError=error(message.error||'Audio analysis failed.',message.code||'AUDIO_WORKER');
   else stop(job,'AUDIO_PROTOCOL','Unknown audio worker response.');
  }
  function read(part){
   bytes+=Buffer.byteLength(part);if(bytes>limit){stop(job,'AUDIO_BOUNDS','Audio worker output exceeds its budget.');return;}
   buffer+=part;let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);receive(line);}
   if(slot.keep&&!job.stopError&&(result||workerError))close(0);
  }
  slot.current={read,close,stderr:part=>{stderr=(stderr+part).slice(-8000);},
   fail:e=>{if(!child.pid)finish(error(e.message,'AUDIO_RUNTIME_UNAVAILABLE'));else stop(job,'AUDIO_WORKER',e.message);}};
  timer=setTimeout(()=>stop(job,'AUDIO_TIMEOUT','Audio analysis exceeded its time budget.'),options.timeoutMs);
  const data=JSON.stringify({id,file:options.file,sourceStamp:options.sourceStamp,timeOrigin:options.timeOrigin,pcmWindow:options.pcmWindow,
   frameDuration:options.frameDuration,action:options.action,output:options.output,temporary:options.temporary,
   temporaryStamp:options.temporaryStamp,context:options.context,beats:options.beats,plan:options.plan,hints:options.hints})+'\n';
  if(slot.keep)child.stdin.write(data);else child.stdin.end(data);
  progress(onProgress,{stage:'worker',done:0,total:1,pid:child.pid,reused:slot.reused,engine:Audio.ENGINE,id});
 });
}
function validTiming(t,o){
 if(!t||t.version!==Audio.VERSION||t.cut!==o.context.cut||typeof t.synced!=='boolean')return false;
 if(!t.synced)return t.warning==='LOW_CONFIDENCE'||t.warning==='NO_NEARBY_ONSET';
 const fd=o.context.frameDuration;
 return Number.isInteger(t.frames)&&t.frames>=4&&t.frames<=120&&t.pre+t.post+1===t.frames&&
  Number.isSafeInteger(t.candidateFrame)&&Number.isFinite(t.peak)&&Math.abs(t.peak-(t.candidateFrame+t.offsetFrames)*fd)<1e-8&&
  Number.isFinite(t.t0)&&Number.isFinite(t.t1)&&t.t0<t.peak&&t.peak<t.t1&&
  o.beats.some(b=>b.sample===t.sample&&b.time===t.sampleTime);
}
function normalize(options){
 const o=Object.assign({},options),origin=o.timeOrigin===undefined?0:o.timeOrigin;
 if(typeof o.root!=='string'||typeof o.file!=='string'||o.root.length>10000||o.file.length>10000||!Number.isFinite(origin)||Math.abs(origin)>1e9)throw error('Invalid audio job inputs.','AUDIO_INPUT');
 o.root=path.resolve(o.root);o.file=path.resolve(o.file);o.timeOrigin=origin;o.timeoutMs=o.timeoutMs===undefined?TIMEOUT_MS:o.timeoutMs;
 if(!Number.isInteger(o.timeoutMs)||o.timeoutMs<1||o.timeoutMs>30000)throw error('Invalid audio timeout budget.','AUDIO_INPUT');
 return o;
}
async function execute(job,options,onProgress){
 await Promise.resolve();
 if(job.stopError)throw job.stopError;
 const o=normalize(options);
 const identity=cacheIdentity(o);
 const cached=identity&&!o.fresh?readCached(o):null;
 if(cached){progress(onProgress,{stage:'cache',done:1,total:1});if(job.stopError)throw job.stopError;job.done=true;return cached;}
 const features=await runWorker(job,o,onProgress);
 if(job.stopError)throw job.stopError;
 if(identity){
  try{writeCache(o,identity,features);}
  catch(ignore){progress(onProgress,{stage:'cache',done:0,total:1,warning:'CACHE_WRITE_FAILED'});}
 }
 if(job.stopError)throw job.stopError;
 job.done=true;return features;
}
function previewReceipt(v,o){
 return !!v&&v.output===o.output&&Number.isSafeInteger(v.bytes)&&v.bytes>44&&v.bytes<=Audio.LIMITS.maxBytes&&
  typeof v.sha256==='string'&&/^[a-f0-9]{64}$/.test(v.sha256);
}
function previewChanged(){
 return error('试听文件或目录已更换，未处理无法确认归属的文件。请检查临时目录。','AUDIO_CHANGED');
}
function previewExists(){
 return error('试听目标已存在，请换用未使用的文件名。','AUDIO_PREVIEW_EXISTS');
}
function absent(file){
 try{fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}
}
// Capture an ordinary job directory. macOS can spell its own temp root as
// /var or /private/var. Work with the original path only, not a discovered alias.
function previewDirectory(dir){
 const s=fs.lstatSync(dir,{bigint:true});
 const canonical=p=>process.platform==='darwin'?p.replace(/^\/private\/(var|tmp)\//,'/$1/'):p;
 if(!s.isDirectory()||s.isSymbolicLink()||s.ino<=0n||path.relative(canonical(dir),canonical(fs.realpathSync(dir)))!=='')throw previewChanged();
 return [s.dev,s.ino,s.birthtimeNs].join(':');
}
function readPreview(fd,size){
 if(!Number.isSafeInteger(size)||size<0||size>Audio.LIMITS.maxBytes||fs.fstatSync(fd).size!==size)throw previewChanged();
 const bytes=Buffer.alloc(size);
 for(let pos=0;pos<size;){
  const n=fs.readSync(fd,bytes,pos,size-pos,pos);
  if(!(n>0&&n<=size-pos))throw error('读取试听文件不完整，请检查可用空间。','AUDIO_PREVIEW_READ');
  pos+=n;
 }
 if(fs.fstatSync(fd).size!==size)throw previewChanged();
 return bytes;
}
async function executePreview(job,options,onProgress){
 await Promise.resolve();if(job.stopError)throw job.stopError;
 const o=normalize(options);
 if(typeof o.output!=='string'||!path.isAbsolute(o.output)||o.output.length>10000)throw error('A unique absolute WAV output is required.','AUDIO_INPUT');
 o.output=path.resolve(o.output);
 const dir=path.dirname(o.output);
 if(dir!==path.dirname(o.file)||path.extname(o.output).toLowerCase()!=='.wav'||o.output===o.file||
  (process.platform==='win32'&&path.basename(o.output).includes(':')))throw error('The preview must be a separate WAV in this audio job directory.','AUDIO_INPUT');
 const rootStamp=previewDirectory(dir),source=stamp(o.file);
 if(o.sourceStamp&&o.sourceStamp!==source)throw previewChanged();
 o.sourceStamp=source;
 if(!absent(o.output))throw previewExists();
 o.action='preview';o.temporary=path.join(dir,'.dove-audio-preview-'+crypto.randomBytes(12).toString('hex')+'.tmp');
 let temp,output,linked=false,expected=null,published=false,problem=null,uncertain=false;
 // Keep the exclusive staging handle live. On exFAT a held destination
 // prevents a caller from taking over its own path even after unlink.
 // Seal the complete output, then reopen and recheck identity and bytes.
 function directory(){
  if(previewDirectory(dir)!==rootStamp)throw previewChanged();
 }
 function validSource(){
  directory();if(stamp(o.file)!==source)throw previewChanged();
 }
 function owned(f,links){
  directory();
  if(f.sealed){
   if(stamp(f.path)!==f.sealed)throw previewChanged();
   if(f.fd===null)f.fd=fs.openSync(f.path,'r');
   if(stamp(f.fd)!==f.sealed)throw previewChanged();
  }
  const a=fs.fstatSync(f.fd,{bigint:true});
  if(!a.isFile()||a.ino<=0n||a.nlink!==links||stamp(f.fd,true)!==f.key||stamp(f.path,true)!==f.key)throw previewChanged();
 }
 function verify(){
  const links=linked?2n:1n;
  validSource();owned(temp,links);owned(output,links);
  if(!readPreview(output.fd,expected.length).equals(expected))throw previewChanged();
  owned(output,links);
 }
 function removeOwned(f,links,checkBytes){
  if(!f)return;
  try{
   directory();
   if(absent(f.path))return;
   owned(f,links);
   if(checkBytes){
    const n=fs.fstatSync(f.fd).size;
    if(!expected||n>expected.length||(published&&n!==expected.length)||!readPreview(f.fd,n).equals(expected.subarray(0,n)))throw previewChanged();
    owned(f,links);
   }
   fs.unlinkSync(f.path);
  }catch(ignore){uncertain=true;}
 }
 try{
  const fd=fs.openSync(o.temporary,'wx+',0o600);
  temp={fd,path:o.temporary};
  temp.key=o.temporaryStamp=stamp(fd,true);
  owned(temp,1n);
  const receipt=await runWorker(job,o,onProgress);
  if(job.stopError)throw job.stopError;
  validSource();owned(temp,1n);
  expected=readPreview(fd,receipt.bytes);
  if(crypto.createHash('sha256').update(expected).digest('hex')!==receipt.sha256)
   throw error('试听内容校验不匹配，已停止输出。','AUDIO_PREVIEW_VERIFY');
  owned(temp,1n);
  if(!absent(o.output))throw previewExists();
  try{
   fs.linkSync(o.temporary,o.output);
   linked=true;
   output={fd,key:temp.key,path:o.output};
  }catch(e){
   if(e.code==='EEXIST'||!absent(o.output))throw previewExists();
   if(!['EISDIR','ENOTSUP','EOPNOTSUPP','EPERM','EXDEV','ENOSYS'].includes(e.code))throw e;
   // exFAT cannot publish by hard link. The caller may briefly see a
   // partially filled path, but it is never opened for overwrite and no
   // completion is signaled until every byte has been read back.
   validSource();owned(temp,1n);
   const dst=fs.openSync(o.output,'wx+',0o600);
   output={fd:dst,path:o.output};
   output.key=stamp(dst,true);owned(output,1n);
   for(let i=0;i<expected.length;){
    const n=fs.writeSync(dst,expected,i,expected.length-i,i);
    if(!(n>0&&n<=expected.length-i))throw error('试听文件写入不完整，请检查磁盘空间。','AUDIO_PREVIEW_WRITE');
    i+=n;
   }
   fs.fsyncSync(dst);
  }
  verify();if(job.stopError)throw job.stopError;published=true;
  if(!linked){
   fs.closeSync(output.fd);output.fd=null;
   output.sealed=stamp(output.path);
   if(stamp(output.path,true)!==output.key)throw previewChanged();
  }
  progress(onProgress,{stage:'preview',done:1,total:1,publication:linked?'link':'exclusive'});
  if(job.stopError)throw job.stopError;
  verify();
 }catch(e){
  problem=job.stopError||e;
  if(problem.code==='EEXIST')problem=previewExists();
  if(['ENOSPC','EDQUOT','EROFS','EACCES','EPERM','EIO'].includes(problem.code))
   problem=error('无法完成试听，检查剩余空间和写入权限。('+problem.code+')','AUDIO_PREVIEW_WRITE');
 }finally{
  if(problem&&output)removeOwned(output,linked?2n:1n,true);
  // A hard-link replacement can already have removed one of the two names.
  if(temp)removeOwned(temp,!problem&&linked?2n:1n,false);
  if(!problem&&published&&output){
   try{owned(output,1n);}catch(e){problem=e;uncertain=true;}
  }
  try{if(output&&!linked&&output.fd!==null)fs.closeSync(output.fd);}catch(e){uncertain=true;}
  try{if(temp)fs.closeSync(temp.fd);}catch(e){uncertain=true;}
 }
 if(uncertain){
  if(!problem)problem=previewChanged();
  else problem.message+=' 部分试听路径的归属或清理结果无法确认，未替换现有文件，请检查临时目录。';
  problem.cleanupUncertain=true;
 }
 if(problem)throw problem;
 job.done=true;return o.output;
}
function start(options,onProgress,work){
 // A just-requested hint may be in flight when the editor starts another
 // analysis. Reserve the next turn for that analysis, even if hints fail.
 const prior=active&&active.hintTask&&work!==hintWork?active.hintTask:null;
 if(active&&!prior){const rejected=Promise.reject(error('Another audio analysis is still running.','AUDIO_BUSY'));rejected.cancel=()=>false;return rejected;}
 const job={child:null,closed:false,done:false,stopError:null};active=job;
 const begin=()=>work(job,options,onProgress);
 const promise=(prior?prior.then(begin,begin):begin()).finally(()=>{job.done=true;if(active===job)active=null;});
 if(work===hintWork)job.hintTask=promise;
 promise.cancel=()=>stop(job,'AUDIO_CANCELLED','Audio analysis was cancelled.');return promise;
}
function analyze(options,onProgress){return start(options,onProgress,execute);}
function analyzeContinuous(options,onProgress){
 return start(Object.assign({},options,{cacheKey:null,action:'continuous',timeoutMs:options.timeoutMs||30000}),onProgress,execute);
}
function planBeat(options,onProgress){
 return start(options,onProgress,async(job,data,callback)=>{
  await Promise.resolve();if(job.stopError)throw job.stopError;
  const o=normalize(Object.assign({},data,{file:'',action:'plan',persistent:true}));
  const list=data.beats;
  if(!Array.isArray(list)||list.length>400)throw error('Invalid audio candidate set.','AUDIO_INPUT');
  o.beats=list.map(b=>({time:b.time,sample:b.sample,confidence:b.confidence,strength:b.strength,attack:b.attack,decay:b.decay}));
  const result=await runWorker(job,o,callback);
  if(job.stopError)throw job.stopError;
  job.done=true;return result;
 });
}
async function hintWork(job,options,onProgress){
 await Promise.resolve();if(job.stopError)throw job.stopError;
 const flags=await runWorker(job,options,onProgress);
 if(job.stopError)throw job.stopError;
 job.done=true;return flags;
}
async function inspectHints(options,onProgress){
 const o=options||{};
 if(typeof o.root!=='string'||!o.root||o.root.length>10000)throw error('Invalid audio root.','AUDIO_INPUT');
 const root=path.resolve(o.root);
 return require('./audio-hints.js').inspect(o.features,o.context,hints=>
  start({root,action:'hints',hints,persistent:true,timeoutMs:4000},onProgress,hintWork));
}
function previewWav(options,onProgress){return start(options,onProgress,executePreview);}
// One CEP-issued directory per render. Only exact replies from this reservation
// may be analysed, and only the same verified file may be disposed afterwards.
function reserveAudio(){
 const token=crypto.randomBytes(16).toString('hex');
 const dir=path.join(require('os').tmpdir(),'DoveAudio-'+token);
 const invalid=()=>error('Unable to verify this audio render.','AUDIO_IO');
 const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.birthtimeNs===b.birthtimeNs;
 let closed=false,reported=null,file=null,pcmWindow;
 fs.mkdirSync(dir,{mode:0o700});
 const created=fs.lstatSync(dir,{bigint:true});
 if(!created.isDirectory()||created.isSymbolicLink())throw invalid();
 function intact(){
  const current=fs.lstatSync(dir,{bigint:true});
  return current.isDirectory()&&!current.isSymbolicLink()&&same(current,created);
 }
 function accept(r){
  if(closed||file||!r||r.temporary!==true||typeof r.file!=='string'||!path.isAbsolute(r.file))throw invalid();
  const name=path.basename(r.file);
  if(!/^sound\.(aif|wav)$/.test(name))throw invalid();
  const expected=path.join(dir,name);
  // A macOS temporary root may be spelt /var in Node and /private/var in AE.
  const match=path.relative(expected,r.file)===''||
    (process.platform==='darwin'&&path.relative(expected.replace(/^\/private\/var\//,'/var/'),r.file.replace(/^\/private\/var\//,'/var/'))==='');
  if(!match)throw invalid();
  try{
   if(!intact())throw invalid();
   const s=fs.lstatSync(expected,{bigint:true});
   if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1n||s.size<44)throw invalid();
   reported=s;file=expected;
   if(r.pcmWindow!==undefined)pcmWindow=Object.freeze(Object.assign({},r.pcmWindow));
   return file;
  }catch(e){throw invalid();}
 }
 function release(){
  if(closed)return false;
  closed=true;
  try{
   if(!intact())return false;
   if(file){
    const s=fs.lstatSync(file,{bigint:true});
    if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1n||!same(s,reported)||s.size!==reported.size||s.mtimeNs!==reported.mtimeNs||s.ctimeNs!==reported.ctimeNs)return false;
    fs.unlinkSync(file);
   }
   fs.rmdirSync(dir);return true;
  }catch(e){return false;}
 }
 function identity(){
  if(!file||closed||!intact())throw invalid();
  const s=fs.lstatSync(file,{bigint:true});
  if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1n||!same(s,reported)||s.size!==reported.size||s.mtimeNs!==reported.mtimeNs||s.ctimeNs!==reported.ctimeNs)throw invalid();
  return stamp(file);
 }
 function listen(timeOrigin,center){
  const expected=identity(),fd=fs.openSync(file,'r');
  try{
   if(stamp(fd)!==expected)throw invalid();
   const clip=Audio.excerpt(fd,Number(reported.size),timeOrigin,center,pcmWindow);
   if(stamp(fd)!==expected)throw invalid();
   return retainClip(clip);
  }finally{fs.closeSync(fd);}
 }
 return {token,accept,release,identity,listen};
}
module.exports={reserveAudio,clearSession,inspectHints,planBeat,analyzeContinuous,releaseWorker,engine:Audio.ENGINE,version:Audio.VERSION,workerNode,analyze,previewWav,readCached,busy:()=>!!active,cancel:()=>stop(active,'AUDIO_CANCELLED','Audio analysis was cancelled.'),budgets:{timeoutMs:TIMEOUT_MS,heapMB:HEAP_MB,maxOutputBytes:MAX_OUTPUT}};


