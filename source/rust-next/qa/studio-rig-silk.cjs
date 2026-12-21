'use strict';
// Compare stored metadata only. No live calls, image reads or private paths.
// One observation per key in R26; deliberately no cross-revision speed ratio.
const {fs,path,A,sha,child,read,write,prev,current}=require('./legacy-plan.cjs');
const frames=Array.from({length:10},(_,i)=>56+i),hash=f=>sha(fs.readFileSync(f)),r=x=>Math.round(x*1000)/1000;
const keys=['smart','bright','flash','pip','portal','mist'];
function old(){
 const files=['silk-phase.json','proof-live/ae407-reuse-check.json','ae407-frames.json'].map(x=>child(prev,x));
 const [log,proof,z]=files.map(read),summary=proof.summary;
 A.equal(summary.id,'ae407');A.equal(summary.version,'1998a2e0');A.equal(summary.sameCard.match,36);
 A.equal(z.content,summary.version);A.equal(proof.sig.input.length,12);
 const pics=new Map();
 for(const row of z.images.filter(t=>t.folder==='review'&&/^silk-/.test(t.f))){
  A(!pics.has(row.f));A.match(row.sha,/^[a-f0-9]{64}$/);A.equal(row.width,2160);A.equal(row.height,3840);pics.set(row.f,row.sha);
 }
 const repeat=[...pics.keys()].filter(k=>k.startsWith('silk-smart-'));
 A.equal(repeat.length,36);
 for(const k of repeat)A.equal(pics.get(k),pics.get(k.replace('silk-smart-','silk-trial1-smart-')));
 const runs=proof.reports.map(t=>{
  const row=log.rows.find(q=>q.id==='ae407'&&q.key===t.key);A(row);A.equal(row.reused,t.reused);
  A.equal(t.cut,61);A.equal(t.inputs,12);A(keys.includes(t.tag));A.equal(row.content,summary.version);
  const ms=[t.ms,t.first,t.ten];ms.forEach((v,j)=>A(Math.abs(v-row.points[j+4])<.001));
  return {key:t.key,card:t.tag,reuse:t.reused,bind:r(t.ms),firstRecorded:r(t.first),tenRecorded:r(t.ten),marks:row.points};
 });
 A.equal(runs.length,7);
 return {pics,runs,input:proof.sig.input,digests:files.map(hash),description:log.description,repeated:repeat.length};
}
function now(revision,archive,window){
 const dir=child(current,'ae501/silk/'+revision),cases=[];
 for(const name of fs.readdirSync(dir).filter(s=>/^silk-\w+-trial\d+\.json$/.test(s))){
  const f=child(dir,name),x=read(f),id=name.slice(5,-5),[tag,trial]=id.split('-');
  A(keys.includes(tag));A.equal(x.before.content,revision);A.equal(x.before.comp,2);A.equal(x.before.frame,61);
  A.equal(x.before.layers,47);A.equal(x.before.items,85);A.deepEqual(x.before.factor,[18,18]);A.deepEqual(x.before.instances,[]);
  A.equal(x.source,'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2');
  const identity={id,tag,trial,revision,sha:hash(f)};
  if(!x.meta){
   A.equal(id,'smart-trial1');A.match(x.error,/obscured/);
   cases.push({...identity,status:'blocked before apply'});continue;
  }
  const m=x.meta.live,e=x.enhanced;
  A.equal(m.preset,tag);A.equal(m.params.durationFrames,12);A.equal(m.params.master,100);
  A.equal(e.picture,'sequence');A.equal(e.data.reused,x.reused);A.equal(e.data.inputs,12);A.deepEqual(e.data.frames,[55,66]);
  A.equal(e.data.verifiedManifest,e.data.sha.manifest);A.match(e.data.verifiedManifest,/^[a-f0-9]{64}$/);
  A.deepEqual(Object.keys(e.items).sort(),['depth','dist','mask','motion']);
  for(const [kind,obj] of Object.entries(e.items)){
   A.equal(obj.still,false);A.deepEqual([obj.w,obj.h],kind==='motion'?[144,256]:[576,1024]);A.deepEqual([obj.w,obj.h],e.data.sizes[kind]);
   A(Math.abs(obj.duration*obj.fps-12)<.001);
  }
  A.deepEqual(x.plan,frames);A.deepEqual(x.on.map(t=>t.frame),frames);
  function matches(list,key){
   if(!list)return null;
   A.deepEqual(list.map(t=>t.frame),frames);
   return list.map((t,i)=>{
    A.equal(t.width,2160);A.equal(t.height,3840);A.deepEqual(t.was,[18,18]);
    const historical=archive.pics.get('silk-'+tag+'-'+key+'-'+t.frame+'.png');
    A(historical);
    if(key==='zero')A.equal(t.sha,archive.input[i+1]);
    return historical===t.sha;
   }).filter(Boolean).length;
  }
  const on=matches(x.on,'on'),zero=matches(x.zero,'zero');
  const worker=x.applied.worker.stats.filter(y=>y.jobId===m.uid),calls=x.applied.timings.filter(t=>t.action==='build'),ticket=calls.at(-1);
  A.equal(worker.length,2);A.deepEqual(worker.map(t=>t.kind),['stills','sequence']);
  A(ticket&&!ticket.code&&ticket.frame===61);
  let end=0;const labels={};
  for(const [k,finish]of ticket.hostMs){
   A(finish>=end);A(!Object.hasOwn(labels,k));labels[k]=finish-end;end=finish;
  }
  const status=x.error?'output captured; reporting exception':x.zero?'complete':'permutation only; no zero pass';
  if(x.error){A.equal(id,'smart-trial4');A.match(x.error,/TypeError/);}
  const win=window.rust;
  const guard=archive.runs.filter(t=>t.card===tag&&t.reuse===x.reused);
  A.equal(guard.length,1);
  cases.push({...identity,status,ae:x.before.ae,pairedWith:guard[0].key,reused:x.reused,build:r(x.build),firstSequence:r(x.firstSequence),
   firstPNGSaveOnly:r(x.on[0].ms),recordedTenMinusBind:r(x.firstSequence-x.build),on,zero,
   hostDeltas:labels,hostMeasured:end,hostTicket:ticket.totalMs,priorBuildTicketsInRing:calls.length-1,
   worker:worker.map(t=>({kind:t.kind,reused:t.reused,ms:t.ms,vision:t.sha})),
   inputKeyVerifiedAgainstWindow:e.data.inputSha===win.key,
   outputKeyVerifiedAgainstWindow:e.data.content===win.content,sourceRechecked:false});
 }
 const complete=cases.filter(v=>v.status==='complete');
 A.equal(complete.length,7);
 for(const k of keys)A(complete.some(v=>v.tag===k));
 const main=complete.filter(v=>v.trial==='trial2');A.equal(main.length,6);
 return {revision,cases,complete:complete.length,
  nonStandard:cases.filter(x=>x.status!=='complete').map(t=>[t.id,t.status]),
  originalOrder:{frames:main.length*10,on:main.reduce((n,x)=>n+x.on,0),zero:main.reduce((n,x)=>n+x.zero,0)},
  canClaim20:false,coldStartObserved:false,displaySampled:false};
}
function main([name,...rest]){
 A(!rest.length);
 const b=old(),window=read(child(current,'rust/vision-window-1.json'));
 const {pics,...historic}=b;
 const d={tool:hash(__filename),at:new Date().toISOString(),historic,sets:['aac7bada','1684170f'].map(id=>now(id,b,window)),
  limits:['Recorded hashes only, no re-reading original media or host. No current frozen candidate run here.',
   'The first R26 frame is the first collected sample F56. Current on[0].ms is one PNG save, not cumulative.',
   'Current build polls in 250 ms increments. firstSequence includes diagnostics, idle, navigation, a fixed 200 ms wait and a screenshot.',
   'Reuse status is not a cold-start label. No physical display or playback start timing; no pooled comparisons.']};
 for(const group of d.sets)console.log(group.revision,group.complete,'complete',group.originalOrder,group.nonStandard.length,'other');
 if(name){
  A.match(name,/^[a-z][a-z0-9-]{2,17}$/);
  const f=child(child(current,'studio/rig',true),'silk-'+name+'.json');write(f,d);console.log(hash(f));
 }
 return d;
}
module.exports={old,now,main};
if(require.main===module)main(process.argv.slice(2));
