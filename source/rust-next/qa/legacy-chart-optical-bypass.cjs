'use strict';
// Diagnostic only. Native effects are added to a disposable calibration
// layer, then removed in the same request. No product branch is replaced.
const {A,fs,path,child}=require('./legacy-plan.cjs');
const {randomUUID}=require('node:crypto');
const bpc=require('./legacy-bpc-host.cjs'),B=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
A.equal(typeof stableFile,'function');
function options(group){
 A.ok(['optics-bypass','optics-bypass-pilot'].includes(group));
 const pilot=group.endsWith('-pilot');
 return {group,depths:pilot?[32]:[32,16],frames:[18],
  choices:['product','bare','box0','box1','box1-v','r1','r1-v','r2','r2-v','r3','r3-v',
   ...pilot?[]:['box1-low','box1-mid','box1-wide','box1-small'],'restored'],
  modes:['opaque','edge','half','clear']};
}
function candidate(x,l,m,frame,sample){
 function ok(y,t){if(!y)throw Error(t);}
 var choice=x.choice,vertical=/-v$/.test(choice),method=choice.match(/^r([123])(?:-v)?$/);
 var radius=17.28,pad=97,repeat=choice.indexOf('box1')===0?1:0;
 if(choice==='box1-low')radius=2.88;
 if(choice==='box1-mid')radius=5.76;
 if(choice==='box1-small')radius=1.728;
 if(choice==='box1-wide')radius=22.0;
 var list=l.property('ADBE Effect Parade'),origin=String(l.comment),size=list.numProperties,prefix=x.tag+' probe ',i,f,v;
 var enabled=[],added=[],answer,temporary=choice!=='product'&&choice!=='restored';
 ok(l&&x.target&&x.target.type==='blur'&&l.id===x.target.id&&l.adjustmentLayer&&l.enabled&&
   m&&m.type==='blur'&&m.uid===x.target.uid&&size===2&&m.opticsRevision===3,'wrong private blur instance');
 ok(x.beforeBits===32||x.beforeBits===16,'only deep trial');
 ok(x.frame===18&&/^(opaque|half|clear|edge)$/.test(x.mode)&&/^(png|float)$/.test(x.query),'invalid sample');
 ok(/^(product|restored|bare|box0|box1(-v|-low|-mid|-small|-wide)?|r[123](-v)?)$/.test(choice),'unsupported candidate');
 ok(list.property(1).matchName==='CC RepeTile'&&list.property(2).matchName==='ADBE Box Blur2','wrong installed recipe');
 for(i=1;i<=size;i++){
  f=list.property(i);ok(f.enabled&&f.name.indexOf(prefix)!==0,'unexpected native state');enabled.push(!!f.enabled);
 }
 function effect(name,args){
  ok(list.canAddProperty(name),'missing '+name);
  var fx=list.addProperty(name),a=[],j,s,control;
  fx.name=prefix+name;
  for(j=0;j<args.length;j++){
   s=String(j+1);while(s.length<4)s='0'+s;
   control=fx.property(name+'-'+s)||fx.property(j+1);
   ok(control&&!control.numKeys&&(!control.canSetExpression||!control.expression),'expected static control');
   control.setValue(args[j]);a.push(control.value);
   ok(Math.abs(a[j]-args[j])<.0001,'native value differed');
  }
  added.push([fx.matchName,a]);
 }
 try{
  if(temporary){
   for(i=1;i<=size;i++)list.property(i).enabled=false;
   if(method)effect('CC RepeTile',[pad,pad,pad,pad,Number(method[1])]);
   if(choice!=='bare')effect('ADBE Box Blur2',[radius,3,vertical?3:1,repeat]);
  }
  answer=x.query==='float'?sample():frame();
 }finally{
  for(i=list.numProperties;i>size;i--){
   f=list.property(i);if(f.name.indexOf(prefix)===0)f.remove();
  }
  for(i=1;i<=size;i++){
   f=list.property(i);if(!!f.enabled!==enabled[i-1])f.enabled=enabled[i-1];ok(!!f.enabled===enabled[i-1],'effects not restored');
  }
  ok(size===list.numProperties&&String(l.comment)===origin,'native trial not restored');
 }
 return {result:answer,restored:true,choice:choice,added:added};
}
function source(x){
 const text=bpc.source(x),anchor="if(x.op==='frame')result=frame();";A.equal(text.split(anchor).length,2);
 if(x.op!=='candidate')return text;
 return text.replace(anchor,()=>"if(x.op==='candidate')result=("+candidate.toString()+")(x,target,m,frame,sample);else "+anchor);
}
const rounded=x=>+x.toFixed(8);
function geometry(raw,pic,key,mode){
 A.equal(pic.width,384);A.equal(pic.height,192);A.equal(pic.depth,raw.depth);
 const top=pic.depth===16?65535:255,c=(im,x,y,k=0)=>im.channels===3&&k===3?1:im.data[(y*384+x)*im.channels+k]/top;
 let atStart=0,atEnd=0,edgeAlpha=0,edgeN=0,tops=0,worst=0,verticalRgb=0;
 const threshold=1.0001/top;
 const row=y=>{
  const a=[];for(const x of [0,18,48,95,144,240,336,381])a.push(rounded(c(pic,x,y)));
  return a;
 };
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  const alpha=c(pic,x,y,3),base=c(raw,x,y,3);
  if(x<12||x>=372){
   edgeAlpha+=alpha;edgeN++;
   if(base<=threshold&&alpha>.1){if(x<12)atStart++;else atEnd++;}
  }
  if(mode==='opaque'){
   let err=0;
   for(let k=0;k<3;k++)err+=Math.abs(c(raw,x,y,k)-c(pic,x,y,k));
   if(y<8||y>=184)tops+=err/3;
   if(x<12&&y>=64&&y<128)worst=Math.max(worst,c(pic,x,y,0));
   if(err>3*threshold)verticalRgb++;
  }
 }
 return {meanOuter:rounded(edgeAlpha/edgeN),unexpectedLeft:atStart,unexpectedRight:atEnd,
  topDeviation:rounded(tops/(16*384)),maxLeftRed:rounded(worst),deltaPixels:verticalRgb,
  top:row(0),middle:row(96),bottom:row(191),vertical:key.endsWith('-v')||key==='s2'};
}
async function run(api){
 const {env,report,plan,loc,invoke,command,record,check,delay,flag}=api;
 const points=[240,336],frame=18;
 async function query(options){
  if(!env.target)return invoke(options.query==='float'?'sample':'frame',options);
  const v=await invoke('candidate',options);A.ok(v.restored&&v.choice===options.choice);
  return {...v.result,added:v.added};
 }
 async function float(choice){
  if(env.beforeBits!==32)return;
  const stamp=randomUUID().replace(/-/g,'').slice(0,12);
  const q=await query({query:'float',mode:'opaque',frame,choice,stamp,points});
  A.equal(q.epoch,env.epoch);A.deepEqual(q.target,env.target);
  const d=B.parseFloatPoints(q,stamp,points);A.ok(d.valid,d.error);return d.spots;
 }
 async function photo(choice,mode){
  const output=child(loc.proof,'b'+env.beforeBits+'-'+choice+'-'+mode+'.png');A.ok(!fs.existsSync(output));
  const q=await query({query:'png',frame,choice,mode,output});
  A.equal(path.resolve(q.output).toLowerCase(),output.toLowerCase());A.equal(q.epoch,env.epoch);A.deepEqual(q.target,env.target);
  A.equal(q.mode,mode);A.equal(q.frame,frame);A.equal(q.bpc,env.beforeBits);A.equal(q.comp,env.ids.shot);
  const img=await stableFile(output,delay);img.summary.bytesAtReply=q.bytes;report.frames++;
  return {...img,settings:q.added||[]};
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){const v=await invoke('depth',{bits});A.equal(v.epoch,env.epoch);A.equal(v.bpc,bits);env.beforeBits=bits;}
  await check();
  const raw={},refs={},product={},before=await float('raw');
  if(before)A.ok(Math.abs(before.high[0]-3)<.005&&Math.abs(before.negative[0]+.25)<.005);
  for(const mode of plan.modes){
   const r=await photo('raw',mode);B.baseline(mode,frame,r.summary,bits);raw[mode]=r.image;refs[mode]=r.summary;
  }
  record('b'+bits+'-raw',{refs,before});
  const type='blur',amount=60,first=await command('stack',{atCti:true,fx:type,scope:'full',frames:12,
   params:{amount,peak:50,sustain:0},expect:{projectKey:env.epoch,time:frame/30}});
  A.ok(first.instanceUid&&first.targetId&&first.fx===type);
  env.target={type,id:first.targetId,uid:first.instanceUid,amount,first:12,last:23};
  const id=first.targetId,changes={response50:1,blur50:300,intensity50:200,style50:0};
  const result=await command('update',{targetId:id,expectSig:first.sig,params:changes});
  const state=await command('read',{targetId:id});A.equal(state.sig,result.sig);A.equal(state.instanceUid,first.instanceUid);
  for(const k of Object.keys(changes))A.equal(state.params[k],changes[k]);
  const item={type,bits,target:env.target,edits:[{params:changes,before:first.sig,after:result.sig}],frames:[],floats:[],issues:[]};
  for(const key of plan.choices){
   const f=await float(key);if(f)item.floats.push({key,values:f});
   for(const mode of plan.modes){
    const q=await photo(key,mode),d=B.compare(raw[mode],q.image),issues=[];
    if(key==='product')product[mode]=q.image;
    if(key==='restored'||key==='r2'){
     const v=B.compare(product[mode],q.image);
     if(v.different||v.rgbMAE8)issues.push(key==='restored'?'原调节状态未还原':'原滤镜与同参数旁路不一致');
    }
    if(key==='bare'&&(d.different||d.rgbMAE8))issues.push('停用两项后仍改变底图');
    for(const v of issues){item.issues.push([key,mode,v]);flag(bits+'/'+key,v);}
    item.frames.push({...q.summary,key,mode,frame,raw:refs[mode].sha,delta:d,settings:q.settings,
     shape:geometry(raw[mode],q.image,key,mode),issues});
   }
   const r=await command('read',{targetId:id});A.equal(r.sig,state.sig);A.equal(r.instanceUid,first.instanceUid);
  }
  await check();const removed=await command('remove',{targetId:id,expectSig:state.sig});A.ok(removed.removed);
  env.target=null;await check();record('b'+bits+'-blur',item);report.items.push(item);
  console.log('optics-bypass',bits,item.frames.length,'png',item.issues.length,'fixture flags');
 }
}
module.exports={options,source,run,candidate,geometry};
