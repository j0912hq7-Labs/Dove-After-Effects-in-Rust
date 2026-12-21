'use strict';
const test=require('node:test'),A=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const prism=require('./legacy-chart-prism.cjs'),split=require('./legacy-chart-prism-split.cjs');
const chart=require('./legacy-chart.cjs'),b=require('./legacy-chart-prism-branch.cjs');
const base={beforeBits:32,target:null,ids:{shot:1,chart:2,view:3},tag:'isolated',proof:path.resolve('unused'),epoch:'cc.1',frame:18};
function harness(){
 let serial=100;
 const outputs=new Set(),docs=new Map(),writes=[],selectors=[];
 function File(name){this.fsName=name;this.name=path.basename(name);this.exists=outputs.has(name);
  this.parent={fsName:path.dirname(name)};this.length=561;}
 function Folder(name){this.fsName=name;this.exists=true;}
 function group(name,owner){
  const kids=[];
  const obj={matchName:name,name,enabled:true,get numProperties(){return kids.length;},
   canAddProperty(){return true;},
   addProperty(key){
    const item=group(key,owner);item.remove=()=>{A.ok(!owner.enabled);kids.splice(kids.indexOf(item),1);};
    kids.push(item);return item;},
   property(slot){
    if(typeof slot==='number')return kids[slot-1];
    const got=kids.find(w=>w.matchName===slot);if(got)return got;
    const item={matchName:slot,enabled:true,numKeys:0,canSetExpression:true,expression:'',expressionEnabled:false,
     value:slot==='ADBE Anchor Point'?[192,96,0]:0,
     setValue(v){
      if(/^ADBE Set Channels-000[1357]$/.test(slot)){
       A.ok(!owner.enabled);A.ok(!obj.enabled);A.ok(v>owner.index);
       const a=owner.containingComp.layer(v);A.notEqual(owner.id,a.id);A.ok(!a.enabled);
       selectors.push({layer:owner.id,input:a.id});
      }
      writes.push({layer:owner.id,key:slot});this.value=v;
     }};
    kids.push(item);return item;
   }};
  return obj;
 }
 function CompItem(name,width,height,pixelAspect,duration,rate){
  Object.assign(this,{name,width,height,pixelAspect,duration,frameDuration:1/rate,id:++serial});
  const layers=[],comp=this;docs.set(comp.id,comp);
  this.layers={add(source){
   A.notEqual(source.id,comp.id);const groups={};
   const q={source,id:++serial,stretch:100,containingComp:comp,enabled:true,get index(){return layers.indexOf(q)+1;},
     property(id){return groups[id]||(groups[id]=group(id,q));}};
   layers.unshift(q);return q;
  }};
  Object.defineProperty(this,'numLayers',{get(){return layers.length;}});
  this.layer=n=>layers[n-1];this.saveFrameToPng=(t,f)=>{A.equal(t,.6);A.ok(!outputs.has(f.fsName));outputs.add(f.fsName);};
 }
 const c=Object.freeze({id:1,numLayers:1,time:.6}),art=Object.freeze({id:2});
 const p={bitsPerChannel:32,activeItem:c,itemByID:id=>docs.get(id),items:{addComp:(...args)=>new CompItem(...args)}};
 const sandbox=vm.createContext({File,Folder,p,c,chart:art,Shape:function(){},guard(){A.equal(p.activeItem,c);},
   BlendingMode:{ADD:2,NORMAL:1,SUBTRACT:3},MaskMode:{ADD:1},g:{DoveRustHost:{epoch:()=>base.epoch}}});
 const ac=process.execArgv.includes('--expose-internals')?require('internal/deps/acorn/acorn/dist/acorn'):null;
 function apply(x){
  const code=prism.source(x);if(ac)ac.parse(code,{ecmaVersion:3,allowReserved:'never'});else new vm.Script(code);
  const body=code.split("if(x.op==='prismSplit'||x.op==='prismSplitEnd')result=")[1].split(";else if(x.op==='frame')")[0];
  A.doesNotMatch(body,/\$\.global|\.sampleImage\(|\.executeCommand\(|\.setValue\([^)]*\.index|\.purge\(/);
  sandbox.x=JSON.parse(JSON.stringify(x));const r=JSON.parse(JSON.stringify(vm.runInContext(body,sandbox)));
  split.verify(x,r);return r;
 }
 return {apply,writes,selectors,outputs,docs};
}
function fields(mode,method,before=null){
 const x=chart.options('prism-split-branch');A.deepEqual(x,prism.options(x.group));
 const last=method==='end',output=path.join(base.proof,split.key(mode,method)+'.png');
 return {...base,mode,method,before,op:last?'prismSplitEnd':'prismSplit',survey:x.group,engine:x.engine,
  recipe:last?[]:b.plan(mode,method),oldRecipe:before?b.plan(mode,before.method):[],...(!last?{output}:{})};
}
function hold(r){return {comp:r.comp,source:r.source,meter:r.meter,layers:r.layers,method:r.method,mode:r.mode,epoch:r.epoch,output:r.output,bytes:561};}
test('all isolated 32-bpc graphs use four distinct lower sources and verified restoration',()=>{
 const plan=chart.options('prism-split-branch');
 A.deepEqual(chart.options('prism-split-branch-pilot').modes,['signed','edge']);
 for(const mode of plan.modes){
  const h=harness();let before=null;
  for(const method of [...plan.methods,'end']){
   const x=fields(mode,method,before),r=h.apply(x);before=hold(r);
   A.equal(r.refs.length,['raw','again','end'].includes(method)?0:4);
   if(method==='end')A.ok(r.closed);
  }
  A.equal(h.outputs.size,plan.methods.length);A.equal(h.docs.size,7);A.equal(h.selectors.length,4);
  A.equal(new Set(h.selectors.map(s=>s.input)).size,4);
 }
});
test('reject changed survey, scalar, frame, stale output, reordered sources and forged selectors',()=>{
 const h=harness(),base=h.apply(fields('signed','raw')),x=fields('signed','fork-same',hold(base));
 for(const update of [{engine:'bad'},{target:{}},{frame:19},{before:{...x.before,bytes:600}},{method:'fork-both'},{output:x.before.output}]){
  A.throws(()=>h.apply({...x,...update}));A.equal(h.selectors.length,0);
 }
 const y=structuredClone(x);y.recipe[0].layers[0].opacity=99;A.throws(()=>h.apply(y));
 const d=h.docs.get(base.comp),old=d.layer(3).source;d.layer(3).source=d;A.throws(()=>h.apply(x));d.layer(3).source=old;
 A.equal(h.selectors.length,0);
 const result=h.apply(x);const forged=structuredClone(result);forged.refs[0].id=result.source;A.throws(()=>b.verify(x,forged));
 d.layer(3).enabled=true;const before=h.writes.length;
 A.throws(()=>h.apply(fields('signed','fork-work',hold(result))));A.equal(h.writes.length,before);
});
test('independent red and blue and alpha failures are counted separately',()=>{
 const frame=()=>({data:new Uint16Array(384*192*4),channels:4,width:384,height:192,depth:16});
 const raw=frame(),red=frame(),blue=frame(),side=frame();
 for(let i=0;i<384*192;i++)for(const f of [raw,red,blue,side])f.data[i*4+3]=65535;
 for(const y of [44,96,148]){
  for(const f of [red,side])f.data[(384*y+101)*4]=6000;
  for(const f of [blue,side])f.data[(384*y+88)*4+2]=6000;
 }
 const inspect=()=>split.evaluate('edge','fork-both',{raw,'fork-red':red,'fork-blue':blue,'fork-both':side});
 A.deepEqual(inspect().issues,[]);side.data[3]=0;side.data[1]=200;
 const e=inspect();A.ok(e.issues.includes('Alpha 变化'));A.ok(e.issues.includes('未选分量改变'));A.ok(e.issues.includes('叠加影响独立通道'));
});
