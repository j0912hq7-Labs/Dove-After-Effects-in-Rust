'use strict';
// Explicit local AE test branch only. Do not run alongside any other host driver.
//   node qa/studio-cam-native.cjs ae501 run c1 plain        all 17 flat cards
//   node qa/studio-cam-native.cjs ae501 run c2 once         dollyZoom, one-shot foreground only
//   node qa/studio-cam-native.cjs ae501 run c3 depth        one-shot foreground, then add depth, lens, fog, off
//   node qa/studio-cam-native.cjs ae501 run c4 depthonly    push, then add depth without a subject
// Any individual ID may replace plain. A fresh tag requires the original fixture branch.
const a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),bench=require('./studio-cam-bench.cjs');
const {cameraInfo,mediaProof,validateGraph,compareFrames}=require('./studio-cam-graph.cjs');
function routes(group){
 const all=disk.pick('camera');a.equal(all.length,17);
 const split=['once','depth'].includes(group),depth=['depth','depthonly'].includes(group);
 a(['plain','once','depth','depthonly',...all.map(c=>c.id)].includes(group));
 const cards=group==='plain'?all:disk.pick(split?'dollyZoom':depth?'push':group);
 return {split,depth,cards};
}
function switches(scope,title){
 const root=document.getElementById(scope);
 if(!root)throw Error('missing switch group');
 const list=Array.from(root.querySelectorAll('.setting')).filter(n=>n.querySelector('.label')&&n.querySelector('.label').textContent===title);
 if(list.length!==1)throw Error('expected a single switch '+title);
 const btn=list[0].querySelector('button[role=switch]');
 let e=btn,parts=[];
 while(e!==root){
  if(!e||!e.parentNode)throw Error('switch was detached');
  parts.unshift(':nth-child('+(Array.from(e.parentNode.children).indexOf(e)+1)+')');e=e.parentNode;
 }
 return {selector:'#'+scope+' > '+parts.join(' > '),on:btn.getAttribute('aria-checked')==='true'};
}
// A function string evaluated by the parent resolves "document" there. Pass the iframe document explicitly.
function switchExpr(b,scope,title){
 return '(function(document){return ('+switches.toString()+')('+JSON.stringify(scope)+','+JSON.stringify(title)+');})('+b.cw+'.document)';
}
const readSwitch=(b,scope,title)=>b.h.js(switchExpr(b,scope,title));
async function setSwitch(b,scope,title,value){
 const expr=switchExpr(b,scope,title),was=await b.h.js(expr);
 if(was.on!==value){
  await b.cameraClick(was.selector);
  await b.h.until('('+expr+').on==='+value,15000);
 }
 return was.on;
}
async function camPage(b,page){
 const selector=page==='library'?'camera':page;
 if(await b.h.js(b.cw+'.DovePanelInfo().page')!==page)await b.h.click('.rail [data-page="'+selector+'"]');
 await b.h.until('DoveShell.info().module==="camera"&&'+b.cw+'.DovePanelInfo().page==='+JSON.stringify(page));
}
async function defaults(b,restore=null){
 await camPage(b,'settings');
 const was={};
 for(const [key,title] of [['split','主体分层'],['layers','深度分层']]){
  was[key]=await setSwitch(b,'settingsBody',title,restore?restore[key]:false);
 }
 await camPage(b,restore?'adjust':'library');
 return was;
}
async function enterCamera(b,key,value){
 a(['amount','focal','fog','lensBlur'].includes(key));a(Number.isInteger(value));
 const d=b.cw+'.document',selector='#groups [data-param="'+key+'"] input.val';
 await b.cameraClick(selector);
 a(await b.h.js('('+d+'.activeElement==='+d+'.querySelector('+JSON.stringify(selector)+'))'),'field does not own focus');
 await b.h.js(d+'.activeElement.select()');await b.h.call('Input.insertText',{text:String(value)});
 for(const type of ['rawKeyDown','keyUp'])await b.h.call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
}
async function cameraReady(b,exp,ms=30000){
 const end=Date.now()+ms,expr='(()=>{const w='+b.cw+',d=w.document,m=w.DovePanelInfo();'+
  'return {ui:m,busy:d.getElementById("sync").classList.contains("is-busy"),error:d.getElementById("sync").classList.contains("is-err"),'+
  'veil:!d.getElementById("veil").hidden,toast:d.getElementById("toast").textContent,'+
  'bindings:Array.from(d.querySelectorAll("#groups [data-param]")).map(r=>r.dataset.param)};})()';
 let p;
 do{
  p=await b.h.js(expr);a(!p.ui.locked&&!p.veil&&!p.error,'camera unavailable '+p.toast);
  if(!p.busy&&!p.ui.progress&&p.ui.bound&&p.ui.mode===exp.mode&&p.ui.page==='adjust'&&
     (!exp.key||(exp.key==='amount'?p.ui.params:p.ui.rigParams)[exp.key]===exp.value)&&
     (exp.depth==null||['fog','lensBlur'].every(k=>p.bindings.includes(k)===exp.depth))){
    await b.h.wait(175);await b.idle(60000);
    return p;
  }
  await b.h.wait(120);
 }while(Date.now()<end);
 throw Error('No confirmed camera state. Stop without resending. '+JSON.stringify({exp,mode:p?.ui?.mode,toast:p?.toast}));
}
async function readBound(b,mode){
 const p=await b.idle(),s=await b.current(false),target=bench.targetOf(b.card,s,b.prepared),source=b.prepared.source.find(v=>v.label==='B').id;
 a.equal(p.comp,s.id);a.equal(p.frame,18);a(p.moving&&p.camera?.bound);
 a.equal(p.camera.mode,mode);
 const snap={p,s,target},m=await b.local(cameraInfo,snap,{source});
 a.equal(m.id,target.id);a.equal(m.uid,target.uid);a.equal(m.source,source);a.equal(m.type,b.card.type);
 a.equal(m.params.durationFrames,12);
 a.equal(p.camera.bound,mode==='cam-rig'?m.rig:m.id,'the active inspector is not controlling the checked lens');
 if(mode==='cam-move')a.equal(p.camera.params.amount,m.params.amount);
 for(const key of ['focal','parallax','lensBlur','fog','layers'])a.equal(p.camera.rigParams[key],m.rp[key],key);
 return {snap,m,source};
}
function sameRig(a0,m){
 for(const key of ['id','uid','rig','rigUid','scene','source','type'])a.equal(a0[key],m[key],key);
 a.deepEqual(a0.masks,m.masks,'committed foreground was replaced');
}
async function choose(b,plan,split){
 await b.cameraClick(plan.selector);
 if(b.card.id!=='dollyZoom')return null;
 const d=b.cw+'.document',visible='!!'+d+'.querySelector("#cameraChoice:not([hidden]) #lensPrimary")';
 await b.h.until(visible);
 const title=await b.h.js(d+'.getElementById("cameraChoice").textContent');
 a(/仅本次分层/.test(title)&&/仅用平面/.test(title)&&/取消/.test(title)&&/前后景/.test(title),'incomplete planar warning');
 await b.cameraClick('#lensCancel');await b.h.until('!('+visible+')');
 await b.idle();a.deepEqual(await b.current(true),b.prepared,'cancellation changed the scene');
 await b.cameraClick(plan.selector);await b.h.until(visible);
 a.equal(await b.h.js(d+'.getElementById("cameraChoice").textContent'),title);
 await b.cameraClick(split?'#lensPrimary':'#lensFlat');
 return {title,choice:split?'once':'flat',cancelUnchanged:true};
}

function compareSequence(aFrames,bFrames){
 a.deepEqual(Object.keys(aFrames),Object.keys(bFrames));
 const rows=Object.keys(aFrames).map(key=>({frame:Number(key),...compareFrames(aFrames[key],bFrames[key])}));
 return {rows,peakChanged:Math.max(...rows.map(q=>q.changed)),peakVisible:Math.max(...rows.map(q=>q.visible)),
  peakError:Math.max(...rows.map(q=>q.peak)),alphaLoss:rows.reduce((sum,q)=>sum+q.alphaLoss,0)};
}
function verifyDelta(result,expect,scope){
 a.equal(result.alphaLoss,0,scope+' lost alpha');
 if(expect==='visible')a(result.peakVisible>0,scope+' has no visible change');
 if(expect==='same')a.equal(result.peakChanged,0,scope+' failed to restore the same decoded pixels');
}
async function exercise(b,saved){
 const route=routes(b.context.group),source=b.prepared.source.find(v=>v.label==='B').id;
 const card=b.card,plainDolly=card.id==='dollyZoom'&&!route.split;
 const inspect=[21,24,27,29],all=Array.from({length:12},(_,k)=>18+k);
 const pickFrames=(paths,ids)=>Object.fromEntries(ids.map(k=>[k,paths[k]]));
 async function record(label,ids,snap){
  const files={};
  for(const k of ids)files[k]=await b.snapshot(label,k,snap);
  return files;
 }
 // A stopped process never sends a control twice. This graph test is deliberately
 // single-use for an unfinished card because each measurement depends on the last edit.
 a(!b.prior('apply'),'partial exercise, inspect the last receipt before a fresh branch');
 const clean=await record('original',all,null);
 const applied=await b.once('apply',{id:card.id,split:route.split},async()=>{
  const plan=await b.configure();a(plan.cam);
  const warning=await choose(b,plan,route.split);
  const ui=await cameraReady(b,{mode:'cam-move',depth:false},300000);
  const {m}=await readBound(b,'cam-move');
  validateGraph(m,source,{split:route.split,depth:false});
  const preferences=saved.get(card.id);a(preferences);
  if(route.split)a(m.rp.parallax>0);
  return {m,warning,preferences,bindings:ui.bindings,toast:ui.toast,masks:mediaProof(b.h.out,m,'masks')};
 });
 const first=applied.m;
 let last=first,mode='cam-move',hasDepth=false;
 async function now(){
  const {snap,m}=await readBound(b,mode);sameRig(first,m);
  validateGraph(m,source,{split:route.split,depth:hasDepth});
  for(const param of ['amount','durationFrames'])a.equal(m.params[param],last.params[param]);
  for(const param of ['focal','fog','lensBlur','layers'])a.equal(m.rp[param],last.rp[param]);
  return snap;
 }
 const created=await record('created',all,await now());
 const report={card:card.id,group:b.context.group,initial:compareSequence(clean,created)};
 async function number(label,key,value){
  if(key==='amount')a.equal(mode,'cam-move');
  const result=await b.once(label,{kind:mode,key,value,uid:first.uid},async()=>{
   await now();await enterCamera(b,key,value);
   await cameraReady(b,{mode,key,value,depth:hasDepth});
   const {m}=await readBound(b,mode);sameRig(first,m);
   validateGraph(m,source,{split:route.split,depth:hasDepth});
   a.equal((key==='amount'?m.params:m.rp)[key],value);
   return {m};
  });
  last=result.m;return last;
 }
 const base=pickFrames(created,inspect),reference=pickFrames(clean,inspect);
 await number('amplitude-high','amount',93);
 const high=await record('high',inspect,await now());
 report.amplitude=compareSequence(base,high);
 await number('amplitude-zero','amount',0);
 report.zero=compareSequence(reference,await record('zero',inspect,await now()));
 await number('amplitude-return','amount',first.params.amount);
 report.restored=compareSequence(base,await record('restored',inspect,await now()));
 if(card.id==='dollyZoom'||route.depth||card.id==='push'){
  const alternate=first.rp.focal===80?40:80;
  const changed=await number('focal-change','focal',alternate);
  a(changed.samples.some((s,i)=>Math.abs(s.zoom-first.samples[i].zoom)>.01),'actual focal expression did not change');
  report.focal=compareSequence(base,await record('focal',inspect,await now()));
  await number('focal-restore','focal',first.rp.focal);
  report.focalRestore=compareSequence(base,await record('focal-restored',inspect,await now()));
 }
 if(route.depth){
  const depth=await b.once('depth-on',{uid:first.uid,rig:first.rig},async()=>{
   await now();
   const sw=await readSwitch(b,'groups','深度分层');a(!sw.on);
   await b.cameraClick(sw.selector);
   await cameraReady(b,{mode:'cam-rig',depth:true},300000);
   const {m}=await readBound(b,'cam-rig');sameRig(first,m);
   validateGraph(m,source,{split:route.split,depth:true});
   return {m,files:mediaProof(b.h.out,m,'depth')};
  });
  hasDepth=true;mode='cam-rig';last=depth.m;
  const layered=await record('depth',inspect,await now());report.depth=compareSequence(base,layered);
  await number('blur-42','lensBlur',42);
  const blurred=await record('blur',inspect,await now());report.blur=compareSequence(layered,blurred);
  await number('fog-85','fog',85);
  const fogged=await record('fog',inspect,await now());report.fog=compareSequence(blurred,fogged);
  const disabled=await b.once('depth-off',{uid:first.uid,rig:first.rig},async()=>{
   await now();a((await readSwitch(b,'groups','深度分层')).on);
   await b.cameraClick((await readSwitch(b,'groups','深度分层')).selector);
   const ui=await cameraReady(b,{mode:'cam-rig',depth:false});
   const {m}=await readBound(b,'cam-rig');sameRig(first,m);
   validateGraph(m,source,{split:route.split,depth:false});
   a.deepEqual(mediaProof(b.h.out,depth.m,'depth'),depth.files,'depth output changed after disabling');
   return {m,bindings:ui.bindings};
  });
  hasDepth=false;last=disabled.m;
  report.depthOff=compareSequence(base,await record('off',inspect,await now()));
 }
 await b.once('settings-restored',{original:applied.preferences},async()=>{
  await now();a.deepEqual(mediaProof(b.h.out,last,'masks'),applied.masks);
  const atEnd=await defaults(b,applied.preferences);
  a.deepEqual(atEnd,{split:false,layers:false},'per-shot choice escaped into defaults');
  const end=await now();a.deepEqual(end.target,bench.targetOf(card,end.s,b.prepared));
  return {atEnd,restored:applied.preferences};
 });
 await b.once('comparison',{uid:first.uid},async()=>report);
 verifyDelta(report.initial,'measured','initial');
 verifyDelta(report.amplitude,plainDolly?'same':'visible','amplitude 93');
 verifyDelta(report.zero,'same','amplitude 0');verifyDelta(report.restored,'same','restored amplitude');
 if(report.focalRestore)verifyDelta(report.focalRestore,'same','restored focal length');
 if(route.depth){
  verifyDelta(report.depth,'measured','depth planes');verifyDelta(report.blur,'visible','lens 42');
  verifyDelta(report.fog,'visible','fog 85');verifyDelta(report.depthOff,'same','depth off');
 }
}
function options(op,tag,group){
 const saved=new Map(),{cards}=routes(group);
 return {opts:{op,tag,group,cards,twins:false,defaults:async b=>saved.set(b.card.id,await defaults(b))},
         run:b=>exercise(b,saved)};
}
module.exports={routes,options,exercise,switches,compareSequence,verifyDelta,setSwitch,camPage,cameraReady,defaults,readBound,sameRig};
if(require.main===module){
 const [op,tag,group='plain']=process.argv.slice(3),{opts,run}=options(op,tag,group);
 bench.launch(opts,run);
}
