'use strict';
// Review candidate. No call to AE or CEP while importing the module or
// invoking "plan". Only the single designated operator can invoke "run".
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dev=path.resolve(__dirname,'..');
const hashes={coupe:'e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445'};
const fixtureHash='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const ids=['portal'];
const frames=[14,15,16,17,18,19,20,21,22,23],readout=[14,15,16,17,17.875,18,18.125,19,20,21,22,23];
const asText=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function instruction(argv){
 const [run,op,tag,group,content,...extra]=argv;
 a.equal(run,'ae501');a.equal(extra.length,0);
 a(['plan','status','run'].includes(op));a.equal(group,'portal');a(/^wh[0-9]{2}$/.test(tag));a.match(content,/^[a-f0-9]{8}$/);
 a(group==='all'||ids.includes(group));a.match(tag,group==='all'?/^wh\d{2}$/:/^w[ha]\d{2}$/);
 return {run,op,tag,group:'wheel-'+group,content,want:group==='all'?ids:[group]};
}
function plan(id,tag){
 const corner=parseInt(tag.slice(2),10)%2;
 a(ids.includes(id));
 const portal=id==='portal',kind=portal?'window':'match',strength=portal?'winHold':'match';
 const keys=portal?['winX','winY']:['matchAX','matchAY','matchBX','matchBY'];
 return {id,portal,kind,strength,keys,standard:{portal:40,match:85,matchleak:80}[id],
  side:portal?['a']:['a','b'],a:corner?{x:608,y:18}:{x:32,y:342},b:null,frames,readout,
  field:'#groups [data-param="'+strength+'"] input.val',
  picker:'#groups .shot-picker.is-'+kind,full:0};
}
function proofTask(x) {
 var comp=p.activeItem,layer=null,m,fx=null,item,output,i,l,host;
 if(app.version!=='27.0x78'||p.renderQueue.rendering||g.DoveContent!==x.content||!g.DoveRustHost||g.DoveRustHost.epoch()!==x.epoch)
  throw Error('unexpected idle session');
 if(!comp||!(comp instanceof CompItem)||comp.id===2||comp.id!==x.comp||comp.comment!==x.mark||comp.width!==640||comp.height!==360||
    Math.abs(comp.frameDuration-1/30)>0.000001||Math.abs(comp.time-0.6)>0.00001||comp.resolutionFactor[0]!==1||comp.resolutionFactor[1]!==1)
  throw Error('not the active wheel fixture');
 for(i=1;i<=comp.numLayers;i++){
  l=comp.layer(i);
  if(!g.DoveBridge.isBridge(l))continue;
  m=g.DoveBridge.metadata(l);
  if(layer||!m||!l.enabled||l.id!==x.id||m.uid!==x.uid||m.preset!==x.preset||g.DoveJSON.stringify(m.params)!==x.proof)
    throw Error('bridge changed');
  layer=l;fx=m;
 }
 if(!layer||!fx.assets||!g.DoveLive||!g.DoveLive.isLive(layer))throw Error('missing live bridge');
 output=g.DoveLive.comps(fx).out;
 if(!output||output.id!==fx.assets.output||output.id===2||output.id===comp.id||output.width!==640||output.height!==360)throw Error('unexpected output comp');
 function byLabel(o,key){
  var result=null,j;
  for(j=1;j<=o.numProperties;j++)if(o.property(j).name===key){
   if(result)throw Error('duplicate group');result=o.property(j);
  }
  if(!result)throw Error('missing group '+key);return result;
 }
 function ownLayer(key){
  var L=output.layer(key);
  if(!L||L.name!==key)throw Error('missing layer '+key);return L;
 }
 function fetch(node,t) {
  if(!node)throw Error('missing sampled property');
  var v=node.valueAtTime(t,false);
  if(node.expressionEnabled&&node.expressionError)throw Error('invalid property expression');
  return v;
 }
 function transform(label,key,t){
  var u=ownLayer(label),effect=byLabel(u.property('ADBE Effect Parade'),key);
  if(effect.enabled===false)throw Error('inert transform '+key);
  return {id:u.id,anchor:fetch(effect.property('ADBE Geometry2-0001'),t),position:fetch(effect.property('ADBE Geometry2-0002'),t),
   scale:fetch(effect.property('ADBE Geometry2-0003'),t),angle:fetch(effect.property('ADBE Geometry2-0007'),t)};
 }
 function circle(t){
  var u=ownLayer('Dove \u00b7 \u7a97\u53e3');
  var ell=byLabel(u.property('ADBE Root Vectors Group'),'\u5706\u5f62');
  var shape=ell.property('ADBE Vectors Group').property('ADBE Vector Shape - Ellipse');
  var v=fetch(shape.property('ADBE Vector Ellipse Position'),t),p0=fetch(u.property('ADBE Transform Group').property('ADBE Position'),t);
  return {center:[v[0]+p0[0],v[1]+p0[1]],size:fetch(shape.property('ADBE Vector Ellipse Size'),t)};
 }
 var out=[],time,k,obj,auto={},aLabel='A \u00b7 \u5b9a\u683c',bLabel='B \u00b7 \u5b9a\u683c',live='Dove \u00b7 \u5b9e\u65f6';
 for(i=0;i<x.keys.length;i++){k=x.keys[i];if(fx.auto&&typeof fx.auto[k]==='number')auto[k]=fx.auto[k];}
 for(i=0;i<x.readout.length;i++){
  time=x.readout[i]*comp.frameDuration;obj={frame:x.readout[i]};
  if(x.preset==='portal'){
   obj.circle=circle(time);
   obj.inside=transform('B \u00b7 \u5f00\u7a97','Dove \u5f00\u7a97',time);
   obj.through=transform(aLabel,'Dove \u7a7f\u8d8a',time);
   obj.live=transform(live,'Dove \u5f00\u7a97',time);
  }else{
   obj.a=transform(aLabel,'Dove \u5339\u914d',time);obj.b=transform(bLabel,'Dove \u5339\u914d',time);
   obj.live=transform(live,'Dove \u5339\u914d',time);
  }
  out.push(obj);
 }
 return {uid:fx.uid,auto:auto,output:output.id,rows:out};
}
function hostCode(b,spec,target){
 const q={...target,mark:b.prepared.mark,epoch:b.context.epoch,content:b.context.content,preset:spec.id,keys:spec.keys,readout};
 a(q.comp===b.prepared.id&&q.comp!==2&&q.uid);
 a.equal(q.mark,['Dove Studio QA ae501',q.content,b.context.tag,'card-'+spec.id].join(' '));
 return 'return ('+proofTask.toString()+')('+asText(q)+');';
}
function verifySnapshot(b,spec,s,previous){
 const {p,target:t}=s,r=JSON.parse(t.proof);
 a.equal(p.comp,b.prepared.id);a.equal(t.comp,b.prepared.id);
 a.deepEqual([p.frame,p.frames,p.bound?.id,p.bound?.preset,t.first,t.last,t.peak],[18,12,t.id,spec.id,12,23,18]);
 a(!p.errorText&&!p.locked&&!p.uncertain&&!p.busy&&!p.moving&&!p.editing&&!p.unsettled);
 a(!p.shake&&!p.beat&&!p.silk&&p.scope==='full');
 a.equal(p.bound.uid,t.uid);a.equal(r.durationFrames,12);a.equal(r.master,100);
 a.equal(r.reveal,spec.portal?1:0);if(spec.portal){a.equal(r.winShape,0);a.equal(r.match,0);}
 for(const k of [...spec.keys,spec.strength])a(Number.isFinite(r[k]),k);
 if(previous)a.deepEqual([t.comp,t.uid,t.id],[previous.comp,previous.uid,previous.id]);
 return r;
}
function assertChanges(before,after,allowed){
 const touched=[];
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  if(JSON.stringify(before[key])===JSON.stringify(after[key]))continue;
  a(allowed.includes(key),'unrelated property changed: '+key);touched.push(key);
 }
 return touched;
}

async function actionGuard(b,spec,prior){
 const s=await b.state(12),params=verifySnapshot(b,spec,s,prior);
 a.equal(s.p.page,'adjust');
 const view=await b.h.js('('+function(){
  const q=DoveStudioState(),u=DovePanelInfo();
  return {comp:q.compId,id:q.bound&&q.bound.targetId,uid:q.bound&&q.bound.uid,project:q.projectKey,session:q.session,rev:q.revision,page:u.page,params:u.params,frames:u.frames};
 }.toString()+')()');
 a.deepEqual([view.comp,view.id,view.uid,view.project,view.session,view.page],[s.target.comp,s.target.id,s.target.uid,b.context.epoch,b.context.session,'adjust']);
 for(const k of ['master',...spec.keys,spec.strength])a.equal(view.params[k],params[k],k);
 return {s,params,view};
}
async function assertLive(b,spec,intent){
 const q=await actionGuard(b,spec,intent);
 a.deepEqual(q.s.target,intent,'stale receipt');return q;
}
async function reveal(h,selector){
 const ctl=await h.js('('+function(s){
  const list=document.querySelectorAll(s);if(list.length!==1)throw Error('expected one '+s);
  const e=list[0];if(e.getClientRects().length)return null;
  const g=e.closest('.group'),k=g&&g.querySelector('.studio-disclosure');
  if(!k||k.getAttribute('aria-expanded')!=='false')throw Error('missing picker section');
  return k.getAttribute('aria-controls');
 }.toString()+')('+asText(selector)+')');
 if(ctl){a.match(ctl,/^studioGroup-\d+$/);await h.click('#groups .studio-disclosure[aria-controls="'+ctl+'"]');}
 await h.until('document.querySelector('+asText(selector)+').getClientRects().length');
}
function aim(q){
 const panel=DoveStudioState(),u=DovePanelInfo(),b=panel.bound;
 if(!b||b.targetId!==q.target.id||b.uid!==q.target.uid||panel.compId!==q.target.comp||u.page!=='adjust'||
  panel.locked||panel.busy||panel.editing||panel.uncertain||!u.frames||panel.projectKey!==q.epoch||panel.session!==q.session)throw Error('control changed');
 const canvas=document.querySelector(q.sel);
 if(!canvas||canvas.tagName!=='CANVAS'||!canvas.width||!canvas.height)throw Error('missing wheel canvas');
 canvas.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
 const r=canvas.getBoundingClientRect(),x=Math.round(r.left+r.width*q.x/640),y=Math.round(r.top+r.height*q.y/360);
 if(r.width<50||r.height<27||x<0||y<0||document.elementFromPoint(x,y)!==canvas)throw Error('wheel point obscured');
 return {x,y,w:r.width,h:r.height,left:r.left,top:r.top,
  localX:Math.round((x-r.left)/r.width*1000)/10,localY:Math.round((y-r.top)/r.height*1000)/10};
}
async function pick(b,spec,previous,side){
 const {h}=b,sel=spec.picker+' canvas[data-side="'+side+'"]',point=spec[side];
 const before=await assertLive(b,spec,previous);a(before.view.frames);await reveal(h,sel);
 const q={sel,x:point.x,y:point.y,epoch:b.context.epoch,session:b.context.session,target:{comp:previous.comp,id:previous.id,uid:previous.uid}};
 const locate=()=>h.js('('+aim.toString()+')('+asText(q)+')');
 const pos=await locate();await h.wait(100);a.deepEqual(await locate(),pos);
 for(const type of ['mouseMoved','mousePressed','mouseReleased']){
  await h.call('Input.dispatchMouseEvent',{type,x:pos.x,y:pos.y,button:type==='mouseMoved'?'none':'left',clickCount:1});
 }
 await h.wait(140);
 const after=await actionGuard(b,spec,previous);
 const keys=spec.keys.slice(side==='a'?0:2,side==='a'?2:4);
 const touched=assertChanges(before.params,after.params,keys);
 const readPx=[];
 for(const [j,k]of keys.entries()){
  const val=j===0?pos.localX:pos.localY;
  a(Math.abs(after.params[k]-val)<.11,k+' did not follow the press');
  readPx.push(after.params[k]*(j===0?6.4:3.6));
 }
 return {side,selector:sel,point,pos,readPx,touched,target:after.s.target,revision:[before.view.rev,after.view.rev]};
}
async function adjust(b,spec,previous,value){
 const {h}=b,before=await assertLive(b,spec,previous);
 a(value===0||value===spec.standard);await reveal(h,spec.field);
 await h.enter(spec.field,value);await h.wait(140);
 const after=await actionGuard(b,spec,previous);
 a.equal(after.params[spec.strength],value);
 const touched=assertChanges(before.params,after.params,[spec.strength]);
 a.equal(touched.length,1);
 return {key:spec.strength,value,touched,target:after.s.target,revision:[before.view.rev,after.view.rev]};
}
async function exercise(b){
 const {card,h,once,snapshot}=b,spec=plan(card.id,b.context.tag);
 a(!b.prior('apply'),'new case only, do not replay');
 for(const f of [17,18])await snapshot('original',f);
 const initial=await once('apply',{card:card.id,scope:'full',frames:12},async()=>{
  const start=await b.configure();a(!start.cam);
  await h.click(start.selector);
  await h.until('!!DoveStudioState().bound&&!DoveStudioState().busy',120000);
  if((await b.idle()).page==='library'){
   await h.click('[data-page="adjust"]');await h.until('DovePanelInfo().page==="adjust"');
  }
  const q=await actionGuard(b,spec);a.equal(q.params[spec.strength],spec.standard);
  return {target:q.s.target,revision:q.view.rev};
 });
 async function capture(stage,target,frames){
  const q=await assertLive(b,spec,target);
  await once('sample-'+stage,{target,readout},async()=>{
   const host=await h.probe(hostCode(b,spec,target),{quiet:true});
   a.equal(host.uid,target.uid);a.deepEqual(host.rows.map(x=>x.frame),readout);
   return {target,stage,host,revision:q.view.rev};
  });
  for(const f of frames)await snapshot(stage,f,q.s);
 }
 await capture('automatic',initial.target,frames);
 await once('open-picker',{target:initial.target},async()=>{
  const before=await assertLive(b,spec,initial.target),sel=spec.picker+' canvas[data-side="a"]';
  const jump=spec.portal&&await h.js('!!document.querySelector("#groups .studio-locate")');
  if(jump){await h.click('#groups .studio-locate');await h.wait(180);}
  await reveal(h,sel);
  if(!before.view.frames){await h.click(sel);await h.until('DovePanelInfo().frames',45000);}
  const pos=await assertLive(b,spec,initial.target);a(pos.view.frames);
  return {target:initial.target,alreadyLoaded:before.view.frames,jump:!!jump};
 });
 let prev=initial.target;
 for(const side of spec.side){
  const result=await once('point-'+side,{previous:prev,side,requested:spec[side]},()=>pick(b,spec,prev,side));prev=result.target;
 }
 await capture('manual',prev,frames);
 const max=await once('hold-zero',{target:prev,key:spec.strength,value:0},()=>adjust(b,spec,prev,0));
 await capture('early',max.target,frames);
 const back=await once('strength-default',{target:max.target,key:spec.strength,value:spec.standard},()=>adjust(b,spec,max.target,spec.standard));
 const reset=await once('restore',{target:back.target},async()=>{
  await assertLive(b,spec,back.target);
  const btn=spec.picker+' .picker-tools button:first-child:not(#matchAnchor)';await reveal(h,btn);
  const correct=await h.js('document.querySelector('+asText(btn)+').textContent.trim()==="自动识别"');a(correct);
  await h.click(btn);await h.wait(160);
  const q=await actionGuard(b,spec,back.target);a.deepEqual(q.params,JSON.parse(initial.target.proof),'auto recovery changed recipe');
  return {target:q.s.target};
 });
 await capture('restored',reset.target,[18]);
}
function loadJob(o){
 const qa=path.join(dev,'qa');
 const disk=require(path.join(qa,'studio-assets.cjs'));
 a.equal(disk.inputDigest,hashes.coupe);
 const cards=disk.pick(o.want.join(',')).map(r=>{
  a.equal(r.id,'portal');a(['ordinary','analysis'].includes(r.kind));
  // The shared harness uses host effect kinds. The catalog represents
  // these as ordinary or analysis; the actual AE type is bridge.
  return {...r,sourceKind:r.kind,kind:'bridge'};
 });
 a.deepEqual(cards.map(x=>x.id),o.want);
 return {disk,cards,qa};
}
function main(argv){
 const o=instruction(argv),{disk,cards,qa}=loadJob(o);
 if(o.op==='plan'){console.log(JSON.stringify({o,plans:o.want.map(id=>plan(id,o.tag)),source:disk.source().length}));return;}
 a.equal(path.resolve(process.env.DOVE_LAB),'C:\\DoveLab\\RN20261219');
 const cfg=disk.config(o.run);a.equal(cfg.content,o.content);a.equal(cfg.run,'ae501');
 const marker=path.join(cfg.output,'pending','studio',o.content,o.tag);
 if(o.op==='run'){
  a(!fs.existsSync(marker),'new tag required');
  a(!fs.existsSync(path.join(cfg.output,'studio-operation.lock')));
  disk.regular(cfg.fixture);a.equal(disk.sha(fs.readFileSync(cfg.fixture)),fixtureHash);
 }
 process.env.DOVE_WRITE_LOCAL='1';
 const bench=require(path.join(qa,'studio-cam-bench.cjs')),h=require(path.join(qa,'controls.cjs'));
 h.main(async()=>{
  if(o.op==='run'){
   const r=await h.probe('return {id:p.activeItem && p.activeItem.id,layers:c.numLayers,dirty:p.dirty,queue:p.renderQueue.rendering,content:g.DoveContent,epoch:g.DoveRustHost.epoch()};',{quiet:true});
   a.equal(r.content,o.content);a.equal(r.id,2);a.equal(r.layers,47);a(!r.dirty&&!r.queue&&r.epoch);
   const p=await h.js('DoveStudioState()');
   a.equal(p.compId,2);a.equal(p.projectKey,r.epoch);
   a(!p.busy&&!p.locked&&!p.uncertain&&!p.editing&&!p.bound);
  }
  await bench.drive(h,{...o,cards,twins:false},exercise);
 });
}
if(require.main===module)main(process.argv.slice(2));
module.exports={ids,frames,readout,dev,fixtureHash,instruction,plan,proofTask,hostCode,verifySnapshot,assertChanges,aim,exercise,loadJob};
