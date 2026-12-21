'use strict';
// Disposable 8-bit differential. Every bypass lives inside one guarded
// call; a failed restoration holds the run. No original footage is touched.
const {A,path}=require('./legacy-plan.cjs');
const base=require('./legacy-chart-finish.cjs'),metric=require('./legacy-chart-metric.cjs');
const {waitShot}=require('./legacy-chart-gradient.cjs');
const variants=['product','without-pt','one-red','one-blue','screen','add','normal-red','gray-red',
 'raw-red','no-pad','tint-only','tint-pt','tint-normal','both-normal','again'];
const intensity=['product','red','noalpha','fullgain','gain','blend','inverse','composite','calculations','normal'];
const opacityTests=[...[15,17,18,20].flatMap(n=>intensity.map(v=>'op-'+v+'-'+n)),'op-again-15'];
const edgeTests=[...[15,17,18,20].flatMap(n=>['neutral','product','notransform','preserve','self'].map(k=>'edge-'+k+'-'+n)),
 ...Array.from({length:41},(_,i)=>'edge-cc'+(i+1)+'-17'),'edge-again-15'];
function options(group){
 if(group==='finishdiag-edge')return {...base.options('finish-alpha'),group,variants:edgeTests};
 if(group==='finishdiag-opacity'||group==='finishdiag-opacity-alpha'){
  return {...base.options(group.endsWith('-alpha')?'finish-alpha':'finish-pilot'),group,variants:opacityTests};
 }
 A.ok(['finishdiag','finishdiag-alpha'].includes(group));
 return {...base.options(group.endsWith('-alpha')?'finish-alpha':'finish-pilot'),group,variants};
}
function inspect(x,g,target,m,render){
 function ok(v,msg){if(!v)throw Error(msg);}
 var T=g.DoveBridge.tools,k=g.DoveLive.comps(m),out=k.out,rig=m.finish51,params=m.params;
 var i,j,r,layers=[],props=[],data=[],mode=x.experiment,undo=[],answer,trace=x.op==='finishTrace';
 ok(x.target&&x.target.uid===m.uid&&target.id===x.target.id&&x.target.type==='gradientwipe'&&m.adapter&&m.adapter.type==='gradientwipe','wrong target');
 ok(out&&target.source&&target.source.id===out.id&&out.id===m.assets.output&&out.width===640&&out.height===360&&rig&&(rig.version===1||rig.version===2||rig.version===3)&&rig.layers.length===3,'wrong composition');
 ok(params.finishHighlights===1&&params.rgb===75&&params.lensCA===0,'unexpected colour mode');
 if(!trace)ok(!params.finishExposure&&!params.finishRoll,'non-neutral motion');
 function snapshot(l){
  var hash=2166136261,entries=[];
  function put(v,label){
   var text=String(v),s=text+'|',h;
   entries.push([label,text]);
   for(h=0;h<s.length;h++){
    hash^=s.charCodeAt(h);
    hash=(hash+(hash<<1)+(hash<<4)+(hash<<7)+(hash<<8)+(hash<<24))>>>0;
   }
  }
  function scan(n,path){
   var h,count,v;
   if(!n)return;
   put(n.matchName,path+'.m');put(n.name,path+'.n');put(n.enabled,path+'.e');
   count=n.numProperties;
   if(count){for(h=1;h<=count;h++)scan(n.property(h),path+'.'+h);return;}
   if(n.numKeys){put('keys',path+'.keys');put(n.numKeys,path+'.count');return;}
   try{
    if(n.expression){put(n.expressionEnabled,path+'.on');put(n.expression,path+'.script');return;}
    v=n.value;
    if((typeof v==='number'&&isFinite(v))||typeof v==='boolean'||v instanceof Array)put(v,path+'.v');
    else if(v&&v.vertices){put(v.vertices,path+'.vertices');put(v.inTangents,path+'.i');put(v.outTangents,path+'.o');}
   }catch(custom){}
  }
  put(l.name,'name');put(l.comment,'comment');put(l.source?l.source.id:0,'source');
  put(l.enabled,'enabled');put(l.locked,'locked');put(l.solo,'solo');put(l.motionBlur,'blur');put(l.adjustmentLayer,'adjustment');
  put(l.blendingMode,'blend');put(l.preserveTransparency,'pt');put(l.trackMatteType,'matte');put(l.guideLayer,'guide');
  put(l.startTime,'start');put(l.inPoint,'in');put(l.outPoint,'out');put(l.stretch,'stretch');put(l.parent?l.parent.id:0,'parent');
  scan(l.property('ADBE Effect Parade'),'fx');scan(l.property('ADBE Transform Group'),'tr');scan(l.property('ADBE Mask Parade'),'mask');
  return {id:l.id,index:l.index,hash:String(hash),entries:entries};
 }
 for(i=0;i<3;i++){
  r=rig.layers[i];var l=T.findLayer(out,r.id);
  ok(l&&l.source&&l.source.id===r.source&&l.comment===r.tag&&l.adjustmentLayer&&r.tag.indexOf('DOVE_FINISH51|')===0,'unknown finish layer');
  layers.push(l);props.push(l.property('ADBE Effect Parade'));
  ok(props[i].numProperties===(i===0?3:5),'unexpected effect count');
  if(trace)data.push(snapshot(l));
 }
 if(trace){
  var error=null;
  try{g.DoveFinish51.guard(m,k);}catch(err){error=String(err);}
  return {uid:m.uid,out:out.id,rig:rig,data:data,guard:error,post:T.layerNamed(out,'Dove \u00b7 \u540e\u671f').index};
 }
 var test=/^op-(product|red|noalpha|fullgain|gain|blend|inverse|composite|calculations|normal|again)-(15|17|18|20)$/.exec(mode);
 var rim=/^edge-(neutral|product|notransform|preserve|self|cc[0-9]+|again)-(15|17|18|20)$/.exec(mode);
 if(rim)ok(Number(rim[2])===x.frame&&(rig.version===2||rig.version===3),'unexpected rim request');
 else if(test)ok(Number(test[2])===x.frame&&(rig.version===2||rig.version===3),'incorrect calibration time or layer version');
 else ok(('|' + ['product','without-pt','one-red','one-blue','screen','add','normal-red','gray-red','raw-red','no-pad','tint-only','tint-pt','tint-normal','both-normal','again'].join('|')+'|').indexOf('|'+mode+'|')>=0,'bad variant');
 g.DoveFinish51.guard(m,k);
 function attr(layer,key,v){
  var old=layer[key];if(old===v)return;
  undo.push(function(){layer[key]=old;});
  layer[key]=v;
 }
 function val(p,v){
  var old=p.value;ok(!p.expression&&!p.numKeys,'unexpected animated control');
  undo.push(function(){p.setValue(old);});p.setValue(v);
 }
 function opacity(l,f,trial){
  var self=f.property(5),op=T.opacity(l),time=x.frame/30,weight=op.valueAtTime(time,false)/100;
  ok(op.expressionEnabled&&!op.expressionError&&!op.numKeys&&weight>0&&weight<=1,'bad live opacity');
  ok(self.matchName==='ADBE Set Channels'&&self.property('ADBE Set Channels-0007').value===(rig.version===2?l.index:0),'unexpected opacity source');
  if(trial==='product'||trial==='again')return;
  if(trial==='red'){if(i===2)attr(l,'enabled',false);return;}
  if(trial==='noalpha'){val(self.property('ADBE Set Channels-0007'),0);return;}
  if(trial==='normal'){attr(l,'blendingMode',BlendingMode.NORMAL);return;}
  attr(op,'expression','100;');
  ok(op.expressionEnabled&&!op.expressionError&&op.valueAtTime(time,false)===100,'test opacity did not reset');
  if(trial==='fullgain')return;
  if(trial==='gain'){
   var ex=f.property(4),ev=ex.property('ADBE Exposure2-0003'),b=ex.property('ADBE Exposure2-0004');
   val(ev,Math.log(weight)/Math.LN2);val(b,b.value*weight);return;
  }
  var name=trial==='calculations'?'ADBE Calculations':(trial==='composite'?'CC Composite':'ADBE Blend');
  ok(f.canAddProperty(name),'test mixer unavailable '+name);
  var tag=x.tag+' controlled mixer '+i,added=f.addProperty(name);
  added.name=tag;
  undo.push(function(){
   var group=l.property('ADBE Effect Parade'),z=group.property(6);
   ok(group.numProperties===6&&z.name===tag&&z.matchName===name,'refuse removal of an unverified mixer');
   z.remove();
  });
  function set(n,v){var prop=added.property(name+'-'+('0000'+n).slice(-4));ok(prop,'no control '+n);prop.setValue(v);}
  if(trial==='calculations'){set(6,l.index);set(8,1-weight);set(13,1);}
  else if(trial==='composite'){set(1,100*(1-weight));set(3,1);}
  else{set(1,l.index);set(2,1);set(3,trial==='inverse'?1-weight:weight);set(4,1);}
 }
 function edge(l,f,trial){
  var channel=f.property(5),ap=channel.property('ADBE Set Channels-0007');
  ok(channel.matchName==='ADBE Set Channels'&&ap.value===(rig.version===2?l.index:0),'unexpected source');
  if(trial==='product'||trial==='again')return;
  if(trial==='neutral'){attr(l,'enabled',false);return;}
  if(trial==='self'){val(ap,l.index);return;}
  if(trial==='notransform'){attr(f.property(2),'enabled',false);return;}
  if(trial==='preserve'){attr(l,'preserveTransparency',true);return;}
  var id=Number(trial.slice(2));
  ok(trial.indexOf('cc')===0&&id>=1&&id<=41&&x.frame===17,'unknown composite method');
  var group=l.property('ADBE Effect Parade');
  ok(group.canAddProperty('ADBE Shift Channels')&&group.canAddProperty('CC Composite'),'missing composite effect');
  function extra(match,slot){
   var tag=x.tag+' probe '+i+' '+slot,z=l.property('ADBE Effect Parade').addProperty(match);
   z.name=tag;
   undo.push(function(){
    var actual=l.property('ADBE Effect Parade'),last=actual.property(slot);
    ok(actual.numProperties===slot&&last.name===tag&&last.matchName===match,'temporary effect identity changed');
    last.remove();
   });
   return z;
  }
  // Diagnostic only. Give the native composite a known unit input,
  // then compare its reconstructed output alpha against the untouched
  // base. No such graph may be used if it loses any actual transparency.
  var reset=extra('ADBE Shift Channels',6);reset.property('ADBE Shift Channels-0001').setValue(9);
  var z=extra('CC Composite',7);
  z.property('CC Composite-0001').setValue(100);
  z.property('CC Composite-0002').setValue(id);
  z.property('CC Composite-0003').setValue(0);
  ok(z.property('CC Composite-0002').value===id,'composite mode rejected');
 }
 try{
  if(rim){
   for(i=1;i<=2;i++)edge(layers[i],props[i],rim[1]);
  }else if(test){
   for(i=1;i<=2;i++)opacity(layers[i],props[i],test[1]);
  }else if(mode!=='product'&&mode!=='again'){
   for(i=1;i<=2;i++){
    var channel=layers[i],f=props[i];
    attr(channel,'preserveTransparency',mode==='tint-pt');
    if(mode==='screen')attr(channel,'blendingMode',BlendingMode.SCREEN);
    if(mode==='add')attr(channel,'blendingMode',BlendingMode.ADD);
    if(mode.indexOf('normal')>=0||mode==='gray-red'||mode==='raw-red')attr(channel,'blendingMode',BlendingMode.NORMAL);
    if(mode==='one-blue'&&i===1)attr(channel,'enabled',false);
    if((mode.indexOf('-red')>=0||mode==='tint-normal')&&i===2)attr(channel,'enabled',false);
    if(mode==='gray-red'||mode==='raw-red'||mode.indexOf('tint-')===0)attr(f.property(5),'enabled',false);
    if(mode==='raw-red'){attr(f.property(4),'enabled',false);attr(f.property(3),'enabled',false);}
    if(mode==='no-pad')attr(f.property(1),'enabled',false);
    if(mode.indexOf('tint-')===0)val(f.property(3).property('ADBE Tint-0002'),i===1?[1,0,0,1]:[0,0,1,1]);
   }
  }
  answer=render();
 }finally{
  for(j=undo.length-1;j>=0;j--)undo[j]();
  g.DoveFinish51.guard(m,k);
 }
 return answer;
}
function source(x){
 const body=base.source(x);
 if(x.op!=='finishTrace'&&!(x.op==='frame'&&x.experiment))return body;
 if(x.op==='frame')A.ok(variants.includes(x.experiment)||opacityTests.includes(x.experiment)||edgeTests.includes(x.experiment));
 A.equal(x.target?.type,'gradientwipe');A.equal(x.target?.mode,'bridge');
 const branch="if(x.op==='frame')result=frame();";A.equal(body.split(branch).length,2);
 const call='('+inspect.toString()+')(x,g,target,m,frame)';
 return body.replace(branch,()=>"if(x.op==='"+x.op+"'){sourceGuard();result="+call+';}else '+branch);
}
function diff(a,b){
 const changes=[];
 for(let i=0;i<3;i++){
  const left=a.data[i],right=b.data[i];A.equal(left.id,right.id);
  const original=Object.fromEntries(left.entries),saved=Object.fromEntries(right.entries);
  for(const field of new Set([...Object.keys(original),...Object.keys(saved)]))
   if(original[field]!==saved[field])changes.push({layer:i,field,from:original[field],to:saved[field]});
  if(left.index!==right.index)changes.push({layer:i,field:'index',from:left.index,to:right.index});
 }
 return changes;
}

async function run(api){
 const {env,plan,report,command,invoke,check,record,frame,flag,stable}=api;
 const [set]=report.sets,preset=plan.preset;
 A.equal(set.kind,env.kind);const src=await frame('original-source',18);
 A.equal(src.meta.alpha,plan.alpha?51200:0);
 const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,
  rgb:0,lensCA:0,bloom:0,glow:0,blur:0,flow:0,shakeOn:0,flash:0,edgeGlow:0,wriggle:0,leak:0};
 const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
 adapter:preset.id,picture:'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
 A.equal(started.done,false);const prep=started.data;A.ok(prep.job?.id);let made;
 try{
  A.equal(prep.aId,set.left);A.equal(prep.bId,set.right);A.equal(Math.round(prep.cut*30),18);
  const job=await api.waitShot({...prep,gradientAnalysis:false},waitShot);
  A.equal(job.written,prep.job.last-prep.job.first+1);A.ok(!job.analysis);
  A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,set.left);A.equal(job.shot.b,set.right);A.deepEqual(job.shot.window,prep.window);
  made=await command('build',{job:prep.job.id,params,preset,adapter:preset.id,rustShot:job.shot,depth:false});
 }catch(error){
  if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
  throw error;
 }
 A.ok(made.instanceUid&&made.targetId);env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
 async function read(){
  const v=await command('read',{targetId:env.target.id});
  A.equal(v.instanceUid,env.target.uid);A.equal(v.preset,preset.id);A.equal(v.adapter.type,preset.id);
  A.ok(v.active&&v.sig);A.equal(v.engine,'live');A.equal(v.state,'ready');
  return v;
 }
 let state=await read();await check();
 async function edit(fields){
  const ack=await command('update',{targetId:env.target.id,expectSig:state.sig,preset,params:fields});
  A.equal(ack.instanceUid,env.target.uid);state=await read();
  for(const [k,v] of Object.entries(fields))A.equal(state.params[k],v);
 }
 await edit({rgb:75});
 const full=await frame('full-dispersion',18);
 report.original=src.meta;report.full=full.meta;
 await edit({finishHighlights:1});await check();
 const neutrals={};
 for(const mode of plan.variants){
  env.experiment=mode;
  const n=/^(op|edge)-/.test(mode)?Number(mode.split('-').at(-1)):18;
  const f=await frame('trial-'+mode,n);delete env.experiment;
  const item={mode,meta:f.meta,delta:metric.compare(src.data,f.data),signal:base.signals(f.data,src.data)};
  if(mode.startsWith('edge-')){
   if(mode.startsWith('edge-neutral-'))neutrals[n]=f.data;
   item.relative=metric.compare(neutrals[n],f.data);
   if(item.relative.alpha)flag(mode,'相对无光效时透明度变化');
   if(!item.relative.changed&&!mode.startsWith('edge-neutral-'))flag(mode,'相对无光效时 RGB 像素未变');
  }else{
   if(item.delta.alpha)flag(mode,'输出透明度改变');
   if(!item.delta.changed)flag(mode,'RGB 像素未变');
  }
  report.items.push(item);record('result-'+mode,item);
 }
 A.equal(report.items[plan.group==='finishdiag-edge'?1:0].meta.rgba,report.items.at(-1).meta.rgba);
 await edit({finishExposure:.7,finishRoll:-11.5});await check();
 const before=await invoke('finishTrace');
 A.equal(before.guard,null);A.equal(before.uid,env.target.uid);A.equal(before.rig.out,before.out);
 const expected={rig:true,fields:base.projection(state.params),frames:[],ids:before.rig.layers.map(k=>k.id),out:before.out};
 await stable();const doc=await invoke('reopen',{expected});
 A.ok(doc.epoch&&doc.epoch!==env.epoch);env.epoch=doc.epoch;
 A.equal(path.resolve(doc.file).toLowerCase(),path.resolve(api.loc.trial).toLowerCase());A.equal(doc.id,set.shot);
 await stable();await check();
 const restored=await read();A.deepEqual(base.projection(restored.params),expected.fields);
 const after=await invoke('finishTrace');
 A.equal(after.uid,before.uid);A.equal(after.out,before.out);
 report.guard=after.guard;report.changes=diff(before,after);
 report.traces=[before,after].map(v=>({guard:v.guard,post:v.post,rig:v.rig,actual:v.data.map(i=>i.hash)}));
 if(after.guard)flag('reload',after.guard);
 record('signature-diff',{changes:report.changes,traces:report.traces});
 // Do not touch or remove a suspect graph. The enclosing transaction
 // closes just this disposable document and returns to the 47-layer copy.
}
module.exports={options,source,run,diff,inspect};

