'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const source=k=>fs.readFileSync(p.resolve(__dirname,'../Dove',k),'utf8').replace(/\r\n/g,'\n');
const host=source('jsx/host.jsx'),ui=source('js/camera-panel.js'),cam=source('jsx/camera.jsx');
function part(text,start,end){const i=text.indexOf(start),j=text.indexOf(end,i);a.ok(i>=0&&j>i,start);return text.slice(i,j);}
const expected=()=>({camera:true,projectKey:'doc.1',dt:1/30,time:0,cameraIn:0,cameraOut:4,cameraSource:20,cameraSelection:null,cameraTarget:91,cameraRig:null});
function click(){
 const c={id:51,frameDuration:1/30,time:0},now={target:{id:91,sourceId:20,inPoint:0,outPoint:4},camId:null,rig:null};
 const req={targetId:91,expect:expected()},env={documentEpoch:()=>'doc.1',camera:{statusInfo:()=>now},fail:(m,code)=>Object.assign(Error(m),{code})};
 vm.runInNewContext(part(host,'    function checkCameraClick','    function requirePlayhead'),env);
 return {run:(add=false)=>env.checkCameraClick(c,req,add),req,c,now};
}
test('camera can accept the very first frame, exact target and rig',()=>{
 const {run,req,now}=click();run();req.expect.cameraIn=1e-12;run();req.expect.cameraRig='u';req.rigId=7;now.rig={id:7,uid:'u'};run(true);
 a.throws(()=>run(),{code:'TARGET_CHANGED'});now.rig.uid='other';a.throws(()=>run(true),{code:'TARGET_CHANGED'});
});
for(const [why,mutate,code] of [
 ['project',v=>v.req.expect.projectKey='doc.2','PROJECT_CHANGED'],
 ['time',v=>v.c.time+=1/60,'TARGET_MOVED'],['fps',v=>v.c.frameDuration=1/29.97,'TARGET_MOVED'],
 ['trim',v=>v.now.target.inPoint=.01],['other side',v=>v.now.target.outPoint-=.01],
 ['replace',v=>v.now.target.sourceId++],['swap',v=>v.now.target.id++],['select',v=>v.now.camId=16],
 ['no shot',v=>v.now.target=null],['unexpected layered target',v=>v.now.rig={id:18,uid:'q'}]
])test('stale camera click refuses '+why,()=>{const v=click();mutate(v);a.throws(()=>v.run(),{code:code||'TARGET_CHANGED'});});
test('camera build chooses the accepted time, including zero, and checks the source',()=>{
 const step=cam.match(/else mv = addMove\(c, host, move, [^\n]+;/)[0].slice(5);
 const ctx={c:{time:4},host:{},move:{},job:{clickedTime:0},frames:15,note:{},addMove:(c,l,m,t)=>t};
 vm.runInNewContext(step,ctx);a.equal(ctx.mv,0);
 ctx.job.clickedTime=17/29.97;vm.runInNewContext(step,ctx);a.equal(ctx.mv,17/29.97);
 a.match(host,/cj\.clickedTime=cameraAnchor/);a.match(cam,/snapshotMatches\(target,job\.clickedShot\)/);
 a.match(ui,/camBuild', \{job:job\.job, compId:compId, move:move, frames:frames, expect:click/);
});
function moduleState(){
 const calls=[],nodes={},faults=[],state={compId:51,projectKey:'doc.1',revision:1,time:0,frameDuration:1/30,fps:30,watching:false,
   connected:true,inflight:{},pending:{},camId:null,target:{id:91,inPoint:0,outPoint:4,sourceId:20},
   bound:{compId:51,targetId:7,sig:'old',instanceUid:'d1',rig:{id:9,sig:'another',uid:'u'}}};
 let current={compId:51,projectKey:'doc.1',time:0,frameDuration:1/30,fps:30,target:state.target,targetAlive:true,camId:null,
   targetSig:'old',rig:{id:9,uid:'u'},needsSync:true,syncRig:9,syncSig:'another'};
 const x={state,calls,window:{DoveRust:{}},timers:{},PREVIEW:false,clearLensChoice(){},unbind(){state.bound=null},renderChip(){},toast(){},
   $:id=>nodes[id]||(nodes[id]={querySelector:()=>false}),failed:e=>faults.push(e),bind:d=>state.bound=d,ui:{frames:{render(){}},active:true,
     request(k,q){calls.push({k,q});return Promise.resolve(x.answer(k,q));}},
   answer:(k,q)=>k==='camStatus'?current:k==='read'?{targetId:q.targetId,compId:q.compId,projectKey:current.projectKey,sig:current.targetSig}:{fixed:1}};
 vm.runInNewContext(part(ui,'  function cameraContext','  var removal = null;'),x);
 return {...x,current,nodes,faults,setAnswer:fn=>x.answer=fn};
}
test('status offers explicit sync for one rig and never writes on its own',async()=>{
 const x=moduleState();await x.refreshStatus();a.deepEqual(x.calls.map(v=>v.k),['camStatus']);a.equal(x.nodes.cameraSyncBar.hidden,false);
 x.current.syncRig=null;x.current.needsSync=false;await x.syncCamera();a.equal(x.calls[1].k,'camSync');
 const q=x.calls[1].q;a.equal(q.compId,51);a.equal(q.targetId,9);a.equal(q.expectSig,'another');a.equal(q.expect.projectKey,'doc.1');
 await x.syncCamera();a.equal(x.calls.filter(v=>v.k==='camSync').length,1);
});
test('same numeric project and layer IDs cannot keep the previous binding',async()=>{
 const x=moduleState();x.current.projectKey='doc.2';await x.refreshStatus();
 a.equal(x.state.bound,null);a.equal(x.state.projectKey,'doc.2');a.deepEqual(x.calls.map(v=>v.k),['camStatus']);
 await a.rejects(x.request('camBuild',{expect:expected()}),{code:'PROJECT_CHANGED'});a.equal(x.calls.length,1);
});
test('new gesture suppresses the older read, status is issued once',async()=>{
 const x=moduleState();let finish;x.setAnswer(k=>new Promise(r=>finish=r));const req=x.read(7,51);
 const b=x.state.bound;x.state.revision++;finish({compId:51,targetId:7,projectKey:'doc.1'});await req;a.equal(x.state.bound,b);
 const a1=x.refreshStatus(),a2=x.refreshStatus();x.state.revision++;finish({...x.current,projectKey:'doc.2'});
 await Promise.all([a1,a2]);a.equal(x.state.bound,b);a.equal(x.calls.length,2);a.equal(x.state.watching,false);
});
test('implicit camera reads identify an undo without applying the draft again',async()=>{
 const x=moduleState();x.current.targetSig='undo';await x.refreshStatus();a.deepEqual(x.calls.map(v=>v.k),['camStatus','read']);a.equal(x.state.bound.sig,'undo');
});
test('an update carries its own UID and signature, also on a linked rig',async()=>{
 const x=moduleState();for(const [id,sig,uid] of [[7,'old','d1'],[9,'another','u']]){
  await x.request('update',{targetId:id,params:{}});const {q}=x.calls.at(-1);
  a.equal(q.expectSig,sig);a.equal(q.expect.cameraUid,uid);a.equal(q.expect.projectKey,'doc.1');
 }
 await a.rejects(x.request('update',{targetId:100}),{code:'TARGET_CHANGED'});
});
test('single-rig sync observes only one scene, not every layer',()=>{
 const ids=[],one=part(cam,'    function needsSync(','    function repair(c)');
 const x={metadata:l=>({kind:'rig',uid:l.id,movesSig:'stale'}),movesOf:(c,id)=>{ids.push(id);return [];},sigOf:()=>''};
 vm.runInNewContext(one,x);const c={numLayers:3,layer:i=>({id:i})};a.ok(x.needsSync(c,2));a.deepEqual(ids,[2]);a.equal(x.needsSync(c,4),false);
});
