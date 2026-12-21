'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const trial=require('./legacy-chart-prism8m.cjs'),C=require('./legacy-prism8m-source.cjs');
function harness(){
 const h=require('../tests/ae-mock.cjs').makeHost();h.load('bridge.jsx');
 const g=h.g,p=h.project,c=new h.CompItem('trial',384,192,1,1.2,30),chart=new h.CompItem('chart',384,192,1,1.2,30);
 c.layers.add(chart);c.time=.6;g.DoveFinish51=Object.freeze({mock:'unchanged'});
 p.bitsPerChannel=32;p.renderQueue={rendering:false};p.activeItem=c;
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
  const body=js.split("if(x.op==='prismFinish'||x.op==='prismFinishEnd')result=")[1].split(";else if(x.op==='frame')")[0];
  A.doesNotMatch(body,/\$\.global|selfChannel|\.sampleImage\(|\.executeCommand\(|\.setValue\([^)]*\.index/);
  h.context.x=JSON.parse(JSON.stringify(x));
  const v=vm.runInContext(body,h.context);
  const r=JSON.parse(JSON.stringify(v));trial.verify(x,r);A.equal(g.DoveFinish51.mock,'unchanged');
  return {r,js};
 }
 return {h,c,chart,apply,p,outputs,selectors};
}
function fields(h,plan,surface,method,before=null,bits=32){
 const x={op:method==='end'?'prismFinishEnd':'prismFinish',survey:plan.group,tag:'memory only',epoch:'s.1',target:null,
  beforeBits:bits,method,surface,before,ids:{shot:h.c.id,chart:h.chart.id},version:8,hash:plan.hash,frame:18,tick:trial.tick(method),
  values:trial.profiles[method]||null,proof:path.resolve('never-opened')};
 if(method!=='end')x.output=path.join(x.proof,trial.key(x)+'.png');return x;
}
for(const group of ['prism8m-pilot','prism8m-motion','prism8m-trace','prism8m'])test('isolated '+group+' survives all stages and rejects stale geometry',()=>{
 const plan=trial.options(group),ac=process.execArgv.includes('--expose-internals')?require('internal/deps/acorn/acorn/dist/acorn'):null;
 A.deepEqual(require('./legacy-chart.cjs').options(group),plan);
 for(const bits of plan.depths)for(const surface of plan.modes){
  if(surface==='signed'&&bits!==32)continue;
  const h=harness();let before=null;h.p.bitsPerChannel=bits;
  for(const method of [...plan.methods,'end']){
   const x=fields(h,plan,surface,method,before,bits),{r,js}=h.apply(x);
   if(ac&&surface==='signed')ac.parse(js,{ecmaVersion:3,allowReserved:'never'});
   before=r;
  }
  A.equal(h.outputs.size,plan.methods.length);A.equal(h.selectors.length,group==='prism8m-motion'?0:6);
 }
});
test('abort wrong receipt, wrong source, shifted ownership, unknown call and duplicate filename',()=>{
 const h=harness(),plan=trial.options('prism8m-pilot');
 const raw=fields(h,plan,'edge','raw'),b=h.apply(raw).r;A.throws(()=>h.apply(raw),/unavailable output/);
 const red=fields(h,plan,'edge','red',b);
 for(const patch of [{beforeBits:16},{values:[1,2,3]},{hash:'bad'},{version:3},{target:{id:27}},{output:'outside.png'},
  {before:{...b,bytes:-1}},{before:{...b,comp:b.graph}},{before:{...b,source:12}},{op:'foo'}])A.throws(()=>h.apply({...red,...patch}));
 const r=h.apply(red).r,A8=h.p.itemByID(r.graph);A8.layer(4).property('ADBE Effect Parade').property(3).name='manual';
 A.throws(()=>h.apply(fields(h,plan,'edge','blue',r)),/手动修改/);
 A.equal(h.outputs.size,2);
});
