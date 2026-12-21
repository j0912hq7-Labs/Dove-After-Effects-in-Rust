'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const bench=require('./studio-cam-bench.cjs'),qa=require('./studio-roto-native.cjs'),disk=require('./studio-assets.cjs');
const card=disk.pick('roto-2')[0],prepared={id:7,source:[{id:31},{id:32}]},cfg={run:'ae501',content:'1234abcd',epoch:'e11',output:path.resolve(__dirname)};
const meta={kind:'roto',role:'reveal',preset:'roto-2',uid:'Roto_xyz',frames:18,params:{durationFrames:18},assets:{},outDir:'out'};
const layer={id:42,enabled:true,comment:'marker'};
const shot={id:7,mark:'owned',effects:[{...meta,id:42,active:true,first:9,last:26,peak:18,proof:JSON.stringify(meta.params)}]};
const target=bench.targetOf(card,shot,prepared,18);
function context(){
 class CompItem{};
 class FootageItem{};
 const calls=[];
 const comp=Object.assign(new CompItem(),{width:640,height:360,time:.6,frameDuration:1/30,resolutionFactor:[1,1],numLayers:3,id:7,comment:'owned',
  layer:i=>i===2?layer:{id:30+i},openInViewer:()=>({setActive:()=>true})});
 const app={version:'27.0x78',executeCommand:x=>calls.push(x)};
 const g={DoveContent:cfg.content,DoveRustHost:{epoch:()=>cfg.epoch},DoveJSON:JSON,
   DoveRoto:{isReveal:l=>l.id===42,metadata:()=>meta},DoveCamera:{isMove:()=>false}};
 const p={activeItem:comp,itemByID:id=>({id}),renderQueue:{rendering:false}};
 const run=(task,extra)=>vm.runInNewContext('(function(){'+bench.scopedCode(task,cfg,shot,card,target,extra)+'})()',{p,g,app,CompItem,FootageItem});
 return {calls,comp,app,g,p,run};
}
test('isolated short and extended Roto routes have distinct, explicit coverage',()=>{
 a.equal(qa.pairedOptions('cards').cards.length,4);a.equal(qa.pairedOptions('cards').twins,false);
 a(qa.pairedOptions('history').twins&&qa.pairedOptions('pick').twins);
 a.throws(()=>qa.pairedOptions('unknown'));a.throws(()=>bench.targetOf(card,shot,prepared,12));
 const inputs={files:{A:'original/A.png',B:'original/B.png'},inputDigest:disk.inputDigest};
 const twins={files:{A:path.join(cfg.output,'studio-twins-v1/A/A_0000.png'),B:path.join(cfg.output,'studio-twins-v1/B/B_0000.png')},
   pairDigest:'569e582915cc0cf4e1aaf8fc734661b13ed0d71878c0d474dceae185b8060732',base:disk.inputDigest};
 const d=bench.descriptor(cfg,'case1',card,inputs,twins);
 a.match(d.mark,/^Dove Studio QA ae501 1234abcd case1 card-roto-2$/);
 a.match(d.code('create',{epoch:cfg.epoch}),/studio-twins-v1/);
 a.throws(()=>bench.descriptor(cfg,'case1',card,inputs,{...twins,pairDigest:'wrong'}));
});
test('only the acknowledged reveal and owned composition can receive an explicit single history command',()=>{
 for(const cmd of [16,2035]){
  const c=context();c.run(bench.historyTask,{cmd,frames:18,layers:3});a.deepEqual(c.calls,[cmd]);
 }
 for(const change of [
   c=>c.comp.id=2,c=>c.comp.comment='other',c=>c.comp.time=0,c=>c.comp.numLayers++,c=>c.comp.resolutionFactor=[2,2],
   c=>c.g.DoveContent='wrong',c=>c.g.DoveRustHost.epoch=()=>'old',c=>c.p.renderQueue.rendering=true,
   c=>c.g.DoveRoto.metadata=()=>({...meta,uid:'wrong'}),c=>c.g.DoveRoto.metadata=()=>({...meta,params:{durationFrames:12}}),
   c=>c.comp.openInViewer=()=>null,c=>c.app.version='other'
 ]){
  const c=context();change(c);a.throws(()=>c.run(bench.historyTask,{cmd:16,frames:18,layers:3}));a.deepEqual(c.calls,[]);
 }
 const c=context();a.throws(()=>c.run(bench.historyTask,{cmd:15,frames:18,layers:3}));a.deepEqual(c.calls,[]);
});
test('active preview is center-fitted; an obscured result cannot receive a click',()=>{
 const img={complete:true,naturalWidth:640,naturalHeight:360,clientWidth:180,clientHeight:180,clientLeft:1,clientTop:1,
   getBoundingClientRect:()=>({left:1,top:2}),scrollIntoView(){}};
 const document={querySelectorAll:()=>[img],elementFromPoint:()=>img};
 const call=()=>vm.runInNewContext('('+qa.clickPoint.toString()+')(0,.25,.5)',{document});
 a.equal(call().x,47);a.equal(call().y,93);
 document.elementFromPoint=()=>({});a.throws(call);
});
if(process.env.DOVE_ROTO_MODEL_PROOF)test('actual CPU 12/18 mask sequences, 16-bit fields and receipts',()=>{
 for(const n of [12,18]){
  const dir=path.join(process.env.DOVE_ROTO_MODEL_PROOF,'twins'+n,'out');
  const picks={a:[.225,.53],b:[.774,.53]},result=qa.inspectOutput(dir,{frames:n,picks},picks);
  a.equal(Object.keys(result.hashes).length,4*n+5);
  a(result.sides.a.every(m=>m.right===0)&&result.sides.b.every(m=>m.right===1));
 }
});
