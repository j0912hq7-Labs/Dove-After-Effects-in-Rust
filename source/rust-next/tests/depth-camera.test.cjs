'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=f=>fs.readFileSync(path.resolve(__dirname,'../Dove',f),'utf8').replace(/\r\n/g,'\n');
const js=src('js/camera-panel.js'),jsx=src('jsx/camera.jsx');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('depth creates all four tint effects before camera key/field journaling',()=>{
 const start=jsx.indexOf('    function installFog('),end=jsx.indexOf('    function attachDepth(');
 a.ok(start>0&&end>start);
 const writer=jsx.slice(jsx.indexOf('    function write(c, host)'),jsx.indexOf('    function sigOf(',jsx.indexOf('    function write(c, host)'))<0?jsx.indexOf('    function touched('):jsx.indexOf('    function sigOf(',jsx.indexOf('    function write(c, host)')));
 a.ok(writer.includes('fogAmts'));a.ok(!writer.includes('T.fx('));
 const attach=jsx.slice(end,jsx.indexOf('    function detachDepth('));a.equal(attach.match(/installFog\(/g)?.length,4);
 let fxCount=0;
 const x={refusal:m=>Error(m),T:{named(c,n){return c[n]},fx(c,match,n){fxCount++;return c[n]={matchName:match}},on(f,v){f.enabled=v}}};
 vm.runInNewContext(jsx.slice(start,end),x);
 const c={};x.installFog(c);a.equal(c['Dove 雾'].enabled,false);a.equal(fxCount,1);c['Dove 雾'].enabled=true;x.installFog(c);a.equal(fxCount,1);a.equal(c['Dove 雾'].enabled,true);
 x.installFog(null);a.throws(()=>x.installFog({'Dove 雾':{matchName:'ADBE Tile'}}));
});
test('new depth failure propagates through the build transaction, no partial success',()=>{
 a.ok(!jsx.includes('catch (eDepth)'));a.match(jsx,/CAMERA_DEPTH_MISSING/);
 a.match(jsx,/if \(p\.layers\) \{[\s\S]{1,341}attachDepth\(c, host, job\.outDir, job\.stride, job\.frames\);/);
});
test('depth without a subject still captures pictures and uses the depth runner',()=>{
 a.match(jsx,/noMasks:!\(p\.split \|\| p\.layers\)/);a.match(jsx,/if \(p\.split \|\| p\.layers\) \{/);
 a.match(js,/if \(!splitForShot && depthForShot\) return runDepth\(j, null/);
 a.match(js,/layers:depthForShot \? 1 : 0/);
 a.ok(!js.includes('state.bound.rig.depth = null'));
});
function camera(){
 const block=(beg,end)=>{const i=js.indexOf(beg);a.ok(i>=0,beg);let j=js.indexOf(end,i);a.ok(j>i,end);return js.slice(i,j)};
 const actions=[],nodes={},updates=[],timeouts=[],paint=[],faults=[];
 const ui={own:Object.hasOwn,shortName:n=>n,kick(){},slider:(d,get,set)=>({get,set})};
 const state={connected:true,locked:false,uncertain:false,revision:1,inflight:{self:false,rig:false},pending:{self:false,rig:false}};
 const x={state,ui,timers:{},clone:structuredClone,request:(op,payload)=>{
   actions.push({op,payload});
   if(op!=='update')return Promise.resolve({});
   return new Promise((ok,bad)=>updates.push({ok,bad}));
 },$:id=>nodes[id]||(nodes[id]={classList:{toggle(){},add(){},remove(){}}}),
 setTimeout:(f,ms)=>{const t={f,ms};timeouts.push(t);return t},clearTimeout:t=>{if(t)t.off=true},
 setImmediate,toast(){},markCurrent(){},renderStale(){},refreshStatus(){},renderGroups(){paint.push('groups')},renderBound(){},
 failed:e=>faults.push(e),defOf:()=>({}),window:{DoveParameter:{fallback:()=>0}},P:{find(){}}};
 vm.runInNewContext(block('  function isMove()', '  function typeName(')+
  block('  var removal = null;', '  function bind(')+block('  function changed(', '  function renderGroups('),x);
 function select(id=8,rig=18,d=false){
   state.bound={compId:2,targetId:id,mode:'cam-move',params:{amount:30},name:'推近',active:true,rig:{id:rig,moves:[],depth:d?{subject:0.6}:null,params:{parallax:70,layers:+d}}};
   state.params=structuredClone(state.bound.params);state.rigParams=structuredClone(state.bound.rig.params);state.revision++;
 }
 function run(ms){for(const t of timeouts.slice())if(!t.off&&t.ms===ms){t.off=true;t.f()}}
 select();return Object.assign(x,{select,actions,updates,run,paint,faults});
}
test('detached slider callbacks never write the next move',()=>{
 const x=camera(),field=x.slider('amount',x.selfStore,'self');x.select(9);
 field.set(93,true);x.run(16);a.equal(x.state.params.amount,30);a.equal(x.actions.length,0);
});
test('a queued drag release cannot jump to a different target or same-id rebind',()=>{
 for(const id of [8,9]){const x=camera();x.changed('self',true);x.select(id);x.run(16);a.equal(x.actions.length,0);}
});
test('delayed update and queued repeat cannot bind or write the next move',async()=>{
 const x=camera();x.changed('self',true);x.run(16);x.changed('self',true);x.run(16);
 a.equal(x.updates.length,1);const old=x.state.bound;x.select(9);
 x.updates[0].ok(old);await tick();a.equal(x.actions.length,1);a.equal(x.state.bound.targetId,9);a.equal(x.state.inflight.self,false);
});
test('fresh input during old update is sent to the new target once',async()=>{
 const x=camera();x.changed('self',true);x.run(16);const old=x.state.bound;x.select(9);
 x.state.params.amount=73;x.changed('self',true);x.run(16);x.updates[0].ok(old);await tick();
 a.equal(x.actions.length,2);a.equal(x.actions[1].payload.targetId,9);a.equal(x.actions[1].payload.params.amount,73);
 x.updates[1].ok({...x.state.bound,params:{amount:73}});await tick();a.equal(x.state.params.amount,73);
});
test('depth removal uses the actual reply and changes only the matching rig',async()=>{
 for(const moved of [false,true]){
  const x=camera();x.select(8,18,true);x.state.rigParams.layers=0;x.changed('rig',true);x.run(16);
  a.equal(x.actions[0].payload.targetId,18);a.ok(x.state.bound.rig.depth);
  if(moved)x.select(9,19,true);
  x.updates[0].ok({targetId:18,compId:2,mode:'cam-rig',params:{layers:0},rig:{id:18,depth:null}});await tick();
  a.equal(!!x.state.bound.rig.depth,moved);a.equal(x.paint.length,moved?0:1);a.equal(x.state.bound.targetId,moved?9:8);
 }
});
test('failed depth removal keeps confirmed depth and restores switch value',async()=>{
 const x=camera();x.select(8,18,true);x.state.rigParams.layers=0;x.changed('rig',true);x.run(16);
 x.updates[0].bad(Error('failure'));await tick();
 a.equal(x.faults.length,1);a.equal(x.state.rigParams.layers,1);a.ok(x.state.bound.rig.depth);
});
test('two confirmation clicks must target the same move, even within 2.2 seconds',async()=>{
 const x=camera();x.removeCurrent();x.select(9);x.removeCurrent();await tick();a.equal(x.actions.length,0);
 x.removeCurrent();x.removeCurrent();await tick();a.equal(x.actions.length,1);a.equal(x.actions[0].op,'remove');a.equal(x.actions[0].payload.targetId,9);
});
test('rebind while settling cancels a removal',async()=>{
 const x=camera();x.removeCurrent();x.removeCurrent();x.select(9);await tick();a.equal(x.actions.length,0);
});
