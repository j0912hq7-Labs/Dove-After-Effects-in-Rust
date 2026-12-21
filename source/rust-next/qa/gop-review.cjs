'use strict';
// Read-only marker/pixel reconstruction. No host imports or calls.
const fs=require('node:fs'),p=require('node:path'),zlib=require('node:zlib'),a=require('node:assert/strict');
const cases=require('./gop-cases.cjs'),sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const HOME=p.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust');
const MEDIA=p.join(HOME,'gop-audit','labels-v1');
function read(file,max=4<<20){
 const stat=fs.lstatSync(file);a(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=max,'unsafe file');
 const raw=fs.readFileSync(file);a.equal(raw.length,stat.size);return raw;
}
const load=f=>JSON.parse(read(f));
function reference(){
 const data=read(p.join(MEDIA,'manifest.json'));a.equal(sha(data),cases.SHA);
 const m=JSON.parse(data);a.equal(m.files['long-gop.mp4'],cases.MOV);
 function bytes(name){const raw=read(p.join(MEDIA,name));a.equal(sha(raw),m.files[name]);return raw;}
 const truth=JSON.parse(bytes('truth.json')),clip=bytes('long-gop.mp4'),luma=bytes('luma.bin');
 a.equal(truth.entries.length,960);a.equal(luma.length,960*80*45);a.equal(clip.length,725849);
 a.deepEqual(m.clip.keyframes,[0,240,480,720]);
 return {truth,clip,luma,m};
}
function png(raw){
 a(raw.length>66&&raw.length<=4*1024*1024&&raw.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
 a.equal(raw.readUInt32BE(16),640);a.equal(raw.readUInt32BE(20),360);
 const parts=[];let at=8,done=false,blocks=0;
 while(at+12<=raw.length){
  const n=raw.readUInt32BE(at),end=at+12+n,t=raw.toString('ascii',at+4,at+8);
  a(end<=raw.length&&!done&&++blocks<=1024);
  a.equal(zlib.crc32(raw.subarray(at+4,end-4)),raw.readUInt32BE(end-4),'CRC');
  if(t==='IDAT')parts.push(raw.subarray(at+8,end-4));if(t==='IEND')done=true;at=end;
 }
 a(at===raw.length&&done&&parts.length);
 const ch={2:3,6:4}[raw[25]],d=raw[24];a(ch&&(d===8||d===16)&&raw[28]===0);
 const limit=360*(1+640*ch*d/8);
 a.equal(zlib.inflateSync(Buffer.concat(parts),{maxOutputLength:limit}).length,limit);
 const file=p.resolve(__dirname,'../Dove/js/png.js');a.equal(sha(read(file)),cases.DECODER);
 const image=require(file).decode(raw);
 a.equal(image.width,640);a.equal(image.height,360);a.equal(image.channels,ch);a.equal(image.depth,d);
 return image;
}
function decode(image,q,ref){
 const {width:w,height:h,channels:n,depth,data}=image;
 a(w===640&&h===360&&(n===3||n===4)&&(depth===8||depth===16)&&data.length===n*w*h);
 const max=depth===8?255:65535,scale=255/max;
 function average(cx,cy){
  let total=0;
  for(let y=cy-5;y<cy+5;y++)for(let x=cx-6;x<cx+6;x++){
   const j=(y*w+x)*n;total+=data[j]+data[j+1]+data[j+2];
  }
  return total/(10*12*3*max);
 }
 const diffs=ref.truth.markers.x.map(x=>average(x,23)-average(x,337)),margin=Math.min(...diffs.map(Math.abs));
 const word=diffs.map(d=>Number(d>0));
 let gray=0;for(const d of word.slice(3,13))gray=gray*2+d;
 let index=gray;while(gray>0){gray>>>=1;index^=gray;}
 const match=margin>=.48&&index<960&&ref.truth.entries[index].label.every((v,i)=>v===word[i]);
 const reported=match?index:null;
 let alphaBad=0,cnt=0,sumX=0,sumY=0,err=0,outliers=0;
 const start=q.expected*80*45;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const j=(y*w+x)*n,r=data[j]*scale,g=data[j+1]*scale,b=data[j+2]*scale;
  if(n===4&&data[j+3]!==max)alphaBad++;
  if(y>=115&&y<290&&r>165&&g>96&&b<107&&r-b>60){cnt++;sumX+=x+.5;sumY+=y+.5;}
  if(y%8===4&&x%8===4){
   const actual=16+219*(.2126*r+.7152*g+.0722*b)/255;
   const delta=Math.abs(actual-ref.luma[start+Math.floor(y/8)*80+Math.floor(x/8)]);
   err+=delta;if(delta>40)outliers++;
  }
 }
 const [tx,ty]=ref.truth.entries[q.expected].center;
 const center=cnt?[sumX/cnt,sumY/cnt]:null,error=center?Math.hypot(center[0]-tx,center[1]-ty):null;
 const mae=err/3600;
 const flags=[];
 if(!match)flags.push('unreadable');else if(reported!==q.expected)flags.push('wrong-source-frame');
 if(alphaBad)flags.push('alpha');if(cnt<680||cnt>1960||!center||error>3)flags.push('motion-landmark');
 if(mae>8.5||outliers>72)flags.push('luma');
 return {ok:!flags.length,flags,reported,margin,alphaBad,mae,outliers,count:cnt,center,error};
}
function metrics(values){
 if(!values.length)return null;
 const s=[...values].sort((x,y)=>x-y);
 const q=x=>s[Math.max(0,Math.ceil(s.length*x)-1)];
 return {count:s.length,median:q(.5),p95:q(.95),worst:s.at(-1)};
}
function summarize(items){
 const groups={},stops=[],repeats=[],missing=[];
 for(const [i,row] of items.entries()){
  const {q,picture:v,sha256}=row,prev=items[i-1];
  const g=groups[q.kind]||={count:0,correct:0,worstMarkerError:0,maxLuma:0};
  g.count++;if(v.ok)g.correct++;
  g.maxLuma=Math.max(g.maxLuma,v.mae);
  if(v.reported!==null)g.worstMarkerError=Math.max(g.worstMarkerError,Math.abs(v.reported-q.expected));
  if(!v.ok)missing.push({n:q.n,kind:q.kind,frame:q.f,expected:q.expected,reported:v.reported,flags:v.flags});
  if(q.kind==='stop'){
   a.equal(prev.q.kind,'shuttle');a.equal(q.f,prev.q.f);
   stops.push({f:q.f,expected:q.expected,first:prev.picture.reported,settled:v.reported,sameFile:prev.sha256===sha256,
     bothCorrect:v.ok&&prev.picture.ok,stability:prev.rgbSHA256===row.rgbSHA256});
  }
  if(prev&&q.expected!==prev.q.expected&&v.reported!==null&&prev.picture.reported===v.reported)repeats.push([prev.q.n,q.n]);
 }
 const duration=name=>metrics(items.map(v=>v[name]).filter(Number.isFinite));
 return {count:items.length,correct:items.length-missing.length,groups,missing,repeats,stops,
   wallToPNGms:duration('fileMs'),nativeReplyMs:duration('replyMs'),requestMs:duration('requestMs'),
   pixelPass:!missing.length&&!repeats.length&&stops.every(s=>s.bothCorrect&&s.stability),
   screenPerformance:'unmeasured',coldScope:'first request after import only; OS and AE caches never purged'};
}
function measure(buffer,q,ref){
 const image=png(buffer);
 return {q,picture:decode(image,q,ref),bytes:buffer.length,sha256:sha(buffer),
   rgbSHA256:sha(Buffer.from(image.data.buffer,image.data.byteOffset,image.data.byteLength))};
}
function audit(root,phase='base'){
 a(['base','zero'].includes(phase));a(fs.lstatSync(root).isDirectory()&&!fs.lstatSync(root).isSymbolicLink());
 const ref=reference(),started=load(p.join(root,phase+'-start.json')),list=phase==='base'?cases.plan():cases.follow();
 a.deepEqual(started.plan,list);a.equal(started.manifest,cases.SHA);a.equal(started.clip,cases.MOV);
 a.equal(started.aep,cases.AEP);a.equal(started.raw,'ae501');a.equal(started.content,p.basename(p.dirname(root)));
 a.equal(started.tag,p.basename(root));a.equal(sha(read(p.join(root,'long-gop.mp4'))),cases.MOV);
 const rows=[];let ids,uid;
 for(const q of list){
  const key=phase+'-'+String(q.n).padStart(3,'0'),file=k=>p.join(root,key+'-'+k+'.json');
  const sent=load(file('intent')),reply=load(file('reply')),done=load(file('done'));
  a.deepEqual(sent.q,q);a.equal(sent.epoch,started.epoch);a.equal(sent.content,started.content);
  a.equal(reply.epoch,started.epoch);a.equal(reply.at,q.f);a(Math.abs(reply.mapping-q.stored)<.000005);
  if(!ids)ids=reply.ids;else a.deepEqual(reply.ids,ids);
  a.equal(reply.active,ids.master);a.equal(reply.origin,108000);
  a.equal(reply.keys[0][1],reply.sourceDuration);a(reply.nearEnd<reply.sourceDuration&&reply.nearEnd>0);
  if(q.kind==='shuttle'){
   a.deepEqual(reply.trail.map(r=>r.sent),q.trail);
   a(reply.trail.every(z=>Math.abs(z.sent-z.read)<.000005));
  }
  if(phase==='zero'){a(reply.zero?.uid);if(!uid)uid=reply.zero.uid;a.equal(reply.zero.uid,uid);}
  const row=measure(read(cases.safeFile(root,phase,q)),q,ref);
  a.equal(row.sha256,done.sha256);a.deepEqual(row.picture,done.picture);a.equal(row.rgbSHA256,done.rgbSHA256);
  rows.push({...row,requestMs:reply.requestMs,fileMs:done.fileMs,replyMs:reply.replyMs});
 }
 const result=summarize(rows),saved=load(p.join(root,phase+'-summary.json'));
 a.deepEqual(saved.metrics,result);a.equal(saved.source,started.source);a.equal(saved.epoch,started.epoch);
 return {content:started.content,tag:started.tag,phase,source:started.source,ids,...result};
}
module.exports={MEDIA,HOME,sha,read,load,reference,png,decode,measure,summarize,audit};
if(require.main===module){
 const result=audit(p.resolve(process.argv[2]),process.argv[3]||'base');
 console.log(JSON.stringify(result,null,2));if(!result.pixelPass)process.exitCode=2;
}
