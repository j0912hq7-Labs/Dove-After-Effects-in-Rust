'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const C={candidate:()=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../Dove/jsx/finish51.jsx'),'utf8')};
function harness(){
 const h=require('../tests/ae-mock.cjs').makeHost();
 h.load('bridge.jsx');
 // The VM-only inspector can sign inert historical records without instantiating
 // any historical colour effects or executing their old code.
 const code=C.candidate().replace('g.DoveFinish51={','g.inspectGraph=signature;g.DoveFinish51={');
 vm.runInContext(code,h.context,{filename:'offline-finish-v8r6.jsx'});
 const postName='Dove · 后期',F=h.g.DoveFinish51,T=h.g.DoveBridge.tools,out=new h.CompItem('out',384,192,1,1.2,30);
 const post=out.layers.add(new h.FootageItem('plate',true)),m={assets:{stamp:'xyz'},window:[.4,.8],peak:.6,envelope:true},k={out,mf:true};
 post.adjustmentLayer=true;post.name=postName;
 function input(ev=0,roll=0,high=false){
  const p={finishExposure:ev,finishRoll:roll,finishHighlights:Number(high),
    _finishExposure:[1,ev,2**ev],_finishRoll:[1,roll,roll*Math.PI/180,Math.abs(roll)*.45],
    _finishHighlights:[1,1,.022,.008,3.4,1.25,160,48]};
  const q={rgb:high?75:0,lensCA:high?85:0};F.clean(p,q);return q;
 }
 function write(q,target=k,rec=m,ref=post){return F.write(rec,target,q,ref,'((time-.4)/.4)','master');}
 function duplicate(){return vm.runInContext('('+JSON.stringify(m)+')',h.context);}
 function old(n){
  const rig={version:n,out:out.id,layers:[]};
  for(let i=0;i<3;i++){
   const l=out.layers.add(post.source);l.comment='DOVE_FINISH51|xyz|'+i;l.name='Old slot '+i;l.enabled=i===0;l.moveBefore(post);
   rig.layers.push({id:l.id,source:l.source.id,tag:l.comment,graph:h.g.inspectGraph(l)});
  }
  m.finish51=vm.runInContext('('+JSON.stringify(rig)+')',h.context);
 }
 function snapshot(){return JSON.stringify([m,Array.from({length:out.numLayers},(_,i)=>h.g.inspectGraph(out.layer(i+1)))]);}
 return {h,F,T,out,post,m,k,input,write,duplicate,old,snapshot};
}
function evaluate(p,time,master=1){return vm.runInNewContext(p.expression,{time,master});}
test('empty branch creates nothing, first activation is structural and cannot run inside a journal',()=>{
 const {F,T,k,m,input,write,out,snapshot}=harness(),q=input(),on=input(1);
 const before=snapshot();A.equal(F.revision(m,k,q),false);write(q);A.equal(snapshot(),before);
 A.equal(F.revision(m,k,on),true);T.journal.begin();A.throws(()=>write(on),{code:'NEEDS_REFRESH'});
 A.equal(T.journal.mark(),0);T.journal.end();A.equal(out.numLayers,1);A.equal(snapshot(),before);
});
test('one motion layer only, exact EV, shoulders, roll, idle and subsequent edits',()=>{
 const {F,m,k,out,post,input,write}=harness();write(input(1));
 const l=out.layer(1),fx=l.property('ADBE Effect Parade'),tr=fx.property(3),ev=fx.property(1);
 A.equal(m.finish51.version,8);A.equal(m.finish51.layers.length,1);A.equal(out.numLayers,2);
 A.equal(l.comment,'DOVE_FINISH51|xyz|0');A.equal(post.index,2);A.equal(l.adjustmentLayer,true);
 A.deepEqual([1,2,3].map(i=>fx.property(i).matchName),['ADBE Exposure2','CC RepeTile','ADBE Geometry2']);
 A.equal(ev.enabled,true);A.equal(tr.enabled,false);A.equal(fx.property(2).enabled,false);
 const ep=ev.property('ADBE Exposure2-0003');A.equal(evaluate(ep,.4),0);A.equal(evaluate(ep,.6),1);A.equal(evaluate(ep,.8),0);
 const q=input(-.5,20);A.equal(F.revision(m,k,q),false);write(q);F.guard(m,k);
 A.equal(evaluate(ep,.6,.5),-.25);A.ok(Math.abs(evaluate(tr.property('ADBE Geometry2-0007'),.5,.5)-10)<1e-8);
 A.ok(Math.abs(evaluate(tr.property('ADBE Geometry2-0007'),.7)+20)<1e-8);
 A.equal(evaluate(tr.property('ADBE Geometry2-0003'),.6),109);A.equal(evaluate(tr.property('ADBE Geometry2-0003'),.6,0),100);
 write(input());A.equal(l.enabled,false);A.ok([1,2,3].every(i=>!fx.property(i).enabled));F.guard(m,k);
 write(input(0,12));A.equal(l.enabled,true);A.equal(ev.enabled,false);A.equal(tr.enabled,true);
 A.equal(out.layer(1).id,l.id);A.equal(out.numLayers,2);A.equal(post.enabled,true);
});
test('guard protects edited state, reordered layers, wrong post, duplicates and orphan tags',()=>{
 for(const mutate of [
  ({out})=>out.layer(1).comment+=' changed',({out})=>out.layer(1).enabled=false,
  ({out})=>out.layer(1).locked=true,({out})=>out.layer(1).moveToEnd(),
  ({out})=>out.layer(1).property('ADBE Effect Parade').property(1).property('ADBE Exposure2-0003').expression='42',
  ({out,m})=>m.finish51.layers[0].source=out.id,({m})=>m.finish51.version=21,
  ({m})=>m.finish51.layers.length=0,({m})=>m.finish51.layers[0]=null,({m})=>delete m.finish51,
  ({out,post})=>out.layers.add(post.source).comment='DOVE_FINISH51|xyz|9',
  ({out,post})=>out.layers.add(post.source).name=post.name]){
  const x=harness();x.write(x.input(1));mutate(x);const before=x.snapshot();
  A.throws(()=>x.write(x.input(-1)),{code:'OWNERSHIP_CONFLICT'});A.equal(x.snapshot(),before);
 }
 const x=harness();x.write(x.input(1));const before=x.snapshot();
 A.throws(()=>x.write(x.input(-1),x.k,x.m,x.out.layer(1)),{code:'OWNERSHIP_CONFLICT'});A.equal(x.snapshot(),before);
});
test('journal rollback restores exact native controls; copied graph can be rebound once',()=>{
 const {F,T,m,k,out,write,input,duplicate,snapshot}=harness();write(input(1,12));
 const before=snapshot(),draft=duplicate();T.journal.begin();write(input(-1,-11),k,draft);
 A.ok(T.journal.mark()>0);A.equal(T.journal.rollback().failed,0);A.equal(snapshot(),before);F.guard(m,k);
 const copy=out.duplicate(),cp=duplicate();A.throws(()=>F.guard(cp,{out:copy}),{code:'OWNERSHIP_CONFLICT'});
 write(input(.25,0),{out:copy,mf:true},cp,copy.layer(2));F.guard(cp,{out:copy});
 A.notEqual(cp.finish51.layers[0].id,m.finish51.layers[0].id);A.equal(cp.finish51.out,copy.id);A.equal(snapshot(),before);
});
test('v1–3 records are inspected without migration, repair or self-references',()=>{
 for(const version of [1,2,3]){
  const {F,m,k,out,old,snapshot,input,write}=harness();old(version);
  const before=snapshot();F.guard(m,k);A.equal(snapshot(),before);
  for(const q of [input(),input(-1),input(1,5,true)]){
   A.throws(()=>F.revision(m,k,q),{code:'LEGACY_READ_ONLY'});A.throws(()=>write(q),{code:'LEGACY_READ_ONLY'});
   A.equal(snapshot(),before);
  }
  out.layer(3).enabled=true;A.throws(()=>F.guard(m,k),{code:'OWNERSHIP_CONFLICT'});
  A.throws(()=>write(input(1)),{code:'OWNERSHIP_CONFLICT'});
 }
});
function complete(){
 const x=harness(),{h,k,m}=x,art=new h.CompItem('art',384,192,1,1.2,30);
 art.layers.add(new h.FootageItem('measured clip'));
 k.finishPicture={id:art.id,start:0};k.folder=h.project.rootFolder;m.assets.extra=[];
 function full(){
  const comps=h.items.filter(q=>q instanceof h.CompItem);
  return JSON.stringify([m,h.items.map(q=>q.id),comps.map(c=>[c.id,c.name,c.numLayers,Array.from({length:c.numLayers},(_,i)=>h.g.inspectGraph(c.layer(i+1)))])]);
 }
 return {...x,art,full};
}
test('motion does not inspect material or add channel selectors, missing colour fails before publishing',()=>{
 const x=harness(),q=x.input(1,12);x.write(q);
 const before=x.snapshot(),z=x.input(-1,22,true);A.equal(x.F.revision(x.m,x.k,z),true);
 A.throws(()=>x.write(z),{code:'NEEDS_FRAMES'});A.equal(x.snapshot(),before);
 const y=x.F.route(z);A.equal(y.rgb,0);A.equal(y.lensCA,0);A.equal(z.rgb,75);A.equal(z.lensCA,85);
 x.write({...z,rgb:0,lensCA:0});A.equal(x.out.numLayers,2);
});
test('motion and colour activate in separate revisions and rebind only to verified right-hand inputs',()=>{
 const {F,T,out,m,k,input,write,duplicate,full}=complete(),exp=input(1),on=input(1,8,true);
 write(exp);A.equal(F.revision(m,k,on),true);
 const before=full();
 T.journal.begin();A.throws(()=>write(on),{code:'NEEDS_REFRESH'});A.equal(T.journal.mark(),0);T.journal.end();A.equal(full(),before);
 const cp=duplicate(),q=out.duplicate();q.name='second';cp.assets.stamp='new';
 write(on,{...k,out:q},cp,q.layer(2));F.guard(cp,{...k,out:q});F.guard(m,k);
 A.equal(cp.finish51.version,8);A.equal(cp.finish51.layers.length,8);A.equal(m.finish51.layers.length,1);
 A.equal(out.numLayers,2);A.equal(q.numLayers,9);A.equal(cp.assets.extra.length,3);
 A.equal(cp.finish51.branch.input.id,k.finishPicture.id);
});
test('true channel links, source identity and no clipping effect on unaltered footage',()=>{
 const {F,out,m,k,art,input,write}=complete();
 write(input(0,0,true));F.guard(m,k);A.equal(F.revision(m,k,input(0,0,true)),false);A.equal(out.numLayers,9);
 const source=out.layer(7).source,planes=[out.layer(6).source,out.layer(8).source];
 A.equal(source.layer(1).source.id,art.id);
 A.equal(art.layer(1).property('ADBE Effect Parade').numProperties,0);
 const v=out.layer(2),fx=out.layer(4).property('ADBE Effect Parade'),set=fx.property(1);
 A.equal(v.blendingMode,'NORMAL');A.equal(v.adjustmentLayer,true);
 A.equal(v.trackMatteLayer.id,out.layer(4).id);A.equal(out.layer(3).trackMatteLayer.id,out.layer(5).id);
 A.deepEqual(Array.from({length:9},(_,i)=>set.property('ADBE Set Channels-000'+(i+1)).value),[6,1,7,2,8,3,0,4,0]);
 for(const [i,d] of planes.entries()){
  A.notEqual(d.id,out.id);A.notEqual(d.id,art.id);A.equal(d.layer(1).source.id,source.id);
  const tr=d.layer(1).property('ADBE Transform Group'),pos=tr.property('ADBE Position'),scale=tr.property('ADBE Scale');
  for(const master of [0,.01,.175,.5,1,1.5,2]){
   const sign=i?-1:1,xy=evaluate(pos,.6,master),zoom=evaluate(scale,.6,master);
   A.ok(Math.abs(xy[0]-(192+sign*6.336*master))<1e-6);A.ok(Math.abs(xy[1]-(96+sign*1.152*master))<1e-6);
   A.ok(Math.abs(zoom[0]-(100+sign*2.89*master))<1e-6);
   A.equal(evaluate(v.property('ADBE Transform Group').property('ADBE Opacity'),.6,master),Math.min(100,100*master));
  }
  for(const t of [.2,.4,.8,.9]){
   A.equal(evaluate(scale,t)[0],100);A.equal(evaluate(pos,t)[0],192);
  }
 }
 const before=m.finish51.layers.map(z=>z.id).join(',');
 write(input());F.guard(m,k);A.equal(v.enabled,false);A.equal(out.layer(1).enabled,false);
 write(input(0,0,true));F.guard(m,k);A.equal(v.enabled,true);A.equal(m.finish51.layers.map(z=>z.id).join(','),before);
});
test('source identity, proxy, size, range, cycles and frame duration prevent changes',()=>{
 for(const change of [
  x=>x.k.finishPicture.id=x.out.id,x=>x.k.finishPicture.start=.6,x=>x.k.finishPicture.id=-8,
  x=>x.art.useProxy=true,x=>x.art.width++,x=>x.art.duration=.7,x=>x.art.frameDuration=1/24,
  x=>x.art.layers.add(x.out),x=>x.art.layer(1).source.useProxy=true
 ]){
  const x=complete();change(x);const before=x.full();A.throws(()=>x.write(x.input(1,20,true)),{code:'NEEDS_FRAMES'});A.equal(x.full(),before);
 }
});
test('bad layer order, matte, colour graph, expression, swapped channels and disabled input are detected',()=>{
 for(const change of [
  x=>x.out.layer(7).enabled=true,x=>x.out.layer(7).audioEnabled=true,
  x=>x.out.layer(7).moveToEnd(),x=>x.out.layer(8).replaceSource(x.art,false),
  x=>x.out.layer(4).property('ADBE Effect Parade').property(1).property('ADBE Set Channels-0001').setValue(8),
  x=>x.out.layer(4).property('ADBE Effect Parade').property(1).property('ADBE Set Channels-0007').setValue(8),
  x=>x.out.layer(6).source.layer(1).property('ADBE Transform Group').property('ADBE Position').expression='[12,88]',
  x=>x.out.layer(6).source.layer(1).locked=true,
  x=>x.out.layer(6).source.name='edited',x=>x.out.layer(6).source.useProxy=true,
  x=>x.out.layer(7).source.layer(1).property('ADBE Effect Parade').property(1).property(3).setValue(90),
  x=>x.out.layer(7).source.layer(1).property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),
  x=>x.out.layer(8).source.frameDuration=1/25,x=>x.out.layer(8).source.layer(1).timeRemapEnabled=true,
  x=>x.out.name='another composition',x=>x.out.layer(2).blendingMode='ADD',
  x=>x.out.layer(2).removeTrackMatte(),x=>x.out.layer(3).setTrackMatte(x.out.layer(4),'LUMA'),
  x=>x.out.layer(3).trackMatteType='ALPHA',x=>x.out.layer(3).property('ADBE Effect Parade').property(1).property('ADBE Exposure2-0019').setValue(.4),
  x=>x.out.layers.add(x.art).comment='DOVE_FINISH51|forged'
 ]){
  const x=complete();x.write(x.input(1,4,true));change(x);
  const before=x.full();
  for(const action of [()=>x.F.guard(x.m,x.k),()=>x.F.revision(x.m,x.k,x.input(1)),()=>x.write(x.input(-1))]){
   A.throws(action,{code:'OWNERSHIP_CONFLICT'},change.toString());A.equal(x.full(),before);
  }
 }
});
test('every native construction failure removes only its temporary output and leaves the previous state alone',()=>{
 for(const effect of ['ADBE Exposure2','CC RepeTile','ADBE Geometry2','ADBE CHANNEL MIXER','ADBE Easy Levels2',
  'ADBE Shift Channels','ADBE Set Channels']){
  const x=complete(),before=x.full();x.h.fail('effect',effect);
  A.throws(()=>x.write(x.input(1,11,true)),/Injected unavailable/);A.equal(x.full(),before,effect);
 }
 for(let position=1;position<=3;position++){
  const x=complete();x.write(x.input(1));const before=x.full(),real=x.T.newComp;let count=0;
  x.T.newComp=function(...a){if(++count===position)throw Error('fake creation failure');return real(...a);};
  A.throws(()=>x.write(x.input(1,12,true)),/fake creation/);A.equal(x.full(),before);
 }
});
test('late expression failures roll back every touched native field, existing layers and gates',()=>{
 for(let n=1;n<=22;n++){
  const x=complete();x.write(x.input(1,5,true));const before=x.full(),real=x.T.setE;
  let calls=0;x.T.setE=function(...a){real(...a);if(++calls===n)throw Error('late expression failure');};
  const q=x.input(-2,-12,true);q.rgb=29;q.lensCA=50;
  const draft=x.duplicate();x.T.journal.begin();A.throws(()=>x.write(q,x.k,draft),/late expression/);
  A.equal(x.T.journal.rollback().failed,0);A.equal(x.full(),before,'injection '+n);
  x.F.guard(x.m,x.k);
 }
});
test('duplicated revisions relink private signal comps and never rewrite earlier colour assets',()=>{
 const x=complete(),on=x.input(1,0,true);x.write(on);
 const original=x.snapshot(),ids=x.m.finish51.branch.comps.map(q=>q.id);
 const prior=ids.map(id=>x.h.g.inspectGraph(x.T.item(id).layer(1)));
 const cp=x.duplicate(),q=x.out.duplicate();q.name='private copy';cp.assets.stamp='separate';
 const values=x.input(.25,12,true);values.rgb=45;
 x.write(values,{...x.k,out:q},cp,q.layer(9));x.F.guard(cp,{...x.k,out:q});x.F.guard(x.m,x.k);
 A.equal(x.snapshot(),original);A.deepEqual(ids.map(id=>x.h.g.inspectGraph(x.T.item(id).layer(1))),prior);
 A.ok(cp.finish51.branch.comps.every(v=>!ids.includes(v.id)));
});
