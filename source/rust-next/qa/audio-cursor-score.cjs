'use strict';
// Read the labels only after audio-cursor.cjs has committed the full trace.
// Score nearest marked beat (SWD: bar) no farther than 200 ms away.
// Keep positions without that label out of accuracy denominators.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=path.resolve(process.argv[2]),id=process.argv[3]||'cursor-fixed';
assert.match(id,/^[a-z0-9_-]+$/);
const load=name=>fs.readFileSync(path.join(dir,name)),sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const trace=load(id+'.json'),results=JSON.parse(trace);
assert.equal(sha(fs.readFileSync(path.join(__dirname,'audio-cursor.cjs'))),results.script);
assert.equal(sha(fs.readFileSync(path.join(__dirname,'../Dove/js/audio-ui.js'))),results.ui);
const annotations=load('choice-retrospective.json'),ref=JSON.parse(annotations);
const fps=ref.fps;
assert.equal(fps,30);assert.equal(ref.cases.length,51);assert.equal(results.cases.length,51);
assert.equal(new Set(results.cases.map(c=>c.name)).size,51);
const none={status:'NO_CANDIDATE'};
const rows=[];
for(const item of results.cases){
 const row=ref.cases.find(x=>x.name===item.name);
 assert.equal(row.sha.toLowerCase(),item.sha);assert.equal(row.rate,item.rate);
 const times=row.rows.filter(x=>x.shift===0).map(x=>x.seconds).sort((a,b)=>a-b);
 assert.equal(times.length*3,row.rows.length);
 assert.equal(item.rows.length,Math.ceil(item.total/17));
 for(const [i,v] of item.rows.entries()){
  assert.equal(v.head,i*17);
  const gap=t=>Math.abs(t-v.head/fps);
  const label=times.reduce((a,t)=>gap(t)<gap(a)?t:a);
  const expected=Math.round(label/(1/fps));
  const eligible=gap(label)<=.2+1e-9;
  const acoustic=x=>x.status==='selected'&&Math.abs(x.seconds-label)<=.05+1e-9;
  const exact=x=>acoustic(x)&&x.actual===expected;
  const first=v.shortList[0]||none;
  rows.push({name:item.name,group:row.kind,...v,eligible,label,expected,
   nearest: v.nearest,matchedNearest:exact(v.nearest),matchedFirst:exact(first),matchedStrongest:exact(v.strongest),
   matchedThree:v.shortList.some(exact),acousticNearest:acoustic(v.nearest),acousticFirst:acoustic(first),
   acousticThree:v.shortList.some(acoustic)});
 }
}
assert.equal(rows.length,results.n);
function summarize(set){
 const marked=set.filter(r=>r.eligible),off=set.filter(r=>!r.eligible);
 const n=fn=>marked.filter(fn).length;
 const outside=x=>off.filter(x).length;
 return {total:set.length,eligible:marked.length,other:off.length,
  otherAutoSelected:outside(r=>r.nearest.status==='selected'),
  otherFirstSelected:outside(r=>r.shortList[0]?.status==='selected'),
  nearest:n(r=>r.matchedNearest),strongest:n(r=>r.matchedStrongest),first:n(r=>r.matchedFirst),
  missedNearest:n(r=>r.nearest.status!=='selected'),missedFirst:n(r=>r.shortList[0]?.status!=='selected'),
  wrongNearest:n(r=>!r.matchedNearest&&r.nearest.status==='selected'),
  wrongFirst:n(r=>!r.matchedFirst&&r.shortList[0]?.status==='selected'),
  firstHelped:n(r=>r.matchedFirst&&!r.matchedNearest),firstHurt:n(r=>r.matchedNearest&&!r.matchedFirst),
  anyThreeKnownLabel:n(r=>r.matchedThree),acousticNearest:n(r=>r.acousticNearest),acousticFirst:n(r=>r.acousticFirst),
  acousticThree:n(r=>r.acousticThree),empty:n(r=>!r.shortList.length),
  timingConflict:n(r=>r.nearest.status==='TIMING_CONFLICT')};
}
const summary={all:summarize(rows)};
for(const kind of new Set(rows.map(v=>v.group)))summary[kind]=summarize(rows.filter(r=>r.group===kind));
for(const v of Object.values(summary)){
 assert.equal(v.nearest+v.wrongNearest+v.missedNearest,v.eligible);
 assert.equal(v.first+v.wrongFirst+v.missedFirst,v.eligible);
 assert.equal(v.nearest+v.firstHelped-v.firstHurt,v.first);
}
const eligible=rows.filter(r=>r.eligible);
const failures={
 firstHurt:eligible.find(r=>r.matchedNearest&&!r.matchedFirst),
 firstHelped:eligible.find(r=>!r.matchedNearest&&r.matchedFirst),
 weakHelped:eligible.find(r=>!r.matchedNearest&&r.matchedFirst&&r.shortList[0].confidence<.6),
 timingConflict:eligible.find(r=>r.nearest.status==='TIMING_CONFLICT'),
 empty:eligible.find(r=>!r.shortList.length),
 noAcoustic:eligible.find(r=>!r.acousticThree&&r.shortList.length===3&&r.shortList.every(x=>x.status==='selected')),
 third:eligible.find(r=>r.matchedThree&&r.shortList[2]?.actual===r.expected),
 wrongByOne:eligible.find(r=>r.acousticNearest&&!r.matchedNearest&&Math.abs(r.nearest.actual-r.expected)===1)
};
const out={protocol:'Evaluate the nearest marked beat (bar for SWD) within 200 ms only. Physical match is <=50 ms, exact also requires the same 30fps frame. Other positions need not be true negatives. Never tune to these diagnostic splits.',
 script:sha(fs.readFileSync(__filename)),trace:sha(trace),labels:sha(annotations),summary,failures,rows};
fs.writeFileSync(path.join(dir,id+'-score.json'),JSON.stringify(out)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary));