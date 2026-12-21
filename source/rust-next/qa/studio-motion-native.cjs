'use strict';
// Explicit, isolated AE branches only. Never automatically retry an unresolved step.
// node qa/studio-motion-native.cjs ae501 run mc51 handheld
// node qa/studio-motion-native.cjs ae501 run mc52 push
// node qa/studio-motion-native.cjs ae501 run mc53 history
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const b0=require('./studio-cam-bench.cjs'),cam=require('./studio-cam-native.cjs');
const graph=require('./studio-cam-graph.cjs'),disk=require('./studio-assets.cjs');
const math=require('../Dove/js/cam-math.js');

// Called through the same content, epoch, selection, UID, layer and parameter
// proof as the rest of the camera suite. Read AE properties, never run recorded code.
function samples(x,comp,move,m){
 var lens=g.DoveCamera.rigOf(comp,m.rig),rm=lens&&g.DoveCamera.metadata(lens);
 if(!lens||!lens.enabled||!rm||lens.id!==x.rig||rm.uid!==x.rigUid||rm.sourceId!==x.source||
    rm.assets.scene!==x.scene||m.kind!=='move'||m.params.durationFrames!==12)throw Error('different move');
 var scene=p.itemByID(x.scene),cam=null,i,t,keys=[],values=[],props=[],expr=[];
 if(!(scene instanceof CompItem))throw Error('different camera scene');
 for(i=1;i<=scene.numLayers;i++)if(scene.layer(i).name==='\u5fb7\u8299 \u00b7 \u6444\u50cf\u673a'){
  if(cam)throw Error('ambiguous camera');cam=scene.layer(i);
 }
 if(!cam||!cam.enabled)throw Error('camera disabled');
 var tr=cam.property('ADBE Transform Group');
 props=[tr.property('ADBE Position'),tr.property('ADBE Orientation'),cam.property('ADBE Camera Options Group').property('ADBE Camera Zoom')];
 for(i=0;i<3;i++){
  if(!props[i]||!props[i].expressionEnabled||props[i].expressionError||!props[i].expression)throw Error('invalid expression '+i);
  expr.push(props[i].expression);
 }
 for(i=34;i<=60;i++){
  t=i/2*comp.frameDuration;
  values.push({frame:i/2,pos:props[0].valueAtTime(t,false),rot:props[1].valueAtTime(t,false),zoom:props[2].valueAtTime(t,false)});
 }
 for(i=0;i<3;i++)if(props[i].expressionError)throw Error('sampling failed at '+i);
 return {expressions:expr,values:values,window:m.window,width:rm.size[0],height:rm.size[1],layers:comp.numLayers,
  subject:rm.subject,first:move.inPoint,last:move.outPoint-comp.frameDuration,scene:scene.id};
}
function history(x,comp,move,m){
 if((x.cmd!==16&&x.cmd!==2035)||m.kind!=='move'||m.type!=='handheld'||m.params.camLoop!==1||
   Number(m.params.camRev||0)!==(x.cmd===16?1:0)||comp.numLayers!==x.layers||comp.numLayers!==4||
   !x.mark||x.mark.indexOf('card-handheld')<0||m.rig!==x.rigUid)throw Error('different undo target');
 var lens=g.DoveCamera.rigOf(comp,m.rig),meta=lens&&g.DoveCamera.metadata(lens);
 if(!lens||!lens.enabled||lens.id!==x.rig||meta.sourceId!==x.source||meta.assets.scene!==x.scene)throw Error('different lens');
 var viewer=comp.openInViewer();if(!viewer||viewer.setActive()===false)throw Error('viewer unavailable');
 app.executeCommand(x.cmd);
 return {command:x.cmd};
}
function distance(v,w,angles=false){
 if(!Array.isArray(v))return distance([v],[w],angles);
 a.equal(v.length,w.length);let result=0;
 for(let i=0;i<v.length;i++){
  a(Number.isFinite(v[i])&&Number.isFinite(w[i]));
  let delta=v[i]-w[i];if(angles)delta-=360*Math.round(delta/360);
  result=Math.max(result,Math.abs(delta));
 }
 return result;
}
function delta(x,y){
 return Math.max(distance(x.pos,y.pos),distance(x.rot,y.rot,true),distance(x.zoom,y.zoom));
}
function verify(row){
 const {m,s}=row,p=m.params;
 a.equal(s.scene,m.scene);a.equal(s.width,640);a.equal(s.height,360);
 a.deepEqual(s.window.map(v=>Math.round(v*30)),[18,29]);a.deepEqual([s.first,s.last].map(v=>Math.round(v*30)),[18,29]);
 a.equal(s.values.length,27);
 const rig={W:s.width,H:s.height,focal:m.rp.focal,parallax:m.rp.parallax,subject:s.subject};
 const move=math.extendMotion(p,{...p,hold:!!p.hold,type:m.type,enabled:true,window:s.window});
 if(move.camMotion)a.deepEqual(p.camMotion,move.camMotion);
 const body=math.expressions(rig,[move]),clean=v=>v.replace(/\r\n?/g,'\n').trim();
 const digest=parts=>disk.sha(JSON.stringify(parts.map(clean)));
 const expected=digest([body.position,body.orientation,body.zoom]);
 a.equal(digest(s.expressions),expected,'host camera expression differs');
 // Only native wiggle lacks a numerical twin. The two-sided test below
 // still verifies exact reversal of the host samples for that mode.
 const deterministic=m.type!=='handheld'||!!p.camLoop;
 let error=0;
 for(const [i,r]of s.values.entries()){
  a.equal(r.frame,17+.5*i);a.equal(r.pos.length,3);a.equal(r.rot.length,3);a(r.zoom>0);
  a.equal(delta(r,r),0);
  if(deterministic)error=Math.max(error,delta(r,math.pose(rig,[move],r.frame/30)));
 }
 if(deterministic)a(error<.025,'camera model differs '+error);
 return {digest:expected,deterministic,error:deterministic?error:null};
}
function pairing(a0,b){
 let diff=0,motion=0;
 for(let i=2;i<=24;i++){
  const f=a0.s.values[i],r=b.s.values[26-i];a.equal(f.frame+r.frame,47);
  diff=Math.max(diff,delta(f,r));motion=Math.max(motion,delta(f,a0.s.values[2]));
 }
 a(diff<.03,'wrong reverse sample '+diff);a(motion>.01,'flat camera path');
 return {diff,motion};
}
function pose(a0,b){
 let diff=0;
 for(let i=2;i<=24;i++){
  const f=a0.s.values[i],r=b.s.values[i],u=(f.frame-18)/11,gain=Math.sin(Math.PI*u);
  const d={...f,rot:f.rot.map((v,j)=>v+[b.m.params.camPitch||0,b.m.params.camYaw||0,b.m.params.camRoll||0][j]*gain)};
  diff=Math.max(diff,delta(d,r));
 }
 a(diff<.03,'wrong additive pose '+diff);
 return diff;
}
function scope(m){return {source:m.source,rig:m.rig,rigUid:m.rigUid,scene:m.scene};}
async function read(b,first){
 const {snap,m,source}=await cam.readBound(b,'cam-move');if(first)cam.sameRig(first,m);
 graph.validateGraph(m,source,{split:false,depth:false});
 for(const k of ['camRev','camLoop','camPitch','camYaw','camRoll'])a.equal(snap.p.camera.params[k]||0,m.params[k]||0,k+' UI/host mismatch');
 const s=await b.local(samples,snap,scope(m));const row={m,s};return {...row,snap,comparison:verify(row)};
}
async function expose(b,selector){
 const id=await b.h.js('('+function(d,sel){
  const e=d.querySelector(sel);if(!e)throw Error('missing camera control '+sel);
  const parent=e.closest('.body');return parent&&parent.hidden?parent.id:null;
 }.toString()+')('+b.cw+'.document,'+JSON.stringify(selector)+')');
 if(id){a.match(id,/^studioGroup-\d+$/);await b.cameraClick('.studio-disclosure[aria-controls="'+id+'"]');}
}
async function edit(b,key,value){
 const sel={camLoop:'#cam-loop',camRev:'#cam-rev',reset:'#cam-pose-reset'}[key];
 if(sel){await expose(b,sel);await b.cameraClick(sel);return;}
 a(['camYaw','camPitch','camRoll'].includes(key)&&Number.isFinite(value)&&Math.abs(value)<=45);
 const d=b.cw+'.document',field='#groups [data-param="'+key+'"] input.val';
 await expose(b,field);await b.cameraClick(field);
 a(await b.h.js(d+'.activeElement==='+d+'.querySelector('+JSON.stringify(field)+')'));
 await b.h.js(d+'.activeElement.select()');await b.h.call('Input.insertText',{text:String(value)});
 for(const type of ['rawKeyDown','keyUp'])await b.h.call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
}

async function exercise(b,saved){
 const id=b.card.id,historyOnly=b.context.group==='motion-history';
 a(['handheld','push'].includes(id));a(!b.prior('apply'),'partial sequence, inspect receipts before a fresh branch');
 const hashes={};
 for(const name of ['js/cam-math.js','js/camera-preview.js','js/motion-ui.js','js/camera-panel.js','jsx/camera.jsx']){
  const expected=disk.sha(fs.readFileSync(path.join(__dirname,'../Dove',name)));
  const actual=disk.sha(fs.readFileSync(path.join(b.h.cfg.extension,name)));
  a.equal(actual,expected,'installed model differs '+name);hashes[name]=actual;
 }
 const ready=()=>cam.cameraReady(b,{mode:'cam-move',depth:false});
 const initial=await b.once('apply',{card:id,hashes},async()=>{
  const plan=await b.configure();a(plan.cam);
  await b.cameraClick(plan.selector);await cam.cameraReady(b,{mode:'cam-move',depth:false},300000);
  const row=await read(b);a(row.m.params.amount>0);
  for(const k of ['camRev','camLoop','camPitch','camYaw','camRoll','camMotion'])a(!Object.hasOwn(row.m.params,k),k+' materialized on original move');
  const preferences=saved.get(id);a(preferences);
  return {...row,preferences};
 });
 let last=initial;
 const report={id,group:b.context.group,initial:initial.comparison,steps:[]};
 const receipts=()=>b.h.js('DoveRust.details().timings.map(x=>[x.seq,x.action,x.code])');
 async function ensure(){
  const check=await read(b,initial.m);
  a.deepEqual(check.m.params,last.m.params);a.deepEqual(check.m.rp,last.m.rp);
  a.equal(check.snap.target.proof,last.snap.target.proof);a.equal(check.comparison.digest,last.comparison.digest);
  return check;
 }
 async function step(label,key,value){
  const from=await ensure();
  const result=await b.once(label,{uid:initial.m.uid,key,value},async()=>{
   const old=await receipts(),cursor=Math.max(0,...old.map(r=>r[0]));
   await edit(b,key,value);await b.h.wait(170);await ready();
   const row=await read(b,initial.m);
   if(key==='reset'){for(const k of ['camYaw','camPitch','camRoll'])a.equal(row.m.params[k],0);}
   else a.equal(row.m.params[key],value);
   for(const k of ['amount','durationFrames','roll','seed','freq','curve'])a.deepEqual(row.m.params[k],from.m.params[k]);
   a.deepEqual(row.m.rp,from.m.rp);
   const diff=(await receipts()).filter(r=>r[0]>cursor&&r[1]==='update');
   a.equal(diff.length,1,'unexpected update count '+label);return {...row,writes:diff};
  });
  report.steps.push({label,key,value,result:result.comparison,writes:result.writes});last=result;return result;
 }
 async function record(label){
  const checked=await ensure(),frames={};
  for(const k of [18,21,24,27,29])frames[k]=await b.snapshot(label,k,checked.snap);
  return frames;
 }
 async function pop(label,cmd,expected){
  const before=await ensure();a.equal(before.s.layers,4);
  const result=await b.once(label,{uid:initial.m.uid,from:before.m.params,to:expected.m.params},async()=>{
   const reply=await b.local(history,before.snap,{...scope(before.m),layers:before.s.layers,cmd});
   a.equal(reply.command,cmd);await b.h.focus();await b.h.wait(400);
   await b.h.js(b.cw+'.dispatchEvent(new Event("focus"))');
   await b.h.until('('+b.cw+'.DovePanelInfo().params.camRev||0)==='+(expected.m.params.camRev||0),15000);
   await ready();const row=await read(b,initial.m);
   a.deepEqual(row.m.params,expected.m.params);a.equal(row.comparison.digest,expected.comparison.digest);
   a.deepEqual(row.s.values,expected.s.values);
   return {...row,command:cmd};
  });
  report.steps.push({label,command:cmd,restored:true});last=result;
 }
 if(historyOnly){
  const periodic=await step('periodic','camLoop',1),backwards=await step('reverse','camRev',1);
  report.reverse=pairing(periodic,backwards);
  await pop('undo',16,periodic);await pop('redo',2035,backwards);
 }else{
  const oldFrames=await record('original');
  if(id==='handheld'){
   await step('periodic','camLoop',1);
   report.periodic=cam.compareSequence(oldFrames,await record('loop'));
  }
  const forward=last;
  const backward=await step('reverse','camRev',1);report.reverse=pairing(forward,backward);
  const reverseFrames=await record('reverse');
  await step('yaw','camYaw',-4.5);await step('pitch','camPitch',3.5);
  const tilted=await step('roll','camRoll',6.5);
  report.pose=pose(backward,tilted);
  report.posePixels=cam.compareSequence(reverseFrames,await record('pose'));
  const zero=await step('zero','reset',0);
  a.equal(zero.comparison.digest,backward.comparison.digest);
  await step('forward','camRev',0);
  if(id==='handheld')await step('aperiodic','camLoop',0);
  a.equal(last.comparison.digest,initial.comparison.digest,'legacy expression body not restored');
  report.restore=cam.compareSequence(oldFrames,await record('end'));
 }
 await b.once('settings-restored',{preferences:initial.preferences},async()=>{
  await ensure();const atEnd=await cam.defaults(b,initial.preferences);
  a.deepEqual(atEnd,{split:false,layers:false});await ensure();return {atEnd,restored:initial.preferences};
 });
 await b.once('comparison',{uid:initial.m.uid},async()=>report);
 if(report.periodic)cam.verifyDelta(report.periodic,'visible','periodic noise');
 if(report.posePixels)cam.verifyDelta(report.posePixels,'visible','camera pose');
 if(report.restore)cam.verifyDelta(report.restore,'same','restore');
}
function options(op,tag,route){
 a(['push','handheld','history'].includes(route));a(['run','status'].includes(op));a.match(tag,/^[a-z][a-z0-9-]{1,13}$/);
 const cards=disk.pick(route==='history'?'handheld':route),saved=new Map();a.equal(cards.length,1);a.equal(cards[0].kind,'camera');
 return {opts:{op,tag,group:'motion-'+route,cards,twins:false,defaults:async b=>saved.set(b.card.id,await cam.defaults(b))},run:b=>exercise(b,saved)};
}
module.exports={samples,history,distance,delta,verify,pairing,pose,options};
if(require.main===module){
 a.equal(process.argv.length,6);a.equal(process.argv[2],'ae501');
 const {opts,run}=options(...process.argv.slice(3));b0.launch(opts,run);
}
