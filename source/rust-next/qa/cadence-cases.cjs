'use strict';
// Real CEP transport on a labelled, generated AE composition. No device-level input.
const a=require('node:assert/strict');
const rates=[24000/1001,24,25,30000/1001,30,50,60000/1001,60];
const sizes=[[1920,1080],[3840,2160],[2160,3840]],bits=[8,16,32],origin=108000;
function plan(kind,idx,depth=0){
 a.ok(['clock','edge','load','fast'].includes(kind));a.ok(Number.isSafeInteger(idx)&&idx>=0);a.ok(Number.isSafeInteger(depth)&&depth>=0&&depth<3);
 const clock=kind==='clock',many=kind==='load';
 a(idx<(clock?8:3));
 const rate=clock?rates[idx]:rates[3],size=sizes[clock?idx%3:idx],bpc=bits[depth];
 const name=kind+'-'+idx+'-'+bpc,frames=many?640:240;
 let tests;
 if(kind==='edge')tests=[{f:frames-1,frames:12,renderWindow:true}];
 else if(clock){
  tests=[{frames:3,f:10},{frames:12,f:0},{frames:12,f:1},{frames:4,f:26},{frames:5,f:53},{frames:8,f:80},
   {frames:12,f:110},{frames:17,f:144},{frames:18,f:178},{frames:12,f:frames-2},{frames:12,f:frames-1}];
 }else tests=Array.from({length:many?30:1},(_,i)=>({frames:12,f:12+20*i}));
 for(let [ix,t] of tests.entries()){
   t.reject=t.frames===3||t.f===0||t.f===frames-1;
   t.key=String(ix+1).padStart(2,'0')+'-f'+t.f;
   t.first=Math.max(0,Math.min(frames-t.frames,t.f-Math.round((t.frames-1)*0.5)));t.last=t.first+t.frames-1;
   t.checkPixels=!t.reject&&(clock||!many||[1,10,30].includes(ix+1));
 }
 return {kind,idx,depth,name,rate,bpc,width:size[0],height:size[1],frames,origin,tests};
}
// ES3 part. Do not enumerate, rename or touch anything outside this marked test.
function create(p,root,art,prior,s,name,marker){
 var v=p.activeItem,z,b,f,q,bar,d,prop;
 if(!v||v.id!==prior.id||p.numItems!==prior.n||v.comment!==prior.note||(v.id===2&&(p.dirty||root.numLayers!==47||p.numItems!==85)))throw Error('prior state changed');
 if(v.id!==2&&(!prior.note||prior.note.indexOf(art)!==0))throw Error('owner');
 p.bitsPerChannel=s.bpc;
 z=p.items.addComp(name,s.width,s.height,1,s.frames/s.rate,s.rate);
 z.comment=marker;z.duration=s.frames*z.frameDuration;z.displayStartFrame=s.origin;z.dropFrame=false;z.resolutionFactor=[1,1];
 d=z.duration;
 var plate=p.items.addComp(name+' MOV',s.width,s.height,1,d,s.rate);
 plate.comment=marker+' plate';plate.duration=d;
 b=plate.layers.addSolid([0.105,0.16,0.23],'Dove clock plate',s.width,s.height,1,d);
 bar=plate.layers.addSolid([0.8,0.85,0.9],'Dove clock ruler',Math.round(s.width/30),s.height,1,d);
 prop=bar.property('ADBE Transform Group').property('ADBE Position');
 prop.setValueAtTime(0,[s.width/5,s.height/2]);prop.setValueAtTime((s.frames-1)*z.frameDuration,[s.width*4/5,s.height/2]);
 prop.setInterpolationTypeAtKey(1,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
 prop.setInterpolationTypeAtKey(2,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
 b.selected=false;bar.selected=false;
 var shot=z.layers.add(plate);shot.selected=false;shot.startTime=0;shot.inPoint=0;shot.outPoint=d;
 z.time=0;q=z.openInViewer();q.setActive();
 return {id:z.id,n:p.numItems,note:z.comment,layers:z.numLayers,rate:z.frameRate,dt:z.frameDuration,origin:z.displayStartFrame,frames:Math.round(z.duration/z.frameDuration),bpc:p.bitsPerChannel,
         input:shot.id,source:plate.id,plate:b.id,bar:bar.id,w:z.width,h:z.height,rf:z.resolutionFactor,head:z.time,active:p.activeItem.id};
}
function inspect(p,g,s,info,num,op,t,arg){
 var z=p.activeItem,r,fd,h,layer,j,m,k,x,src,pr,pp,times,t0,t1,amt,hit,quarter,opac,val,keys=[],hz=[],found=0,cmd;
 if(!z||z.id!==info.id||z.comment!==info.note||z.width!==s.width||z.height!==s.height||p.bitsPerChannel!==s.bpc||
    z.resolutionFactor[0]!==1||z.resolutionFactor[1]!==1||z.displayStartFrame!==s.origin||z.numLayers!==1+num||
    z.layer(z.numLayers).id!==info.input||z.layer(z.numLayers).source.id!==info.source||
    p.itemByID(info.source).layer(2).id!==info.plate||p.itemByID(info.source).layer(1).id!==info.bar||z.selectedLayers.length)throw Error('matrix changed '+op);
 fd=z.frameDuration;
 if(Math.abs(fd-info.dt)>1e-10||Math.round(z.duration/fd)!==s.frames)throw Error('changed clock');
 r={id:z.id,items:p.numItems,n:z.numLayers,at:z.time/fd,epoch:g.DoveRustHost.epoch(),bits:p.bitsPerChannel,rf:z.resolutionFactor,rev:p.revision};
 if(op==='aim'){
   if(t.f<0||t.f>=s.frames)throw Error('off frame');
   z.time=t.f*fd;
   r.at=z.time/fd;return r;
 }
 if(op==='summary'){
   r.layers=[];
   for(j=1;j<=num;j++){layer=z.layer(j);m=g.DoveBridge.metadata(layer);if(!m)throw Error('unknown layer');r.layers.push([layer.id,m.uid,m.preset,m.anchor/fd,layer.inPoint/fd,layer.outPoint/fd]);}
   return r;
 }
 if(Math.abs(r.at-t.f)>0.001)throw Error('cursor changed');
 if(op==='png'){
   if(arg.f<0||arg.f>=s.frames||!(/^[a-z0-9-]+\.png$/).test(arg.name))throw Error('invalid frame');
   cmd=new File(arg.path);if(cmd.exists||cmd.name!==arg.name)throw Error('file already exists');
   r.sample=arg.f;r.sourceX=p.itemByID(info.source).layer(1).property('ADBE Transform Group').property('ADBE Position').valueAtTime(arg.f*fd,false)[0];
   z.saveFrameToPng(arg.f*fd,cmd);return r;
 }
 if(op==='inventory')return r;
 if(op!=='layer')throw Error('unsupported probe');
 for(j=1;j<=num;j++){layer=z.layer(j);if(layer.id===arg.id){h=layer;found++;}}
 if(!h||found!==1)throw Error('missing instance');
 m=g.DoveBridge.metadata(h);
 if(!m||m.uid!==arg.uid||m.preset!=='flash'||!m.directLight||!h.enabled||h.locked)throw Error('instance changed');
 src=p.itemByID(m.assets.output);
 if(!src||src.width!==s.width||src.height!==s.height||Math.abs(src.frameDuration-fd)>1e-9)throw Error('render format');
 layer=src.layer('Dove · 闪白');pr=src.layer('Dove Control').property('ADBE Effect Parade');
 if(!layer||!layer.enabled)throw Error('missing light');
 pp=pr.property('P').property(1);amt=pr.property('M').property(1);
 opac=layer.property('ADBE Transform Group').property('ADBE Opacity');
 t0=Math.round(m.window[0]/fd);t1=Math.round(m.window[1]/fd);hit=Math.round(m.anchor/fd);
 if(t0<0||t1>=s.frames||t1-t0>120||t0>t1)throw Error('bad window');
 for(j=1;j<=amt.numKeys;j++)keys.push([amt.keyTime(j)/fd,amt.keyValue(j)]);
 for(j=t0*4;j<=t1*4;j++){
   if(j%4&&Math.abs(j-hit*4)>5)continue;
   quarter=j*fd/4;
   val=opac.valueAtTime(quarter,false);
   hz.push([j/4,pp.valueAtTime(quarter,false),amt.valueAtTime(quarter,false),val]);
 }
 if(pp.expressionError||amt.expressionError||opac.expressionError)throw Error('expression error');
 r.layer={id:h.id,uid:m.uid,idx:h.index,output:src.id,cut:m.cut/fd,anchor:m.anchor/fd,flash:m.params.flash,master:m.params.master,
     peak:m.peak===null?null:m.peak/fd,span:[m.window[0]/fd,m.window[1]/fd],edges:[h.inPoint/fd,h.outPoint/fd],mkeys:keys,data:hz,frames:m.params.durationFrames};
 return r;
}
module.exports={rates,sizes,bits,origin,plan,create,inspect};