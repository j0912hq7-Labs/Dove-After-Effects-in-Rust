'use strict';
// Calibration of the 16 bpc AE compositor with only AVLayers and AE effects.
// This experiment imports no footage and does not call the V8 code.
const {A,fs,path,child,sha}=require('./legacy-plan.cjs');
const bpc=require('./legacy-bpc-host.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
const opacity={half:50,edge:100,a175:17.5,a25:25,a75:75,a99:99,opaque:100};
// feed, map, adjustment, Shift > Alpha, matte (0 none, 1 Alpha, 2 Luma), opacity, EV, red offset.
// Keep readout of the source independent from the collapsed output group.
const profiles={
 raw:[1,0,0,0,0,100,0,0],plate:[1,0,0,0,0,100,0,0],
 pass:[1,0,1,0,0,100,0,0],direct:[1,0,1,0,0,100,0,.25],
 map:[0,1,0,0,0,100,0,0],mask:[0,1,0,1,0,100,0,0],
 neutral:[1,0,1,1,1,100,0,0],red:[1,0,1,1,1,100,0,1],
 ev:[1,0,1,1,1,100,.5,0],weak:[1,0,1,1,1,100,0,.175],
 fade:[1,0,1,1,1,17.5,0,1],luma:[1,0,1,0,2,100,0,1],
 zero:[1,0,1,0,2,0,0,1],off:[1,0,0,0,2,100,0,1],
 again:[1,0,0,0,0,100,0,0],bare:[1,0,0,0,0,100,0,0]
};
function options(group){
 A.match(group,/^prism8r(?:-pilot|-fractions)?$/);
 const modes=Object.keys(opacity).filter(name=>group==='prism8r'||((group==='prism8r-pilot')===['half','edge'].includes(name)));
 return {group,depths:[16],modes,methods:Object.keys(profiles),version:1,
  hash:sha(Buffer.from(experiment.toString()+JSON.stringify({profiles,opacity})))};
}
function key(x){return ['round',x.beforeBits,x.surface,x.method].join('-');}
function source(x){
 A.ok(x.target===null);
 A.ok(['status','create','restore','check','depth','prismRound','prismRoundEnd'].includes(x.op));
 const stem=bpc.source(x);
 if(!['prismRound','prismRoundEnd'].includes(x.op))return stem;
 const plan=options(x.survey),last=x.op==='prismRoundEnd',i=last?plan.methods.length:plan.methods.indexOf(x.method);
 A.ok(last?x.method==='end':i>=0);A.equal(x.beforeBits,16);A.ok(plan.modes.includes(x.surface));
 A.equal(x.frame,18);A.equal(x.strength,opacity[x.surface]);A.deepEqual(x.values,profiles[x.method]||null);
 A.equal(x.version,1);A.equal(x.hash,plan.hash);A.ok(x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
 if(!i)A.equal(x.before,null);
 else{
  const b=x.before;A.equal(b.epoch,x.epoch);A.equal(b.hash,x.hash);A.equal(b.surface,x.surface);A.equal(b.bits,x.beforeBits);
  A.equal(b.method,plan.methods[i-1]);A.equal(b.plate,x.ids.shot);A.equal(b.chart,x.ids.chart);
  A.deepEqual(b.values,profiles[b.method]);A.equal(b.strength,x.strength);
  A.ok(b.graph>0&&b.comp>0&&b.comp!==b.graph&&b.art>0&&b.bytes>48);
  A.equal(path.basename(b.output),key({...x,method:b.method})+'.png');
  A.equal(path.resolve(path.dirname(b.output)).toLowerCase(),path.resolve(x.proof).toLowerCase());
 }
 if(last)A.ok(!x.output);
 else A.equal(path.resolve(x.output).toLowerCase(),path.resolve(x.proof,key(x)+'.png').toLowerCase());
 const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
 return stem.replace(anchor,()=>"if(x.op==='prismRound'||x.op==='prismRoundEnd')result=("+experiment.toString()+')(x,p,c,chart,guard);else '+anchor)
  .replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
function experiment(x,p,c,chart,guard){
 function ok(v,e){if(!v)throw Error(e);}
 function same(a,b){return Math.abs(a-b)<.0001;}
 function near(a,b){var i;if(!a||a.length<b.length)return false;for(i=0;i<b.length;i++)if(!same(a[i],b[i]))return false;return true;}
 var before=x.before,done=x.op==='prismRoundEnd',edge=x.surface==='edge';
 var token=x.tag+' round16 '+x.surface,ou,d,art,src,feed,collector,host,matte,ex,ev,shift,ramp,mask,shape,f;
 var output,folder,root='ADBE Effect Parade',i,b=before,delta=32768/(1+384*384);
 // Linear ramp projects (x,y) to (x+384*y)/32768 for the first 32769 samples.
 // Count actual distinct codes from the PNG. Never infer precision from settings.
 var start=[.5,.5],end=[.5+delta,.5+384*delta];
 ok(c.id===x.ids.shot&&c.numLayers===1&&chart.id===x.ids.chart&&x.target===null&&!p.renderQueue.rendering,'wrong test context');
 ok(x.frame===18&&x.beforeBits===16&&p.bitsPerChannel===16&&x.version===1,'wrong depth or timing');
 if(!done){
  output=new File(x.output);folder=new Folder(x.proof);
  ok(folder.exists&&output.parent.fsName===folder.fsName&&!output.exists&&/^[a-z0-9-]+\.png$/.test(output.name),'unavailable output');
 }
 function make(label){
  var v=p.items.addComp(token+label,384,192,1,36/30,30);
  v.comment=token+label;v.resolutionFactor=[1,1];v.time=18/30;return v;
 }
 function checkComp(v,label,n){
  ok(v instanceof CompItem&&v.id!==chart.id&&v.id!==c.id&&v.name===token+label&&v.comment===token+label&&v.numLayers===n&&
    v.width===384&&v.height===192&&same(v.frameDuration,1/30)&&same(v.duration,36/30)&&same(v.pixelAspect,1)&&
    v.resolutionFactor[0]===1&&v.resolutionFactor[1]===1,'wrong control comp '+label);
 }
 function op(l){return l.property('ADBE Transform Group').property('ADBE Opacity');}
 function tag(l,label){
  l.comment=token+label;l.name=l.comment;l.motionBlur=false;
  l.inPoint=0;l.startTime=0;l.outPoint=36/30;op(l).setValue(100);return l;
 }
 function layer(o,id,index,label,source,adj,effects){
  var l=o.layer(index);
  ok(l.id===id&&l.source.id===source&&l.comment===token+label&&l.name===token+label&&l.containingComp.id===o.id&&
    !l.locked&&!l.parent&&!l.solo&&!l.guideLayer&&!l.threeDLayer&&!l.motionBlur&&
    l.adjustmentLayer===adj&&l.property(root).numProperties===effects&&
    same(l.inPoint,0)&&same(l.startTime,0)&&same(l.outPoint,36/30)&&same(l.stretch,100)&&
    op(l).numKeys===0&&!op(l).expression&&!l.timeRemapEnabled,'wrong test layer '+label);
  return l;
 }
 function effect(l,n,name,tail){
  var z=l.property(root).property(n);ok(z.matchName===name&&z.name===token+' '+name+(tail||''),'wrong effect '+name);return z;
 }
 function add(l,name){var z=l.property(root).addProperty(name);z.name=token+' '+name;return z;}
 function spot(z,n){return z.property(z.matchName+'-'+('000'+n).slice(-4));}
 function set(z,n,v){var a=spot(z,n);ok(!a.numKeys&&!a.expression,'edited '+z.matchName);a.setValue(v);}
 function val(z,n){var a=spot(z,n);ok(!a.numKeys&&!a.expression,'edited '+z.matchName);return a.value;}
 function screen(){
  ok(!p.renderQueue.rendering,'render started');
  if(!p.activeItem||p.activeItem.id!==c.id){
   ok(!p.activeItem||p.activeItem.id===d.id||p.activeItem.id===ou.id||p.activeItem.id===art.id,'external viewer');
   c.openInViewer().setActive();
  }
  guard();
 }
 if(b){
  ok(b.epoch===x.epoch&&b.bits===p.bitsPerChannel&&b.hash===x.hash&&b.plate===c.id&&b.chart===chart.id&&
    b.comp!==b.graph&&b.surface===x.surface&&b.strength===x.strength,'wrong receipt');
  d=p.itemByID(b.comp);ou=p.itemByID(b.graph);art=p.itemByID(b.art);
  var prior=new File(b.output);
  ok(prior.exists&&prior.length===b.bytes&&prior.parent.fsName===new Folder(x.proof).fsName,'incomplete prior frame');
 }else{
  ok(x.method==='raw'&&!done,'missing baseline');
  ou=make(' out');d=make(' screen');art=make(' art');
  src=tag(art.layers.add(chart),' source');op(src).setValue(x.strength);
  if(edge){
   mask=src.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');mask.name=token+' edge';
   shape=new Shape();shape.vertices=[[48,-192],[336,-192],[336,384],[48,384]];
   shape.inTangents=[[0,0],[0,0],[0,0],[0,0]];shape.outTangents=[[0,0],[0,0],[0,0],[0,0]];shape.closed=true;
   mask.property('ADBE Mask Shape').setValue(shape);mask.property('ADBE Mask Feather').setValue([3,3]);mask.maskMode=MaskMode.ADD;
  }
  feed=tag(ou.layers.add(art),' feed');
  matte=tag(ou.layers.addSolid([1,1,1],token+' white',384,192,1,36/30),' matte');matte.enabled=false;
  ramp=add(matte,'ADBE Ramp');set(ramp,1,start);set(ramp,2,[0,0,0,1]);set(ramp,3,end);set(ramp,4,[1,1,1,1]);set(ramp,5,1);
  shift=add(matte,'ADBE Shift Channels');shift.enabled=false;set(shift,1,2);set(shift,2,2);set(shift,3,3);set(shift,4,4);
  collector=tag(ou.layers.add(matte.source),' native');collector.enabled=false;collector.adjustmentLayer=true;
  ex=add(collector,'ADBE Exposure2');set(ex,1,2);set(ex,22,1);set(ex,9,0);set(ex,14,0);set(ex,19,0);
  ev=add(collector,'ADBE Exposure2');ev.name=token+' ADBE Exposure2 EV';ev.enabled=false;set(ev,1,1);set(ev,22,1);set(ev,3,0);set(ev,4,0);
  host=tag(d.layers.add(ou),' host');host.collapseTransformation=true;
 }
 checkComp(d,' screen',1);checkComp(ou,' out',3);checkComp(art,' art',1);
 ok(ou.id!==d.id&&ou.id!==art.id&&d.id!==art.id,'comp identity');
 src=layer(art,b?b.source:src.id,1,' source',chart.id,false,0);
 host=layer(d,b?b.host:host.id,1,' host',ou.id,false,0);
 feed=layer(ou,b?b.feed:feed.id,3,' feed',art.id,false,0);
 matte=layer(ou,b?b.matte:matte.id,2,' matte',b?b.white:matte.source.id,false,2);
 collector=layer(ou,b?b.collector:collector.id,1,' native',matte.source.id,true,2);
 ok(host.collapseTransformation&&host.enabled&&src.enabled&&same(op(src).value,x.strength)&&
   same(op(feed).value,100)&&same(op(host).value,100)&&same(op(matte).value,100),'input changed');
 mask=src.property('ADBE Mask Parade');ok(mask.numProperties===(edge?1:0),'input mask count');
 if(edge)ok(mask.property(1).name===token+' edge'&&mask.property(1).maskMode===MaskMode.ADD&&
   near(mask.property(1).property('ADBE Mask Feather').value,[3,3]),'input matte changed');
 ramp=effect(matte,1,'ADBE Ramp');shift=effect(matte,2,'ADBE Shift Channels');ex=effect(collector,1,'ADBE Exposure2');ev=effect(collector,2,'ADBE Exposure2',' EV');
 ok(ramp.enabled&&val(ev,1)===1&&val(ev,22)===1&&same(val(ev,4),0)&&val(ex,1)===2&&near(val(ramp,1),start)&&near(val(ramp,2),[0,0,0])&&near(val(ramp,3),end)&&
    near(val(ramp,4),[1,1,1])&&val(ramp,5)===1&&val(shift,1)===2&&val(shift,2)===2&&val(shift,3)===3&&val(shift,4)===4&&
    val(ex,22)===1&&val(ex,14)===0&&val(ex,19)===0,'native inputs changed');
 function verify(a,phase){
  ok(feed.enabled===!!a[0]&&matte.enabled===!!a[1]&&collector.enabled===!!a[2]&&shift.enabled===!!a[3]&&
    !!collector.hasTrackMatte===!!a[4]&&same(op(collector).value,a[5]),'native layer switches changed');
  if(a[4])ok(collector.trackMatteLayer.id===matte.id&&matte.isTrackMatte&&collector.trackMatteType===
    (a[4]===1?TrackMatteType.ALPHA:TrackMatteType.LUMA),'wrong matte');
  ok(ex.enabled===!a[6]&&ev.enabled===!!a[6]&&same(val(ev,3),a[6])&&same(val(ex,9),a[7]),
    'native '+phase+' '+x.method+' EV='+val(ev,3)+'/'+a[6]+' R='+val(ex,9)+'/'+a[7]+' active='+ev.enabled+'/'+ex.enabled);
 }
 if(b)verify(b.values,'before');
 screen();
 if(done){
  ok(b.method==='bare'&&!collector.enabled&&!matte.enabled&&!collector.hasTrackMatte,'not restored');
  return {closed:true,epoch:x.epoch,comp:d.id,graph:ou.id,hash:x.hash,source:src.id,plate:c.id};
 }
 var a=x.values,was=b?b.values[4]:0;
 collector.enabled=false;
 if(a[4]!==was&&collector.hasTrackMatte)collector.removeTrackMatte();
 feed.enabled=!!a[0];shift.enabled=!!a[3];
 if(a[4]&&a[4]!==was)collector.setTrackMatte(matte,a[4]===1?TrackMatteType.ALPHA:TrackMatteType.LUMA);
 matte.enabled=!!a[1];
 set(ex,9,a[7]);set(ev,3,a[6]);ex.enabled=!a[6];ev.enabled=!!a[6];op(collector).setValue(a[5]);
 collector.enabled=!!a[2];verify(a,'after');screen();
 var shown=x.method==='plate'||x.method==='bare'?art:d;
 shown.saveFrameToPng(18/30,output);
 return {epoch:x.epoch,bits:p.bitsPerChannel,method:x.method,surface:x.surface,hash:x.hash,graph:ou.id,comp:d.id,art:art.id,
  source:src.id,feed:feed.id,collector:collector.id,matte:matte.id,white:matte.source.id,host:host.id,
  chart:chart.id,plate:c.id,values:a,nativePins:[val(ex,1),val(ex,9),val(ev,1),val(ev,3),ex.enabled,ev.enabled],strength:x.strength,shown:shown.id,output:output.fsName,bytes:output.length};
}
function verify(x,r){
 A.equal(r.epoch,x.epoch);A.equal(r.hash,x.hash);A.equal(r.plate,x.ids.shot);
 if(x.before)for(const k of ['comp','graph','source'])A.equal(r[k],x.before[k],k);
 if(x.op==='prismRoundEnd'){A.equal(r.closed,true);return;}
 A.equal(r.bits,16);A.equal(r.chart,x.ids.chart);A.equal(r.method,x.method);A.equal(r.surface,x.surface);
 A.equal(r.strength,opacity[x.surface]);A.deepEqual(r.values,profiles[x.method]);
 A.deepEqual([r.nativePins[0],r.nativePins[2],r.nativePins[4],r.nativePins[5]],[2,1,!r.values[6],!!r.values[6]]);
 A.ok(Math.abs(r.nativePins[1]-r.values[7])<.0001&&Math.abs(r.nativePins[3]-r.values[6])<.0001);
 A.equal(r.shown,['plate','bare'].includes(x.method)?r.art:r.comp);
 A.equal(path.resolve(r.output).toLowerCase(),path.resolve(x.output).toLowerCase());
 if(x.before)for(const k of ['art','host','feed','matte','white','collector'])A.equal(r[k],x.before[k],k);
 for(const ids of [[r.comp,r.graph,r.art,r.plate,r.chart,r.white],[r.source,r.feed,r.collector,r.matte,r.host]]){
  A.ok(ids.every(n=>Number.isInteger(n)&&n>0));A.equal(new Set(ids).size,ids.length);
 }
}
const alpha=(img,i)=>img.channels===4?img.data[i*4+3]:65535;
const color=(img,i,k)=>img.data[i*img.channels+k];
const bucket=(o,v)=>{o[v]=(o[v]||0)+1;};
function inspect(surface,method,images,bits=16){
 const im=images[method],issues=[],total=384*192;
 A.equal(bits,16);A.equal(im.width,384);A.equal(im.height,192);A.equal(im.depth,16);
 if(method==='map'||method==='mask'){
  const counts=new Set();let lowest=65535,highest=0,backward=0,previous=-1,bad=0,delta=0;
  for(let i=0;i<total;i++){
   const x=method==='map'?color(im,i,0):alpha(im,i);
   counts.add(x);lowest=Math.min(lowest,x);highest=Math.max(highest,x);if(x<previous)backward++;
   previous=x;
   if(method==='map'){
    if(alpha(im,i)!==65535||color(im,i,1)!==x||color(im,i,2)!==x)bad++;
   }else if(x!==color(images.map,i,0))delta++;
  }
  if(bad||counts.size<256||lowest>1024||highest<64511)issues.push('原生渐变不足');
  if(delta)issues.push('红通道到透明度另有舍入');
  return {q:{unique:counts.size,lowest,highest,backward,bad,delta},issues};
 }
 const raw=method==='bare'?images.plate:images.raw;
 const changed=[0,0,0],worst=[0,0,0],peak=[0,0,0],loss=[0,0,0],columns={},bins={},maskEven=[0,0],badEven=[0,0];
 const [,,,,type]=profiles[method],codes=type===2?images.map:images.mask;
 let different=0,max=0,empty=0,solid=0,leak=0,era=0;
 for(let i=0;i<total;i++){
  const a=alpha(im,i),b=alpha(raw,i),d=a-b;
  if(!b)empty++;if(b===65535)solid++;if(!b&&a)leak++;if(!a&&b)era++;
  if(type){
   const m=type===2?color(codes,i,0):alpha(codes,i);
   const parity=((m+1)>>1)&1;maskEven[parity]++;if(d)badEven[parity]++;
  }
  if(d){different++;max=Math.max(max,Math.abs(d));bucket(columns,i%384);bucket(bins,d);}
  for(let k=0;k<3;k++){
   const c=color(im,i,k)-color(raw,i,k);
   if(c)changed[k]++;
   worst[k]=Math.max(worst[k],Math.abs(c));peak[k]=Math.max(peak[k],c);loss[k]=Math.max(loss[k],-c);
  }
 }
 if(method==='raw'){
  if(surface==='edge'){A.ok(empty&&solid&&empty+solid<total);}
  else{
   const ideal=opacity[surface]*65535/100;
   for(let i=0;i<total;i++)A.ok(Math.abs(alpha(raw,i)-ideal)<5,'raw level invalid');
  }
 }
 if(different)issues.push('原生透明度差');
 if(method!=='ev'&&(changed[1]||changed[2]))issues.push('未改通道差');
 if(['pass','plate','zero','off','neutral','again','bare'].includes(method)&&changed[0])issues.push('无偏移通道差');
 if(['red','ev','weak','fade','luma','direct'].includes(method)&&peak[0]<16)issues.push('调节未生效');
 return {q:{changed,worst,peak,loss,different,max,empty,solid,leak,era,bins,maskEven,badEven,
  columns:Object.keys(columns).length>20?Object.keys(columns).length:columns},issues};
}
async function run(api){
 const {plan,env,report,check,loc,invoke,delay,record,flag}=api;
 A.deepEqual(plan,options(plan.group));A.equal(env.beforeBits,32);A.equal(env.target,null);
 const ack=await invoke('depth',{bits:16});A.equal(ack.epoch,env.epoch);A.equal(ack.bpc,16);env.beforeBits=16;
 await check();
 for(const surface of plan.modes){
  const images={};let before=null;
  for(const method of [...plan.methods,'end']){
   const done=method==='end',op=done?'prismRoundEnd':'prismRound';
   const fields={method,surface,survey:plan.group,frame:18,strength:opacity[surface],before,version:1,hash:plan.hash,values:profiles[method]||null};
   const id=key({...env,...fields});
   if(!done){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
   const result=await invoke(op,fields);verify({...env,...fields,op},result);
   if(done)break;
   const {image,summary}=await stableFile(fields.output,delay);report.frames++;images[method]=image;
   summary.bytesAtReply=result.bytes;
   const {q,issues}=inspect(surface,method,images);
   if(method==='raw'){
    if(surface==='half'||surface==='opaque')metric.baseline(surface,18,summary,16);
    A.deepEqual(issues,[],'bad raw plate');
   }
   const row={id,method,surface,bits:16,summary,receipt:result,...q,issues};
   report.items.push(row);record(id,row);for(const why of issues)flag(id,why);
   before={...result,bytes:summary.bytes};
  }
  await check();console.log(plan.group,16,surface,report.frames,report.issues.length);
 }
}
module.exports={options,source,experiment,key,verify,inspect,run,profiles,opacity};
