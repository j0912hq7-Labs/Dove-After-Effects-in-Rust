'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{rig}=require('./lens-host.cjs');
const fx=l=>l.property('ADBE Effect Parade');
function trial(mode,card='pip',params={},copies=[]){
 const h=rig(card,false,params,{before(e){
  e.AVLayer.prototype.duplicate=function(){
   a.equal(this.name,'A · 定格');
   if(mode==='throw')throw Error('unavailable in this host');
   const q=this.clone(this.containingComp);q.moveBefore(this);copies.push(q);
   if(mode==='unknown')return undefined;
   if(mode==='bad'&&copies.length===2)q.audioEnabled=true;
   if(mode==='fx'&&copies.length===2)fx(q).property(1).name='unexpected';
   return q;
  };
 }});
 return {h,copies};
}
function state(h){
 const out=h.out();
 return JSON.parse(JSON.stringify(out._layers.map(l=>{
  const e=fx(l);
  return {name:l.name,enabled:l.enabled,audio:l.audioEnabled,mode:l.blendingMode,
   remap:l.timeRemapEnabled&&l.property('ADBE Time Remapping').expression,
   times:[l.inPoint,l.outPoint,l.startTime],matte:l.trackMatteLayer?.name,
   fx:Array.from({length:e.numProperties},(_,n)=>{const x=e.property(n+1);
    return [x.matchName,x.name,x.enabled,Array.from({length:x.numProperties},(_,j)=>{
     const y=x.property(j+1);return [y.matchName,y.expression,y.value];
    })];})};
 })));
}
test('only a private muted capture can supply two fresh copies of the texture block',()=>{
 const {h,copies}=trial('ok'),other=rig('pip'),first=h.out().layer('A · 定格');
 a.equal(copies.length,2);a.equal(new Set([first,...copies].map(l=>l.id)).size,3);
 a.equal(copies[0].name,'B · 定格');a.equal(copies[1].name,'B · 剪影');
 for(const l of copies){
  a.equal(l.source.id,h.meta().assets.seq);a.equal(l.audioEnabled,false);
  a.equal(l.property('ADBE Time Remapping').expression,h.meta().sideClock[1]);
  a.notEqual(fx(l).property(1),fx(first).property(1));a.equal(l.selected,false);
 }
 a.notEqual(fx(copies[0]).property(1),fx(copies[1]).property(1));
 a.equal(first.property('ADBE Time Remapping').expression,h.meta().sideClock[0]);
 a.deepEqual(state(h),state(other));
 for(const patch of [{flow:25},{master:5},{reveal:0},{reveal:1},{master:0},{master:100}]){
  h.apply(patch);other.apply(patch);a.deepEqual(state(h),state(other));
 }
 h.e.reconnect();h.apply({blur:37});a.equal(copies.length,2);
});
for(const mode of ['bad','fx','throw'])test('safe fallback after a confirmed '+mode+' copy',()=>{
 const {h,copies}=trial(mode);a.equal(copies.length,mode==='throw'?0:2);
 for(const l of copies)a.ok(!h.out()._layers.includes(l));
 a.deepEqual(state(h),state(rig('pip')));
});
test('an unidentified extra copy aborts the uncommitted output',()=>{
 a.throws(()=>trial('unknown'),/REMAP_COPY/);
});
test('a deferred texture stack does not duplicate an empty group',()=>{
 const {h,copies}=trial('ok','pip',{flow:0,rgb:0,sliceShift:0,blur:0,wriggle:0});
 a.ok(h.meta().dormantFx&1);a.equal(copies.length,0);h.apply({flow:35});a.equal(h.read().params.flow,35);
});
