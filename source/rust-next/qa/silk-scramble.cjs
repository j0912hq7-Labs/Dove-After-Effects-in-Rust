'use strict';
// Adversarial control. The verified production files are NEVER modified. Import
// detached 12-frame copies only into this session's scratch project. All guide
// consumers are identified by the captured owner, item id AND composition id.
// Changing the order in each shot separately keeps the cut in exactly the same place.
const fs=require('fs'),p=require('path'),crypto=require('crypto'),a=require('assert/strict');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const kinds=['mask','dist','depth','motion'];
const perms={
 within:[58,60,55,59,56,57,65,63,66,61,62,64],
 cross:[61,62,63,64,65,66,55,56,57,58,59,60],
 aligned:Array.from({length:12},(_,i)=>55+i)
};
function plan(cfg,record,way){
 const m=record.enhanced.data,uid=record.meta.live.uid,perm=perms[way];
 a.match(uid,/^Dove_[A-Za-z0-9_]+$/);a.ok(perm&&new Set(perm).size===12);
 a.equal(cfg.content,record.content);a.equal(cfg.run,record.id);
 a.equal(record.host.instances[0].uid,uid);a.equal(record.host.instances.length,1);
 const root=p.dirname(cfg.fixture),base=p.join(root,'fixture 德芙画面',uid,'analysis');
 a.equal(m.dir,base);a.equal(m.manifest,p.join(base,'manifest.json'));a.equal(m.verifiedManifest,m.sha.manifest);
 a.equal(sha(m.manifest),m.verifiedManifest);
 const disk=JSON.parse(fs.readFileSync(m.manifest,'utf8'));a.deepEqual(disk.frames,[55,66]);a.equal(disk.cutFrame,61);a.deepEqual(disk.size,[2160,3840]);
 const home=p.join(root,'shuffled',cfg.content,uid,way),links=[];
 a.ok(!fs.existsSync(home));a.ok(fs.statfsSync(root).bsize*fs.statfsSync(root).bavail>=10*1024**3);
 for(const kind of kinds){
  const order=[],source=record.enhanced.items[kind];a.equal(source.name,uid+'_'+kind);a.equal(source.still,false);a.equal(source.id,record.enhanced.assets.data[kind]);
  a.equal(disk.outputs[kind].length,12);
  for(let i=0;i<12;i++){
   const from=perm[i],to=i+55,entry=disk.outputs[kind][from-55];
   a.equal(entry.frame,from);a.equal(entry.file,kind+'/'+kind+'_'+String(from).padStart(6,'0')+'.png');
   const f=p.join(base,entry.file);
   a.ok(fs.lstatSync(f).isFile());a.equal(sha(f),entry.sha256);
   a.ok(entry.width===source.w&&entry.height===source.h);
   const copy=p.join(home,kind,kind+'_'+String(to).padStart(6,'0')+'.png');
   order.push({from,to,sha:entry.sha256,src:f,copy});
  }
  links.push({kind,order,id:source.id,sequence:order[0].copy});
 }
 return {way,uid,version:cfg.content,output:record.enhanced.assets.output,map:record.enhanced.assets.map,links,home,
   hostId:record.meta.live.id,manifest:m.manifest,sha:m.verifiedManifest};
}
function stage(q){
 a.ok(!fs.existsSync(q.home));fs.mkdirSync(p.dirname(q.home),{recursive:true});fs.mkdirSync(q.home);
 for(const link of q.links){
  fs.mkdirSync(p.join(q.home,link.kind));
  for(const r of link.order){
   fs.copyFileSync(r.src,r.copy,fs.constants.COPYFILE_EXCL);a.equal(sha(r.copy),r.sha);
  }
 }
 fs.writeFileSync(p.join(q.home,'order.json'),JSON.stringify(q,null,1),{flag:'wx'});
}
function validate(q){
 a.equal(sha(q.manifest),q.sha);
 for(const {order} of q.links)for(const r of order){a.equal(sha(r.src),r.sha);a.equal(sha(r.copy),r.sha)}
}
function code(q,back){
 const compact={uid:q.uid,version:q.version,output:q.output,map:q.map,hostId:q.hostId,way:q.way,
   links:q.links.map(({kind,id,sequence},i)=>({kind,id,first:sequence.replace(/\\/g,'/'),other:back?back.mapped[i].imported:0})),prior:back?back.swaps:[]};
 return 'var ctl='+JSON.stringify(compact)+';\n'+host;
}
// Kept as ES3 and independent of the interacting panel. A partial or unknown
// result is quarantined. Only a complete receipt permits the next write.
const host=String.raw`
var n,j,k,ly,id0,folder=null,target=null,info,src,f,io,list=[],comps=[],dest=[],changes=[],origins=[],folder0,marker;
if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==48||p.renderQueue.rendering||g.DoveContent!==ctl.version)throw Error('root changed');
for(n=1;n<=c.numLayers;n++)if(c.layer(n).id===ctl.hostId)target=c.layer(n);
if(!target||!g.DoveBridge.isBridge(target))throw Error('missing QA effect');
info=g.DoveBridge.metadata(target);
if(!info||info.uid!==ctl.uid||info.assets.output!==ctl.output||info.assets.map!==ctl.map||info.picture!=='sequence')throw Error('wrong effect');
marker='RN-QA-ONLY '+ctl.uid+' '+ctl.way;
folder0=p.itemByID(info.assets.folder);comps=[p.itemByID(ctl.map),p.itemByID(ctl.output)];
for(n=0;n<comps.length;n++)if(!(comps[n] instanceof CompItem)||comps[n].parentFolder.id!==folder0.id)throw Error('scope changed');
for(n=0;n<ctl.links.length;n++){
 k=ctl.links[n];src=p.itemByID(k.id);
 if(!(src instanceof FootageItem)||src.parentFolder.id!==folder0.id||src.mainSource.isStill||info.assets.data[k.kind]!==k.id||src.name!==ctl.uid+'_'+k.kind)throw Error('not our guide');
 if(ctl.prior.length){
  f=p.itemByID(k.other);
  if(!(f instanceof FootageItem)||f.comment!==marker+' '+k.kind||f.parentFolder.comment!==marker||f.file.fsName!==new File(k.first).fsName||f.usedIn.length>2)throw Error('not our copy');
  for(j=0;j<f.usedIn.length;j++)if(f.usedIn[j].id!==ctl.map&&f.usedIn[j].id!==ctl.output)throw Error('consumer outside test');
  if(folder&&folder.id!==f.parentFolder.id)throw Error('multiple folders');
  folder=f.parentFolder;dest.push(f);
 }else if(!(new File(k.first)).exists)throw Error('staging incomplete');
 origins.push(src);
}
if(ctl.prior.length&&folder.numItems!==4)throw Error('unexpected item');
for(n=0;n<comps.length;n++)for(j=1;j<=comps[n].numLayers;j++){
 ly=comps[n].layer(j);id0=ly.source?ly.source.id:null;
 for(k=0;k<ctl.links.length;k++)if(id0===(ctl.prior.length?ctl.links[k].other:ctl.links[k].id)){
  if(ly.locked)throw Error('locked layer');
  changes.push({comp:comps[n].id,layer:ly.id,index:j,kind:k});
 }
}
if(changes.length<4)throw Error('no guide references');
if(ctl.prior.length){
 if(changes.length!==ctl.prior.length)throw Error('mapping changed');
 for(n=0;n<changes.length;n++)if(changes[n].comp!==ctl.prior[n].comp||changes[n].layer!==ctl.prior[n].layer||changes[n].kind!==ctl.prior[n].kind)throw Error('mapping conflict');
}
app.beginUndoGroup('RN QA order only');
try{
 if(!ctl.prior.length){
  folder=p.items.addFolder(marker);folder.comment=marker;
  for(n=0;n<ctl.links.length;n++){
   src=origins[n];k=ctl.links[n];io=new ImportOptions(new File(k.first));io.sequence=true;io.forceAlphabetical=false;
   f=p.importFile(io);f.parentFolder=folder;f.comment=marker+' '+k.kind;f.mainSource.conformFrameRate=src.frameRate;
   if(Math.abs(f.pixelAspect-src.pixelAspect)>0.00001)f.pixelAspect=src.pixelAspect;
   if(f.mainSource.isStill||f.width!==src.width||f.height!==src.height||Math.abs(f.duration-src.duration)>0.00001||Math.abs(f.frameRate-src.frameRate)>0.00001)throw Error('noncomparable import');
   dest.push(f);
  }
 }
 for(n=0;n<ctl.links.length;n++)list.push({kind:ctl.links[n].kind,original:origins[n].id,imported:dest[n].id,w:dest[n].width,h:dest[n].height,frames:Math.round(dest[n].duration*dest[n].frameRate)});
 for(n=0;n<changes.length;n++){
  k=changes[n];ly=p.itemByID(k.comp).layer(k.index);if(ly.id!==k.layer)throw Error('lost layer');
  src=ctl.prior.length?origins[k.kind]:dest[k.kind];ly.replaceSource(src,false);
  if(ly.source.id!==src.id)throw Error('substitution failed');
 }
 if(ctl.prior.length){
  for(n=0;n<dest.length;n++)if(dest[n].usedIn.length||dest[n].parentFolder.id!==folder.id)throw Error('still in use');
  for(n=dest.length-1;n>=0;n--)dest[n].remove();
  if(folder.numItems!==0||folder.comment!==marker)throw Error('cannot remove nonempty test folder');
  folder.remove();
 }
}finally{app.endUndoGroup();}
return {restored:!!ctl.prior.length,mapped:list,swaps:changes,numItems:p.numItems,uid:info.uid};
`;
async function run(env){
 const {record,cfg,probe,images,stage:mark,signature}=env,result={};record.shuffle=result;
 for(const way of env.plans){
  const q=plan(cfg,record,way);stage(q);validate(q);
  const r=result[way]={order:q,started:new Date().toISOString()};mark('shuffle-intent-'+way);
  r.replace=await probe(code(q));a.ok(!r.replace.restored&&r.replace.uid===q.uid);mark('shuffle-receipt-'+way);
  r.samples=await images(record.tag+'-'+way,record.plan);mark('back-intent-'+way);
  r.restore=await probe(code(q,r.replace));a.ok(r.restore.restored&&r.restore.uid===q.uid);
  a.equal(r.restore.numItems,record.host.items);mark('back-receipt-'+way);
  validate(q);a.equal(await signature(),record.source);
  r.back=await images(record.tag+'-return-'+way,[59,61,63]);
  for(const x of r.back)a.equal(x.sha,record.on.find(y=>x.frame===y.frame).sha);
  if(way==='aligned')for(const x of r.samples)a.equal(x.sha,record.on.find(y=>x.frame===y.frame).sha);
  r.end=new Date().toISOString();mark('shuffle-verified-'+way);
 }
}
module.exports={plan,code,stage,validate,run};
