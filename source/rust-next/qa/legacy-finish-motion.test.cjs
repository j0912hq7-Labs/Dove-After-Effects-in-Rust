'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const C=require('./legacy-finish-motion-candidate.cjs');
function harness(){
 const h=require('../tests/ae-mock.cjs').makeHost();
 h.load('bridge.jsx');
 // The VM-only inspector can sign inert historical records without instantiating
 // any historical colour effects or executing their old code.
 const code=C.candidate().replace('g.DoveFinish51={','g.inspectGraph=signature;g.DoveFinish51={');
 vm.runInContext(code,h.context,{filename:'offline-motion-v7.jsx'});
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
test('candidate is bound to the audited file and contains no colour selectors',()=>{
 const js=C.candidate();A.equal(C.version,7);A.throws(()=>C.candidate(js));
 A.doesNotMatch(js,/ADBE Set Channels|ADBE Shift Channels|selfChannel|function highlights/);
 A.ok(js.includes("g.DoveFinish51="));
});
test('empty branch creates nothing, first activation is structural and cannot run inside a journal',()=>{
 const {F,T,k,m,input,write,out,snapshot}=harness(),q=input(),on=input(1);
 const before=snapshot();A.equal(F.revision(m,k,q),false);write(q);A.equal(snapshot(),before);
 A.equal(F.revision(m,k,on),true);T.journal.begin();A.throws(()=>write(on),{code:'NEEDS_REFRESH'});
 A.equal(T.journal.mark(),0);T.journal.end();A.equal(out.numLayers,1);A.equal(snapshot(),before);
});
test('one motion layer only, exact EV, shoulders, roll, idle and subsequent edits',()=>{
 const {F,m,k,out,post,input,write}=harness();write(input(1));
 const l=out.layer(1),fx=l.property('ADBE Effect Parade'),tr=fx.property(3),ev=fx.property(1);
 A.equal(m.finish51.version,7);A.equal(m.finish51.layers.length,1);A.equal(out.numLayers,2);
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
test('colour opt-in cannot silently fall through or partially create motion',()=>{
 for(const existing of [false,true]){
  const {F,m,k,input,write,snapshot}=harness();if(existing)write(input(1));
  const before=snapshot(),high=input(-1,15,true);
  for(const fn of [()=>F.route(high),()=>F.revision(m,k,high),()=>write(high)]){
   A.throws(fn,{code:'HIGHLIGHT_UNAVAILABLE'});A.equal(snapshot(),before);
  }
  const idle={...high,rgb:0,lensCA:0};A.equal(F.route(idle),idle);
 }
});
test('guard protects edited state, reordered layers, wrong post, duplicates and orphan tags',()=>{
 for(const mutate of [
  ({out})=>out.layer(1).comment+=' changed',({out})=>out.layer(1).enabled=false,
  ({out})=>out.layer(1).locked=true,({out})=>out.layer(1).moveToEnd(),
  ({out})=>out.layer(1).property('ADBE Effect Parade').property(1).property('ADBE Exposure2-0003').expression='42',
  ({out,m})=>m.finish51.layers[0].source=out.id,({m})=>m.finish51.version=8,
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
