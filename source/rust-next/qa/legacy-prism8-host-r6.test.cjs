'use strict';
// Synthetic AE graph. Uses the shipping Wasm and checked JS/JSX, never an AE process.
const A=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..'),l={read:p=>fs.readFileSync(path.join(root,p),'utf8')};
const win={window:{}};for(const f of ['presets','heritage'])vm.runInNewContext(l.read('Dove/js/'+f+'.js'),win);const {presets:pros}=win.window.DovePresets;
function reroot(s){const mod={exports:{}};const request=require('node:module').createRequire(path.join(root,'tests/lens-host.cjs'));vm.runInThisContext('(function(module,exports,require,__dirname){'+s+'\n})')(mod,mod.exports,request,path.join(root,'tests'));return mod.exports;}
const {rig}=reroot(l.read('tests/lens-host.cjs').replace('const engine=', "vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../Dove/js/heritage.js'),'utf8'),{window:win}); const engine=")),f8=l.read('Dove/jsx/finish51.jsx'),live8=l.read('Dove/jsx/live.jsx');
function sample(card='match',patch={},smooth=false,bits=32,change=()=>{}){
 return rig(card,smooth,{...patch},{adapter:pros.find(x=>x.id===card).adapter,before:e=>{
 e.project.bitsPerChannel=bits;e.context.AutoOrientType={NO_AUTO_ORIENT:0};
 if(pros.find(x=>x.id===card).adapter)for(const f of ['../js/heritage.js','heritage.jsx','stack.jsx','adapter33.jsx','host.jsx'])e.load(f);
 vm.runInContext(f8,e.context);vm.runInContext(live8,e.context);e.load('host.jsx');
 for(let i=1;i<=e.c.numLayers;i++){
 const l=e.c.layer(i),t=l.property('ADBE Transform Group');l.source.frameDuration=e.c.frameDuration;
 for(const [n,v] of [['Anchor Point',[960,540]],['Position',[960,540]],['Scale',[100,100]],['Rotate Z',0],['Opacity',75]])t.property('ADBE '+n).setValue(v);
 }
 change(e);
 }});
}
const high={finishHighlights:1,rgb:75,lensCA:85},motion={finishExposure:1,finishRoll:8};
const clean={finishHighlights:0,finishExposure:0,finishRoll:0};
function remove(h){
 const ans=h.e.dispatch('remove',{targetId:h.layer().id,compId:h.e.c.id,expectSig:h.read().sig});
 A.ok(ans.ok,ans.error);
}
function inspect(h,bitDepth){
 const m=h.meta(),fin=m.finish51,branch=fin.branch,out=h.out(),src=h.e.project.itemByID(branch.input.id);
 const own=new Set([out.id]),refs=branch.comps.map(v=>v.id),t=h.e.g.DoveBridge.tools;
 A.equal(fin.version,8);A.equal(fin.out,out.id);A.equal(fin.layers.length,8);A.equal(refs.length,3);
 A.equal(new Set([src.id,...refs,out.id]).size,5);
 const collector=t.findLayer(out,fin.layers[1].id),f=t.findLayer(out,fin.layers[3].id).property('ADBE Effect Parade').property(1);
 const blue=t.findLayer(out,fin.layers[2].id);A.equal(blue.trackMatteLayer.id,fin.layers[4].id);A.equal(collector.trackMatteLayer.id,fin.layers[3].id);A.equal(blue.trackMatteType,'LUMA');A.equal(collector.trackMatteType,'LUMA');
 for(const [v,row] of [[3,[100,-100,0,0]],[4,[0,-100,100,0]]]){
  const signal=t.findLayer(out,fin.layers[v].id).property('ADBE Effect Parade').property(2);
  for(let j=0;j<12;j++)A.equal(signal.property(j+1).value,row[j%4]);
 }
 A.equal(f.matchName,'ADBE Set Channels');A.ok(collector.enabled);A.ok(collector.adjustmentLayer);
 for(let i=0;i<3;i++){
  const link=t.findLayer(out,fin.layers[5+i].id);A.ok(!link.enabled);A.ok(!link.adjustmentLayer);
  A.ok(link.index>collector.index);A.ok(!own.has(link.source.id));own.add(link.source.id);
  A.equal(link.source.id,refs[i]);A.equal(f.property('ADBE Set Channels-000'+(2*i+1)).value,link.index);
  A.equal(link.source.layer(1).source.id,i===1?src.id:refs[1]);
 }
 A.equal(f.property('ADBE Set Channels-0007').value,0);A.equal(f.property('ADBE Set Channels-0008').value,4);
 A.equal(f.property('ADBE Set Channels-0009').value,0);
 const y=h.e.project.itemByID(refs[1]).layer(1),fx=y.property('ADBE Effect Parade');
 A.equal(y.startTime,branch.input.start);
 if(branch.input.raw){
  const raw=branch.input.raw;A.equal(src.numLayers,2);
  for(let i=0;i<2;i++){
   const original=t.findLayer(h.e.c,[m.aId,m.bId][i]),cut=src.layer(2-i);
   A.equal(raw.original[i].id,original.id);A.notEqual(cut.id,original.id);A.equal(cut.source.id,original.source.id);
   A.equal(cut.startTime,original.startTime);A.equal(cut.inPoint,original.inPoint);A.equal(cut.outPoint,original.outPoint);
   A.equal(t.opacity(cut).value,75);A.ok(!cut.audioEnabled);
  }
  A.equal(branch.input.gain,1);A.equal(branch.input.start,0);
 }else{
  A.equal(src.id,m.running?.nativeColor||m.gradientColor?.nativeColor||m.assets.seq);
  A.ok(Math.abs(branch.input.start-m.stills.first*h.e.c.frameDuration)<1e-6);
  A.equal(branch.input.gain,m.running?.nativeColor||m.gradientColor?.nativeColor?1:m.stills.gain);
 }
 const boosted=branch.input.gain===10;
 if(boosted){A.equal(bitDepth,32);A.equal(fx.property(1).matchName,'ADBE Exposure2');}
 A.equal(fx.property(boosted?2:1).matchName,'ADBE CHANNEL MIXER');
}
for(const bits of [8,16,32])test('live preset coverage and independent material at '+bits+' bpc',()=>{
 const cards=pros.filter(x=>x.engine==='live');A.equal(cards.length,66);
 for(const x of cards){
  try{
   const h=sample(x.id,{},Boolean(x.requiresAnalysis),bits),original=h.meta();
   A.ok(!original.finish51);h.apply(motion);A.equal(h.meta().finish51.layers.length,1);
   A.ok(!h.meta().finish51.branch);h.apply(high);inspect(h,bits);
   h.apply({rgb:45,finishRoll:-10,finishExposure:-1});inspect(h,bits);
   const active=h.meta(),sig=h.read().sig;
   h.apply(clean);const m=h.meta();A.notEqual(h.read().sig,sig);
   for(const slot of m.finish51.layers)A.ok(!h.e.g.DoveBridge.tools.findLayer(h.out(),slot.id).enabled);
   A.equal(m.finish51.branch.input.id,active.finish51.branch.input.id);
   const ids=Array.from(m.assets.extra);remove(h);
   A.deepEqual(ids.filter(id=>h.e.project.itemByID(id)),[]);
  }catch(error){error.message=x.id+': '+error.message;throw error;}
 }
});
function state(h){
 return JSON.stringify([h.e.items.map(q=>q.id),h.meta(),h.layer().source.id,h.layer().comment]);
}
test('material and signal failures remove only unpublished items',()=>{
 for(const id of ['match','gradientwipe','flash','smart']){
  const h=sample(id);h.apply(motion);const before=state(h);
  h.e.fail('effect','ADBE Set Channels');
  let r=h.send(high);A.ok(!r.ok);A.match(r.error,/Injected unavailable effect/);A.equal(state(h),before);
  h.e.fail('effect',null);h.apply(high);inspect(h,32);
  const graph=h.meta(),src=h.e.project.itemByID(graph.finish51.branch.input.id);
  src.useProxy=true;const old=state(h);r=h.send({rgb:12});A.ok(!r.ok);A.equal(state(h),old);
 }
});
test('a late injected copy failure leaves both user clips and the last published version intact',()=>{
 for(const n of [0,1]){
  const h=sample('flash');h.apply(motion);
  const x=h.e.g.DoveBridge.tools.findLayer(h.e.c,[h.meta().aId,h.meta().bId][n]);
  const before=state(h),fn=x.copyToComp;
  x.copyToComp=function(c){fn.call(this,c);throw Error('injected after copy');};
  const r=h.send(high);A.ok(!r.ok);A.match(r.error,/injected after copy/);A.equal(state(h),before);
 }
});
test('raw branch cannot silently consume another layer or a changed opacity',()=>{
 for(const id of ['flash','gradientwipe']){
  const h=sample(id);h.apply(high);
  const m=h.meta(),a=h.e.g.DoveBridge.tools.findLayer(h.e.c,m.aId),opacity=h.e.g.DoveBridge.tools.opacity(a);
  opacity.setValue(20);
  const before=state(h),r=h.send({rgb:46});A.ok(!r.ok);A.equal(state(h),before);A.equal(opacity.value,20);
 }
});
test('pasted hosts rebind red and blue but retain an independently checked reference to the same two trims',()=>{
 for(const id of ['flash','gradientwipe']){
  const h=sample(id);h.apply(high);const prior=h.meta(),first=h.layer(),memo=first.comment;
  first.copyToComp(h.e.c);h.apply({rgb:49});const next=h.meta();
  A.notEqual(next.assets.output,prior.assets.output);A.equal(first.comment,memo);
  A.equal(next.finish51.branch.input.id,prior.finish51.branch.input.id);
  for(const comp of next.finish51.branch.comps)A.ok(!prior.finish51.branch.comps.some(q=>q.id===comp.id));
  remove(h);A.equal(h.layer().id,first.id);A.equal(h.meta().params.rgb,75);
  h.apply({rgb:24});inspect(h,32);remove(h);
  for(const k of next.assets.extra)A.ok(!h.e.project.itemByID(k));
 }
});
