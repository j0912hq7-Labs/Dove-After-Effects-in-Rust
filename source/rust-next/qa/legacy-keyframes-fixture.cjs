'use strict';
// Offline AE property model for transaction tests. No application or sockets.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const js=path.resolve(__dirname,'../Dove/js'),jsx=path.resolve(__dirname,'../Dove/jsx');
const curve=require('../Dove/js/curve-model.js');
const copy=x=>JSON.parse(JSON.stringify(x));
const types={LINEAR:'LINEAR',BEZIER:'BEZIER',HOLD:'HOLD'};
class Ease{constructor(speed,influence){Object.assign(this,{speed,influence});}}
function kernel(){
 if(!process.env.DOVE_KEYFRAME_TEST_WASM)return require('../Dove/js/rust-kernel.cjs').open();
 const wasm=fs.readFileSync(process.env.DOVE_KEYFRAME_TEST_WASM);
 const api=new WebAssembly.Instance(new WebAssembly.Module(wasm),{}).exports;
 return {call(q){
  const b=Buffer.from(JSON.stringify(q),'utf8'),offset=api.dove_input();
  if(b.length>api.dove_limit())throw Error('Input exceeds ABI capacity');
  new Uint8Array(api.memory.buffer,offset,b.length).set(b);
  const size=api.dove_call(b.length);if(!size)throw Error('No engine reply');
  const r=JSON.parse(Buffer.from(api.memory.buffer,api.dove_result(),size).toString('utf8'));
  if(!r.ok)throw Error(r.error);return r.data;
 }};
}
function makeRow(t,v,i,sel=true,bezier=true){
 const mode=bezier?'BEZIER':'LINEAR',n=Array.isArray(v)?v.length:1;
 const ease=sign=>[{speed:sign*i||0,influence:30+i%10}];
 return {t,v,sel,lin:mode,lout:mode,ein:ease(-1),eout:ease(1),cont:bezier,auto:false,label:i%16,
  spatialIn:Array(n).fill(-i||0),spatialOut:Array(n).fill(i),scont:bezier,sauto:false,rove:false};
}
class Property{
 constructor(c,id,values,opts={}){
  const l={id,index:id,name:'Test layer '+id,locked:false,containingComp:c,source:{id:50+id,duration:2,frameDuration:c.frameDuration,frameRate:1/c.frameDuration}};
  this.parentProperty=l;this.matchName='ADBE Rotate Z';this.propertyIndex=1;this.name='Value';
  this.propertyType='PROPERTY';this.propertyValueType='OneD';this.canSetExpression=true;this.expression='';this.expressionEnabled=false;
  this.keys=values.map((v,i)=>makeRow(v[0],v[1],i+1,v.length===2||v[2]));
  Object.assign(this,opts);this.writes=0;
 }
 get numKeys(){return this.keys.length;}
 get selectedKeys(){return this.keys.flatMap((k,i)=>k.sel?[i+1]:[]);}
 at(i){const e=this.keys[i-1];if(!e)throw Error('Missing key '+i);return e;}
 keyTime(i){return this.at(i).t;}
 keyValue(i){return copy(this.at(i).v);}
 keySelected(i){return this.at(i).sel;}
 setSelectedAtKey(i,s){this.at(i).sel=s;}
 keyLabel(i){return this.at(i).label;}
 setLabelAtKey(i,v){this.at(i).label=v;}
 keyInInterpolationType(i){return this.at(i).lin;}
 keyOutInterpolationType(i){return this.at(i).lout;}
 setInterpolationTypeAtKey(i,lin,lout){const k=this.at(i);Object.assign(k,{lin,lout});if(lin!=='BEZIER'||lout!=='BEZIER')k.cont=k.auto=false;}
 keyInTemporalEase(i){return copy(this.at(i).ein);}
 keyOutTemporalEase(i){return copy(this.at(i).eout);}
 setTemporalEaseAtKey(i,ein,eout){Object.assign(this.at(i),{ein:copy(ein),eout:copy(eout)});}
 keyTemporalContinuous(i){return this.at(i).cont;}
 keyTemporalAutoBezier(i){return this.at(i).auto;}
 setTemporalContinuousAtKey(i,v){this.at(i).cont=v;}
 setTemporalAutoBezierAtKey(i,v){this.at(i).auto=v;}
 keySpatialAutoBezier(i){return this.at(i).sauto;}
 keySpatialContinuous(i){return this.at(i).scont;}
 setSpatialAutoBezierAtKey(i,v){this.at(i).sauto=v;}
 setSpatialContinuousAtKey(i,v){this.at(i).scont=v;}
 keyInSpatialTangent(i){return copy(this.at(i).spatialIn);}
 keyOutSpatialTangent(i){return copy(this.at(i).spatialOut);}
 setSpatialTangentsAtKey(i,a,b){Object.assign(this.at(i),{spatialIn:copy(a),spatialOut:copy(b)});}
 keyRoving(i){return this.at(i).rove;}
 removeKey(i){this.keys.splice(i-1,1);}
 setValuesAtTimes(times,values){
  this.writes++;
  for(const [i,t] of times.entries()){
   const found=this.keys.find(k=>Math.abs(k.t-t)<1e-9);
   if(found)found.v=copy(values[i]);
   else{this.keys.push(makeRow(t,copy(values[i]),0,false,false));this.keys.sort((a,b)=>a.t-b.t);}
   if(this.failOnceAt===i){delete this.failOnceAt;throw Error('injected partial write');}
  }
 }
 native(t){
  const rows=this.keys;
  if(t<=rows[0].t)return copy(rows[0].v);
  if(t>=rows.at(-1).t)return copy(rows.at(-1).v);
  const i=rows.findIndex(k=>k.t>=t),a=rows[i-1],b=rows[i];
  if(b.t===t)return copy(b.v);
  if(a.lout==='HOLD')return copy(a.v);
  const u=(t-a.t)/(b.t-a.t);
  if(Array.isArray(a.v))return a.v.map((v,n)=>v+(b.v[n]-v)*u);
  return a.v+(b.v-a.v)*u;
 }
 valueAtTime(t,pre){
  const value=this.native(t);
  if(!this.expressionEnabled||pre)return value;
  if(!this.expression.startsWith('// DOVE_KEYFRAMES_2.7.1 '))throw Error('Never execute a foreign expression');
  return vm.runInNewContext(this.expression,{value,time:t,thisProperty:{valueAtTime:t=>this.native(t)}});
 }
}
function scene(dt=1/30,codec=JSON){
 const c={id:22,frameDuration:dt,selectedProperties:[]};
 const host={epoch:'test.1'};
 function reload(){
  const g={DoveCurve:curve,DoveJSON:codec,DoveRustHost:{epoch:()=>host.epoch}};
  vm.runInNewContext(fs.readFileSync(path.join(jsx,'keyframes.jsx'),'utf8'),{$:{global:g},KeyframeInterpolationType:types,KeyframeEase:Ease});
  host.K=g.DoveKeyframes;
 }
 reload();
 const add=(values=[[0,0],[0.4,100]],opts={})=>{
  const p=new Property(c,c.selectedProperties.length+1,values,opts);c.selectedProperties.push(p);return p;
 };
 const inspect=()=>copy(host.K.inspect(c));
 const send=(op,message={})=>{
  const name=op.slice('keyframe'.length).toLowerCase();
  if(!host.K[name])throw Error('Unknown operation '+name);
  return copy(host.K[name](c,message));
 };
 return {host,c,reload,add,inspect,send};
}
function plan(k,input){return k.call({op:'keyframes',...input});}
function args(h,k,pts,policy='hold'){
 const v=h.inspect();
 const lanes=v.targets.filter(t=>t.bake).map(t=>t.bake);
 const input={dt:h.c.frameDuration,curve:pts,lanes,action:'bake'};
 return {compId:v.compId,selectionToken:v.selectionToken,curve:pts,boundaryPolicy:policy,plan:lanes.length?plan(k,input):null};
}
module.exports={scene,Property,plan,kernel,args,copy,curve,js};
