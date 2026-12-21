'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const {edit}=require('./host-harness.cjs');
const win={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Dove/js/param-edit.js'),'utf8'),{window:win});
test('nested viewer origin 274 can show 61 when its actual time is -213. Stop all creation routes before a write.',()=>{
 for(const frame of [-213,77]){
  const e=edit();e.c.displayStartFrame=274;e.c.time=frame*e.c.frameDuration;e.c.duration=77*e.c.frameDuration;
  const r=e.dispatch('status',{head:true});assert.ok(r.ok,r.error);
  assert.equal(r.data.frameCount,77);assert.equal(r.data.outside,true);
  const start=e.c.numLayers;
  for(const cmd of ['prepare','stack','rotoCapture','camPrepare']){
   const a=e.dispatch(cmd,{compId:e.c.id,atCti:true,fx:'flash',frames:12,preset:{id:'flash',name:'Flash'},params:{}});
   assert.equal(a.code,'OUTSIDE_COMP',cmd);assert.equal(e.c.numLayers,start);
  }
  e.c.time=61*e.c.frameDuration;
  assert.equal(e.dispatch('status',{}).data.outside,false);
 }
});
test('new Roto requests cannot follow a moved playhead',()=>{
 const e=edit();e.c.time=2;
 const r=e.dispatch('rotoCapture',{compId:e.c.id,atCti:true,expect:{time:1},frames:12,params:{}});
 assert.equal(r.code,'TARGET_MOVED');
});
test('inspector uses actual window limits after AE clamps a shot, and live input while changing duration',()=>{
 const b={fps:30,window:[0,11/30],params:{durationFrames:12,peak:50},cue:{cut:null,peak:2}};
 const counts=(p,c)=>JSON.parse(JSON.stringify(win.DoveParameter.frameCounts(p,c)));
 assert.deepEqual(counts({durationFrames:12,peak:50},b),{n:12,pre:2,post:9});
 assert.deepEqual(counts({durationFrames:16,peak:50},b),{n:16,pre:8,post:7});
 assert.deepEqual(counts({durationFrames:12,peak:25},b),{n:12,pre:3,post:8});
 assert.deepEqual(counts({durationFrames:12,peak:50},null),{n:12,pre:6,post:5});
});

test('only the hidden reference for a full-scope single flash is scaled. Restoring the viewer is unconditional',()=>{
 function run(time,extra,fail){
  const e=edit(),c=e.c; c.width=2160;c.height=3840;c.resolutionFactor=[18,18];c.time=time;
  const reads=[];
  c.saveFrameToPng=()=>{reads.push(Array.from(c.resolutionFactor));if(fail)throw Error('render interrupted')};
  const result=e.dispatch('prepare',{atCti:true,compId:c.id,preset:{id:'flash',name:'Flash'},params:{flash:55},picture:'stills',expect:{time},frames:12,...extra});
  assert.deepEqual(Array.from(c.resolutionFactor),[18,18]);
  assert.equal(result.ok,!fail,result.error);
  return reads;
 }
 assert.deepEqual(run(1,{}),[[4,4]]);
 assert.deepEqual(run(1,{},true),[[4,4]]);
 assert.deepEqual(run(2,{}),[[1,1],[1,1]]);
 assert.deepEqual(run(1,{params:{flash:55,edgeGlow:5}}),[[1,1],[1,1]]);
 assert.ok(run(1,{picture:'sequence'}).every(r=>r[0]===1&&r[1]===1));
});
test('reference-dependent edits on a small flash ask for a recapture instead of reusing the cheaper sample',()=>{
 const e=edit();e.c.time=1;e.c.width=2160;e.c.height=3840;
 const r=e.card({atCti:true,compId:e.c.id,preset:{id:'flash',name:'Flash'},params:{flash:55},frames:12,picture:'stills',expect:{time:1}});
 assert.ok(r.ok,r.error);
 const l=e.transitions()[0],m=e.g.DoveBridge.metadata(l);
 assert.equal(m.stills.referenceFactor,4);
 assert.equal(e.dispatch('update',{compId:e.c.id,targetId:l.id,params:{...m.params,edgeGlow:23}}).code,'NEEDS_FRAMES');
 assert.equal(e.g.DoveBridge.metadata(l).params.edgeGlow,0);
});
