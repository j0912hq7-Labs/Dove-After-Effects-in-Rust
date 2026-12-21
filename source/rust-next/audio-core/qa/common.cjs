'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function wave(rate,seconds,hits,channels=2){
 const frames=Math.round(rate*seconds), align=2*channels,b=Buffer.alloc(44+frames*align);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(channels,22);
 b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*align,28);b.writeUInt16LE(align,32);b.writeUInt16LE(16,34);
 b.write('data',36);b.writeUInt32LE(b.length-44,40);
 for(const x of hits){
  const pos=Math.round(rate*(x.time??x));
  for(let i=0;i<Math.min(frames-pos,Math.ceil(rate*.045));i++){
   const amp=Math.round((x.level||.75)*32000*Math.exp(-100*i/rate)*Math.cos(2*Math.PI*775*i/rate));
   for(let k=0;k<channels;k++)b.writeInt16LE(k%2?-amp:amp,44+(pos+i)*align+2*k);
  }
 }
 return b;
}
function runtime(root,source){
 const exe=process.platform==='win32'?path.join(root,'bin/win/node/node.exe'):path.join(root,'bin/mac/node',process.arch,'node');
 fs.mkdirSync(path.dirname(exe),{recursive:true});
 const offered=process.env.DOVE_TEST_RUNTIME || process.execPath;
 fs.copyFileSync(offered,exe,fs.constants.COPYFILE_EXCL);
 if(process.platform!=='win32')fs.chmodSync(exe,0o755);
 fs.mkdirSync(path.join(root,'js'),{recursive:true});
 for(const n of ['audio-worker.js','audio-analysis.js'])fs.copyFileSync(path.join(source,'js',n),path.join(root,'js',n),fs.constants.COPYFILE_EXCL);
 return exe;
}
function openTestSpace(){
 const base=path.resolve(process.env.DOVE_AUDIO_EVIDENCE || os.tmpdir());
 const folder=fs.mkdtempSync(path.join(base,'audio-qa-'));
 let previous={};
 for(const k of ['TMP','TEMP','TMPDIR']){previous[k]=process.env[k];process.env[k]=folder;}
 async function close(){
  for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  const real=fs.realpathSync(folder);
  if(path.dirname(real)!==fs.realpathSync(base)||path.basename(real)!==path.basename(folder))throw Error('Unexpected test root');
  await fs.promises.rm(real,{recursive:true,force:false,maxRetries:20,retryDelay:80});
 }
 return {folder,close};
}
module.exports={openTestSpace,runtime,wave};
