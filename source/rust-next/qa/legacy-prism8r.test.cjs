'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const trial=require('./legacy-chart-prism8r.cjs');
function harness(){
 const h=require('../tests/ae-mock.cjs').makeHost();h.load('bridge.jsx');
 const g=h.g,p=h.project,c=new h.CompItem('trial',384,192,1,1.2,30),chart=new h.CompItem('chart',384,192,1,1.2,30);
 c.layers.add(chart);c.time=.6;g.DoveFinish51=Object.freeze({mock:'unchanged'});
 p.bitsPerChannel=16;p.renderQueue={rendering:false};p.activeItem=c;
 const T=g.DoveBridge.tools,outputs=new Set(),selectors=[];
 function File(name){this.fsName=name;this.name=path.basename(name);this.parent={fsName:path.dirname(name)};
  this.exists=outputs.has(name);this.length=561;}
 function Folder(name){this.fsName=name;this.exists=true;}
 p.items.addComp=(...args)=>{
  const a=new h.CompItem(...args);a.parentFolder=p.rootFolder;
  a.saveFrameToPng=(t,f)=>{A.ok(t>=17/30&&t<=19/30);A.ok(!outputs.has(f.fsName));outputs.add(f.fsName);};
  for(const method of ['add','addSolid']){
   const orig=a.layers[method];
   a.layers[method]=(...argv)=>{
    const l=orig(...argv);T.opacity(l).setValue(100);
    l.property('ADBE Transform Group').property('ADBE Position').setValue([192,96]);
    l.property('ADBE Transform Group').property('ADBE Scale').setValue([100,100]);
    return l;
   };
  }
  return a;
 };
 const proto=Object.getPrototypeOf(c.layer(1).property('ADBE Effect Parade')),save=proto.setValue;
 proto.setValue=function(v){
  if(v&&this.parent?.matchName==='ADBE Set Channels'&&/-000[1357]$/.test(this.matchName)){
   const z=this.layer,other=z.containingComp.layer(v);
   A.ok(other&&other.id!==z.id&&other.index>z.index&&!other.enabled&&!z.enabled&&!this.parent.enabled);
   A.notEqual(other.source.id,z.containingComp.id);selectors.push([z.id,other.id,v]);
  }
  return save.call(this,v);
 };
 function controls(o){return {layer:n=>({effect:k=>i=>o.layer(n).property('ADBE Effect Parade').property(k).property(i).value})};}
 h.renderer.expression=(v,time)=>vm.runInNewContext(v.expression,{time,thisComp:controls(v.layer.containingComp),comp:name=>{
  const matches=h.items.filter(q=>q.name===name);A.equal(matches.length,1);return controls(matches[0]);
 }});
 Object.assign(h.context,{g,p,c,chart,File,Folder,guard(){A.equal(p.activeItem.id,c.id);A.equal(c.numLayers,1);A.equal(chart.numLayers,0);}});
 function apply(x){
  const js=trial.source(x);new vm.Script(js);
  const body=js.split("if(x.op==='prismRound'||x.op==='prismRoundEnd')result=")[1].split(";else if(x.op==='frame')")[0];
  A.doesNotMatch(body,/ADBE Set Channels|DoveFinish51|DoveBridge|\$\.global|selfChannel|\.sampleImage\(|\.executeCommand\(|\.setValue\([^)]*\.index/);
  h.context.x=JSON.parse(JSON.stringify(x));
  const v=vm.runInContext(body,h.context);
  const r=JSON.parse(JSON.stringify(v));trial.verify(x,r);A.equal(g.DoveFinish51.mock,'unchanged');
  return {r,js};
 }
 return {h,c,chart,apply,p,outputs,selectors};
}
function fields(h,plan,surface,method,before=null,bits=16){
 const x={op:method==='end'?'prismRoundEnd':'prismRound',survey:plan.group,tag:'memory only',epoch:'s.1',target:null,
  beforeBits:bits,method,surface,before,ids:{shot:h.c.id,chart:h.chart.id},version:1,hash:plan.hash,frame:18,strength:trial.opacity[surface],
  values:trial.profiles[method]||null,proof:path.resolve('never-opened')};
 if(method!=='end')x.output=path.join(x.proof,trial.key(x)+'.png');return x;
}
for(const group of ['prism8r','prism8r-pilot','prism8r-fractions'])test('isolated '+group+' survives all stages and rejects stale geometry',()=>{
 const plan=trial.options(group),ac=process.execArgv.includes('--expose-internals')?require('internal/deps/acorn/acorn/dist/acorn'):null;
 A.deepEqual(require('./legacy-chart.cjs').options(group),plan);
 for(const bits of plan.depths)for(const surface of plan.modes){
  if(surface==='signed'&&bits!==32)continue;
  const h=harness();let before=null;h.p.bitsPerChannel=bits;
  for(const method of [...plan.methods,'end']){
   const x=fields(h,plan,surface,method,before,bits),{r,js}=h.apply(x);
   if(ac&&surface==='half')ac.parse(js,{ecmaVersion:3,allowReserved:'never'});
   before=r;
  }
  A.equal(h.outputs.size,plan.methods.length);A.equal(h.selectors.length,0);
 }
});
test('abort wrong receipt, wrong source, shifted ownership, unknown call and duplicate filename',()=>{
 const h=harness(),plan=trial.options('prism8r');
 const raw=fields(h,plan,'edge','raw'),b=h.apply(raw).r;A.throws(()=>h.apply(raw),/unavailable output/);
 const red=fields(h,plan,'edge','plate',b);
 for(const patch of [{beforeBits:32},{values:[1,2,3]},{hash:'bad'},{version:3},{target:{id:27}},{output:'outside.png'},
  {before:{...b,bytes:-1}},{before:{...b,comp:b.graph}},{before:{...b,source:12}},{op:'foo'}])A.throws(()=>h.apply({...red,...patch}));
 const r=h.apply(red).r,A8=h.p.itemByID(r.graph);A8.layer(2).property('ADBE Effect Parade').property(1).name='manual';
 A.throws(()=>h.apply(fields(h,plan,'edge','pass',r)),/wrong effect/);
 A.equal(h.outputs.size,2);
});

test('reported raw, edge and neutral are code exact, not tolerance-qualified',()=>{
 const image={channels:4,width:384,height:192,depth:16,data:new Uint16Array(384*192*4)};
 for(let i=0;i<384*192;i++)image.data[i*4+3]=32767;
 const pass=structuredClone(image),plate={raw:image,pass,mask:image,neutral:pass};
 const a=trial.inspect('half','raw',plate);A.deepEqual(a.issues,[]);A.equal(a.q.different,0);
 A.deepEqual(trial.inspect('half','pass',plate).issues,[]);
 pass.data[3]=32765;pass.data[1]=2;
 const b=trial.inspect('half','neutral',plate);A.equal(b.q.different,1);A.equal(b.q.max,2);A.equal(b.q.bins[-2],1);
 A.deepEqual(b.q.changed,[0,1,0]);A.equal(b.issues.length,2);
 pass.data[7]=0;const c=trial.inspect('half','pass',plate);
 A.equal(c.q.era,1);A.equal(c.q.max,32767);A.equal(c.q.different,2);
});
test('map samples and alpha transfer are measured independently',()=>{
 const map={channels:4,width:384,height:192,depth:16,data:new Uint16Array(384*192*4)};
 const mask=structuredClone(map);
 for(let i=0;i<384*192;i++){
  const v=Math.min(65535,Math.max(0,2*i-1));
  for(let k=0;k<3;k++)map.data[i*4+k]=v;
  map.data[i*4+3]=65535;mask.data[i*4+3]=v;
 }
 const a=trial.inspect('half','map',{map});A.deepEqual(a.issues,[]);A.equal(a.q.unique,32769);
 const b=trial.inspect('half','mask',{mask,map});A.deepEqual(b.issues,[]);A.equal(b.q.delta,0);
 mask.data[7]++;A.equal(trial.inspect('half','mask',{mask,map}).q.delta,1);
});
test('native channel mode is never switched and wrong offsets abort before another capture',()=>{
 const h=harness(),plan=trial.options('prism8r-pilot');let r=null;
 for(const method of ['raw','plate','pass','direct'])r=h.apply(fields(h,plan,'half',method,r)).r;
 A.deepEqual(r.nativePins,[2,.25,1,0,true,false]);
 const coll=h.p.itemByID(r.graph).layer(1),fx=coll.property('ADBE Effect Parade');
 A.equal(fx.numProperties,2);A.equal(fx.property(1).property('ADBE Exposure2-0001').value,2);
 A.equal(fx.property(2).property('ADBE Exposure2-0001').value,1);
 fx.property(1).property('ADBE Exposure2-0009').setValue(0);
 A.throws(()=>h.apply(fields(h,plan,'half','map',r)),/before map EV=0\/0 R=0\/0.25/);
 A.equal(h.outputs.size,4);
});
