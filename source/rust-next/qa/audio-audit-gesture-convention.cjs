'use strict';
// No CEP execution. Compare exact sample-origin conventions against only
// the v8 test windows whose signed PCM passed the independent raw fit.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {digest,sha}=require('./audio-audit-predict.cjs');
const M=require('./audio-audit-gesture-mix.cjs'),F=require('./audio-audit-gesture-v8-cases.cjs');
const manifest={
 '027029e8':['050fce15dc1f248bf8bd308b99fbec74533de020650e496f2fbac93ef63b336d',
  '6c07a50d5c7e28b835f95dfed45ab358d4409b205c38d3b34f2d048bb42983eb',
  '05c11a0aa4303f031606058eb759136cf92f27cd3eefb5c8da2acf89679b5673'],
 '1684170f':['43c77b7a17cb8a5b582e7b52f0352f2c4e34ec0c251a1384c627b65304a580dd',
  '8e02512962aca7900be4cec016f69c73acbf2877f5b87a35a20fe30df4672353',
  '67569078f2a7b4d31ca448a6653a0bfd44201cedc108f75a48e15879eea492bf']
};
const current='ecb82ae2',sr=48000,fd=.03336670003337;
function quant(t){
 const x=t*sr,eps=Math.min(.0001,Math.max(1e-7,Math.abs(x)*1e-12)),tick=Math.round(t*30720);
 return {ceil:Math.ceil(x-eps),floor:Math.floor(x+eps),nearest:Math.floor(x+.5),
  queueRoundThenCeil:Math.ceil(tick/30720*sr-eps)};
}
function legacy(z){
 const info={};
 for(const version of Object.keys(manifest)){
  info[version]=['minus','half','plus'].map((label,i)=>{
   const fn='v5-499-'+label+'-analyze.receipt.json',sha=manifest[version][i];
   const f=F.checked(path.resolve(z.d.root,'../ae501/audio',version),fn,sha);
   const r=JSON.parse(fs.readFileSync(f)),m=r.clockMeasurement;
   assert.equal(m.sample,799999+i);assert.equal(m.expectedOrigin,607008);
   return {sha,observed:m.observed,reference:m.expected,sample:m.sample,driftSamples:m.driftSamples,passed:m.pass};
  });
 }
 const a=F.checked(path.join(z.base,'backup','027029e8','Dove'),'jsx/audio.jsx','a989b388e00ab242a8774ae804481a723765f804cbb566438f5f161b9889c85d');
 const b=F.checked(path.join(z.base,'backup',current,'Dove'),'jsx/audio.jsx','bc6b4ddcc7a4370476bf0df9adf9b3b81243b99806f705d3978f37990a770f76');
 assert(!fs.readFileSync(a,'utf8').includes('duration-info.windowEnd<'));
 assert(fs.readFileSync(b,'utf8').includes('duration-info.windowEnd<'));
 return {info,first:379,oldGuard:digest(a),newGuard:digest(b),origin:quant(379*fd),oldRouting:'direct at zero display origin',nowRouting:'zero-based nested composition for tails'};
}
function protocol(z){
 const file=F.checked(__dirname,'audio-audit-gesture-mix.cjs','142a1f23db15f7502d572728150ae217a4833e953385d23ba8552064bec86002');
 const trials={};
 for(const [name,k]of Object.entries(z.slots)){
  const first=k.first*fd,last=k.last*fd;
  trials[name]={first:k.first,end:k.last,firstExact:first*sr,lastExclusiveExact:last*sr,
   queueAligned:Math.abs(first-Math.round(first*30720)/30720)<=1e-9,
   nested:k.last===299||Math.abs(first-Math.round(first*30720)/30720)>1e-9,
   origin:quant(first),endExclusive:quant(last),duration:quant(last-first)};
 }
 return {source:digest(__filename),rawTool:digest(file),content:current,sourceWav:z.s.sha256,rate:sr,fd,
  boundarySamples:142.5*sr*fd,marker:228228,trials,legacy:legacy(z),
  scope:'One fixture, one 2997/100-fps host clock and 48 kHz. No parameter selection, no automatic product changes.',
  criterion:'All 8 original PCM windows required. Count exact origin errors without tolerances in integer samples. Compare end-exclusive and duration independently. Only a unique exact tie-free origin rule can be an experiment on this host.'};
}
function summary(trials,rows){
 const observed=Object.keys(rows);assert(observed.length>0);
 const models=Object.keys(quant(0)),counts={};
 for(const model of models)counts[model]={wrong:0,worst:0,wrongEnd:0,wrongDuration:0,wrongMarkerFrame:0,byKey:{}};
 for(const key of observed){
  const t=trials[key],r=rows[key];
  for(const model of models){
   const m=counts[model],error=t.origin[model]-r.at;
   m.wrong+=Number(error!==0);m.worst=Math.max(m.worst,Math.abs(error));
   m.wrongEnd+=Number(t.endExclusive[model]!==r.at+r.n);
   m.wrongDuration+=Number(t.duration[model]!==r.n);
   const marker=r.event?.local;
   const markerFrame=marker===undefined?null:Math.floor((marker+t.origin[model])/(sr*fd)+.5+1e-9);
   if(markerFrame!==null)m.wrongMarkerFrame+=Number(markerFrame!==142);
   m.byKey[key]={error,markerFrame};
  }
 }
 const complete=observed.length===Object.keys(trials).length;
 const matches=models.filter(k=>counts[k].wrong===0);
 return {observed,complete,counts,uniqueExact:complete&&matches.length===1?matches[0]:null};
}
function record(dir,name,data){
 const b=Buffer.from(JSON.stringify(data,null,2)+'\n');
 const f=name+'-'+sha(b).slice(0,8)+'.json';if(fs.existsSync(path.join(dir,f)))F.checked(dir,f,sha(b));else fs.writeFileSync(path.join(dir,f),b,{flag:'wx'});
 console.log(f,sha(b));
}
if(require.main===module){
 os.setPriority(0,10);
 const [arg,mode,extra]=process.argv.slice(2);assert(!extra&&['protocol','review','record'].includes(mode));
 const z=M.setup(arg),p=protocol(z),dir=z.d.out;
 if(mode==='protocol'){
  assert(!fs.existsSync(path.join(dir,'origin-mix-'+current)),'before any raw mix window only');
  record(dir,'mix-reference',p);
 }else{
  const data=M.review(z),score=summary(p.trials,data);
  console.log(JSON.stringify({complete:score.complete,matched:score.uniqueExact,models:score.counts}));
  if(mode==='record'){
   assert(score.complete);record(dir,'mix-score',{protocol:p,data,score});
  }
 }
}
module.exports={protocol,summary};