'use strict';
// Read-only source plate. Each run builds three tagged test compositions.
// A rendered graph survives until Node has verified the preceding IEND.
const {A,fs,path,child}=require('./legacy-plan.cjs');
const metric=require('./legacy-bpc-metric.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
const vr='Mettle SkyBox Chromatic Aberrat',encoder='ADBE Shift Channels',matrix='ADBE CHANNEL MIXER';
const methods=['raw','stock-side','stock-lens',...['add','linear'].flatMap(op=>['zero','red','blue','side','lens'].map(kind=>op+'-'+kind)),'again'];
const surfaces=['opaque','signed','edge'];
function options(group){
 A.equal(group,'prism-delta');return {group,depths:[32],methods:methods.slice(),modes:surfaces.slice()};
}
function channels(method){
 A.ok(methods.includes(method));if(method==='raw'||method==='again')return [];
 const [op,kind]=method.split('-'),d=Math.hypot(384,192)*.006*.85;
 const menu=(match,values)=>({match,values});
 const optical=(r,g,b)=>menu(vr,[[9,0],[2,1],[10,360],[11,180],[3,[192,96]],[4,r],[5,g],[6,b],[7,60],[8,0]]);
 if(op==='stock')return [{blend:'NORMAL',effects:[kind==='lens'?optical(2*d,d,0):optical(-8.25,0,8.25)]}];
 function difference(active,amount){
  const hold=active===2?3:2,reference=active===1?3:1;
  // A travels in a stationary component only inside the local graph. The
  // second selector restores that same A before any blend is performed.
  const input=menu(encoder,[[1,9],...[1,2,3].map(n=>[n+1,n===hold?1:active+1])]);
  const move=optical(...[1,2,3].map(n=>n===active?amount:0));
  const output=menu(encoder,[[1,hold+1],[2,2],[3,3],[4,4]]);
  const values=[],weight=op==='add'?100:50;
  for(let out=1;out<=3;out++){
   for(let col=1;col<=3;col++){
    const scale=out!==active?0:col===active?weight:col===reference?-weight:0;
    values.push([4*(out-1)+col,scale]);
   }
   values.push([4*out,op==='add'?0:50]);
  }
  values.push([13,0]);
  return {blend:op==='add'?'ADD':'LINEAR_LIGHT',effects:[input,move,output,menu(matrix,values)]};
 }
 if(kind==='red')return [difference(1,-8.25)];
 if(kind==='blue')return [difference(3,8.25)];
 if(kind==='lens')return [difference(1,2*d),difference(2,d)];
 return [difference(1,kind==='zero'?0:-8.25),difference(3,kind==='zero'?0:8.25)];
}
function meter(){
 return {blend:'NORMAL',effects:[{match:'ADBE Exposure2',values:[[1,1],[22,1],[3,0],[4,.5]]}]};
}
function key(mode,method){return 'delta-'+mode+'-'+method;}
function source(x,stem){
 A.equal(x.beforeBits,32);A.equal(x.frame,18);A.equal(x.target,null);A.ok(surfaces.includes(x.mode));
 const done=x.op==='prismDeltaEnd';A.ok(done||x.op==='prismDelta');
 A.equal(x.method,done?'end':methods[methods.indexOf(x.method)]);
 A.deepEqual(x.recipe,done?[]:channels(x.method));A.deepEqual(x.meter,x.mode==='signed'?meter():null);
 const pos=done?methods.length:methods.indexOf(x.method);
 if(pos===0)A.equal(x.before,null);
 else{
  A.ok(x.before&&x.before.comp>0&&x.before.source>0&&x.before.mode===x.mode&&x.before.method===methods[pos-1]);
  A.equal(path.basename(x.before.output),key(x.mode,x.before.method)+'.png');
  A.equal(x.before.layers.length,channels(x.before.method).length);A.ok(x.before.bytes>48);
  A.deepEqual(x.oldRecipe,channels(x.before.method));A.equal(x.before.epoch,x.epoch);
 }
 if(!done)A.equal(path.basename(x.output),key(x.mode,x.method)+'.png');
 const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
 return stem.replace(anchor,()=>"if(x.op==='prismDelta'||x.op==='prismDeltaEnd')result=("+experiment.toString()+')(x,g,p,c,chart,guard);else '+anchor);
}
// ES3. Neither the original shot nor any of its layers is adjusted. A
// successful render is never replayed if its PNG is late or absent.
function experiment(x,g,p,c,chart,guard){
 function ok(q,text){if(!q)throw Error(text);}
 var token=x.tag+' delta '+x.mode,base=x.before,d,src,meter=null,z,mark,fx='ADBE Effect Parade';
 var old=x.oldRecipe,i,j,handles=[],reads=[],blend=BlendingMode,ending=x.op==='prismDeltaEnd',dest,folder;
 ok(p.bitsPerChannel===32&&c.numLayers===1&&c.id===x.ids.shot&&chart.id===x.ids.chart&&x.target===null,'wrong trial source');
 if(!ending){
  dest=new File(x.output);folder=new Folder(x.proof);
  ok(dest.parent.fsName===folder.fsName&&folder.exists&&!dest.exists&&/^[a-z0-9-]+\.png$/.test(dest.name),'unavailable output');
 }
 function code(s){return token+' '+s;}
 function confirmShot(){
  // AE may focus the new private comp. Re-establish the original viewer
  // only after verifying the exact comp we just created, never another one.
  if(!p.activeItem||p.activeItem.id!==c.id){
   ok(d&&d.id!==c.id&&d.name===token&&d.comment===token&&(!p.activeItem||p.activeItem.id===d.id),'unexpected active composition');
   c.openInViewer().setActive();
  }
  ok(p.activeItem&&p.activeItem.id===c.id,'original trial viewer unavailable');
  ok(Math.abs(c.time-18/30)<.0000001,'trial shot cursor changed '+c.time);
  ok(p.bitsPerChannel===32,'trial color depth changed');
  guard();
 }
 function prop(f,n){return f.property(f.matchName+'-'+('000'+n).slice(-4));}
 function same(a,b){if(typeof b==='number')return typeof a==='number'&&Math.abs(a-b)<.00001;
  return a.length===2&&a[0]===b[0]&&a[1]===b[1];}
 function surface(){
  var masks=src.property('ADBE Mask Parade');
  ok(src.enabled&&src.source.id===chart.id&&src.index===d.numLayers&&src.comment===code('source')&&
   !src.adjustmentLayer&&!src.locked&&src.property(fx).numProperties===0,'changed survey source');
  ok(masks.numProperties===(x.mode==='edge'?1:0),'changed survey mask');
  if(x.mode==='edge')ok(masks.property(1).maskMode===MaskMode.ADD&&masks.property(1).name===code('edge'),'wrong edge');
 }
 function check(l,r,name){
  ok(l&&l.enabled&&l.adjustmentLayer&&!l.locked&&l.source.id===chart.id&&l.comment===code(name)&&
   l.name===l.comment&&l.containingComp.id===d.id&&!l.preserveTransparency&&l.blendingMode===blend[r.blend],'changed survey adjustment');
  var root=l.property(fx),a,b,f,w,h,n,entry,values=[];
  ok(root.numProperties===r.effects.length,'wrong chain length');
  for(a=0;a<r.effects.length;a++){
   entry=r.effects[a];f=root.property(a+1);
   ok(f.matchName===entry.match&&f.enabled,'wrong channel effect');
   for(b=0;b<entry.values.length;b++){
    w=entry.values[b];n=prop(f,w[0]);h=n.value;
    ok(!n.numKeys&&(!n.canSetExpression||!n.expressionEnabled)&&same(h,w[1]),'changed channel coefficient '+entry.match+' '+w[0]);
    values.push(h);
   }
  }
  return values;
 }
 function install(r,name){
  var q=d.layers.add(chart),a,b,f,w,entry;
  q.comment=code(name);q.name=q.comment;q.adjustmentLayer=true;q.preserveTransparency=false;
  ok(blend[r.blend]!==undefined,'missing mode');q.blendingMode=blend[r.blend];
  if(meter)q.moveAfter(meter);
  for(a=0;a<r.effects.length;a++){
   entry=r.effects[a];ok(q.property(fx).canAddProperty(entry.match),'unsupported '+entry.match);
   f=q.property(fx).addProperty(entry.match);ok(f&&f.matchName===entry.match,'wrong effect');
   for(b=0;b<entry.values.length;b++){w=entry.values[b];prop(f,w[0]).setValue(w[1]);}
  }
  return q;
 }
 function owned(id){
  for(var k=1;k<=d.numLayers;k++)if(d.layer(k).id===id)return d.layer(k);
  throw Error('missing survey layer '+id);
 }
 if(!base){
  ok(!ending&&x.method==='raw','expected neutral base');
  d=p.items.addComp(token,384,192,1,36/30,30);d.comment=token;d.resolutionFactor=[1,1];d.time=18/30;
  // Refer to the marked color chart directly. Nesting the active shot can
  // move its linked CTI to zero as the survey comp is constructed.
  src=d.layers.add(chart);src.comment=code('source');src.name=src.comment;
  if(x.mode==='edge'){
   var ms=src.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),s=new Shape();
   s.vertices=[[48,-192],[336,-192],[336,384],[48,384]];s.closed=true;
   s.inTangents=[[0,0],[0,0],[0,0],[0,0]];s.outTangents=[[0,0],[0,0],[0,0],[0,0]];
   ms.name=code('edge');ms.property('ADBE Mask Shape').setValue(s);ms.property('ADBE Mask Feather').setValue([3,3]);ms.maskMode=MaskMode.ADD;
  }
  if(x.meter)meter=install(x.meter,'readout');
 }else{
  var prior=new File(base.output);
  ok(prior.exists&&prior.length===base.bytes&&prior.parent.fsName===(new Folder(x.proof)).fsName,'unverified previous capture');
  d=p.itemByID(base.comp);
  ok(d&&d.id!==c.id&&d.id!==chart.id&&d.id!==x.ids.view&&d.comment===token&&d.name===token&&
   d.numLayers===1+old.length+(x.meter?1:0)&&d.width===384&&d.height===192,'wrong private comp');
  src=owned(base.source);surface();
  if(x.meter){meter=owned(base.meter);ok(meter.index===1,'wrong readout order');check(meter,x.meter,'readout');}
  for(i=0;i<old.length;i++){
   z=owned(base.layers[i]);ok(z.index===old.length-i+(x.meter?1:0),'wrong adjustment order');
   check(z,old[i],base.method+' '+i);
  }
  for(i=old.length-1;i>=0;i--)owned(base.layers[i]).remove();
 }
 surface();
 if(ending){
  ok(base.method==='again'&&base.layers.length===0&&d.numLayers===(meter?2:1),'expected removal control');
  confirmShot();
  return {closed:true,comp:d.id,source:src.id,epoch:g.DoveRustHost.epoch(),mode:x.mode,count:d.numLayers};
 }
 ok(!dest.exists,'output appeared while preparing survey');
 for(i=0;i<x.recipe.length;i++){
  z=install(x.recipe[i],x.method+' '+i);handles.push(z.id);
 }
 for(i=0;i<handles.length;i++){
  z=owned(handles[i]);ok(z.index===handles.length-i+(meter?1:0),'wrong shift order');
  reads.push(check(z,x.recipe[i],x.method+' '+i));
 }
 var proof=meter?check(meter,x.meter,'readout'):[];
 surface();confirmShot();
 d.saveFrameToPng(18/30,dest);
 return {comp:d.id,source:src.id,plate:c.id,input:src.source.id,meter:meter?meter.id:0,method:x.method,mode:x.mode,frame:18,
  layers:handles,bindings:reads,readout:proof,output:dest.fsName,bytes:dest.length,epoch:g.DoveRustHost.epoch(),bits:p.bitsPerChannel};
}

function verify(x,r){
 A.equal(r.epoch,x.epoch);A.equal(r.mode,x.mode);
 const prior=x.before;
 if(prior){A.equal(r.comp,prior.comp);A.equal(r.source,prior.source);}
 if(x.op==='prismDeltaEnd'){A.ok(r.closed);A.equal(r.count,x.meter?2:1);return;}
 A.equal(r.plate,x.ids.shot);A.equal(r.input,x.ids.chart);A.ok(r.comp>0&&r.source>0&&r.comp!==r.plate&&r.comp!==x.ids.chart);
 A.equal(r.frame,18);A.equal(r.bits,32);A.equal(r.method,x.method);A.equal(path.resolve(r.output).toLowerCase(),path.resolve(x.output).toLowerCase());
 A.equal(!!r.meter,x.mode==='signed');if(prior)A.equal(r.meter,prior.meter);
 const wanted=channels(x.method);A.deepEqual(x.recipe,wanted);A.equal(r.bindings.length,wanted.length);
 const validate=(spec,bindings)=>{
  const fields=spec.effects.flatMap(v=>v.values.map(z=>z[1]));A.equal(fields.length,bindings.length);
  fields.forEach((v,i)=>typeof v==='number'?A.ok(Math.abs(v-bindings[i])<.00001):A.deepEqual(bindings[i],v));
 };
 wanted.forEach((u,i)=>validate(u,r.bindings[i]));
 if(r.meter)validate(meter(),r.readout);else A.deepEqual(r.readout,[]);
 A.equal(new Set([r.source,...r.layers]).size,wanted.length+1);A.equal(r.layers.length,wanted.length);
 A.ok(r.layers.every(id=>id>0&&id!==r.meter&&!prior?.layers.includes(id)));
}
function signal(mode,method,samples){
 const raw=samples.raw,pic=samples[method],kind=method.split('-')[1],prefix=method.split('-')[0];
 A.ok(raw&&pic&&raw.width===384&&raw.height===192&&raw.depth===16&&pic.depth===16);
 const test=kind==='lens'?'stock-lens':'stock-side',goal=samples[test]||pic;
 const rgb=[0,0,0],peak=[0,0,0],changed=[0,0,0],separate=[0,0,0];
 const target=kind==='lens'?[0,1]:kind==='side'?[0,2]:kind==='red'?[0]:kind==='blue'?[2]:[];
 const either=kind==='side'&&prefix!=='stock',size=384*192;
 function color(frame,n,j){return frame.data[frame.channels*n+j];}
 const linear=x=>[0,1,2].map(j=>+(10*color(pic,96*384+x,j)/65535-.5).toFixed(7));
 for(let n=0;n<size;n++)for(let j=0;j<3;j++){
  const v=color(pic,n,j),u=color(raw,n,j),difference=Math.abs(v-u);
  if(difference>2)changed[j]++;
  peak[j]=Math.max(peak[j],difference);
  rgb[j]+=Math.abs(v-color(target.includes(j)?goal:raw,n,j));
  if(either){
   const base=j===0?samples[prefix+'-red']:j===2?samples[prefix+'-blue']:raw;
   separate[j]=Math.max(separate[j],Math.abs(v-color(base,n,j)));
  }
 }
 return {delta:metric.compare(raw,pic),changed,peak,separate:either?separate:null,
  target,rgb:rgb.map(n=>+(n*255/size/65535).toFixed(7)),high:mode==='signed'?linear(240):null,negative:mode==='signed'?linear(336):null};
}
function flags(mode,method,q){
 const hints=[],zero=method.endsWith('-zero');
 if(q.delta.worst>2/65535+.0000001)hints.push('透明度偏离原图');
 if(zero&&(q.delta.different||q.peak.some(v=>v>2)))hints.push('零位移有残差');
 if(mode!=='edge'){
  if(q.target.some(j=>q.changed[j]===0))hints.push('目标通道未出现色差');
  if(q.changed.some((v,j)=>v>0&&!q.target.includes(j)))hints.push('原位通道被改动');
  if(q.separate?.some(v=>v>2))hints.push('两色叠加改变了单独通道');
 }
 if(mode==='signed'){
  if(q.high.some((v,i)=>Math.abs(v-[3,2.48,1.84][i])>.0006))hints.push('高光常量区失真');
  if(q.negative.some((v,i)=>Math.abs(v-[-.25,-.205,-.15][i])>.0006))hints.push('负值常量区失真');
 }
 return hints;
}
async function run(api){
 const {plan,env,report,check,loc,invoke,delay,record,flag}=api;
 A.deepEqual(plan,options('prism-delta'));A.equal(env.beforeBits,32);A.equal(env.target,null);
 for(const mode of plan.modes){
  const images={};let before=null;await check();
  for(const method of [...plan.methods,'end']){
   const done=method==='end',id=key(mode,method),op=done?'prismDeltaEnd':'prismDelta';
   const fields={mode,method,frame:18,before,recipe:done?[]:channels(method),oldRecipe:before?channels(before.method):[],meter:mode==='signed'?meter():null};
   if(!done){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
   const ack=await invoke(op,fields);verify({...env,...fields,op},ack);
   if(done)break;
   const {image,summary}=await stableFile(fields.output,delay);A.equal(summary.pngDepth,16);report.frames++;
   summary.bytesAtReply=ack.bytes;images[method]=image;
   const q=signal(mode,method,images),issues=flags(mode,method,q);
   if(method==='raw'){
    if(mode!=='signed')metric.baseline(mode,18,summary,32);
    A.equal(issues.length,0,'unreliable source calibration');
   }
   if(method==='again')A.deepEqual(image.data,images.raw.data,'removed adjustments did not restore the exact source');
   const row={id,method,mode,summary,receipt:ack,...q,issues};
   report.items.push(row);record(id,row);
   for(const why of issues)flag(id,why);
   before={comp:ack.comp,source:ack.source,meter:ack.meter,layers:ack.layers,method,mode,epoch:env.epoch,output:ack.output,bytes:summary.bytes};
  }
  await check();console.log('prism-delta',mode,report.frames,report.issues.length);
 }
}
module.exports={options,channels,meter,key,source,experiment,verify,signal,flags,run};

