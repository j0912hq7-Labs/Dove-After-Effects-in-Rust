'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {setup,good}=require('./ownership-fixture.cjs');
function styleTrial(mode,mutation='leaf'){
 const {h}=setup(),s=h.A,b=h.B;
 let reads=0,built=false;
 const leaf={name:'Opacity',matchName:'dropShadow/opacity',numKeys:0,numProperties:0,
  expressionEnabled:false,canSetExpression:false,value:75};
 const shadow={name:'Shadow',matchName:'dropShadow/enabled',numProperties:1,enabled:false,isModified:false,
  canSetEnabled:false,property(i){A.equal(i,1);reads++;return leaf;}};
 const root={name:'Styles',matchName:'ADBE Layer Styles',numProperties:1,enabled:false,isModified:false,
  canSetEnabled:false,property(i){A.equal(i,1);return shadow;}};
 const orig=s.property;
 s.property=function(k){return k==='ADBE Layer Styles'?root:orig.call(this,k);};
 if(mode==='active')shadow.enabled=true;
 if(mode==='modified')shadow.isModified=true;
 if(mode==='available')shadow.canSetEnabled=true;
 if(mode==='unknown')delete shadow.canSetEnabled;
 if(mode==='blend'){shadow.matchName='ADBE Adv Blend Group';shadow.enabled=true;}
 if(mode==='future')shadow.matchName='newStyle/enabled';
 if(mode==='expression'||mode==='dynamic'){
  const opacity=b.property('ADBE Transform Group').property('ADBE Opacity');
  opacity.expressionEnabled=true;
  opacity.expression=mode==='dynamic'?'thisComp.layer(index-1)[String.fromCharCode(116)]':'thisComp.layer(1).layerStyle.dropShadow.opacity';
 }
 const look={compId:h.c.id,frames:12,preset:{id:'mist',name:'Mist'},params:{},atCti:true};
 const cap=good(h.dispatch('prepare',look)).data;h.flushFrames();h.panelStills(cap.job,{depth:false});
 if(mutation==='leaf')leaf.value=51;
 if(mutation==='activate')shadow.enabled=true;
 if(mutation==='add')shadow.canSetEnabled=true;
 if(mutation==='modify')shadow.isModified=true;
 h.g.DoveLive.build=()=>{built=true;throw Error('before materialize')};
 const r=h.dispatch('build',{...look,job:cap.job.id});return {reads,built,code:r.code};
}
test('G07 未安装的图层样式占位不枚举参数',()=>{
 const r=styleTrial('absent','none');A.ok(r.built);A.equal(r.reads,0);
});
for(const mode of ['active','modified','available','unknown','blend','future','expression','dynamic']){
 test('G07 图层样式及其跨层读取必须核验 '+mode,()=>{
  const r=styleTrial(mode);A.equal(r.built,false);A.equal(r.code,'SOURCE_CHANGED');A.ok(r.reads>=2);
 });
}
for(const kind of ['activate','add','modify']){
 test('G07 原来不可用的样式发生变动必须拦截 '+kind,()=>{
  const r=styleTrial('absent',kind);A.equal(r.built,false);A.equal(r.code,'SOURCE_CHANGED');
 });
}
