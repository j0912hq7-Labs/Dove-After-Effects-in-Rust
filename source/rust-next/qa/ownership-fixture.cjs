'use strict';
// In-memory host with actual product modules. No connection to an installed panel.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {edit}=require('../tests/host-harness.cjs');
const json=x=>JSON.parse(JSON.stringify(x)),digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const good=q=>{assert.ok(q.ok,String(q.code)+' '+q.error);return q.data};
const base={atCti:true,frames:12,params:{},preset:{id:'mist',name:'Mist'}};
function ulp(x,d){
 const f=new Float32Array([x]),bits=new Uint32Array(f.buffer);
 assert.ok(f[0]>0&&isFinite(f[0])&&(d===1||d===-1));bits[0]+=d;return f[0];
}
function snapshot(k){
 const keys=[];
 for(let i=1;i<=k.numKeys;i++)keys.push({
  t:k.keyTime(i),v:k.keyValue(i),lin:String(k.keyInInterpolationType(i)),lout:String(k.keyOutInterpolationType(i)),
  ei:k.keyInTemporalEase(i),eo:k.keyOutTemporalEase(i),continuous:k.keyTemporalContinuous(i),auto:k.keyTemporalAutoBezier(i),label:k.keyLabel?.(i)
 });
 return json({keys,expr:k.expression,enabled:k.expressionEnabled});
}
function setup(){
 const h=edit();h.c.time=2;h.select();h.project.file=new h.File('/virtual/own-A.aep');
 h.load('rust-host.jsx');
 const source=h.A,group=source.property('ADBE Transform Group');
 for(const [key,a,b]of [['ADBE Position',[903,510,0],[958,554,0]],['ADBE Scale',[94,94,100],[116,116,100]]]){
  const p=group.property(key);p.setValueAtTime(.25,a);p.setValueAtTime(2,b);
 }
 const animation=()=>['ADBE Position','ADBE Scale'].map(name=>snapshot(group.property(name)));
 return {h,animation,make:()=>h.card({...base,compId:h.c.id})};
}
function scene(){
 const {h,animation,make}=setup();good(make());
 const l=h.transitions()[0],m=()=>h.g.DoveBridge.metadata(l);
 const ctl=h.project.itemByID(m().assets.output).layer('Dove Control');
 const k=ctl.property('ADBE Effect Parade').children.find(f=>f.name==='M').property(1);
 const props={targetId:l.id,compId:h.c.id},action=(a,sig,extra={})=>h.dispatch(a,{...props,expectSig:sig,...extra});
 const read=()=>good(action('read')),update=(sig,master)=>action('update',sig,{params:{master}});
 // Simulate AE's real expression setter and label support, absent from the common mock.
 let expr=k.expression,enabled=!!expr;
 Object.defineProperties(k,{
  expression:{configurable:true,get(){return expr},set(v){expr=v;enabled=!!v}},
  expressionEnabled:{configurable:true,get(){return enabled},set(v){enabled=!!v}}
 });
 k.keyLabel=i=>k._keys[i-1].label||0;k.setLabelAtKey=(i,n)=>{k._keys[i-1].label=n};
 const take=()=>({m:snapshot(k),comment:l.comment,animation:animation()});
 const peak=m().envelope.managedKeys.findIndex(x=>x.role==='peak')+1;
 const mirror=m().envelope.managedKeys.findIndex(x=>x.role!=='peak'&&x.value>0)+1;
 assert.ok(peak>0&&mirror>0);
 return {h,l,k,m,ctl,read,update,action,props,peak,mirror,take,animation};
}
function mutate(s,kind){
 const {k,mirror:i,l,h}=s;
 switch(kind){
 case 'value':k.setValueAtKey(i,ulp(k.keyValue(i),1));break;
 case 'time':k._keys[i-1].time+=.0001;break;
 case 'delete':k.removeKey(i);break;
 case 'text':k.expression=(k.expression[0]==='x'?'y':'x')+k.expression.slice(1);break;
 case 'enabled':k.expressionEnabled=false;break;
 case 'type':k.setInterpolationTypeAtKey(i,'BEZIER','BEZIER');break;
 case 'ease':k.setTemporalEaseAtKey(i,[{speed:3,influence:38}],[{speed:9,influence:59}]);break;
 case 'label':k.setLabelAtKey(i,8);break;
 case 'lock':l.locked=true;break;
 case 'copy':return l.copyToComp(h.c);
 case 'root':h.project.rootFolder=new h.FolderItem('root');break;
 case 'name':l.name+='!';break;
 default:throw Error('unsupported edit '+kind);
 }
 return l;
}
function failOnce(s,kind){
 const {h,k,l,mirror}=s;
 good(s.action('customEnvelope',s.read().sig));
 if(kind==='disabled'){k.expression='value * .95;';k.expressionEnabled=false;}
 k.setTemporalEaseAtKey(mirror,[{speed:-3,influence:40}],[{speed:1,influence:60}]);
 k.setLabelAtKey(mirror,9);
 const before=s.take(),sig=s.read().sig;
 const saved=k.setValueAtKey,oldComment=l.comment;
 const setter=k.setTemporalEaseAtKey;let n=0,thrown=false,text=oldComment;
 if(kind==='mid'||kind==='disabled'){
  k.setValueAtKey=function(i,v){if(++n===2){thrown=true;throw Error('fixture-veto')}return saved.call(this,i,v)};
 }else{
  Object.defineProperty(l,'comment',{configurable:true,get(){return text},set(v){
    text=v;
    if(!thrown&&v!==oldComment){thrown=true;throw Error('fixture-comment-after-write')}
  }});
  if(kind==='mismatch')k.setTemporalEaseAtKey=function(i,a,b){if(i!==mirror)return setter.call(this,i,a,b)};
 }
 const result=s.action('restoreEnvelope',sig);
 k.setValueAtKey=saved;k.setTemporalEaseAtKey=setter;
 const after=s.take();
 return {kind,thrown,ok:result.ok,code:result.code,rolledBack:result.rolledBack,unknown:result.unknownOutcome,
  comment:before.comment===after.comment,keys:digest(before.m)===digest(after.m),label:k.keyLabel(mirror),enabled:before.m.enabled===after.m.enabled,
  sameAnimation:digest(before.animation)===digest(after.animation)};
}
function captureChange(kind){
 const {h}=setup(),params={style:2};
 const q=good(h.dispatch('rotoCapture',{compId:h.c.id,frames:12,params})).job;h.flushFrames();
 const req={compId:h.c.id,capture:q.id,params};
 const pre=h.dispatch('rotoPrepare',req);if(!pre.ok)return {stage:'prepare',code:pre.code,error:pre.error};
 const job=h.g.DoveRoto.jobs[pre.data.job];
 const layer=h.c._layers.find(l=>l.id===job.bId);assert.ok(layer);
 const source=job.sources[1];assert.equal(layer.id,source.id);
 if(kind==='start')layer.startTime+=1/24;
 else if(kind==='stretch')layer.stretch=97;
 else if(kind==='switch')layer.enabled=false;
 else if(kind==='remap'){
   layer.timeRemapEnabled=true;const k=layer.property('ADBE Time Remapping');k.setValueAtTime(2,.5);
 }else if(kind==='transform')layer.property('ADBE Transform Group').property('ADBE Position').setValue([12,33,0]);
 else if(kind==='content')layer.property('ADBE Transform Group').property('ADBE Opacity').setValue(38);
 let reached=false;
 const build=h.g.DoveRoto.build;h.g.DoveRoto.build=()=>{reached=true;throw Error('fixture-before-materialize')};
 let response;
 try{response=h.dispatch('rotoBuild',{job:pre.data.job,compId:h.c.id,preset:{id:'roto',name:'Roto'},params});}
 finally{h.g.DoveRoto.build=build;}
 return {kind,stage:'commit',reached,code:response.code,ok:response.ok,changed:!h.g.DoveBridge.tools.snapshotMatches(layer,source)};
}
module.exports={scene,setup,good,snapshot,mutate,digest,ulp,failOnce,captureChange};

