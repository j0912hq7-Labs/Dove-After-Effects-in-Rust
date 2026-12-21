'use strict';
// Pure, offline comparison. The original 5.0 sources run in a VM with only
// effect, mask and slider sinks. No host, CEP, project or file writes.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),A=require('node:assert/strict');
const l=require('./legacy-data.cjs'),{edit}=require('../tests/host-harness.cjs');
const legacyFiles=['js/speed-curves.js','jsx/core-rig.jsx','jsx/transitions-50.jsx'];
const base=['flash','leak','glow','slices','blur'];
const info={
 flash:['Dove 提亮','ADBE Exposure2',[8,9,13,14,18,19]],
 leak:['Dove 漏光','ADBE Ramp',[1,3,0]],
 glow:['Dove 柔光','ADBE Glo2',[4]],
 slices:['Dove 切片','ADBE Offset',[1]],
 blur:['Dove 柔焦','ADBE Gaussian Blur 2',[1]]
};
const clone=v=>JSON.parse(JSON.stringify(v));
function wasm(input=process.env.DOVE_OVERLAY_WASM||path.join(l.dir('RN'),'wasm','engine.wasm')){
 // Use the same ABI as rust-kernel.cjs, with an optional isolated dev build.
 const buffer=fs.readFileSync(input),x=new WebAssembly.Instance(new WebAssembly.Module(buffer),{}).exports;
 function recipe(t,params){
  const body=Buffer.from(JSON.stringify({op:'recipe',card:t,params}));
  A.ok(body.length<=x.dove_limit());
  const ptr=x.dove_input();
  new Uint8Array(x.memory.buffer,ptr,body.length).set(body);
  const len=x.dove_call(body.length),out=x.dove_result(),ret=JSON.parse(Buffer.from(x.memory.buffer,out,len));
  A.ok(ret.ok,ret.error);return ret.data.params;
 }
 A.equal(recipe('glow',{response50:1,intensity50:100})._doveOverlay50?.gain,.85,
  '请为 DOVE_OVERLAY_WASM 指定含 5.0 兼容调节的隔离引擎');
 return {recipe,sha256:l.sha(input)};
}
function legacy(){
 const g={DoveJSON:JSON,DoveCuts:{version:'5.0.0'}};
 const scope=vm.createContext({$:{global:g},Shape:function(){},MaskMode:{ADD:1}});
 const refs={};
 for(const f of legacyFiles){
  const file=path.join(l.dir('5.0'),f),src=l.read(file);refs[f]=l.sha(file);
  const code=src.replace('function progressProp(l) { return param(l, \'Dove_P\', 1); }','function progressProp(l) { return l.progress; }')
    .replace('g.DoveTransitions50 = {','g._cards = CARDS; g.DoveTransitions50 = {');
  vm.runInContext(code,scope,{filename:f});
 }
 const T=g.DoveT;
 A.ok(T&&T.writeProgress&&g._cards);
 function build(t,w,h,n,k,p,cut=1){
  const values={},code={},bands=[],fd=1/30;
  const start=cut-k*fd;
  const fake={inPoint:start,outPoint:start+n*fd,progress:{numKeys:0,setValuesAtTimes(times,v){this.times=times;this.samples=v;}},
    property(key){A.equal(key,'ADBE Mask Parade');return {addProperty(){return {property(){return {setValue(s){bands.push(clone(s.vertices));}};}};}};}};
  T.set=(layer,fx,i,v)=>{values[i]=clone(v);};T.expr=(layer,fx,i,v)=>{code[i]=v;};
  T.tr=()=>({});T.safeExpr=(target,script)=>{code[0]=script;};
  const old={direction:p.angle50,count:p.count50,seed:p.seed50,style:p.style50,color:p.tint50,
   intensity:p.intensity50,blur:p.blur50};
  scope.serial=JSON.stringify(old);
  g._cards['fx-'+t].write(fake,'single',{W:w,H:h,w:{tc:cut}},vm.runInContext('JSON.parse(serial)',scope));
  T.writeProgress(fake,start,start+n*fd,'bell',{fd,peak:cut,bell:true});
  const progress=fake.progress;
  A.equal(progress.samples.length,4*n+1);
  const controls={Dove_Ctrl:p.intensity50,Dove_BlurCtrl:p.blur50??100,Dove_ChromaCtrl:0,Dove_SilkCtrl:0};
  const env=vm.createContext({thisLayer:fake,thisComp:{frameDuration:fd,width:w,height:h},
    effect:name=>()=>({value:controls[name],velocity:0})});
  const scripts=Object.fromEntries(Object.entries(code).map(([i,s])=>[i,new vm.Script(s)]));
  function valueAt(i,f){
   env.time=(f===k)?cut:start+f*fd;controls.Dove_P=progress.samples[4*f];
   return clone(scripts[i].runInContext(env));
  }
  return {valueAt,bands,values,code,progress:progress.samples};
 }
 return {refs,build};
}
function fixture(t,{w=1920,h=1080,n=16,amount=65,extra={},rust=null,bits=8,frozenStack=false}={}){
 const a=edit();a.c.width=w;a.c.height=h;a.c.time=1;
  a.context.app.project.bitsPerChannel=bits;
 const current=a.g.DoveStack;
 if(frozenStack){
  const src=path.join(l.out,'旧版写入器-5d817ddd','stack.jsx.txt');
  A.equal(l.sha(src),'379001a76566cdc8ae0ccece60e7ea4ad34eeb8b087efdba326e15dd54583466');
  vm.runInContext(l.read(src),a.context);
  const archived=a.g.DoveStack;a.g.DoveStack=current;
  const make=current.create;current.create=function(){try{return archived.create.apply(null,arguments);}finally{current.create=make;}};
 }
 const dispatch=(op,p={})=>a.dispatch(op,{compId:a.c.id,atCti:true,...p});
 const params=rust?rust.recipe(t,{amount,...extra}):{amount,...extra};
 const created=dispatch('stack',{fx:t,expect:{time:1},frames:n,params,scope:'full'});A.ok(created.ok,created.error);
 const layer=a.c.layer(1);A.equal(layer.id,created.data.targetId);
 const [name,mn,fields]=info[t],parade=layer.property('ADBE Effect Parade');
 const effect=parade.property(name),opacity=layer.property('ADBE Transform Group').property('ADBE Opacity');
 const prop=i=>i?effect.property((effect.matchName||mn)+'-'+String(i).padStart(4,'0')):opacity;
 const mask=layer.property('ADBE Mask Parade');
 const bands=()=>Array.from({length:mask.numProperties},(_,i)=>clone(mask.property(i+1).property('ADBE Mask Shape').value.vertices));
 const meta=()=>a.g.DoveStack.metadata(layer);
 const read=()=>{const res=dispatch('read',{targetId:layer.id});A.ok(res.ok,res.error);return res.data;};
 const update=(p,skip=false)=>{
  const before=read();
  const params=rust&&!skip?rust.recipe(t,{...before.params,...p}):p;
  return dispatch('update',{targetId:layer.id,params,expectSig:before.sig});
 };
 const put=(p,skip)=>{const res=update(p,skip);A.ok(res.ok,res.error);return res.data;};
 const env=vm.createContext({thisLayer:layer,thisComp:{width:w,height:h,frameDuration:a.c.frameDuration}});
 const cache=new Map();
 const valueAt=(i,j)=>{
  env.time=layer.inPoint+j*a.c.frameDuration;
  const expr=prop(i).expression;if(!cache.has(expr))cache.set(expr,new vm.Script(expr));
  return clone(cache.get(expr).runInContext(env));
 };
 return {a,layer,created,read,meta,mask,bands,parade,effect,fields,prop,update,put,valueAt};
}
function error(actual,expected){
 if(Array.isArray(expected)){
  A.equal(actual.length,expected.length);
  return Math.max(0,...expected.map((v,i)=>error(actual[i],v)));
 }
 A.ok(Number.isFinite(actual)&&Number.isFinite(expected),JSON.stringify([actual,expected]));
 return Math.abs(actual-expected);
}
module.exports={info,base,wasm,legacy,fixture,error,clone};

