'use strict';
// Local, read-only. WAV/AIFF are raw AE renders, MOV/MP4 are full-length viewing copies.
// node qa/audio-night-track.cjs OLD_DIR file.aif [first endExclusive]
// node qa/audio-night-track.cjs OLD_DIR movie.mp4 PATH_TO_FFMPEG
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const A=require('../Dove/js/audio-analysis.js'),R=require('./audio-night-reference.cjs');
const {sample,firstSample,score,sha,scoreSHA,anchors,SR,FD,N,COUNT}=R;
function readLocal(file,ext){
 assert.ok(file&&typeof file==='string'&&!/^[/\\]{2}/.test(file),'explicit local path required');
 const real=fs.realpathSync(file);assert.ok(!/^[/\\]{2}/.test(real)&&ext.test(real));
 const s=fs.statSync(real);assert.ok(s.isFile()&&s.size>0&&s.size<=2**33);
 return {real,s};
}
function mediaHash(file){
 const fd=fs.openSync(file,'r'),h=require('node:crypto').createHash('sha256'),b=Buffer.alloc(1024*1024);
 try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)h.update(b.subarray(0,n));}
 finally{fs.closeSync(fd);}
 return h.digest('hex');
}
function run(file,args,capacity){
 return cp.execFileSync(file,args,{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false,timeout:180000,maxBuffer:capacity});
}
function movie(file,ffmpeg){
 const ff=readLocal(ffmpeg,/(?:^|[\\/])ffmpeg(?:\.exe)?$/i).real;
 const fp=readLocal(path.join(path.dirname(ff),'ffprobe'+path.extname(ff)),/(?:^|[\\/])ffprobe(?:\.exe)?$/i).real;
 const probe=JSON.parse(run(fp,['-v','error','-protocol_whitelist','file','-f','mov','-show_streams','-show_packets','-show_entries',
  'stream=index,codec_name,codec_type,width,height,pix_fmt,color_space,color_range,color_primaries,color_transfer,channels,sample_rate,time_base,start_pts,duration_ts,nb_frames,r_frame_rate:packet=stream_index,pts,duration',
  '-of','json','-i',file],4*1024*1024));
 const videos=probe.streams.filter(v=>v.codec_type==='video'),audios=probe.streams.filter(v=>v.codec_type==='audio');
 assert.ok(videos.length===1&&audios.length===1,'require one video stream and one audio stream');
 const v=videos[0],a=audios[0];
 assert.ok(v.codec_name==='h264'&&v.width>0&&v.height>0&&v.width<=4320&&v.height<=7680);
 assert.ok(a.codec_name==='aac'&&a.channels===2&&+a.sample_rate===SR,'expected stereo 48 kHz AAC');
 assert.ok(v.start_pts===0&&a.start_pts===0&&+v.nb_frames===N&&a.time_base==='1/48000'&&a.duration_ts===COUNT,'nonzero start, wrong frame count, or inaccurate media duration');
 const [rn,rd]=v.r_frame_rate.split('/').map(Number),[n,d]=v.time_base.split('/').map(Number);
 assert.ok(rn>0&&rd>0&&n>0&&d>0&&rn*100===rd*2997&&v.duration_ts*n*2997===N*100*d,'expected 1000 frames at exactly 2997/100');
 const vp=probe.packets.filter(p=>p.stream_index===v.index).sort((a,b)=>a.pts-b.pts);
 assert.ok(vp.length===N&&vp.every((p,i)=>Number.isSafeInteger(p.pts)&&p.pts*n*2997===i*100*d&&p.duration*n*2997===100*d),'nonuniform or missing video presentation timestamps');
 const ap=probe.packets.filter(p=>p.stream_index===a.index).sort((a,b)=>a.pts-b.pts);
 assert.ok(ap.length===+a.nb_frames&&ap.every((p,i)=>Number.isSafeInteger(p.pts)&&Number.isSafeInteger(p.duration)&&p.duration>0&&(!i||p.pts===ap[i-1].pts+ap[i-1].duration)),'audio presentation timestamps discontinuous');
 assert.ok(ap[0].pts>=-2048&&ap[0].pts<=0&&ap[ap.length-1].pts+ap[ap.length-1].duration===COUNT,'AAC edit list or packet length differs');
 const pcm=run(ff,['-hide_banner','-nostdin','-v','error','-xerror','-protocol_whitelist','file','-threads','1','-f','mov','-i',file,
   '-map','0:a:0','-vn','-sn','-dn','-threads:a','1','-codec:a','pcm_f32le','-f','f32le','pipe:1'],(COUNT+2048)*8);
 assert.ok(pcm.length%8===0&&pcm.length/8>=COUNT&&pcm.length/8-COUNT<1024,'bad decoded length');
 return {pcm:pcm.subarray(0,COUNT*8),info:{kind:'aac-preview',video:v,audio:a,frameCount:vp.length,packetCount:ap.length,
   timestampsSHA:sha(JSON.stringify(vp.map(p=>[p.pts,p.duration]))),priming:-ap[0].pts,decodedSamples:pcm.length/8,
   decoderPadding:pcm.length/8-COUNT,ffmpeg:path.basename(ff),pcmSHA:sha(pcm.subarray(0,COUNT*8))}};
}
function compare(ref,observed,first,last,delay=0){
 const out=[];
 for(let c=0;c<2;c++){
  let xx=0,yy=0,xy=0,dd=0,maxError=0;
  for(let s=first;s<last;s++){
   const x=ref[2*s+c],y=observed[2*(s+delay)+c],delta=x-y;
   xx+=x*x;yy+=y*y;xy+=x*y;dd+=delta*delta;maxError=Math.max(maxError,Math.abs(delta));
  }
  out.push({channel:c?'R':'L',correlation:xx&&yy?xy/Math.sqrt(xx*yy):null,gainDb:yy&&xx?10*Math.log10(yy/xx):null,
   snrDb:xx&&dd?10*Math.log10(xx/dd):null,maxError});
 }
 return out;
}
function bestDelay(ref,test,at){
 // Probe both channels separately in the sum, preserving anti-phase material.
 // A delayed test has a positive shift. Never use the shift to fix an input.
 const r=Math.min(1920,at-2048,test.length/2-at-2049);let best=-Infinity,winner=null;
 if(r<0)return null;
 for(let shift=-r;shift<=r;shift++){
  let xy=0,xx=0,yy=0;
  for(let s=at-1024;s<at+2048;s+=11){
   const i=s*2,j=(s+shift)*2,x=ref[i],y=ref[i+1],u=test[j],v=test[j+1];
   xx+=x*x+y*y; yy+=u*u+v*v;xy+=x*u+y*v;
  }
  const c=xy/Math.sqrt(xx*yy);
  if(c>best){best=c;winner=shift;}
 }
 return winner;
}
function floatData(buffer,format){
 const stride=format==='s16'?2:4,out=new Float32Array(buffer.length/stride);
 for(let i=0;i<out.length;i++){
  out[i]=stride===2?buffer.readInt16LE(i*2)/32768:buffer.readFloatLE(i*4);
  if(!Number.isFinite(out[i]))throw Error('nonfinite sample');
 }
 return out;
}
function metrics(ref,test,origin){
 assert.ok(ref.length===test.length&&ref.length%2===0);
 const all=compare(ref,test,0,ref.length/2);
 const pulses=anchors.filter(f=>sample(f)>=origin&&sample(f)<origin+ref.length/2).map(frame=>{
  const at=sample(frame)-origin,shift=bestDelay(ref,test,at),first=Math.max(0,at-2048),end=Math.min(at+4096,ref.length/2);
  return {frame,origin,scoreSample:sample(frame),localSample:at,shift,shiftMs:shift===null?null:shift*1000/SR,channels:compare(ref,test,first,end)};
 });
 const channels=all.concat(...pulses.map(p=>p.channels));
 const ok=channels.every(c=>c.correlation!==null&&c.correlation>=0.985&&c.gainDb!==null&&Math.abs(c.gainDb)<=0.5)&&pulses.every(p=>p.shift===0);
 return {all,pulses,zeroDelayAACGate:ok&&pulses.length===10};
}
function inspect(dir,file,...args){
 const {wav}=score(dir),{real,s}=readLocal(file,/\.(?:wav|aiff?|mp4|mov)$/i);
 const data={version:1,scoreSHA,fps:'2997/100',sampleRate:SR,fileSHA:mediaHash(real),bytes:s.size};
 if(/\.(?:mp4|mov)$/i.test(real)){
  assert.equal(args.length,1,'provide an explicit ffmpeg executable');
  const {pcm,info}=movie(real,args[0]);
  const m=metrics(floatData(wav.subarray(44),'s16'),floatData(pcm,'f32'),0);
  Object.assign(data,info,m,{pass:m.zeroDelayAACGate,thresholds:{everyAnchorDelaySamples:0,minStereoChannelCorrelation:0.985,absoluteGainDb:0.5},
   scope:'AAC presentation timing and stereo fidelity. Excludes AE layer routing, decoded image quality and subjective perception.'});
 } else {
  assert.ok(s.size<=12800000&&(args.length===0||args.length===2&&args.every(x=>/^\d+$/.test(String(x)))));
  const [lo,hi]=args.length?args.map(Number):[0,N];
  assert.ok(lo>=0&&lo<hi&&hi<=N);
  const raw=fs.readFileSync(real),h=A.header(raw,true),pcm=R.mixPCM(raw),n=pcm.length/4,origin=firstSample(lo);
  const expected=wav.subarray(44+4*origin,44+4*(origin+n)),lengthIsAE=n===sample(hi-lo),lengthIsClip=n===firstSample(hi)-origin;
  const exact=pcm.equals(expected),alternate=[-1,1].filter(k=>origin+k>=0&&pcm.equals(wav.subarray(44+4*(origin+k),44+4*(origin+k+n))));
  const matched=expected.length===pcm.length?metrics(floatData(expected,'s16'),floatData(pcm,'s16'),origin):null;
  Object.assign(data,{kind:'lossless-pcm',format:h.format,first:lo,end:hi,origin,count:n,lengthIsAE,lengthIsClip,
   pcmSHA:sha(pcm),expectedSHA:sha(expected),alternateStartDeltas:alternate,exact,pass:exact&&(lengthIsAE||lengthIsClip),
   scope:'Bit-exact stereo PCM over this interval only. Require lengthIsAE for a historical AE window, lengthIsClip for a cut.'},
   matched?{all:matched.all,pulses:matched.pulses}:{});
 }
 const after=fs.statSync(real);
 assert.ok(s.size===after.size&&s.mtimeMs===after.mtimeMs&&s.ctimeMs===after.ctimeMs&&s.ino===after.ino,'file changed during verification');
 return data;
}
if(require.main===module){
 try{
  const data=inspect(...process.argv.slice(2));
  console.log(JSON.stringify(data,null,2));if(!data.pass)process.exitCode=1;
 }catch(e){console.error(JSON.stringify({pass:false,error:e.message.split(/\r?\n/)[0]}));process.exitCode=2;}
}
module.exports={inspect,metrics,compare,bestDelay,readLocal,mediaHash};
