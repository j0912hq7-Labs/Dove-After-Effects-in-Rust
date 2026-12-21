'use strict';
// Read-only validation of component files and evidence. Does not contact AE,
// create outputs, install an extension or change any third-party recording.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const live=path.resolve(__dirname,'../..'),proof=path.resolve(process.argv[2]);
const clockFile='audio-manifest-clock.json';
const upgraded=fs.existsSync(path.join(proof,clockFile));
const guardFile='audio-manifest-guard.json',guarded=fs.existsSync(path.join(proof,guardFile));
const clockSource=guarded?path.join(proof,'night/guard-v2/clock-baseline'):live;
// Preserve the complete ABI 10004 replay against its own original binaries.
// The new branch is always checked against the current source tree below.
const project=upgraded?path.join(proof,'experiments/quant-v1/v2/baseline/rust-next'):live;
const json=(s)=>JSON.parse(fs.readFileSync(s,'utf8').replace(/^\ufeff/,''));
function asset(root,name){
 assert.ok(typeof name==='string'&&!name.includes('\\')&&!name.includes(':')&&!path.isAbsolute(name));
 const parts=name.split('/');
 let file=root;
 for(const part of parts){
  assert.ok(part&&part!=='.'&&part!=='..');
  file=path.join(file,part);
  assert(!fs.lstatSync(file).isSymbolicLink(),file);
 }
 assert(fs.lstatSync(file).isFile(),file);
 return file;
}
function hash(file){
 const h=crypto.createHash('sha256'),buf=Buffer.allocUnsafe(262144),fd=fs.openSync(file,'r');
 try{
  for(let n;(n=fs.readSync(fd,buf,0,buf.length,null));)h.update(buf.subarray(0,n));
  return h.digest('hex').toUpperCase();
 }finally{fs.closeSync(fd);}
}
function entries(root,files){
 const seen=new Set();
 for(const item of files){
  assert(!seen.has(item.path));seen.add(item.path);
  const f=asset(root,item.path);
  assert.equal(fs.statSync(f).size,item.bytes,f);
  assert.equal(hash(f),item.sha256.toUpperCase(),f);
 }
 return seen.size;
}
const near=fs.existsSync(path.join(proof,'audio-manifest-near.json'));
const m=json(asset(proof,near?'audio-manifest-near.json':'audio-manifest.json'));
assert.equal(m.schema,'audio-proof-v1');
assert.equal(m.productAbi,10004);
const code=entries(project,m.files),evidence=entries(proof,m.evidence);
const pre=asset(proof,'holdout-before-labels.json');
assert.equal(hash(pre),m.holdoutProtocol);
const before=json(pre);
assert.equal(m.holdout.length,before.files.length);
const changes=[];
for(const old of before.files){
 const file=old.name.endsWith('.zip')?asset(proof,old.name):asset(project,m.files.find(v=>v.name===old.name).path);
 const match=m.holdout.find(v=>v.name===old.name);
 const digest=hash(file);
 assert.equal(old.sha256,match.previous);
 assert.equal(digest,match.current);
 assert.equal(digest===old.sha256,match.equal);
 if(!match.equal)changes.push(old.name);
}
assert.deepEqual(changes.sort(),['audio-runner.js','audio-worker.js']);
assert.deepEqual(m.postProtocolChanges,changes);
const wasm=hash(asset(project,'Dove/wasm/audio.wasm'));
const normal=key=>{
 const x=json(asset(proof,key));
 assert.equal(x.wasm,wasm);assert.equal(x.protocol,m.holdoutProtocol);
 delete x.node;
 for(const row of x.cases)delete row.ms;
 return x;
};
const first=normal('public-results.json');
for(const item of ['public-node22.json','public-verified.json'])assert.deepEqual(normal(item),first);
assert.equal(json(asset(proof,'score4.json')).sha256.toUpperCase(),wasm);
let originals=0;
for(const sub of ['public-evaluation','weak-v1']){
 const raw=json(asset(proof,sub+'/assets.json')).files;
 const folder=sub==='weak-v1'?'weak-v1/inputs/':sub+'/';
 for(const [name,v] of Object.entries(raw)){
  const file=asset(proof,folder+name);
  assert.equal(hash(file),v.sha256.toUpperCase(),file);originals++;
 }
}
const locked=hash(asset(proof,'weak-v1/lock.json'));
const tags=['summary','matches','samples'];
for(const part of tags){
 const report=json(asset(proof,'weak-v1/held-out-'+part+'.json'));
 assert.equal(report.stamp.protocol.toUpperCase(),locked);
 assert.equal(report.stamp.assets.toUpperCase(),hash(asset(proof,'weak-v1/assets.json')));
 assert.ok(report.stamp.sameBinary);
}
let current;
if(near){
 const digest=(root,name)=>hash(asset(root,name)).toLowerCase();
 const paper=file=>json(asset(proof,file+'.json'));
 const ui=digest(project,'Dove/js/audio-ui.js');
 const layout=paper('near-third-checks');
 const cursor=paper('cursor-fixed'),score=paper('cursor-fixed-score');
 const point=paper('choice-blind-final'),music=paper('choice-ui-near-final');
 const ae=paper('windows-ae501-v2'),index=paper('audio-contract');
 assert.equal(hash(asset(proof,'audio-manifest.json')),m.prior);
 for(const target of [cursor.ui,layout.ui,music.uiSha,point.ui,index.ui])assert.equal(target,ui);
 assert.equal(index.wasm,wasm.toLowerCase());
 assert.equal(layout.css,digest(project,'Dove/css/audio-near.css'));
 assert.equal(cursor.script,digest(project,'qa/audio-cursor.cjs'));
 assert.equal(score.script,digest(project,'qa/audio-cursor-score.cjs'));
 assert.equal(score.trace,digest(proof,'cursor-fixed.json'));
 assert.equal(point.script,digest(project,'qa/audio-point.cjs'));
 assert.equal(music.testSha,digest(project,'qa/audio-near-music.cjs'));
 assert.equal(index.script,digest(project,'qa/audio-contract.cjs'));
 for(const v of [point.input,score.labels,music.inputSha])assert.equal(v,digest(proof,'choice-retrospective.json'));
 assert.equal(paper('choice-retrospective').scriptSha,digest(project,'qa/audio-choice.cjs'));
 assert.equal(index.list.length,44);
 for(const [key,value] of Object.entries(index.sources)){
  const actual=key==='../studio/audio-layout.json'?digest(path.dirname(proof),'studio/audio-layout.json'):digest(proof,key);
  assert.equal(value,actual,key);
 }
 assert.deepEqual(layout.failed,[]);
 assert.equal(music.cases,21);assert.equal(music.auditions,84);
 assert.equal(score.rows.length,cursor.n);assert.equal(cursor.n,3175);assert.equal(point.rows.length,7230);
 assert.equal(ae.summary.version,'71519ccc');assert.equal(ae.summary.covered,14);
 assert(ae.runs.every(x=>x.target===x.measured&&x.measured===x.stored));
 current={ae:ae.summary.version,visualPeaks:ae.summary.covered,cursor:cursor.n,adjacent:point.rows.length,
  mutedAuditions:music.auditions,contract:index.counts};
}
const historical={code,evidence,originals,changes,wasm,current,publicReplay:'3/3 identical excluding wall time and Node version',study:locked};
if(!upgraded)console.log(JSON.stringify(historical));
else{
 const latest=json(asset(proof,clockFile));
 assert.equal(latest.schema,'audio-clock-proof-v1');assert.equal(latest.productAbi,10005);
 assert.equal(latest.previous,hash(asset(proof,'audio-manifest-near.json')));
 const currentCode=entries(clockSource,latest.files),currentEvidence=entries(proof,latest.evidence);
 const mod=asset(live,'Dove/wasm/audio.wasm');
 const wasm=hash(mod),api=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(mod)),{}).exports;
 assert.equal(api.audio_abi(),latest.productAbi);
 const q='experiments/quant-v1/v2/';
 const expected=json(asset(proof,q+'quantize-sha256.json'));
 for(const [key,value] of Object.entries(expected)){
  if(key==='patch'){assert.equal(value.toUpperCase(),hash(asset(proof,q+'quantize.diff')));continue;}
  assert.equal(hash(asset(project,key)),value.before.toUpperCase());
  assert.equal(hash(asset(clockSource,key)),value.after.toUpperCase());
 }
 const clock=json(asset(proof,q+'oracle.json'));
 assert(clock.totals.oldErrors>0&&clock.totals.tests>45000000);
 assert.equal(clock.totals.newErrors,0);assert.equal(clock.totals.otherChanges,0);
 const precision=json(asset(proof,q+'host-precision.json')).records;
 assert(precision.length&&precision.every(x=>!x.trialMiss&&!x.nonTieChanges));
 for(const v of [22,26]){
   const log=fs.readFileSync(asset(proof,q+'product-suite-node'+v+'.log'),'utf8');
   assert.match(log,/# pass 99\b/);assert.match(log,/# fail 0\b/);
 }
 const experiments={};
 for(const id of ['phase-v1','assist-v2']){
  const dir='experiments/'+id+'/';
  const stamp=json(asset(proof,dir+'seal.json'));
  for(const [name,h] of Object.entries(stamp.local))assert.equal(hash(asset(proof,dir+name)),h.toUpperCase());
  const marker=hash(asset(proof,dir+'predictions.json'));
  const outcomes=json(asset(proof,dir+'results.json'));
  assert.equal(marker,outcomes.predictions.toUpperCase());
  assert.equal(outcomes.labels.toUpperCase(),hash(asset(proof,dir+'labels.json')));
  assert.equal(outcomes.seal.toUpperCase(),hash(asset(proof,dir+'seal.json')));
  for(const source of ['assets','labels'])for(const entry of Object.values(json(asset(proof,dir+source+'.json')))){
    assert.equal(hash(asset(proof,dir+entry.local)),entry.sha256.toUpperCase());
  }
  assert.equal(outcomes.pass,id==='assist-v2');
  experiments[id]={heldoutABI:10004,predictions:marker,passed:outcomes.pass,shipped:false};
 }
 let guard;
 if(guarded){
  const g=json(asset(proof,guardFile)),folder='night/guard-v2/';
  assert.equal(g.schema,'audio-guard-proof-v1');
  assert.equal(g.previous,hash(asset(proof,clockFile)));
  const get=n=>json(asset(proof,folder+n+'.json'));
  const e=entries(proof,g.evidence),c=entries(live,g.files);
  const previous=get('clock-ae501-prior'),now=get('clock-ae501-027029e8');
  assert.deepEqual([previous.content,previous.completed,previous.observedOnly,previous.clockMisses.length],['1684170f',9,3,3]);
  assert.deepEqual([now.content,now.completed,now.pairedPNGs,now.clockMisses.length],[g.panelContent,12,120,0]);
  for(const x of now.rows){
   assert.ok(x.candidate===x.expected&&x.measured===x.expected&&x.actual===x.expected&&x.margin>0);
  }
  const hooks=get('guards-host');
  assert.equal(hooks.version,g.panelContent);assert.equal(hooks.results.length,3);
  for(const x of hooks.results)assert.equal(x.before,x.after);
  assert.ok(hooks.results[2].result.restored);
  for(const [file,row]of Object.entries(hooks.code)){
   assert.equal(row.installed,row.local);
   // Shared panel and host may move forward. Check the precise integration
   // and keep the original host build's digests as historical evidence.
   if(file!=='js/panel.js'&&file!=='jsx/host.jsx')assert.equal(hash(asset(live,'Dove/'+file)),row.installed.toUpperCase());
  }
  const host=fs.readFileSync(asset(live,'Dove/jsx/host.jsx'),'utf8');
  const panel=fs.readFileSync(asset(live,'Dove/js/panel.js'),'utf8');
  for(const entry of ['audio.observe(c,req,audioInfo','audio.consume(c,req','audio.verifyAudio(c,req,job.audioWitness'])assert.ok(host.includes(entry));
  for(const entry of ['req.audioProof','audioOwner','audioRequestId','e.lockedAudio'])assert.ok(panel.includes(entry));
  const mix=get('aiff'),scan=get('window'),longFile=get('limits-v5');
  assert.equal(mix.postFixFrameErrors,0);assert.equal(mix.maxAbsolutePostDriftSamples,0);assert.ok(mix.preFixFrameErrors>0);
  assert.ok(scan.actual.allAnchors&&scan.actual.scan.offByFrame.length===0);
  assert.equal(scan.synthetic.expected,216);assert.equal(scan.synthetic.frameErrors+scan.synthetic.missing+scan.synthetic.extra+scan.synthetic.duplicate,0);
  assert.ok(longFile.ok&&longFile.scratchRemoved);
  const suite=fs.readFileSync(asset(proof,folder+'final-suite-22.log'),'utf8');
  assert.match(suite,/# pass 47\b/);assert.match(suite,/# fail 0\b/);
  guard={code:c,evidence:e,originalClockSources:currentCode,exactFrameCases:now.completed,firstSampleClock:'ae-pcm-ceil-v1',
    measuredBuild:g.panelContent,sourceScope:'Audio component and host hooks only; full build identity is separately archived.'};
 }
 console.log(JSON.stringify({productAbi:10005,wasm,currentCode,currentEvidence,clock:clock.totals,experiments,historical,guard}));
}
