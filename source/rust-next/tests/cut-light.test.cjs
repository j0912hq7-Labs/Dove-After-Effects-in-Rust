'use strict';
// At an edit the native flash must follow the real A/B layers, even when
// neither needs to be imported as a held reference. Keep both witnesses.
const {edit}=require('./host-harness.cjs'),test=require('node:test'),a=require('node:assert/strict');
function start(extra={}) {
 const e=edit(),{c}=e;c.time=2;c.width=2160;c.height=3840;c.resolutionFactor=[18,18];
 const reads=[],save=c.saveFrameToPng.bind(c);c.saveFrameToPng=(...args)=>{reads.push(args[0]);return save(...args);};
 const req={compId:c.id,atCti:true,expect:{time:2},picture:'stills',scope:'full',pair:false,stack:true,frames:12,
    preset:{id:'flash',name:'闪白'},params:{flash:55,bloom:30,highlightSafe:0,mapLuma:50,lumaBright:1,shakeOn:0},
    directLight:true,timelineLight:true,...extra};
 const r=e.dispatch('prepare',req);a.ok(r.ok,r.error);
 const j=r.data.data.job;
 const build=patch=>e.dispatch('build',{compId:c.id,job:j.id,preset:req.preset,params:req.params,...patch});
 const meta=()=>e.g.DoveBridge.metadata(e.transitions()[0]);
 const edit1=params=>e.dispatch('update',{compId:c.id,targetId:e.transitions()[0].id,params});
 return {e,c,req,j,build,reads,meta,edit1};
}
test('flash at a real cut keeps both witnesses and builds only the editable four-layer light rig',()=>{
 const {e,c,j,build,reads,meta,edit1}=start();
 a.deepEqual([j.first,j.last,j.reference.a,j.reference.b],[47,48,e.A.id,e.B.id]);
 a.ok(j.directLight);a.equal(j.dir,'');a.equal(reads.length,0);a.equal(e.g.DoveCapture.outstanding().frames,0);
 const r=build();a.ok(r.ok,r.error);a.equal(r.data.state,'ready');
 a.ok(r.data.stills.currentLight&&r.data.stills.directLight&&!r.data.stills.heldPair);
 a.equal(e.project.itemByID(meta().assets.output).numLayers,4);a.equal(meta().assets.map,null);
 const stamp=meta().uid,time=meta().window;
 for(const p of [{flash:17},{bloom:55},{master:73},{master:0},{master:73}]){
   const k=edit1(p);a.ok(k.ok,k.error);
   a.equal(meta().uid,stamp);a.deepEqual(meta().window,time);
   for(const key of Object.keys(p))a.equal(meta().params[key],p[key]);
 }
 e.reconnect();a.equal(e.dispatch('read',{compId:c.id,targetId:r.data.targetId}).data.state,'ready');
 for(const k of ['mapDepth','edgeGlow','flow','wriggle','rgb','blur','sliceShift']){
  a.equal(edit1({[k]:29}).code,'NEEDS_FRAMES');a.equal(meta().params[k],0);
 }
 a.equal(reads.length,0);
 const refreshed=e.refresh(r.data.targetId,c.id,{params:{edgeGlow:21}});
 a.ok(refreshed.ok,refreshed.error);a.equal(reads.length,2);
 a.ok(!meta().directLight);a.equal(meta().params.edgeGlow,21);
 a.equal(meta().params.master,73);a.equal(meta().params.flash,17);a.equal(meta().params.bloom,55);
 a.deepEqual(meta().window,time);a.equal(e.transitions().length,1);
});
test('sequence, paired inputs, opt-out and spatial effects still acquire real frames at the cut',()=>{
 for(const patch of [{pair:true},{timelineLight:false},{directLight:false},{picture:'sequence'},
  ...['mapDepth','edgeGlow','flow','wriggle','rgb','blur','sliceShift','mapSubject','match'].map(k=>({params:{[k]:30}}))]){
  const {j,reads}=start(patch);a.ok(!j.directLight,JSON.stringify(patch));a.ok(reads.length>=2,JSON.stringify(patch));
 }
});
test('changing either real shot after preparing the light stops before editing',()=>{
 for(const side of ['A','B']){
  const {e,build}=start();e[side].startTime+=.125;
  const r=build();a.equal(r.ok,false);a.match(r.code,/SOURCE_CHANGED|SHOT_CHANGED|TARGET_CHANGED/);a.equal(e.transitions().length,0);
 }
});
test('direct flash will not consume a changed card or data request',()=>{
 for(const patch of [{preset:{id:'bright'}},{params:{rgb:1}},{params:{mapDepth:1}},{data:{}},{picture:'sequence'},{adapter:'timeslice'}]){
  const {e,build}=start();const r=build(patch);a.equal(r.ok,false);a.equal(r.code,'NEEDS_REFRESH');a.equal(e.transitions().length,0);
 }
});
