'use strict';
// Re-evaluate previously rendered AIFFs with their observed first PCM samples.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const R=require('./audio-night-reference.cjs'),[dir,unit]=process.argv.slice(2),base=path.resolve(unit||path.join(__dirname,'..'));
const A=require(path.join(base,'Dove/js/audio-analysis.js')),T=require(path.join(base,'Dove/js/timing-plan.js'));
const source=R.score(dir),x=JSON.parse(fs.readFileSync(path.join(dir,'ae208/result.json'),'utf8').replace(/^\uFEFF/,'')),events=source.chart.events;
const rows=x.mixes.map(m=>{
 const lo=Math.round(m.from/R.FD),at=R.firstSample(lo),fd=m.context.frameDuration;
 assert.equal(m.file,'mix-'+m.frame+'.aif');
 const aiff=fs.readFileSync(path.join(dir,'ae208',m.file)),pcm=R.mixPCM(aiff);
 assert(pcm.equals(source.wav.subarray(44+at*4,44+at*4+pcm.length)));
 const raw=A.analyze(aiff,{timeOrigin:m.from,frameDuration:fd});
 const full=T.alignMix(raw,{windowStart:m.from,context:m.context});
 const eligible=T.forWindow(full,m.context),results=[];
 for(const hit of eligible.candidates){
  const old=raw.candidates.find(o=>o.sample===hit.sample);
  const src=events.find(e=>e.at===hit.sample+at);
  if(!src)continue;
  const truth=Math.floor((2*src.at*2997+R.SR*100)/(2*R.SR*100));
  results.push({sourceSample:src.at,localSample:hit.sample,expected:truth,old:old.frame,aligned:hit.frame,
   driftBeforeSamples:(old.time-src.at/R.SR)*R.SR,driftAfterSamples:(hit.time-src.at/R.SR)*R.SR});
 }
 const mark=A.plan(m.context,eligible.candidates,{lengthMode:'manual',frames:12,offsetFrames:0});
 assert.equal(mark.candidateFrame,m.frame);assert.equal(mark.sample+at,R.sample(m.frame));
 return {frame:m.frame,first:lo,at,pcmSamples:pcm.length/4,candidates:eligible.candidates.length,exactLabelled:results.length,results};
});
const all=rows.flatMap(r=>r.results),errorsBefore=all.filter(v=>v.old!==v.expected),errorsAfter=all.filter(v=>v.aligned!==v.expected);
const out={scope:'10 previously rendered ae208 AIFF windows, original score sample truth. Overlaps repeat events; no new AE writes.',
 clock:T.mixClock,rows:rows.length,exactSampleMatches:all.length,distinctMatched:new Set(all.map(x=>x.sourceSample)).size,
 preFixFrameErrors:errorsBefore.length,distinctBefore:new Set(errorsBefore.map(x=>x.sourceSample)).size,
 affectedBefore:Array.from(new Set(errorsBefore.map(x=>x.expected))).sort((a,b)=>a-b),postFixFrameErrors:errorsAfter.length,
 maxAbsolutePostDriftSamples:Math.max(...all.map(v=>Math.abs(v.driftAfterSamples))),captures:rows};
console.log(JSON.stringify(out,null,2));
assert(out.preFixFrameErrors>0&&out.postFixFrameErrors===0&&out.maxAbsolutePostDriftSamples===0);
