'use strict';
// Single-operator, disposable project. No action here runs on import.
// The enclosing legacy-chart transaction owns transport, epoch, undo,
// file completion, unknown receipts and restoration of the base copy.
const {A,path,sha}=require('./legacy-plan.cjs');
const native=require('./legacy-chart-host.cjs'),metric=require('./legacy-chart-metric.cjs');
const {waitShot}=require('./legacy-chart-gradient.cjs');
const preset={id:'gradientwipe',name:'渐变擦除'};
const editable=['finishExposure','finishHighlights','finishRoll','master','rgb','lensCA'];
const projection=p=>Object.fromEntries(editable.map(k=>[k,p[k]]));
function retained(p){
 return sha(JSON.stringify(Object.fromEntries(Object.entries(p).filter(([key])=>!editable.includes(key)).sort(([a],[b])=>a<b?-1:a>b?1:0))));
}
function chart(alpha=false){
 const grey=v=>[v,v,v],a=[];
 // Upper, middle and lower regions are separate. A doubled, hidden
 // matte is therefore visible as a change to the centre strip alone.
 a.push(['shade',0,0,640,140,grey(.055)],['veil',0,140,640,80,grey(.18),alpha?50:100],
  ['light',0,220,640,140,grey(.055)]);
 for(let i=0;i<10;i++){
  a.push(['dark'+i,i*64+16,20,32,100,grey(.26)]);
  a.push(['bright'+i,i*64+16,240,32,100,grey(.94)]);
 }
 a.push(['yellow',138,65,13,13,[1,.93,0]],['black',0,0,52,11,[0,0,0]],
  ['white',585,349,55,11,[1,1,1]]);
 const name=alpha?'translucent':'optical';
 return {name,a,b:a.map(row=>[...row])};
}
function options(group){
 if(group==='finish-native'||group==='finish-direct')return {...options('finish-pilot'),group,history:group.slice(7)};
 A.ok(['finish-pilot','finish','finish-alpha','finish-analysis'].includes(group));
 const pilot=group==='finish-pilot',analysis=group==='finish-analysis',alpha=group==='finish-alpha';
 return {group,charts:alpha?[chart(true)]:[chart(false)],pilot,analysis,alpha,preset,
  levels:pilot||analysis?[0,100]:[0,1,5,15,25,50,75,99,100],
  frames:pilot?[12,15,18,20,23]:[11,12,14,15,16,17,18,19,20,21,22,23,24]};
}
function patches(plan){
 const p=[['reference',{}],['boost',{finishExposure:1}],['reduce',{finishExposure:-1}]];
 if(!plan.pilot)p.push(['max',{finishExposure:3}],['min',{finishExposure:-3}],['fine',{finishExposure:.1}]);
 p.push(['cw',{finishExposure:0,finishRoll:15}],['ccw',{finishRoll:-15}]);
 if(!plan.pilot)p.push(['cw25',{finishRoll:25}],['ccw25',{finishRoll:-25}]);
 p.push(['full',{finishRoll:0,rgb:75,lensCA:0}],['high',{finishHighlights:1}],
  ['lens',{rgb:0,lensCA:85}],['idle',{lensCA:0}],['original',{finishHighlights:0}],
  ['mixed',{finishExposure:.7,finishRoll:-11.5,rgb:70,lensCA:35,finishHighlights:1}]);
 return p;
}
// ES3. chartHost has already authenticated the throwaway document,
// current time, two sources, trial tag, target ID, UID and content.
function probe(x,m,p,g,target){
 function ok(v,s){if(!v)throw Error(s);}
 var q=m.params,e=x.expected,rig=m.finish51,T=g.DoveBridge.tools,k=g.DoveLive.comps(m),out=k.out;
 var a,b,d,i,num,j,v,ctl,opacity,ex,ps,sc,ang,red,blue,record,eff,prop,knots=[],ids=[],fxNames=[];
 ok(x.target&&x.target.mode==='bridge'&&x.target.type==='gradientwipe'&&m.adapter&&m.adapter.type==='gradientwipe','wrong fixture');
 ok(g.DoveFinish51&&e&&e.fields&&out&&out.id===m.assets.output&&target.source.id===out.id&&out.width===640&&out.height===360,'missing OUT');
 for(i in e.fields)if(Object.prototype.hasOwnProperty.call(e.fields,i)){
  v=typeof q[i]==='number'?q[i]:0;
  ok(Math.abs(v-e.fields[i])<0.0001,'stale optical control '+i);
 }
 if(e.out)ok(out.id===e.out,'stale OUT after save');
 if(!rig){
  ok(!e.rig,'missing optical rig');
  for(i=1;i<=out.numLayers;i++)ok(String(out.layer(i).comment).indexOf('DOVE_FINISH51|')!==0,'unregistered finish layer');
  return {out:out.id,uid:m.uid,ids:[],knots:[],exists:false};
 }
 ok(e.rig&&(rig.version===1||rig.version===2||rig.version===3),'unexpected optical rig');g.DoveFinish51.guard(m,k);
 function value(z,t){
  ok(z&&z.expressionEnabled&&!z.expressionError,'missing or broken expression');
  var n=z.valueAtTime(t,false);
  ok(!z.expressionError,'expression failed during read');
  return n;
 }
 function own(n){
  var r=rig.layers[n],l=T.findLayer(out,r.id),f,z,j;
  ok(l&&r.source===l.source.id&&r.tag===l.comment&&l.adjustmentLayer,'lost optical ownership');
  if(e.ids)ok(e.ids[n]===l.id,'changed ID after reload');
  f=l.property('ADBE Effect Parade');z=[];
  for(j=1;j<=f.numProperties;j++)z.push([f.property(j).matchName,f.property(j).enabled]);
  ids.push(l.id);fxNames.push(z);
  return l;
 }
 function channel(l){
  var f=l.property('ADBE Effect Parade'),v=f.property(4),h=f.property(5),knee;
  if(rig.version===1)knee=v.property('ADBE Easy Levels2-0003').value;
  else{
   ok(v.matchName==='ADBE Exposure2'&&Number(v.property('ADBE Exposure2-0022').value)===1,'wrong linear knee');
   ok(h.matchName==='ADBE Set Channels'&&h.property('ADBE Set Channels-0007').value===(rig.version===2?l.index:0)&&h.property('ADBE Set Channels-0008').value===4,'wrong alpha source');
   knee=-v.property('ADBE Exposure2-0004').value/Math.pow(2,v.property('ADBE Exposure2-0003').value);
  }
  return {opacity:T.opacity(l),pos:f.property(2).property('ADBE Geometry2-0002'),scale:f.property(2).property('ADBE Geometry2-0003'),
   threshold:knee,enabled:l.enabled,preserve:l.preserveTransparency};
 }
 function chroma(z,t){
  if(!z.enabled)return null;
  return {opacity:value(z.opacity,t),xy:value(z.pos,t),scale:value(z.scale,t),black:z.threshold,preserve:z.preserve};
 }
 a=own(0);b=own(1);d=own(2);red=channel(b);blue=channel(d);
 eff=a.property('ADBE Effect Parade');
 ex=eff.property(1).property('ADBE Exposure2-0003');
 ang=eff.property(3).property('ADBE Geometry2-0007');
 sc=eff.property(3).property('ADBE Geometry2-0003');
 ctl=T.layerNamed(out,'Dove Control');ps=T.named(ctl,'P').property(1);num=T.named(ctl,'M').property(1);
 ok(a.enabled===!!(q.finishExposure||q.finishRoll)&&b.enabled===d.enabled&&b.enabled===!!(q.finishHighlights&&(q.rgb||q.lensCA)),'enabled-state mismatch');
 for(j=0;j<e.frames.length;j++){
  i=e.frames[j];ok(i>=0&&i<36&&Math.round(i)===i,'invalid sample');
  v=i/30;
  record={frame:i,p:value(ps,v),m:value(num,v),opacity:value(T.opacity(a),v),ev:q.finishExposure?value(ex,v):0,
   angle:q.finishRoll?value(ang,v):0,scale:q.finishRoll?value(sc,v):100,red:chroma(red,v),blue:chroma(blue,v)};
  knots.push(record);
 }
 return {out:out.id,uid:m.uid,ids:ids,fx:fxNames,knots:knots,exists:true,version:rig.version};
}
// ES3. Observe focus and revisions in the disposable document only. The
// focus step is a separate call so AE can complete its viewer activation.
function historyState(x,app,p,c,m,target,g){
 var v,ok=null;
 if(x.op==='finishFocus'){
  v=c.openInViewer();
  if(!v)throw Error('cannot activate chart viewer');
  ok=v.setActive();
 }
 var active=null,kind=null,revision=null;
 try{v=app.activeViewer;if(v){active=!!v.active;kind=String(v.type);}}catch(e){}
 try{if(typeof p.revision==='number')revision=p.revision;}catch(e2){}
 return {epoch:g.DoveRustHost.epoch(),id:p.activeItem?p.activeItem.id:null,uid:m.uid,target:target.id,
  revision:revision,dirty:!!p.dirty,focus:ok===false?false:(ok===true?true:null),active:active,kind:kind};
}
// This path deliberately excludes saveFrameToPng and all image probes.
// It records menu availability without using menu names as executable IDs.
function controlled(x,app,p,c,m,target,g,doc,optical){
 function ok(q,e){if(!q)throw Error(e);}
 var role=x.control,step=x.stage,tag=x.tag+' shot '+x.kind,first=x.tag+' Native A',second=x.tag+' Native B',restore;
 function menu(){
  var prefixes=['Undo','Redo','\u64a4\u9500','\u64a4\u6d88','\u91cd\u505a'],names=[
   "Can't Undo","Can't Redo",'Cannot Undo','Cannot Redo','\u65e0\u6cd5\u64a4\u6d88','\u65e0\u6cd5\u64a4\u9500','\u65e0\u6cd5\u91cd\u505a',
   '\u4e0d\u80fd\u64a4\u6d88','\u4e0d\u80fd\u64a4\u9500','\u4e0d\u80fd\u91cd\u505a'];
  var labels=['Dove QA Native A','Dove QA Native B','\u5fb7\u8299 \u00b7 \u8c03\u6574'],i,j,n,res=[];
  for(i=0;i<prefixes.length;i++)for(j=0;j<labels.length;j++)names.push(prefixes[i]+' '+labels[j]);
  for(i=0;i<names.length;i++){
   try{n=app.findMenuCommandId(names[i]);if(n)res.push([names[i],n]);}catch(unavailable){}
  }
  return res;
 }
 function state(){
  var v=null,active=null,kind=null;
  try{v=app.activeViewer;if(v){active=typeof v.active==='boolean'?v.active:null;kind=String(v.type);}}catch(e){}
  return {name:c.name,revision:typeof p.revision==='number'?p.revision:null,dirty:!!p.dirty,
   id:p.activeItem?p.activeItem.id:null,active:active,kind:kind,menu:menu(),items:p.numItems};
 }
 var before=state(),focus=null,nativeCheck=null,cmd=null;
 ok(before.id===x.ids.shot&&c.id===x.ids.shot&&!p.renderQueue.rendering,'wrong active test chart');
 if(role==='native'){
  ok(!x.target&&!target&&!m&&c.numLayers===2&&(c.name===tag||c.name===first||c.name===second),'not the tagged native chart');
  if(step==='focus'){ok(c.name===tag,'stale trial name');focus=c.openInViewer().setActive();}
  else if(step==='first'||step==='second'){
   ok(c.name===(step==='first'?tag:first),'stale trial edit');
   app.beginUndoGroup(step==='first'?'Dove QA Native A':'Dove QA Native B');
   try{c.name=step==='first'?first:second;}finally{app.endUndoGroup();}
  }else if(step==='undo'||step==='redo'){
   ok(c.name===(step==='undo'?second:first),'unexpected native history before command');
  }else ok(step==='observe','unexpected native trial request');
 }else{
  ok(role==='direct'&&target&&m&&x.target&&x.target.mode==='bridge'&&m.uid===x.target.uid&&
   (step==='undo'||step==='redo'||step==='observe'),'unexpected live history request');
  nativeCheck=optical(x,m,p,g,target);
 }
 if(step==='undo'||step==='redo'){
  ok(before.active!==false&&x.beforeId===c.id&&x.beforeEpoch===g.DoveRustHost.epoch(),'changed native history focus');
  cmd=step==='undo'?16:2035;
  app.executeCommand(cmd);
 }
 return {before:before,after:state(),doc:doc(),check:nativeCheck,control:role,stage:step,focus:focus===false?false:(focus===true?true:null),command:cmd};
}
function controlledSource(x,body){
 A.ok(['native','direct'].includes(x.control));A.ok(x.ids?.shot>0&&x.epoch);
 if(x.control==='native'){
  A.equal(x.target,null);A.ok(['focus','first','second','undo','redo','observe'].includes(x.stage));
 }else{
  A.equal(x.target?.type,'gradientwipe');A.equal(x.target.mode,'bridge');A.ok(x.target.uid);
  A.ok(['undo','redo','observe'].includes(x.stage));A.deepEqual(x.expected?.frames,[18]);
  A.equal(x.expected?.ids?.length,3);A.ok(x.expected?.out&&x.expected.rig);
  if(x.stage!=='observe')A.equal(x.expected.fields.finishExposure,x.stage==='undo'?-1:1);
 }
 A.equal(x.beforeId,x.ids.shot);A.equal(x.beforeEpoch,x.epoch);
 const anchor="if(x.op==='frame')result=frame();";A.equal(body.split(anchor).length,2);
 return body.replace(anchor,()=>"if(x.op==='finishControl'){sourceGuard();result=("+controlled.toString()+
  ')(x,app,p,c,m,target,g,doc,'+(x.control==='direct'?probe.toString():'null')+');}else '+anchor);
}
async function controlSession(api,role){
 const {invoke,report,env}=api;
 const first=typeof api.timings==='function'?await api.timings():[];
 const low=Array.isArray(first)?first.reduce((m,t)=>Math.max(m,Number(t.seq)||0),0):0;
 report.polls=[];report.control=role;
 async function savePolls(){
  if(typeof api.timings!=='function')return;
  const data=await api.timings();A.ok(Array.isArray(data));
  report.polls=data.filter(v=>v.seq>low).map(v=>({action:v.action,seq:v.seq,rev:v.rev,frame:v.frame,query:v.query,code:v.code}));
 }
 const sent=new Set();
 async function action(stage,expected){
  const command=stage==='undo'||stage==='redo';
  if(command){A.ok(!sent.has(stage),'history command already sent');sent.add(stage);}
  const value=await invoke('finishControl',{stage,expected,control:role,beforeId:env.ids.shot,beforeEpoch:env.epoch});
  report.items.push(value);A.equal(value.stage,stage);A.equal(value.control,role);
  A.equal(value.command,command?(stage==='undo'?16:2035):null);
  for(const v of [value.doc,value.before,value.after])A.equal(v.id,env.ids.shot);
  A.equal(value.doc.epoch,env.epoch);A.notEqual(value.focus,false);
  if(role==='direct'){
   A.equal(value.check.uid,env.target.uid);A.deepEqual(value.check.ids,expected.ids);
   A.equal(value.check.out,expected.out);A.equal(value.check.knots[0].frame,18);
   A.ok(Math.abs(value.check.knots[0].ev-expected.fields.finishExposure)<.0001,'native EV differs');
  }
  return value;
 }
 return {action,savePolls};
}
async function nativeControl(api){
 const {action,savePolls}=await controlSession(api,'native');
 const {env,delay}=api,a=env.tag+' Native A',b=env.tag+' Native B';
 await action('focus');await delay(240);
 const x=await action('first');A.equal(x.after.name,a);
 const y=await action('second');A.equal(y.before.name,a);A.equal(y.after.name,b);
 for(const [op,want,prior] of [['undo',a,b],['redo',b,a]]){
  await action(op);
  let read;
  for(const n of [320,460,720,1100]){
   await delay(n);read=await action('observe');
   if(read.after.name!==prior)break;
  }
  await savePolls();A.equal(read.after.name,want,'native '+op+' failed to restore the independent control');
 }
}
async function directControl(api,preset,read,verify,state){
 const {action,savePolls}=await controlSession(api,'direct'),{command,invoke,env,delay}=api;
 async function update(kev){
  const result=verify(await command('update',{targetId:env.target.id,expectSig:state.sig,preset,params:{finishExposure:kev}}));
  A.equal(result.params.finishExposure,kev);state=result;return result;
 }
 const expected=()=>({fields:projection(state.params),frames:[18],rig:true,ids:null,out:null});
 const raised=await update(1);
 const pre=await invoke('finishFocus',{expected:expected(),direction:'beforeDirect'});
 A.notEqual(pre.state.focus,false);A.equal(pre.state.uid,env.target.uid);A.equal(pre.check.ids.length,3);
 A.ok(Math.abs(pre.check.knots[0].ev-1)<.0001);await delay(220);
 function snapshot(){return {...expected(),ids:pre.check.ids,out:pre.check.out};}
 const lowered=await update(-1);
 // No intervening read, render, viewer change, polling request or delay.
 for(const [op,want] of [['undo',raised],['redo',lowered]]){
  const original=state.sig;
  await action(op,snapshot());
  for(const n of [320,460,720,1100]){
   await delay(n);state=await read();
   if(state.sig!==original)break;
  }
  await action('observe',snapshot());
  await savePolls();
  A.deepEqual(projection(state.params),projection(want.params),'direct '+op+' did not restore the expected controls');
 }
 const removed=await command('remove',{targetId:env.target.id,expectSig:state.sig});A.ok(removed.removed);
 env.target=null;await api.check();
}
function source(x){
 let body=native.source(x);
 if(x.op==='status'||x.op==='restore')return body;
 A.ok(['optical','translucent'].includes(x.kind));
 const replace=(a,b)=>{A.equal(body.split(a).length,2,a);body=body.replace(a,()=>b);};
 const at="tr(s,'Position').setValue([d[1]+d[3]/2,d[2]+d[4]/2]);";
 replace(at,at+" if(d.length>6){ok(d[0]==='veil'&&(d[6]===50||d[6]===100),'unexpected source opacity');tr(s,'Opacity').setValue(d[6]);}");
 replace('s.source.mainSource.color]);',"s.source.mainSource.color,tr(s,'Opacity').value]);");
 const guard="ok(a.numLayers===r.layers.length,'plate layer count');";
 replace(guard,guard);
 const pos="for(z=0;z<2;z++)ok(eq(tr(s,'Position').value[z],v[3][z]),'plate moved');";
 replace(pos,pos+"ok(eq(tr(s,'Opacity').value,v[5]),'source opacity changed');");
 if(x.op==='finishControl')return controlledSource(x,body);
 if(!['finishRead','finishFocus','finishHistory','reopen','undo','redo'].includes(x.op))return body;
 A.equal(x.target?.mode,'bridge');A.equal(x.target?.type,preset.id);A.ok(x.expected?.fields);
 const wrap='('+probe.toString()+')(x,m,p,g,target)';
 const history='('+historyState.toString()+')(x,app,p,c,m,target,g)';
 if(x.op==='finishRead'||x.op==='finishFocus'||x.op==='finishHistory'){
  const branch="if(x.op==='frame')result=frame();";
  const detail=x.op==='finishRead'?wrap:'{check:'+wrap+',state:'+history+'}';
  replace(branch,"if(x.op==='"+x.op+"'){sourceGuard();result="+detail+';}else '+branch);
 }else{
  const gate=x.op==='reopen'?"ok(x.target&&x.target.mode==='fx','only re-open an identified overlay');":
    "ok(x.target&&x.target.mode==='fx'&&x.expected,'refuse unguarded undo');";
  replace(gate,'sourceGuard();'+wrap+';');
  if(x.op!=='reopen'){
   A.ok(x.armed&&x.armed.uid===x.target.uid&&x.armed.target===x.target.id&&x.armed.epoch===x.epoch);
   A.equal(x.armed.id,x.ids.shot);
   const execute="c.openInViewer().setActive();app.executeCommand(x.op==='undo'?16:2035);result=doc();";
   replace(execute,'var before='+history+";ok(before.id===x.armed.id&&before.epoch===x.armed.epoch&&before.uid===x.armed.uid&&"+
    "before.target===x.armed.target&&before.revision===x.armed.revision&&!p.renderQueue.rendering,'history preflight changed');"+
    "var cmd=x.op==='undo'?16:2035;app.executeCommand(cmd);result=doc();result.command=cmd;result.before=before;"+
    "try{result.revision=typeof p.revision==='number'?p.revision:null;}catch(noRevision){result.revision=null;}");
  }
 }
 return body;
}
async function historyStep(api,op,expected,want,read){
 const {env,invoke,delay,stable}=api;
 A.ok(op==='undo'||op==='redo');A.deepEqual(expected.frames,[18]);
 const equal=(p,q)=>editable.every(k=>p[k]===q[k]);
 const validate=(r,fields)=>{
  A.equal(r.state.id,env.ids.shot);A.equal(r.state.epoch,env.epoch);A.equal(r.state.uid,env.target.uid);A.equal(r.state.target,env.target.id);
  A.equal(r.check.uid,env.target.uid);A.deepEqual(r.check.ids,expected.ids);A.equal(r.check.out,expected.out);
  A.equal(r.check.knots.length,1);A.equal(r.check.knots[0].frame,18);
  A.ok(Math.abs(r.check.knots[0].ev-fields.finishExposure)<.0001,'unexpected native exposure in trial');
 };
 await stable();
 const armed=await invoke('finishFocus',{expected,direction:op});
 validate(armed,expected.fields);A.notEqual(armed.state.focus,false,'trial viewer not focused');
 await delay(220);
 // The command is sent exactly once. Subsequent polls are read-only even if
 // AE defers the undo or keeps the previous value.
 const ack=await invoke(op,{expected,armed:armed.state});
 A.equal(ack.epoch,env.epoch);A.equal(ack.id,env.ids.shot);A.equal(ack.command,op==='undo'?16:2035);
 A.equal(ack.before.revision,armed.state.revision);
 let state,fields;
 for(const ms of [320,460,720,1100]){
  await delay(ms);state=await read();fields=projection(state.params);
  if(equal(fields,want)||!equal(fields,expected.fields))break;
 }
 const observed=await invoke('finishHistory',{direction:op,expected:{...expected,fields}});
 validate(observed,fields);
 A.deepEqual(fields,want,op+' did not restore the expected controls; the command was not repeated');
 return state;
}
const round=x=>Math.round(x*1e6)/1e6;
function signals(data,baseline){
 A.equal(data.length,640*360*4);A.equal(baseline.length,data.length);
 let upper=0,n1=0,lower=0,n2=0,red=0,nr=0,blue=0,nb=0,center=0,ca=0,cb=0,n=0;
 let dx=0,dy=0,marker=0,opaqueLoss=0,alphaGain=0,peakAlpha=0;
 for(let y=0,i=0;y<360;y++)for(let x=0;x<640;x++,i+=4){
  const r=data[i],g=data[i+1],b=data[i+2],a=data[i+3],ad=a-baseline[i+3];
  if(ad<0)opaqueLoss++;if(ad>0)alphaGain++;peakAlpha=Math.max(peakAlpha,Math.abs(ad));
  const delta=Math.abs(r-baseline[i])+Math.abs(g-baseline[i+1])+Math.abs(b-baseline[i+2]);
  // Avoid both frame borders and the yellow registration mark.
  if(x>=200&&x<576&&y>=34&&y<107){upper+=delta;n1++;}
  if(x>=64&&x<576&&y>=256&&y<326){
   lower+=delta;n2++;
   const u=x%64,rb=(r-b)-(baseline[i]-baseline[i+2]);
   if(u>=49&&u<=56){red+=rb;nr++;}
   if(u>=7&&u<=14){blue-=rb;nb++;}
  }
  if(x>=120&&x<520&&y>=162&&y<198){center+=g;ca+=a;cb+=baseline[i+3];n++;}
  if(r>160&&g>140&&b<55){marker++;dx+=x+.5;dy+=y+.5;}
 }
 return {dark:round(upper/n1/3),bright:round(lower/n2/3),red:round(red/nr),blue:round(blue/nb),
  gray:round(center/n),matte:round(ca/n),expectedMatte:round(cb/n),opaqueLoss,alphaGain,peakAlpha,
  mark:marker?[round(dx/marker),round(dy/marker)]:null,marker};
}
function structure(p,native){
 const reasons=new Set();
 const near=(a,b,epsilon,key)=>{if(!Number.isFinite(a)||Math.abs(a-b)>epsilon)reasons.add(key);};
 for(const step of native.knots){
  const b=step.frame>12&&step.frame<23?Math.min(2,Math.max(0,step.m/100)):0;
  near(step.ev,b*p.finishExposure,.00025,'曝光未按主强度缩放');
  near(step.angle,p.finishRoll*Math.sin(2*Math.PI*step.p)*b,.004,'钟摆方向或幅度异常');
  near(step.scale,100+Math.abs(p.finishRoll)*.45*b,.003,'钟摆缩放不符');
  if(step.frame===18)near(step.m,p.master,.004,'主峰强度不符');
  near(step.opacity,b>0?100:0,.01,'主强度为零仍有后期贡献');
  for(const [v,sign] of [[step.red,1],[step.blue,-1]]){
   const on=!!(p.finishHighlights&&(p.rgb||p.lensCA));
   if(on!==!!v)reasons.add('色散图层状态不符');
   if(!v)continue;
   const c=p.rgb/100,e=p.lensCA/100;
   near(v.xy[0],320+sign*640*.022*c*b,.005,'色散水平位移不符');
   near(v.xy[1],180+sign*360*.008*c*b,.005,'色散垂直位移不符');
   near(v.scale,100+sign*3.4*e*b,.002,'色散边缘缩放不符');
   near(v.opacity,Math.min(100,100*b*Math.min(1,Math.max(c,e)*1.25)),.01,'色散混合不符');
   near(v.black,112/255,.0003,'高光阈值不符');
   if(native.version===2||native.version===3){if(v.preserve)reasons.add('保留透明度开关使通道偏移失效');}
   else if(!v.preserve)reasons.add('色散没有保留底图透明度');
  }
 }
 return [...reasons];
}
function audit(item,reference,alpha){
 const reasons=new Set(structure(item.fields,item.native)),p=item.fields;
 for(const q of item.steps){
  const n=q.frame,inside=n>12&&n<23,d=q.measure;
  if(!inside&&(q.delta.worst||q.delta.alpha))reasons.add('窗口边界与原片不一致');
  if(!alpha&&q.alpha)reasons.add('不透明原片出现透明像素');
  if(!inside)continue;
  if(!p.master&&(q.delta.worst||q.delta.alpha))reasons.add('主强度归零仍改变原片');
  if(!p.finishRoll&&p.finishHighlights&&d.peakAlpha>1)reasons.add('仅高光模式改变透明度');
  if(!p.finishRoll&&!p.rgb&&!p.lensCA&&Math.abs(d.expectedMatte-d.matte)>1)reasons.add('中灰区透明度异常');
  if(!reference)continue;
  const base=reference.steps.find(v=>v.frame===n);
  if(!base)continue;
  if((item.name==='original'||item.name==='idle')&&q.rgba!==base.rgba)reasons.add('全部归零没有恢复初始帧');
  if(/^(cw|ccw)/.test(item.name)){
   const knot=item.native.knots.find(v=>v.frame===n),origin=base.measure.mark;
   if(!d.mark||!origin)reasons.add('黄色定位点消失');
   else{
    const angle=knot.angle*Math.PI/180,k=knot.scale/100,u=origin[0]-320,v=origin[1]-180;
    const x=320+k*(u*Math.cos(angle)-v*Math.sin(angle)),y=180+k*(u*Math.sin(angle)+v*Math.cos(angle));
    q.markError=round(Math.hypot(d.mark[0]-x,d.mark[1]-y));
    if(q.markError>2.25)reasons.add('定位点与原生旋转坐标不符');
   }
  }
  if(n!==18)continue;
  if(item.name==='boost'&&d.gray-base.measure.gray<3)reasons.add('正曝光没有抬亮中灰');
  if(item.name==='reduce'&&base.measure.gray-d.gray<3)reasons.add('负曝光没有压暗中灰');
  if(item.name==='high'){
   if(d.red<2||d.blue<2)reasons.add('高光边缘未分出相反的红蓝偏移');
   if(d.dark>Math.max(1,d.bright/10))reasons.add('仅高光模式污染暗部');
   if(d.bright<1)reasons.add('高光色散无可测变化');
  }
  if(item.name==='lens'&&d.bright<.25)reasons.add('边缘色散没有改变亮部');
 }
 return [...reasons];
}

async function run(api){
 const {plan,env,report,command,invoke,check,record,frame,flag,stable}=api;
 A.equal(report.sets.length,1);const set=report.sets[0],prefix=set.kind+'-';
 A.equal(set.kind,env.kind);
 if(plan.history==='native')return nativeControl(api);
 const raw={};report.references=[];
 for(const n of plan.history?[]:[11,17,18,24]){
  const q=await frame(prefix+'source-f'+n,n);raw[n]=q;
  A.equal(q.meta.alpha,plan.alpha?640*80:0);report.references.push(q.meta);
  A.equal(q.meta.rgba,raw[11].meta.rgba,'A/B charts must match exactly');
 }
 const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,
  rgb:0,lensCA:0,bloom:0,glow:0,blur:0,flow:0,shakeOn:0,flash:0,edgeGlow:0,wriggle:0,leak:0};
 const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
 adapter:preset.id,picture:plan.analysis?'sequence':'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
 A.equal(started.done,false);const prep=started.data;A.ok(prep.job?.id);let made;
 try{
  A.equal(prep.aId,set.left);A.equal(prep.bId,set.right);A.equal(Math.round(prep.cut*30),18);
  const job=await api.waitShot({...prep,gradientAnalysis:plan.analysis,gradientEpoch:env.epoch,gradientComp:env.ids.shot},waitShot);
  A.equal(job.written,prep.job.last-prep.job.first+1);A.equal(!!job.analysis,plan.analysis);
  A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,set.left);A.equal(job.shot.b,set.right);A.deepEqual(job.shot.window,prep.window);
  made=await command('build',{job:prep.job.id,params,preset,adapter:preset.id,rustShot:job.shot,depth:false,data:job.analysis||undefined});
 }catch(error){
  if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
  throw error;
 }
 A.ok(made.instanceUid&&made.targetId);env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
 let checksum=null;
 function verify(v) {
  A.equal(v.targetId,env.target.id);A.equal(v.instanceUid,env.target.uid);A.equal(v.mode,'bridge');
  A.equal(v.preset,preset.id);A.equal(v.state,'ready');A.equal(v.engine,'live');A.ok(v.sig&&v.active);
  A.deepEqual(v.window.map(x=>Math.round(x*30)),[12,23]);A.equal(v.adapter.type,preset.id);
  for(const k of editable)A.equal(typeof v.params[k],'number',k);
  A.ok(!Object.keys(v.params).some(k=>k.startsWith('_finish')),'internal optics recipe exposed');
  if(!checksum)checksum=retained(v.params);
  A.equal(retained(v.params),checksum,'unrelated parameters changed');
  return v;
 }
 async function read(){return verify(await command('read',{targetId:env.target.id}));}
 let state=await read();await check();report.retained=checksum;
 A.deepEqual(projection(state.params),{finishExposure:0,finishHighlights:0,finishRoll:0,master:100,rgb:0,lensCA:0});
 if(plan.history==='direct')return directControl(api,preset,read,verify,state);
 async function edit(patch){
  if(!Object.keys(patch).length)return;
  const ack=verify(await command('update',{targetId:env.target.id,expectSig:state.sig,preset,params:patch}));
  state=await read();
  for(const [k,z] of Object.entries(patch)){
   A.ok(Math.abs(z-state.params[k])<.0001&&Math.abs(z-ack.params[k])<.0001,'回读与提交不符 '+k);
  }
 }
 const midpoint=item=>item.steps.find(v=>v.frame===18).rgba;
 let reference=null;
 function expectations(rig,frames=[],prior=null){
  return {fields:projection(state.params),frames,rig,out:prior?.out||null,ids:prior?.ids||null};
 }
 async function shot(name,patch={},frames=plan.frames,prior=null){
  await edit(patch);const id=prefix+name;
  const expected=expectations(name!=='reference',frames,prior);
  const native=await invoke('finishRead',{expected});
  A.equal(native.uid,env.target.uid);A.equal(native.exists,expected.rig);
  A.equal(native.knots.length,expected.rig?frames.length:0);A.equal(native.ids.length,expected.rig?3:0);
  if(expected.rig)A.deepEqual(native.knots.map(k=>k.frame),frames);
  const item={id,name,set:set.kind,target:env.target,fields:expected.fields,retained:retained(state.params),native,steps:[]};
  for(const n of frames){
   const image=await frame(id+'-f'+n,n),src=raw[n<18?17:18];
   item.steps.push({...image.meta,raw:src.meta.sha,delta:metric.compare(src.data,image.data),measure:signals(image.data,src.data)});
  }
  item.issues=audit(item,reference,plan.alpha);for(const why of item.issues)flag(id,why);
  report.items.push(item);record(id,item);return item;
 }
 let raise,combo,full;
 for(const [name,patch] of patches(plan)){
  const item=await shot(name,patch);
  if(name==='reference')reference=item;
  if(name==='boost')raise=item;
  if(name==='mixed')combo=item;
  if(name==='full')full=item;
  if(name==='high'&&midpoint(full)===midpoint(item))flag(item.id,'仅高光与全画面色散完全相同');
  if(name!=='reduce')continue;
  for(const [op,want] of [['undo',raise],['redo',item]]){
   state=await historyStep(api,op,expectations(true,[18],item.native),want.fields,read);
   A.deepEqual(projection(state.params),want.fields);
   const x=await frame(prefix+op,18);A.equal(x.meta.rgba,midpoint(want));record(prefix+op,x.meta);
  }
 }
 const old=env.epoch;await stable();
 const doc=await invoke('reopen',{expected:expectations(true,[],combo.native)});
 A.ok(doc.epoch&&doc.epoch!==old);env.epoch=doc.epoch;
 A.equal(path.resolve(doc.file).toLowerCase(),path.resolve(api.loc.trial).toLowerCase());A.equal(doc.id,set.shot);
 await stable();await check();state=await read();
 const back=await shot('reopened',{},[18],combo.native);
 A.deepEqual(back.fields,combo.fields);A.deepEqual(back.native.ids,combo.native.ids);A.equal(midpoint(back),midpoint(combo));
 const tuned=await shot('retuned',{finishExposure:-.3},[15,18,20]);
 for(const master of plan.levels){
  const item=await shot('gain-'+master,{master},[15,18,20]);
  if(master===100)A.deepEqual(item.steps.map(v=>v.rgba),tuned.steps.map(v=>v.rgba));
 }
 state=await read();
 const removed=await command('remove',{targetId:env.target.id,expectSig:state.sig});A.ok(removed.removed);
 env.target=null;await check();A.equal((await frame(prefix+'removed',18)).meta.rgba,raw[18].meta.rgba);
}
module.exports={options,source,run,probe,signals,projection,retained,structure,audit,patches,historyStep,controlled,nativeControl,directControl};

