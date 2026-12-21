'use strict';
// ES3 fragment for controls.probe. The wrapper requires the staged project,
// composition 2 at 2160x3840, its frame count and the selected Dove build.
// The only writable objects below are brand new footage, precomps and shots.
const {sha,inputDigest,chocolate,inputHome}=require('./studio-assets.cjs');
const a=require('node:assert/strict');
const ascii=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function fixtureTask(x) {
  var q=p.renderQueue,dt=1/30,duration=36*dt,cut=18*dt,idx,j,l,m,qa,footage,shot,mark=x.mark;
  var original=[],rq=[],here=p.activeItem,oldItems={},active=here?here.id:null;
  if(!g.DoveRustHost||g.DoveContent!==x.content||g.DoveBuild!=='com.local.dove.rust/3.4.0')throw Error('wrong build');
  var epoch=g.DoveRustHost.epoch();
  if(x.epoch&&x.epoch!==epoch)throw Error('changed project generation');
  if(q.rendering)throw Error('render queue busy');
  for(idx=1;idx<=q.numItems;idx++)rq.push([q.item(idx).comp.id,!!q.item(idx).render]);
  for(idx=1;x.action==='read'&&idx<=c.numLayers;idx++){
    l=c.layer(idx);
    var keys=[],remap,n;
    if(l.timeRemapEnabled){
      remap=l.property('ADBE Time Remapping');
      for(n=1;n<=remap.numKeys;n++)keys.push([remap.keyTime(n),remap.keyValue(n)]);
    }
    original.push([l.id,l.source?l.source.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,
      !!l.enabled,!!l.locked,!!l.selected,!!l.solo,!!l.audioEnabled,!!l.timeRemapEnabled,keys]);
  }
  function find(name,tag){
    var it,hit=null,k;
    for(k=1;k<=p.numItems;k++){
      it=p.item(k);
      if(it.name!==name&&it.comment!==tag)continue;
      if(hit||it.name!==name||it.comment!==tag||!(it instanceof CompItem)||it.id===2)throw Error('ambiguous QA item '+name);
      hit=it;
    }
    return hit;
  }
  function validItem(item,side){
    var wide=x.openGate&&side==='B';
    if(!item||item.width!==(wide?960:640)||item.height!==(wide?540:360)||Math.abs(item.frameDuration-dt)>0.000001||
        Math.abs(item.duration-duration)>0.00001||Math.abs(item.pixelAspect-1)>0.00001)throw Error('unexpected sequence or comp dimensions');
  }
  function checkedFile(f){if(!f.exists||f.length<=32)throw Error('missing staged source');return f;}
  function loadInput(side){
    var filename=x.files[side],name=x.prefix+side,tag=x.label+'source-'+side;
    var pre=find(name,tag),f=checkedFile(new File(filename)),layer,source;
    if(!pre){
      var options=new ImportOptions(f);
      options.sequence=true;
      options.forceAlphabetical=false;
      options.importAs=ImportAsType.FOOTAGE;
      source=p.importFile(options);
      if(!source||oldItems['k'+source.id]||!(source instanceof FootageItem))throw Error('no fresh footage');
      if(source.mainSource.isStill||!source.file||source.file.fsName!==f.fsName)throw Error('not the expected numbered sequence');
      source.mainSource.conformFrameRate=30;
      validItem(source,side);
      source.comment=tag+'-footage';
      pre=p.items.addComp(name,source.width,source.height,1,duration,30);pre.comment=tag;
      pre.displayStartTime=0;
      layer=pre.layers.add(source);layer.startTime=0;layer.inPoint=0;layer.outPoint=duration;
      if(layer.hasAudio)layer.audioEnabled=false;
    }
    validItem(pre,side);
    if(pre.numLayers!==1)throw Error('changed source composition');
    layer=pre.layer(1);source=layer.source;
    validItem(source,side);
    if(!(source instanceof FootageItem)||source.comment!==tag+'-footage'||!source.file||source.file.fsName!==f.fsName||
      !layer.enabled||layer.timeRemapEnabled||layer.stretch!==100||Math.abs(layer.startTime)>0.000001||
      Math.abs(layer.inPoint)>0.000001||Math.abs(layer.outPoint-duration)>0.000001)
      throw Error('changed intermediate source');
    return pre;
  }
  function place(source,side,begin,end){
    var layer=qa.layers.add(source);
    layer.name=x.name+'_'+side;
    if(x.openGate&&side==='B'){
      var tr=layer.property('ADBE Transform Group'),sc=tr.property('ADBE Scale').value,
          center=tr.property('ADBE Position').value,anchor=tr.property('ADBE Anchor Point').value;
      if(sc[0]!==100||sc[1]!==100||anchor[0]!==480||anchor[1]!==270||
          center[0]!==320||center[1]!==180)throw Error('uncalibrated camera gate');
    }
    layer.startTime=0;layer.inPoint=begin;layer.outPoint=end;
    if(layer.hasAudio)layer.audioEnabled=false;
    return layer;
  }
  qa=x.target?p.itemByID(x.target.comp):find(x.name,mark);
  if(qa&&(qa.id===2||qa.name!==x.name||qa.comment!==mark||!(qa instanceof CompItem)))throw Error('unowned QA target');
  if(x.action==='create'){
    if(qa||!here||active!==x.active||(active!==2&&String(here.comment).indexOf(x.label+'card-')!==0))throw Error('unexpected active comp or an existing shot');
    for(idx=1;idx<=p.numItems;idx++)oldItems['k'+p.item(idx).id]=true;
    app.beginUndoGroup('Dove Studio QA '+x.card);
    try{
      var sourceA=loadInput('A'),sourceB=loadInput('B');
      qa=p.items.addComp(x.name,640,360,1,duration,30);
      qa.comment=mark;qa.displayStartTime=0;qa.resolutionFactor=[1,1];
      var a=place(sourceA,'A',0,cut),b=place(sourceB,'B',cut,duration);
      if(!g.DoveCuts.isShot(a)||!g.DoveCuts.isShot(b)||g.DoveCuts.shots(qa).length!==2)throw Error('not a pair of shots');
      a.selected=false;b.selected=false;qa.time=cut;
      var viewer=qa.openInViewer();if(viewer)viewer.setActive();
    }finally{app.endUndoGroup();}
    return {comp:qa.id,mark:qa.comment,frame:Math.round(qa.time/dt),sources:[a.source.id,b.source.id]};
  }
  function describe(comp) {
    validItem(comp);
    var count=comp.numLayers,k,meta,kind,preset,source=[],effects=[],start,end,params,peak;
    for(k=1;k<=count;k++){
      var layer=comp.layer(k);
      if(layer.name===x.name+'_A'||layer.name===x.name+'_B'){
        source.push({label:layer.name.substr(-1),id:layer.id,source:layer.source?layer.source.id:null,
          start:layer.startTime,from:layer.inPoint,to:layer.outPoint,stretch:layer.stretch,enabled:!!layer.enabled,
          precomp:layer.source instanceof CompItem,remapped:!!layer.timeRemapEnabled,selected:!!layer.selected});
      }
      kind='';preset='';meta=null;
      if(g.DoveBridge.isBridge(layer)){
        meta=g.DoveBridge.metadata(layer);kind='bridge';preset=meta.preset;
      }else if(g.DoveStack.isFx(layer)){
        meta=g.DoveStack.metadata(layer);kind='fx';preset='fx-'+meta.type;
      }else if(g.DoveRoto.isRoto(layer)){
        meta=g.DoveRoto.metadata(layer);
        if(meta.role==='reveal'){kind='roto';preset=meta.preset;}
      }else if(g.DoveCamera.isMove(layer)){
        meta=g.DoveCamera.metadata(layer);kind='camera';preset=meta.preset||meta.type;
      }
      if(!kind)continue;
      params=meta.params||{};
      start=Math.round(layer.inPoint/dt);end=Math.round(layer.outPoint/dt)-1;
      if(meta.window&&meta.window.length===2){
        start=Math.round(meta.window[0]/dt);end=Math.round(meta.window[1]/dt);
      }
      // The camera atlas uses its central frame as cover. This is not a
      // measurement of visual peak. ExtendScript mis-parses nested ternaries.
      if(kind==='fx')peak=Math.round(g.DoveStack.anchorOf(layer,params.peak)/dt);
      else if(kind==='camera')peak=start+Math.floor((end-start+1)/2);
      else if(typeof meta.peak==='number')peak=Math.round(meta.peak/dt);
      else if(typeof meta.anchor==='number')peak=Math.round(meta.anchor/dt);
      else peak=Math.round(meta.cut/dt);
      effects.push({kind:kind,preset:preset,id:layer.id,uid:meta.uid||'',first:start,last:end,peak:peak,
        active:!!layer.enabled,backend:meta.heritageBackend||'',params:params,proof:g.DoveJSON.stringify(params)});
    }
    return {id:comp.id,mark:comp.comment,frame:Math.round(comp.time/dt),layers:count,source:source,effects:effects,
      resolution:comp.resolutionFactor,displayStart:comp.displayStartTime};
  }
  var state=qa?describe(qa):null;
  if(x.action==='frame'||x.action==='raw'){
    var target=x.target,found=state&&state.effects.length===1?state.effects[0]:null;
    if(!qa||active!==qa.id||qa.id!==target.comp||state.frame!==18||Math.floor(x.frame)!==x.frame||
       x.frame<0||x.frame>=36||qa.resolutionFactor[0]!==1||qa.resolutionFactor[1]!==1)
      throw Error('the active shot, target, settings or time have changed');
    if(x.action==='raw'){
      if(state.effects.length||state.layers!==2||state.source.length!==2)throw Error('not an untouched shot');
    }else if(!found||found.id!==target.id||!found.active||found.preset!==x.card||found.uid!==target.uid||
       found.proof!==target.proof||found.first!==target.first||found.last!==target.last||x.frame<found.first||x.frame>found.last)
      throw Error('unexpected effect identity or recipe');
    var file=new File(x.file);
    if(file.exists||!file.parent.exists)throw Error('occupied frame path');
    qa.saveFrameToPng(x.frame*qa.frameDuration,file);
    return {comp:qa.id,target:found?found.id:null,uid:found?found.uid:'',preset:found?found.preset:null,frame:x.frame};
  }
  if(x.action!=='read')throw Error('unsupported QA operation');
  return {root:original,rootId:c.id,rootTime:c.time,rootResolution:c.resolutionFactor,queue:rq,active:active,
    activeOwned:!!here&&String(here.comment).indexOf(x.label+'card-')===0,epoch:epoch,
    activeMark:active!==2&&here&&String(here.comment).indexOf(x.label)===0?here.comment:null,
    shot:state,items:p.numItems,dirty:p.dirty};
}
function make(cfg,tag,card,inputs){
 a.match(cfg.run,/^ae5\d\d$/);a.match(cfg.content,/^[a-f0-9]{8}$/);
 a.match(card.id,/^[\w-]+$/);a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 a.equal(inputs.inputDigest,inputDigest);
 if(chocolate){
  require('./chocolate-profile.cjs').checkTag(tag);a.equal(cfg.run,'ae501');
  const root=inputHome(cfg.output).replace(/\\/g,'/');
  a.deepEqual(inputs.files,{A:root+'/A/A_0000.png',B:root+'/B/B_0000.png'});
 }
 const prefix='DS_'+cfg.run+'_'+sha(cfg.content+'-'+tag).slice(0,6)+'_';
 const label='Dove Studio QA '+cfg.run+' '+cfg.content+' '+tag+' ';
 const name=prefix+sha(card.id).slice(0,8),mark=label+'card-'+card.id;
 const makeCode=(action,extra={})=>{
  a(['read','create','frame','raw'].includes(action));
  if(action!=='read')a(extra.epoch,'missing generation');
  return 'return ('+fixtureTask.toString()+')('+ascii({...extra,action,name,prefix,mark,label,openGate:chocolate,card:card.id,files:inputs.files,content:cfg.content})+');';
 };
 return {mark,name,code:makeCode};
}
module.exports={make,fixtureTask};
