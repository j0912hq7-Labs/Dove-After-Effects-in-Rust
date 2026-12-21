'use strict';
// Complete host/wasm calls over synthetic AE objects. No AE and no file removals.
const A=require('node:assert/strict'),test=require('node:test');
const {rig}=require('../tests/lens-host.cjs');
function sample(card='match',bits=32){
 return rig(card,false,{}, {before(e){
  e.project.bitsPerChannel=bits;
  for(let i=1;i<=e.c.numLayers;i++){
   const l=e.c.layer(i),t=l.property('ADBE Transform Group');l.source.frameDuration=e.c.frameDuration;
   for(const [n,v] of [['Anchor Point',[960,540]],['Position',[960,540]],['Scale',[100,100]],['Rotate Z',0],['Opacity',75]])t.property('ADBE '+n).setValue(v);
  }
 }});
}
function remove(h,l=h.layer()){
 const request={compId:h.e.c.id,targetId:l.id},read=h.e.dispatch('read',request);A.ok(read.ok,read.error);
 const r=h.e.dispatch('remove',{...request,expectSig:read.data.sig});A.ok(r.ok,r.error);
}
function present(e,ids,alive=true){
 for(const id of ids)if(id)A.equal(!!e.project.itemByID(id),alive,'project item '+id);
}
function all(a){
 return [a.folder,a.output,a.map,a.band,a.stillA,a.stillB,a.smallA,a.smallB,a.depth,a.seq,...(a.extra||[]),
 a.slices?.comp,a.slices?.shift,...Object.values(a.data||{})].filter(Boolean);
}
for(const card of ['smart','match'])for(const mode of ['same','fork','original'])test('shared stills after removing '+card+' '+mode,()=>{
 for(const bits of [8,16,32]){
  const h=sample(card,bits),e=h.e,l=h.layer(),m=h.meta(),a=m.assets;
  A.equal(m.running.mode,'captured');A.ok(a.seq);
  A.equal(e.project.itemByID(a.stillA).usedIn.length,0);
  const media=Array.from(e.disk.files.keys()).sort();
  l.copyToComp(e.c);const q=h.layer();A.notEqual(q.id,l.id);
  if(mode!=='same')h.apply({blur:22});
  const b=h.meta().assets;
  A.equal(a.output===b.output,mode==='same');
  const target=mode==='original'?l:q,survivor=mode==='original'?q:l;
  const keep=e.g.DoveBridge.metadata(survivor).assets,ref=survivor.comment;
  remove(h,target);
  A.equal(h.layer().id,survivor.id);A.equal(survivor.comment,ref);
  present(e,all(keep));A.deepEqual(Array.from(e.disk.files.keys()).sort(),media);
  h.apply({blur:11});A.equal(h.meta().params.blur,11);remove(h);
  present(e,[...all(a),...all(b)],false);
 }
});
test('an unselected off-comp copy still owns frames when every layer is disabled',()=>{
 const h=sample(),e=h.e,m=h.meta(),other=new e.CompItem('offscreen'),ids=all(m.assets);
 h.layer().copyToComp(other);const copy=other.layer(1);
 copy.enabled=false;copy.selected=false;copy.locked=true;
 remove(h);present(e,ids);A.equal(e.g.DoveBridge.metadata(copy).assets.seq,m.assets.seq);
 copy.locked=false;e.g.DoveLive.remove(copy);present(e,ids,false);
});
test('retain references from auxiliary outputs, depth and all five sequence planes',()=>{
 const h=sample(),e=h.e,m=h.meta(),other=new e.CompItem('other'),folder=e.project.itemByID(m.assets.folder),owned=[];
 function picture(n){
  const f=new e.FootageItem(n);f.parentFolder=folder;
  f.comment='DOVE_ASSET_V1|'+JSON.stringify({folder:folder.id});owned.push(f.id);return f.id;
 }
 const a=m.assets;
 a.data={};for(const name of ['mask','dist','depth','motion','sort'])a.data[name]=picture(name);
 a.depth=picture('auxiliary depth');
 const extra=picture('adapter only');
 e.g.DoveBridge.save(h.layer(),m);
 h.layer().copyToComp(other);const copy=other.layer(1),clone=e.g.DoveBridge.metadata(copy);
 clone.depth={assets:{still:a.depth}};
 clone.adapter={assets:{future:extra,plates:[a.data.depth,a.data.sort]}};
 delete clone.assets.depth;delete clone.assets.data.depth;delete clone.assets.data.sort;
 e.g.DoveBridge.save(copy,clone);
 const untouched=new e.FootageItem('untouched user work');untouched.parentFolder=folder;
 const manual=new e.CompItem('manual');manual.layers.add(e.project.itemByID(a.data.motion));
 remove(h);present(e,owned);present(e,[untouched.id,folder.id,manual.id]);
 e.g.DoveLive.remove(copy);
 present(e,[untouched.id,folder.id,a.data.motion]);
 present(e,owned.filter(id=>id!==a.data.motion),false);
});
test('unknown or unreadable owner leaves all media available for recovery',()=>{
 for(const invalid of ['bad','denied']){
  const h=sample(),e=h.e,a=h.meta().assets,other=new e.CompItem('held');
  const u=other.layers.add(e.project.itemByID(a.stillA));
  if(invalid==='bad')u.comment='DOVE_BRIDGE_V1|{';
  else Object.defineProperty(u,'comment',{get(){throw Error('unreadable test layer');}});
  e.g.DoveLive.remove(h.layer());present(e,all(a));
 }
});
