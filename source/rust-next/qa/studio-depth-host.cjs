'use strict';
// Only serialized by studio-cam-bench.scopedCode after its active-shot,
// project, epoch, recipe and session checks. No direct host imports.
function depthTask(x,comp,move,mm){
 var i,l,seen=null,source,scene,map,tmp=null,pick='',count=p.numItems,st=x.bind,action=x.phase;
 function need(ok,reason){if(!ok)throw Error('depth QA '+reason);}
 function eq(a,b){return isFinite(a)&&Math.abs(a-b)<.000001;}
 function frame(v){return v===Math.floor(v)&&v>=0&&v<18;}
 need(action==='create'||action==='slot'||action==='remove','operation');
 need(/^ds\d\d$/.test(st.tag)&&/^[0-9a-f]{8}$/.test(x.content)&&/^[0-9a-f]{32}$/.test(st.token),'scope');
 var label='Dove Studio QA ae501 '+x.content+' '+st.tag+' ',name='DSD_'+st.tag+'_'+st.token.substr(0,12);
 var mark=label+'depth-order '+st.token;
 need(x.mark===label+'card-'+x.preset&&(x.preset==='dollyZoom'||x.preset==='push'),'unowned active shot');
 need(c.id===2&&comp.id!==2&&p.activeItem.id===comp.id&&p.file&&p.file.name==='fixture.aep'&&
   !p.file.alias&&p.file.parent.name==='ae501'&&!p.file.parent.alias&&!p.renderQueue.rendering,'wrong fixture');
 need((p.bitsPerChannel===8||p.bitsPerChannel===16)&&(p.workingSpace===''||p.workingSpace==='None')&&!p.linearizeWorkingSpace,'need unprofiled 8/16 bpc');
 need(mm.kind==='move'&&mm.rig===st.rigUid&&move.id===st.move&&mm.uid===st.uid&&x.comp===st.comp,'different move');
 var lens=g.DoveCamera.rigOf(comp,mm.rig),rm=lens&&g.DoveCamera.metadata(lens),d=rm&&rm.depth;
 need(lens&&lens.enabled&&lens.id===st.rig&&rm.kind==='rig'&&rm.uid===st.rigUid&&rm.sourceId===st.source&&
   rm.assets.scene===st.scene&&d&&d.stride===1&&d.assets.depth===st.asset&&d.subjSeq&&d.subjSeq.length===18,'rig');
 scene=p.itemByID(st.scene);need(scene instanceof CompItem&&scene.id!==2,'scene');
 for(i=1;i<=scene.numLayers;i++){
  l=scene.layer(i);
  if(l.id===st.map){need(!map&&l.name==='Dove \u00b7 \u6df1\u5ea6\u56fe'&&!l.enabled&&l.source&&l.source.id===st.asset,'depth map');map=l;}
 }
 need(map&&/^Cam_[a-z0-9]+$/.test(st.directory),'depth map link');
 source=p.itemByID(st.asset);
 var first=new File(p.file.parent.fsName+'/fixture \u5fb7\u8299\u8fd0\u955c/'+st.directory+'/out/depth_0000.png');
 need(source instanceof FootageItem&&source.file&&source.file.fsName===first.fsName&&first.exists&&!first.alias&&
   !first.parent.alias&&!first.parent.parent.alias&&!source.footageMissing&&source.useProxy===false&&source.mainSource.isStill===false&&
   source.width===640&&source.height===360&&eq(source.pixelAspect,1)&&Math.abs(source.duration/source.frameDuration-18)<=.0001&&
   Math.abs(source.frameDuration*30-1)<=.0001,'unexpected media');
 var folder=new Folder(p.file.parent.fsName+'/pending/studio/'+x.content+'/'+st.tag+'/depth-frames');
 need(folder.exists&&!folder.alias&&!folder.parent.alias&&!folder.parent.parent.alias&&!folder.parent.parent.parent.alias&&
  !folder.parent.parent.parent.parent.alias,'private output directory');
 for(i=1;i<=comp.numLayers;i++)if(comp.layer(i).selected)pick+=','+comp.layer(i).id;
 for(i=1;i<=p.numItems;i++){
  l=p.item(i);
  if(l.name===name||l.comment===mark){need(!seen&&l.name===name&&l.comment===mark,'duplicate ownership');seen=l;}
 }
 function shape(t,v,expected){
  need(t&&t instanceof CompItem&&t.id!==2&&t.id!==comp.id&&t.id!==scene.id&&t.name===name&&t.comment===mark&&
    t.width===640&&t.height===360&&eq(t.frameDuration,1/30)&&eq(t.pixelAspect,1)&&eq(t.duration,.6)&&
    t.displayStartTime===0&&t.time===0&&t.resolutionFactor[0]===1&&t.resolutionFactor[1]===1&&
    t.numLayers===1&&t.usedIn.length===0&&v&&v.source&&v.source.id===source.id,'temporary comp');
  need(v.comment===mark&&v.name===name&&v.enabled&&!v.locked&&!v.threeDLayer&&!v.timeRemapEnabled&&
    !v.adjustmentLayer&&!v.parent&&!v.nullLayer&&!v.solo&&!v.motionBlur&&eq(v.stretch,100)&&
    eq(v.startTime,0)&&eq(v.inPoint,0)&&eq(v.outPoint,.6),'temporary layer');
  need(v.property('ADBE Effect Parade').numProperties===0&&v.property('ADBE Mask Parade').numProperties===0&&
    v.property('ADBE Marker').numKeys===0,'temporary edits');
  var tr=v.property('ADBE Transform Group');
  function clean(k,values){
   var r=tr.property(k),i,u;
   need(r&&r.numKeys===0&&!r.expressionEnabled&&!r.expression,'transform edit');
   u=r.value;if(typeof u==='number')u=[u];
   for(i=0;i<values.length;i++)need(eq(u[i],values[i]),'transform drift');
  }
  clean('ADBE Anchor Point',[320,180]);clean('ADBE Position',[320,180]);clean('ADBE Scale',[100,100]);
  clean('ADBE Rotate Z',[0]);clean('ADBE Opacity',[100]);
  if(expected)need(t.id===expected.temp&&v.id===expected.layer&&p.numItems===expected.items+1&&
    expected.pick===pick&&p.bitsPerChannel===expected.bits,'different temporary owner or project state');
 }
 var result={phase:action,asset:source.id,shot:comp.id,bits:p.bitsPerChannel,pick:pick,token:st.token,
   items:count,root:c.id,epoch:x.epoch,frameDuration:source.frameDuration,duration:source.duration};
 if(action==='create'){
  need(!seen&&!x.created,'occupied temporary name');
  tmp=p.items.addComp(name,640,360,1,.6,30);tmp.comment=mark;
  l=tmp.layers.add(source);l.name=name;l.comment=mark;
  shape(tmp,l,null);need(p.numItems===count+1,'unexpected item count');
  result.temp=tmp.id;result.layer=l.id;
 }else{
  need(x.created&&x.created.token===st.token&&x.created.asset===source.id&&x.created.shot===comp.id&&
    x.created.epoch===x.epoch&&seen&&seen instanceof CompItem&&seen.id===x.created.temp&&seen.numLayers===1,'temporary target');
  tmp=seen;l=tmp.layer(1);shape(tmp,l,x.created);
  result.temp=tmp.id;result.layer=l.id;
  if(action==='slot'){
   need(frame(x.slot),'slot');
   var file=new File(folder.fsName+'/slot_'+('0000'+x.slot).slice(-4)+'.png');
   need(!file.exists&&!file.alias&&file.parent.fsName===folder.fsName,'occupied frame path');
   tmp.saveFrameToPng(x.slot*tmp.frameDuration,file);
   result.slot=x.slot;result.time=x.slot*tmp.frameDuration;result.file=file.name;
  }else{
   // This removal is reachable only for the exact one-layer private
   // composition and matching creation receipt. Never delete source footage.
   tmp.remove();
   need(p.numItems===count-1,'remove count');
   for(i=1;i<=p.numItems;i++)need(p.item(i).id!==result.temp,'temporary still present');
   result.removed=true;
  }
 }
 var after='';
 for(i=1;i<=comp.numLayers;i++)if(comp.layer(i).selected)after+=','+comp.layer(i).id;
 need(p.activeItem&&p.activeItem.id===comp.id&&pick===after&&eq(comp.time,.6)&&p.itemByID(st.asset).id===st.asset,'active shot changed');
 return result;
}
module.exports={depthTask};
