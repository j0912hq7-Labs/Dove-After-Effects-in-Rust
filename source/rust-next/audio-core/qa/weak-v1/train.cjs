'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {wave}=require('../common.cjs');
const {analyze,sets,score,summarize,save}=require('./study.cjs');
const train=[],details=[],negatives=[];
const base=path.resolve(process.argv[2]);
let seed=0x76d59f4e;
function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
function synth(rate,index,kind){
 const duration=8,channel=index%2?2:1,out=wave(rate,duration,[],channel);
 const bed=new Float32Array(duration*rate),events=[];
 const pi=2*Math.PI;
 const tone=87+index*11;
 for(let i=0;i<bed.length;i++){
  const t=i/rate;
  if(kind!=='silent'){
   bed[i]=.12*Math.sin(t*tone*pi)+.08*Math.sin(t*tone*1.25*pi)+.033*Math.sin(t*tone*1.49*pi);
   bed[i]+=(rand()-.5)*(index%3===1?.002:.0005);
  }
 }
 if(kind==='music'){
  const period=.375+.006*index;
  for(let i=0;i<15;i++){
   const syncopated=index%3===0&&i%3===2?.18*period:0;
   const at=Math.round((.22+i*period+syncopated+.002*(rand()-.5))*rate);
   const gain=i%4===0?.52:i%2===1?.012+.022*rand():.08;
   if(at>=bed.length)break;
   events.push(at/rate);
   for(let j=0;j<Math.min(bed.length-at,.18*rate);j++){
    const t=j/rate;
    const clang=Math.cos(pi*t*(731+index*67))*.45+(rand()-.5)*.85;
    const m=(index%4===0?Math.min(1,t/.006):1)*gain;
    bed[at+j]+=m*clang*Math.exp(-t*55);
   }
  }
 }
 for(let i=0;i<bed.length;i++){
  const q=Math.round(Math.min(1,Math.max(-1,bed[i]))*32760);
  out.writeInt16LE(q,44+i*channel*2);
  if(channel===2)out.writeInt16LE(-q,46+i*channel*2);
 }
 return [out,events];
}
for(let i=0;i<24;i++){
 const [bytes,ref]=synth([24000,44100,48000][i%3],i,'music');
 const f=analyze(bytes);
 const entry=score('synth-'+i,f,ref);train.push(entry);
 const stats=summarize([entry]);
 details.push({id:entry.name,windows:f.windows,extra:f.extra.length,costUs:f.cost,
  raw:stats.release,optional:stats.optional,supported:stats.supported,focused:stats.focused});
}
for(const kind of ['steady','silent']){
 const [bytes]=synth(48000,17,kind),f=analyze(bytes),v=sets(f);
 if(kind==='silent')assert.equal(f.extra.length,0);
 negatives.push({kind,aboveGate:f.extra.filter(x=>x.score>=8).length,maximum:Math.max(0,...f.extra.map(x=>x.score)),raw:f.extra.length,events:Object.fromEntries(Object.keys(v).map(k=>[k,v[k].length]))});
}
const result={train:summarize(train),negatives,details};
console.log(JSON.stringify({train:result.train,negatives}));
save(base,process.argv[3]||'synthetic.json',result);
