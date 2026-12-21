'use strict';
// ES3 fragments passed only to controls.probe, which already verifies the
// copied fixture path, engine and original composition's ID/size/frame count.
const assert=require('node:assert/strict');
const {cases}=require('./audio-assets.cjs');
const quote=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const original=String.raw`
  var audible=false,marks=[],av=[],rootLayers=[],q=p.renderQueue;
  for(i=1;i<=c.numLayers;i++){
    l=c.layer(i);
    rootLayers.push([l.id,l.source?l.source.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,!!l.enabled,!!l.locked,!!l.solo,!!l.audioEnabled]);
  }
  var total=Math.floor(c.duration/fd+0.0001), step=Math.max(1,Math.floor(6/fd));
  for(i=0;i<total;i+=step){
    var o=g.DoveAudio.inspect(c,{time:c.time},{sourceId:'mix',scanFrame:i});
    if(o.available)audible=true;
    av.push([i,o.available,o.windowStart,o.windowEnd,o.sources.length]);
  }
  for(i=1;i<=q.numItems;i++)marks.push([q.item(i).comp.id,!!q.item(i).render]);
  return {base:c.id,baseLayers:rootLayers,baseTime:c.time,queue:marks,windows:av,
    scanDuration:c.duration,anyAudibleLayer:audible,
    active:p.activeItem?p.activeItem.id:null,items:p.numItems};
`;
function make(id,caseId,content,input){
 assert.match(id,/^ae5\d\d$/);
 assert.match(caseId,/^v2-[a-z-]+$/);
 const s=cases[caseId.slice(3)];assert(s);
 const name='__DoveAudioQA_'+id+'_'+caseId;
 const mark=name+' @ '+content;
 const definitions=s.layers.map(([tag,start,stretch])=>({tag,start,stretch,file:input(tag).replace(/\\/g,'/')}));
 const find=`
   var qa=null,tag=${quote(mark)},name=${quote(name)},q=p.renderQueue,src,meta;
   for(i=1;i<=p.numItems;i++){
    var it=p.item(i);
    if(it.name===name || it.comment===tag){
     if(qa||it.comment!==tag||it.name!==name||!(it instanceof CompItem))throw Error('ambiguous fixture');
     qa=it;
    }
   }
 `;
 const requireCase=find+`
   if(!qa||qa.width!==640||qa.height!==360||Math.abs(qa.frameDuration-1/30)>0.0000001||
      Math.round(qa.duration/qa.frameDuration)!==630)throw Error('missing or changed QA composition');
 `;
 const create=find+`
   if(qa||q.rendering)throw Error('already created or busy');
   var rows=${quote(definitions)},files=[],j,cut=${s.pointer}/30;
   for(j=0;j<rows.length;j++){
     var f=new File(rows[j].file);
     if(!f.exists||f.length!==4032044)throw Error('missing local audio input');
     files.push(f);
   }
   app.beginUndoGroup('Dove Audio QA '+name);
   try{
     qa=p.items.addComp(name,640,360,1,21,30);
     qa.comment=tag;
     qa.displayStartTime=${s.origin};
     var shotA=p.items.addComp(name+'_A',640,360,1,21,30);
     var shotB=p.items.addComp(name+'_B',640,360,1,21,30);
     shotA.layers.addSolid([0.16,0.21,0.24],name+'_baseA',640,360,1,21);
     shotB.layers.addSolid([0.19,0.18,0.24],name+'_baseB',640,360,1,21);
     var pointA=shotA.layers.addSolid([1,0.76,0.15],name+'_trackA',40,28,1,21);
     var pointB=shotB.layers.addSolid([0.05,0.8,0.92],name+'_trackB',40,28,1,21);
     var positionA=pointA.property('ADBE Transform Group').property('ADBE Position');
     var positionB=pointB.property('ADBE Transform Group').property('ADBE Position');
     for(j=0;j<=21;j++){
       positionA.setValueAtTime(j,[j%2?268:72,88]);
       positionB.setValueAtTime(j,[j%2?372:568,268]);
     }
     var a=qa.layers.add(shotA);
     a.name=name+'_A';a.startTime=0;a.inPoint=0;a.outPoint=cut;
     if(a.hasAudio)a.audioEnabled=false;
     var b=qa.layers.add(shotB);
     b.name=name+'_B';b.startTime=0;b.inPoint=cut;b.outPoint=21;
     if(b.hasAudio)b.audioEnabled=false;
     if(!g.DoveCuts.isShot(a)||!g.DoveCuts.isShot(b)||g.DoveCuts.shots(qa).length!==2)throw Error('precomp shot check failed');
     for(j=0;j<rows.length;j++){
       src=p.importFile(new ImportOptions(files[j]));
       l=qa.layers.add(src);
       l.name=name+'_'+rows[j].tag;
       if(rows[j].stretch!==100)l.stretch=rows[j].stretch;
       l.startTime=rows[j].start;
       l.inPoint=rows[j].start;
       l.outPoint=21;
       l.audioEnabled=true;
       l.moveToEnd();
       if(l.selected)l.selected=false;
       l.locked=true;
     }
     for(i=1;i<=qa.numLayers;i++)if(!qa.layer(i).locked&&qa.layer(i).selected)qa.layer(i).selected=false;
     qa.time=cut;
     qa.openInViewer();
   }finally{app.endUndoGroup();}
   return {name:qa.name,id:qa.id,frame:Math.round(qa.time/qa.frameDuration),layers:qa.numLayers};
 `;
 const aim=requireCase+`
    if(q.rendering)throw Error('render busy');
    qa.openInViewer();qa.time=${s.pointer}*qa.frameDuration;
    return {id:qa.id,frame:Math.round(qa.time/qa.frameDuration)};
 `;
 const read=find+`
   var source=[],live=[],queue=[],baseline=[],step=qa?qa.frameDuration:1,origTime=c.time;
   for(i=1;i<=q.numItems;i++)queue.push([q.item(i).comp.id,!!q.item(i).render]);
   for(i=1;i<=c.numLayers;i++){
     l=c.layer(i);
     baseline.push([l.id,l.source?l.source.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,!!l.enabled,!!l.locked,!!l.solo,!!l.audioEnabled]);
   }
   if(qa)for(i=1;i<=qa.numLayers;i++){
     l=qa.layer(i);
     if(g.DoveBridge.isBridge(l)){
       meta=g.DoveBridge.metadata(l);
       live.push({id:l.id,uid:meta.uid,preset:meta.preset,anchor:meta.anchor,cut:meta.cut,peak:meta.peak,
         timing:meta.timing,window:meta.window,frames:meta.frames,shake:meta.params.shake,
         directLight:!!meta.directLight,active:l.enabled,peakFrame:typeof meta.peak==='number'?Math.round(meta.peak/step):null,
         anchorFrame:typeof meta.anchor==='number'?Math.round(meta.anchor/step):null});
     }else{
       source.push({id:l.id,source:l.source?l.source.id:null,name:l.name,start:l.startTime,from:l.inPoint,to:l.outPoint,
         stretch:l.stretch,locked:!!l.locked,solo:!!l.solo,enabled:!!l.enabled,heard:!!l.audioEnabled,hasAudio:!!l.hasAudio,
         shot:!!g.DoveCuts.isShot(l),precomp:l.source instanceof CompItem,remapped:!!l.timeRemapEnabled});
     }
   }
   return {id:qa?qa.id:null,active:p.activeItem?p.activeItem.id:null,original:baseline,originalTime:origTime,
     queue:queue,rendering:!!q.rendering,fd:qa?step:null,frame:qa?Math.round(qa.time/step):null,
     activeName:p.activeItem?p.activeItem.name:null,activeComment:p.activeItem?p.activeItem.comment:null,
     origin:qa?qa.displayStartTime:null,source:source,live:live,name:name};
 `;
 return {original,create,aim,read,mark,name,requireCase};
}
module.exports={make,original};

