'use strict';
// Private chart only. Reuse the existing single-owner queue, disposable
// comp, immutable per-request receipts, cancellation and rollback.
const {A}=require('./legacy-plan.cjs'),F=require('./legacy-chart-faultline.cjs');
const B=require('./legacy-bpc-metric.cjs'),native=require('./legacy-bpc-host.cjs');
const VR='Mettle SkyBox Chromatic Aberrat';
function options(group){
 A.match(group,/^faultline-(vr|gate)(?:-pilot)?$/);
 const pilot=group.endsWith('-pilot'),gate=group.startsWith('faultline-gate');
 const list=gate?['jpeg_dct_melt','chroma_feedback','bitcrush_poster','gl-negative-pulse']:
  ['rgb_prism_tear','gl-prism-glitch','gl-cyber-tear','interlace_comb'];
 const cards=B.options('32',(pilot?list.slice(0,1):list).join(',')).cards;
 return {group,cards,depths:pilot?[32]:gate?[32,8]:[32,16,8],frames:[17,18,19],modes:['opaque','half','edge','clear']};
}
function choices(plan,bits,type,q){
 const rows=[],add=(choice,keys)=>rows.push({choice,keys});
 const index=match=>{const hits=q.layers.filter(v=>v[1]===match);A.equal(hits.length,1,match);return hits[0][0]};
 if(plan.group.startsWith('faultline-vr')){
  const i=index(VR),main=['peak','edge','half','clear'];
  add('full',main);add('no-'+i,main);
  if(bits===32)add('polar-2',['edge']);
  add('polar-4',main);add('polar-6',['peak','edge']);
  add('polar-guard',['first','before','peak','after','last','edge','half','clear']);
 }else{
  const i=index('ADBE Invert'),p=index('ADBE Posterize'),main=['before','peak','after'];
  add('full',main);add('no-'+i,main);add('no-'+p,main);
  add('invert-clean',main);add('invert-half',['peak']);add('invert-bright',main);
 }
 return rows;
}
function candidate(x,l,render,sample){
 function ok(v,t){if(!v)throw Error(t);}
 var list=l.property('ADBE Effect Parade'),n=list.numProperties,expected=x.expected,look=x.choice,polar=/^polar-(2|4|6|guard)$/.test(look);
 var idx=0,match=polar?'Mettle SkyBox Chromatic Aberrat':'ADBE Invert',i,f,initial=String(l.comment);
 var ident=x.target,day=x.frame/30,tag=x.tag+' trial edge',opt=[],reply,mode;
 ok(ident&&ident.id===l.id&&l.enabled&&l.adjustmentLayer&&expected&&expected.length>0,'invalid effect layer');
 ok(polar||/^invert-(clean|half|bright)$/.test(look),'wrong option');
 ok(x.query==='png'||x.query==='float','unsupported request');
 ok(x.frame>=12&&x.frame<=23&&Math.floor(x.frame)===x.frame&&/^(opaque|half|edge|clear)$/.test(x.mode),'invalid frame');
 function verify(){
  var k,j,found=0;
  for(k=0;k<expected.length;k++){
   j=list.property(expected[k][0]);
   ok(j.enabled&&j.matchName===expected[k][1]&&j.name===expected[k][2],'native stack changed');
   if(j.matchName===match){ok(!found,'duplicate native effect');found=j.propertyIndex;}
  }
  ok(found&&list.numProperties===n&&initial===String(l.comment),'wrong stack');
  return found;
 }
 idx=verify();f=list.property(idx);
 var origin=l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(day,false);
 var masks=l.property('ADBE Mask Parade'),count=masks.numProperties,didMask=false,didRef=false,old=null,shift,ctl;
 function refs(){return list.property(idx).property('ADBE Effect Built In Params').property('ADBE Effect Mask Parade');}
 try{
  if(polar){
   var r=refs();ok(r&&r.numProperties===0&&r.canAddProperty('ADBE Effect Mask'),'unexpected active comp mask');
   ok(count<=4&&masks.canAddProperty('ADBE Mask Atom'),'unexpected mask count');
   var c1=f.property(match+'-0004'),c2=f.property(match+'-0006');
   ok(c1.expressionEnabled&&c2.expressionEnabled&&!c1.expressionError&&!c2.expressionError,'unbound chromatic control');
   shift=Math.abs(c1.valueAtTime(day,false));
   ok(shift<=26.001&&Math.abs(shift-c2.valueAtTime(day,false))<.01,'asymmetric shift');
   var margin=look==='polar-guard'?Math.ceil(1+shift*192/1000):Number(look.slice(-1));
   ok(margin>=1&&margin<=7,'guard too wide');
   var path=new Shape();path.closed=true;
   path.vertices=[[-8,margin],[392,margin],[392,192-margin],[-8,192-margin]];
   var mask=masks.addProperty('ADBE Mask Atom');mask.name=tag;didMask=true;
   mask.maskMode=MaskMode.ADD;mask.property('ADBE Mask Shape').setValue(path);
   ok(mask.maskMode===MaskMode.ADD&&mask.propertyIndex===count+1,'unknown mask index');
   var res=refs().addProperty('ADBE Effect Mask');didRef=true;
   var slot=res.property('ADBE Effect Path Stream Ref');
   ok(slot&&slot.propertyValueType===PropertyValueType.MASK_INDEX,'invalid native mask');
   slot.setValue(count+1);ok(slot.value===count+1,'mask link rejected');
   opt.push(['guard',idx,count,margin,shift,path.vertices]);
  }else{
   ctl=f.property('ADBE Invert-0002');
   ok(ctl.expressionEnabled&&!ctl.expressionError&&!ctl.numKeys,'unbound inverse');
   var before=ctl.valueAtTime(day,false);old=ctl.expression;
   mode=look==='invert-half'?50:(look==='invert-clean'?100:0);
   ctl.expression=String(mode)+';';
   ok(ctl.expressionEnabled&&!ctl.expressionError&&Math.abs(ctl.valueAtTime(day,false)-mode)<.001,'inverse rejected');
   opt.push(['blend',idx,before,mode]);
  }
  reply=x.query==='png'?render():sample();
 }finally{
  if(old!==null){
   ctl.expression=old;ok(ctl.expressionEnabled&&ctl.expression===old&&!ctl.expressionError&&Math.abs(ctl.valueAtTime(day,false)-before)<.001,'inverse not restored');
  }
  if(didRef){
   var set=refs();ok(set.numProperties===1&&set.property(1).matchName==='ADBE Effect Mask','unknown mask ref');
   set.property(1).remove();ok(refs().numProperties===0,'effect mask not restored');
  }
  if(didMask){
   ok(masks.numProperties===count+1&&masks.property(count+1).name===tag,'private mask changed');
   masks.property(count+1).remove();
  }
  ok(masks.numProperties===count&&idx===verify(),'restore failed');
 }
 return {choice:look,layers:expected,settings:opt,originalOpacity:origin,restored:true,result:reply};
}
function source(x){
 if(x.op!=='candidate'||!/^(polar-|invert-)/.test(x.choice))return F.source(x);
 const text=native.source(x),anchor="if(x.op==='frame')result=frame();";
 A.equal(text.split(anchor).length,2);
 return text.replace(anchor,()=>"if(x.op==='candidate')result=("+candidate.toString()+")(x,target,frame,sample);else "+anchor);
}
async function run(api){return F.run(api,choices);}
module.exports={options,source,run,candidate,choices,VR};
