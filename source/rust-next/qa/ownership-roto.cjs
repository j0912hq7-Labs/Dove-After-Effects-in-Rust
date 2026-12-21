'use strict';
// Private AE fixture. Hand-authored grayscale input isolates ownership
// from recognition. These files are never used to evaluate a model.
const {fs,A,path,sha,child}=require('./legacy-plan.cjs'),zlib=require('node:zlib');
function chunk(name,pixels){
 const buf=Buffer.alloc(12+pixels.length);buf.writeUInt32BE(pixels.length);
 buf.write(name,4,4,'ascii');pixels.copy(buf,8);
 buf.writeUInt32BE(zlib.crc32(buf.subarray(4,buf.length-4)),buf.length-4);
 return buf;
}
function field(size,kind,index){
 const [w,h]=size;
 A.ok([w,h].every(Number.isSafeInteger)&&w>=16&&w<=640&&h>=16&&h<=360);
 A.ok(['afield','bfield','amask','tfield'].includes(kind));A.ok(Number.isInteger(index)&&index>=0&&index<=11);
 const header=Buffer.alloc(13);
 header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
 const row=w*3+1,raw=Buffer.alloc(row*h),x0=w*(.45+index*.01),y0=h*.5;
 for(let y=0;y<h;y++){
  for(let x=0;x<w;x++){
   const d=((x-x0)/w)**2+((y-y0)/h)**2;
   const k=kind==='amask'?(d<.04?255:0):kind==='tfield'?255*y/(h-1):
    kind==='afield'?255*x/(w-1):255*(w-1-x)/(w-1);
   const at=y*row+1+x*3;
   raw[at]=raw[at+1]=raw[at+2]=Math.round(k);
  }
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
  chunk('IDAT',zlib.deflateSync(raw,{level:3})),chunk('IEND',Buffer.alloc(0))]);
}
function inspect(q,n,expected){
 const f=child(q.outDir,n),stat=fs.lstatSync(f);
 A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size===expected.bytes);
 A.equal(sha(fs.readFileSync(f)),expected.sha);
}
function verifyFields(q,entries){
 A.deepEqual(fs.readdirSync(q.outDir).sort(),entries.map(v=>v.name).sort());
 for(const item of entries)inspect(q,item.name,item);
}
function createFields(q,entries){
 A.equal(q.reuse,false);A.equal(q.frames,12);A.equal(entries.length,0);
 A.deepEqual(fs.readdirSync(q.outDir),[]);
 const put=(name,kind,index)=>{
  const png=field(q.size,kind,index),item={name,bytes:png.length,sha:sha(png)};
  fs.writeFileSync(child(q.outDir,name),png,{flag:'wx'});entries.push(item);
  inspect(q,name,item);
 };
 for(const prefix of ['afield','amask','bfield'])
  for(let i=0;i<q.frames;i++)put(prefix+'_'+String(i).padStart(4,'0')+'.png',prefix,i);
 put('tfield.png','tfield',0);verifyFields(q,entries);
}
// Injected only for the private replacement fixture. All access is by
// AE layer ID inside the signed 640 x 360 trial and its own source pair.
function trialAction(){
 var owner=x.rotoOwner,z=owner.id,h=null,clear=null,base=null,ch=x.change||'',old,asset,fx,index,n;
 ok(!x.target&&x.kind==='owned'&&/^Roto_[a-z0-9]+$/i.test(owner.uid)&&z>0&&
    x.tag.indexOf('OWN-')===0&&owner.test===x.tag,'invalid replacement owner');
 sourceGuard();
 function maybe(id){for(var ix=1;ix<=c.numLayers;ix++)if(c.layer(ix).id===id)return c.layer(ix);return null;}
 function point(layer,key){return tr(layer,key).valueAtTime(c.time,true);}
 function state(layer){
  if(!layer)return null;
  var ef=layer.property('ADBE Effect Parade'),mk=layer.property('ADBE Mask Parade'),effects=[],i,e,changed;
  for(i=1;i<=ef.numProperties;i++){
   e=ef.property(i);changed=e.name===x.tag+' slider'?e.property(1).valueAtTime(c.time,true):null;
   effects.push([e.matchName,e.name,!!e.enabled,changed]);
  }
  return {id:layer.id,index:layer.index,name:layer.name,enabled:!!layer.enabled,locked:!!layer.locked,
    comment:String(layer.comment),source:layer.source.id,fx:effects,masks:mk.numProperties,
    pos:point(layer,'Position'),scale:point(layer,'Scale'),opacity:point(layer,'Opacity')};
 }
 function current(){
  return {host:state(maybe(z)),support:state(maybe(asset.clear)),base:asset.base?state(maybe(asset.base)):null,
   n:c.numLayers,a:animation(left),b:animation(right),opacity:point(right,'Opacity')};
 }
 h=maybe(z);
 if(!h){
  ok(phase==='oldSnapshot'&&ch==='delete'&&trial.name==='baseline.aep'&&owner.clear&&c.numLayers===3,
   'old Roto instance is missing');
  asset=owner;return current();
 }
 old=g.DoveRoto.metadata(h);asset=old&&old.assets;
 ok(old&&old.uid===owner.uid&&old.role==='reveal'&&old.aId===left.id&&old.bId===right.id&&
  old.frames===12&&asset.output===h.source.id&&asset.clear&&!asset.base&&c.numLayers===4,'unexpected Roto metadata');
 clear=maybe(asset.clear);
 ok(clear&&clear.id!==left.id&&clear.id!==right.id&&clear.id!==h.id,'old helper is missing');
 if(owner.clear)ok(owner.clear===asset.clear&&owner.source===h.source.id,'old instance identity changed');
 if(phase==='saveAs'){
  var dest=new File(x.next);
  ok(trial.name==='trial.aep'&&dest.name==='baseline.aep'&&x.sourceCase===true,'unexpected baseline path');
  checkFile(dest);p.save(dest);ok(is(dest)&&!p.dirty,'cannot save Roto fixture');return ownDoc();
 }
 if(phase==='oldSnapshot')return current();
 ok(phase==='oldChange'&&trial.name==='baseline.aep'&&owner.clear===asset.clear&&
   !h.locked&&!clear.locked,'only alter the disposable old Roto layer');
 app.beginUndoGroup('Dove QA old Roto');
 try{
  if(ch==='name')h.name=h.name+' QA';
  else if(ch==='position'){
   var pos=point(h,'Position');pos[0]+=17;tr(h,'Position').setValue(pos);
  }else if(ch==='lock')h.locked=true;
  else if(ch==='delete')h.remove();
  else if(ch==='helper'){
   fx=clear.property('ADBE Effect Parade').addProperty('ADBE Slider Control');
   fx.name=x.tag+' slider';fx.property(1).setValue(31);
  }else if(ch==='source'||ch==='both'){
   tr(right,'Opacity').setValue(63);
   if(ch==='both')h.name=h.name+' QA';
  }
  else throw Error('unsupported replacement fixture edit');
 }finally{app.endUndoGroup();}
 return current();
}
function localLabel(q){return {id:q.targetId,uid:q.instanceUid};}
async function run(a,baseline){
 const {env,check,command,own}=a;
 const params={style:2,durationFrames:12},preset={id:'roto-2',name:'QA Roto'};
 async function capture(owner){
  const src=owner?await command('read',{targetId:owner.id}):null;
  if(src){A.equal(src.instanceUid,owner.uid);A.equal(src.mode,'roto');}
  const extra=src?{targetId:owner.id,expectSig:src.sig}:{};
  const q=await command('rotoCapture',{params,frames:12,expect:{time:18/30,projectKey:env.epoch},...extra});
  a.track(q.job,'capture');await a.wait(q,true);return q.job.id;
 }
 async function prepare(job){
  const r=await command('rotoPrepare',{capture:job,params});
  a.track(r,'roto');A.equal(r.reuse,false);A.equal(r.frames,12);await a.waitRoto(r);return r;
 }
 async function synthesize(q,prior){
  const descriptors=a.seed(q);
  const old=await command('rotoBuild',{job:q.job,params,preset});a.done();
  const o=localLabel(old);
  A.ok(o.id>0&&o.uid===q.job);A.equal(old.mode,'roto');A.equal(old.roto.frames,12);
  if(prior){A.notEqual(o.uid,prior.uid);A.notEqual(o.id,prior.id);}
  env.rotoOwner={test:env.tag,...o};const shot=await own('oldSnapshot');
  A.equal(shot.host.id,o.id);A.ok(shot.support.id>0);A.equal(shot.n,4);
  Object.assign(env.rotoOwner,{clear:shot.support.id,source:shot.host.source});
  const digest=sha(JSON.stringify({left:shot.a,right:shot.b}));A.equal(digest,baseline.animation);
  check('G07',prior?'replacement-control':'replacement-initial',{target:env.rotoOwner,
   synthetic:true,fieldCount:descriptors.length,prepared:q.job,frames:q.frames,animation:digest});
  return env.rotoOwner;
 }
 const owner=await synthesize(await prepare(await capture(null)),null);
 await a.open('saveAs','baseline.aep');
 const original=await own('oldSnapshot');
 const matrix=[['pre','name','TARGET_CHANGED'],['post','source','SOURCE_CHANGED'],['post','both','SOURCE_CHANGED'],['post','position','TARGET_CHANGED'],
  ['post','helper','TARGET_CHANGED'],['post','lock','LOCKED_LAYER'],['post','delete','TARGET_GONE']];
 for(const [phase,change,reason]of matrix){
  const id=await capture(owner),ready=phase==='post'?await prepare(id):null;
  const before=await own('oldSnapshot');A.deepEqual(before,original);
  const manual=await own('oldChange',{change});A.notDeepEqual(manual,before);
  const denied=ready?await command('rotoBuild',{job:ready.job,params,preset},[reason]):
   await command('rotoPrepare',{capture:id,params},[reason]);
  if(change==='source'||change==='both'){
   A.equal(manual.opacity,63);A.equal(manual.host.name!==before.host.name,change==='both');
   A.equal(/原 Roto 或辅助层/.test(denied.error),change==='both');
  }
  const after=await own('oldSnapshot',{change});A.deepEqual(after,manual);
  await a.cancelJob();A.deepEqual(await own('oldSnapshot',{change}),manual);
  await a.open('discard','baseline.aep');
  A.deepEqual(await own('oldSnapshot'),original);
  check('G07','replacement-'+phase+'-'+change,{code:denied.code,capture:id,prepared:ready?ready.job:null,
   frames:ready?ready.frames:0,old:owner.id,before:sha(JSON.stringify(before)),manual:sha(JSON.stringify(manual)),
   after:sha(JSON.stringify(after)),unchanged:true});
 }
 await synthesize(await prepare(await capture(owner)),owner);
}
module.exports={field,createFields,verifyFields,trialAction,run};
