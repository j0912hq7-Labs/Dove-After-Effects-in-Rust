'use strict';
const vm0=require('node:vm');
const test=require('node:test');
const fs0=require('node:fs'),path0=require('node:path'),A=require('node:assert/strict');
function rustPlan(file) {
 const api=new WebAssembly.Instance(new WebAssembly.Module(fs0.readFileSync(file)),{}).exports;
 let n=0;
 function call(q){
  const bytes=Buffer.from(JSON.stringify(q));A.ok(bytes.length<=api.dove_limit());
  const input=api.dove_input();new Uint8Array(api.memory.buffer,input,bytes.length).set(bytes);
  const len=api.dove_call(bytes.length);
  const result=JSON.parse(Buffer.from(api.memory.buffer,api.dove_result(),len).toString('utf8'));
  if(!result.ok)throw new Error(result.error||'Rust plan failed');
  return result.data;
 }
 return params=>{
  const id='legacy-finish-'+(++n),identity={action:'update',revision:n};
  const issue=call({op:'issue',id,identity,mutation:true,card:'gradientwipe',params});
  call({op:'settle',id,serial:issue.serial,identity});
  return issue.params;
 };
}
const engine=rustPlan(process.env.DOVE_FINISH_WASM||path0.join(__dirname,'../Dove/wasm/engine.wasm'));
const {init}=require('../inventory/motion-harness.cjs'),{forCapture}=require('../tests/smooth-fixture.cjs');

const root=path0.resolve(__dirname,'..');
const source=name=>fs0.readFileSync(path0.join(root,name),'utf8');
const installed=fs0.existsSync(path0.join(root,'Dove/jsx/finish51.jsx'));
const part=ext=>source((installed?'Dove/'+ext+'/':'.fast/finish51/')+'finish51.'+ext);
function boot(){
 const h=init();
 function load(name,edits){
  let text=source('Dove/jsx/'+name+'.jsx');
  if(!installed)for(const [anchor,replacement] of edits){
   A.ok(text.includes(anchor),anchor);text=text.replace(anchor,()=>replacement);
  }
  vm0.runInContext(text,h.context,{filename:name+'.jsx'});
 }
 const shake='if (shake().extendMotion) shake().extendMotion(p, q);';
 load('bridge',[[shake,shake+' if(g.DoveFinish51)g.DoveFinish51.clean(p,q);']]);
 vm0.runInContext(part('jsx'),h.context,{filename:'finish51.jsx'});
 const rev='var k = comps(m), ws = weights(p, m), i, n, info = m.assets.slices;';
 const fxp='g.DoveFinish51?g.DoveFinish51.route(p):p';
 load('live',[
  [rev,rev+' if(g.DoveFinish51&&g.DoveFinish51.revision(m,k,p))return true;'],
  ['writeTextures(m, k, p, W, H);','writeTextures(m, k, '+fxp+', W, H);'],
  ['writePost(m, k, p, w, W, H);','writePost(m, k, '+fxp+', w, W, H); if(g.DoveFinish51)g.DoveFinish51.write(m,k,p,layerNamed(k.out,\'Dove \\u00b7 \\u540e\\u671f\'),P,MF);']
 ]);
 h.load('stack.jsx');h.load('adapter33.jsx');
 const oe='var oe = live.envelope(old);',panel='out.params[ak] = m.adapter.params[ak]; }';
 load('host',[[oe,'if(g.DoveFinish51)g.DoveFinish51.guard(oldMeta,live.comps(oldMeta)); '+oe],
  [panel,panel+' if(g.DoveFinish51)g.DoveFinish51.present(out);']]);
 return h;
}
function build(smooth=false,legacy=false){
 const h=boot(),id='gradientwipe',preset={id,name:'渐变擦除'},params={guideMode:0,wipeAngle:0,softness:12};
 if(legacy){h.g.DoveHeritage.guideDefs=null;h.load('adapter33.jsx');h.load('host.jsx');}
 const req={compId:h.c.id,atCti:true,frames:12,scope:'full',stack:true,preset,params,pair:true,adapter:id,picture:smooth?'sequence':'stills'};
 const prep=h.dispatch('prepare',req);A.ok(prep.ok,prep.error);
 const job=prep.data.data.job;h.flushFrames();h.panelStills(job,{depth:false});
 const data=job.rawSequence?undefined:forCapture(h,job);
 const result=h.dispatch('build',{job:job.id,compId:h.c.id,params,preset,adapter:id,data});
 A.ok(result.ok,result.error);let target=result.data;
 function edit(p,compile=true){
  const params={...p};if(Object.keys(p).some(x=>x.startsWith('gw')))h.g.DoveHeritage.guidePatch(target,params);
  const r=h.dispatch('update',{targetId:target.targetId,compId:h.c.id,params:compile?engine(params):params});
  if(r.ok)target=r.data;return r;
 }
 const host=()=>h.c._layers.find(x=>x.id===target.targetId);
 const meta=()=>h.g.DoveBridge.metadata(host());
 const comp=id=>h.project.itemByID(id);
 return {h,get target(){return target},meta,host,comp,edit};
}

function layers(t){
 const rig=t.meta().finish51;A.ok(rig&&rig.layers.length===3);
 const out=t.comp(rig.out);
 return Array.from(rig.layers,r=>out._layers.find(l=>l.id===r.id));
}
const fx=(l,i)=>l.property('ADBE Effect Parade').property(i);
const parm=(l,i,key)=>fx(l,i).property(key);
const op=l=>l.property('ADBE Transform Group').property('ADBE Opacity');
const ev=l=>parm(l,1,'ADBE Exposure2-0003');
const rot=l=>parm(l,3,'ADBE Geometry2-0007');
function exp(p,P,M,time=2){
 const box={thisComp:{layer:()=>({effect:name=>()=>({M,P}[name])})},time};
 return vm0.runInNewContext(p.expression,box);
}
function passed(t,p){const r=t.edit(p);A.ok(r.ok,JSON.stringify([p,r.code,r.error]));return r.data;}

test('the staged or installed files parse under AE ES3 and carry local definitions with no read-time edits',()=>{
 const cp=require('node:child_process');
 const src=part('jsx');
 const js="const a=require('internal/deps/acorn/acorn/dist/acorn');a.parse(require('fs').readFileSync(0,'utf8'),{ecmaVersion:3,allowReserved:'never'});";
 const pass=cp.spawnSync(process.execPath,['--expose-internals','-e',js],{encoding:'utf8',input:src});
 A.equal(pass.status,0,pass.stderr);
 const panel={},widgets=[];
 const document={createElement:tag=>({tag,setAttribute(key,v){this[key]=v;},addEventListener(key,fn){this[key]=fn;},appendChild(w){widgets.push(w);}})};
 vm0.runInNewContext(part('js'),{window:panel,document});
 const defs={};panel.DoveFinish51.register(defs);
 A.deepEqual([defs.finishExposure.min,defs.finishExposure.max,defs.finishRoll.min,defs.finishRoll.max],[-3,3,-25,25]);
 const sliders=[],events=[],p=Object.freeze({finishExposure:0,finishRoll:0,finishHighlights:0});
 let toggle,group;
 function draw(obj){
  panel.DoveFinish51.controls(()=>group=document.createElement('div'),obj,n=>{sliders.push(n);},
    (opts,x,pick,key)=>{A.equal(key,'finishHighlights');toggle=pick;return document.createElement('div');},
    (...a)=>events.push(a),()=>events.push('render'));
 }
 draw({});A.equal(events.length,0);A.deepEqual(sliders,[]);
 draw(p);A.deepEqual(sliders,['finishExposure','finishRoll']);A.equal(events.length,0);
 group.isConnected=false;toggle(1);A.equal(events.length,0);
 const next={...p};draw(next);toggle(1);toggle(1);
 A.equal(next.finishHighlights,1);A.deepEqual(events,[[true,'finishHighlights'],'render']);
});
test('Rust prepares each edit independently; untrusted deltas, stale gains and forged plans are rejected before any write',()=>{
 const h=build();const before=JSON.stringify(h.meta()),out=h.host().source;
 A.deepEqual(engine({master:0.0001}),{master:0.0001});
 for(const p of [{finishExposure:3.01},{finishHighlights:-1},{finishRoll:25.01},{finishRoll:'2'},{finishHighlights:0.5}])
   A.throws(()=>engine(p));
 for(const patch of [
  {finishExposure:1},{finishHighlights:1},{finishRoll:5},{finishExposure:true},
  {finishExposure:2,_finishExposure:[1,2,3]},
  {finishRoll:12,_finishRoll:[1,12,Math.PI/15,11]},
  {finishHighlights:1,_finishHighlights:[1,1,.022,.008,3.4,1.25,16,48]},
  {finishExposure:3,...engine({finishExposure:1}),_finishExposure:[1,3,8]}
 ]){
  const r=h.edit(patch,false);A.equal(r.ok,false);A.equal(r.code,'INVALID_PARAM');
  A.equal(h.host().source,out);A.equal(JSON.stringify(h.meta()),before);
 }
});
test('read defaults leave old metadata unchanged, first activation stages the entire graph, disabling it does not leave M or tint running',()=>{
 const t=build(),meta=t.meta(),source=t.host().source;
 for(const key of ['finishExposure','finishHighlights','finishRoll']){
  A.equal(t.target.params[key],0);A.ok(!Object.hasOwn(meta.params,key));
 }
 A.equal(meta.finish51,undefined);passed(t,{finishExposure:0,finishRoll:0,finishHighlights:0});
 A.equal(t.host().source,source);A.equal(t.meta().finish51,undefined);
 passed(t,{rgb:0,lensCA:0,finishHighlights:1});A.equal(t.meta().finish51,undefined);
 passed(t,{finishExposure:2.2});A.notEqual(t.host().source,source);
 const group=layers(t),out=t.host().source;A.deepEqual(group.map(l=>l.enabled),[true,false,false]);
 A.ok(group.every(l=>l.adjustmentLayer));A.equal(t.meta().params._finishExposure[1],2.2);
 const state=passed(t,{finishRoll:-4.2,rgb:5});A.equal(out,t.host().source);
 A.equal(state.params.finishExposure,2.2);A.ok(!Object.hasOwn(state.params,'_finishExposure'));
 A.deepEqual(group.map(l=>l.enabled),[true,true,true]);A.equal(state.flashPreview,false);
 passed(t,{finishExposure:0,finishRoll:0,finishHighlights:0});
 A.deepEqual(group.map(l=>l.enabled),[false,false,false]);A.equal(t.host().source,out);
 for(const k of Object.keys(t.meta().params))A.ok(!/^_?finish/.test(k));
});
test('real Rust plan + bridge + AE writer apply EV and the signed pendulum once, with projected mirrored margins and no endpoint residue',()=>{
 const t=build();passed(t,{finishExposure:-3,finishRoll:25});
 const [a]=layers(t),W=t.host().source.width,H=t.host().source.height;
 A.equal(fx(a,1).matchName,'ADBE Exposure2');
 A.equal(fx(a,2).matchName,'CC RepeTile');
 A.equal(fx(a,3).matchName,'ADBE Geometry2');
 A.equal(parm(a,2,'CC RepeTile-0005').value,4);
 const [t0,t1]=t.meta().window;
 for(const dt of [t0-.01,t0,t1,t1+.01])for(const p of [ev(a),op(a),rot(a)])A.equal(Math.abs(exp(p,.25,100,dt)),0);
 for(const gain of [0,1,5,15,25,50,75,99,100]){
   const k=gain/100,X=exp(rot(a),.25,gain),Y=exp(rot(a),.75,gain);
   const s=exp(parm(a,3,'ADBE Geometry2-0003'),.25,gain);
   A.ok(Math.abs(exp(ev(a),.25,gain)+3*k)<1e-8);
   A.ok(Math.abs(X-25*k)<1e-8&&Math.abs(Y+X)<1e-8);
   A.ok(Math.abs(exp(rot(a),.5,gain))<1e-8);A.ok(Math.abs(s-100-11.25*k)<1e-8);
   const cos=Math.cos(X*Math.PI/180),sin=Math.sin(X*Math.PI/180);
   const pad=[1,2,3,4].map(i=>exp(parm(a,2,'CC RepeTile-000'+i),.25,gain));
   A.equal(pad[0],pad[1]);A.equal(pad[2],pad[3]);
   A.ok((W+2*pad[0])*s/100+1e-7>=W*cos+H*sin);
   A.ok((H+2*pad[2])*s/100+1e-7>=H*cos+W*sin);
   A.equal(exp(op(a),.25,gain),gain?100:0);
 }
 for(const x of [-3,-2,-.1,.1,1,2.5,3]){passed(t,{finishExposure:x});A.equal(exp(ev(a),.5,100),x);}
 passed(t,{finishRoll:-25});A.equal(exp(rot(a),.25,100),-25);A.equal(exp(rot(a),.75,100),25);
});
test('highlights split red/blue in opposite directions at original gains; no duplicate full-frame VR dispersion or alpha key',()=>{
 const t=build(true);passed(t,{finishHighlights:1,rgb:60,lensCA:45});
 const [a,r,b]=layers(t),W=t.host().source.width,H=t.host().source.height;A.ok(!a.enabled);
 for(const [l,sign] of [[r,1],[b,-1]]){
  A.equal(t.meta().finish51.version,3);A.equal(l.preserveTransparency,false);
  A.deepEqual([1,2,3,4,5].map(n=>fx(l,n).matchName),['CC RepeTile','ADBE Geometry2','ADBE Tint','ADBE Exposure2','ADBE Set Channels']);
  for(const n of [2,sign===1?3:1]){
   A.equal(parm(l,5,'ADBE Set Channels-000'+(2*n-1)).value,l.index);
   A.equal(parm(l,5,'ADBE Set Channels-000'+(2*n)).value,n);
  }
  A.equal(parm(l,5,'ADBE Set Channels-0007').value,0);
  A.equal(parm(l,5,'ADBE Set Channels-0008').value,4);
  A.equal(parm(l,4,'ADBE Exposure2-0022').value,1);
  A.ok(Math.abs(parm(l,4,'ADBE Exposure2-0004').value+112/255)<1e-8);
   const [x,y]=exp(parm(l,2,'ADBE Geometry2-0002'),.5,50);
   A.ok(Math.abs(x-W*(.5+sign*.022*.3))<1e-7);
   A.ok(Math.abs(y-H*(.5+sign*.008*.3))<1e-7);
   A.equal(exp(parm(l,2,'ADBE Geometry2-0003'),.5,100),100+sign*3.4*.45);
   A.equal(exp(op(l),.5,50),37.5);A.equal(exp(op(l),.5,0),0);
 }
 const f=t.h.g.DoveFinish51,p=t.meta().params,q=f.route(p);
 A.equal(q.rgb,0);A.equal(q.lensCA,0);A.equal(p.rgb,60);A.equal(p.lensCA,45);
 passed(t,{finishHighlights:0});A.equal(r.enabled,false);A.equal(b.enabled,false);
 const old=t.meta().params;A.equal(f.route(old),old);A.equal(old.rgb,60);
});
test('a manual edit, unknown copied tag, lost layer or key is rejected before master, refresh and adapter updates',()=>{
 for(const mutate of [l=>ev(l).expression='5;',l=>l.comment+='?',l=>l.name+='?',l=>l.enabled=false,
  l=>l.remove(),l=>ev(l).setValueAtTime(1.9,.1),l=>l.moveToEnd()]){
  const t=build();passed(t,{finishExposure:.7,finishRoll:-10});
  const [a]=layers(t),before=t.host().comment,source=t.host().source;
  mutate(a);const r=t.edit({master:5,finishRoll:-20});
  A.equal(r.ok,false);A.equal(r.code,'OWNERSHIP_CONFLICT');A.equal(t.host().comment,before);A.equal(t.host().source,source);
  const refresh=t.h.refresh(t.target.targetId,t.h.c.id);A.equal(refresh.ok,false);A.equal(refresh.code,'OWNERSHIP_CONFLICT');
  A.equal(t.host().comment,before);A.equal(t.host().source,source);
 }
});
test('failed additions and journalled expression failures roll back before the next genuine edit',()=>{
 const t=build(),comment=t.host().comment,source=t.host().source;
 t.h.fail('effect','ADBE Exposure2');let r=t.edit({finishExposure:.8});
 A.equal(r.ok,false);A.equal(t.host().comment,comment);A.equal(t.host().source,source);
 t.h.fail('effect',null);passed(t,{finishExposure:.8,finishRoll:4});
 const [a]=layers(t),meta=t.host().comment,x=ev(a).expression,y=rot(a).expression;
 rot(a).expressionError='simulated error';r=t.edit({finishExposure:1.5,finishRoll:9});
 A.equal(r.ok,false);A.match(r.error,/simulated error/);
 A.equal(ev(a).expression,x);A.equal(rot(a).expression,y);A.equal(t.host().comment,meta);
 rot(a).expressionError='';passed(t,{master:50});passed(t,{finishRoll:14});
 A.equal(exp(rot(a),.25,100),14);
});
test('duplicated OUT is rebound by source ID and stamp; neither edits the pasted graph nor loses optics at refresh',()=>{
 const t=build();passed(t,{finishExposure:.5,finishRoll:11,finishHighlights:1,rgb:60});
 const [old]=layers(t),original=t.host().clone(t.h.c),id=original.source.id;
 passed(t,{finishExposure:1.2});const [a]=layers(t);A.notEqual(a.id,old.id);
 A.notEqual(t.host().source.id,id);A.equal(original.source.id,id);
 A.equal(exp(ev(old),.5,100),.5);A.equal(exp(ev(a),.5,100),1.2);
 const rebuilt=t.h.refresh(t.target.targetId,t.h.c.id);A.ok(rebuilt.ok,rebuilt.error);
 A.equal(rebuilt.data.params.finishRoll,11);A.equal(rebuilt.data.params.finishExposure,1.2);A.equal(rebuilt.data.params.finishHighlights,1);
});
test('native live flash and legacy constant-M fallback are both supported without an extra bell on current cards',()=>{
 const h=boot();const p=engine({finishExposure:-1,finishRoll:8,flash:60});
 const r=h.card({compId:h.c.id,atCti:true,frames:12,scope:'full',stack:true,preset:{id:'flash',name:'闪白'},params:p,pair:true,picture:'stills'});
 A.ok(r.ok,r.error);A.equal(r.data.params.finishRoll,8);A.equal(r.data.flashPreview,false);
 const host=h.c._layers.find(x=>x.id===r.data.targetId),m=h.g.DoveBridge.metadata(host);
 const k=h.g.DoveLive.comps(m),rig=m.finish51,layer=k.out._layers.find(x=>x.id===rig.layers[0].id);
 A.equal(exp(ev(layer),.35,70),-.7);
 const post=h.g.DoveBridge.tools.layerNamed(k.out,'Dove · 后期');
 const old=JSON.parse(JSON.stringify(m));delete old.envelope;k.mf='';
 h.g.DoveFinish51.write(old,k,m.params,post,'0.25','1');
 const peak=old.peak??old.cut;
 A.ok(Math.abs(exp(ev(layer),.5,100,peak)+1)<1e-7);
 A.ok(Math.abs(exp(ev(layer),.5,100,(peak+old.window[0])/2)+.5)<1e-7);
});

async function panelFixture(card){
 const {panel}=require('../tests/cep-harness.cjs'),issued=[],acks=[];
 const browser=panel({live:true,time:2,select:null,
  beforeStart(w,store,h){
   const dom=Object.getPrototypeOf(w.document);
   if(!('parentNode' in dom))Object.defineProperty(dom,'parentNode',{get(){return this.parentElement;}});
   vm0.runInNewContext(part('js'),{window:w,document:w.document});
   h.load('../js/heritage.js');h.load('heritage.jsx');h.load('stack.jsx');h.load('adapter33.jsx');h.load('host.jsx');
  }
 });
 await browser.settle();browser.card(card).click();await browser.settle();browser.focus();await browser.settle();
 const w=browser.window,st=()=>w.DoveStudioState(),groups=browser.document.getElementById('groups');
 const row=k=>groups.querySelector('[data-param="'+k+'"]');
 const num=k=>row(k).children[1],range=k=>row(k).children[2];
 const type=async(k,v)=>{const f=num(k);f.focus();f.value=String(v);f.blur();await browser.settle();};
 const host=()=>browser.host.c._layers.find(l=>l.id===st().bound.targetId);
 const meta=()=>browser.host.g.DoveBridge.metadata(host());
 return {browser,w,st,row,num,range,groups,type,host,meta,issued,acks};
}
async function attachRust(t){
 const {browser:br,w,st,issued,acks}=t,root=path0.resolve(__dirname,'../Dove'),client=fs0.readFileSync(path0.join(root,'wasm/engine.wasm'));
 const api=new WebAssembly.Instance(new WebAssembly.Module(client),{}).exports;
 const core={abi:10001,page:'test-page',alive:()=>true,digest:req=>JSON.stringify(req),dispose(){},async call(q){
  const bytes=Buffer.from(JSON.stringify(q));A.ok(bytes.length<=api.dove_limit());
  const base=api.dove_input();new Uint8Array(api.memory.buffer,base,bytes.length).set(bytes);
  const len=api.dove_call(bytes.length),r=JSON.parse(Buffer.from(api.memory.buffer,api.dove_result(),len));
  if(!r.ok)throw Error(r.error||'Rust rejected the issue');
  if(q.op==='issue')issued.push({card:q.card,keys:Object.keys(q.params),result:r.data.params});
  return r.data;
 }};
 const shell={parent:{},location:{search:''},DoveStudioState:st,DoveTransport:{build:'3.4'},setInterval(){return 1;},clearInterval(){},addEventListener(){},cep_node:{require(){return {load:async()=>core};}}};
 vm0.runInNewContext(fs0.readFileSync(path0.join(root,'js/rust-dispatch.js'),'utf8'),{window:shell,performance});
 const rust=shell.DoveRust;await rust.initialize(root,{build:'3.4',content:'b4a8e5b2'});
 let n=0;const send=w.DoveTransport.request;
 w.DoveTransport.request=async (action,payload)=>{
  if(action!=='update')return send(action,payload);
  const req={...payload,action,requestId:'finish-panel-'+(++n)};
  await rust.issue(req,true,'panel');
  try{
   const reply=await send(action,{...payload,params:req.params});
   acks.push({sent:req.params,got:reply});return reply;
  }finally{await rust.settle(req.requestId,false);}
 };
}

test('real CEP edits resolve the current card before Rust issue and preserve legacy parameter bytes and managed keys',async()=>{
 const sha=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const base=p=>Object.fromEntries(Object.entries(p).filter(([k])=>!/^_?finish/.test(k)));
 for(const id of ['flash','smart','gradientwipe','whip','bright','zoom','dark','edges','pip']){
  const t=await panelFixture(id);A.equal(t.st().bound.preset,id);
  await attachRust(t);
  const m=t.meta(),original=sha([m.params,m.adapter?.params,m.envelope]),source=t.host().source;
  A.equal(m.finish51,undefined);A.ok(!source._layers.some(x=>x.comment?.startsWith('DOVE_FINISH51|')));
  const initial=t.range('finishRoll');
  initial.emit('mousedown',{button:0});for(const v of [12,-8,0]){initial.value=String(v);initial.emit('input');}
  initial.emit('mouseup');t.browser.document.emit('mouseup',{target:initial});await t.browser.settle();
  A.equal(t.issued.length,0);A.equal(t.host().source,source);
  await t.type('finishExposure',1.7);A.equal(t.acks.length,1,id);
  A.equal(t.meta().params.finishExposure,1.7);
  A.equal(t.issued[0].card,id);A.deepEqual(t.issued[0].keys,['finishExposure']);
  A.equal(t.issued[0].result._finishExposure[1],1.7);
  const bar=t.range('finishRoll');
  bar.emit('mousedown',{button:0});for(const n of [8,-5,-12]){bar.value=String(n);bar.emit('input');}
  bar.emit('mouseup');t.browser.document.emit('mouseup',{target:bar});await t.browser.settle();
  A.equal(t.meta().params.finishRoll,-12,id);
  const mode=label=>t.groups.querySelectorAll('button').find(x=>x.textContent===label);
  mode('仅高光色散').click();await t.browser.settle();A.equal(t.meta().params.finishHighlights,1,id);
  A.deepEqual(t.issued.map(x=>x.keys),[['finishExposure'],['finishRoll'],['finishHighlights']]);
  A.ok(t.issued.every(x=>x.card===id));A.equal(t.acks.length,3,id);
  const meta=t.meta(),rig=meta.finish51,out=t.host().source;
  A.notEqual(out,source);A.equal(rig.layers.length,3);A.equal(rig.out,out.id);
  A.equal(sha([base(meta.params),meta.adapter?.params,meta.envelope]),original,id);
  A.equal(!!out._layers.find(x=>x.id===rig.layers[1].id).enabled,!!(m.params.lensCA||m.params.rgb));
  mode('全画面色散').click();await t.browser.settle();
  t.range('finishRoll').emit('dblclick');await t.browser.settle();
  t.row('finishExposure').querySelector('button').click();await t.browser.settle();
  const restored=t.meta();
  A.equal(restored.params.finishHighlights,undefined);A.equal(restored.params.finishRoll,undefined);A.equal(restored.params.finishExposure,undefined);
  A.equal(sha([restored.params,restored.adapter?.params,restored.envelope]),original,id);
  A.equal(t.host().source,out);A.equal(t.issued.length,6,id);
  for(const pos of rig.layers)A.equal(out._layers.find(l=>l.id===pos.id).enabled,false,id);
 }
});

const fc=require('./legacy-chart-finish.cjs'),chart=require('./legacy-chart.cjs');
test('finish chart | ES3 host entry keeps path, session, ownership and source checks on all operations',()=>{
 const cp=require('node:child_process'),scripts=[];
 for(const kind of ['optical','translucent']){
  for(const op of ['create','check','frame','finishRead','finishFocus','finishHistory','undo','redo','reopen','restore','status']){
   const target={mode:'bridge',type:'gradientwipe',id:5,uid:'trial'},expected={fields:{finishExposure:1}};
   const armed={uid:'trial',target:5,epoch:'t1',id:3},req={op,kind,target,expected,armed,ids:{shot:3},epoch:'t1'};
   const text=fc.source(req);scripts.push(text);
   if(['undo','redo'].includes(op)){
    A.match(text,/history preflight changed/);A.equal((text.match(/app\.executeCommand/g)||[]).length,1);
    A.throws(()=>fc.source({...req,armed:{...armed,target:8}}));A.throws(()=>fc.source({...req,armed:undefined}));
   }
   if(['finishRead','finishFocus','finishHistory','undo','redo','reopen'].includes(op)){
    A.match(text,/sourceGuard\(\);/);A.match(text,/DoveFinish51\.guard/);
    A.match(text,/trial\),'outside disposable project'/);A.match(text,/source opacity changed/);
    A.match(text,/g\.DoveSession===x\.session/);A.match(text,/target\.source\.id===out\.id/);
    A.throws(()=>fc.source({op,kind,target:{mode:'fx'},expected}));
    A.throws(()=>fc.source({op,kind,target}));A.throws(()=>fc.source({op,kind:'user',target,expected}));
   }
  }
 }
 const js="const a=require('internal/deps/acorn/acorn/dist/acorn');for(const s of JSON.parse(require('fs').readFileSync(0,'utf8')))a.parse(s,{ecmaVersion:3,allowReserved:'never'});";
 const pass=cp.spawnSync(process.execPath,['--expose-internals','-e',js],{encoding:'utf8',input:JSON.stringify(scripts)});
 A.equal(pass.status,0,pass.stderr);
});
test('finish chart | a synthetic positive control, wrong sign, doubled alpha and pollution of shadows give distinct verdicts',()=>{
 const b=Buffer.alloc(640*360*4),q=Buffer.alloc(b.length);
 for(let y=0,i=0;y<360;y++)for(let x=0;x<640;x++,i+=4){
  b[i+3]=q[i+3]=255;
  if(y>240&&x%64>=49&&x%64<=56)q[i]=200;
  if(y>240&&x%64>=7&&x%64<=14)q[i+2]=200;
 }
 const field={master:100,finishHighlights:1,finishExposure:0,finishRoll:0,rgb:75,lensCA:0};
 const sample=()=>({frame:18,rgba:'a',alpha:0,delta:{},measure:fc.signals(q,b)});
 const ref={steps:[sample()]};
 const item={name:'high',fields:field,native:{knots:[]},steps:[sample()]};
 A.deepEqual(fc.audit(item,ref,false),[]);
 const rb=q[0];q[3]=22;
 for(let i=0;i<640*120*4;i+=4)q[i]=160;
 for(let i=640*240*4;i<q.length;i+=4){q[i+2]=q[i];q[i]=rb;}
 item.steps=[sample()];const reasons=fc.audit(item,ref,false);
 A.equal(reasons.length,3,reasons);
 const effective={finishHighlights:0,master:100,finishExposure:-1,finishRoll:15};
 const right={knots:[{frame:18,m:100,p:.25,opacity:100,ev:-1,angle:15,scale:106.75}]};
 A.deepEqual(fc.structure(effective,right),[]);
 right.knots[0].angle=-15;right.knots[0].ev=1;A.equal(fc.structure(effective,right).length,2);
});
test('finish chart | dry-run both images, undo/redo, reload, levels, unique output and unknown-receipt stop',async()=>{
 async function simulate(group,held=false){
  const plan=chart.options(group),files=new Set(),records=new Set(),attempts=[];
  const set={shot:2,kind:plan.charts[0].name,left:101,right:102};
  const trial=path0.join(__dirname,'no-trial-is-created.aep');
  const env={epoch:'s1',ids:set,kind:set.kind,tag:'fixture',target:null};
  const report={sets:[set],frames:0,items:[],issues:[]},loc={trial,proof:__dirname};
  const image=Buffer.alloc(640*360*4,255),alpha=plan.alpha?640*80:0;
  if(alpha)for(let k=640*140*4+3;k<640*220*4;k+=4)image[k]=128;
  let state,prev,redo,n=900;
  const api={plan,env,report,loc,stable:async()=>{},check:async()=>{},delay:async()=>{},held:()=>held,
   flag:(id,error)=>report.issues.push([id,error]),cancelJob:async()=>attempts.push('cancel'),
   record:(k,r)=>{A.ok(r);A.ok(!records.has(k),k);records.add(k);},
   waitShot:async q=>({written:2,shot:{job:q.job.id,a:q.aId,b:q.bId,window:q.window},analysis:plan.analysis?{frames:[12,23]}:null}),
   async frame(name,f){
    A.ok(!files.has(name),name);files.add(name);report.frames++;
    const active=env.target&&state.params.master&&f>12&&f<23;
    return {data:image,meta:{sha:'mock',rgba:active?JSON.stringify(fc.projection(state.params)):'source',frame:f,alpha}};
   },
   async invoke(op,fields){
    A.deepEqual(fields.expected.fields,fc.projection(state.params));
    switch(op){
     case 'finishFocus':
     case 'finishHistory':return {check:{uid:state.instanceUid,out:3,ids:[4,5,6],knots:[{frame:18,ev:state.params.finishExposure}]},
      state:{epoch:env.epoch,id:set.shot,uid:state.instanceUid,target:env.target.id,revision:40,focus:true}};
     case 'finishRead':{
      const {rig,frames}=fields.expected;A.ok(Array.isArray(frames));
      return {uid:state.instanceUid,out:3,ids:rig?[4,5,6]:[],exists:rig,knots:rig?frames.map(frame=>({frame,p:.5,m:0})):[]};
     }
     case 'undo':redo=state;state=prev;break;
     case 'redo':state=redo;break;
     case 'reopen':return {id:set.shot,epoch:env.epoch+'r',file:trial};
     default:throw Error(op);
    }
    return {id:set.shot,epoch:env.epoch,command:op==='undo'?16:2035,before:fields.armed};
   },
   async command(op,request){
    attempts.push(op);
    switch(op){
     case 'prepare':return {done:false,data:{job:{id:23,first:17,last:18},aId:set.left,bId:set.right,cut:.6,window:[.4,23/30]}};
     case 'build':{
      if(held)throw Error('unknown receipt');
      state={mode:'bridge',active:true,preset:'gradientwipe',adapter:{type:'gradientwipe'},sig:'verified',targetId:++n,
       instanceUid:'u'+n,window:[.4,23/30],state:'ready',engine:'live',
       params:{...request.params,finishExposure:0,finishHighlights:0,finishRoll:0}};
      return state;
     }
     case 'read':return state;
     case 'remove':A.equal(request.targetId,state.targetId);return {removed:true};
     case 'update':{
      const out=engine(request.params);
      A.equal(request.targetId,state.targetId);A.equal(request.preset.id,'gradientwipe');A.equal(request.expectSig,state.sig);
      prev=state;state=structuredClone(state);
      for(const [k,v] of Object.entries(out))if(!k.startsWith('_finish'))state.params[k]=v;
      state.sig='s'+(++n);return state;
     }
     default:throw Error(op);
    }
   }
  };
  if(held){await A.rejects(fc.run(api),/unknown receipt/);A.deepEqual(attempts,['prepare','build']);return;}
  await fc.run(api);A.equal(env.target,null);
  A.equal(report.items.length,fc.patches(plan).length+plan.levels.length+2);
  A.equal(files.size,4+2+1+3+1+fc.patches(plan).length*plan.frames.length+plan.levels.length*3);
  A.equal(records.size,report.items.length+2);A.ok(report.issues.length,'blank output must fail the visual checks');
  A.ok(report.items.some(v=>v.name==='reopened'));A.ok(report.items.some(v=>v.name==='retuned'));
 }
 for(const g of ['finish-pilot','finish','finish-alpha','finish-analysis'])await simulate(g);
 await simulate('finish-pilot',true);
});

test('finish history | delayed read, ignored command, focus failure and unknown response never repeat an undo',async()=>{
 const base={epoch:'e',id:3,uid:'u',target:5,revision:8,focus:true};
 const fields={finishExposure:-1,finishHighlights:0,finishRoll:0,rgb:0,lensCA:0,master:100},want={...fields,finishExposure:1};
 const expected={ids:[71,72,73],out:55,frames:[18],fields};
 async function attempt(mode){
  const calls=[];let reads=0;
  const api={env:{ids:{shot:3},epoch:'e',target:{id:5,uid:'u'}},delay:async()=>{},stable:async()=>{},
   async invoke(op,req){
    calls.push(op);
    if(op==='undo'){
     if(mode==='unknown')throw Error('unknown receipt');
     return {command:16,id:3,epoch:'e',before:base};
    }
    return {state:{...base,focus:mode!=='unfocused'},check:{uid:'u',ids:expected.ids,out:55,knots:[{frame:18,ev:req.expected.fields.finishExposure}]}};
   }};
  const run=()=>fc.historyStep(api,'undo',expected,want,async()=>({params:++reads===3&&mode==='late'?want:fields}));
  if(mode==='late'){A.deepEqual((await run()).params,want);A.equal(reads,3);}
  else await A.rejects(run(),mode==='unknown'?/unknown receipt/:mode==='unfocused'?/viewer not focused/:/not repeated/);
  A.equal(calls.filter(v=>v==='undo').length,mode==='unfocused'?0:1);
  if(mode==='unknown'||mode==='unfocused')A.equal(reads,0);
  if(mode==='ignored')A.equal(reads,4);
 }
 for(const mode of ['late','ignored','unfocused','unknown'])await attempt(mode);
});
test('finish diagnostics | all bypasses restore identities and exact effects even on an interrupted frame',()=>{
 const diag=require('./legacy-chart-finishdiag.cjs');
 const t=build(),g=t.h.g,host=t.host(),x={op:'finishTrace',target:{type:'gradientwipe',mode:'bridge',id:host.id,uid:t.meta().uid}};
 // On AE these defaults already exist. The unit host creates an effect's
 // default properties lazily, so materialise this one before signing it.
 const useFx=g.DoveBridge.tools.fx;
 g.DoveBridge.tools.fx=(l,id,name)=>{
  const f=useFx(l,id,name);
  if(name==='Dove Highlight Luma')f.property('ADBE Tint-0002').setValue([1,1,1,1]);
  return f;
 };
 passed(t,{rgb:75,lensCA:0});passed(t,{finishHighlights:1});
 host.source.width=640;host.source.height=360;
 const original=t.meta(),runner=vm0.runInContext('('+diag.inspect.toString()+')',t.h.context);
 const before=runner(x,g,host,original);A.equal(before.guard,null);
 for(const row of before.data)A.equal(row.hash,original.finish51.layers.find(rec=>rec.id===row.id).graph);
 for(const experiment of diag.options('finishdiag').variants){
  const call=()=>runner({...x,op:'frame',experiment},g,host,original,()=>{throw Error('injected render failure');});
  A.throws(call,/injected render failure/);
  const after=runner(x,g,host,original);A.equal(after.guard,null);A.deepEqual(diag.diff(before,after),[]);
 }
 const [a]=layers(t);a.name+='?';const manual=runner(x,g,host,original);
 A.ok(manual.guard);A.equal(diag.diff(before,manual).length,1);
 A.throws(()=>runner({...x,op:'frame',experiment:'without-pt'},g,host,original,()=>A.fail('rendered edited layer')));
});

test('v1 signed channel graphs remain v1 on update and a reset Levels input is still an ownership conflict',()=>{
 const t=build(),g=t.h.g,diag=require('./legacy-chart-finishdiag.cjs');
 passed(t,{rgb:75,lensCA:0,finishHighlights:1});
 const m=t.meta(),rig=m.finish51,[a,red,blue]=layers(t),host=t.host(),tools=g.DoveBridge.tools;
 const extent={width:host.source.width,height:host.source.height};
 host.source.width=640;host.source.height=360;
 // Rebuild the v1 test object directly. No production setter rewrites a
 // version or recomputes a damaged ownership hash.
 rig.version=1;
 for(const l of [red,blue]){
  l.preserveTransparency=true;fx(l,5).remove();fx(l,4).remove();
  const lv=tools.fx(l,'ADBE Easy Levels2','Dove Highlight Knee');
  lv.property('ADBE Easy Levels2-0003').setValue(112/255);lv.property('ADBE Easy Levels2-0004').setValue(1);
  const sc=tools.fx(l,'ADBE Shift Channels','Dove Channel');
  for(const [i,v] of [1,l===red?2:10,10,l===blue?4:10].entries())sc.property('ADBE Shift Channels-000'+(i+1)).setValue(v);
 }
 const x={op:'finishTrace',target:{type:'gradientwipe',mode:'bridge',id:host.id,uid:m.uid}};
 const runner=vm0.runInContext('('+diag.inspect.toString()+')',t.h.context);
 const prep=runner(x,g,host,m);A.ok(prep.guard);
 for(const row of prep.data)rig.layers.find(rec=>rec.id===row.id).graph=row.hash;
 A.equal(runner(x,g,host,m).guard,null);host.comment='DOVE_BRIDGE_V1|'+JSON.stringify(m);
 Object.assign(host.source,extent);
 passed(t,{master:75});A.equal(t.meta().finish51.version,1);
 A.equal(t.meta().finish51.out,host.source.id);A.equal(red.preserveTransparency,true);
 const knee=parm(red,4,'ADBE Easy Levels2-0003');A.equal(knee.value,112/255);
 const old=host.comment;knee.setValue(0);
 const blocked=t.edit({finishRoll:.5});A.equal(blocked.ok,false);A.equal(blocked.code,'OWNERSHIP_CONFLICT');
 A.equal(host.comment,old);A.equal(knee.value,0);
});
test('every edge trial restores the exact production graph on an interrupted capture',()=>{
const diag=require('./legacy-chart-finishdiag.cjs'),t=build(),g=t.h.g,host=t.host(),x={op:'finishTrace',target:{type:'gradientwipe',mode:'bridge',id:host.id,uid:t.meta().uid}};passed(t,{rgb:75,lensCA:0});passed(t,{finishHighlights:1});host.source.width=640;host.source.height=360;
const original=t.meta(),runner=vm0.runInContext('('+diag.inspect.toString()+')',t.h.context);
const before=runner(x,g,host,original);A.equal(before.guard,null);
for(const mode of diag.options('finishdiag-edge').variants){
 const call=()=>runner({...x,tag:'private mock',op:'frame',experiment:mode,frame:Number(mode.split('-').at(-1))},g,host,original,()=>{throw Error('interrupted frame');});
 A.throws(call,/interrupted frame/);
 const after=runner(x,g,host,original);A.equal(after.guard,null);A.deepEqual(diag.diff(before,after),[]);
}
});
test('v2 keeps its original self-alpha reference on edit and conflict',()=>{
 const diag=require('./legacy-chart-finishdiag.cjs'),t=build(),g=t.h.g;
 passed(t,{finishHighlights:1,rgb:75,lensCA:0});
 const host=t.host(),meta=t.meta(),rig=meta.finish51;
 const extent={width:host.source.width,height:host.source.height};
 host.source.width=640;host.source.height=360;rig.version=2;
 const x={op:'finishTrace',target:{type:'gradientwipe',mode:'bridge',id:host.id,uid:meta.uid}};
 for(const layer of layers(t).slice(1))parm(layer,5,'ADBE Set Channels-0007').setValue(layer.index);
 const runner=vm0.runInContext('('+diag.inspect.toString()+')',t.h.context);
 const before=runner(x,g,host,meta);A.ok(before.guard);
 for(const r of before.data)rig.layers.find(z=>z.id===r.id).graph=r.hash;
 A.equal(runner(x,g,host,meta).guard,null);host.comment='DOVE_BRIDGE_V1|'+JSON.stringify(meta);
 Object.assign(host.source,extent);
 passed(t,{master:65});A.equal(t.meta().finish51.version,2);
 const [,red]=layers(t),v=parm(red,5,'ADBE Set Channels-0007');
 A.equal(v.value,red.index);v.setValue(0);
 const old=host.comment,blocked=t.edit({finishRoll:2});A.equal(blocked.code,'OWNERSHIP_CONFLICT');
 A.equal(host.comment,old);A.equal(v.value,0);
});
test('v3 retains hand-edited channel references and linear offsets, refusing to overwrite them even on activation',()=>{
 for(const change of [
  l=>parm(l,5,'ADBE Set Channels-0007').setValue(l.index),
  l=>parm(l,4,'ADBE Exposure2-0004').setValue(-.4),
  l=>parm(l,4,'ADBE Exposure2-0022').setValue(0),
  l=>{l.preserveTransparency=true;}
 ]){
  const t=build();passed(t,{rgb:75,finishHighlights:1});
  const [,l]=layers(t);A.equal(t.meta().finish51.version,3);const before=t.host().comment,source=t.host().source;
  change(l);
  const v=t.edit({finishExposure:1});A.equal(v.ok,false);A.equal(v.code,'OWNERSHIP_CONFLICT');
  A.equal(t.host().comment,before);A.equal(t.host().source,source);
 }
});




