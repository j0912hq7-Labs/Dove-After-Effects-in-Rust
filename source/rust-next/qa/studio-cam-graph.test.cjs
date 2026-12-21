'use strict';
// No host, no browser. Keep these guards deterministic and runnable without a DOVE_LAB.
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {validateGraph,pixelDiff,cameraInfo}=require('./studio-cam-graph.cjs');
const {routes,verifyDelta,switches}=require('./studio-cam-native.cjs');
const {scopedCode,targetOf}=require('./studio-cam-bench.cjs');
function scene(split,depth){
 const c=(id,k)=>({active:true,three:true,source:id,fog:depth?{amount:85*k,active:true,type:'ADBE Tint'}:null});
 return {source:22,rigActive:true,rp:{split:+split,layers:+depth,parallax:50,lensBlur:42,fog:85},
  masks:split?{frames:18}:null,back:c(9,.4),subj:split?c(10,.04):null,
  near:depth?c(8,.12):null,far:depth?c(7,.75):null,layered:split||depth,depth:depth?{
   backend:'test',assets:{near:8,mid:9,fill:7,depth:11}}:null,errors:[],
  map:depth?{index:6,source:11,active:false}:null,
  blur:depth?{active:true,adjustment:true,type:'ADBE Camera Lens Blur',source:6,radius:8.064}:null,
  samples:Array.from({length:5},()=>({pos:[320,180,-500],ori:[0,0,0],zoom:500}))};
}
test('17 camera routes plus explicit foreground, foreground + depth and depth-only',()=>{
 const plain=routes('plain');a.equal(plain.cards.length,17);a(!plain.split&&!plain.depth);
 for(const c of plain.cards)a.deepEqual(routes(c.id).cards,[c]);
 a.equal(routes('once').cards[0].id,'dollyZoom');a(routes('once').split&&!routes('once').depth);
 a(routes('depth').split&&routes('depth').depth);
 a.equal(routes('depthonly').cards[0].id,'push');a(!routes('depthonly').split&&routes('depthonly').depth);
 a.throws(()=>routes('roto-0'));
});
test('a stored switch alone is never proof of a usable graph',()=>{
 for(const split of [false,true])for(const depth of [false,true])validateGraph(scene(split,depth),22,{split,depth});
 for(const spoil of [
  m=>m.rigActive=false,m=>m.samples[2].zoom=NaN,m=>m.errors=['silent failure'],m=>m.back.active=false,m=>m.masks=null,
  m=>m.near.three=false,m=>m.subj=null,m=>m.depth.backend='',m=>m.near.fog.amount=0,m=>m.far.fog.amount=0,
  m=>m.subj.fog.type='tint',m=>m.blur.radius=42,m=>m.blur.source=0,m=>m.blur.active=false,m=>m.map.active=true,
  m=>m.depth.assets.near=7,m=>m.rp.layers=0,m=>m.source=23
 ]){
  const m=scene(true,true);spoil(m);a.throws(()=>validateGraph(m,22,{split:true,depth:true}));
 }
 const disabled=scene(false,false);disabled.near={active:true};
 a.throws(()=>validateGraph(disabled,22,{split:false,depth:false}));
});
test('decoded 8/16 images distinguish sub-threshold change, visible change and lost alpha',()=>{
 const one={width:1,height:1,depth:8,channels:4,data:[100,20,7,255]};
 const two={...one,depth:16,data:one.data.map(v=>v*257)};
 a.equal(pixelDiff(one,two).changed,0);
 two.data[0]++;a.equal(pixelDiff(one,two).changed,1);a.equal(pixelDiff(one,two).visible,0);
 two.data[1]+=771;a.equal(pixelDiff(one,two).visible,1);
 two.data[3]-=500;a.equal(pixelDiff(one,two).alphaLoss,1);
 a.throws(()=>verifyDelta({alphaLoss:1,peakVisible:1},'visible','alpha'));
 a.throws(()=>verifyDelta({alphaLoss:0,peakChanged:1},'same','zero'));
 a.throws(()=>verifyDelta({alphaLoss:0,peakVisible:0},'visible','flat'));
});
test('serialized read-only AE probe follows both move and rig IDs; rejects unseen source',()=>{
 class CompItem{}
 class FootageItem{}
 const context={epoch:'test',content:'feedbabe'},card={id:'push',kind:'camera'},prepared={id:7,source:[{id:22}]};
 const m={kind:'move',preset:'push',rig:'Cam_2',uid:'Cam_3',type:'push',params:{durationFrames:12}};
 const rig={id:44,enabled:true},rm={kind:'rig',sourceId:22,uid:m.rig,assets:{scene:4},params:{layers:0,split:0,focal:40,parallax:50}};
 const move={id:43,enabled:true};
 const shot={id:7,mark:'owned',effects:[{id:43,active:true,kind:'camera',preset:'push',first:18,last:29,peak:24,proof:JSON.stringify(m.params),uid:m.uid}]};
 const target=targetOf(card,shot,prepared);
 const property=name=>({value:0,expressionError:'',property,valueAtTime:()=>name==='ADBE Camera Zoom'?711:[320,180,-711]});
 const bg={id:2,name:'背景',source:{id:3},enabled:true,threeDLayer:true,property:()=>null};
 const cam={name:'德芙 · 摄像机',enabled:true,property};
 const scene=Object.assign(new CompItem(),{id:4,numLayers:2,layer:k=>k===1?cam:bg});
 const comp=Object.assign(new CompItem(),{id:7,comment:'owned',width:640,height:360,time:.6,frameDuration:1/30,resolutionFactor:[1,1],numLayers:2,layer:k=>k===1?move:rig});
 const f=Object.assign(new FootageItem(),{file:{fsName:'/owned/depth_0000.png'},footageMissing:false,width:640,height:360,
  useProxy:false,duration:.6,frameDuration:1/30,mainSource:{isStill:false}});
 const p={activeItem:comp,itemByID:id=>id===4?scene:id===11?f:null,renderQueue:{rendering:false}};
 const g={DoveContent:context.content,DoveRustHost:{epoch:()=>context.epoch},DoveJSON:JSON,DoveRoto:{isReveal:()=>false},
  DoveCamera:{isMove:l=>l===move,metadata:l=>l===move?m:rm,rigOf:()=>rig,info:()=>({state:'ready',rig:{moves:[m],layered:false}})}};
 const run=source=>vm.runInNewContext('(function(){'+scopedCode(cameraInfo,context,shot,card,target,{source})+'})()',{p,g,app:{version:'27.0x78'},CompItem,FootageItem});
 validateGraph(run(22),22,{split:false,depth:false});a.throws(()=>run(23));rig.enabled=false;a.throws(()=>run(22));rig.enabled=true;
 rm.depth={assets:{depth:11},stride:1,subject:.4678,subjSeq:Array(18).fill(null)};rm.depth.subjSeq[7]=.468;
 const d=JSON.parse(JSON.stringify(run(22))).depth;
 a.equal(d.subject,.4678);a.deepEqual(d.subjects,rm.depth.subjSeq);a.equal(d.footage.frames,18);
 a.deepEqual(d.footage.readback,{duration:.6,frameDuration:1/30,compDurationPerFrame:1/30,isStill:false,useProxy:false});
 f.duration=18.2/30;f.useProxy=true;f.mainSource.isStill=true;
 const r=run(22).depth.footage;a.equal(r.frames,18);
 a.equal(r.readback.duration,f.duration);a(r.readback.isStill&&r.readback.useProxy);
});
test('the selected switch is scoped to a unique label and the right subtree',()=>{
 const row={querySelector:key=>key==='.label'?{textContent:'深度分层'}:button};
 const button={getAttribute:()=> 'false',parentNode:row};
 const root={children:[{},row],querySelectorAll:()=>[row]};row.parentNode=root;row.children=[{},button];
 const read=()=>vm.runInNewContext('('+switches.toString()+')("groups","深度分层")',{document:{getElementById:()=>root}});
 a.equal(read().selector,'#groups > :nth-child(2) > :nth-child(2)');
 root.querySelectorAll=()=>[row,row];a.throws(read);
});

// Small encoded charts in memory. The exercise's full dimensions and all
// 18 images are used. No files, project, model, connection or AE writes.
function depthFixture(){
 const path=require('node:path'),png=require('../Dove/js/png.js'),hash=require('./studio-assets.cjs').sha;
 const x=scene(true,true),d=x.depth,W=640,H=360,count=18,stamp='Cam_case01';
 const out=path.resolve('only-in-memory'),root=path.join(out,'fixture \u5fb7\u8299\u8fd0\u955c');
 const dir=path.join(root,stamp,'out'),name=i=>'depth_'+String(i).padStart(4,'0')+'.png';
 const files=new Map(),frames=[],checks=[];
 const round=u=>Math.round(u/65535*10000)/10000;
 for(let i=0;i<count;i++){
  const lo=2000+i*1000,hi=34000+i*1000,p=new Uint16Array(W*H);
  p.fill(lo);p.fill(hi,W*H/2);
  frames.push({i,near:round(hi),far:round(lo),subject:null});
  files.set(name(i),png.encode(W,H,'gray16',p));
  if(i===0)files.set('depth_preview.png',png.encode(W,H,'gray8',Uint8Array.from(p,v=>Math.round(v/257))));
 }
 const thresholds={near:frames[9].near,far:frames[9].far},info={count,thresholds,subject:null,size:[W,H],frames,backend:'onnx-dml'};
 const manifest=()=>files.set('depth.json',Buffer.from(JSON.stringify(info)));manifest();
 Object.assign(d,{backend:info.backend,count,stride:1,thr:{...thresholds},subject:null,subjects:Array(count).fill(null),
   footage:{id:d.assets.depth,file:path.join(dir,name(0)),w:W,h:H,frames:count,
    readback:{duration:.6,frameDuration:1/30,compDurationPerFrame:1/30,isStill:false,useProxy:false}}});
 const raw=f=>{a.equal(path.dirname(f),dir);const b=files.get(path.basename(f));a(b);return b;};
 const mem={readdirSync:f=>{a.equal(f,dir);return [...files.keys()];},readFileSync:f=>raw(f)};
 const disk={sha:hash,regular:f=>{checks.push(path.basename(f));return {size:raw(f).length};},
   child:(base,pieces)=>{a.equal(base,root);a.deepEqual(pieces,[stamp,'out']);return dir;}};
 const fn=require('node:fs').readFileSync(require.resolve('./studio-cam-graph.cjs'),'utf8');
 const m={exports:{}};
 vm.compileFunction(fn,['require','module'])(k=>k==='node:fs'?mem:k==='./studio-assets.cjs'?disk:require(k),m);
 return {x,d,files,frames,info,manifest,checks,name,hash,png,inspect:()=>m.exports.mediaProof(out,x,'depth')};
}
test('the 18-frame depth sequence has a separate grayscale first-frame preview and a hashed manifest',()=>{
 const t=depthFixture(),z=t.inspect();
 a.equal(z.samples.length,18);a.equal(t.checks.length,20);
 for(const [i,proof]of z.samples.entries()){
  a.equal(proof.index,i);a.equal(proof.name,t.name(i));a.equal(proof.depth,16);
  a.equal(proof.sha,t.hash(t.files.get(t.name(i))));a.equal(proof.channels,1);
 }
 a.equal(z.manifest.sha,t.hash(t.files.get('depth.json')));a.equal(z.manifest.count,18);
 a.equal(z.preview.frame,0);a.equal(z.preview.depth,8);a.equal(z.preview.name,'depth_preview.png');
 a.equal(z.preview.sha,t.hash(t.files.get(z.preview.name)));a(z.preview.matchesFirst);
 a(!z.samples.some(o=>o.name===z.preview.name||o.sha===z.preview.sha));a.deepEqual(t.inspect(),z);
 t.info.backend=t.d.backend='onnx-cpu';t.manifest();a.equal(t.inspect().manifest.backend,'onnx-cpu');
});
test('AE must actually see 18 official frames, the correct incoming asset and its exact source dimensions',()=>{
 const t=depthFixture();const base=structuredClone(t.x);
 for(const fail of [m=>m.depth.footage.frames=19,m=>m.depth.footage.frames=17,m=>m.depth.footage.frames=18.4,
  m=>m.depth.count=19,m=>m.depth.stride=2,m=>m.depth.footage.id=42,m=>m.map.source=42,m=>m.map.active=true,
  m=>m.depth.footage.w=641,m=>m.depth.footage.h=359,m=>m.depth.footage=null,
  m=>m.depth.footage.file=m.depth.footage.file.replace('0000','0001'),
  m=>m.depth.footage.file=m.depth.footage.file.replace('0000','preview')]){
  Object.assign(t.x,structuredClone(base));fail(t.x);a.throws(t.inspect,String(fail));
 }
});
test('missing, extra, reordered or substituted files and preview corruption fail the same strict sequence gate',()=>{
 const t=depthFixture(),original=new Map(t.files),preview='depth_preview.png';
 const zero=t.png.encode(640,360,'gray8',new Uint8Array(640*360));
 for(const spoil of [
  f=>f.delete(preview),f=>f.delete('depth.json'),f=>f.delete(t.name(6)),
  f=>f.set(t.name(18),original.get(t.name(0))),f=>f.set('depth_001a.png',zero),
  f=>f.set('Depth_preview.PNG',zero),f=>f.set('auxiliary.png',zero),
  f=>f.set(preview,original.get(t.name(0))),f=>f.set(t.name(1),zero),f=>f.set(preview,zero),
  f=>f.set(preview,original.get(preview).subarray(0,-8)),
  f=>f.set(t.name(0),t.png.encode(638,360,'gray16',new Uint16Array(638*360))),
  f=>f.set(preview,t.png.encode(640,360,'rgb',new Uint8Array(3*640*360))),
  f=>{f.set(t.name(1),original.get(t.name(2)));f.set(t.name(2),original.get(t.name(1)));},
  f=>{const b=Buffer.from(original.get(t.name(0)));b[42]^=1;f.set(t.name(0),b);}
 ]){
  t.files.clear();for(const [k,b]of original)t.files.set(k,b);spoil(t.files);a.throws(t.inspect,String(spoil));
 }
});
test('depth manifest order, count, size, provider, quantiles, thresholds, names and optional hashes must agree',()=>{
 const t=depthFixture(),base=structuredClone(t.info);
 for(const spoil of [
  x=>x.frames.reverse(),x=>x.frames[1].i=0,x=>x.frames.pop(),x=>x.frames[1].file='depth_0000.png',
  x=>x.frames[0].sha256='00'.repeat(32),x=>x.count=19,x=>x.size[1]=359,x=>x.backend='other',
  x=>x.thresholds.near-=.1,x=>x.subject=.2,x=>x.frames[0].near+=.0001,x=>x.frames[3].far=-1
 ]){
  Object.assign(t.info,structuredClone(base));spoil(t.info);t.manifest();a.throws(t.inspect,String(spoil));
 }
 Object.assign(t.info,structuredClone(base));t.info.frames[0].sha256=t.hash(t.files.get(t.name(0)));
 t.info.frames[0].file=t.name(0);t.manifest();a.equal(t.inspect().samples.length,18);
});
test('a complete, unproxied 30 fps AE source must independently span 18 frames',()=>{
 const t=depthFixture(),base=structuredClone(t.x);
 for(const spoil of [
  m=>delete m.depth.footage.readback,m=>delete m.depth.footage.readback.useProxy,
  m=>m.depth.footage.readback.isStill=true,m=>m.depth.footage.readback.useProxy=true,
  m=>m.depth.footage.readback.duration=18.42/30,m=>m.depth.footage.readback.duration=0,
  m=>m.depth.footage.readback.frameDuration=NaN,m=>m.depth.footage.readback.compDurationPerFrame=1/24,
  m=>Object.assign(m.depth.footage.readback,{duration:18/24,frameDuration:1/24}),
  m=>Object.assign(m.depth.footage.readback,{duration:18/24,frameDuration:1/24,compDurationPerFrame:1/24}),
  m=>{m.depth.footage.id=m.depth.assets.depth=m.map.source=null;},
  m=>m.depth.footage.file=m.depth.footage.file.replace(t.name(0),'extra/../'+t.name(0)),
  m=>m.depth.footage.file=t.name(0),m=>delete m.depth.subjects,m=>m.depth.subjects.pop(),
  m=>m.depth.subjects[1]=0,m=>m.depth.subject=.1
 ]){
  Object.assign(t.x,structuredClone(base));spoil(t.x);a.throws(t.inspect,String(spoil));
 }
 Object.assign(t.x,structuredClone(base));t.x.depth.footage.readback.duration+=1e-9;
 const proof=t.inspect();a.equal(proof.readback.duration,t.x.depth.footage.readback.duration);
 a.equal(proof.readback.isStill,false);a.equal(proof.readback.useProxy,false);
});
test('subject sequence in AE has 18 correctly rounded entries, with null distinct from zero',()=>{
 const t=depthFixture();
 [0,null,.1234,.1235,.9999,1].forEach((s,i)=>{t.info.frames[i].subject=s;});
 Object.assign(t.d.subjects,[0,null,.123,.124,1,1]);t.info.subject=t.d.subject=.1235;t.manifest();
 a.deepEqual(t.inspect().readback.subjects,t.d.subjects);
 t.d.subjects[3]=.123;a.throws(t.inspect,/subject mismatch at 3/);t.d.subjects[3]=.124;
 t.d.subjects.reverse();a.throws(t.inspect,/subject mismatch at 0/);t.d.subjects.reverse();
 t.d.subjects[0]=null;a.throws(t.inspect,/subject mismatch at 0/);
});
test('a helper may omit subject keys and preview, while the ONNX diagnostic and complete manifest remain required',()=>{
 const t=depthFixture();
 for(const x of t.info.frames)delete x.subject;
 delete t.info.subject;delete t.d.subject;
 t.info.backend=t.d.backend='coreml';t.files.delete('depth_preview.png');t.manifest();
 const z=t.inspect();a.equal(z.preview,null);a.equal(z.samples.length,18);
 t.info.frames[3].near=1.01;t.manifest();a.throws(t.inspect,/invalid depth interval/);
 t.info.frames[3].near=t.info.frames[4].near;
 t.info.backend=t.d.backend='onnx-cpu';t.manifest();a.throws(t.inspect,/missing ONNX preview/);
 t.info.backend=t.d.backend='onnx-unknown';t.manifest();a.throws(t.inspect,/provider/);
});
