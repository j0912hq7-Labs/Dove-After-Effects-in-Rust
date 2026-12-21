'use strict';
// Sent as one ES3 function to the already connected validation panel. Only
// read/update/remove travel through DoveTransport. No dispatcher bypass.
function session(x){
 var p=app.project,g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'];
 if(!g||!g.DoveJSON||!g.DoveRustHost)return 'engine unavailable';
 var J=g.DoveJSON,i,c,l,r,k;
 function expect(ok,msg){if(!ok)throw Error(msg);}
 function sameFile(file,url){return file&&file.fsName===new File(url).fsName;}
 function status(){
  var doc=app.project,item=doc&&doc.activeItem,id=0,sel=[],pos=null,rf=null,j;
  if(item instanceof CompItem){
   id=item.id;pos=item.time;rf=[item.resolutionFactor[0],item.resolutionFactor[1]];
   for(j=1;j<=item.numLayers;j++)if(item.layer(j).selected)sel.push(item.layer(j).id);
  }
  return {file:doc&&doc.file?doc.file.fsName:null,dirty:!!(doc&&doc.dirty),rendering:!!(doc&&doc.renderQueue.rendering),
   ae:app.version,build:g.DoveBuild,content:g.DoveContent,epoch:g.DoveRustHost.epoch(),session:g.DoveSession,
   items:doc?doc.numItems:0,active:id,selected:sel,position:pos,resolution:rf};
 }
 function baseProject(){
  var comp=p.itemByID(2);
  expect(comp instanceof CompItem&&comp.width===2160&&comp.height===3840&&Math.round(comp.duration/comp.frameDuration)===1016,'unexpected trial fixture');
  return comp;
 }
 function switchProject(){
  var file=new File(x.next),comp,sel,j,n=0;
  expect(file.exists&&file.length===x.nextBytes,'bad destination fixture');
  if(x.fromMain){
   comp=baseProject();
   expect(!p.dirty&&p.activeItem&&p.activeItem.id===comp.id,'save and activate the validation fixture before switching');
  }else expect(p.file.length===x.bytes,'modified trial file');
  expect(p.close(CloseOptions.DO_NOT_SAVE_CHANGES),'trial close failed');
  p=app.project;
  expect(p&&!p.file&&!p.numItems&&!p.dirty,'blank project required');
  app.beginSuppressDialogs();
  try{p=app.open(file);}finally{app.endSuppressDialogs(false);}
  expect(p&&sameFile(p.file,x.next)&&p.file.length===x.nextBytes,'wrong file after open');
  expect(g.DoveRustHost.epoch()!==x.epoch,'unchanged project identity');
  if(x.toMain){
   comp=baseProject();comp.openInViewer();
   expect(p.activeItem&&p.activeItem.id===2,'restore viewer failed');
   if(Math.abs(comp.time-x.restore.position)>1e-7)comp.time=x.restore.position;
   if(x.restore.resolution&&(comp.resolutionFactor[0]!==x.restore.resolution[0]||comp.resolutionFactor[1]!==x.restore.resolution[1]))comp.resolutionFactor=x.restore.resolution;
   for(i=1;i<=comp.numLayers;i++){
    l=comp.layer(i);sel=false;
    for(j=0;j<x.restore.selected.length;j++)if(l.id===x.restore.selected[j])sel=true;
    if(l.selected!==sel)l.selected=sel;
    if(l.selected)n++;
   }
   expect(n===x.restore.selected.length,'restore selection mismatch');
  }
  return status();
 }
 function sourceState(comp){
  var result=[],a,j;
  for(j=1;j<=comp.numLayers;j++){
   a=comp.layer(j);result.push([a.id,a.source?a.source.id:null,a.inPoint,a.outPoint,a.startTime,a.stretch,!!a.enabled,!!a.locked,!!a.solo,!!a.timeRemapEnabled]);
  }
  return result;
 }
 function sameRows(av,bv){
  var j,t;
  if(av.length!==bv.length)return false;
  for(j=0;j<av.length;j++){
   if(av[j].length!==bv[j].length)return false;
   for(t=0;t<av[j].length;t++)if(av[j][t]!==bv[j][t]){
    if(typeof av[j][t]!=='number'||typeof bv[j][t]!=='number'||Math.abs(av[j][t]-bv[j][t])>1e-9)return false;
   }
  }
  return true;
 }
 function verify(item,fresh,removed){
  var comp=p.itemByID(item.comp),rows,orig=[],a,j,m,rig,rigMeta,found=null,src,res;
  expect(comp instanceof CompItem&&comp.name==='Dove reference '+item.card,'historical composition mismatch '+item.card);
  expect(comp.width===640&&comp.height===360&&Math.abs(comp.frameDuration-1/30)<1e-7,'unexpected historical composition format');
  rows=sourceState(comp);src=item.orig;
  if(fresh)expect(sameRows(rows,item.layers),'historical layer mismatch '+item.card);
  for(j=1;j<=comp.numLayers;j++){
   a=comp.layer(j);
   if(a.id===item.target)found=a;
   if(item.rig&&a.id===item.rig)rig=a;
   if(a.id===src[0][0]||a.id===src[1][0])orig.push(rows[j-1]);
  }
  expect(sameRows(orig,src),'original layers changed '+item.card);
  res={card:item.card,comp:comp.id,layers:rows,target:item.target,rig:item.rig};
  if(removed){
   expect(!found&&!rig&&sameRows(rows,src),'removal not complete '+item.card);
   res.removed=true;return res;
  }
  expect(found,'missing instance '+item.card);
  if(item.kind==='bridge')m=g.DoveBridge.metadata(found);
  else if(item.kind==='roto')m=g.DoveRoto.metadata(found);
  else if(item.kind==='fx')m=g.DoveStack.metadata(found);
  else if(item.kind==='cam-move'){
   m=g.DoveCamera.metadata(found);rigMeta=rig&&g.DoveCamera.metadata(rig);
   expect(m&&m.kind==='move'&&rigMeta&&rigMeta.kind==='rig'&&m.rig===item.rigUid&&rigMeta.uid===item.rigUid,'camera rig mismatch');
   res.rigUid=rigMeta.uid;
  }
  expect(m&&m.uid===item.uid,'UID mismatch '+item.card);
  res.uid=m.uid;res.kind=item.kind;return res;
 }
 function inspect(){
  var cards=[],files=[],j,a;
  for(j=1;j<=p.numItems;j++){
   a=p.item(j);
   if(a instanceof FootageItem){
    expect(!a.footageMissing,'missing historical media '+a.id);
    if(a.file){expect(a.file.exists,'missing historical file '+a.id);files.push({id:a.id,file:a.file.fsName});}
   }
  }
  for(j=0;j<x.cards.length;j++)cards.push(verify(x.cards[j],true,false));
  return {cards:cards,files:files,host:status()};
 }
 function pngDone(name){
  var f=new File(name),chunk='';
  if(!f.exists||f.length<68)return false;
  try{
   f.encoding='BINARY';if(!f.open('r'))return false;
   try{f.seek(f.length-8);chunk=f.read(4);}finally{f.close();}
  }catch(e){return false;}
  return chunk==='IEND';
 }
 function render(){
  var times=[],now=new Date().getTime(),start,f,dest,j,name,shot;
  expect(x.images.length===3||x.images.length===12,'unexpected series');
  expect(c.resolutionFactor[0]===1&&c.resolutionFactor[1]===1,'resolution changed');
  for(j=0;j<x.images.length;j++){
   shot=x.images[j];f=shot.f;name=x.dir+'/'+shot.name;dest=new File(name);
   expect(!dest.exists,'existing PNG '+shot.name);
   expect(!new File(x.stop).exists,'halt at boundary');
   start=new Date().getTime();
   expect(start-now<130000,'render budget exhausted');
   c.saveFrameToPng(f*c.frameDuration,dest);
   while(!pngDone(name)){
    if(new Date().getTime()-start>30000)throw Error('PNG pending '+shot.name);
    $.sleep(35);
   }
   times.push({name:shot.name,f:f,bytes:new File(name).length,ms:new Date().getTime()-start});
  }
  return times;
 }
 try{
  if(x.op==='status')return J.stringify({ok:true,data:status()});
  expect(g.DoveContent===x.content&&g.DoveBuild==='com.local.dove.rust/3.4.0'&&g.DoveSession===x.session,'unexpected engine');
  expect(p&&sameFile(p.file,x.file)&&g.DoveRustHost.epoch()===x.epoch,'project switched');
  expect(!p.renderQueue.rendering,'AE is rendering');
  if(x.op==='switch')r=switchProject();
  else if(x.op==='audit')r=inspect();
  else{
   c=p.itemByID(x.card.comp);
   r=verify(x.card,x.op==='select',!!x.removed);
   if(x.op==='select'){
    c.openInViewer();
    for(i=1;i<=c.numLayers;i++)if(c.layer(i).selected)c.layer(i).selected=false;
    c.time=x.card.at;c.resolutionFactor=[1,1];
   }
   expect(p.activeItem&&p.activeItem.id===c.id,'wrong active composition');
   if(x.op==='render')r.images=render();
   else expect(x.op==='select'||x.op==='guard','unsupported verification command');
  }
  return J.stringify({ok:true,data:r});
 }catch(e){
  try{return J.stringify({ok:false,error:String(e),line:e.line,status:status()});}
  catch(ignored){return 'indeterminate host state';}
 }
}
const slash=p=>p.replace(/\\/g,'/');
const item=c=>({card:c.card,at:c.at,...c.identity,comp:c.before.comp,target:c.before.target,rig:c.before.rig||null,
                orig:JSON.parse(c.before.orig),layers:JSON.parse(c.before.layers)});
function script(args) {
 return ('('+session.toString()+')('+JSON.stringify(args)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={script,session,slash,item};
