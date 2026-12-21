'use strict';
const {caseInfo,fragment,stable,valid,healthy,result,panelExpr}=require('./audio-audit-live.cjs');
const assert=require('node:assert/strict'),os=require('node:os');
os.setPriority(0,10);
const arg=process.argv[2];
assert(!require.cache[require.resolve('./controls.cjs')],'live runtime must not load for offline tests');
assert.throws(()=>caseInfo(arg,'ae101','deadbeef','tail'));
assert.throws(()=>caseInfo(arg,'ae501','deadbeef','../'));
assert.throws(()=>caseInfo(arg,'ae501','bad','tail'));
new Function('return '+panelExpr);
for(const key of ['tail','interior','guitarHit','guitarMiss']){
 const s=caseInfo(arg,'ae501','deadbeef',key),x=s.spec,code=fragment(s),f=x.fd;
 let undo=0;
 class File{constructor(fsName){this.fsName=fsName;this.exists=true;this.length=s.bytes;this.alias=false;}}
 class FootageItem{constructor(f){this.file=f;this.id=901;}}
 class ImportOptions{constructor(f){this.f=f;}}
 class CompItem{
  constructor(name,width,height,a,duration,r){
   this.id=900;this.name=name;this.width=width;this.height=height;this.duration=duration;this.frameDuration=1/r;
   this.time=0;this.numLayers=0;this.selectedLayers=[];
   this.layers={add:source=>{
    this.numLayers++;const a={id:500,source,hasAudio:true,solo:false,stretch:100};
    this.layer=()=>a;return a;
   }};
  }
  openInViewer(){p.activeItem=this;}
 }
 const c=new CompItem('root',2160,3840,1,1016/29.97,29.97);c.id=2;
 const items=[c],p={item:i=>items[i-1],get numItems(){return items.length;},activeItem:c,renderQueue:{rendering:false,numItems:0},
  items:{addComp:(...args)=>{const t=new CompItem(...args);items.push(t);return t;}},
  importFile:o=>{const a=new FootageItem(o.f);items.push(a);return a;}};
 const g={DoveContent:s.content,DoveAudio:{inspect:(comp,o)=>{
   const radius=Math.floor(4/comp.frameDuration),head=Math.round(o.time/comp.frameDuration);
   return {available:true,windowStart:Math.max(0,head-radius)*f,windowEnd:Math.min(x.total,head+radius)*f,
      duration:(x.end-x.first)*f,sourceId:'mix',signature:'xyz',frameCount:x.total,sources:[0,1]};
 }}};
 const app={beginUndoGroup(){undo++;},endUndoGroup(){undo--;}};
 function evaluate(text){return new Function('p','c','g','app','CompItem','FootageItem','File','ImportOptions','var i,l;'+text)(p,c,g,app,CompItem,FootageItem,File,ImportOptions);}
 const b=evaluate(code.read);assert.equal(b.active,2);
 p.renderQueue.rendering=true;assert.throws(()=>evaluate(code.create),/queue busy/);p.renderQueue.rendering=false;
 g.DoveContent='cafed00d';assert.throws(()=>evaluate(code.create),/different host/);g.DoveContent=s.content;
 const r=evaluate(code.create);assert.equal(undo,0);assert.equal(r.id,900);
 const v=evaluate(code.read);assert.equal(v.id,r.id);assert.equal(v.active,r.id);
 stable(b,v);valid(s,v);
 assert.throws(()=>evaluate(code.create));
 assert.throws(()=>stable(b,{...v,temporary:[902]}));
 assert.throws(()=>stable(b,{...v,queue:[[1]]}));
 assert.throws(()=>valid(s,{...v,frame:x.pointer+1}));
 const t=x.nativePCM.manual12;
 const a={connected:true,alive:true,session:'smoke',project:'study',content:s.content,comp:v.active,frame:x.pointer,
  source:'mix',page:'library',beat:true,offset:0,cue:{candidate:t.frame,target:t.frame,locked:null,windowStart:x.first,windowEnd:x.end-1},
  stamp:'采样 '+(t.time*1000).toFixed(3)+' ms'};
 healthy(s,v,a);
 assert.throws(()=>healthy(s,v,{...a,uncertain:true}));
 assert.throws(()=>healthy(s,v,{...a,source:'7'}));
 assert.throws(()=>result(s,{...a,cue:{...a.cue,windowEnd:x.end}}));
 const m=result(s,a);assert(m.rawFrameAgreement);assert.equal(m.exactBeat,key==='guitarHit');
 p.activeItem.layer(1).stretch=99;assert.throws(()=>evaluate(code.read),/audio layer changed/);p.activeItem.layer(1).stretch=100;
 assert.throws(()=>evaluate(code.restore({...v,layer:v.layer+1})));
 const prev=evaluate(code.restore(v));assert.equal(prev.id,2);assert.equal(p.activeItem,c);assert.throws(()=>evaluate(code.restore(v)));
 console.log(key,JSON.stringify({window:m.window,expected:x.reference.frame,candidate:t.frame,delta:m.frameDelta}));
}
console.log('offline fragments and refusal paths passed, controls not loaded');
