'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{rig}=require('./lens-host.cjs');
const neutral={rgb:0,lensCA:0,blur:0,flow:0,wriggle:0,sliceShift:0};
const layer=(h,key)=>h.e.g.DoveBridge.tools.layerNamed(h.out(),key);
const hold=(h,key)=>layer(h,'Dove Holdout '+key);
const op=(h,l)=>h.e.g.DoveBridge.tools.opacity(l);
const foils=['A · 定格','B · 定格','B · 开窗'];
function inspect(h,enabled,gradient=false){
 const m=h.meta();
 a.equal(m.coverageMix,1);a.deepEqual(Array.from(m.coverageFlags),enabled);a.equal(m.holds.length,0);
 for(const [i,k] of ['A','B','W'].entries()){
  const hidden=hold(h,k),face=layer(h,foils[i]);
  a.equal(hidden.index,face.index+1);
  a.equal(hidden.blendingMode,'SILHOUETE_ALPHA');
  a.equal(hidden.enabled,enabled[i]);a.equal(op(h,hidden).expression,'thisComp.layer(index-1).transform.opacity;');
  if(!enabled[i])continue;
  a.equal(face.blendingMode,'ALPHA_ADD');
  const coupled=m.windowCoverage===1&&enabled[2];
  if(coupled&&!i){
   a.equal(!!hidden.hasTrackMatte,false);
   a.equal(face.trackMatteType,'ALPHA_INVERTED');a.equal(face.trackMatteLayer.name,'Dove · 窗口 A');
   a.equal(hidden.inPoint,m.cut);a.equal(hidden.outPoint,face.outPoint);
   continue;
  }
  a.equal(hidden.trackMatteLayer.name,i===2?'Dove · 窗口':(i===0&&enabled[2])?'Dove · 窗口 A':'Dove · 衔接遮罩 B');
  a.equal(hidden.trackMatteType,(i===2||(!enabled[2]&&!i))?'ALPHA':'ALPHA_INVERTED');
  a.ok(hidden.trackMatteLayer.outPoint>=hidden.outPoint-1e-6);
  a.equal(hidden.inPoint,face.inPoint);a.equal(hidden.outPoint,coupled&&i===2?m.cut:face.outPoint);
  if(coupled&&i===2){
   a.equal(hidden.trackMatteLayer.id,face.trackMatteLayer.id);
   a.equal(face.outPoint,m.window[1]+h.out().frameDuration);
  }
 }
 if(gradient){
  const g=hold(h,'G'),art=layer(h,'德芙 · 特效');
  a.ok(g.enabled);a.equal(art.index+1,g.index);a.equal(g.blendingMode,'SILHOUETE_ALPHA');
  a.equal(art.blendingMode,'ALPHA_ADD');a.equal(art.source.id,m.adapter.assets.fx);
  a.equal(m.adapter.coverageMix,1);
 }
}
for(const name of ['match','matchleak','pip','slit','portal','gradientwipe']){
 test(name+' shares the geometry of the actual opposite image and never uses its alpha as the mask',()=>{
  const g=name==='gradientwipe',enabled=['pip','slit','portal'].includes(name)?[true,false,true]:[true,true,false];
  const h=rig(name,false,neutral,g?{adapter:name}:{});
  inspect(h,enabled,g);
  for(const master of [1,0,99,1]){h.apply({master});inspect(h,enabled,g);a.equal(h.read().params.master,master);}
  h.e.reconnect();h.apply({master:100});inspect(h,enabled,g);
 });
}
test('changing shapes and waking dormant groups do not disconnect the alpha masks',()=>{
 const h=rig('match',false,neutral);
 h.apply({reveal:1,winSize:29});inspect(h,[true,false,true]);
 h.apply({reveal:0});inspect(h,[true,true,false]);
 h.apply({reveal:1,winZoom:15});inspect(h,[true,false,true]);
});
test('non-window light and old metadata do not acquire reserve layers on open or unrelated edits',()=>{
 for(const name of ['flash','bright']){
  const h=rig(name,false,neutral);a.equal(h.meta().coverageMix,undefined);a.equal(hold(h,'A'),null);
  h.e.reconnect();h.apply({master:25});a.equal(hold(h,'B'),null);
 }
});
test('hand edits to blend mode, order, visibility, timing, adjacency and opacity stop a later edit before any write',()=>{
 for(const mutate of [
   h=>{hold(h,'A').blendingMode='ADD';},
   h=>{hold(h,'W').enabled=false;},
   h=>{hold(h,'A').outPoint+=0.03;},
   h=>{hold(h,'W').removeTrackMatte();},
   h=>{hold(h,'W').outPoint=layer(h,foils[2]).outPoint;},
   h=>{hold(h,'A').setTrackMatte(layer(h,'Dove · 窗口 A'),'ALPHA_INVERTED');},
   h=>{layer(h,foils[2]).removeTrackMatte();},
   h=>{layer(h,foils[0]).removeTrackMatte();},
   h=>{layer(h,'Dove · 窗口').outPoint-=h.out().frameDuration;},
   h=>{hold(h,'W').moveToBeginning();},
   h=>{op(h,hold(h,'A')).expressionEnabled=false;},
   h=>{op(h,hold(h,'A')).expression='value+0;';},
   h=>{layer(h,foils[0]).blendingMode='NORMAL';}
 ]){
  const h=rig('pip',false,neutral);mutate(h);const c=h.layer().comment;
  a.equal(h.send({master:4}).code,'OWNERSHIP_CONFLICT');a.equal(h.layer().comment,c);
 }
});
// The failed adjustment-layer experiment lives in the bca35d06 snapshot.
// In a collapsed OUT even a fully opaque adjustment does not see the main
// comp through Set Channels. Inserting this graph can erase the picture.
function checkAbsent(h){
 for(const name of ['Dove · 实时','Dove · 后期']){
  const list=layer(h,name).property('ADBE Effect Parade');
  for(let i=1;i<=list.numProperties;i++)a.doesNotMatch(list.property(i).name,/Source Alpha/);
 }
 a.equal(h.meta().vrAlpha?.side,undefined);a.equal(h.meta().vrAlpha?.post,undefined);
}
test('do not insert a self-reading alpha layer on a new, dormant or copied RGB path',()=>{
 const h=rig('match',false,neutral,{vr:true});
 checkAbsent(h);
 for(const patch of [{rgb:55},{lensCA:50},{master:5},{blur:9},{finishHighlights:1},{finishHighlights:0},{rgb:0,lensCA:0}]){
  h.apply(patch);h.e.reconnect();checkAbsent(h);
 }
});
test('rebuilding a gradient with both dispersion controls keeps its source alpha path',()=>{
 const h=rig('gradientwipe',false,{...neutral,rgb:61,lensCA:80},{vr:true,adapter:'gradientwipe'});
 a.ok(h.prop('Dove · 实时','色彩分离').enabled);a.ok(h.prop('Dove · 后期','边缘色散').enabled);
 h.apply({master:23});h.apply({master:5});inspect(h,[true,true,false],true);
 h.apply({flow:9});checkAbsent(h);
});
test('unreleased alpha experiments are protected on edit and refresh, uninstantiated entries are harmless',()=>{
 for(const trial of [{version:1,side:{on:1}},{version:1,post:{on:0}},{version:2},{version:1}]){
  const h=rig('match',false,{...neutral,rgb:80},{vr:true}),m=h.meta();
  m.vrAlpha=trial;h.e.g.DoveBridge.save(h.layer(),m);
  const before=h.layer().comment;
  if(trial.version===1&&!trial.side&&!trial.post){h.apply({master:3});checkAbsent(h);continue;}
  a.equal(h.send({master:37}).code,'OWNERSHIP_CONFLICT');
  a.equal(h.e.refresh(h.layer().id,h.e.c.id).code,'OWNERSHIP_CONFLICT');
  a.equal(h.layer().comment,before);
 }
});

test('a captured aperture uses one replacement weight after the edit and interpolates each shot in its own trim',()=>{
 const h=rig('pip',false,neutral),m=h.meta(),fd=h.out().frameDuration;
 const calc=(expr,time,value,peak)=>require('node:vm').runInNewContext(expr,{Math,time,thisComp:{
  layer:n=>{a.equal(n,'Dove Control');return{effect:id=>{a.equal(id,'M');return()=>({valueOf:()=>value,valueAtTime:()=>peak});}};}
 }});
 a.equal(m.fineClock,1);a.equal(m.windowCoverage,1);
 const act=op(h,layer(h,'Dove · 实时')).expression;
 const face=foils.map(t=>layer(h,t));
 for(const weight of [0,1,25,50,75,99,100]){
  const row=[m.cut-fd,m.cut,m.cut+fd];
  for(const [j,time] of row.entries()){
   a.ok(Math.abs(calc(act,time,weight,weight)-(j===0?weight:0))<1e-6);
   for(const i of [0,2])a.ok(Math.abs(calc(op(h,face[i]).expression,time,weight,weight)-weight)<1e-6);
   for(const [s,code] of m.sideClock.entries()){
    const base=m.running.first;
    const origin=s?Math.max(m.cut,time):Math.min(m.cut-fd,time);
    const at100=base+calc(code,time,100,100),v=base+calc(code,time,weight,60);
    const t=origin+(at100-origin)*weight*Math.max(weight,60)/10000;
    a.ok(Math.abs(v-t)<1e-7);
    a.ok(s?v>=m.cut-1e-6&&v<=m.window[1]+1e-6:v>=m.window[0]-1e-6&&v<=m.cut-fd+1e-6);
   }
  }
 }
});
