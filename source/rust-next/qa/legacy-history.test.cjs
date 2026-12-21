'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const fc=require('./legacy-chart-finish.cjs'),chart=require('./legacy-chart.cjs');
function setup(mode,ignored){
 const plan=chart.options('finish-'+mode),set={kind:'optical',shot:8},env={kind:set.kind,tag:'sample',epoch:'e1',ids:set,target:mode==='native'?null:{mode:'bridge',uid:'object',id:5,type:'gradientwipe'}};
 const report={sets:[set],items:[],frames:0},logs=[],calls=[],scripts=[];
 const p={revision:1,numItems:6,dirty:false,renderQueue:{rendering:false}},c={id:8,name:'sample shot optical',numLayers:2,openInViewer(){return {setActive(){return true;}};}};
 p.activeItem=c;
 const current=()=>({params:{finishExposure:0,finishHighlights:0,finishRoll:0,master:100,rgb:0,lensCA:0},sig:'x0'});
 let sample=current();
 const app={beginUndoGroup:s=>logs.push(s),endUndoGroup:()=>p.revision++,findMenuCommandId:()=>0,activeViewer:{active:true,type:'comp'},
  executeCommand(k){
   calls.push('cmd'+k);if(ignored)return;
   if(mode==='native')c.name=k===16?'sample Native A':'sample Native B';
   else{sample=structuredClone(sample);sample.params.finishExposure=k===16?1:-1;sample.sig='x'+sample.params.finishExposure;}
   p.revision++;
  }};
 function optical(){
  return {uid:'object',ids:[10,11,12],out:6,knots:[{frame:18,ev:sample.params.finishExposure}]};
 }
 const doc=()=>({id:8,epoch:'e1'}),g={DoveRustHost:{epoch:()=>env.epoch}};
 let tick=50;
 const api={plan,env,report,delay:async()=>{},check:async()=>{},timings:async()=>[{seq:++tick,action:'selected',frame:18}],
  async invoke(op,fields){
   const x={op,...env,...fields};scripts.push(fc.source(x));calls.push(op);
   if(op==='finishFocus')return {state:{uid:'object',focus:true},check:optical()};
   return fc.controlled(x,app,p,c,env.target&&{uid:'object'},env.target,g,doc,optical);
  },
  async command(op,req){
   if(op==='remove'){calls.push('remove');return {removed:true};}
   A.equal(op,'update');A.equal(req.expectSig,sample.sig);
   calls.push(op+req.params.finishExposure);
   sample={...sample,params:{...sample.params,...req.params},sig:'x'+req.params.finishExposure};return sample;
  }};
 const run=()=>mode==='native'?fc.run(api):fc.directControl(api,'gradientwipe',async()=>{calls.push('read');return sample;},v=>v,current());
 return {api,run,calls,logs,scripts};
}
for(const mode of ['native','direct'])test('single-command history control '+mode+' has no image sampling and never retries a failed undo',async()=>{
 for(const ignored of [false,true]){
  const {api,run,calls,logs,scripts}=setup(mode,ignored);
  if(ignored)await A.rejects(run(),/undo/);
  else await run();
  A.equal(api.report.frames,0);A.ok(api.report.polls.length);
  A.equal(calls.filter(v=>v==='cmd16').length,1);
  A.equal(calls.filter(v=>v==='cmd2035').length,ignored?0:1);
  if(mode==='native')A.deepEqual(logs,['Dove QA Native A','Dove QA Native B']);
  else{
   const i=calls.indexOf('update-1');A.deepEqual(calls.slice(i,i+3),['update-1','finishControl','cmd16']);
   A.equal(calls.includes('remove'),!ignored);
  }
  if(process.execArgv.includes('--expose-internals')){
   const ac=require('internal/deps/acorn/acorn/dist/acorn');
   for(const script of scripts)ac.parse(script,{ecmaVersion:3,allowReserved:'never'});
  }
  A.doesNotMatch(fc.controlled.toString(),/saveFrameToPng|sampleImage|purge/);
 }
});
test('direct history rejects stale focus or targets outside the recognized trial',()=>{
 const x={op:'finishControl',control:'direct',stage:'undo',ids:{shot:3},beforeId:3,beforeEpoch:'x',epoch:'x',kind:'optical',
  target:{mode:'bridge',type:'gradientwipe',uid:'known'},expected:{rig:true,frames:[18],ids:[1,2,3],out:9,fields:{finishExposure:-1}}};
 A.match(fc.source(x),/changed native history focus/);
 for(const patch of [{target:null},{kind:'missing'},{beforeId:4},{beforeEpoch:'other'},{control:'native'},{stage:'redo'}])
  A.throws(()=>fc.source({...x,...patch}));
});

