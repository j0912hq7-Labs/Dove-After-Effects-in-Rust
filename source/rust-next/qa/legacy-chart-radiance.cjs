'use strict';
// Private calibration-only trials. No profile, project or effect is modified
// outside the identified disposable chart. Every temporary native effect is
// removed and every bypass restored within its own request.
const {A,child}=require('./legacy-plan.cjs'),{randomUUID}=require('node:crypto');
const native=require('./legacy-bpc-host.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
A.equal(typeof stableFile,'function','缺少离线 PNG 完整性检查，未连接宿主');
function options(group){
 A.ok(['radiance','radiance-pilot','radiance-lens'].includes(group));
 if(group==='radiance-lens')return {group,depths:[32,16,8],geometry:['tile','tile-gaussian','tile-gaussian0','repeat-gaussian','repeat-gaussian0','repeat-gaussian150','repeat-box','repeat-box0','repeat-motion','repeat-push','repeat-up','repeat-turb8','repeat-turb8neg'],echo:[],echoCards:[],lens:true};
 const pilot=group==='radiance-pilot';
 return {group,depths:pilot?[32,8]:[32,16,8],geometry:pilot?
  ['tile','repeat2','turb8','repeat-turb8','repeat-blur']:
  ['tile','repeat1','repeat2','repeat3','turb1','turb7','turb8','turb9','turb10','turb11','repeat-turb8','repeat-blur','repeat-gaussian','repeat-offset'],
  echo:pilot?['full','bypass','norm','slack','max','gain']:['full','bypass','norm','slack','small','max','front','back','gain','simple','scaled-gain'],
  echoCards:pilot?['interlace_comb']:['interlace_comb','vhs_tape_drop']};
}
function candidate(x,layer,sample,frame){
 function ok(v,error){if(!v)throw Error(error);}
 function near(a,b){return Math.abs(a-b)<0.00001;}
 ok(layer&&layer.id===x.target.id&&layer.adjustmentLayer&&layer.enabled,'expected private generated adjustment');
 var list=layer.property('ADBE Effect Parade'),size=list.numProperties,flags=[],stack=[],echo=0,i,fx,key=x.caseName;
 var tag=String.fromCharCode(24503,33433,32,183,32,30011,38754,32,183,32);
 var prev=[],mixCode='',base=0,inside=0,gain=0,sc=0,modified=false,activeMix=false,eidx=0;
 var mode=7,now,cap,answers,scale;
 function get(n){
  var f=list.property(n);ok(f&&f.name===stack[n-1][0]&&f.matchName===stack[n-1][1],'unrecognized effect slot');
  return f;
 }
 function mix(f){return f.property('ADBE Effect Built In Params').property('ADBE Effect Mask Opacity');}
 function set(f,n,v){
  var s=String(n);while(s.length<4)s='0'+s;
  var prop=f.property(f.matchName+'-'+s)||f.property(n);
  ok(prop&&(!prop.canSetExpression||!prop.expression)&&!prop.numKeys,'not a static native control');prop.setValue(v);
 }
 function add(name){
  ok(list.canAddProperty(name),'missing native effect '+name);
  var f=list.addProperty(name);f.name=x.tag+' candidate '+name;return f;
 }
 function geometry(k){
  var q,r;
  if(k.indexOf('tile')===0){q=add('ADBE Tile');set(q,4,160);set(q,5,160);set(q,6,1);}
  if(k.indexOf('repeat')===0){
   q=add('CC RepeTile');r=k.match(/^repeat([123])$/);r=r?Number(r[1]):2;
   var side=k==='repeat-gaussian150'?240:64,pad=k==='repeat-gaussian150'?240:42;
   set(q,1,side);set(q,2,side);set(q,3,pad);set(q,4,pad);set(q,5,r);
  }
  if(k.indexOf('turb')>=0){
   q=add('ADBE Turbulent Displace');r=k.match(/turb(\d+)(neg)?$/);ok(r,'mode');
   set(q,1,Number(r[1]));set(q,2,r[2]?-24:24);set(q,3,12);set(q,5,1.0);set(q,6,137);set(q,12,3);
  }
  if(k==='repeat-blur'){q=add('ADBE Motion Blur');set(q,1,90);set(q,2,55);}
  if(k.indexOf('gaussian')>=0){q=add('ADBE Gaussian Blur 2');set(q,1,k==='repeat-gaussian150'?150:36);set(q,2,1);set(q,3,/gaussian$/.test(k)?1:0);}
  if(k.indexOf('box')>=0){q=add('ADBE Box Blur2');set(q,1,9);set(q,2,3);set(q,3,1);set(q,4,k==='repeat-box'?1:0);}
  if(k==='repeat-motion'){q=add('ADBE Motion Blur');set(q,1,90);set(q,2,32);q=add('ADBE Motion Blur');set(q,1,0);set(q,2,32);}
  if(k==='repeat-push'||k==='repeat-up'){q=add('ADBE Geometry2');set(q,1,[192,96]);set(q,2,k==='repeat-push'?[231,96]:[192,59]);set(q,9,0);set(q,10,0);}
  if(k==='repeat-offset'){q=add('ADBE Offset');set(q,1,[237,96]);set(q,2,0);}
 }
 function trialEcho(k){
  var q=get(echo),prop=mix(q),d=q.property('ADBE Echo-0004').value;
  ok(q.property('ADBE Echo-0002').value===2&&near(d,.46),'unexpected Echo recipe');
  ok(q.property('ADBE Echo-0003').value===1&&q.property('ADBE Echo-0005').value===7,'unexpected Echo intensity/operator');
  if(k==='full')return;
  if(k==='bypass'){q.enabled=false;return;}
  prev=[1,7];base=prop.valueAtTime(18/30,false)/100;
  ok(base>0&&base<=1&&!!prop.expression,'expected live Echo mix');
  mixCode=prop.expression;sc=1/(1+d+d*d);inside=base;gain=1;
  if(k==='slack'||k==='gain')sc=x.beforeBits===8 ? 0.6005 : sc+0.00004;
  if(k==='small')sc=x.beforeBits===8 ? 0.602 : sc+0.00008;
  if(k==='max'||k==='back'||k==='front'){
   sc=1;mode=k==='max'?2:(k==='back'?5:6);
  }
  if(k==='scaled-gain'||k==='simple')sc=x.beforeBits===8 ? 0.602 : sc+0.00008;
  if(k==='gain'||k==='scaled-gain'||k==='simple'){
   gain=1-base+base/sc;
   if(k!=='simple')inside=base/(sc*gain);
  }
  modified=true;set(q,3,sc);set(q,5,mode);
  if(inside!==base){activeMix=true;prop.expression=String(inside*100)+';';ok(!prop.expressionError,'mix expression');}
  if(gain!==1){
   var adjust=add('ADBE Exposure2');
   set(adjust,1,1);set(adjust,22,1);set(adjust,3,Math.log(gain)/Math.LN2);set(adjust,4,0);
   adjust.moveTo(echo+1);eidx=echo+1;
  }
 }
 for(i=1;i<=size;i++){
  fx=list.property(i);stack.push([fx.name,fx.matchName]);flags.push(!!fx.enabled);
  if(fx.name.indexOf(tag)===0){
   ok(fx.enabled,'unexpected disabled native effect');
   if(fx.matchName==='ADBE Echo'){ok(!echo,'duplicate Echo');echo=i;}
  }
 }
 ok(size>0&&size<100,'unexpected effect count');
 ok(x.query==='png'||x.query==='float','wrong probe request');
 ok(x.mode==='opaque'||x.mode==='half','wrong mask');
 var isGeometry=x.target.type==='gl-signal-drop';
 if(isGeometry)ok(/^(tile(-gaussian0?)?|repeat[123]|turb(1|7|8|9|10|11)|repeat-(turb8(neg)?|blur|gaussian(0|150)?|offset|box0?|motion|push|up))$/.test(key),'geometry choice');
 else ok(echo&&/^(full|bypass|norm|slack|small|max|front|back|gain|simple|scaled-gain)$/.test(key),'echo choice');
 try{
  if(isGeometry){
   for(i=1;i<=size;i++){fx=get(i);if(fx.name.indexOf(tag)===0)fx.enabled=false;}
   geometry(key);
  }else trialEcho(key);
  answers=x.query==='float'?sample():frame();
 }finally{
  for(i=list.numProperties;i>=1;i--){
   fx=list.property(i);if(fx.name.indexOf(x.tag+' candidate ')===0)fx.remove();
  }
  ok(list.numProperties===size,'temporary effect not removed');
  if(modified){
   fx=get(echo);set(fx,3,prev[0]);set(fx,5,prev[1]);
   if(activeMix){mix(fx).expression=mixCode;ok(!mix(fx).expressionError,'mix not restored');}
  }
  for(i=1;i<=size;i++){
   fx=get(i);if(!!fx.enabled!==flags[i-1])fx.enabled=flags[i-1];
   ok(!!fx.enabled===flags[i-1],'bypass not restored');
  }
 }
 return {result:answers,caseName:key,restored:true,settings:{initial:base,echo:inside,scale:sc,operator:mode,gain:gain}};
}
function source(x){
 const text=native.source(x),anchor="if(x.op==='frame')result=frame();";
 A.equal(text.split(anchor).length,2);
 if(x.op!=='candidate')return text;
 return text.replace(anchor,()=>"if(x.op==='candidate')result=("+candidate.toString()+")(x,target,sample,frame);else "+anchor);
}
const round=x=>+x.toFixed(6);
function pulse(image){
 // The isolated source has an x=95 white pulse over dark/grey vertical
 // fields and a separate x=382 coloured edge. Follow each row independently.
 const center=[],width=[],brightness=[],s=image.channels,max=image.depth===16?65535:255;
 let lowAlpha=1,nonzero=0;
 for(let y=0;y<image.height;y++){
  let sum=0,w=0,left=image.width,right=0,bright=0;
  for(let x=0;x<image.width;x++){
   const idx=(y*image.width+x)*s;
   if(s===4){lowAlpha=Math.min(lowAlpha,image.data[idx+3]/max);nonzero+=+(image.data[idx+3]!==max);}
   if(x<38||x>=151)continue;
   const a=image.data[idx]/max;bright=Math.max(bright,a);
   const v=Math.max(0,a-(image.depth===16?.067:.67));
   if(v){left=Math.min(left,x);right=Math.max(right,x);sum+=x*v;w+=v;}
  }
  if(w){center.push(sum/w);width.push(right-left+1);}brightness.push(bright);
 }
 const mean=a=>a.reduce((s,x)=>s+x,0)/Math.max(a.length,1),avg=mean(center);
 return {rows:center.length,mean:round(avg),range:center.length?round(Math.max(...center)-Math.min(...center)):0,
  sd:round(Math.sqrt(mean(center.map(z=>(z-avg)**2)))),width:round(mean(width)),bright:round(mean(brightness)),minimumAlpha:round(lowAlpha),nonOpaque:nonzero};
}
async function run(api){
 const {env,plan,report,loc,invoke,command,check,record,delay,flag}=api;
 const F=18,points=[240,336];
 async function floats(caseName){
  const stamp=randomUUID().replace(/-/g,'').slice(0,12);
  const q=await invoke(caseName?'candidate':'sample',{query:'float',mode:'opaque',stamp,frame:F,points,caseName});
  if(caseName)A.ok(q.restored&&q.caseName===caseName);
  const r=caseName?q.result:q;A.equal(r.epoch,env.epoch);A.deepEqual(r.target,env.target);
  const a=pixelCheck(r,stamp);return a;
 }
 function pixelCheck(r,stamp){
  const q=metric.parseFloatPoints(r,stamp,points);A.ok(q.valid,q.error);return q.spots;
 }
 async function capture(type,mode,caseName,phase=''){
  const key='b'+env.beforeBits+'-'+type+'-'+(caseName||'raw')+phase+'-'+mode;
  const output=child(loc.proof,key+'.png');A.ok(!require('node:fs').existsSync(output));
  const reply=await invoke(caseName?'candidate':'frame',{query:'png',mode,frame:F,output,caseName});
  if(caseName)A.ok(reply.restored&&reply.caseName===caseName);
  const v=caseName?reply.result:reply;A.equal(v.epoch,env.epoch);A.equal(v.bpc,env.beforeBits);A.deepEqual(v.target,env.target);
  A.equal(v.output.toLowerCase(),output.toLowerCase());
  const pic=await stableFile(output,delay);report.frames++;
  return {...pic,settings:reply.settings,bytesAtReply:v.bytes};
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const ack=await invoke('depth',{bits});A.equal(ack.epoch,env.epoch);A.equal(ack.bpc,bits);env.beforeBits=bits;
  }
  await check();
  const raw={opaque:await capture('source','opaque'),half:await capture('source','half')};
  const baseline=bits===32?await floats():null;
  if(baseline)A.ok(Math.abs(baseline.high[0]-3)<.005&&Math.abs(baseline.negative[0]+.25)<.005);
  record('b'+bits+'-raw',{opaque:raw.opaque.summary,half:raw.half.summary,baseline});
  const cards=bits===32||plan.lens?['gl-signal-drop',...plan.echoCards]:plan.echoCards;
  for(const type of cards){
   const isGeom=type==='gl-signal-drop',amount=isGeom?100:80;
   const r=await command('stack',{fx:type,atCti:true,scope:'full',frames:12,params:{amount,peak:50,sustain:0},
    expect:{projectKey:env.epoch,time:F/30}});
   A.ok(r.instanceUid&&r.targetId&&r.fx===type);env.target={type,id:r.targetId,uid:r.instanceUid,amount,first:12,last:23};
   const before=await check(),item={type,bits,target:env.target,params:before.params,backend:before.backend,cases:[]};
   const tests=isGeom?plan.geometry:plan.echo.concat(['restored']),ref={};
   for(const key of tests){
    const last=key==='restored',caseName=last?'full':key;
    const row={key};
    if(bits===32)row.float=await floats(caseName);
    for(const mode of ['opaque','half']){
     const q=await capture(type,mode,caseName,last?'-restored':'');
     if(!ref[mode])ref[mode]=q;
     const delta=metric.compare(raw[mode].image,q.image),vsFirst=metric.compare(ref[mode].image,q.image);
     row[mode]={...q.summary,bytesAtReply:q.bytesAtReply,delta,vsFirst,pulse:mode==='opaque'?pulse(q.image):null};
     row.settings=q.settings;
     if(last&&(vsFirst.different||vsFirst.rgbMAE8))flag(type,'临时原生链还原后图像不一致 '+bits+' '+mode);
    }
    item.cases.push(row);
   }
   const after=await check();A.deepEqual(after.params,before.params);
   const active=await command('read',{targetId:env.target.id});A.equal(active.instanceUid,env.target.uid);
   const removed=await command('remove',{targetId:env.target.id,expectSig:active.sig});A.ok(removed.removed);
   env.target=null;await check();record('b'+bits+'-'+type,item);report.items.push(item);
   console.log('radiance',bits,type,item.cases.length,'cases');
  }
 }
}
module.exports={run,source,options,candidate,pulse};

