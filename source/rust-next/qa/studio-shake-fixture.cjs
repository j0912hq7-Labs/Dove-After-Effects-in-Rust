'use strict';
// Fixture fragments are executable only through qa/native-lib.cjs's copied-project probe.
// Host path controls, ownership and the per-operation ledger live in studio-shake-native.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {make}=require('./audio-fixture.cjs'),wav=require('./audio-assets.cjs'),d=require('./studio-assets.cjs');
const S=require('../Dove/js/shake-math.js'),P=require('../Dove/js/peak-time.js');
const fields=Object.keys(S.defaults());
const quote=v=>JSON.stringify(v).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const plans={switches:['s0b0','s1b0','s0b1','s1b1'],axes:['s1b0'],envelope:['s1b1'],undo:['s1b0'],motion5:['s1b1'],motionundo:['s1b0']};
function args(argv){
 const [run,op,tag,group]=argv;
 a.equal(argv.length,4);a.equal(run,'ae501');a(['run','status','peek'].includes(op));
 a.match(tag,/^[a-z][a-z0-9-]{1,13}$/);a(Object.hasOwn(plans,group));
 return {run,op,tag,group,cards:plans[group].map(key=>({key,shake:key[1]==='1',beat:key[3]==='1'}))};
}
function paths(cfg,{run,tag},create=false){
 a.equal(run,'ae501');a.equal(cfg.run,run);a.equal(cfg.proof,path.join(cfg.output,'pending'));
 a.equal(cfg.fixture,path.join(cfg.output,'fixture.aep'));a.match(cfg.content,/^[0-9a-f]{8}$/);
 a.equal(path.basename(cfg.extension),'DoveRustLab_'+run);a.match(tag,/^[a-z][a-z0-9-]{1,13}$/);
 const parts=['pending','studio-shake',cfg.content,tag], folder=path.join(cfg.output,...parts);
 if(create||fs.existsSync(folder))d.child(cfg.output,parts,create);
 return {folder,context:path.join(folder,'context.json'),report:path.join(folder,'report.json'),pause:path.join(folder,'pause.txt'),
  lock:path.join(cfg.output,'studio-operation.lock'),file:key=>path.join(folder,'audio',key+'.wav')};
}
function stage(home){
 const digests={},root=d.child(home.folder,['audio'],true);
 for(const name of ['lead','guide']){
  const data=wav.build(name);a.equal(data.length,4032044);
  const file=home.file(name);a.equal(path.dirname(file),root);a(!fs.existsSync(file));
  wav.ensureFile(file,data);digests[name]=wav.sha(data);
 }
 return digests;
}
function verifyInputs(home,digests){
 d.child(home.folder,['audio']);
 for(const name of ['lead','guide']){
  const file=home.file(name);a.equal(d.regular(file).size,4032044);
  a.equal(d.sha(fs.readFileSync(file)),digests[name]);
 }
}
// Serialized as ES3. A disabled property can retain old expression text, so
// presence of text is not proof that AE is moving the image.
function sampleOutput(p,g,m,fields){
 if(m.engine!=='live'||!m.assets||!m.assets.output)throw Error('unsupported output engine');
 var output=p.itemByID(m.assets.output),post=null,i,j,effects,tf=null,cp=null,tile=null;
 if(!output||!(output instanceof CompItem)||output.width!==640||output.height!==360||Math.abs(output.frameDuration-1/30)>0.000001)throw Error('changed output');
 for(i=1;i<=output.numLayers;i++){
  if(output.layer(i).name==='Dove \u00b7 \u540e\u671f'){
   if(post)throw Error('ambiguous post');
   post=output.layer(i);
  }
 }
 if(!post)throw Error('missing post');
 effects=post.property('ADBE Effect Parade');
 for(i=1;i<=effects.numProperties;i++){
  var e=effects.property(i);
  if(e.name==='Dove \u6296\u52a8')tf=e;
  if(e.name==='Dove \u6296\u52a8\u900f\u89c6')cp=e;
  if(e.name==='Dove \u6296\u52a8\u8865\u8fb9')tile=e;
 }
 if(!tf||tf.matchName!=='ADBE Geometry2')throw Error('missing shake transform');
 var row={pixels:[output.width,output.height],out:output.id,post:post.id,on:!!post.enabled,position:!!tf.enabled,
    corners:!!(cp&&cp.enabled),hasCorners:!!cp,tile:!!(tile&&tile.enabled),params:{},values:[],expressions:[],
    smooth:m.data?true:false,master:m.params.master,flash:m.params.flash,bloom:m.params.bloom,
    shakePeak:typeof m.peak==='number'?m.peak:(m.build===g.DoveBuild&&typeof m.anchor==='number'?m.anchor:null)};
 for(i=0;i<fields.length;i++)row.params[fields[i]]=m.params[fields[i]];
 if(typeof m.params.shakeLoop==='number')row.params.shakeLoop=m.params.shakeLoop;
 if(typeof m.params.shakeIso==='number')row.params.shakeIso=m.params.shakeIso;
 if(m.params.shakeMotion)row.params.shakeMotion=m.params.shakeMotion;
 if(!tf.enabled)return row;
 var props=[tf.property('ADBE Geometry2-0002'),tf.property('ADBE Geometry2-0003'),tf.property('ADBE Geometry2-0007')];
 if(cp&&cp.enabled)for(i=1;i<=4;i++)props.push(cp.property('ADBE Corner Pin-000'+i));
 for(j=0;j<props.length;j++){
  if(!props[j]||!props[j].expressionEnabled||props[j].expressionError)throw Error('invalid shake expression '+j);
  row.expressions.push(props[j].expression);
 }
 for(i=-2;i<=24;i++){
  var frame=Math.round(m.window[0]*30)+i/2,values=[];
  for(j=0;j<props.length;j++)values.push(props[j].valueAtTime(frame/30,false));
  row.values.push({frame:frame,values:values});
 }
 return row;
}
function replaceOnce(src,old,next){
 a(src.includes(old)&&src.indexOf(old)===src.lastIndexOf(old),'fixture contract changed: '+old);return src.replace(old,()=>next);
}
function fixture(cfg,opt,card,home){
 a(plans[opt.group].includes(card.key));
 const source=make(opt.run,'v2-mix-exact',cfg.content,home.file);
 const name='__DoveShakeQA_'+opt.run+'_'+opt.tag+'_'+card.key,mark=name+' @ '+cfg.content;
 const adapt=src=>src.replaceAll(source.name,name).replace('Dove Audio QA ','Dove Shake QA ');
 const header='if(g.DoveContent!=='+quote(cfg.content)+'||c.numLayers!==47||p.renderQueue.rendering||app.version!=="27.0x78")throw Error("fixture context changed");\n';
 let read=adapt(source.read);
 read=replaceOnce(read,'shake:meta.params.shake,','measurement:sampleOutput(p,g,meta,'+quote(fields)+'),');
 read=replaceOnce(read,'return {id:qa?qa.id:null,','return {epoch:g.DoveRustHost.epoch(),dirty:!!p.dirty,rootId:c.id,rootTime:origTime,root:baseline,rootResolution:c.resolutionFactor,items:p.numItems,bpc:p.bitsPerChannel,space:p.workingSpace,id:qa?qa.id:null,');
 read=header+sampleOutput.toString()+'\n'+read;
 const guard=(epoch,active)=>header+'if(g.DoveRustHost.epoch()!=='+quote(epoch)+'||!p.activeItem||p.activeItem.id!=='+quote(active)+')throw Error("changed generation or active composition");\n';
 function create(epoch,active,comment){
  a(Number.isSafeInteger(active));if(active!==2)a(String(comment).startsWith('__DoveShakeQA_'+opt.run+'_'+opt.tag+'_')&&comment.endsWith(' @ '+cfg.content));
  const prior=active===2?'if(p.dirty)throw Error("unsaved fixture root");':'if(p.activeItem.comment!=='+quote(comment)+')throw Error("prior ownership changed");';
  return guard(epoch,active)+prior+adapt(source.create);
 }
 function local(state,op,file,frame){
  a.equal(state.active,state.id);a.equal(state.name,name);a.equal(state.activeComment,mark);
  a.equal(state.live.length,1);a(state.id>2);
  const t=state.live[0];a(t.id>0&&t.uid&&t.preset==='flash');a.equal(t.measurement.params.shakeOn,1);
  const checks=guard(state.epoch,state.id)+adapt(source.requireCase)+'\nif(qa.id!==p.activeItem.id||qa.numLayers!==5||Math.round(qa.time/qa.frameDuration)!==153)throw Error("unexpected target");'+
    'var target=null;for(i=1;i<=qa.numLayers;i++)if(qa.layer(i).id==='+quote(t.id)+')target=qa.layer(i);'+
    'if(!target||!target.enabled||!g.DoveBridge.isBridge(target))throw Error("target unavailable");'+
    'var mm=g.DoveBridge.metadata(target);if(mm.uid!=='+quote(t.uid)+'||mm.preset!=="flash"||mm.params.shakeOn!==1||mm.params.shakeEnv!=='+quote(t.measurement.params.shakeEnv)+'||mm.params.shakeAmp!=='+quote(t.measurement.params.shakeAmp)+
    (opt.group==='motion5'||opt.group==='motionundo'?'||Number(mm.params.shakeIso||0)!=='+quote(t.measurement.params.shakeIso||0)+'||Number(mm.params.shakeLoop||0)!=='+quote(t.measurement.params.shakeLoop||0):'')+')throw Error("identity or parameter changed");\n';
  if(op==='png'){
   const periodic=opt.group==='motion5';
   a(periodic||opt.group==='axes');a.equal(frame,periodic?155:153);
   a.equal(path.dirname(file),home.folder);a.match(path.basename(file),periodic?/^axis-(reference|loop|x|y|z|restore)\.png$/:/^axis-(off|half|full)\.png$/);a(!fs.existsSync(file));
   return checks+'var dst=new File('+quote(file.replace(/\\/g,'/'))+');if(dst.exists)throw Error("frame exists");qa.saveFrameToPng('+frame+'*qa.frameDuration,dst);return {frame:'+frame+',id:qa.id,uid:mm.uid};';
  }
  a(['undo','motionundo'].includes(opt.group));a(['undo','redo'].includes(op));
  const cmd=op==='undo'?16:2035;
  return checks+'var viewer=qa.openInViewer();if(!viewer||viewer.setActive()===false)throw Error("viewer unavailable");app.executeCommand('+cmd+');return {command:'+cmd+'};';
 }
 return {read,create,local,mark,name};
}
module.exports={S,P,plans,fields,args,paths,stage,verifyInputs,fixture,sampleOutput};
