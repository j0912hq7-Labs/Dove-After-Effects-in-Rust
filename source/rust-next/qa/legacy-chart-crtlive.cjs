'use strict';
const {A,path,fs,child}=require('./legacy-plan.cjs');
const native=require('./legacy-bpc-host.cjs'),B=require('./legacy-bpc-metric.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
A.equal(typeof stableFile,'function');
function options(group){
 A.ok(['crtlive','crtlive-pilot','crtlive-components','crtlive-precision','crtlive-alpha'].includes(group));
 const cards=B.options('32','crt_phosphor_burn,gl-crt-phosphor').cards;
 if(group==='crtlive-alpha')return {group,cards:cards.filter(v=>v.type==='gl-crt-phosphor'),depths:[16],positions:[],
   cover:[1,5,12.5,20,25,33.33,37,50,62.5,75,90,95,99],precision:[0,10,25,35,50,75,85,100,3,17,27,33,41,46,54,60,71,91]};
 if(group==='crtlive-precision')return {group,cards:cards.filter(v=>v.type==='gl-crt-phosphor'),depths:[16],positions:[],precision:[0,1,3,5,10,13,17,25,27,30,33,35,36,37,41,46,50,51,54,60,64,71,75,80,85,91,95,99,100]};
 if(group==='crtlive-components')return {group,cards:cards.filter(v=>v.type==='gl-crt-phosphor'),depths:[16],positions:[],components:[
   [0,0,0],[54,0,0],[54,0,85],[0,0,85],[0,35,85],[0,35,0],[54,35,0],[54,35,85],
   [54,1,85],[54,25,85],[54,50,85],[54,75,85],[54,100,85],[54,35,85]]};
 return {group,cards,depths:group==='crtlive'?[32,16,8]:[32],positions:[0,1,25,50,85,100],frames:[12,17,18,19,23]};
}
function probe(x,l,m,render){
 function ok(v,t){if(!v)throw Error(t);}
 var classic=x.target.type==='crt_phosphor_burn',pitch=classic?2:6,slots=classic?1:2;
 ok(l&&l.id===x.target.id&&l.adjustmentLayer&&l.enabled&&m&&m.uid===x.target.uid&&
  (classic||x.target.type==='gl-crt-phosphor')&&/\/(3[3468]|76)$/.test(m.heritageBackend)&&
  Number(m.heritageBackend.split('/')[1])===(app.project.bitsPerChannel===32?38:(app.project.bitsPerChannel===16?(classic||x.content==='3cba135b'?36:76):(classic?34:33))),'expected a new CRT layer');
 ok(x.output&&x.frame>=12&&x.frame<=23&&(x.branch==='active'||x.branch==='muted'),'wrong CRT request');
 var name=String.fromCharCode(24503,33433,32,183,32,30011,38754,32,183,32,26174,20687,31649,25195,25551,32447);
 var list=l.property('ADBE Effect Parade'),n=list.numProperties,i,p,f=null;
 for(i=1;i<=n;i++){
  p=list.property(i);
  if(p.name===name){ok(!f&&p.matchName==='ADBE Exposure2'&&p.enabled,'duplicate line effect');f=p;}
 }
 ok(f&&f.propertyIndex===n,'missing final line effect');
 var options=f.property('ADBE Effect Built In Params'),refs=options.property('ADBE Effect Mask Parade');
 ok(refs&&refs.numProperties===1,'missing comb');
 var idx=refs.property(1).property('ADBE Effect Path Stream Ref').value;
 var masks=l.property('ADBE Mask Parade');ok(idx>0&&idx<=masks.numProperties,'invalid comb index');
 var mask=masks.property(idx),shape=mask.property('ADBE Mask Shape'),time=x.frame/30;
 var value=shape.valueAtTime(time,false),v=value.vertices;
 ok(mask.maskMode===MaskMode.ADD&&shape.expressionEnabled&&!shape.expressionError&&value.closed,'invalid path');
 ok(v.length===2+4*192/pitch,'pitch mismatch');
 for(i=1;i<v.length-1;i+=4){
  var y=(i-1)*pitch/4;
  ok(v[i][0]<0&&v[i+1][0]>384&&Math.abs(v[i][1]-y)<.01&&Math.abs(v[i+2][1]-y-slots)<.01,'wrong CRT rows');
 }
 var opacity=l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(time,false);
 var initial=String(l.comment),q={mask:idx,vertices:v.length,pitch:pitch,duty:slots,opacity:opacity,
  gain:f.property('ADBE Exposure2-0003').valueAtTime(time,false),
  mix:options.property('ADBE Effect Mask Opacity').valueAtTime(time,false),branch:x.branch,restored:false};
 var pp=null,orig='',v0=0;
 if(x.quantum){
  ok(!classic&&app.project.bitsPerChannel===16&&x.frame===18&&(x.quantum===16384||x.quantum===32768||x.quantum===256),'quantum');
  for(i=1;i<=n;i++){p=list.property(i);if(p.matchName==='ADBE Posterize'){ok(!pp,'duplicate poster');pp=p.property('ADBE Effect Built In Params').property('ADBE Effect Mask Opacity');}}
  ok(pp&&pp.expressionEnabled&&!pp.expressionError&&!pp.numKeys,'poster mask');
  orig=String(pp.expression);v0=pp.valueAtTime(time,false);q.before=v0;
 }
 try{
  if(pp){
    var valueQ=100*Math.round(v0*x.quantum/100)/x.quantum;
    pp.expression=String(valueQ)+';';ok(!pp.expressionError,'bad test expression');
    q.actual=pp.valueAtTime(time,false);q.quantum=x.quantum;
  }
  if(x.branch==='muted')f.enabled=false;
  q.result=render();
 }finally{
  if(pp){pp.expression=orig;ok(pp.expressionEnabled&&!pp.expressionError&&pp.expression===orig&&Math.abs(pp.valueAtTime(time,false)-v0)<.000001,'restore original poster');}
  if(!f.enabled)f.enabled=true;
  ok(f.enabled&&f.name===name&&f.propertyIndex===n&&String(l.comment)===initial,'line effect not restored');q.restored=true;
 }
 return q;
}
function source(x){
 let text=native.source(x);const anchor="if(x.op==='frame')result=frame();";
 if(x.cover){
  A.ok(x.mode==='half'&&Number.isFinite(x.cover)&&x.cover>0&&x.cover<100);
  const token="x.mode==='half'?50";A.equal(text.split(token).length,3);
  text=text.split(token).join("x.mode==='half'?x.cover");
  // AE reads the source opacity back as a float32, including 33.33.
  // Test only that read against both the requested and exact rounded values.
  // The rendered pixel metric and all other host checks remain unchanged.
  const read="eq(alpha.value,x.mode==='half'?x.cover:(x.mode==='clear'?0:100))";
  A.equal(text.split(read).length,2);
  text=text.replace(read,()=>"(("+read+")||alpha.value==="+Math.fround(x.cover)+")");
 }
 if(x.op!=='candidate')return text;A.equal(text.split(anchor).length,2);
 return text.replace(anchor,()=>"if(x.op==='candidate')result=("+probe.toString()+")(x,target,m,frame);else "+anchor);
}
const keys=['first','before','peak','after','last','half','edge','clear'];
const when=k=>({first:12,before:17,peak:18,after:19,last:23})[k]||18;
const mode=k=>['half','edge','clear'].includes(k)?k:'opaque';
function issues(record){
 const {d,meta,setting,amount,key,base}=record,flags=[];
 if(meta.mix!==(setting===0?0:100)||Math.abs(meta.gain+.006*setting)>.001)flags.push('曝光与旋钮不符');
 if(!amount||['first','last'].includes(key)){
  if(meta.opacity!==0||d.rgbMAE8||d.different)flags.push('未能还原原片');
 }
 if(!base&&mode(key)==='opaque'&&d.solidLoss>0)flags.push('漏底');
 if(mode(key)==='half'&&d.overOneCode)flags.push('半透明变化');
 if(mode(key)==='clear'&&d.max!==0)flags.push('透明区变厚');
 return flags;
}
async function run(api){
 const {env,report,plan,loc,invoke,command,record,check,delay,flag}=api;
 async function photo(type,trial,key,branch){
  const output=child(loc.proof,'b'+env.beforeBits+'-'+type+'-'+trial+'-'+key+'-'+branch+'.png');
  A.ok(!fs.existsSync(output));const frame=when(key),fields={frame,mode:mode(key),output,branch};
  if(/^alpha-/.test(trial))fields.cover=plan.cover[Number(trial.split('-')[1])];
  if(/^mix-\d+-\d+$/.test(trial))fields.quantum=Number(trial.split('-')[2]);
  const a=env.target?await invoke('candidate',fields):{result:await invoke('frame',fields)};
  const {result:v,...meta}=a;
  A.equal(v.epoch,env.epoch);A.equal(v.comp,env.ids.shot);A.equal(v.bpc,env.beforeBits);
  A.deepEqual(v.target,env.target);A.equal(v.frame,frame);A.equal(v.mode,mode(key));
  A.equal(path.resolve(v.output).toLowerCase(),output.toLowerCase());
  if(env.target){A.ok(meta.restored);A.equal(meta.branch,branch);}
  const file=await stableFile(output,delay);file.summary.bytesAtReply=v.bytes;report.frames++;
  return {...file,meta};
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){const v=await invoke('depth',{bits});A.equal(v.bpc,bits);A.equal(v.epoch,env.epoch);env.beforeBits=bits;}
  await check();const raw={},refs={};
  for(const k of keys){
   const f=await photo('base','raw',k,'active');B.baseline(mode(k),when(k),f.summary,bits);raw[k]=f.image;refs[k]=f.summary;
  }
  const covers=[];
  if(plan.cover)for(const [i,alpha] of plan.cover.entries()){
    const f=await photo('base','alpha-'+i,'half','active');
    A.ok(Math.abs(alpha/100-f.summary.samples[144][3])<.0001);
    covers.push({image:f.image,summary:f.summary,alpha});
  }
  record('b'+bits+'-raw',{refs,covers:covers.map(v=>v.summary)});
  for(const {type,amount}of plan.cards){
   const gate=type==='gl-crt-phosphor'?'scanlines':'scanline_crt';
   const first=await command('stack',{atCti:true,scope:'full',frames:12,fx:type,params:{amount,peak:50,sustain:0},expect:{projectKey:env.epoch,time:18/30}});
   const targetId=first.targetId;A.ok(targetId&&first.instanceUid&&first.fx===type);
   env.target={id:targetId,type,uid:first.instanceUid,first:12,last:23,amount};
   const initial=await check(),item={type,bits,params:initial.params,target:{...env.target},backend:initial.backend,edits:[],frames:[],issues:[]};
   const def=type==='gl-crt-phosphor'?85:100;
   A.equal(initial.params[gate],def);
   const state=async()=>{const r=await command('read',{targetId});A.equal(r.instanceUid,first.instanceUid);A.ok(r.sig&&r.mode==='fx');return r;};
   let last=await state(),original;
   async function edit(name,field,value){
    const q=await command('update',{targetId,expectSig:last.sig,params:{[field]:value}});A.equal(q.params[field],value);
    if(field==='amount')env.target.amount=value;
    const after=await state();A.equal(after.params[field],value);
    const seen=await check();A.equal(seen.params[field],value);A.equal(seen.backend,initial.backend);
    item.edits.push({name,field,value,before:last.sig,after:after.sig});last=after;
   }
   function caution(trial,msg){item.issues.push([trial,msg]);flag(type+'/'+trial,msg);}
   async function take(trial,k,branch='active'){
    const f=await photo(type,trial,k,branch),d=B.compare(raw[k],f.image);
    const setting=last.params[gate],strength=last.params.amount;
    const alerts=issues({d,meta:f.meta,key:k,setting,amount:strength});
    for(const v of alerts)caution(trial,v);
    item.frames.push({...f.summary,trial,sourceDials:plan.components?[last.params.rgbSplit,last.params.posterize,last.params.scanlines]:undefined,key:k,frame:when(k),mode:mode(k),raw:refs[k].sha,delta:d,setting,amount:strength,meta:f.meta,issues:alerts});
    return f;
   }
   for(const k of keys){const f=await take('default',k);if(k==='peak')original=f;}
   for(const setting of plan.positions){
    const trial='dial-'+setting;await edit(trial,gate,setting);
    const active=await take(trial,'peak'),off=await take(trial,'peak','muted');
    if(!setting&&active.summary.sha!==off.summary.sha)caution(trial,'扫描线为零仍改变画面');
    if(setting===def&&active.summary.sha!==original.summary.sha)caution(trial,'初始档恢复后变化');
   }
   if(plan.precision){
     for(const strength of plan.precision){
       if(last.params.posterize!==strength)await edit('quant-'+strength,'posterize',strength);
       if(plan.cover){
        for(const [i,ref] of covers.entries()){
         const trial='alpha-'+i+'-'+strength;
         const f=await photo(type,trial,'half','active'),d=B.compare(ref.image,f.image);
         if(d.overOneCode)caution(trial,'覆盖量变化');
         if(!item.coverage)item.coverage=[];
         item.coverage.push({trial,key:'half',alpha:ref.alpha,poster:strength,raw:ref.summary.sha,image:f.summary,d,meta:f.meta});
        }
       }else for(const q of [0,32768,16384,256])await take('mix-'+strength+'-'+q,'half');
     }
     await edit('quant-return','posterize',35);
   }
   if(plan.components){
    for(const [n,values] of plan.components.entries()){
     const id='sample-'+n;
     for (const [i,field] of ['rgbSplit','posterize',gate].entries())if(last.params[field]!==values[i])await edit(id,field,values[i]);
     for(const k of ['half','peak'])await take(id,k);
    }
   }
   if(last.params[gate]!==def)await edit('reset',gate,def);
   await edit('neutral','amount',0);await take('neutral','peak');
   await edit('restore','amount',amount);const restored=await take('restore','peak');
   if(restored.summary.sha!==original.summary.sha)caution('restore','原强度未能恢复');
   const current=await state();A.equal(current.sig,last.sig);
   const remove=await command('remove',{targetId,expectSig:current.sig});A.ok(remove.removed);
   env.target=null;await check();report.items.push(item);record('b'+bits+'-'+type,item);
   console.log('crtlive',bits,type,item.frames.length,'images',item.issues.length,'flags');
  }
 }
}
module.exports={options,source,run,probe,issues};
