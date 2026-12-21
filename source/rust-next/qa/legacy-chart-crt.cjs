'use strict';
// A single independent comparison on isolated CRT cards. The historical
// controls below reproduce just the scan primitive, not a whole old graph.
// No project or panel connection is made by this module.
const {A}=require('./legacy-plan.cjs'),B=require('./legacy-bpc-metric.cjs');
const native=require('./legacy-bpc-host.cjs'),base=require('./legacy-chart-faultline.cjs');
function options(group){
 A.equal(group,'faultline-crt');
 const cards=B.options('32','all').cards.filter(v=>['gl-crt-phosphor','crt_phosphor_burn'].includes(v.type));
 A.equal(cards.length,2);
 return {group,cards,depths:[32,8],modes:['opaque','half','edge'],frames:[17,18,19]};
}
function alternatives(plan,bits,type){
 A.equal(plan.group,'faultline-crt');A.ok(plan.cards.some(v=>v.type===type));A.ok(plan.depths.includes(bits));
 return ['off','full','blinds','line','append'].map(choice=>({choice,keys:choice==='full'||choice==='append'?
  ['before','peak','after','half','edge']:['peak','half','edge']}));
}
function trial(x,l,render,sample){
 function ok(v,message){if(!v)throw Error(message);}
 ok(l&&l.enabled&&l.adjustmentLayer&&x.target&&x.target.id===l.id&&/^(gl-crt-phosphor|crt_phosphor_burn)$/.test(x.target.type),'wrong CRT fixture');
 var classic=x.target.type==='crt_phosphor_burn',choice=x.choice||'observe',pitch=classic?2:6,slots=classic?1:2;
 var effects=l.property('ADBE Effect Parade'),masks=l.property('ADBE Mask Parade'),n=effects.numProperties,m=masks.numProperties;
 var files=[],i,f,p,marker=String.fromCharCode(24503,33433,32,183,32,30011,38754,32,183,32),prefix=x.tag+' CRT ',prior=String(l.comment);
 var settings=[],state,t,manual=false;
 ok(n>=1&&n<128&&m<16&&x.frame===Math.round(x.frame)&&x.frame>=17&&x.frame<=19,'unexpected chart');
 for(i=1;i<=n;i++){
  f=effects.property(i);ok(f.enabled,'unexpected disabled effect');
  if(f.name.indexOf(marker)===0)files.push([i,f.matchName,f.name]);
 }
 ok(files.length>0,'native image effects missing');
 state={layers:files,choice:choice,pitch:pitch,slots:slots,restored:false,originalOpacity:l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(x.frame/30,false)};
 if(x.query==='observe'){state.restored=true;return state;}
 ok(/^(float|png)$/.test(x.query)&&/^(opaque|half|edge)$/.test(x.mode)&&/^(off|full|blinds|line|append)$/.test(choice),'invalid CRT operation');
 ok(x.expected&&x.expected.length===files.length,'stale CRT layer');
 for(i=0;i<files.length;i++)ok(x.expected[i][0]===files[i][0]&&x.expected[i][1]===files[i][1]&&x.expected[i][2]===files[i][2],'changed CRT slot');
 function add(key){
  ok(effects.canAddProperty(key),'missing effect '+key);
  var item=effects.addProperty(key);item.name=prefix+key;return item;
 }
 function set(fx,key,value){
  var prop=fx.property(fx.matchName+'-'+('0000'+key).slice(-4));
  ok(prop&&!prop.numKeys&&(!prop.canSetExpression||!prop.expression),'fresh parameter missing');
  prop.setValue(value);ok(Math.abs(prop.value-value)<.01,'native CRT setting rejected');
  settings.push([fx.matchName,key,null,prop.value]);
 }
 function comb(fx){
  var path=new Shape(),v=[[-12,0]],y,last=0;
  for(y=0;y<192;y+=pitch){last=y+slots;v.push([-8,y],[392,y],[392,last],[-8,last]);}
  v.push([-12,last]);path.vertices=v;path.closed=true;
  var mask=masks.addProperty('ADBE Mask Atom');mask.name=prefix+'comb';manual=true;
  mask.maskMode=MaskMode.ADD;mask.property('ADBE Mask Shape').setValue(path);
  var ref=fx.property('ADBE Effect Built In Params').property('ADBE Effect Mask Parade');
  ok(mask.propertyIndex===m+1&&mask.maskMode===MaskMode.ADD&&!ref.numProperties&&ref.canAddProperty('ADBE Effect Mask'),'cannot scope CRT exposure');
  var p=ref.addProperty('ADBE Effect Mask').property('ADBE Effect Path Stream Ref');
  ok(p&&p.propertyValueType===PropertyValueType.MASK_INDEX,'wrong native reference');
  p.setValue(m+1);ok(p.value===m+1,'mask unlinked');settings.push(['band',pitch,null,slots]);
 }
 try{
  if(choice!=='full'&&choice!=='append')for(i=0;i<files.length;i++)effects.property(files[i][0]).enabled=false;
  if(choice==='blinds'){
   // 4.0:189 / 5.0:209 (35*M at M=.8), 5.1:77-82 (28*.85).
   // The same outer adjustment opacity is held for all variants.
   f=add('ADBE Venetian Blinds');set(f,1,classic?28:23.8);set(f,2,90);set(f,3,pitch);if(!classic)set(f,4,1);
  }else if(choice==='line'||choice==='append'){
   f=add('ADBE Exposure2');set(f,1,1);set(f,22,1);set(f,3,classic?-.6:-.51);set(f,4,0);comb(f);
  }
  t=x.query==='float'?sample():render();
 }finally{
  if(effects.numProperties>n){
   f=effects.property(effects.numProperties);
   ok(effects.numProperties===n+1&&f.name===prefix+f.matchName,'unknown CRT scratch effect');f.remove();
  }
  if(manual){
   ok(masks.numProperties===m+1&&masks.property(m+1).name===prefix+'comb','unknown CRT scratch mask');masks.property(m+1).remove();
  }
  for(i=0;i<files.length;i++){
   f=effects.property(files[i][0]);
   ok(f.name===files[i][2]&&f.matchName===files[i][1],'effect slot moved');
   if(!f.enabled)f.enabled=true;ok(f.enabled,'cannot restore CRT setting');
  }
  ok(effects.numProperties===n&&masks.numProperties===m&&prior===String(l.comment),'CRT controls not restored');
  state.restored=true;
 }
 state.settings=settings;state.result=t;return state;
}
function source(x){
 const text=native.source(x),anchor="if(x.op==='frame')result=frame();";if(x.op!=='candidate')return text;
 A.equal(text.split(anchor).length,2);return text.replace(anchor,()=>"if(x.op==='candidate')result=("+trial.toString()+")(x,target,frame,sample);else "+anchor);
}
async function run(api){return base.run(api,alternatives);}
module.exports={options,alternatives,trial,source,run};
