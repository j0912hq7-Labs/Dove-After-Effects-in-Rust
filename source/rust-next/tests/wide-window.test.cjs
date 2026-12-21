'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(p.join(__dirname,'../Dove/jsx/live.jsx'),'utf8');
const body=(fn,next)=>src.slice(src.indexOf('function '+fn+'('),src.indexOf('function '+next+'('));
const code=body('plainFrame','hasPicture')+body('widePlatePair','addStackCoverage');
function rig(){
 const fd=1/30;
 class FootageItem{constructor(w,h){
  Object.assign(this,{width:w,height:h,pixelAspect:1,frameDuration:fd,duration:36*fd,mainSource:{hasAlpha:false}});
 }}
 const prop=value=>({value});
 function layer(id,s,w,h,start,end){
  const props={'ADBE Anchor Point':prop([s.width/2,s.height/2]),'ADBE Position':prop([w/2,h/2]),'ADBE Scale':prop([100,100]),'ADBE Rotate Z':prop(0),op:prop(100),
   'ADBE Mask Parade':{numProperties:0},'ADBE Effect Parade':{numProperties:0}};
  return {id,source:s,startTime:0,inPoint:start*fd,outPoint:end*fd,props,enabled:true,hasVideo:true,stretch:100,blendingMode:1,property:k=>props[k]};
 }
 class CompItem{
  constructor(stack,w,h){
   Object.assign(this,{displayStartTime:0,pixelAspect:1,frameDuration:fd,duration:36*fd,width:w,height:h,stack,layer:i=>stack[i-1]});
  }
  get numLayers(){return this.stack.length;}
 }
 function pre(w,h){return new CompItem([layer(7,new FootageItem(w,h),w,h,0,36)],w,h);}
 const A=layer(1,pre(640,360),640,360,0,18),B=layer(2,pre(960,540),640,360,18,36);
 const c=new CompItem([{id:3,enabled:true,hasVideo:true,inPoint:0,outPoint:1},B,A],640,360);
 const host={id:3,containingComp:c},f={exists:true,length:99,modified:new Date(1000)};
 const ctx={app:{project:{bitsPerChannel:8}},FootageItem,CompItem,BUILD:'now',BlendingMode:{NORMAL:1},same:(a,b)=>Math.abs(a-b)<1e-5,
  findLayer:(c,id)=>c.stack.find(l=>l.id===id),tr:(l,k)=>l.property(k),opacity:l=>l.property('op'),
  changedBelow:()=>false,capturedReady:()=>true,stillsDir:()=>'.',CAP:{frameFile:()=>''},File:function(){return f;}};
 vm.runInNewContext(code,ctx);
 const m={widePlate:1,build:'now',engine:'live',picture:'sequence',scope:{mode:'full'},input:{dependencies:[]},rawSequence:true,
  running:{mode:'captured'},motionV:1,windowCoverage:1,coverageMix:1,rustProgram:{},uid:'test',aId:1,bId:2,window:[12*fd,23*fd],cut:18*fd,
  preset:'dark',stills:{first:12,last:23},stackProof:{version:1,id:'test',first:12,last:23,sha:'c'.repeat(64),times:Array(12).fill(1),bytes:Array(12).fill(99)}};
 const ok=()=>ctx.stackEligible(host,m,null);
 return {ok,A,B,c,ctx,host,m,f,fd};
}
function counterexamples(ok,items){
 a.equal(ok(),true);
 for(const [obj,k,v] of items){
  const saved=obj[k];obj[k]=v;a.equal(ok(),false,k+' '+JSON.stringify(v));obj[k]=saved;a.equal(ok(),true,'restore '+k);
 }
}
test('宽幅原片只接管无变换、严密对齐、完整覆盖的两侧',()=>{
 const {ok,B,A,c}=rig(),child=B.source.stack[0];
 counterexamples(ok,[[B,'adjustmentLayer',true],[B,'solo',true],[B,'timeRemapEnabled',true],[B,'parent',{}],[B,'locked',true],[B,'enabled',false],[B,'motionBlur',true],
 [A,'preserveTransparency',true],[A,'hasTrackMatte',true],[B,'stretch',101],[B,'inPoint',.65],[A,'outPoint',.63],[B,'outPoint',.74],[B,'startTime',.01],
 [B.props['ADBE Position'],'value',[321,180]],[A.props['ADBE Scale'],'isTimeVarying',true],[B.props.op,'value',99],[B.props['ADBE Mask Parade'],'numProperties',1],
 [A.props['ADBE Effect Parade'],'numProperties',1],[B.source,'width',961],[B.source,'height',358],[B.source,'frameDuration',1/24],
 [child.props['ADBE Scale'],'value',[101,100]],[child.source,'useProxy',true],[child.source.mainSource,'hasAlpha',true],[child.source,'footageMissing',true]]);
 c.stack.push({...A,id:6});a.equal(ok(),false);c.stack.pop();a.equal(ok(),true);
 B.source=A.source;B.props['ADBE Anchor Point'].value=[320,180];a.equal(ok(),false);
});
test('必须同时匹配宽幅、原始连续帧、Rust 时钟、位深、无前置和有效回执',()=>{
 const {ok,m,ctx,f,fd}=rig();
 for(const id of ['dark','match','matchleak']){
  m.preset=id;m.windowCoverage=m.coverageMix=id==='dark'?0:1;
  counterexamples(ok,[[m,'widePlate',0],[m,'rustProgram',null],[m,'preset','bright'],[m,'preset','pip'],[m,'preset','portal'],[m,'preset','slit'],[m,'build','older'],[m,'rawSequence',false],[m,'stackProof',null],
   [m.input,'dependencies',[1]],[m.input,'lower',[[1,'v']]],[m.input,'predecessor','x'],[m.scope,'mode','layer'],[ctx.app.project,'bitsPerChannel',16],
   [ctx,'capturedReady',()=>false],[ctx,'changedBelow',()=>true],[f,'length',90],[f,'alias',true],[f,'modified',new Date(2500)],
   [m,'window',[11*fd,23*fd]],[m,'window',[13*fd,24*fd]],[m,'window',[18*fd,22*fd]]]);
  m.window=[13*fd,21*fd];a.equal(ok(),true);m.window=[12*fd,23*fd];
 }
});
