'use strict';
// Retrospective cursor benchmark. The selector receives only PCM-derived
// candidates and a cursor. Labels are compared only after all decisions.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const audio=require('../Dove/js/audio-analysis.js'),timing=require('../Dove/js/timing-plan.js');
const base=path.resolve(process.argv[2]),name=process.argv[3]||'choice-blind';
assert.match(name,/^[a-z0-9_-]+$/);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f),file=n=>path.join(base,n);
const dest=file(name+'.json');
assert(!fs.existsSync(dest));
const study=JSON.parse(read(file('choice-retrospective.json')));
const fps=30,fd=1/fps;
function view(source,h,a,b){
 assert(h.little&&h.format==='WAV'&&h.rate%fps===0);
 const stride=h.channels*h.bits/8,start=a*(h.rate/fps),end=Math.min(h.frames,b*(h.rate/fps)),n=(end-start)*stride;
 assert(start>=0&&end>start&&end-start<=h.rate*8);
 const bytes=Buffer.alloc(44+n+(n&1));
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
 bytes.writeUInt16LE(h.float?3:1,20);bytes.writeUInt16LE(h.channels,22);bytes.writeUInt32LE(h.rate,24);
 bytes.writeUInt32LE(h.rate*stride,28);bytes.writeUInt16LE(stride,32);bytes.writeUInt16LE(h.bits,34);
 bytes.write('data',36);bytes.writeUInt32LE(n,40);source.copy(bytes,44,h.start+start*stride,h.start+end*stride);
 return bytes;
}

const panel=read(path.join(__dirname,'../Dove/js/audio-ui.js'));
function offscreen(){
 const all=new Map();
 class Element{
  constructor(){this.attrs=new Map();this.hidden=false;this.clientWidth=260;}
  set id(k){all.set(k,this);}
  appendChild(){}
  setAttribute(k,v){this.attrs.set(k,v);}
  removeAttribute(k){this.attrs.delete(k);}
  getAttribute(k){return this.attrs.get(k);}
  addEventListener(){}
 }
 for(const k of ['beatBox','beatOffset','beatSummary','beatWave'])all.set(k,new Element());
 all.get('beatOffset').value='0';
 const state={projectKey:'study',session:'local',beat:true,compId:1,frame:0,frameDuration:fd,audioSource:'mix'};
 const w={document:{getElementById:id=>all.get(id),createElement:()=>new Element()},DoveStudioState:()=>state};
 vm.runInNewContext(panel.toString(),{window:w},{timeout:1500});
 return function order(f,ctx,t){
  const api=w.DoveAudioUI;
  api.clear();state.frame=Math.round(ctx.cut/fd);
  const scope=api.snapshot({compId:1,projectKey:'study'},'mix');
  api.render({scope,features:f,timing:t,info:{sourceId:'mix',context:ctx,signature:'q',windowStart:f.timeOrigin,windowEnd:f.timeOrigin+f.duration}});
  return [1,2,3].map(i=>all.get('audioNear'+i)).filter(x=>!x.hidden).map(x=>Number(x.getAttribute('data-sample')));
 };
}
const rank=offscreen();
function decide(samples,h,head){
 const lastFrame=Math.ceil(h.frames*fps/h.rate),a=Math.max(0,head-120),b=Math.min(lastFrame,head+120);
 const ctx={firstFrame:0,lastFrame,cut:head*fd,frameDuration:fd,trimmedStart:a>0,trimmedEnd:b<lastFrame};
 const f=timing.forWindow(audio.analyze(view(samples,h,a,b),{frameDuration:fd,timeOrigin:a*fd}),ctx);
 function run(o){
  const opts={frames:12,lengthMode:'manual',offsetFrames:0,...o};
  try{return audio.plan(ctx,timing.eligible(f,opts),opts);}
  catch(e){if(e.code!=='TIMING_CONFLICT')throw e;return {synced:false,warning:'TIMING_CONFLICT'};}
 }
 function pack(t){
  return t.synced?{status:'selected',actual:Math.round(t.peak/fd),sample:t.sample,seconds:t.sampleTime,confidence:t.confidence}:
   {status:t.warning};
 }
 const nearest=run({rule:'nearest'}),strongest=run({rule:'strongest'});
 const picks=rank(f,ctx,nearest);
 const shortList=picks.map(sample=>pack(run({lockedSample:sample})));
 return {head,nearest:pack(nearest),strongest:pack(strongest),shortList};
}
const rows=[],filter=(result,mark)=>result?.status==='selected'&&result.actual===mark;
const started=performance.now();
for(const c of study.cases){
 const location=c.kind==='BRID'||c.kind==='GuitarSet'?'weak-v1/inputs':'public-evaluation';
 const data=read(file(location+'/'+c.name+'.wav'));assert.equal(hash(data),c.sha.toLowerCase());
 const h=audio.header(data,true);
 const index=new Map();
 for(const point of new Set(c.rows.map(v=>v.head)))index.set(point,decide(data,h,point));
 for(const truth of c.rows){
  const out=index.get(truth.head);
  assert.equal(filter(out.nearest,truth.label),!!truth.automatic.match);
  assert.equal(filter(out.strongest,truth.label),!!truth.strong.match);
  assert.equal(out.shortList.length,Math.min(3,truth.available));
  for(const choice of truth.choices){
   if(choice.rank<=3)assert.equal(out.shortList[choice.rank-1].sample,choice.sample);
  }
  const first=out.shortList[0]||{status:'NO_CANDIDATE'};
  rows.push({group:c.kind,name:c.name,labelSeconds:truth.seconds,expected:truth.label,shift:truth.shift,
   matchedNearest:filter(out.nearest,truth.label),matchedStrongest:filter(out.strongest,truth.label),
   matchedFirst:filter(first,truth.label),matchedFirstThree:out.shortList.some(v=>filter(v,truth.label)),...out});
 }
 console.log(c.kind,c.name,c.rows.length);
}
const score=group=>{
 const count=fn=>group.filter(fn).length;
 return {n:group.length,nearest:count(r=>r.matchedNearest),strongest:count(r=>r.matchedStrongest),first:count(r=>r.matchedFirst),
  firstMissing:count(r=>r.shortList[0]?.status!=='selected'),firstWrong:count(r=>!r.matchedFirst&&r.shortList[0]?.status==='selected'),
  firstHelped:count(r=>r.matchedFirst&&!r.matchedNearest),firstHurt:count(r=>!r.matchedFirst&&r.matchedNearest),
  nearestMissing:count(r=>r.nearest.status!=='selected'),nearestWrong:count(r=>!r.matchedNearest&&r.nearest.status==='selected'),
  anyOfThreeKnownLabel:count(r=>r.matchedFirstThree)};
};
const summary={all:score(rows)};
for(const kind of [...new Set(rows.map(r=>r.group))]){
 summary[kind]=Object.fromEntries([-2,0,2].map(shift=>[String(shift),score(rows.filter(r=>r.group===kind&&r.shift===shift))]));
}
const report={protocol:'Observed-data diagnostic. Fixed selector sees no label, uses actual UI candidate rank, 30fps and 12-frame manual planning. The cursor positions come from the published time marks with prescribed shifts.',node:process.version,script:hash(read(__filename)),ui:hash(panel),input:hash(read(file('choice-retrospective.json'))),
 elapsed:performance.now()-started,summary,rows};
fs.writeFileSync(dest,JSON.stringify(report)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary.all));
