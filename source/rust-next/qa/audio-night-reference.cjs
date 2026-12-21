'use strict';
// Only immutable, in-place evidence is read. No AE scripting or desktop access.
// node qa/audio-night-reference.cjs <continuation/20261218-rewrite>
// Add "clip FIRST END_EXCLUSIVE NEW.wav" to extract a score segment. Frames are comp-relative.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const A=require('../Dove/js/audio-analysis.js'),T=require('../Dove/js/timing-plan.js');
const SR=48000,N=1000,FD=100/2997,COUNT=1601602;
const scoreSHA='c272790663cc17abb9c649b1c7d67d2ff5dbf5fdb03ff4fa5162fbf390e1f578';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const anchors=[90,180,270,360,450,540,630,720,810,900];
const sample=f=>Math.round(f*4800000/2997),firstSample=f=>Math.ceil(f*4800000/2997);
const pinned={
 'rust/night':'4d1ba5029138266778a9da38248e24fa35fbebe5d8219d1d38347d09f2804390',
 'ae208/result':'3f24c7f0580e32aa59122416f7d9f90c3619700aefda37f8fd8a5907e2291a06',
 'ae208/sound-plans':'6cf4be9a7db931efad4153e1be092049b585b45330c2aa4d30a28e0b8f78e8f8',
 'ae209/result':'59306067154f8737909a36c0382fef5efcbb62bd9ba111c158e9ecaea5d6b07f',
 'ae249/result':'13b6417e340f9b75c2eb449e6daa3bf01430383ad8c7c1c5681c068693078090',
 'night-pixels':'42a76a8f650738540006fa706aab7ad3b5c0c371c3dfc1e43629f15ea16eabd4',
 'night-corrected':'d61617e9e2f41e6d8db1d82043b33c646afb8fcdacf5f1e45b702622c06cc931',
 'night-master':'e195d70637de2c03838682a1779b2ac43edb5e41fd11ffcf2b827c5bf30764f1',
 'matched-night':'deaf0ca54d50ec6476119bd25185f6a94e8d43286457c3755a56319fcab7dfc5',
 'ae245/spark':'5f9c86f05696011fd2ea7ea868143b7cd69799121c4012710047c442fcfa62b2',
 'review-local/night-final-4K':'cc7bb49a751340fd02c250673652e85e49150764ef0431a8f7fd845af45d475c',
 'review-local/night-final-score':'58f9574129c3c70d2cefd011f947837fe9183e2768ad3270c150975d6843f88f'
};
function read(dir,rel) {
 assert.ok(Object.hasOwn(pinned,rel));
 const bytes=fs.readFileSync(path.join(dir,rel+'.json'));
 assert.equal(sha(bytes),pinned[rel],rel+' changed');
 return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
}
function score(dir) {
 const chart=read(dir,'rust/night'),file=path.join(dir,'rust/night.wav'),wav=fs.readFileSync(file);
 assert.ok(chart.sha===scoreSHA&&sha(wav)===scoreSHA);
 const h=A.header(wav,true);
 assert.deepEqual([h.rate,h.channels,h.bits,h.frames,h.start,h.format,h.little,h.float],[SR,2,16,COUNT,44,'WAV',true,false]);
 assert.deepEqual([chart.sr,chart.anchors,chart.n],[SR,anchors,COUNT]);
 assert.ok(Math.abs(chart.fd-FD)<1e-15);
 for(const f of anchors)assert.equal(chart.events.find(e=>e.frame===f).at,sample(f));
 return {chart,file,wav};
}
function cut(wav,first,end) {
 assert.ok(Number.isInteger(first)&&Number.isInteger(end)&&first>=0&&end<=N&&first<end,'expected 0 <= first < end <= 1000');
 // Partition without gaps or duplicate samples. This is different from AE window-length rounding.
 const at=firstSample(first),until=firstSample(end),part=Buffer.concat([wav.subarray(0,44),wav.subarray(44+4*at,44+4*until)]);
 part.writeUInt32LE(part.length-8,4); part.writeUInt32LE(part.length-44,40);
 return {wav:part,meta:{first,end,firstSample:at,endSample:until,samples:until-at,sha256:sha(part),scoreSHA,
   samplePhase:(at-first*4800000/2997),markers:anchors.filter(f=>first<=f&&f<end).map(frame=>({frame,scoreSample:sample(frame),clipSample:sample(frame)-at}))}};
}
function newPath(file,ext,dir) {
 assert.ok(file && path.extname(file).toLowerCase()===ext,'incorrect extension');
 const full=path.resolve(file),parent=fs.realpathSync(path.dirname(full)),root=fs.realpathSync(dir);
 const p=path.join(parent,path.basename(full)),rel=path.relative(root,p);
 assert.ok(rel.startsWith('..'+path.sep)||path.isAbsolute(rel),'write outside the archived evidence');
 assert.ok(!/^[/\\]{2}/.test(p)&&!path.basename(p).includes(':'),'local files only');
 return p;
}
function mixPCM(data) {
 const h=A.header(data,true);
 assert.ok(h.channels===2&&h.bits===16&&!h.float&&h.rate===SR);
 const pcm=Buffer.from(data.subarray(h.start,h.start+4*h.frames));
 if(!h.little)pcm.swap16();
 return pcm;
}
function review(dir) {
 const {chart,file,wav}=score(dir),load=k=>read(dir,k),hash=f=>sha(fs.readFileSync(path.join(dir,f)));
 const stage=load('ae208/result'),plans=load('ae208/sound-plans'),first=load('ae209/result'),final=load('ae249/result');
 const [old,mid,master]=['night-pixels','night-corrected','night-master'].map(load),check=load('matched-night');
 const report={version:1,material:'historical evidence only',evidence:pinned,engine:A.ENGINE,abi:A.ABI,
   moduleSHA:sha(fs.readFileSync(path.join(__dirname,'../Dove/wasm/audio.wasm'))),scoreSHA,rate:SR,count:COUNT,fps:'2997/100',fd:FD,
   layout:{width:2160,height:3840,first:0,end:1000,display:108000},content:stage.identity.content,projects:{},takes:stage.takes};
 for(const s of [stage,first,final]){
  assert.deepEqual([s.state,s.errors,s.originalLayersIntact,s.identity.content],['completed',[],true,'d2489e25']);
  assert.deepEqual([s.scene.width,s.scene.height,s.scene.frames,s.scene.display],[2160,3840,1000,108000]);
  assert.ok(Math.abs(s.scene.fd-FD)<1e-12);
 }
 assert.ok(stage.queueRestored&&stage.cameraSoundOff&&first.twinMatchesAllSourceLayers&&final.queueRestoredInMemory);
 for(const [f,expected] of Object.entries({'ae208/plain.aep':plans.project,'ae209/film.aep':old.project,'ae209/reel.aep':old.project,
      'ae249/corrected.aep':master.project,'ae249/dove.aep':master.changes.queue})) {
  assert.equal(hash(f),expected,f);report.projects[f]=expected;
 }
 assert.deepEqual(check.sources,[old,mid,master].map(x=>({release:x.project,source:x.source,dove:x.dove,exact:x.metrics.exact})));
 assert.deepEqual([old.metrics.exact,mid.metrics.exact,master.metrics.exact],[8,10,10]);
 assert.deepEqual(old.metrics.misses,[[90,89,0],[450,451,0]]);
 assert.deepEqual([master.changes.unintended,master.metrics.outside,master.metrics.addedRepeats],[[],[],[]]);
 assert.equal(stage.takes.length,17);let index=0,outside=0,changed=0;
 for(const t of stage.takes) {
  assert.deepEqual([t.start,t.end-t.start,t.stretch,t.remap],[index,t.last-t.first+1,100,false]);
  for(;index<t.end;index++) {
   const frame=master.frames[index],p=old.frames[index],m=mid.frames[index],expected=anchors.find(f=>index>=f-6&&index<=f+5)||null;
   assert.deepEqual([frame.f,frame.take,frame.sourceFrame,frame.display,frame.effect,frame.dAlpha],[index,t.source,t.first+index-t.start,108000+index,expected,0]);
   assert.ok(frame.plain.rgba===p.plain.rgba&&p.plain.rgba===m.plain.rgba);
   if(!expected){assert.equal(frame.dove.rgba,frame.plain.rgba);outside++;}
   if(frame.dove.rgba!==p.dove.rgba)changed++;
  }
 }
 assert.deepEqual([index,outside,changed],[1000,880,35]);assert.deepEqual([outside,changed],[check.outWindow,check.changed]);
 const spark=load('ae245/spark'),pairs=new Set();
 for(const q of check.ae245){
  const p=spark.images.find(im=>im.k===q.png&&im.f===q.f),target=master.frames[q.f][q.side];
  assert.ok(p&&q.match&&p.rgba===target.rgba&&q.tiff===target.file&&/^[a-z0-9_-]+$/i.test(p.k));
  assert.equal(hash('ae245/'+p.k+'.png'),p.sha);
  pairs.add(q.f+'-'+q.side);
 }
 assert.equal(pairs.size,60);assert.equal(check.matched,pairs.size);
 const full=A.analyzeFile(file,{frameDuration:FD});
 report.scoreFeatures={primary:full.candidates.length,details:full.details.length,echoes:full.echoes.length,windows:full.windows};
 report.pulses=anchors.map((f,i)=>{
  const x=stage.mixes[i],record=plans.samples[i],row=first.cases[i],last=final.cases[i],m=master.peaks[i],pair=check.pairs[i];
  assert.equal(x.file,'mix-'+f+'.aif');assert.equal(x.sources,1);
  const data=fs.readFileSync(path.join(dir,'ae208',x.file)),pcm=mixPCM(data);
  assert.equal(sha(data),record.sha);assert.equal(x.bytes,data.length);
  const lo=Math.round(x.from/FD),hi=Math.round(x.to/FD),at=firstSample(lo),n=pcm.length/4;
  assert.equal(n,sample(hi-lo));assert.ok(wav.subarray(44+at*4,44+(at+n)*4).equals(pcm),'AE window PCM mismatch');
  const feature=T.forWindow(A.analyze(data,{timeOrigin:x.from,frameDuration:FD}),x.context);
  const b=A.plan(x.context,feature.candidates,{lengthMode:'manual',frames:12,offsetFrames:0});
  assert.ok(b.synced&&row.beat.synced&&record.agrees);
  const s=sample(f),hit=full.candidates.find(e=>e.frame===f);
  assert.deepEqual([record.frame,x.frame,row.frame,last.frame,m.measured,m.target,pair.t,pair.frame,row.cue.peak,row.cue.beat,b.candidateFrame],Array(11).fill(f));
  assert.deepEqual([row.cue.startFrame,row.cue.drop,row.beat.pre,row.beat.post,b.pre,b.post,last.id,last.uid,last.target],[108000,false,6,5,6,5,row.id,row.uid,row.target]);
  assert.deepEqual([s,at+b.sample,hit.sample],[s,s,s]);
  return {frame:f,display:f+108000,effect:row.id,master:last.master,sourceSample:s,sourceMs:s*1000/SR,
   sourceMinusFrameMs:(s/SR-f*FD)*1000,window:[lo,hi],actualStartSample:at,minusRoundedStart:at-sample(lo),pcmFrames:n,
   aeMixSHA:record.sha,detectedLocalSample:b.sample,detectedTime:b.sampleTime,timeMinusScoreSamples:(b.sampleTime-s/SR)*SR,
   aeTimelineQuantizationMs:b.quantizationMs,key:row.cue.peak,originalPeak:old.peaks[i].measured,intermediatePeak:mid.peaks[i].measured,
   finalPeak:m.measured,nearestMargin:m.margin,windowInclusive:[f-6,f+5]};
 });
 const movies={};
 for(const mode of ['4K','score']){
  const file='review-local/night-final-'+mode,r=load(file);assert.equal(hash(file+'.mp4'),r.sha);
  assert.deepEqual([r.decoded.length,r.packetsMatched,r.score,r.source,r.dove],[1000,1000,scoreSHA,master.source,master.dove]);
  movies[mode]={sha:r.sha,bytes:r.bytes,streams:r.streams,historicalSync:r.sync};
 }
 Object.assign(report,{stage:stage.scene,ae245Compared:pairs.size,outside,changed,referenceFrames:[270,271].map(f=>{
  const r=master.frames[f];return {frame:f,take:r.take,sourceFrame:r.sourceFrame,plain:r.plain,dove:r.dove,
   oldDelta:old.frames[f].delta,intermediateDelta:mid.frames[f].delta,finalDelta:r.delta};
 }),movies,limitations:'Historical frame digests, 60 PNG digests and PCM are checked here. No new AE render, 2,000 TIFF re-decode, or subjective viewing.'});
 return report;
}
if(require.main===module){
 const [dir,op,lo,hi,file,...rest]=process.argv.slice(2);
 assert.ok(dir&&rest.length===0,'usage: node audio-night-reference.cjs OLD_DIR [clip FIRST END NEW.wav]');
 let data;
 if(op===undefined) data=review(dir);
 else {
  assert.equal(op,'clip');assert.ok(/^\d+$/.test(lo)&&/^\d+$/.test(hi));
  const dest=newPath(file,'.wav',dir),part=cut(score(dir).wav,+lo,+hi);
  fs.writeFileSync(dest,part.wav,{flag:'wx'});assert.equal(sha(fs.readFileSync(dest)),part.meta.sha256);data=part.meta;
 }
 console.log(JSON.stringify(data,null,2));
}
module.exports={score,review,cut,mixPCM,sample,firstSample,newPath,sha,scoreSHA,anchors,SR,FD,N,COUNT};
