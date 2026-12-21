'use strict';
// Only operates on stored synthetic WAV data and read-only receipts. Tests
// three local origins against the exact four-label output of the original run.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const V=require('./audio-audit-gesture-v8.cjs'),F=require('./audio-audit-gesture-v8-cases.cjs');
const {sha,digest,clip}=require('./audio-audit-predict.cjs');
const A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),H=require('../Dove/js/audio-hints');
async function assess(root){
 const z=F.space(root),s=V.fixture(root,'origin','ecb82ae2'),x=s.spec;
 const old=F.checked(z.old,'live/ae501/bca35d06/weak.analyze.receipt.json','e471c95e3bc3797d9586e746397508d5014b4e02cd450347286bdd766a40738b');
 const c=JSON.parse(fs.readFileSync(old)),fd=x.fd,p=x.pointer,raw=fs.readFileSync(s.wav),h=A.header(raw,true);
 assert.equal(h.rate,48000);assert.equal(c.asset,sha(raw));assert.equal(c.host.fd,fd);
 const before=F.checkedProduct('C:\\DoveLab\\RN20261219\\backup\\bca35d06\\Dove',z.verify);
 const after=F.checkedProduct('C:\\DoveLab\\RN20261219\\backup\\ecb82ae2\\Dove',z.verify,'new');
 assert.deepEqual(Object.keys(before).filter(k=>before[k]!==after[k]),['js/audio-ui.js']);
 assert.deepEqual(F.checkedProduct(path.resolve(__dirname,'../Dove'),z.verify,'new'),after);
 const ctx={cut:p*fd,pointer:p*fd,frameDuration:fd,trimmedStart:true,trimmedEnd:true,firstFrame:0,lastFrame:x.total};
 const info={frameCount:x.total,windowStart:x.first*fd,windowEnd:x.end*fd,context:ctx};
 const exact=info.windowStart*h.rate,expected=T.firstSample(info.windowStart,h.rate),end=T.firstSample(info.windowEnd,h.rate);
 const seen=c.panel.picker.options.filter(o=>/^\d+$/.test(o[0])),report={script:digest(__filename),before,after,
  original:digest(old),source:sha(raw),plan:V.PLAN,sourceControl:s.spec.source,fd,pointer:p,
  startFrame:x.first,stopFrame:x.end,exact,expected,end,threshold:(x.selected+.5)*fd*h.rate,observed:seen,
  signedDifference:V.strict(s,c.panel),trials:[]};
 for(const start of [expected-1,expected,expected+1]){
  const bytes=clip(raw,h,start,end+(start-expected));
  const f=T.forWindow(T.alignMix(A.analyze(bytes,{timeOrigin:info.windowStart,frameDuration:fd}),info),ctx,info);
  const def=A.plan(ctx,f.candidates,{lengthMode:'manual',frames:12,offsetFrames:0,rule:'nearest'});
  const hints=await H.inspect(f,{nearest:true,selected:def.sample,frame:p,frameDuration:fd});
  const near=f.candidates.concat(f.details).filter(b=>Math.abs(b.time-ctx.cut)<=.55+1e-9).sort((a,b)=>a.time-b.time);
  const shown=near.map(b=>[String(b.sample),b.frame+' 帧 · '+Math.round(100*b.strength)+'% · '+(b.time*1000).toFixed(1)+' ms']);
  const best=near.find(b=>b.sample===def.sample);assert(best);
  const chosen=near.find(b=>b.sample+start===x.source);assert(chosen&&chosen.nearBoundary);
  const ms=Number((best.time*1000).toFixed(3));
  const same=JSON.stringify(shown)===JSON.stringify(seen)&&ms===c.measurement.ms&&c.measurement.actual===def.candidateFrame;
  const physicalSource=start+chosen.sample,assigned=expected+chosen.sample;
  report.trials.push({start,bytes:sha(bytes),shown,ms,nearest:def.candidateFrame,weak:hints.weak,
   physicalSource,assigned,microseconds:(assigned-physicalSource)*1e6/h.rate,frame:chosen.frame,
   sourceFrame:T.eventFrame(physicalSource/h.rate,fd),identicalPanelLabels:same});
 }
 assert.deepEqual(report.trials.map(v=>v.identicalPanelLabels),[true,false,false]);
 assert.deepEqual(report.trials.map(v=>v.frame),[143,142,142]);assert.equal(report.trials[1].bytes,s.slice);
 assert.deepEqual(report.signedDifference.differences,[[1,0],[1,0],[1,1],[1,0]]);
 assert(!require.cache[require.resolve('./native-lib.cjs')]);
 return report;
}
if(require.main===module){
 os.setPriority(0,10);const [arg,mode,extra]=process.argv.slice(2);
 assert(!extra&&(mode===undefined||mode==='--record'));
 assess(arg).then(v=>{
  console.log(v.exact,v.expected,v.threshold,v.trials.map(t=>[t.start,t.ms,t.frame,t.identicalPanelLabels]));
  if(mode==='--record'){
   const b=Buffer.from(JSON.stringify(v,null,2)+'\n'),p=path.join(F.space(arg).out,'origin-bca35d06-'+sha(b).slice(0,8)+'.json');
   if(fs.existsSync(p))F.checked(path.dirname(p),path.basename(p),sha(b));else fs.writeFileSync(p,b,{flag:'wx'});
   console.log(path.basename(p),sha(b));
  }
 }).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={assess};