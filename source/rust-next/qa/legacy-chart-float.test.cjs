'use strict';
const a=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {options,source,isolate,cases}=require('./legacy-chart-float.cjs');
function prep(){
 const names=['A · 定格','Dove Holdout A','Dove · 实时','Dove · 后期'];
 const x={content:'ecb82ae2',frame:18,points:[240,336],target:{uid:'test',type:'match'},prismPair:{plain:true},op:'prismPoint'};
 const p={bitsPerChannel:32},c={numLayers:3},out={id:102,numLayers:4,layer:i=>layers[i-1]};
 const effects=[{name:'Dove 还原亮度',matchName:'ADBE Exposure2',enabled:true},{name:'Dove 衔接',matchName:'ADBE Gradient Wipe',enabled:true}];
 const layers=names.map((name,i)=>({id:100+i,index:i+1,name,comment:i===1?'DOVE_HOLD_V1|A|111|2':'',containingComp:out,
   source:{id:5},timeRemapEnabled:true,enabled:true,blendingMode:['ALPHA_ADD','SILHOUETE_ALPHA','NORMAL','NORMAL'][i],
   property(n){if(n==='ADBE Effect Parade')return {numProperties:2,property:i=>effects[i-1]};
    return {property:()=>({valueAtTime:()=>100})};}}));
 const m={uid:'test',params:{master:100,rgb:0,lensCA:0,match:0},preset:'match',motionV:1,coverageMix:1,
   running:{mode:'captured'},stills:{gain:10},assets:{output:102,seq:5},aId:4,bId:8};
 const target={enabled:true,source:{id:102},comment:'neutral',collapseTransformation:true};
 const left={id:4},right={id:8,enabled:true};
 const state=()=>JSON.stringify({layers,effects,target,left,right},(key,v)=>key==='containingComp'?null:v);
 const fn=vm.runInNewContext('('+isolate.toString()+')',{BlendingMode:{NORMAL:'NORMAL',ALPHA_ADD:'ALPHA_ADD',SILHOUETE_ALPHA:'SILHOUETE_ALPHA'}});
 return {state,x,m,target,layers,effects,read:f=>fn(x,null,p,c,null,f,m,out,target,left,right)};
}
test('only a known paired float chart can be instrumented',()=>{
 a.equal(options('float').cases.length,16);a.throws(()=>options('untagged'));
 for(const trialMode of cases){
  const h=prep();h.x.trialMode=trialMode;
  const code=source(h.x);a.ok(code.includes('graph not restored'));new vm.Script(code);
  const original=h.state();let calls=0;
  const r=h.read(()=>{calls++;return 'evaluated';});
  a.equal(calls,1);a.equal(r.spots,'evaluated');a.equal(r.restored,true);a.equal(r.op,trialMode);
  a.equal(h.state(),original);
 }
});
test('each sample failure restores every control and leaves the source graph alone',()=>{
 for(const trialMode of cases){
  const h=prep();h.x.trialMode=trialMode;
  const original=h.state();a.throws(()=>h.read(()=>{throw Error('simulated expression error');}),/simulated/);
  a.equal(h.state(),original);
 }
});
test('an unexpected target, mode, opacity recipe or source is not touched',()=>{
 for(const change of [h=>h.m.uid='other',h=>h.x.trialMode='bogus',h=>h.m.params.master=89,
  h=>h.target.enabled=false,h=>h.layers[1].comment='',h=>h.layers[0].source.id=42,h=>h.effects[1].enabled=false]){
  const h=prep();h.x.trialMode='normalRaw';change(h);const original=h.state();let reads=0;
  a.throws(()=>h.read(()=>reads++));a.equal(h.state(),original);a.equal(reads,0);
 }
});

test('two-sided sampling reads only the requested chart frames and verifies the native graph',()=>{
 for(const testFrame of [15,17,18,20])for(const target of [false,true]){
  const {x}=prep();if(!target)x.target=null;
  const code=source({...x,testFrame,signed:true});new vm.Script(code);
  a.ok(code.includes('t.valueAtTime(x.testFrame*fd,false)')&&code.includes('frame:x.testFrame,points:x.points,text:text'));
  a.ok(code.includes('invalid holder')&&!code.includes('graph not restored'));
 }
 const {x}=prep();a.throws(()=>source({...x,testFrame:7,signed:true}));
});

test('a multi-frame receipt must identify the independently requested sample',()=>{
 const {parseFloatPoints}=require('./legacy-bpc-metric.cjs');
 const points=[240,336],stamp='12345678',v={bpc:32,points,text:stamp+'|3,2,1,1,-.25,-.2,-.1,.28',frame:15};
 a.equal(parseFloatPoints(v,stamp,points,15).spots.negative[0],-.25);
 a.throws(()=>parseFloatPoints(v,stamp,points));
 a.throws(()=>parseFloatPoints(v,stamp,points,17));
 a.throws(()=>parseFloatPoints({...v,frame:14},stamp,points,14));
});
