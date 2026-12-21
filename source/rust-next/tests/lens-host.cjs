'use strict';
const a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs'),{forCapture}=require('./smooth-fixture.cjs');
const win={};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../Dove/js/presets.js'),'utf8'),{window:win});
const engine=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.resolve(__dirname,'../Dove/wasm/engine.wasm'))),{}).exports;
function request(q){
 const bytes=Buffer.from(JSON.stringify(q));a.ok(bytes.length<=engine.dove_limit());
 const at=engine.dove_input();new Uint8Array(engine.memory.buffer,at,bytes.length).set(bytes);
 const n=engine.dove_call(bytes.length);
 return JSON.parse(Buffer.from(engine.memory.buffer,engine.dove_result(),n));
}
let revision=0;
function plan(params,card) {
 const id='lens-test-'+(++revision),identity={action:'update',revision};
 const r=request({op:'issue',id,identity,mutation:true,card,params});
 if(!r.ok)throw Error(r.error);
 a.ok(request({op:'settle',id,serial:r.data.serial,identity}).ok);
 return r.data.params;
}
function rig(id='match',smooth=false,patch={},options={}){
 const e=edit();e.c.time=2;
 if(options.vr) {
   e.project.gpuAccelType='CUDA';
   const props=Object.getPrototypeOf(e.c.layer(1).property('ADBE Effect Parade'));
   const can=props.canAddProperty;
   props.canAddProperty=function(v){return v==='Mettle SkyBox Chromatic Aberrat'||can.call(this,v);};
 }
 if(options.before)options.before(e);
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time:2},params:plan({...ps.params,shakeOn:0,...patch},id),preset:{id,name:ps.name},picture:smooth?'sequence':'stills'};
 const ok=r=>{a.ok(r.ok,(r.code||'')+' '+(r.error||''));return r.data;};
 const job=ok(e.dispatch('prepare',{...req,adapter:options.adapter})).data.job;
 e.flushFrames();e.panelStills(job,{depth:false});
 e.g.DoveCapture.job(job.id).dormantFx=15;
 ok(e.dispatch('build',{job:job.id,compId:e.c.id,params:req.params,preset:req.preset,adapter:options.adapter,depth:false,data:forCapture(e,job)}));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),out=()=>e.project.itemByID(meta().assets.output);
 const prop=(l,f,k)=>{const t=e.g.DoveBridge.tools;const effect=t.named(t.layerNamed(out(),l),'Dove '+f);return k?effect.property('ADBE '+k):effect;};
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),send=(patch,compile=true)=>call('update',{params:compile?plan(patch,id):patch,expectSig:read().sig});
 const apply=(patch)=>ok(send(patch));
 return {e,meta,layer,read,send,apply,out,prop};
}
module.exports={rig,plan};
