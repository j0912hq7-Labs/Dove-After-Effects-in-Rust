'use strict';
// No host or browser access. Validate the three dedicated guard receipts and
// identify the exact code in the previously staged panel if still available.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sha}=require('./audio-clock-cases.cjs');
const dir=path.resolve(process.argv[2]),extension=process.argv[3],version=path.basename(dir);
const results=[],code={},caseId='v5-499-half';
function get(name){
 const f=path.join(dir,name),stat=fs.lstatSync(f);
 assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<16000000);
 const data=fs.readFileSync(f);
 return {data:JSON.parse(data.toString('utf8').replace(/^\uFEFF/,'')),sha256:sha(data)};
}
const layer=get(caseId+'-apply.receipt.json').data,proof=layer.after.live[0];
assert.equal(layer.content,version);
for(const phase of ['sentinel','stale','atomic']){
 const entry=kind=>get('guard-'+caseId+'-'+phase+'.'+kind+'.json');
 const intent=entry('intent'),reply=entry('reply'),receipt=entry('receipt');
 const x=intent.data,y=receipt.data;
 assert.deepEqual(x.item,y.item);assert.deepEqual(y.r,reply.data);
 assert.deepEqual([x.stage,x.item.content,x.item.composition,x.item.live,x.item.uid,x.item.project,x.item.session],
   [phase,version,layer.after.id,proof.id,proof.uid,layer.panel.project,layer.panel.session]);
 assert.equal(x.before.identity,y.after.identity);assert.equal(x.before.original,y.after.original);
 assert.deepEqual(x.item.timing,proof.timing);
 const a=y.r;
 if(phase==='atomic'){
  assert.equal(a.consume,'AUDIO_TARGET_CHANGED');assert.equal(a.verify,a.consume);
  assert.ok(a.restored&&!a.mutedAvailable&&a.before===a.after&&a.before!==a.muted);
  assert.deepEqual(a.cleanup,[]);
 }else{
  const code=phase==='sentinel'?'TARGET_MOVED':'AUDIO_TARGET_CHANGED';
  const trace=y.after.p.journal.at(-1);
  assert.ok(!a.ok&&!a.unknown&&a.code===code&&!a.unexpectedJob);
  assert.deepEqual([trace.action,trace.code],['prepare',code]);
  assert.notDeepEqual(x.before.p.journal,y.after.p.journal);
 }
 results.push({phase,content:version,comp:layer.after.id,project:layer.panel.project,result:y.r,
   before:x.before.identity,after:y.after.identity,source:x.before.original,files:{intent:intent.sha256,receipt:receipt.sha256,reply:reply.sha256}});
}
if(extension){
 for(const rel of ['jsx/audio.jsx','jsx/host.jsx','js/panel.js','js/generate.js','js/audio-ui.js','js/timing-plan.js','js/audio-worker.js','js/audio-runner.js','js/audio-analysis.js','wasm/audio.wasm']){
  const a=fs.readFileSync(path.join(extension,rel)),b=fs.readFileSync(path.join(__dirname,'..','Dove',rel));
  code[rel]={installed:sha(a),local:sha(b)};
  assert.equal(code[rel].installed,code[rel].local,rel);
 }
}
console.log(JSON.stringify({version,caseId,results,code},null,2));
