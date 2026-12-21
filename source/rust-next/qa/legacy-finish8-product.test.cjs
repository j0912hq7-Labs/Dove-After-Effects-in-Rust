'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const f=require('./legacy-chart-finish8.cjs');
const path=require('node:path'),fs=require('node:fs');
function graph(){
 const h=require('../tests/ae-mock.cjs').makeHost();h.load('bridge.jsx');
 const code=fs.readFileSync(path.join(__dirname,'../Dove/jsx/finish51.jsx'),'utf8');
 vm.runInContext(code,h.context);
 const g=h.g,T=g.DoveBridge.tools,out=new h.CompItem('test output',640,360,1,1.2,30),source=new h.CompItem('rolling',640,360,1,1.2,30);
 const ctl=out.layers.add(new h.FootageItem('ctl',true)),post=out.layers.add(new h.FootageItem('white',true));
 post.name='Dove · 后期';post.adjustmentLayer=true;ctl.name='Dove Control';ctl.enabled=false;
 for(const [label,text] of [['P','0.5;'],['M','100;']])T.setE(T.fx(ctl,'ADBE Slider Control',label).property(1),text);
 const k={out,mf:true,folder:h.project.rootFolder,finishPicture:{id:source.id,start:0}};
 const m={uid:'trial',assets:{output:out.id,stamp:'trial',extra:[],seq:source.id},window:[.4,23/30],peak:.6,cut:.6,envelope:true,
  adapter:{type:'gradientwipe'},params:{finishExposure:0,finishRoll:0,finishHighlights:0,rgb:0,lensCA:0,master:100}};
 const target={source:out};
 // Real effect slots already exist before the first inspection. The
 // synthetic host instantiates them on first read, so create them now.
 const fx=T.fx;T.fx=function(...args){
  const v=fx(...args);
  if(v.matchName==='ADBE Geometry2'){v.property('ADBE Geometry2-0007');v.property('ADBE Geometry2-0003');}
  return v;
 };
 g.DoveLive={comps(){return k;}};
 h.renderer.expression=(prop,time)=>vm.runInNewContext(prop.expression,{time});
 function update(mode){
  const q=m.params;
  if(mode==='ev')Object.assign(q,{finishExposure:1,_finishExposure:[1,1,2]});
  if(mode==='high')Object.assign(q,{finishExposure:0,_finishExposure:null,finishHighlights:1,rgb:75,_finishHighlights:[1,1,.022,.008,3.4,1.25,160,48]});
  g.DoveFinish51.write(m,k,q,post,'.5','1');
 }
 function read(ids=null){
  const expected={fields:f.projection(m.params),rig:!!m.finish51,frames:[18],ids};
  const x={target:{mode:'bridge',type:'gradientwipe'},expected};
  Object.assign(h.context,{x,m,p:h.project,g,target});
  return JSON.parse(JSON.stringify(vm.runInContext('('+f.probe.toString()+')(x,m,p,g,target)',h.context)));
 }
 return {h,g,out,k,m,target,read,update};
}
test('deployed version gated before activation; inspect motion, source, delta layers and prior IDs',()=>{
 const z=graph(),{g,m,out}=z;
 A.equal(z.read().exists,false);
 g.DoveFinish51.version=7;A.throws(()=>z.read(),/driver/);g.DoveFinish51.version=8;
 z.update('ev');const one=z.read();A.equal(one.ids.length,1);A.equal(one.knots[0].ev,1);
 z.update('high');const opt=z.read();
 A.equal(opt.ids.length,8);A.equal(opt.ids[0],one.ids[0]);
 A.equal(opt.optics.variant,'luma-pair');A.equal(opt.optics.source.id,m.assets.seq);A.equal(opt.optics.handles.length,3);
 A.deepEqual(f.structure(m.params,opt),[]);A.deepEqual(z.read(opt.ids),opt);
 A.throws(()=>z.read(opt.ids.slice().reverse()),/changed ID/);
 const t=g.DoveBridge.tools,light=t.findLayer(out,opt.ids[1]);
 light.removeTrackMatte();A.throws(()=>z.read(),/手动修改/);
});
test('ABI, survey methods, checksum and opaque controls use the same source in all modes',()=>{
 for(const mode of ['finish8','finish8-pilot','finish8-alpha','finish8-analysis','finish8-veil']){
  const p=f.options(mode);A.deepEqual(p,require('./legacy-chart.cjs').options(mode));
  const state={blend:15,rgb:4};A.equal(f.retained(state),f.retained({...state,finishRoll:10,rgb:77}));
  A.notEqual(f.retained(state),f.retained({...state,blend:16}));
  for(const op of ['finishRead','finishFocus','finishHistory','reopen','undo','redo']){
   const x={op,kind:p.charts[0].name,ids:{shot:10},epoch:'trial',target:{mode:'bridge',type:'gradientwipe',uid:'key',id:15},
    expected:{fields:{}},armed:{id:10,epoch:'trial',uid:'key',target:15}};
   const s=f.source(x);new vm.Script(s);
   A.match(s,/V8 optical driver not present/);A.doesNotMatch(s,/selfChannel|\.setValue\(.*\.index\)/);
   if(process.execArgv.includes('--expose-internals'))require('internal/deps/acorn/acorn/dist/acorn').parse(s,{ecmaVersion:3,allowReserved:'never'});
   if(['undo','redo'].includes(op)){A.equal((s.match(/app\.executeCommand\(/g)||[]).length,1);x.armed.target=22;A.throws(()=>f.source(x));}
  }
 }
});
