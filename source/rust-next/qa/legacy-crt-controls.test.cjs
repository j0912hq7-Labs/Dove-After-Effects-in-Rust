'use strict';
const {test}=require('node:test'),vm=require('node:vm'),A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {init,schema}=require('../inventory/motion-harness.cjs'),{dir,out,read,sha}=require('../inventory/legacy-data.cjs');
const cards=['crt_phosphor_burn','gl-crt-phosphor'],fx='ADBE Effect Parade',maskGroup='ADBE Mask Parade';
const gate=id=>id===cards[0]?'scanline_crt':'scanlines';
const stamp='a70aeaefbd23890cf05500e39c805ac08ee338cc84e11f453fb36f90e5a603e5';
function load(h,original){
 const src=original?path.join(out,'旧版写入器-ad6853e7','heritage.jsx.txt'):path.join(dir('RN'),'jsx/heritage.jsx');
 if(original)A.equal(sha(src),stamp);
 vm.runInContext(read(src),h.context,{filename:src});h.load('stack.jsx');h.load('host.jsx');
}
function create(h,type){
 const compId=h.c.id;
 const r=h.dispatch('stack',{compId,scope:'full',fx:type,atCti:true,params:{},frames:12});
 A.ok(r.ok,r.error);const layer=h.c._layers.find(l=>l.id===r.data.targetId);A.ok(layer);
 const get=()=>h.g.DoveStack.metadata(layer);
 const submit=params=>h.dispatch('update',{targetId:layer.id,compId,params});
 const put=p=>{const q=submit(p);A.ok(q.ok,q.error);return q.data;};
 return {layer,get,submit,put};
}
function graph(layer){
 const inspect=p=>[p.name,p.matchName,p.enabled,p.numKeys,p.expression,p.value,p.children.map(inspect)];
 return JSON.stringify([inspect(layer.property(fx)),inspect(layer.property(maskGroup))]);
}
function line(q){return q.layer.property(fx).children.find(v=>v.name==='德芙 · 画面 · 显像管扫描线');}
function checkProfile(type,bits){
 const h=init();load(h,false);h.context.app.project.bitsPerChannel=bits;
 const q=create(h,type),meta=q.get(),layer=q.layer,lamp=line(q),named=gate(type);
 A.ok(lamp);A.equal(lamp.matchName,'ADBE Exposure2');
 const rev=bits===32?38:bits===16?36:type===cards[0]?34:33;
 A.ok(meta.heritageBackend.endsWith('/'+rev),meta.heritageBackend);
 const exposure=lamp.property('ADBE Exposure2-0003'),opts=lamp.property('ADBE Effect Built In Params');
 const mix=opts.property('ADBE Effect Mask Opacity'),scope=opts.property('ADBE Effect Mask Parade');
 const index=scope.property(1).property('ADBE Effect Path Stream Ref').value;
 const mask=layer.property(maskGroup).property(index),shape=mask.property('ADBE Mask Shape');
 A.equal(mask.name,'德芙 · 光栅间距');A.equal(mask.maskMode,h.context.MaskMode.ADD);
 const pitch=type===cards[0]?2:6,duty=type===cards[0]?1:2;
 for(const [width,height]of [[384,192],[3840,2160],[2160,3840],[641,359]]){
  const points=vm.runInNewContext(shape.expression,{thisComp:{width,height},createPath:v=>v});
  A.equal(points.length,2+4*Math.ceil(height/pitch));
  A.equal(points[0][0],-12);A.equal(points.at(-1)[0],-12);
  for(let i=1,y=0;i<points.length-1;i+=4,y+=pitch){
   A.equal(points[i][0],-8);A.equal(points[i][1],y);
   A.equal(points[i+1][0],width+8);A.equal(points[i+2][1],y+duty);
   A.equal(points[i+3][0],-8);A.equal(points[i+3][1],y+duty);
  }
 }
 let value=0,last=Infinity;
 const ctx=vm.createContext({effect:()=>()=>value}),ev=new vm.Script(exposure.expression),weight=new vm.Script(mix.expression);
 for(value=0;value<=100;value+=.5){
  A.ok(Math.abs(ev.runInContext(ctx)+.006*value)<1e-7);
  const gain=2**ev.runInContext(ctx);
  A.ok(gain<last);A.equal(weight.runInContext(ctx),value===0?0:100);
  if(value===0)A.equal(gain,1);last=gain;
 }
 const fresh=graph(layer);
 for(const n of [0,15,45,85,100,meta.params[named]]){
  q.put({[named]:n});A.equal(q.get().params[named],n);A.equal(q.get().heritageBackend,meta.heritageBackend);
 }
 A.equal(graph(layer),fresh);
 const dial=layer.property('ADBE Transform Group').property('ADBE Opacity'),fd=h.c.frameDuration;
 const opacity=(j,amount)=>{
  const env={thisComp:{frameDuration:fd},time:layer.inPoint+fd*j,inPoint:layer.inPoint,outPoint:layer.outPoint,
   effect:name=>()=>name==='德芙 · 强度'?amount:layer.property(fx).property(name).property(1).value};
  return vm.runInNewContext(dial.expression,env);
 };
 for(let j=0;j<12;j++)A.equal(opacity(j,0),0);
 A.equal(opacity(0,100),0);A.equal(opacity(11,100),0);A.equal(opacity(6,100),100);
 h.context.app.project.bitsPerChannel=bits===8?32:8;q.put({amount:31});
 A.equal(q.get().heritageBackend,meta.heritageBackend);
 return {q,layer,exposure,shape,mask,lamp,meta,named};
}
for(const bits of [8,16,32])for(const type of cards)test('CRT '+bits+' 位 '+type+' 保留间距，0 档、完整调节和手工调整互不覆盖',()=>{
 const {q,layer,exposure,shape,mask,lamp,meta,named}=checkProfile(type,bits);
 for(const [item,property,v]of [[lamp,'enabled',false],[shape,'expression','value;'],[exposure,'expression','value;'],[mask,'name','artist']]){
  const old=item[property];item[property]=v;const current=graph(layer),text=layer.comment;
  A.equal(q.submit({[named]:0}).code,'CUSTOM_CURVE');A.equal(graph(layer),current);A.equal(layer.comment,text);
  q.put({amount:17});A.equal(item[property],v);item[property]=old;
 }
 A.equal(q.get().uid,meta.uid);
});
test('旧实例逐张跨位深编辑保持原图，非故障卡的新建分支也不变',()=>{
 const old=init(),next=init();load(old,true);load(next,false);
 for(const bits of [8,16,32]){
  for(const d of Object.values(schema.fx))for(const backend of ['channel','chromatic']){
   const a=old.g.DoveHeritageWriter,b=next.g.DoveHeritageWriter,p=next.g.DoveStack.defaults(d.id);
   const rev=a.revisionFor(d.id,bits),f=w=>JSON.stringify(w.recipe(d.id,p,next.c,backend,rev));
   A.equal(f(a),f(b),d.id+bits+backend);
   if(!cards.includes(d.id))A.equal(rev+(['signal','classic'].includes(d.family)?20:0),b.revisionFor(d.id,bits));
  }
  for(const type of cards){
   const h=init();load(h,true);h.context.app.project.bitsPerChannel=bits;
   const q=create(h,type),key=gate(type),id=q.get().uid,before=graph(q.layer),p=q.get().params;
   q.put({[key]:30});const partial=graph(q.layer);q.put({[key]:p[key]});A.equal(graph(q.layer),before);
   load(h,false);h.context.app.project.bitsPerChannel=bits===8?32:8;
   A.equal(graph(q.layer),before);q.put({[key]:30});A.equal(graph(q.layer),partial);A.equal(q.get().uid,id);
   q.put({[key]:p[key]});A.equal(graph(q.layer),before);A.equal(line(q),undefined);
  }
 }
});
