'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const {init,schema}=require('../inventory/motion-harness.cjs'),{dir,out,read,sha}=require('../inventory/legacy-data.cjs');
const {VR}=require('./legacy-chart-poles.cjs'),fx='ADBE Effect Parade',mask='ADBE Mask Parade';
const newer=()=>init(process.env.DOVE_HERITAGE_TEMPLATES==='1');
function prior(h){
 const file=path.join(out,'旧版写入器-41db1d86','heritage.jsx.txt');
 A.equal(sha(file),'136ec807c6cf0b8550f3978bfa1ce49ccb4de962cfc35cc84ee96feae84c0f3b');
 vm.runInContext(read(file),h.context,{filename:file});h.load('stack.jsx');h.load('host.jsx');
}
function current(h){
 if(process.env.DOVE_HERITAGE_TEMPLATES==='1')vm.runInContext(read(path.resolve(__dirname,'../inventory/heritage-writer.jsx')),h.context);
 else vm.runInContext(read(path.join(dir('RN'),'jsx/heritage.jsx')),h.context);
 h.load('stack.jsx');h.load('host.jsx');
}
function rgb(h,t){
 const proto=Object.getPrototypeOf(h.c._layers[0].property(fx)),old=proto.canAddProperty;
 proto.canAddProperty=function(name){return name===VR||old.call(this,name);};t.after(()=>{proto.canAddProperty=old;});
 h.g.DoveBridge.gpuOff=()=>false;
}
function create(h,id){
 const compId=h.c.id,r=h.dispatch('stack',{compId,scope:'full',atCti:true,frames:12,fx:id,params:{}});
 A.ok(r.ok,r.error);const targetId=r.data.targetId,layer=h.c._layers.find(t=>t.id===targetId);
 const get=()=>h.g.DoveStack.metadata(layer),submit=params=>h.dispatch('update',{compId,targetId,params});
 const put=q=>{const b=submit(q);A.ok(b.ok,b.error);return b.data;};
 const graph=()=>{const walk=v=>[v.name,v.matchName,v.enabled,v.expression,v.numKeys,v.value,v.children.map(walk)];
  return JSON.stringify([walk(layer.property(fx)),walk(layer.property(mask))]);};
 return {layer,get,submit,put,graph};
}
test('41db1d86 的 32 张旧卡与两种渲染路径不改写，旧 CRT 跨位深和手工修改仍保留',t=>{
 const a=init(),b=newer();prior(a);rgb(a,t);
 for(const d of Object.values(schema.fx))for(const depth of [8,16,32]){
  const p=a.g.DoveStack.defaults(d.id),old=a.g.DoveHeritageWriter,fresh=b.g.DoveHeritageWriter;
  const revision=old.revisionFor(d.id,depth),delta=['classic','signal'].includes(d.family)?20:0;
  A.equal(fresh.revisionFor(d.id,depth),revision+delta);
  for(const type of ['channel','chromatic']){
   const graph=w=>JSON.stringify(w.recipe(d.id,p,b.c,type,revision));
   A.equal(graph(old),graph(fresh),type+' '+d.id+' '+depth);
  }
 }
 a.context.app.project.bitsPerChannel=32;
 const q=create(a,'gl-crt-phosphor'),initial=q.graph(),start=q.get();A.equal(start.heritageBackend,'chromatic/18');
 q.put({rgbSplit:62});const patched=q.graph();q.put({rgbSplit:start.params.rgbSplit});A.equal(q.graph(),initial);
 current(a);a.context.app.project.bitsPerChannel=8;q.put({rgbSplit:62});A.equal(q.graph(),patched);
 q.put({rgbSplit:start.params.rgbSplit});A.equal(q.graph(),initial);A.equal(q.get().uid,start.uid);
});
test('16/32 位色差保护用参数 matchName 读红偏移，8 位及 CPU 不加遮罩',()=>{
 const h=newer(),w=h.g.DoveHeritageWriter;
 const meta=JSON.parse(read(path.join(dir('5.1'),'../tests/fixtures/ae27-fxdump.json'))).effects[VR].props;
 A.notEqual(meta[3].matchName,VR+'-0004');A.equal(meta[5].matchName,VR+'-0004');
 for(const d of Object.values(schema.fx).filter(d=>['classic','signal'].includes(d.family)))for(const bits of [8,16,32]){
  const p=h.g.DoveStack.defaults(d.id),rev=w.revisionFor(d.id,bits);
  for(const backend of ['channel','chromatic']){
   const g=w.recipe(d.id,p,h.c,backend,rev).groups;
   const filter=g.find(f=>f.match===VR),found=filter?.area;
   if(bits===8||backend==='channel'){A.equal(found,undefined);continue;}
   const code=new vm.Script(found.code);
   for(const [width,height,shift]of [[384,192,0],[384,192,-8.944],[2160,3840,-26],[640,360,17],[15,1,26]]){
    const effect=name=>k=>{A.equal(name,filter.name);A.equal(k,VR+'-0004');return shift;};
    const arr=code.runInNewContext({thisComp:{width,height},effect,createPath:p=>p});
    const m=shift?Math.min(Math.floor((height-1)/2),Math.ceil(1+Math.abs(shift)*height/1000)):-8;
    A.deepEqual(JSON.parse(JSON.stringify(arr)),[[-8,m],[width+8,m],[width+8,height-m],[-8,height-m]]);
   }
  }
 }
});
test('色差遮罩与负片保护拒绝覆盖用户手改，其他调节依然可用',t=>{
 const h=newer();h.context.app.project.bitsPerChannel=32;rgb(h,t);
 const q=create(h,'gl-negative-pulse'),id=q.get().uid;A.equal(q.get().heritageBackend,'chromatic/28');
 const ef=q.layer.property(fx),vw=ef.children.find(e=>e.matchName===VR),mi=ef.children.find(e=>e.matchName==='ADBE Invert');
 const area=q.layer.property(mask).children.find(m=>m.name==='德芙 · 色差极区'),fields=[
  [area,'name','artist',{rgbSplit:35}],[area.property('ADBE Mask Shape'),'expression','value;',{signalRate:8}],
  [vw.property(VR+'-0004'),'expression','value;',{rgbSplit:35}],[vw,'enabled',false,{signalSeed:145}],
  [mi,'enabled',false,{lumaInvert:32}],[mi.property('ADBE Invert-0002'),'expression','value;',{lumaInvert:27}]];
 for(const [item,field,x,patch]of fields){
  const old=item[field];item[field]=x;const before=q.graph(),meta=q.layer.comment;
  A.equal(q.submit(patch).code,'CUSTOM_CURVE');A.equal(q.graph(),before);A.equal(q.layer.comment,meta);
  q.put({amount:32});A.equal(item[field],x);item[field]=old;
 }
 q.put({amount:0,rgbSplit:10,lumaInvert:24});A.equal(q.get().uid,id);
});
test('反相避开 50% 抵消，支持 5.1 脉冲门限、经典节奏、归零及强度渐变',()=>{
 const h=newer(),w=h.g.DoveHeritageWriter;
 for(const [id,dial]of [['gl-negative-pulse','负片脉冲'],['jpeg_dct_melt','反相脉冲']]){
  const p=h.g.DoveStack.defaults(id),r=w.recipe(id,p,h.c,'chromatic',w.revisionFor(id,32));
  const code=new vm.Script(r.groups.find(g=>g.match==='ADBE Invert').steps[0].code),opacity=new vm.Script(r.opacity);
  const controls={'峰值位置':50,'持续':0,'随机种子':1,'变化频率':p.signalRate};
  const cx=vm.createContext({effect:k=>()=>{const v=controls[k.split(' · ').at(-1)];A.ok(Number.isFinite(v),k);return v;},
   thisComp:{frameDuration:1/30},inPoint:0,outPoint:12/30});
  for(const amount of [0,1,15,30,40,45,50,60,70,75,80,99,100])for(let t=0;t<=11;t++){
   controls['强度']=amount;cx.time=t/30;const a=opacity.runInContext(cx)/100;
   for(const strength of [0,1,10,21,22,23,30,39,40,41,44,45,49,50,51,54,55,58,60,65,75,78,80,90,99,100]){
    controls[dial]=strength;
    const f=code.runInContext(cx),negative=1-f/100;
    A.ok(f>=0&&f<=100);A.ok(Math.abs(negative-.5)>.099999);A.ok(Math.abs(a*negative-.5)>.099999);
    if(!strength)A.equal(f,100);
    if(id==='gl-negative-pulse'&&a*strength/100<=.22)A.equal(f,100);
    if(id==='gl-negative-pulse'&&amount===100&&t===6&&strength>=55)A.equal(f,0);
    if(id==='jpeg_dct_melt'&&amount===80&&t===6&&strength===50)A.ok(f<40);
   }
  }
 }
});
