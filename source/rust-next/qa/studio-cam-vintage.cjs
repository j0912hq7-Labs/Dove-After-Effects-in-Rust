'use strict';
// Sole operator only. For a different frozen build, run against a new label.
// node qa/studio-cam-vintage.cjs ae501 status vr1 push <content>
// node qa/studio-cam-vintage.cjs ae501 run    vr1 push <content>
// node qa/studio-cam-vintage.cjs ae501 check  vr1 push <content>    disk only
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),bench=require('./studio-cam-bench.cjs');
const kit=require('./studio-cam-vintage-fixture.cjs'),cam=require('./studio-cam-native.cjs');
const graph=require('./studio-cam-graph.cjs'),roto=require('./studio-roto-native.cjs');
const png=require('../Dove/js/png.js');
const signature=x=>disk.sha(JSON.stringify(x));
const groups=[['Dove','fixture 德芙画面'],['Roto','fixture 德芙Roto'],['Cam','fixture 德芙运镜']];
function resources(out){
 const sets={};
 for(const [prefix,folder] of groups){
  const base=path.join(out,folder),members=sets[prefix]=[];
  if(!fs.existsSync(base))continue;
  disk.child(out,[]);const st=fs.lstatSync(base);a(st.isDirectory()&&!st.isSymbolicLink());
  for(const rec of fs.readdirSync(base,{withFileTypes:true})){
   a(!rec.isSymbolicLink(),'linked temporary path');
   if(!rec.isDirectory())continue;
   a(rec.name.startsWith(prefix+'_')&&/^[A-Za-z]+_[0-9a-z]+$/.test(rec.name));
   members.push(rec.name);
  }
  members.sort();
 }
 return sets;
}
function ownership(out,card,before,after,art){
 const expected={Dove:[],Roto:[],Cam:[]};
 if(card.kind==='roto'){
  const data=art.meta;a.match(data.uid,/^Roto_[a-z0-9]+$/);a(data.sequence);
  const shot=path.basename(data.sequence);a.match(shot,/^Dove_[a-z0-9]+$/);
  a.equal(path.resolve(data.sequence),path.join(out,groups[0][1],shot));
  a.equal(path.resolve(data.dir),path.join(out,groups[1][1],data.uid,'out'));
  expected.Dove=[shot];expected.Roto=[data.uid];
 }else if(card.reference.split){
  const cue=art.m.rigUid;a.match(cue,/^Cam_[a-z0-9]+$/);
  a.equal(art.masks?.directory,cue);expected.Cam=[cue];
 }
 for(const [prefix] of groups){
  for(const id of expected[prefix])a(!before[prefix].includes(id),'attempt to reuse an earlier output '+id);
  a.deepEqual([...before[prefix],...expected[prefix]].sort(),after[prefix],'unexpected resource directory change '+prefix);
 }
 return {before:signature(before),after:signature(after),counts:Object.fromEntries(groups.map(([key])=>[key,before[key].length])),fresh:expected};
}
function tools(cfg){
 const files={};
 for(const file of ['studio-cam-vintage','studio-cam-vintage-fixture','studio-cam-vintage-audit','studio-cam-native','studio-cam-graph',
  'studio-cam-bench','studio-cam-ruler','studio-roto-native','studio-ledger','studio-assets','controls','native-lib']){
  files[file]=disk.sha(fs.readFileSync(path.join(__dirname,file+'.cjs')));
 }
 const active={};
 for(const key of ['wasm/vision.wasm','wasm/engine.wasm','jsx/camera.jsx','jsx/roto.jsx','jsx/host.jsx','js/panel.js','js/camera-panel.js']){
  const h=cfg.installed[key];a.match(h,/^[a-f0-9]{64}$/);
  active[key]=h;
 }
 a.equal(active['wasm/vision.wasm'],disk.sha(fs.readFileSync(path.join(__dirname,'../Dove/wasm/vision.wasm'))),
   'the Roto output checker must match the installed helper binary');
 return {files,active,installed:signature(cfg.installed)};
}
// Extract only the three default lens values. No profile or preference files are read.
function lens(document){
 const body=document.getElementById('settingsBody');
 const fields=Array.from(body.querySelectorAll('.row input[type="range"]'));
 if(fields.length!==2)throw Error('unrecognized default lens settings');
 const edge=Array.from(body.querySelectorAll('.setting .seg button')).filter(r=>r.classList.contains('is-active'));
 if(edge.length!==1||!['镜像','推近'].includes(edge[0].textContent))throw Error('unknown edge policy');
 return {focal:Number(fields[0].value),parallax:Number(fields[1].value),edge:edge[0].textContent==='镜像'?0:1};
}
async function preferences(b,config,restore=false){
 await cam.camPage(b,'settings');
 const lensValues=await b.h.js('(function(document){return ('+lens.toString()+')(document);})('+b.cw+'.document)');
 a.deepEqual(lensValues,{focal:40,parallax:50,edge:0},'ruler requires the original 40 mm, 50% parallax, mirror edges');
 const was={};
 for(const [key,title] of [['split','主体分层'],['layers','深度分层'],['blur','运动模糊']]){
  a.equal(typeof config[key],'boolean');
  was[key]=await cam.setSwitch(b,'settingsBody',title,config[key]);
 }
 await cam.camPage(b,restore?'adjust':'library');
 return {was,lens:lensValues};
}
function clean(frame,file){
 disk.regular(file);const data=fs.readFileSync(file);a(png.complete(data));
 const img=png.decode(data);a.deepEqual([img.width,img.height,img.depth,img.channels],[640,360,8,4]);
 const expected=kit.ruler.expected(frame);
 a.equal(Buffer.compare(img.data,expected),0,'the unprocessed scene does not match 2.8.5 at frame '+frame);
 return disk.sha(img.data);
}
async function exercise(b,defaults){
 const {card,prepared,context,once,snapshot,prior,h}=b;
 const rec=card.reference,isCam=card.kind==='camera',stage={split:!!rec.split,layers:false,blur:false};
 a(context.vintage&&context.input===kit.inputDigest);a(!prior('apply'),'never replay an unfinished applied card');
 const original=[];
 for(let i=rec.first;i<=rec.last;i++)original.push(clean(i,await snapshot('original',i)));
 const created=await once('apply',{comp:prepared.id,original,settings:isCam?stage:null},async()=>{
  const before=resources(h.out),plan=await b.configure();a.equal(plan.cam,isCam);a.equal(plan.frame,rec.cti);
  a.deepEqual(await b.current(true),prepared);
  let art;
  if(isCam){
   const prefs=defaults.get(card.id);a(prefs);
   await b.cameraClick(plan.selector);
   const ready=await cam.cameraReady(b,{mode:'cam-move',depth:false},360000);
   const snap=await b.state(12),source=prepared.source[0].id;
   a.equal(prepared.source[0].label,'A');a.equal(snap.p.camera.mode,'cam-move');
   const m=await b.local(graph.cameraInfo,snap,{source});
   const restore=await preferences(b,prefs.was,true);a.deepEqual(restore.was,stage);
   a.equal(m.source,source);a.equal(m.id,snap.target.id);a.equal(m.uid,snap.target.uid);
   a.equal(m.type,card.type);a.equal(m.rp.blur,0);a.equal(m.rp.focal,40);a.equal(m.rp.edge,0);
   a.equal(m.rp.parallax,50);a.equal(m.rp.dof,0);
   graph.validateGraph(m,source,{split:stage.split,depth:false});
   const masks=graph.mediaProof(h.out,m,'masks',true);
   art={target:snap.target,m,masks,preferences:prefs,restore,bindings:ready.bindings,toast:ready.toast};
  }else{
   await h.click(plan.selector);
   await roto.finish(b,null,12);
   art=await roto.capture(b,12,null);
   a.deepEqual(art.meta.source,prepared.source.map(s=>s.id));
   a.deepEqual(art.meta.window.map(t=>Math.round(t*30)),[54,65]);
  }
  const after=resources(h.out),directories=ownership(h.out,card,before,after,art);
  return {...art,directories};
 });
 const shot=await b.state(12);a.deepEqual(shot.target,created.target);
 for(let i=rec.first;i<=rec.last;i++)await snapshot('created',i,shot);
 const end=await b.state(12);a.deepEqual(end.target,created.target);
 await once('verified',{comp:prepared.id},async()=>{
  a.equal(signature(resources(h.out)),created.directories.after);
  return {uid:end.target.uid,mark:prepared.mark,params:end.s.effects[0].params};
 });
}
function options(id,op,tag,group,content){
 a.equal(id,'ae501');a(['run','status','check'].includes(op));a.match(tag,/^vr[a-z0-9-]{1,14}$/);
 a.match(content,/^[a-f0-9]{8}$/);
 const cfg=disk.config(id);
 if(op!=='check')a.equal(cfg.content,content,'wrong active content');
 const plan=kit.sources(),cards=kit.selection(group,plan),defaults=new Map();
 const opts={op,tag,group,content,cards,twins:false,vintage:true,tool:op==='check'?null:tools(cfg),
   defaults:async b=>defaults.set(b.card.id,await preferences(b,{split:!!b.card.reference.split,layers:false,blur:false}))};
 return {opts,cfg:{...cfg,content},run:b=>exercise(b,defaults)};
}
module.exports={options,exercise,lens,preferences,resources,ownership,clean,tools};
if(require.main===module){
 a.equal(process.argv.length,7,'ae501 status|run|check vr... all|camera|plain|roto|<id> <content>');
 const {opts,cfg,run}=options(...process.argv.slice(2));
 if(opts.op==='check'){
  require('./studio-cam-vintage-audit.cjs').summarize(cfg,opts).catch(e=>{console.error(e.stack);process.exitCode=1;});
 }else bench.launch(opts,run);
}
