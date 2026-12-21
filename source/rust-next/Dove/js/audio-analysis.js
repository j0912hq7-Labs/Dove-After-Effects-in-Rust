/* Bounded PCM decoding and local onset analysis. No external decoder or AE access. */
'use strict';
const VERSION = 1, ENGINE = 'dove-audio-rust-v5', ABI = 10005;
const fs = require('fs'), path = require('path');
const LIMITS = Object.freeze({maxBytes:32*1024*1024,maxDuration:10,maxContinuousSeconds:3600,maxContinuousBytes:2147483647,minSampleRate:8000,maxSampleRate:96000,maxChannels:8});
function failure(message,code='AUDIO_FORMAT'){const e=new Error(message);e.code=code;return e;}
function eventFrame(time,fd) {
    var x=time/fd, lo=Math.floor(x);
    var tol=Math.min(5e-7,Math.max(1e-9,Math.abs(x)*1e-12));
    return lo+(x-lo>=0.5-tol ? 1 : 0);
}
function shape(channels,rate,frames,bits,continuous){
 if(!Number.isInteger(channels)||channels<1||channels>LIMITS.maxChannels||!Number.isInteger(rate)||rate<LIMITS.minSampleRate||rate>LIMITS.maxSampleRate||!Number.isInteger(frames)||frames<1||frames/rate>(continuous?LIMITS.maxContinuousSeconds:LIMITS.maxDuration))throw failure('Audio exceeds the channel, rate or duration budget.','AUDIO_BOUNDS');
 if(![16,24,32].includes(bits))throw failure('Only 16/24/32-bit PCM and 32-bit float audio are supported.');
}
function chunks(b,kind){
 const be=kind==='FORM',end=(be?b.readUInt32BE(4):b.readUInt32LE(4))+8,out={};
 if(end!==b.length||end<12)throw failure('Container size does not match the file.');
 let count=0;
 for(let p=12;p<end;){
  if(++count>4096)throw failure('Too many container chunks.','AUDIO_BOUNDS');
  if(p+8>end)throw failure('Truncated audio chunk header.');
  const id=b.toString('ascii',p,p+4),size=be?b.readUInt32BE(p+4):b.readUInt32LE(p+4),start=p+8,next=start+size+(size&1);
  if(next>end)throw failure('Audio chunk extends outside the file.');
  if(['fmt ','data','COMM','SSND'].includes(id)){if(out[id])throw failure('Duplicate audio data or format chunk.');out[id]={start,size};}
  p=next;
 }
 return out;
}
function wavHeader(b,continuous){
 const cs=chunks(b,'RIFF'),f=cs['fmt '],d=cs.data;
 if(!f||f.size<16||!d)throw failure('WAV format or data chunk is missing.');
 let tag=b.readUInt16LE(f.start);const channels=b.readUInt16LE(f.start+2),rate=b.readUInt32LE(f.start+4),align=b.readUInt16LE(f.start+12),bits=b.readUInt16LE(f.start+14);
 if(tag===65534){
  if(f.size<40||b.readUInt16LE(f.start+16)<22||b.readUInt16LE(f.start+18)!==bits||b.subarray(f.start+26,f.start+40).toString('hex')!=='000000001000800000aa00389b71')throw failure('Unsupported extensible WAV format.');
  tag=b.readUInt16LE(f.start+24);
 }
 if((tag!==1&&tag!==3)||(tag===3&&bits!==32))throw failure('Compressed WAV audio is not supported.');
 if(align!==channels*bits/8||b.readUInt32LE(f.start+8)!==rate*align||!align||d.size%align)throw failure('Invalid WAV block alignment.');
 const frames=d.size/align;shape(channels,rate,frames,bits,continuous);
 return {channels,rate,frames,bits,start:d.start,little:true,float:tag===3,format:'WAV'};
}
function aiffHeader(b,continuous){
 const cs=chunks(b,'FORM'),f=cs.COMM,d=cs.SSND,compressed=b.toString('ascii',8,12)==='AIFC';
 if(!f||f.size<(compressed?22:18)||!d||d.size<8)throw failure('AIFF COMM or SSND chunk is missing.');
 const channels=b.readUInt16BE(f.start),frames=b.readUInt32BE(f.start+2),bits=b.readUInt16BE(f.start+6),exponent=b.readUInt16BE(f.start+8);
 if(exponent&32768||exponent===0||exponent===32767)throw failure('Invalid AIFF sample rate.');
 const rate=(b.readUInt32BE(f.start+10)*4294967296+b.readUInt32BE(f.start+14))*Math.pow(2,exponent-16383-63);
 const compression=compressed?b.toString('ascii',f.start+18,f.start+22):'NONE',little=compression==='sowt',float=compression==='fl32'||compression==='FL32';
 if(!['NONE','twos','sowt','fl32','FL32'].includes(compression)||(float&&bits!==32))throw failure('Unsupported AIFC compression.');
 shape(channels,rate,frames,bits,continuous);
 const offset=b.readUInt32BE(d.start),block=b.readUInt32BE(d.start+4),bytes=frames*channels*bits/8;
 if(block!==0||offset>d.size-8||d.size-8-offset!==bytes)throw failure('AIFF sample count does not match SSND data.');
 return {channels,rate,frames,bits,start:d.start+8+offset,little,float,format:compressed?'AIFC':'AIFF'};
}
function header(buffer,continuous=false){
 if((!Buffer.isBuffer(buffer)&&!(buffer instanceof PcmReader))||buffer.length<12)throw failure('An audio file buffer is required.');
 if(buffer.length>(continuous?LIMITS.maxContinuousBytes:LIMITS.maxBytes))throw failure('Audio file exceeds the byte budget.','AUDIO_BOUNDS');
 let h;if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WAVE')h=wavHeader(buffer,continuous);
 else if(buffer.toString('ascii',0,4)==='FORM'&&['AIFF','AIFC'].includes(buffer.toString('ascii',8,12)))h=aiffHeader(buffer,continuous);
 else throw failure('Only PCM WAV or AIFF audio is supported.');
 return h;
}

// Only the AE render route passes this descriptor. Normal user-supplied
// files (including continuous analysis) keep their original file clock.
const PCM_CLOCK='ae-pcm-anchor-v2';
function firstSample(t,rate){
 const x=t*rate;
 return Math.ceil(x-Math.min(.0001,Math.max(1e-7,Math.abs(x)*1e-12)))||0;
}
function cropShape(w,rate,total){
 const invalid=()=>failure('The exported PCM does not cover the requested audio window.','AUDIO_RANGE');
 if(!w||w.clock!==PCM_CLOCK||!Number.isInteger(rate)||rate<LIMITS.minSampleRate||rate>LIMITS.maxSampleRate||
    !Number.isFinite(w.first)||w.first<0||!Number.isFinite(w.end)||w.end<=w.first||w.end-w.first>8.000001||
    w.anchor!==Math.floor(w.first+1e-9)||typeof w.wrapped!=='boolean'||!Number.isInteger(w.ticks)||
    !Number.isInteger(total)||total<=0)throw invalid();
 // The host serializes time as decimal seconds. Do not re-round a value
 // already on a tick in a different floating-point runtime.
 const target=(w.end-w.anchor)*30720;
 if(w.ticks!==Math.ceil(target-.000001)+8 &&
    !(w.ticks===Math.round(target)+8 && Math.abs(target-Math.round(target))<=.000005))throw invalid();
 const raw=w.ticks*rate/30720;
 const begin=firstSample(w.first,rate),end=firstSample(w.end,rate),skip=begin-w.anchor*rate,count=end-begin;
 if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||skip<0||skip>rate||count<=0||
    total<Math.floor(raw)||total>Math.ceil(raw)||skip+count>=total)throw invalid();
 return {clock:PCM_CLOCK,anchor:w.anchor,ticks:w.ticks,wrapped:w.wrapped,first:w.first,end:w.end,
  rawCount:total,skip,count};
}
function validCrop(f,w){
 if(w===undefined)return f.crop===undefined;
 try{
  if(!f.crop||f.timeOrigin!==w.first||f.sampleCount!==f.crop.count)return false;
  const expected=cropShape(w,f.sampleRate,f.crop.rawCount);
  return Object.keys(expected).every(k=>f.crop[k]===expected[k]);
 }catch(ignore){return false;}
}
function cropHeader(h,w){
 if(w===undefined)return h;
 const crop=cropShape(w,h.rate,h.frames);
 return Object.assign({},h,{start:h.start+crop.skip*h.channels*(h.bits/8),frames:crop.count,crop});
}
function decode(buffer){return decodeSpan(buffer,header(buffer));}
function decodeSpan(buffer,h){
 const channels=Array.from({length:h.channels},()=>new Float32Array(h.frames)),bytes=h.bits/8;
 for(let i=0;i<h.frames;i++)for(let c=0;c<h.channels;c++){
  const p=h.start+(i*h.channels+c)*bytes;
  const v=h.float?(h.little?buffer.readFloatLE(p):buffer.readFloatBE(p)):(h.little?buffer.readIntLE(p,bytes):buffer.readIntBE(p,bytes))/Math.pow(2,h.bits-1);
  if(!Number.isFinite(v)||Math.abs(v)>16)throw failure('Invalid or unbounded PCM sample.');
  channels[c][i]=v;
 }
 return {sampleRate:h.rate,frameCount:h.frames,channels,duration:h.frames/h.rate,format:h.format};
}
// Read only the header plus one bounded interval at a time for long music.
// Parsing uses random access even for an AIFF with COMM after SSND.
class PcmReader {
 constructor(fd,length){this.fd=fd;this.length=length;}
 subarray(start,end){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>this.length||end<start||end-start>LIMITS.maxBytes)
   throw failure('Audio read is outside the requested span.','AUDIO_BOUNDS');
  const data=Buffer.allocUnsafe(end-start);
  let done=0;
  while(done<data.length){
   const n=fs.readSync(this.fd,data,done,data.length-done,start+done);
   if(!n)throw failure('Audio changed while it was read.','AUDIO_CHANGED');
   done+=n;
  }
  return data;
 }
 toString(encoding,start,end){return this.subarray(start,end).toString(encoding);}
 readUInt16LE(at){return this.subarray(at,at+2).readUInt16LE(0);}
 readUInt16BE(at){return this.subarray(at,at+2).readUInt16BE(0);}
 readUInt32LE(at){return this.subarray(at,at+4).readUInt32LE(0);}
 readUInt32BE(at){return this.subarray(at,at+4).readUInt32BE(0);}
}
// Keep only the audition interval in memory. Opening the panel never
// exports audio. PCM is decoded lazily on a physical Listen gesture.
function excerpt(fd,length,timeOrigin,center,pcmWindow){
 const reader=new PcmReader(fd,length),h=cropHeader(header(reader),pcmWindow),stride=h.channels*(h.bits/8);
 if(h.crop&&timeOrigin!==firstSample(h.crop.first,h.rate)/h.rate)
  throw failure('Audition belongs to a different sample origin.','AUDIO_CHANGED');
 if(!Number.isFinite(timeOrigin)||!Number.isFinite(center))throw failure('Invalid preview time.','AUDIO_INPUT');
 const focus=Math.round((center-timeOrigin)*h.rate);
 const first=Math.max(0,focus-Math.ceil(1.25*h.rate)),end=Math.min(h.frames,focus+Math.ceil(1.25*h.rate));
 if(first>=end)throw failure('Empty preview.','AUDIO_BOUNDS');
 const data=reader.subarray(h.start+first*stride,h.start+end*stride);
 return {timeOrigin:timeOrigin+first/h.rate,sampleRate:h.rate,frameCount:end-first,decode:()=>decodeSpan(data,Object.assign({},h,{start:0,frames:end-first}))};
}
let lastCore=null;
function rust(wasmFile){
 const location=wasmFile||path.resolve(__dirname,'../wasm/audio.wasm');
 if(lastCore&&lastCore.location===location)return lastCore.exports;
 try{
  const stat=fs.statSync(location);
  if(!stat.isFile()||!stat.size||stat.size>1024*1024)throw Error('Invalid audio module size');
  const mod=new WebAssembly.Module(fs.readFileSync(location));
  if(WebAssembly.Module.imports(mod).length)throw Error('Unexpected audio module imports');
  const api=new WebAssembly.Instance(mod,{}).exports;
  if(!api.memory||api.audio_abi()!==ABI)throw Error('Audio ABI mismatch');
  lastCore={location,exports:api};
  return api;
 }catch(e){throw failure('Rust 音频模块无法载入，请校验安装包。','AUDIO_RUNTIME_UNAVAILABLE');}
}
function measure(raw,h,wasmFile){
 const core=rust(wasmFile),addr=core.audio_reserve(raw.length);
 if(!addr||addr+raw.length>core.memory.buffer.byteLength)throw failure('PCM allocation rejected.','AUDIO_BOUNDS');
 new Uint8Array(core.memory.buffer,addr,raw.length).set(raw);
 const len=core.audio_measure(h.rate,h.channels,h.bits,Number(h.little)+2*Number(h.float));
 const offset=core.audio_result();
 if(!len||!offset)throw failure('Invalid or unbounded PCM sample.');
 if(len<8||len>25000||offset%8||offset+8*len>core.memory.buffer.byteLength)
  throw failure('Invalid audio result bounds.','AUDIO_PROTOCOL');
 const rows=new Float64Array(core.memory.buffer,offset,len);
 const [version,sr,n,step,meterCount,eventCount,silent]=rows;
 if(version!==ABI||sr!==h.rate||n*h.channels*(h.bits/8)!==raw.length||
  !Number.isInteger(step)||step<=0||meterCount!==Math.ceil(n/step)||!Number.isInteger(eventCount)||
  eventCount<0||len!==8+3*meterCount+6*eventCount||![0,1].includes(silent)||!rows.every(Number.isFinite))
  throw failure('Invalid audio result header.','AUDIO_PROTOCOL');
 return rows;
}
function analyze(buffer,options={}){
 const origin=options.timeOrigin===undefined?0:options.timeOrigin;
 if(!Number.isFinite(origin)||Math.abs(origin)>1e9)throw failure('Invalid composition time origin.','AUDIO_BOUNDS');
 const continuous=options.continuous===true;
 if(options.pcmWindow!==undefined&&(continuous||!options.pcmWindow||origin!==options.pcmWindow.first))
  throw failure('Invalid audio render clock.','AUDIO_RANGE');
 const h=cropHeader(header(buffer,continuous),options.pcmWindow);
 const fd=options.frameDuration;
 if(fd!==undefined&&(!Number.isFinite(fd)||fd<1/1000||fd>1))throw failure('Invalid frame duration.','AUDIO_INPUT');
 const sr=h.rate,step=Math.round(sr/100),stride=h.channels*(h.bits/8);
 const duration=h.frames/sr,window=continuous?8*sr:h.frames;
 // Interior windows carry 1 second of context at each side, never duplicate
 // samples in the meter or quantize an onset to the envelope's 10 ms grid.
 const advance=continuous?6*sr:h.frames;
 const total=continuous?Math.max(1,Math.ceil((h.frames-window)/advance)+1):1;
 const group=continuous?Math.max(1,Math.ceil(h.frames/step/1800)):1;
 const features={version:VERSION,engine:ENGINE,abi:ABI,timeOrigin:origin,sampleRate:sr,sampleCount:h.frames,
  frameStep:step*group/sr,envelope:[],candidates:[],details:[],echoes:[],duration,silent:true,windows:total};
 if(h.crop)features.crop=h.crop;
 const meter=features.envelope;
 let meterSlot=null,meterIndex=-1;
 function appendMeter(at,rms,flux,low){
  const index=Math.floor(at/step/group);
  if(index!==meterIndex){
   meterSlot={time:origin+at/sr,rms,flux,low};
   meter.push(meterSlot);meterIndex=index;
  }else{
   if(rms>meterSlot.rms)meterSlot.rms=rms;
   if(flux>meterSlot.flux)meterSlot.flux=flux;
   if(low>meterSlot.low)meterSlot.low=low;
  }
 }
 for(let i=0;i<total;i++){
  if(options.stopped&&options.stopped())throw failure('Audio analysis was cancelled.','AUDIO_CANCELLED');
  // Reuse the full backward context in the last short tail, keeping
  // ownership fixed and the meter grid aligned to the start of the track.
  const core=i*advance;
  const start=i>0&&i+1===total?Math.ceil((h.frames-window)/step)*step:core;
  const end=Math.min(h.frames,start+window);
  const first=i>0?core+sr:start,last=i+1<total?end-sr:end;
  const rows=measure(buffer.subarray(h.start+start*stride,h.start+end*stride),h,options.wasmFile);
  if(!rows[6])features.silent=false;
  let p=8;
  for(let m=0;m<rows[4];m++,p+=3){
   const at=start+Math.min(end-start-1,m*step+Math.floor(Math.min(step,end-start-m*step)/2));
   if(at>=first&&at<last)appendMeter(at,rows[p],rows[p+1],rows[p+2]);
  }
  for(let m=0;m<rows[5];m++,p+=6){
   const sample=start+rows[p],kind=rows[p+5];
   if(!Number.isSafeInteger(sample)||sample<start||sample>=end||![0,1,2,3].includes(kind))
    throw failure('Invalid onset index.','AUDIO_PROTOCOL');
   if(sample<first-Math.ceil(sr*0.012)||sample>=last+Math.ceil(sr*0.012))continue;
   const time=origin+sample/sr;
   const b={time,sample,confidence:rows[p+1],strength:rows[p+2],attack:rows[p+3],decay:rows[p+4],kind:['beat','pair','detail','echo'][kind]};
   if(fd!==undefined){
    b.frame=eventFrame(time,fd);b.quantizationMs=(b.frame*fd-time)*1000;
    b.nearBoundary=0.5*fd-Math.abs(b.frame*fd-time)<=Math.max(2/sr,0.001);
   }
   const list=kind===2?features.details:kind===3?features.echoes:features.candidates;
   const prev=list[list.length-1];
   if(prev&&sample-prev.sample<Math.ceil(sr*0.025)){
    if(b.confidence>prev.confidence)list[list.length-1]=b;
   }else list.push(b);
  }
  if(typeof options.onWindow==='function')options.onWindow({index:i,done:i+1,total,first,last,start,end});
 }
 return features;
}
function analyzeFile(file,options={}){
 const fd=fs.openSync(file,'r');
 try{
  const before=fs.fstatSync(fd);
  if(!before.isFile())throw failure('Invalid audio input.','AUDIO_INPUT');
  const result=analyze(new PcmReader(fd,before.size),Object.assign({},options,{continuous:true}));
  const after=fs.fstatSync(fd);
  if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)
   throw failure('Audio changed while it was read.','AUDIO_CHANGED');
  return result;
 }finally{fs.closeSync(fd);}
}

// Only candidate rows cross this boundary. The worker already owns the
// same module for the heavy pass and remains the only holder of Wasm state.
function plan(context,candidates,options,wasmFile){
 const c=context||{},o=options||{},list=candidates||[],manual=o.lengthMode==='manual';
 const lock=o.lockedSample===undefined||o.lockedSample===null?-1:list.findIndex(b=>b.sample===o.lockedSample);
 if(o.lockedSample!==undefined&&o.lockedSample!==null&&lock<0)
  throw failure('锁定拍已变化，请重新分析或选拍。','AUDIO_TARGET_CHANGED');
 if(!Array.isArray(list)||list.length>2000||manual&&(!Number.isInteger(o.frames)||o.frames<4||o.frames>120))
  throw failure('手动时长需 4–120 帧，首尾各留一帧原片。','TIMING_INVALID');
 if(!['nearest','strongest',undefined].includes(o.rule))throw failure('请选择有效的择拍规则。','TIMING_INVALID');
 const input=[c.cut,c.pointer===undefined?c.cut:c.pointer,c.frameDuration,c.firstFrame,c.lastFrame,
  o.tempo===undefined?1:o.tempo,o.presetPeak===undefined?50:o.presetPeak,manual?o.frames:-1,
  o.offsetFrames===undefined?0:o.offsetFrames,lock>=0?2:(o.rule==='strongest'?1:0),
  lock,c.editFrame===undefined?0:c.editFrame,c.editFrame===undefined?0:1];
 for(const b of list)input.push(b.time,b.confidence,b.strength===undefined?b.confidence:b.strength,b.attack,b.decay);
 if(!input.every(Number.isFinite))throw failure('音频时间或强度无效。','TIMING_INVALID');
 const api=rust(wasmFile),addr=api.audio_reserve(input.length*8);
 if(!addr||addr+input.length*8>api.memory.buffer.byteLength)throw failure('Timing buffer rejected.','AUDIO_BOUNDS');
 const view=new DataView(api.memory.buffer,addr,input.length*8);
 input.forEach((v,i)=>view.setFloat64(i*8,v,true));
 const status=api.audio_window();
 if(status===-1||status===-2)return {version:VERSION,synced:false,cut:c.cut,confidence:0,offsetFrames:0,warning:status===-1?'NO_NEARBY_ONSET':'LOW_CONFIDENCE'};
 if(status===-4)throw failure('当前帧窗放不下剪口和目标峰。请改长度、改偏移或取消。','TIMING_CONFLICT');
 if(status===-3)throw failure('音频时间范围、偏移或长度无效。','TIMING_INVALID');
 if(status===-5)throw failure('锁定拍已失效，请重新选拍。','AUDIO_TARGET_CHANGED');
 const offset=api.audio_result();
 if(status!==6||!offset||offset%8||offset+48>api.memory.buffer.byteLength)
  throw failure('Invalid timing result.','AUDIO_PROTOCOL');
 const [i,start,peak,frames,pre,post]=new Float64Array(api.memory.buffer,offset,6);
 const b=list[i],fd=c.frameDuration;
 if(!b||![start,peak,frames,pre,post].every(Number.isInteger)||start+pre!==peak||pre+post+1!==frames||frames<4||frames>120)
  throw failure('Audio timing bounds are inconsistent.','AUDIO_PROTOCOL');
 return {version:VERSION,cut:c.cut,peak:peak*fd,t0:start*fd,t1:(start+frames-1)*fd,frames,pre,post,
  peakPercent:100*pre/(frames-1),synced:true,basis:manual?'manual':'audio',confidence:b.confidence,
  offsetFrames:input[8],warning:'',sample:b.sample,sampleTime:b.time,candidateFrame:eventFrame(b.time,fd),
  lockedFrame:lock>=0?eventFrame(b.time,fd):null,quantizationMs:(eventFrame(b.time,fd)*fd-b.time)*1000,
  rule:lock>=0?'locked':(o.rule||'nearest')};
}
function pcm16Wav(buffer){
 const d=decode(buffer),channels=d.channels.length,align=channels*2,out=Buffer.alloc(44+d.frameCount*align);
 out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);out.writeUInt32LE(d.sampleRate,24);out.writeUInt32LE(d.sampleRate*align,28);out.writeUInt16LE(align,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(out.length-44,40);
 for(let i=0;i<d.frameCount;i++)for(let c=0;c<channels;c++)out.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(d.channels[c][i]*32768))),44+i*align+c*2);
 return out;
}
module.exports={eventFrame,VERSION,ENGINE,ABI,LIMITS,PCM_CLOCK,validCrop,decode,analyze,analyzeFile,header,excerpt,plan,pcm16Wav};

