'use strict';
// Adapter for the synthetic ES3 host, never imported by the native runner.
const vm=require('node:vm'),a=require('node:assert/strict'),{fixtures,host}=require('./studio-rig-sides.cjs');
function extend(m,three=false){
 const {ctx,p,s,plate,x,fail}=m,proto=Object.getPrototypeOf(s.layer(1)),comp=Object.getPrototypeOf(s);
 const old=proto.property,orig=proto.duplicate;
 comp.pixelAspect=1;proto.stretch=100;proto.adjustmentLayer=false;
 proto.duplicate=function(){
  const l=orig.call(this);l.adjustmentLayer=this.adjustmentLayer;
  if(fail.alias)l.list=this.list;
  return l;
 };
 proto.replaceSource=function(src,repair){
  a.equal(repair,false);a.equal(this.adjustmentLayer,false);a(!this.list.some(e=>e.name==='Rig tile'));
  if(fail.replace)throw Error('replace source refused');
  if(!fail.oldSource)this.source=src;
 };
 proto.moveToBeginning=function(){this.comp.list.splice(this.index-1,1);this.comp.list.unshift(this);};
 proto.setTrackMatte=function(src,type){
  a.equal(type,ctx.TrackMatteType.ALPHA_INVERTED);this.hasTrackMatte=true;
  this.trackMatteLayer=src;this.trackMatteType=fail.matte?'wrong':type;
 };
 proto.hasTrackMatte=false;
 function data(first,key){
  const normalize=x=>{
   if(!three||!Array.isArray(x)||x.length!==2)return x;
   if(key==='ADBE Position')return [...x,fail.auxZ?3:0];
   if(key==='ADBE Scale')return [...x,fail.scaleZ?79:100];
   return x;
  };
  const keys=[];
  return {value:first,setValue(x){this.value=normalize(x);},setValueAtTime(t,v){keys.push({t,v:normalize(v)});},get numKeys(){return keys.length;},
    setInterpolationTypeAtKey(i,x,y){Object.assign(keys[i-1],{x,y});},
    keyTime(i){return keys[i-1].t;},keyValue(i){return keys[i-1].v;},keyInInterpolationType(i){return keys[i-1].x;},
    keyOutInterpolationType(i){return fail.keys?'bezier':keys[i-1].y;}};
 }
 proto.property=function(name){
  const me=this;
  if(name==='ADBE Transform Group'){
   this.transforms??={};
   return {property:k=>me.transforms[k]??=data(k==='ADBE Opacity'?100:[0,0],k)};
  }
  if(name==='ADBE Mask Parade'){
   this.masks??=[];
   return {get numProperties(){return me.masks.length;},property:n=>me.masks[n-1],
    addProperty(k){
     a.equal(k,'ADBE Mask Atom');
     if(fail.mask)throw Error('mask copy failed');
     const fields={};const v={property:k=>fields[k]??=data(null)};me.masks.push(v);return v;
    }};
  }
  return old.call(this,name);
 };
 Object.assign(ctx,{Shape:function(){},TrackMatteType:{ALPHA_INVERTED:'inverted'},KeyframeInterpolationType:{LINEAR:1},MaskMode:{ADD:1}});
 const right=p.items.addComp('b',640,360,1,1.2,30);
 s.layer(1).outPoint=.6;const other=s.layers.add(right);other.inPoint=.6;
 x.ids.right=other.id;x.items=p.numItems;x.profile='sides';
 const bodies=[plate,right],defs=[fixtures[0].a,fixtures[0].b];
 let serial=20;
 for(let i=0;i<2;i++){
  const a=bodies[i];a.list=[];
  for(const [name,sx,sy,width,height,color] of defs[i]){
   const l=a.layers.add({id:++serial,width,height,mainSource:{color}});
   l.property('ADBE Transform Group').property('ADBE Position').setValue([sx+width/2,sy+height/2]);
  }
 }
 function retag(){
  s.comment=x.tag+' shot rig';s.layer(1).comment=x.tag+' right rig';s.layer(2).comment=x.tag+' left rig';
  x.ids.charts=bodies.map((a,i)=>{
   a.comment=x.tag+(i?' B rig':' A rig');
   const layers=a.list.map((l,n)=>{
    l.comment=x.tag+' '+defs[i][1-n][0];
    return [l.id,l.source.id,l.comment,l.property('ADBE Transform Group').property('ADBE Position').value,l.source.mainSource.color];
   });
   return {comp:a.id,layers};
  });
 }
 retag();
 function call(o){
  const code=host.source({...x,...o});
  return JSON.parse(vm.runInNewContext(code,ctx,{timeout:1500}));
 }
 function setup(){
  const z=call({op:'seed',disable:false});a(z.ok,z.error);x.seed=z.data.id;x.vr=z.data.vr;return z.data;
 }
 return {...m,retag,call,setup,right};
}
module.exports={extend};
