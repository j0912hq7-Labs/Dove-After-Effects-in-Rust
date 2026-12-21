'use strict';
// Offline worker boundary cases with generated audio. No AE, no stage access.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {wave,openTestSpace,runtime}=require('./common.cjs');
const Audio=require('../../Dove/js/audio-analysis.js');
const Runner=require('../../Dove/js/audio-runner.js');
function maximumWindow(){
 const channels=8,rate=96000,seconds=8,align=channels*4,n=rate*seconds;
 const hits=[.20,1.30,6.97,7.032,7.751].map(x=>Math.round(x*rate));
 const b=Buffer.alloc(44+align*n);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(3,20);b.writeUInt16LE(channels,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*align,28);
 b.writeUInt16LE(align,32);b.writeUInt16LE(32,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
 for(const p of hits)for(let i=0;i<.045*rate;i++){
  const a=.73*Math.cos(2*Math.PI*775*i/rate)*Math.exp(-100*i/rate);
  for(let c=0;c<channels;c++)b.writeFloatLE(c%2?-a:a,44+align*(p+i)+4*c);
 }
 return {b,hits};
}
function writeHour(file){
 const sr=8000,seconds=3600,duration=6,offsets=[.25,.75,.970,1.032,1.5,2,2.5,3,3.5,4,4.5,5,5.5];
 const tpl=wave(sr,duration,offsets,1),bytes=sr*seconds*2,hits=[];
 tpl.writeUInt32LE(36+bytes,4);tpl.writeUInt32LE(bytes,40);
 const fd=fs.openSync(file,'wx');
 try{
  fs.writeFileSync(fd,tpl.subarray(0,44));
  for(let i=0;i<seconds/duration;i++){
   fs.writeFileSync(fd,tpl.subarray(44));
   for(const t of offsets)hits.push(i*duration*sr+Math.round(t*sr));
  }
 }finally{fs.closeSync(fd);}
 return hits;
}
async function main(){
 const dest=path.resolve(process.argv[2]);
 assert(!fs.existsSync(dest));
 const space=openTestSpace(),root=space.folder;
 const out={node:process.version,abi:Audio.ABI,worker:Runner.budgets};
 try{
  runtime(root,path.resolve(__dirname,'../../Dove'));
  const long=path.join(root,'长歌.wav'),expected=writeHour(long),progress=[];
  let start=performance.now();
  const found=await Runner.analyzeContinuous({root,file:long,frameDuration:1001/30000},p=>{if(p.done)progress.push(p.done);});
  const elapsed=performance.now()-start;
  assert.equal(found.duration,3600);
  assert.equal(found.windows,600);
  assert.equal(progress.at(-1),600);
  assert.equal(found.sampleRate,8000);
  const events=found.candidates.map(x=>x.sample);
  out.hour={milliseconds:elapsed,sr:found.sampleRate,windows:found.windows,events:events.length,
   bytes:fs.statSync(long).size,missing:expected.filter(x=>!events.includes(x)).slice(0,30),
   extra:events.filter(x=>!expected.includes(x)).slice(0,30),envelope:found.envelope.length};
  assert.deepEqual(events,expected);
  const {b,hits}=maximumWindow();
  const file=path.join(root,'多声道.wav');
  fs.writeFileSync(file,b,{flag:'wx'});
  start=performance.now();
  const top=await Runner.analyze({root,file,frameDuration:1/30});
  out.maxWindow={milliseconds:performance.now()-start,sr:top.sampleRate,seconds:top.duration,
   channels:8,bits:32,float:true,bytes:b.length,expected:hits,observed:top.candidates.map(x=>x.sample)};
  assert.deepEqual(out.maxWindow.observed,hits);
  out.ok=true;
 }catch(e){
  out.ok=false;out.message=e.code||e.name;
  throw e;
 }finally{
  Runner.releaseWorker();Runner.clearSession();
  await space.close();
  out.scratchRemoved=!fs.existsSync(root);
  fs.writeFileSync(dest,JSON.stringify(out,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(out));
 }
}
main().catch(err=>{console.error(err.message.slice(0,600));process.exitCode=1;});
