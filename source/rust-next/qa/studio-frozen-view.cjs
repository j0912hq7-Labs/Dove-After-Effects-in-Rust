'use strict';
// Single source of geometry checks for offline demo and read-only active CEP.
// The inspect command contains no evalScript, keyboard, mouse, reload or resize.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),importer=require('./studio-import.cjs');
const src=path.resolve(__dirname,'../Dove');
function frozen(id,content){
 a.equal(id,'ae501');a.match(content,/^[a-f0-9]{8}$/);
 const cfg=d.config(id),proof=d.child(path.dirname(path.dirname(d.base)),[id]);a.equal(path.resolve(cfg.proof),proof);
 const seal=importer.sourceOf(cfg,content,{files:{}}),slot=seal.slot;
 a.match(slot,/^hot-\d+$/);
 const proofFile=path.join(d.child(proof,[slot]),'frozen.json');d.regular(proofFile);
 const raw=fs.readFileSync(proofFile);a.equal(d.sha(raw),seal.seal);
 const r=JSON.parse(raw);a.equal(r.content,content);a.equal(r.build,'com.local.dove.rust/3.4.0');
 const release=d.child(cfg.output,['staged-'+slot.slice(4)]);
 const alternates=fs.readdirSync(cfg.output).filter(x=>/^staged-\d+$/.test(x)).map(x=>[x,d.child(cfg.output,[x])]);
 const media=new Map(),selected={},mismatch=[];
 for(const [key,sha] of Object.entries(r.snap)){
  a.match(key,/^[\w-]+(?:\/[\w-]+)*(?:\.[\w-]+)*$/);a.match(sha,/^[a-f0-9]{64}$/);
  for(const [kind,root] of [['stage',release],['source',src],...alternates]){
   const parts=key.split('/'),leaf=parts.pop();
   if(!fs.existsSync(path.join(root,key)))continue;
   const filename=path.join(d.child(root,parts),leaf);
   d.regular(filename);const data=fs.readFileSync(filename);
   if(d.sha(data)!==sha)continue;
   media.set(key,data);selected[key]=kind;break;
  }
  if(!media.has(key))mismatch.push(key);
 }
 a.deepEqual(mismatch,[],'no exact frozen source for these files');
 return {media,identity:{build:r.build,content,slot,seal:seal.seal,snap:r.snap,selected}};
}
function schemas(media){
  // Read frozen metadata only. No app, file, network, host transport or footage is exposed.
  // Curve defaults are never read by the layout fixture. clean returns the default array unchanged.
  const vm=require("node:vm"),env=vm.createContext({});vm.runInContext("var $={global:{DoveCuts:{version:'3.4.0'},DoveCurve:{clean:function(p){return p}},DoveBridge:{tools:{}},DoveJSON:JSON}}",env);
  const files=['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx','jsx/native-extra33.jsx','jsx/adapter33.jsx'];
  for(const file of files)vm.runInContext(media.get(file).toString(),env,{filename:file,timeout:1000});
  const api=env.$.global,fx=api.DoveStack.definitions();
  const out={fx:fx.types,fxOrder:fx.order,adapters:api.DoveAdapter.definitions()};
  for(const kind of ['plain','mask']){
    const adapter={type:'timeslice',bandVersion:1,params:{},bandMask:kind==='mask'};
    const defs=api.DoveAdapter.info({adapter}).defs;
    for(const def of defs)adapter.params[def[0]]=def[4];
    out[kind]=api.DoveAdapter.info({adapter});
    a.equal(out[kind].defs.some(v=>v[0]==='bandProtect'),kind==='mask');
  }
  return JSON.parse(JSON.stringify(out));
}
function inspect(){
 var one=function(s,root){return (root||document).querySelector(s);};
 var list=function(s,root){return Array.from((root||document).querySelectorAll(s));};
 var p=DovePanelInfo(),s=DoveStudioState(),layer=s.bound,act=document.activeElement;
 var page=document.getElementById('page-'+p.page);
 var viewport=page&&page.getBoundingClientRect();
 var host=window.DoveRust&&DoveRust.details&&DoveRust.details();
 var r1=function(v){return Math.round(v*10)/10;};
 function stable(e){
  if(!e||!e.getClientRects().length)return null;
  var box=e.getBoundingClientRect();if(!box.width||!box.height)return null;
  var x=box.left+box.width/2,y=box.top+box.height/2,hit=document.elementFromPoint(x,y);
  var t=page&&page.contains(e)?viewport.top:0,b=page&&page.contains(e)?viewport.bottom:innerHeight;
  var contained=box.top>=t-1&&box.bottom<=b+1&&box.left>=-1&&box.right<=innerWidth+1;
  var clip=Math.max(0,Math.min(b,box.bottom)-Math.max(t,box.top))/box.height;
  return {x:r1(box.left),y:r1(box.top),w:r1(box.width),h:r1(box.height),visible:r1(clip),full:contained,
   hit:!!hit&&e.contains(hit),overflow:Math.max(0,e.scrollWidth-e.clientWidth),disabled:!!e.disabled,
   blocker:hit&&!e.contains(hit)?hit.id||String(hit.className||hit.tagName).slice(0,54):null};
 }
 function field(e){
  var input=one('input.val',e),slide=one('input[type=range]',e),lock=one('button[aria-pressed]',e);
  var info={key:e.dataset.param,number:stable(input),slider:stable(slide),lock:stable(lock),
    pinned:!!e.closest('.focus-controls'),text:input?input.value:null,step:slide&&slide.step,unit:input&&input.getAttribute('aria-valuetext')};
  return info;
 }
 var selectors=['#chip','.studio-instance','.studio-frame','.studio-title','#layers','.layer-chip.is-current',
  '#studioAddGlow','.focus-controls','#live','#peakFrame','#studioOriginal','#studioLoop','#proofPrev','#proofHome','#proofNext',
  '.track','#cardSearch','#frames','[data-page="library"]','[data-page="adjust"]','[data-signal]','[data-signal] summary','[data-finish] summary'];
 var controls={};
 selectors.forEach(function(k){controls[k]=stable(one(k));});
 var activeParam=act&&act.closest('[data-param]'),activeCard=act&&act.closest('[data-card]');
 var current=act&&act.closest('.layer-chip');
 var layerButtons=list('#layers .layer-chip'),focus=act&&{
  id:act.id||null,tag:act.tagName,type:act.type,key:activeParam&&activeParam.dataset.param,
  card:activeCard&&activeCard.dataset.card,chip:current?layerButtons.indexOf(current):null,
  number:activeParam?act.value:null,selection:activeParam?[act.selectionStart,act.selectionEnd]:null,rect:stable(act)};
 var points=list('#page-adjust [data-param]').map(field).filter(function(r){return r.number||r.slider;});
 var details=list('[data-signal]'),views=details.map(function(x){
  var labels=list('button',x);
  return {id:x.dataset.signal,open:x.open,buttons:labels.length,
    selected:labels.filter(function(b){return b.getAttribute('aria-pressed')==='true';}).length,
    visible:labels.filter(function(b){var v=stable(b);return v&&v.hit&&v.full;}).length,
    clipped:labels.filter(function(b){var v=stable(b);return v&&v.overflow>1;}).length};
 });
 var headerSize=page?{top:r1(viewport.top),bottom:r1(viewport.bottom),scroll:page.scrollTop,
  height:page.clientHeight,max:page.scrollHeight-page.clientHeight,overflow:page.scrollWidth-page.clientWidth}:null;
 return {size:[innerWidth,innerHeight,devicePixelRatio],hidden:document.hidden,page:p.page,connected:p.connected,locked:p.locked,busy:!!s.busy,
  content:host&&host.content,engine:host&&host.sha,pending:host&&host.pending,comp:s.compId,frame:s.frame,scope:s.scope,silk:s.silk,stackSetting:s.stack,
  bound:p.bound,preset:layer&&layer.preset,mode:p.mode,fx:p.fx,stack:p.stack,root:document.documentElement.scrollWidth-innerWidth,
  focus:focus,controls:controls,viewport:headerSize,layers:layerButtons.map(function(e,i){
    return {ref:p.stack[i],current:e.classList.contains('is-current'),rect:stable(e)};
  }),signal:views,fields:points,enabled:list('.studio-item:not([hidden]) [data-card]').length,
  source:document.getElementById('peakFrame')&&!document.getElementById('peakFrame').hidden?'preview':'panel',
  roll:window.matchMedia('(prefers-reduced-motion:reduce)').matches};
}
function evidence(id,content,tag,create){
 a.equal(id,'ae501');a.match(content,/^[a-f0-9]{8}$/);a.match(tag,/^[a-z][a-z0-9-]{0,20}$/);
 const cfg=d.config(id),root=d.child(cfg.output,['pending','studio-layout',content],create);
 if(create)a(!fs.existsSync(path.join(root,tag)),'fresh result key required');
 return d.child(root,[tag],create);
}
function launch([id,op,content,tag,...extra]){
 a.equal(extra.length,0);a(['inspect','status'].includes(op));
 if(op==='status'){
  const dir=evidence(id,content,tag,false),file=path.join(dir,'geometry.json');
  if(!fs.existsSync(file)){console.log('No complete readback',dir);return;}
  d.regular(file);const state=d.read(file);console.log({dir,page:state.view.page,size:state.view.size,content:state.view.content});return;
 }
 a.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const cfg=d.config(id),{identity}=frozen(id,content);a.equal(cfg.content,content);
 a.equal(cfg.extension,path.join(process.env.APPDATA,'Adobe','CEP','extensions','DoveRustLab_'+id));
 for(const [k,sha] of Object.entries(identity.snap))a.equal(cfg.installed[k],sha,k);
 const output=evidence(id,content,tag,true);
 d.save(path.join(output,'intent.json'),{content,tag,at:new Date().toISOString(),seal:identity.seal});
 const h=require('./native-lib.cjs');
 h.main(async()=>{
  const sig='JSON.stringify({content:DoveRust.details().content,pending:DoveRust.details().pending,history:DoveTransport.journal()})';
  const before=await h.js(sig),view=await h.js('('+inspect.toString()+')()'),after=await h.js(sig);
  a.equal(before,after,'request changed while observing');a.equal(view.content,content);
  a.equal(view.engine,identity.snap['wasm/engine.wasm']);a.equal(view.pending,0);
  a(view.connected&&!view.busy&&!view.locked&&!view.hidden&&view.viewport);
  a.equal(d.config(id).content,content);a.deepEqual(h.errors,[]);
  d.save(path.join(output,'geometry.json'),{at:new Date().toISOString(),seal:identity.seal,tool:d.sha(fs.readFileSync(__filename)),
   view,unchanged:true,pixels:false});console.log({output,page:view.page,size:view.size,bound:view.bound,stack:view.stack,
   focus:view.focus?.key,params:view.fields.map(r=>r.key),signals:view.signal});
 });
}
module.exports={schemas,inspect,frozen};
if(require.main===module)launch(process.argv.slice(2));
