'use strict';
const {A,fs,path,child}=require('./legacy-plan.cjs');
const {randomUUID}=require('node:crypto');
const B=require('./legacy-bpc-metric.cjs'),native=require('./legacy-bpc-host.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
const {geometry}=require('./legacy-chart-optical-bypass.cjs');
A.equal(typeof stableFile,'function');
const sampleSet=['gl-signal-drop','interlace_comb','motion_datamosh','chroma_feedback','ov-soft-focus','ov-slice-band','glow','slices'];
function options(group){
 A.ok(/^faultline(?:-pilot|-deep|-glow|-roll|-probe|-native|-hdr|-bands)?$/.test(group));
 const list=B.options('32','all').cards,glow=['chroma_feedback','ov-soft-focus','glow'];
 const sampled=group==='faultline-pilot',roll=group==='faultline-roll',lights=group==='faultline-glow';
 const types=group==='faultline-bands'?['ov-slice-band']:
 group==='faultline-hdr'?['gl-signal-drop','ov-slice-band','motion_datamosh','signal_loss_static']:
 group==='faultline-native'?['gl-signal-drop','ov-slice-band','signal_loss_static','chroma_feedback','ov-soft-focus']:
 group==='faultline-probe'?['gl-signal-drop','jpeg_dct_melt','gl-cyber-tear','pixel_sort_drip','motion_datamosh',
  'signal_loss_static','ov-slice-band','chroma_feedback','ov-soft-focus','glow']:sampled?sampleSet:lights?glow:roll?['signal_loss_static']:
  list.filter(c=>!c.type.startsWith('ov-')||['ov-slice-band','ov-soft-focus'].includes(c.type))
  .filter(c=>!['flash','leak','blur'].includes(c.type)).map(c=>c.type);
 return {group,depths:group==='faultline-bands'?[32,16]:roll?[8]:sampled||group==='faultline-deep'?[32]:lights?[32,16,8]:[32,8],
  cards:types.map(t=>list.find(v=>v.type===t)),frames:[17,18,19],modes:['opaque','edge','half','clear']};
}
function trial(x,l,render,sample){
 function ok(y,t){if(!y)throw Error(t);}
 var list=l.property('ADBE Effect Parade'),size=list.numProperties,files=[],i,e,look=x.choice||'observe',toDisable=0;
 var tile=0,glow=0,offset=0,box=0,prior=String(l.comment),settings=[],resp=null;
 var prefix=String.fromCharCode(24503,33433,32,183,32,30011,38754,32,183,32);
 ok(x.target&&x.target.id===l.id&&l.adjustmentLayer&&l.enabled&&size>=1&&size<120,'not a private effect layer');
 ok(/^(observe|png|float)$/.test(x.query),'unsupported trial');
 for(i=1;i<=size;i++){
  e=list.property(i);ok(e.enabled,'disabled input');
  if(e.name.indexOf(prefix)!==0&&x.target.type!=='glow'&&x.target.type!=='slices')continue;
  files.push([i,e.matchName,e.name]);
  if(e.matchName==='CC RepeTile'||e.matchName==='ADBE Tile')tile=i;
  if(e.matchName==='ADBE Glo2')glow=i;
  if(e.matchName==='ADBE Offset')offset=i;
  if(e.matchName==='ADBE Box Blur2')box=i;
 }
 var result={layers:files,glow:glow,tile:tile,offset:offset,box:box,choice:look,
   originalOpacity:l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime((x.frame||18)/30,false),restored:false};
 if(x.query==='observe'){
  if(x.bandInfo){
   ok(x.target.type==='ov-slice-band'&&offset>0&&box>offset,'expected native offset and horizontal trail');
   var binding=list.property(offset).property('ADBE Effect Built In Params').property('ADBE Effect Mask Parade');
   ok(binding&&binding.numProperties===1,'expected a single band reference');
   var index=binding.property(1).property('ADBE Effect Path Stream Ref').value;
   var all=l.property('ADBE Mask Parade');ok(index>0&&index<=all.numProperties,'band mask outside layer');
   var bandMask=all.property(index),outline=bandMask.property('ADBE Mask Shape'),clock=x.frame/30;
   var curved=outline.valueAtTime(clock,false),trail=list.property(box);
   ok(bandMask.maskMode===MaskMode.ADD&&curved.closed&&outline.expressionEnabled&&!outline.expressionError,'band expression failed');
   result.bands={index:index,path:curved.vertices,mode:String(bandMask.maskMode),center:list.property(offset).property('ADBE Offset-0001').valueAtTime(clock,false),
    axis:trail.property('ADBE Box Blur2-0003').value,repeat:trail.property('ADBE Box Blur2-0004').value,
    radius:trail.property('ADBE Box Blur2-0001').valueAtTime(clock,false)};
  }
  if(x.inventory){
   result.known=[];
   var available=app.effects;
   if(available)for(i=0;i<available.length;i++){
    var info=available[i];
    if(/(HDR|compand|mosaic|pixelate|tile|offset|wrap)/i.test(info.matchName))result.known.push([info.matchName,info.displayName,info.version]);
   }
  }
  if(x.survey){
   ok(x.target.type==='gl-signal-drop'&&x.beforeBits===32,'invalid range survey');
   result.codec=[];
   if(list.canAddProperty('ADBE Compander')){
    var name=x.tag+' HDR range';
    try{
     var candidate=list.addProperty('ADBE Compander');candidate.name=name;
     for(i=1;i<=candidate.numProperties;i++){
      var entry=candidate.property(i);
      if(entry.propertyType===PropertyType.PROPERTY&&entry.propertyValueType===PropertyValueType.OneD){
       result.codec.push({key:entry.matchName,label:entry.name,value:entry.value,
        min:entry.hasMin?entry.minValue:null,max:entry.hasMax?entry.maxValue:null});
      }
     }
    }finally{
     if(list.numProperties>size){
      e=list.property(list.numProperties);
      ok(size+1===list.numProperties&&e.name===name&&e.matchName==='ADBE Compander','unknown survey effect');
      e.remove();
     }
     ok(size===list.numProperties&&String(l.comment)===prior,'survey restore');
    }
   }
  }
  result.restored=true;return result;
 }
 ok(x.expected&&x.expected.length===files.length&&files.length>0,'effect count changed');
 for(i=0;i<files.length;i++)ok(files[i][0]===x.expected[i][0]&&files[i][1]===x.expected[i][1]&&files[i][2]===x.expected[i][2],'effect identity changed');
 ok(x.frame>=12&&x.frame<=23&&Math.round(x.frame)===x.frame&&/^(opaque|edge|half|clear)$/.test(x.mode),'wrong frame');
 var narrow=/^(plain-frame-(4|8|16|32)|taller-(182|200|240)|isolate-(pass|shift|inset)-(wide|codec[014]))$/.test(look);
 ok(narrow||/^(full|off|tile-only|plain|plain-box|no-glow|compose-[13]|plain-no-[1-9][0-9]?|no-[1-9][0-9]?|wrap-[hv]-(4|9|10|11)|box-[23]|plain-soft|plain-protect|plain-light|plain-protect-light|empty-[14]|isolate-(pass|block|inset|shift)(-range)?|rounded(-bare)?|plain-pin-(1[0-7]|[1-9])|tiled-light)$/.test(look),'unknown candidate');
 if(/no-[0-9]+$/.test(look))toDisable=Number(look.split('no-')[1]);
 function set(idx,k,v){
  var q=list.property(idx),p=q.property(q.matchName+'-'+('0000'+k).slice(-4));
  ok(p&&!p.numKeys&&(!p.canSetExpression||!p.expression),'property is animated');
  settings.push([idx,k,p.value,v]);
  p.setValue(v);ok(p.value===v,'setting refused');
 }
 var bare=(look==='plain'||look==='no-glow'||look.indexOf('compose-')===0||look.indexOf('plain-')===0),hit=false;
 var isolated=/^(wrap-|box-|isolate-|empty-)/.test(look),scratch=x.tag+' isolated ',saved=!!l.preserveTransparency,preserve=/protect/.test(look);
 var useMask=look.indexOf('isolate-inset')===0,testing=/^plain-pin-/.test(look),priorCode=null,taggedMask=false;
 var framed=look.indexOf('plain-frame-')===0,masked=0,restrictIdx=0;
 if(framed){
  var band=x.target.type==='ov-slice-band';
  ok(band||x.target.type==='motion_datamosh','not a trail or slice');
  for(i=0;i<files.length;i++)if(files[i][1]===(band?'ADBE Turbulent Displace':'ADBE Motion Blur'))restrictIdx=files[i][0];
  ok(restrictIdx>0,'missing masked effect');
 }
 var masks=useMask||framed?l.property('ADBE Mask Parade'):null;
 if(useMask)ok(masks&&masks.numProperties===0,'expected an unmasked plate');
 if(look==='rounded-bare')bare=true;
 function add(key){
  ok(isolated&&x.target.type==='gl-signal-drop'&&list.canAddProperty(key),'not an isolated trial');
  var added=list.addProperty(key);added.name=scratch+key;return added;
 }
 function temp(f,n,val){
  var p=f.property(f.matchName+'-'+('0000'+n).slice(-4));ok(p&&(!p.canSetExpression||!p.expression)&&!p.numKeys,'not a fresh control');
  p.setValue(val);ok(p.value===val,'unsupported choice');settings.push([f.matchName,n,null,p.value]);
 }
 function lift(stops,bias){
  var exp=add('ADBE Exposure2');temp(exp,1,1);temp(exp,22,1);temp(exp,3,stops);temp(exp,4,bias);
 }
 function codec(side){
  var k=Number(look.slice(-1));
  if(k===1&&side===1)lift(0,.5);
  var fx=add('ADBE Compander'),p=fx.property('ADBE Compander-0001');
  ok(p&&p.hasMin&&p.minValue===1&&p.hasMax&&p.maxValue===2,'unexpected compander');
  temp(fx,1,side);
  if(k===4)temp(fx,2,4);
  if(k===1&&side===2)lift(0,-.5);
 }
 function restrict(f,gutter){
  if(!gutter)gutter=2;
  ok(!masks.numProperties,'unrecognized mask');
  var m=masks.addProperty('ADBE Mask Atom');m.name=scratch+'edge';taggedMask=true;
  var shape=new Shape();shape.closed=true;shape.vertices=[[gutter,gutter],[384-gutter,gutter],[384-gutter,192-gutter],[gutter,192-gutter]];
  m.maskMode=MaskMode.ADD;m.property('ADBE Mask Shape').setValue(shape);
  var built=f.property('ADBE Effect Built In Params'),refs=built.property('ADBE Effect Mask Parade');
  ok(refs&&(!refs.numProperties)&&refs.canAddProperty('ADBE Effect Mask'),'effect mask not available');
  var ref=refs.addProperty('ADBE Effect Mask').property('ADBE Effect Path Stream Ref');
  if(framed)masked=restrictIdx;
  ok(ref&&ref.propertyValueType===PropertyValueType.MASK_INDEX,'missing mask reference');ref.setValue(1);ok(ref.value===1,'mask index');
 }
 if(look==='tile-only'||look==='plain')ok(tile,'padding unavailable');
 if(look==='no-glow'||look.indexOf('compose-')===0)ok(glow,'no Glow');
 try{
  for(i=0;i<files.length;i++){
   var n=files[i][0],hide=isolated||look==='off'||(look==='tile-only'&&n!==tile)||(bare&&n===tile)||
    (n===glow&&look==='no-glow')||n===toDisable||(testing&&files[i][1]==='ADBE Motion Blur')||
    (framed&&n!==restrictIdx&&(files[i][1]==='ADBE Mosaic'||files[i][1]==='ADBE Motion Blur'));
   if(n===toDisable)hit=true;
   if(hide)list.property(n).enabled=false;
  }
  ok(!toDisable||hit,'unowned bypass index');
  if(look.indexOf('compose-')===0)set(glow,5,Number(look.slice(-1)));
  if(look==='plain-box')set(box,4,1);
  if(framed)restrict(list.property(restrictIdx),Number(look.split('-')[2]));
  if(look.indexOf('taller-')===0){
   ok(x.target.type==='signal_loss_static'&&tile&&list.property(tile).matchName==='ADBE Tile','expected motion tile');
   set(tile,5,Number(look.split('-')[1]));
  }
  if(look==='tiled-light')set(glow,5,3);
  if(testing){
   ok(x.target.type==='ov-slice-band','unexpected pin trial');
   for(i=0;i<files.length;i++)if(files[i][1]==='ADBE Turbulent Displace')set(files[i][0],12,Number(look.split('-')[2]));
  }
  if(look.indexOf('rounded')===0){
   ok(x.target.type==='signal_loss_static'&&offset>0,'unexpected offset trial');
   var location=list.property(offset).property('ADBE Offset-0001'),pt=location.valueAtTime(x.frame/30,false);
   ok(location.expressionEnabled&&!location.numKeys&&location.expression,'not an authored offset');
   priorCode=location.expression;location.expression='['+Math.round(pt[0])+','+Math.round(pt[1])+'];';
   ok(location.expressionEnabled&&!location.expressionError,'cannot evaluate rounded offset');
   settings.push(['integer',0,null,pt]);
  }
  if(look==='plain-soft'){
   var block=0;
   for(i=0;i<files.length;i++)if(files[i][1]==='ADBE Mosaic')block=files[i][0];
   ok(block,'no native mosaic');set(block,3,0);
  }
  if(/light$/.test(look)){ok(glow,'no native glow');set(glow,5,3);if(box)set(box,4,1);}
  if(preserve){l.preserveTransparency=true;ok(l.preserveTransparency===true,'cannot switch preserve');}
  if(isolated){
   var z,mode,vertical;
   if(look.indexOf('empty-')===0){
    z=add('ADBE Displacement Map');mode=Number(look.slice(-1));
    temp(z,1,0);temp(z,2,mode);temp(z,3,16);temp(z,4,mode);temp(z,5,0);temp(z,6,2);temp(z,7,1);temp(z,8,0);
   }else if(look.indexOf('isolate-')===0){
    var compress=/-range$/.test(look),wide=/-wide$/.test(look),nativeHDR=/-codec[014]$/.test(look);
    if(compress){lift(-4,0);lift(0,.25);}
    if(wide){lift(-5,0);lift(0,.125);}
    if(nativeHDR)codec(1);
    if(/block|inset/.test(look)){
     z=add('ADBE Mosaic');temp(z,1,43);temp(z,2,29);temp(z,3,1);if(useMask)restrict(z);
    }else if(/shift/.test(look)){z=add('ADBE Offset');z.property('ADBE Offset-0001').setValue([208,96]);temp(z,2,0);}
    if(compress){lift(0,-.25);lift(4,0);}
    if(wide){lift(0,-.125);lift(5,0);}
    if(nativeHDR)codec(2);
   }else if(look.indexOf('wrap-')===0){
    z=add('ADBE Displacement Map');mode=Number(look.split('-')[2]);vertical=look.indexOf('-v-')>0;
    temp(z,1,l.index);temp(z,2,mode);temp(z,3,vertical?0:16);
    temp(z,4,mode);temp(z,5,vertical?16:0);temp(z,6,2);temp(z,7,1);temp(z,8,0);
   }else{
    z=add('ADBE Box Blur2');temp(z,1,12);temp(z,2,1);temp(z,3,Number(look.slice(-1)));temp(z,4,1);
   }
  }
  resp=x.query==='float'?sample():render();
 }finally{
  if(preserve){l.preserveTransparency=saved;ok(!!l.preserveTransparency===saved,'cannot restore preserve');}
  if(priorCode!==null){
   var loc=list.property(offset).property('ADBE Offset-0001');loc.expression=priorCode;
   ok(loc.expression===priorCode&&loc.expressionEnabled&&!loc.expressionError,'cannot restore offset');
  }
  while(isolated&&list.numProperties>size){
   var last=list.property(list.numProperties);
   ok(last.name===scratch+last.matchName,'unrecognized scratch effect');last.remove();
  }
  if(masked){
   var view=list.property(masked).property('ADBE Effect Built In Params').property('ADBE Effect Mask Parade');
   ok(view.numProperties===1&&view.property(1).matchName==='ADBE Effect Mask','unknown mask ref');
   view.property(1).remove();ok(!view.numProperties,'mask ref restore');
  }
  if(taggedMask){
   ok(masks.numProperties===1&&masks.property(1).name===scratch+'edge','unexpected scratch mask');
   masks.property(1).remove();ok(!masks.numProperties,'mask restore failed');
  }
  for(i=settings.length-1;i>=0;i--){
   if(settings[i][2]===null)continue;
   var a=settings[i],fx=list.property(a[0]),prop=fx.property(fx.matchName+'-'+('0000'+a[1]).slice(-4));
   prop.setValue(a[2]);ok(prop.value===a[2],'setting restore failed');
  }
  for(i=0;i<files.length;i++){
   e=list.property(files[i][0]);ok(e.name===files[i][2]&&e.matchName===files[i][1],'effect changed');
   if(!e.enabled)e.enabled=true;ok(e.enabled,'bypass not restored');
  }
  ok(list.numProperties===size&&String(l.comment)===prior,'metadata changed');
  result.restored=true;
 }
 result.settings=settings;result.result=resp;return result;
}
function source(x){
 const text=native.source(x),anchor="if(x.op==='frame')result=frame();";
 if(x.op!=='candidate')return text;
 A.equal(text.split(anchor).length,2);
 return text.replace(anchor,()=>"if(x.op==='candidate')result=("+trial.toString()+")(x,target,frame,sample);else "+anchor);
}
function alternatives(plan,bits,type,q){
 const samples=[],detailed=plan.group!=='faultline-deep'&&sampleSet.includes(type);
 const add=(choice,keys)=>{if(!samples.some(s=>s.choice===choice))samples.push({choice,keys})};
 const main=['peak','half','edge'],all=['before','peak','after','half','edge','clear'];
 if(plan.group==='faultline-bands'){
  A.equal(type,'ov-slice-band');A.ok(q.box>q.offset&&q.offset>0);
  add('full',all);add('no-'+q.box,all);add('off',all);return samples;
 }
 if(plan.group==='faultline-hdr'){
  if(type==='gl-signal-drop'){
   add('off',main);
   const range=['range','wide'];
   if(q.codec?.some(v=>v.key==='ADBE Compander-0001'&&v.min===1&&v.max===2)){
    range.push('codec0','codec1');
    if(q.codec.some(v=>v.key==='ADBE Compander-0002'&&v.min!==null&&v.min<=4&&v.max>=4))range.push('codec4');
   }
   for(const suffix of range)for(const mode of ['pass','shift','inset'])add('isolate-'+mode+'-'+suffix,main);
  }else if(type==='signal_loss_static'){
   for(const c of ['full','taller-182','taller-200','taller-240'])add(c,all);
  }else{
   add('plain',all);
   for(const gap of [4,8,16,32])add('plain-frame-'+gap,['before','peak','after','half','edge']);
  }
  return samples;
 }
 if(plan.group==='faultline-native'){
  if(type==='gl-signal-drop'){
   add('off',main);for(const key of ['empty-1','empty-4','isolate-shift','isolate-block','isolate-inset'])add(key,main);
   if(bits===32)for(const mode of ['pass','inset','shift'])add('isolate-'+mode+'-range',main);
  }else if(type==='ov-slice-band'){
   add('plain',main);for(let i=1;i<=17;i++)add('plain-pin-'+i,['peak','half']);
  }else if(type==='signal_loss_static'){
   add('full',['before','peak','after','half','edge']);
   for(const choice of ['rounded','rounded-bare','plain'])add(choice,['before','peak','after','half','edge']);
  }else if(q.glow){add('full',main);add('tiled-light',main);}
  return samples;
 }
 if(plan.group==='faultline-probe'){
  if(type==='gl-signal-drop'){
   add('off',main);
   for(const v of ['wrap-h-9','wrap-h-10','wrap-h-11','wrap-h-4','wrap-v-9','box-2','box-3'])add(v,main);
  }else if(q.glow){
   add('full',main);add('plain-light',main);add('plain-protect-light',main);
  }else{
   add('plain',['before','peak','after','half','edge']);add('plain-protect',main);
   for(const [idx,name] of q.layers){
    if(name==='ADBE Mosaic')add('plain-soft',['peak','half','edge']);
    if(/^ADBE (Mosaic|Turbulent Displace|Motion Blur|Minimax|Geometry2)$/.test(name))add('plain-no-'+idx,['peak']);
   }
  }
  return samples;
 }
 if(bits===8&&type==='signal_loss_static'){
  add('full',['after','peak']);add('off',['after']);
  for(const [i]of q.layers)add('no-'+i,['after']);return samples;
 }
 if(type==='slices'){add('full',['peak','first','last','edge']);add('off',['peak','first','last','edge']);return samples;}
 if(q.tile&&bits!==8){
  add('plain',all);
  if(detailed){add('full',main);add('tile-only',['edge']);}
 }
 if(type==='signal_loss_static'&&q.tile&&bits!==8)add('tile-only',['edge']);
 if(q.glow){
  add('full',main);add('no-glow',main);add('compose-1',main);add('compose-3',main);
  if(q.box)add('plain-box',main);
 }
 if(!samples.length)add('full',main);
 return samples;
}
const when=k=>({first:12,before:17,peak:18,after:19,last:23})[k]||18;
const modeOf=k=>['half','clear','edge'].includes(k)?k:'opaque';
async function run(api,choose=alternatives){
 const {env,report,plan,loc,invoke,command,record,check,delay,flag}=api;
 const points=[240,336];
 let expected;
 async function read(choice,fields){
  if(!env.target)return invoke(fields.query==='float'?'sample':'frame',fields);
  const q=await invoke('candidate',{...fields,choice,expected});
  A.ok(q.restored&&q.choice===choice&&q.result);A.deepEqual(q.layers,expected);
  return {...q.result,settings:q.settings,opacity:q.originalOpacity};
 }
 async function floats(choice){
  if(env.beforeBits!==32)return;
  const stamp=randomUUID().replace(/-/g,'').slice(0,12);
  const v=await read(choice,{query:'float',mode:'opaque',frame:18,points,stamp});
  A.equal(v.epoch,env.epoch);A.deepEqual(v.target,env.target);
  const r=B.parseFloatPoints(v,stamp,points);A.ok(r.valid,r.error);return r.spots;
 }
 async function photo(type,choice,key){
  const output=child(loc.proof,'b'+env.beforeBits+'-'+type+'-'+choice+'-'+key+'.png');A.ok(!fs.existsSync(output));
  const mode=modeOf(key),frame=when(key),v=await read(choice,{query:'png',mode,frame,output});
  A.equal(v.frame,frame);A.equal(v.mode,mode);A.equal(v.bpc,env.beforeBits);A.equal(v.epoch,env.epoch);
  A.equal(v.comp,env.ids.shot);A.deepEqual(v.target,env.target);A.equal(path.resolve(v.output).toLowerCase(),output.toLowerCase());
  const r=await stableFile(output,delay);r.summary.bytesAtReply=v.bytes;report.frames++;
  return {...r,opacity:v.opacity,settings:v.settings};
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){const v=await invoke('depth',{bits});A.equal(v.epoch,env.epoch);A.equal(v.bpc,bits);env.beforeBits=bits;}
  await check();
  const raw={},refs={},before=await floats('raw');
  if(before)A.ok(Math.abs(before.high[0]-3)<.005&&Math.abs(before.negative[0]+.25)<.005);
  for(const key of ['first','before','peak','after','last','half','clear','edge']){
   const v=await photo('base','raw',key);B.baseline(modeOf(key),when(key),v.summary,bits);raw[key]=v.image;refs[key]=v.summary;
  }
  record('b'+bits+'-raw',{refs,before});
  for(const {type,amount} of plan.cards){
   if(bits===8&&plan.group==='faultline'&&type!=='signal_loss_static')continue;
   if(bits===8&&plan.group==='faultline-probe'&&type!=='gl-signal-drop'&&!['glow','ov-soft-focus','chroma_feedback'].includes(type))continue;
   if(plan.group==='faultline-native'&&((bits===8&&type==='ov-slice-band')||(bits===32&&!['gl-signal-drop','ov-slice-band'].includes(type))))continue;
   if(plan.group==='faultline-hdr'&&((bits===8)!==(type==='signal_loss_static')))continue;
   const active=await command('stack',{atCti:true,scope:'full',frames:12,fx:type,params:{amount,peak:50,sustain:0},
    expect:{projectKey:env.epoch,time:18/30}});
   A.ok(active.targetId&&active.instanceUid&&active.fx===type);
   env.target={id:active.targetId,uid:active.instanceUid,type,first:12,last:23,amount};
   const initial=await check(),targetId=active.targetId;
   const observation=await invoke('candidate',{query:'observe',frame:18,inventory:plan.group==='faultline-native'&&type==='gl-signal-drop'&&bits===32,
    survey:plan.group==='faultline-hdr'&&type==='gl-signal-drop'&&bits===32,bandInfo:plan.group==='faultline-bands'});
   A.ok(observation.restored&&observation.layers.length>0);expected=observation.layers;
   const state=await command('read',{targetId});A.equal(state.instanceUid,active.instanceUid);A.ok(state.sig);
   const item={type,bits,target:env.target,params:initial.params,backend:initial.backend,observation,frames:[],floats:[],edits:[],issues:[]};
   for(const {choice,keys}of choose(plan,bits,type,observation)){
    if(keys.includes('peak')&&choice!=='tile-only'){
     const f=await floats(choice);if(f)item.floats.push({key:choice,values:f});
    }
    for(const key of keys){
     const v=await photo(type,choice,key),mode=modeOf(key),delta=B.compare(raw[key],v.image);
     const issues=[];
     if(choice==='off'&&(delta.different||delta.rgbMAE8))issues.push('停用所有图像效果仍与原片不同');
     for(const s of issues){item.issues.push([choice,key,s]);flag(type+'/'+choice,s);}
     item.frames.push({...v.summary,key,choice,mode,frame:when(key),raw:refs[key].sha,delta,
      opacity:v.opacity,settings:v.settings,shape:geometry(raw[key],v.image,key,mode),issues});
    }
   }
   const restored=await command('read',{targetId});A.equal(restored.sig,state.sig);A.equal(restored.instanceUid,state.instanceUid);
   A.deepEqual((await check()).params,initial.params);
   const removed=await command('remove',{targetId,expectSig:state.sig});A.ok(removed.removed);
   env.target=null;await check();record('b'+bits+'-'+type,item);report.items.push(item);
   console.log('faultline',bits,type,item.frames.length,'images',item.issues.length,'fixture flags');
  }
 }
}
module.exports={options,alternatives,source,run,trial};
