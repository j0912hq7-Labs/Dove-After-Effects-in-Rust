'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const win={};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../Dove/js/presets.js'),'utf8'),{window:win});
function create(id='bright',mask=15,patch={}) {
 const e=edit();e.c.time=2;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time:2},params:{...ps.params,shakeOn:0,...patch},preset:{id,name:ps.name}};
 const ok=r=>{a.equal(r.ok,true,r.error||r.code);return r.data;};
 const job=ok(e.dispatch('prepare',req)).data.job;
 e.flushFrames();e.panelStills(job,{depth:false});
 if(mask)e.g.DoveCapture.job(job.id).dormantFx=mask;
 ok(e.dispatch('build',{job:job.id,compId:e.c.id,params:req.params,preset:req.preset,depth:false}));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),out=()=>e.project.itemByID(meta().assets.output);
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),send=(params,key)=>call('update',{params,expectSig:read().sig,...(key?{preset:{id:key,name:win.DovePresets.find(key).name}}:{})});
 const apply=(params,key)=>ok(send(params,key));
 return {e,meta,layer,read,send,apply,out};
}
const fx=l=>l.property('ADBE Effect Parade');
const groups=h=>h.out()._layers.map(l=>[l.name,fx(l).children.map(k=>[k.name,k.matchName,k.enabled])]);
const standard={flow:31,wriggle:22,blur:10,rgb:40,reveal:1,silhouette:35,match:77};
test('new standard rigs defer only groups actually at zero after merged auto look',()=>{
 const b=create(),full=create('bright',0);
 a.equal(b.meta().dormantFx,15);a.ok(!full.meta().dormantFx);a.equal(b.out().numLayers,full.out().numLayers);
 a.equal(create('pip').meta().dormantFx,12);a.equal(create('smart').meta().dormantFx,14);
 a.equal(create('bright',15,{flow:1}).meta().dormantFx,14);a.equal(create('bright',15,{match:1}).meta().dormantFx,7);
 a.equal(create('bright',2).meta().dormantFx,2);a.ok(!create('bright',15,standard).meta().dormantFx);
 const count=x=>groups(x).reduce((n,e)=>n+e[1].length,0);a.ok(count(full)-count(b)>=37);
});
test('master and inactive geometry controls use the same precomp; reconnect never expands',()=>{
 const b=create(),m=b.meta(),id=m.assets.output;
 b.apply({master:3});b.apply({flowAngle:45,winShape:2,matchBX:36});b.e.reconnect();b.read();
 a.equal(b.meta().assets.output,id);a.equal(b.meta().dormantFx,15);a.equal(b.meta().params.flowAngle,45);
 a.equal(b.meta().params.master,3);a.equal(b.meta().params.matchBX,36);
});
for(const sequence of [
 [standard],
 [{flow:31},{match:77},{reveal:1},{silhouette:35},{wriggle:22,blur:10,rgb:40}],
 [{silhouette:35},{match:77},{flow:31},{reveal:1},{blur:10,rgb:40,wriggle:22}],
 [{reveal:1},{flow:31,silhouette:35},{match:77},{blur:10,rgb:40,wriggle:22}]
])test('all activation orders converge to eager native order '+sequence.map(x=>Object.keys(x)[0]),()=>{
 const b=create(),full=create('bright',0);
 const uid=b.meta().uid,original=b.meta().assets.output;
 for(const patch of sequence){b.apply(patch);full.apply(patch);}
 a.equal(b.meta().uid,uid);a.notEqual(b.meta().assets.output,original);
 a.ok(!b.meta().dormantFx&&!b.meta().textureSlots);
 a.deepEqual(groups(b),groups(full));a.deepEqual(structuredClone(b.meta().params),structuredClone(full.meta().params));
 const outId=b.meta().assets.output;b.apply({flow:0,wriggle:0,blur:0,rgb:0,reveal:0,match:0,silhouette:0});b.apply(standard);
 a.equal(b.meta().assets.output,outId);a.deepEqual(groups(b),groups(full));
});
for(const [effect,params] of [['ADBE Gaussian Blur 2',{flow:68}],['ADBE Vector Graphic - Stroke',{reveal:1}],['ADBE Tint',{silhouette:78}],['ADBE Geometry2',{match:26}]]){
 test('failed first activation restores source and comment: '+effect,()=>{
  const b=create(),l=b.layer(),old=l.source,raw=l.comment,items=b.e.project.numItems;
  b.e.fail('effect',effect);const reply=b.send(params);a.ok(!reply.ok);
  a.equal(l.source,old);a.equal(l.comment,raw);a.equal(b.e.project.numItems,items);a.equal(b.meta().dormantFx,15);
  b.e.fail('effect',undefined);b.apply(params);a.notEqual(b.layer().source,old);
 });
}
test('conflicting editor-created effect is not commandeered or dropped',()=>{
 const b=create(),original=b.out(),l=original.layer('Dove · 实时');
 const mine=fx(l).addProperty('ADBE Slider Control');mine.name='Dove 流动';mine.property(1).setValue(99);
 const response=b.send({flow:11});a.equal(response.ok,false);a.equal(response.code,'CUSTOM_GROUP');
 a.equal(b.out(),original);a.equal(mine.property(1).value,99);
});
test('first shape activation refuses manual vectors and preserves the old group',()=>{
 const b=create(),l=b.out().layer('Dove · 窗口'),original=b.out();
 const myGroup=l.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group');myGroup.name='我的窗口';
 a.equal(b.send({reveal:1}).code,'CUSTOM_GROUP');a.equal(b.out(),original);a.equal(myGroup.name,'我的窗口');
});
