'use strict';
// Only the single designated AE operator may invoke this script on the staged copy.
// Order: status, sentinel, stale, atomic. Each step has a one-way ledger.
// No real prepare may pass the independent impossible-selection guard.
const C=require('./controls.cjs'),G=require('./audio-guard-fixture.cjs');
const {fs,id,cfg,path,out,assert,js,probe,main,ensure}=C;
const {make,cases,sha,build}=require('./audio-clock-cases.cjs');
const [op='status',caseId='v5-499-half',recover]=process.argv.slice(3);
const stages=['sentinel','stale','atomic'];
assert.ok(stages.concat(['status','recover']).includes(op));
assert.match(id,/^ae5\d\d$/);assert.match(caseId,/^v5-499-(minus|half|plus)$/);assert.match(cfg.content,/^[0-9a-f]{8}$/);
assert.equal(cfg.run,id);assert.equal(path.dirname(cfg.fixture),out);assert.equal(path.basename(cfg.fixture),'fixture.aep');
const spec=cases[caseId.slice(3)],dir=path.join(out,'pending','audio',cfg.content);
for(const folder of [out,path.join(out,'pending'),path.dirname(dir),dir]){
 const s=fs.lstatSync(folder);assert.ok(s.isDirectory()&&!s.isSymbolicLink());
}
const archive=path.join(cfg.officialProof||cfg.proof,'audio',cfg.content);
const stem='guard-'+caseId+'-',entry=(stage,kind)=>path.join(dir,stem+ensure(stage)+'.'+ensure(kind)+'.json');
function safe(p){
 const st=fs.lstatSync(p);assert.ok(st.isFile()&&st.nlink===1&&!st.isSymbolicLink()&&st.size<24*1024*1024,p);return fs.readFileSync(p);
}
function ledger(n){return JSON.parse(safe(n).toString('utf8').replace(/^\uFEFF/,''));}
function write(p,data){fs.writeFileSync(p,JSON.stringify(data,null,2)+'\n',{flag:'wx'});}
function receipt(stage){
 const r=ledger(path.join(dir,caseId+'-'+stage+'.receipt.json'));
 assert.equal(r.caseId,caseId);assert.equal(r.content,cfg.content);assert.equal(r.stage,stage);
 assert.deepEqual(r.temp.remaining,[]);return r;
}
const input=tag=>path.join(out,'audio-input-v5','v5-'+ensure(tag)+'.wav'),code=make(id,caseId,cfg.content,input);
const clocked=receipt('analyze'),applied=receipt('apply'),created=receipt('create'),f=applied.after,m=f.live[0];
const track=f.source.find(x=>x.name===code.name+'_'+spec.tag);
assert.ok(clocked.clockMeasurement?.pass&&clocked.after.id===created.after.id&&f.id===created.after.id&&f.id!==2);
assert.ok(f.live.length===1&&m.preset==='flash'&&m.active&&m.timing.synced&&m.timing.sample===spec.crop.local&&m.peakFrame===spec.hit);
assert.ok(track?.heard&&track.locked&&track.hasAudio&&!track.solo&&f.source.length===3&&f.origin===0);
assert.equal(f.activeComment,code.mark);assert.equal(f.name,code.name);
const measurement=ledger(path.join(dir,caseId+'-light.measurement.json'));
assert.deepEqual([measurement.target,measurement.measured,measurement.delta],[spec.hit,spec.hit,0]);
const positions=G.verifyOrder(fs.readFileSync(path.join(cfg.extension,'jsx','host.jsx'),'utf8'));
assert.ok(safe(input(spec.tag)).equals(build(spec.tag)));
const item={session:applied.panel.session,project:applied.panel.project,composition:f.id,source:track.source,track:track.id,trackName:track.name,
 pointer:spec.pointer,step:f.fd,timing:m.timing,content:cfg.content,layers:f.live.length+f.source.length,live:m.id,uid:m.uid,name:code.name,mark:code.mark};
function fileState(){
 const list=fs.readdirSync(dir);const pending=list.filter(n=>/^(?:guard-)?v5-.+\.intent\.json$/.test(n)&&!list.includes(n.replace('.intent.','.receipt.')));
 return {pending,stages:stages.map(s=>[s,...['intent','reply','receipt'].map(k=>fs.existsSync(entry(s,k)))])};
}
async function stable(){
 const p=await js('(()=>{const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details();return {project:s.projectKey,session:s.session,comp:s.compId,frame:s.frame,connected:p.connected,content:r.content,alive:r.alive,busy:!!(s.busy||s.editing||s.uncertain||s.locked||p.progress||DoveTransport.unsettled().length),journal:DoveTransport.journal().filter(x=>/^(prepare|audioInspect|build)$/.test(x.action)).slice(-8)};})()');
 assert.ok(p.connected&&p.alive&&!p.busy,'panel busy or uncertain');
 assert.deepEqual([p.project,p.session,p.comp,p.frame,p.content],[item.project,item.session,item.composition,item.pointer,item.content]);
 const q=await probe(code.read,{quiet:true});
 const original=sha(Buffer.from(JSON.stringify(q.original)));delete q.original;
 assert.equal(original,f.originalSha);
 for(const k of ['active','activeComment','activeName','name','id','fd','frame','origin','source','live','queue','originalTime','rendering'])assert.deepEqual(q[k],f[k],k);
 assert.ok(!q.rendering);return {p,identity:sha(Buffer.from(JSON.stringify(q))),original};
}
async function transport(action,payload){
 assert.ok(action==='audioInspect'||action==='prepare');
 if(action==='prepare')assert.equal(payload.expect.selection,G.blockedSelection);
 return js('(async()=>{const s=DoveStudioState();if(s.compId!=='+item.composition+'||s.frame!=='+item.pointer+
  '||s.projectKey!=='+JSON.stringify(item.project)+'||s.session!=='+JSON.stringify(item.session)+
  '||s.busy||s.editing||s.uncertain||s.locked||DoveTransport.unsettled().length)throw Error("fixture changed");'+
  'try{return {ok:true,data:await DoveTransport.request('+JSON.stringify(action)+','+JSON.stringify(payload)+')}}'+
  'catch(e){return {ok:false,code:e.code,message:e.message,unknown:!!(e.unknownOutcome||e.partialMutation||e.readPending)}}})()');
}
async function act(stage){
 if(stage==='atomic')return probe(G.atomicBody(code,item),{quiet:true});
 const first=await transport('audioInspect',G.inspection(item));assert.ok(first.ok&&first.data.audioTicket&&first.data.available);
 if(stage==='stale'){
  const next=await transport('audioInspect',G.inspection(item,item.track));
  assert.ok(next.ok&&next.data.available&&next.data.audioTicket!==first.data.audioTicket&&next.data.sourceId===item.track);
 }
 await stable();
 const r=await transport('prepare',G.preparePayload(item,first.data));
 return {phase:stage,ok:r.ok,code:r.code,message:r.message,unknown:r.unknown,unexpectedJob:r.data?.data?.job?.id||null};
}
function verified(stage,r){
 assert.equal(r.phase,stage);
 if(stage==='atomic'){
  assert.equal(r.consume,'AUDIO_TARGET_CHANGED');assert.equal(r.verify,'AUDIO_TARGET_CHANGED');
  assert.ok(!r.mutedAvailable&&r.before===r.after&&r.before!==r.muted&&r.restored);assert.deepEqual(r.cleanup,[]);
 }else{
  assert.equal(r.ok,false);assert.equal(r.unknown,false);assert.equal(r.unexpectedJob,null);
  assert.equal(r.code,stage==='sentinel'?'TARGET_MOVED':'AUDIO_TARGET_CHANGED');
 }
}
main(async()=>{
 const status=fileState(),before=await stable();
 if(op==='status'){console.log(JSON.stringify({caseId,id:item.composition,content:cfg.content,...status,positions}));return;}
 const stage=op==='recover'?recover:op;assert.ok(stages.includes(stage));
 const intent=entry(stage,'intent'),reply=entry(stage,'reply'),dest=entry(stage,'receipt');
 for(const folder of [archive,path.join(path.dirname(cfg.officialProof||cfg.proof),'audio',id,cfg.content)]){
  if(fs.existsSync(folder)&&path.resolve(folder)!==path.resolve(dir))for(const name of fs.readdirSync(folder)){
   if(name.startsWith(stem)&&/\.(intent|receipt|reply)\.json$/.test(name)){
    const local=path.join(dir,name);assert.ok(fs.existsSync(local)&&safe(local).equals(safe(path.join(folder,name))),'archived guard ledger exists');
   }
  }
 }
 assert.ok(!fs.existsSync(dest),'already verified; do not repeat');
 let first=before,r;
 if(op==='recover'){
  const previous=ledger(intent);assert.deepEqual(previous.item,item);
  assert.ok(fs.existsSync(reply),'outcome unknown. Check state and journal, never replay an intent');
  first=previous.before;r=ledger(reply);
 }else{
  assert.deepEqual(status.pending,[],'previous dispatch remains unresolved');
  for(const prev of stages.slice(0,stages.indexOf(stage)))assert.deepEqual(ledger(entry(prev,'receipt')).item,item);
  assert.ok(!fs.existsSync(intent)&&!fs.existsSync(reply),'existing dispatch; never replay');
  write(intent,{time:new Date().toISOString(),item,stage,positions,before});
  r=await act(stage);write(reply,r);
 }
 assert.ok(!r.unknown,'unresolved reply; do not retry');
 const after=await stable();
 assert.equal(first.identity,after.identity);assert.equal(first.original,after.original);
 verified(stage,r);
 write(dest,{item,stage,time:new Date().toISOString(),recovered:op==='recover',r,after});
 console.log(JSON.stringify({stage,id:item.composition,result:r,unchanged:true}));
});
