'use strict';
// Frozen evidence only. This module never loads the command runner, opens an
// AEP, contacts the panel, submits a request or removes a quarantine record.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {createHash}=require('node:crypto'),{out}=require('../inventory/legacy-data.cjs');
const run=path.dirname(out),fx=path.join(run,'host/exit-fx2'),log=path.join(run,'ae501/sessions/ecb82ae2/interactive17');
const sha=s=>createHash('sha256').update(s).digest('hex');
function read(dir,n){
 const file=path.resolve(dir,n);A.ok(file.startsWith(dir+path.sep)&&!file.toLowerCase().endsWith('.aep'));
 const st=fs.lstatSync(file);A.ok(!st.isSymbolicLink()&&st.isFile()&&st.size<6*1024*1024);
 return fs.readFileSync(file);
}
const text=(dir,n)=>read(dir,n).toString('utf8').replace(/^\uFEFF/,'');
const get=n=>JSON.parse(text(fx,n));
function auditChain(events,expected){
 A.equal(events.length,10);A.equal(expected.length,5);
 const names=['create','check','prepare','waitShot','build'],rows=[],seen=new Set();
 for(let j=0;j<names.length;j++){
  const start=events[j*2],finish=events[j*2+1],op=names[j];
  A.ok(!seen.has(start.token));seen.add(start.token);
  A.equal(start.type,'start');A.equal(start.op,op);A.equal(start.detail.record,'0000'+(j+1)+'-'+op);
  A.equal(start.token,finish.token);A.equal(finish.type,j===4?'unknown':'ack');
  if(j<4)A.equal(finish.ok,true);
  A.equal(start.detail.request,sha(JSON.stringify(expected[j])));
  if(j>0)A.ok(Date.parse(events[j*2-1].at)<=Date.parse(start.at));
  A.ok(Date.parse(start.at)<=Date.parse(finish.at));
  rows.push({op,at:start.at,until:finish.at,status:finish.type,sha:start.detail.request});
 }
 return rows;
}
function report(){
 const manifest=get('sha.json'),digest=sha(read(fx,'sha.json'));
 A.equal(digest,'2079e002fb16f134317c0998fcf1d2d7d4f40b5f59238c7559600f803250cfcd');
 let checked=0;
 for(const [n,v] of Object.entries(manifest)){
  if(n==='chart.aep')continue;
  A.equal(sha(read(fx,n)),v,n);checked++;
 }
 const first=get('00001-create.json'),second=get('00002-check.json'),prep=get('00003-prepare.json'),wait=get('00004-waitShot.json');
 const s=get('interrupted-1797727245398.json'),conf=get('cep-stage.json'),plan=get('plan.json'),p=prep.req,t=prep.data.data;
 const job=t.job,shot=wait.data.shot,request={compId:p.compId,expect:{projectKey:p.expect.projectKey},job:job.id,
  params:p.params,preset:p.preset,adapter:p.adapter,rustShot:shot,depth:false,data:wait.data.analysis||undefined};
 const events=text(fx,'receipts.jsonl').trim().split(/\r?\n/).map(x=>JSON.parse(x));
 const rows=auditChain(events,[first.request,second.request,p,{...t,gradientAnalysis:false},request]);
 A.deepEqual(s.hold,{...events[8],reason:events[9].reason});A.equal(s.error,s.hold.reason);
 A.equal(s.restored,false);A.equal(s.frames,0);A.deepEqual(s.items,[]);A.equal(s.tickets.length,1);
 A.equal(s.tickets[0].action,'prepare');A.equal(s.epoch,p.expect.projectKey);A.equal(s.epoch,s.hold.detail.epoch);
 A.equal(s.label,'fx2');A.equal(s.content,'ecb82ae2');A.equal(s.content,conf.content);A.equal(s.content,plan.content);
 A.deepEqual(plan.plan,s.plan);A.equal(plan.plan.group,'finish-direct');
 A.equal(job.first,17);A.equal(job.last,18);A.equal(job.stills,true);A.equal(job.rawSequence,false);
 A.deepEqual(job.size,[640,360]);A.equal(job.reference.bpc,8);A.equal(shot.job,job.id);A.equal(shot.a,t.aId);A.equal(shot.b,t.bId);
 A.equal(wait.data.written,2);A.equal(wait.data.analysis,null);
 A.equal(p.preset.id,'gradientwipe');A.equal(p.adapter,p.preset.id);A.equal(p.params.rgb,0);A.equal(p.params.lensCA,0);
 A.deepEqual(Object.keys(p.params).filter(k=>/^_?finish/.test(k)),[]);
 A.ok(!fs.readdirSync(fx).some(n=>n.startsWith('00005-')));
 const anchors={
  'legacy-chart-finish':plan.sources['legacy-chart-finish'],
  'jsx/finish51.jsx':conf.installed['jsx/finish51.jsx'],
  'jsx/native-style32.jsx':conf.installed['jsx/native-style32.jsx'],
  'jsx/adapter33.jsx':conf.installed['jsx/adapter33.jsx']
 };
 const review=get('quarantine/review.json'),closed=get('quarantine/closed.json');
 A.equal(sha(read(fx,'quarantine/review.json')),'809642046d0dc9f74e84b2f2377d2938249f915f061b5a61fce135fb2973d388');
 A.equal(review.quarantined,s.label);A.equal(review.replay,false);A.equal(review.outcome,'unknown');
 A.equal(review.entry.action,'build');A.equal(review.entry.session,s.session);A.equal(review.entry.expected[3],s.content);
 A.equal(review.entry.expected[5],s.epoch);A.equal(review.entry.expected[12],18);
 A.equal(review.status.end.state,'sessionChanged');A.equal(review.status.end.unknown,true);A.notEqual(review.status.end.session,s.session);
 A.deepEqual(closed,{pending:[],outcome:'unknown',quarantined:'fx2'});
 for(const n of ['owner.json','cold02hold.json','cold02Flags.json','cold02Outcome.json'])
  A.deepEqual(read(log,n),read(fx,'quarantine/'+n));
 A.deepEqual(get('quarantine/cold02hold.json'),[review.entry]);
 const owner=get('owner.json'),after=get('quarantine/owner.json');
 A.notEqual(owner.id,after.id);A.equal(after.restart,'cold02');A.equal(after.content,s.content);
 const nativeSha=sha(read(log,'native.jsonl'));A.equal(nativeSha,'98a43a3b6a8a3de3ef1919238722954fbfe076ad8b305e5fc65b577178fd6ffa');
 const native=text(log,'native.jsonl').trim().split(/\r?\n/).filter(q=>/2026-12-20T00:(3[7-9]|4[0-5])/.test(q)).map(q=>JSON.parse(q));
 const before=native.find(z=>z.at==='2026-12-20T00:37:09.755Z'),timeout=native.find(z=>z.at==='2026-12-20T00:40:45.400Z');
 const resumed=native.find(z=>z.at==='2026-12-20T00:45:12.315Z');
 A.equal(before.op,'host-read');A.equal(timeout.op,'exception');A.equal(timeout.data,s.error);
 for(const z of [before,resumed]){A.equal(z.data.comp,2);A.equal(z.data.layers,47);A.equal(z.data.content,s.content);}
 const renderer=text(fx,'CEPHtmlEngine12-AEFT-27.0-com.local.dove.rust.panel-renderer.log');
 A.match(renderer,/2026-12-20 09:38:35:555 : ERROR Error getting system path/);
 A.match(renderer,/2026-12-20 09:38:35:555 : ERROR Error calling Heartbeat/);
 return {label:s.label,content:s.content,ae:s.ae,checked,digest,skipped:['chart.aep'],nativeSha,rows,anchors,
  preset:p.preset.id,rgbs:[p.params.rgb,p.params.lensCA],finishKeys:[],probeFrames:[job.first,job.last],frames:s.frames,
  pidBefore:owner.id,pidAfter:after.id,cepUtc:'2026-12-20T00:38:35.555Z',timeoutUtc:timeout.at,resumedUtc:resumed.at,
  restoredAtInterrupt:s.restored,sessionChanged:true,outcome:review.outcome,replay:review.replay};
}
if(require.main===module)console.log(JSON.stringify(report(),null,2));
module.exports={report,auditChain};
