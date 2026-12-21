'use strict';
// Check actual plate and ruler values at 5 rows. Keep floats above white.
// Only the cross-depth comparison uses the 16-bit ceiling.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const [ver]=process.argv.slice(2);a.match(ver,/^[0-9a-f]{8}$/);
const qa=process.env.DOVE_LAB, read=file=>fs.readFileSync(file,'utf8'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const root=p.join(qa,'ae501/pending/cadence/',ver),getQ=v=>JSON.parse(read(p.join(root,'ld'+v,'review-colour-v2.json'))),r16=getQ(16),r32=getQ(32);
const stats=r=>r.sets.flatMap(s=>s.shots.flatMap(f=>f.frames));
let sixteen=stats(r16),thirtytwo=stats(r32),solids=[],raw=[],diff=[],sdr=[],high=[],edge=[],alph=0;
for(let i=0;i<sixteen.length;i++){
 let a=sixteen[i],b=thirtytwo[i];if(a.x!==b.x||b.gain!==10||a.gain!==1)throw Error('bad');
 for(let j=0;j<5;j++){
 let v=a.samples[j],s=b.samples[j];
 for(let k=0;k<3;k++){
 sdr.push(Math.abs(Math.min(1,s.colors[k])-v.colors[k]),Math.abs(Math.min(1,s.centre[k])-v.centre[k]));
 high.push(s.centre[k]);
 diff.push(Math.abs(s.colors[k]-v.colors[k]),Math.abs(s.centre[k]-v.centre[k]));
 if(i%5===0||i%5===4){raw.push(s.raw[k]/[.105,.16,.23][k]);solids.push(Math.abs(s.colors[k]-[.105,.16,.23][k]),Math.abs(s.centre[k]-[.8,.85,.9][k]));}
 } edge.push(Math.abs(a.edge[j]-b.edge[j]));
 }
 alph+=a.alphaErrors+b.alphaErrors;
}

const report={ver,inputs:[16,32].map(v=>hash(read(p.join(root,'ld'+v,'review-colour-v2.json')))),n:thirtytwo.length,
 alpha:alph,ratio:[Math.min(...raw),Math.max(...raw)],peak:Math.max(...high),
 hdrDelta:Math.max(...diff),sdrDelta:Math.max(...sdr),pixels:diff.length/3,maxEdge:Math.max(...edge),
 maxNeutral:Math.max(...solids),minPeakDifference:Math.min(...r32.sets.flatMap(v=>v.shots.map(s=>s.delta)))};
a.equal(report.n,45);a.equal(alph,0);a.equal(r32.flags.length+r16.flags.length,0);
a(report.peak>1&&report.sdrDelta<.002&&report.maxNeutral<.002&&report.maxEdge<=1);
console.log(report);fs.writeFileSync(p.join(root,'cross-colour-v2.json'),JSON.stringify(report,null,1),{flag:'wx'});
