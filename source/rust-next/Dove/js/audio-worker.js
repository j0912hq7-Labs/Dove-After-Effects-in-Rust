/* One caller, one bounded command at a time. Drop the live Wasm module on
   stdin close or after a short idle period. No server, no listening port. */
'use strict';
const fs=require('fs'),path=require('path'),Audio=require('./audio-analysis.js');
let id=null,invalid=false,input='',timer,hintsPending=false;
const persistent=process.argv[3]==='live';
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
function send(value,nonce=id){if(nonce!==null)value.id=nonce;process.stdout.write(JSON.stringify(value)+'\n');}
function report(e){send({type:'error',code:e.code||'AUDIO_WORKER',error:e.message||String(e)});if(!persistent)process.exitCode=1;}
function work(line){
 id=null;
 let fd;
 try{
  const options=JSON.parse(line); id=options&&options.id||null;
  if(hintsPending)throw Object.assign(new Error('Busy audio worker.'),{code:'AUDIO_BUSY'});
  if(options&&options.action==='hints'){
   const nonce=id,engine=require('./audio-hints.js');
   hintsPending=true;
   engine.packed(options.hints).then(flags=>{
    hintsPending=false;send({type:'result',flags},nonce);
   },()=>{
    hintsPending=false;send({type:'error',code:'AUDIO_HINTS_UNAVAILABLE',error:'Audio hints unavailable.'},nonce);
    if(!persistent)process.exitCode=1;
   });
   return;
  }
  if(options&&options.action==='plan'){
   send({type:'result',timing:Audio.plan(options.context,options.beats,options.plan,process.argv[2])});return;
  }
  if(!options||typeof options.file!=='string'||options.file.length>10000)throw Object.assign(new Error('Invalid audio path.'),{code:'AUDIO_INPUT'});
  send({type:'progress',stage:'read',done:0,total:1});
  if(options.action==='continuous'){
   const features=Audio.analyzeFile(options.file,{timeOrigin:options.timeOrigin,frameDuration:options.frameDuration,wasmFile:process.argv[2],
    onWindow:p=>send({type:'progress',stage:'analyze',done:p.done,total:p.total})});
   send({type:'result',features});return;
  }
  try{fd=fs.openSync(options.file,'r');}catch(e){e.code='AUDIO_INPUT';throw e;}
  const before=fs.fstatSync(fd);
  if(options.sourceStamp&&stamp(fd)!==options.sourceStamp)throw Object.assign(new Error('Audio identity changed.'),{code:'AUDIO_CHANGED'});
  if(!before.isFile()||before.size<12||before.size>Audio.LIMITS.maxBytes)throw Object.assign(new Error('Audio input exceeds the file budget.'),{code:before.size<12?'AUDIO_FORMAT':'AUDIO_BOUNDS'});
  const buffer=Buffer.alloc(before.size);let position=0;
  while(position<buffer.length){const n=fs.readSync(fd,buffer,position,buffer.length-position,position);if(!n)break;position+=n;}
  const after=fs.fstatSync(fd);
  if(position!==buffer.length||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||(options.sourceStamp&&stamp(fd)!==options.sourceStamp))throw Object.assign(new Error('Audio changed while it was read.'),{code:'AUDIO_CHANGED'});
  fs.closeSync(fd);fd=undefined;
  send({type:'progress',stage:'read',done:1,total:1});
  if(options.action==='preview'){
   if(typeof options.output!=='string'||typeof options.temporary!=='string'||path.dirname(path.resolve(options.output))!==path.dirname(path.resolve(options.file))||path.dirname(path.resolve(options.temporary))!==path.dirname(path.resolve(options.output)))throw Object.assign(new Error('Invalid preview destination.'),{code:'AUDIO_INPUT'});
   send({type:'progress',stage:'preview',done:0,total:1});
   const wave=Audio.pcm16Wav(buffer);
   if(!options.temporaryStamp||stamp(options.temporary,true)!==options.temporaryStamp)
    throw Object.assign(new Error('Preview temporary was replaced.'),{code:'AUDIO_CHANGED'});
   fd=fs.openSync(options.temporary,'r+');
   const owned=fs.fstatSync(fd,{bigint:true});
   if(owned.size!==0n||owned.nlink!==1n||stamp(fd,true)!==options.temporaryStamp)
    throw Object.assign(new Error('Preview temporary was replaced or linked.'),{code:'AUDIO_CHANGED'});
   for(let at=0;at<wave.length;){
    const n=fs.writeSync(fd,wave,at,wave.length-at,at);
    if(!(n>0&&n<=wave.length-at))throw Object.assign(new Error('试听音频写入不完整。'),{code:'AUDIO_PREVIEW_WRITE'});
    at+=n;
   }
   fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
   if(stamp(options.temporary,true)!==options.temporaryStamp)throw Object.assign(new Error('Preview temporary was replaced.'),{code:'AUDIO_CHANGED'});
   // The parent still owns the open handle. Only it may publish or clean up.
   send({type:'result',output:options.output,bytes:wave.length,sha256:require('crypto').createHash('sha256').update(wave).digest('hex')});return;
  }
  send({type:'progress',stage:'analyze',done:0,total:1});
  const features=Audio.analyze(buffer,{timeOrigin:options.timeOrigin,pcmWindow:options.pcmWindow,frameDuration:options.frameDuration,wasmFile:process.argv[2]});
  send({type:'progress',stage:'analyze',done:1,total:1});send({type:'result',features});
 }catch(e){report(e);}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch(ignore){}}

}
function schedule(){
 clearTimeout(timer);
 if(persistent&&!invalid)timer=setTimeout(()=>process.stdin.destroy(),20000);
}
process.stdin.setEncoding('utf8');
process.stdin.on('data',part=>{
 if(invalid)return;
 clearTimeout(timer);input+=part;
 if(input.length>65536){
  invalid=true;report(Object.assign(new Error('Worker request is too large.'),{code:'AUDIO_BOUNDS'}));process.stdin.destroy();return;
 }
 let end;
 while((end=input.indexOf('\n'))>=0){
  const line=input.slice(0,end);input=input.slice(end+1);
  if(line.trim())work(line);
 }
 schedule();
});
process.stdin.on('end',()=>{clearTimeout(timer);if(!invalid&&input.trim())work(input);});
process.stdout.on('error',()=>{invalid=true;clearTimeout(timer);process.stdin.destroy();});
schedule();

