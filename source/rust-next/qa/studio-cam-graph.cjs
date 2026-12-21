'use strict';
// No operation is launched by importing this module. The sole AE operator uses studio-cam-native.cjs.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const {tick}=require('./studio-ledger.cjs');
function cameraInfo(x,comp,move,mm){
 if(mm.kind!=='move'||!mm.rig)throw Error('unexpected move');
 var lens=g.DoveCamera.rigOf(comp,mm.rig),rm=lens&&g.DoveCamera.metadata(lens);
 if(!lens||!lens.enabled||!rm||rm.kind!=='rig'||rm.sourceId!==x.source||rm.uid!==mm.rig)
  throw Error('unexpected camera host');
 var state=g.DoveCamera.info(move),scene=p.itemByID(rm.assets.scene),raw=rm.params;
 if(state.state!=='ready'||!scene||!(scene instanceof CompItem)||state.rig.moves.length!==1)throw Error('incomplete camera structure');
 var i,j,l,cam=null,subj=null,back=null,near=null,far=null,blur=null,map=null,fl;
 function effect(layer,name){
  var pool=layer.property('ADBE Effect Parade'),n,e;
  for(n=1;pool&&n<=pool.numProperties;n++){e=pool.property(n);if(e.name===name)return e;}
  return null;
 }
 function plane(layer){
  var fx=effect(layer,'Dove \u96fe');
  return {id:layer.id,source:layer.source?layer.source.id:null,active:!!layer.enabled,three:!!layer.threeDLayer,
    fog:fx?{type:fx.matchName,active:!!fx.enabled,amount:fx.property('ADBE Tint-0003').value}:null};
 }
 for(i=1;i<=scene.numLayers;i++){
  l=scene.layer(i);
  if(l.name==='\u5fb7\u8299 \u00b7 \u6444\u50cf\u673a')cam=l;
  else if(l.name==='\u4e3b\u4f53')subj=plane(l);
  else if(l.name==='\u80cc\u666f')back=plane(l);
  else if(l.name==='\u80cc\u666f\u00b7\u8fd1')near=plane(l);
  else if(l.name==='\u80cc\u666f\u00b7\u8fdc')far=plane(l);
  else if(l.name==='Dove \u00b7 \u6df1\u5ea6\u56fe')map={id:l.id,index:l.index,source:l.source.id,active:!!l.enabled};
  else if(l.name==='Dove \u00b7 \u666f\u6df1'){
   fl=effect(l,'Dove \u666f\u6df1');
   if(!fl)throw Error('missing depth lens effect');
   blur={id:l.id,active:!!l.enabled,adjustment:!!l.adjustmentLayer,type:fl.matchName,
    radius:fl.property('ADBE Camera Lens Blur-0001').value,source:fl.property('ADBE Camera Lens Blur-0010').value,
    keys:fl.property('ADBE Camera Lens Blur-0013').numKeys};
  }
 }
 if(!cam||!cam.enabled||!back)throw Error('missing active camera or background');
 function footage(id,depth){
  var it=id&&p.itemByID(id);
  if(!it||!(it instanceof FootageItem)||!it.file||it.footageMissing)throw Error('missing camera footage');
  var result={id:id,file:it.file.fsName,w:it.width,h:it.height,frames:Math.round(it.duration/it.frameDuration)};
  // Keep original observations. Rounding a fractional duration to a count
  // is insufficient, as is testing only the filename of an active proxy.
  if(depth)result.readback={duration:it.duration,frameDuration:it.frameDuration,compDurationPerFrame:comp.frameDuration,
    isStill:it.mainSource.isStill,useProxy:it.useProxy};
  return result;
 }
 var tr=cam.property('ADBE Transform Group'),opt=cam.property('ADBE Camera Options Group');
 var pos=tr.property('ADBE Position'),ori=tr.property('ADBE Orientation'),zoom=opt.property('ADBE Camera Zoom');
 var times=[18,21,24,27,29],samples=[],t;
 for(j=0;j<times.length;j++){
  t=comp.frameDuration*times[j];samples.push({frame:times[j],pos:pos.valueAtTime(t,false),
    ori:ori.valueAtTime(t,false),zoom:zoom.valueAtTime(t,false)});
 }
 return {id:move.id,uid:mm.uid,rig:lens.id,rigUid:rm.uid,source:rm.sourceId,rigActive:!!lens.enabled,scene:scene.id,
  type:mm.type,params:mm.params,rp:raw,masks:rm.assets.masks?footage(rm.assets.masks):null,
  subject:rm.subject,subj:subj,back:back,near:near,far:far,map:map,blur:blur,layered:!!state.rig.layered,
  depth:rm.depth?{backend:rm.depth.backend,assets:rm.depth.assets,footage:footage(rm.depth.assets.depth,true),
    subjects:rm.depth.subjSeq||[],subject:rm.depth.subject,
    count:rm.depth.subjSeq?rm.depth.subjSeq.length:0,stride:rm.depth.stride,thr:rm.depth.thr}:null,
  errors:[pos.expressionError||'',ori.expressionError||'',zoom.expressionError||''],samples:samples,
  dof:opt.property('ADBE Camera Depth of Field').value,aperture:opt.property('ADBE Camera Aperture').value,
  focus:opt.property('ADBE Camera Focus Distance').valueAtTime(24*comp.frameDuration,false)};
}
// This exercise owns one 18-frame, unstrided 640x360 depth sequence. The
// optional UI diagnostic is never a sequence member. AE's frame count is
// an independent observation; do not derive it from the directory listing.
function depthProof(dir,stamp,meta,x){
 const d=meta.depth,N=18,W=640,H=360,previewName='depth_preview.png';
 a.equal(x.frames,N,'AE depth source must contain exactly 18 frames');
 a.equal(d.count,N,'AE subject series must match the source span');a.equal(d.stride,1);
 a(Number.isSafeInteger(x.id)&&x.id>0);a.equal(d.assets.depth,x.id);a.equal(meta.map.source,x.id);a.equal(meta.map.active,false);
 const r=x.readback;a(r,'AE did not report actual duration or proxy state');
 a.equal(r.isStill,false,'AE depth is not a sequence');a.equal(r.useProxy,false,'AE is using a depth proxy');
 for(const k of ['duration','frameDuration','compDurationPerFrame'])a(Number.isFinite(r[k])&&r[k]>0,k);
 a(Math.abs(r.duration/r.frameDuration-N)<=.0001,'AE nonintegral or wrong source frame extent');
 a(Math.abs(r.frameDuration/(d.stride*r.compDurationPerFrame)-1)<=.0001,'AE footage cadence mismatch');
 a(Math.abs(r.compDurationPerFrame*30-1)<=.0001,'unexpected fixture frame rate');
 a(Array.isArray(d.subjects));a.equal(d.subjects.length,N,'AE subject sequence length');
 a.deepEqual([x.w,x.h],[W,H],'AE footage size');
 const names=Array.from({length:N},(_,i)=>'depth_'+tick(i)+'.png');
 const entries=fs.readdirSync(dir),present=entries.includes(previewName),onnx=/^onnx-(dml|cpu)$/.test(d.backend);
 if(/^onnx/i.test(d.backend))a(onnx,'unexpected ONNX provider');
 if(onnx)a(present,'missing ONNX preview');
 const pngs=entries.filter(k=>/\.png$/i.test(k)||/^depth/i.test(k));
 a.deepEqual(pngs.sort(),names.concat(['depth.json'],present?[previewName]:[]).sort(),'unexpected depth file set');
 function read(name,cap){
  const f=path.join(dir,name),stat=disk.regular(f);a(stat.size>0&&stat.size<=cap,name+' size');
  const b=fs.readFileSync(f);a.equal(stat.size,b.length);return b;
 }
 const data=read('depth.json',1<<20),info=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
 a.equal(info.count,N);a.deepEqual(info.size,[W,H]);a(Array.isArray(info.frames));a.equal(info.frames.length,N);
 a(d.backend&&typeof d.backend==='string');a.equal(info.backend,d.backend);a.deepEqual(info.thresholds,d.thr);
 const unit=v=>Number.isFinite(v)&&v>=0&&v<=1;
 const median=xs=>xs.slice().sort((p,q)=>p-q)[Math.floor(xs.length/2)];
 for(const [i,row]of info.frames.entries()){
  a.equal(row.i,i,'manifest order');
  for(const k of ['file','name'])if(Object.hasOwn(row,k))a.equal(row[k],names[i],'manifest filename');
  a(unit(row.near)&&unit(row.far)&&row.near>=row.far,'invalid depth interval');
  // A missing estimate is distinct from zero. Core ML may omit an
  // optional key. The camera always stores a null slot in that case.
  a(row.subject==null||unit(row.subject),'invalid subject depth');
  const expected=row.subject==null?null:Math.round(row.subject*1000)/1000;
  a.equal(d.subjects[i],expected,'AE subject mismatch at '+i);
 }
 a(info.subject==null||unit(info.subject),'invalid aggregate subject depth');
 a.equal(d.subject??null,info.subject??null,'AE aggregate subject mismatch');
 a(unit(d.thr.near)&&unit(d.thr.far)&&d.thr.near>=d.thr.far);
 if(onnx){
  for(const k of ['near','far'])a.equal(d.thr[k],median(info.frames.map(v=>v[k])),'threshold median');
  const subjects=info.frames.map(v=>v.subject).filter(v=>v!=null);
  a.equal(info.subject??null,subjects.length?median(subjects):null,'subject median');
 }
 function load(name,bits){
  const raw=read(name,2<<20);a(png.complete(raw),name+' incomplete');
  a.equal(raw.toString('ascii',12,16),'IHDR');a.equal(raw.readUInt32BE(16),W);a.equal(raw.readUInt32BE(20),H);
  a.equal(raw[24],bits,name+' bit depth');a.equal(raw[25],0,name+' grayscale');
  const crc=require('node:zlib').crc32;
  if(crc){
   let p=8;
   while(p<raw.length){
    a(p+12<=raw.length);const end=p+8+raw.readUInt32BE(p);a(end+4<=raw.length);
    a.equal(crc(raw.subarray(p+4,end)),raw.readUInt32BE(end),name+' PNG checksum');p=end+4;
   }
  }
  const pic=png.decode(raw);a.deepEqual([pic.width,pic.height,pic.depth,pic.channels,pic.data.length],[W,H,bits,1,W*H]);
  return {plane:pic.data,desc:{name,sha:disk.sha(raw),bytes:raw.length,w:W,h:H,depth:bits,channels:1}};
 }
 const samples=[];let preview=null;
 for(const [i,name]of names.entries()){
  const {plane,desc}=load(name,16),row=info.frames[i];
  for(const key of ['sha','sha256'])if(Object.hasOwn(row,key))a.equal(row[key],desc.sha,'manifest SHA');
  let lo=65535,hi=0,aboveHalf=0;
  for(const v of plane){if(v<lo)lo=v;if(v>hi)hi=v;if(v*2>65535)aboveHalf++;}
  if(onnx){
   // The generator takes 35% and 70% every seventh sample from the
   // floating map, rounds JSON to 4 decimal places and PNG to uint16.
   const points=new Uint16Array(Math.ceil(plane.length/7));
   for(let j=0;j<points.length;j++)points[j]=plane[7*j];points.sort();
   for(const [key,f]of [['near',.7],['far',.35]]){
    const v=points[Math.floor(f*points.length)]/65535;
    a(Math.abs(row[key]-v)<=.00005+.5/65535+1e-12,name+' does not match depth.json '+key);
   }
  }
  if(!i&&present){
   const other=load(previewName,8);preview=other.desc;
   a.notEqual(preview.sha,desc.sha);
   // 65535 = 255 * 257. Nearest rounding the same clamped float
   // in both depths gives an exact relationship, including ties.
   for(let j=0;j<plane.length;j++)if(other.plane[j]!==Math.round(plane[j]/257))a.fail('preview differs from depth_0000');
   preview.frame=0;preview.matchesFirst=true;
  }
  samples.push({...desc,index:i,lo,hi,aboveHalf});
 }
 a(samples.some(t=>t.lo<t.hi));a(new Set(samples.map(t=>t.sha)).size>=2,'static depth');
 return {asset:x.id,prefix:'depth_',directory:stamp,samples,preview,readback:{...r,subjects:d.subjects.slice()},
  manifest:{sha:disk.sha(data),count:info.count,size:info.size,backend:info.backend,thresholds:info.thresholds}};
}
function mediaProof(out,meta,kind,ruler=false){
 a(['masks','depth'].includes(kind));
 const x=kind==='masks'?meta.masks:meta.depth?.footage;
 if(kind==='depth'){
  a(!ruler&&x,'missing camera depth footage');
  a(path.isAbsolute(x.file)&&!x.file.split(/[\\/]/).some(v=>v==='.'||v==='..'),'expected absolute camera source');
 }
 if(!x)return null;
 const root=path.join(out,'fixture 德芙运镜'),file=path.resolve(x.file),relative=path.relative(root,file);
 const pieces=relative.split(path.sep),prefix=kind==='masks'?'amask_':'depth_';
 a.equal(pieces.length,3);a.match(pieces[0],/^Cam_[a-z0-9]+$/);a.equal(pieces[1],'out');
 if(kind==='masks')a.equal(pieces[0],meta.rigUid);
 const dir=disk.child(root,pieces.slice(0,2));
 a.equal(pieces[2],prefix+'0000.png');a.equal(file,path.join(dir,pieces[2]));
 if(kind==='depth')return depthProof(dir,pieces[0],meta,x);
 const names=fs.readdirSync(dir).filter(name=>name.startsWith(prefix)&&name.endsWith('.png')).sort();
 a.equal(names.length,x.frames);
 if(ruler){a.equal(kind,'masks');a.equal(x.frames,60,'old top shot spans two seconds at 30 fps');}
 else a(x.frames>=2&&x.frames<=36);
 const samples=[];
 for(let i=0;i<names.length;i++){
  a.equal(names[i],prefix+tick(i)+'.png');
  const f=path.join(dir,names[i]);disk.regular(f);
  const raw=fs.readFileSync(f);a(png.complete(raw));
  const pic=png.decode(raw);a.equal(pic.width,x.w);a.equal(pic.height,x.h);
  const max=pic.depth===16?65535:255;
  let lo=max,hi=0,n=0;
  for(let j=0;j<pic.data.length;j+=pic.channels){
   const v=pic.data[j];if(v<lo)lo=v;if(v>hi)hi=v;if(v*2>max)n++;
  }
  samples.push({index:i,sha:disk.sha(raw),lo,hi,depth:pic.depth,aboveHalf:n});
 }
 a(samples.some(m=>m.lo<m.hi),'flat input maps');
 a(new Set(samples.map(m=>m.sha)).size>=2,'static map for moving test source');
 return {asset:x.id,prefix,directory:pieces[0],samples};
}
function validateGraph(m,source,mode){
 a.equal(m.source,source);a(m.rigActive);a(m.back?.active&&m.back.three);
 a(!m.errors.some(Boolean),'camera expression error '+JSON.stringify(m.errors));
 a.equal(m.samples.length,5);
 for(const sample of m.samples){
  a(sample.zoom>0&&Number.isFinite(sample.zoom));a.equal(sample.pos.length,3);a.equal(sample.ori.length,3);
  a([...sample.pos,...sample.ori].every(Number.isFinite));
 }
 a.equal(!!m.masks,!!mode.split);a.equal(!!m.rp.split,!!mode.split);
 if(mode.split)a(m.subj?.active&&m.subj.three&&m.masks.frames>=2);
 else a.equal(m.subj,null);
 a.equal(!!m.depth,!!mode.depth);a.equal(!!m.rp.layers,!!mode.depth);
 a.equal(!!m.layered,!!(m.rp.parallax&&(mode.split||mode.depth)));
 if(!mode.depth){
  for(const k of ['near','far','map','blur'])a.equal(m[k],null,k);
  a(!m.back.fog&&!m.subj?.fog);return;
 }
 a(m.near.active&&m.near.three&&m.far.active&&m.far.three);
 const d=m.depth;a(d.backend);a.equal(d.assets.near,m.near.source);a.equal(d.assets.mid,m.back.source);
 a.equal(d.assets.fill,m.far.source);a.equal(d.assets.depth,m.map.source);a(!m.map.active);
 a(m.blur.adjustment&&m.blur.type==='ADBE Camera Lens Blur');a.equal(m.blur.source,m.map.index);
 a.equal(m.blur.active,m.rp.lensBlur>0);
 a(Math.abs(m.blur.radius-m.rp.lensBlur*.0003*640)<.1,'wrong actual lens radius');
 for(const [plane,factor] of [[m.near,.12],[m.back,.4],[m.far,.75],[m.subj,.04]]){
  if(!plane)continue;
  a.equal(plane.fog.type,'ADBE Tint');a.equal(plane.fog.active,m.rp.fog>0);
  a(Math.abs(plane.fog.amount-factor*m.rp.fog)<.1,'wrong tint weight');
 }
}
function compareFrames(fileA,fileB){
 function read(f){disk.regular(f);return png.decode(fs.readFileSync(f));}
 return pixelDiff(read(fileA),read(fileB));
}
function pixelDiff(a0,b){
 a.equal(a0.width,b.width);a.equal(a0.height,b.height);
 for(const img of [a0,b])a((img.channels===3||img.channels===4)&&[8,16].includes(img.depth));
 const count=a0.width*a0.height,divA=a0.depth===16?257:1,divB=b.depth===16?257:1;
 let changed=0,visible=0,alphaLoss=0,peak=0,sum=0,edges=0,energy=0;
 for(let i=0;i<count;i++){
  const u=i*a0.channels,v=i*b.channels,x=i%a0.width,y=Math.floor(i/a0.width);
  const alphaA=a0.channels===4?a0.data[u+3]/divA:255,alphaB=b.channels===4?b.data[v+3]/divB:255;
  if(alphaB+.5<alphaA)alphaLoss++;
  let max=Math.abs(alphaB-alphaA),delta=0;
  for(let c=0;c<3;c++){
   const error=Math.abs(a0.data[u+c]/divA-b.data[v+c]/divB);max=Math.max(max,error);delta+=error;
  }
  if(max>0)changed++;
  if(max>2){visible++;if(x<a0.width*.05||x>=a0.width*.95||y<a0.height*.05||y>=a0.height*.95)edges++;}
  if(max>peak)peak=max;sum+=delta;energy+=delta*delta;
 }
 return {count,changed,visible,alphaLoss,edges,peak,mae:sum/(count*3),rmsMeanRGB:Math.sqrt(energy/count)/3};
}
module.exports={cameraInfo,mediaProof,validateGraph,compareFrames,pixelDiff};
