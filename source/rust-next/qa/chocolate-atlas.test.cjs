'use strict';
// Disk-free synthetic counterexamples. These checks do not contact an editor,
// load an installed extension, open a project or manufacture a capture.
const t=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const launcher=require('./chocolate-qa.cjs'),profile=require('./chocolate-profile.cjs');
profile.activate();
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),px=require('./studio-pixels.cjs');
const audit=require('./studio-gallery-audit.cjs'),walk=require('./gallery-walk.cjs');
const {crop}=require('./studio-evaluate.cjs'),{geometry}=require('./studio-partition.cjs');
const png=require('../Dove/js/png.js');
const {windows,energy}=require('./chocolate-audit.cjs');
const {layout}=px,shade=i=>Buffer.alloc(288*162*3,i*17);
const cells=Array.from({length:12},(_,i)=>shade(i));
const sheet=px.sheet(cells),pic=png.decode(sheet);
const fixture=()=>({metadata:{origin:'fictional',gate:{A:[640,360],B:[960,540]},sensorMm:{A:36,B:54},centerCrop:[160,90,640,360],aSource:'7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c',renderer:'test',source:{'model.rs':d.sha('test')},width:640,height:360,
 frameRate:[30,1],framesPerShot:36,pixelAspect:1,encoding:'sRGB RGB8',shots:{A:'first',B:'second'}},
 frames:Array.from({length:72},(_,i)=>{
  const shot=i<36?'A':'B',frame=i%36;
  return {shot,frame,file:shot+'/'+shot+'_'+String(frame).padStart(4,'0')+'.png',bytes:109,sha256:d.sha(String(i))};
 })});
t('chocolate process cannot switch to an archived plate or point to any arbitrary script',()=>{
 a.equal(d.profile.sample,'chocolate-960');a.equal(path.basename(d.reviewRoot),'gallery-release-32');
 a.deepEqual(layout,{source:[640,360],width:1728,height:324,cell:[288,162],columns:6,count:12,fps:30});
 a.equal(d.cards.length,121);a.equal(d.pick('roto').length,4);a.equal(d.pick('camera').length,17);
 a.throws(profile.activate);a.throws(()=>d.locations({},'b3',false));
 for(const x of ['ch1','CH02','ch01/../../','b1','ch1111'])a.throws(()=>profile.checkTag(x));
 for(const x of ['ch01','ch08','ch100'])a.equal(profile.checkTag(x),x);
 for(const x of ['../qa/controls','studio-assets.cjs','studio-depth-order','./studio-assets','constructor','toString'])a.throws(()=>launcher.resolveTarget(x));
 a.equal(launcher.resolveTarget('studio-assets'),path.join(__dirname,'studio-assets.cjs'));
 a.throws(()=>d.resultRoot({run:'ae502',proof:'bogus'}));
 a.throws(()=>d.resultRoot({run:'ae501',proof:'bogus'}));
});
t('the reference windows keep original source time and do not restart B at the cut',()=>{
 const frames=fixture().frames;
 const labels=n=>n.map(i=>frames[i].shot+frames[i].frame);
 const w=windows();
 a.deepEqual(labels(w.transition),'A12 A13 A14 A15 A16 A17 B18 B19 B20 B21 B22 B23'.split(' '));
 a.deepEqual(labels(w.camera),'B18 B19 B20 B21 B22 B23 B24 B25 B26 B27 B28 B29'.split(' '));
 a.equal(energy(shade(0),288),0);
 a.equal(energy(Buffer.from([0,0,0,255,255,255]),2),255);
});
t('the declared native sequence contains two distinct ordered sets of 36 RGB8 frames',()=>{
 a.equal(profile.validateManifest(fixture()).length,72);
 for(const change of [
  x=>x.metadata.frameRate[0]--,x=>x.metadata.width++,x=>x.metadata.height++,x=>x.metadata.pixelAspect=2,
  x=>x.metadata.encoding='sRGB RGBA8',x=>x.metadata.source={},x=>x.metadata.shots.C='third',
  x=>x.frames[0].file='B/B_0000.png',x=>x.frames[1].file='../A/A_0001.png',x=>x.frames[0].shot='B',
  x=>x.frames.push({...x.frames[0]}),x=>x.frames.splice(23,1),x=>x.frames[18].frame=17,x=>x.frames[36].bytes=0,
  x=>x.frames[35].sha256=x.frames[34].sha256,x=>x.frames[4].sha256='text',x=>x.frames.reverse()
 ]){
  const x=fixture();change(x);a.throws(()=>profile.validateManifest(x));
 }
});
t('8 and 16 bit downsampling is per cell and preserves uniform colors and real alpha',()=>{
 for(const depth of [8,16]){
  const unit=depth===8?1:257,p=depth===8?new Uint8Array(640*360*4):new Uint16Array(640*360*4);
  for(let i=0;i<p.length;i+=4){p[i]=17*unit;p[i+1]=89*unit;p[i+2]=210*unit;p[i+3]=255*unit;}
  const native={width:640,height:360,channels:4,depth,data:p};
  let result=px.convert(native,true,true);a.equal(result.translucent,0);
  const rgb=px.resize(result.light);a.equal(rgb.length,288*162*3);
  for(const index of [0,287,288,288*161,288*162-1])a.deepEqual([...rgb.subarray(index*3,index*3+3)],[17,89,210]);
  for(let i=3;i<p.length;i+=4)p[i]=0;
  result=px.convert(native,true,true);a.equal(result.transparent,640*360);a.equal(result.alpha.max,0);
  a(result.rgb.every(v=>v===0));a(px.resize(result.light).some(v=>v>0));
  a(px.resize(px.convert(native,true,false).light).every(v=>v===0));
 }
});
function card(){
 return {id:'bright',first:12,last:23,peak:18,background:'black',
  frames:cells.map((buf,i)=>({i:12+i,cell:d.sha(buf),native:d.sha('n'+i),rgb:d.sha('p'+i),receipt:d.sha('r'+i),alpha:{depth:8},translucent:0}))};
}
t('each RGB cell has the right rectangle, frame number, native digest and opaque display',()=>{
 geometry(sheet,true);a.throws(()=>geometry(sheet,false));
 const other=Buffer.from(sheet);other.writeUInt32BE(1152,16);other.writeUInt32BE(216,20);a.throws(()=>geometry(other,true));
 a.throws(()=>geometry(Buffer.alloc(2097153),true));a.throws(()=>geometry(sheet.subarray(0,44),true));
 for(let i=0;i<12;i++)a.deepEqual(crop(pic,i),cells[i]);
 imp.validateCells(card(),pic);
 for(const change of [
  c=>c.frames[0].i++,c=>c.frames[11].native=c.frames[3].native,c=>c.frames[11].rgb=c.frames[3].rgb,
  c=>c.frames[5].translucent=1,c=>c.peak=24,c=>c.frames.pop(),c=>c.frames[10].cell=c.frames[2].cell
 ]){
  const c=card();change(c);a.throws(()=>imp.validateCells(c,pic));
 }
 const c=card();c.id='roto-cutout';c.background='checker';a.throws(()=>imp.validateCells(c,pic));
 c.frames[3].translucent=20;imp.validateCells(c,pic);
 const swapped=[...cells];[swapped[0],swapped[11]]=[swapped[11],swapped[0]];
 a.throws(()=>imp.validateCells(card(),png.decode(px.sheet(swapped))));
 const still=card(),cloned=[...cells];cloned[7]=cloned[5];still.frames[7].cell=still.frames[5].cell;
 a.throws(()=>imp.validateCells(still,png.decode(px.sheet(cloned))),/duplicate visible/);
});
t('the active gallery checks actual sample identity, all canonical names, and rendered pixels',()=>{
 const refs=d.cards.map(c=>({...c,...card(),id:c.id,background:c.id==='roto-cutout'?'checker':'black',
  file:'img/studio/'+c.id+'.png',sha256:d.sha(c.id),captureContent:'fd123456',tag:'ch01'}));
 const make=()=>{const w={};vm.runInNewContext(imp.scriptFor(refs).toString('utf8'),{window:w});
  return {src:['card-previews','studio'].map(s=>({src:'js/'+s+'.js',defer:true})),kind:'library',active:true,hidden:false,
   locked:false,connected:true,entries:121,manifest:JSON.parse(JSON.stringify(w.DoveCardPreviews)),
   cards:[{id:'bright',label:'AE 样片',title:'亮部先行 · AE 渲染样片',width:288,height:162,frame:6,rgb:cells[6].toString('base64')}]};};
 const validate=view=>audit.validate(audit.decode(view),{cards:refs});
 a.equal(validate(make()),1);
 for(const change of [v=>v.manifest.bright.inputDigest=profile.archive.inputDigest,v=>v.manifest.rgb.sample='coupe-640',
  v=>v.manifest.rgb.name='other',v=>v.cards[0].width=192,v=>v.cards[0].rgb=cells[7].toString('base64')]){
  const v=make();change(v);a.throws(()=>validate(v));
 }
});
t('observer only reads visible RGB crops at the active resolution',()=>{
 for(const area of ['library','camera']){
  const code=audit.script(area);new vm.Script(code);
  a.match(code,/,288,162\)$/);a.doesNotMatch(code,/evalScript|\.(?:click|dispatchEvent|setAttribute|request|focus)\(|\b(?:fetch|require)\b/);
 }
 a.throws(()=>audit.decode({cards:[{rgb:Buffer.alloc(192*108*3).toString('base64')}]}));
});
t('the serialized walk measures a full wrap separately from complete but out-of-order pixels',async()=>{
 const c=card(),run=async reduced=>{
  let now=0,playing=false;
  const el={width:288,height:162,isConnected:true,dataset:{frame:6},getBoundingClientRect(){return {left:0,right:144,top:0,bottom:81,width:144,height:81};},
   getContext(){return {getImageData(x,y,w,h){
    a.deepEqual([x,y,w,h],[0,0,288,162]);const data=new Uint8Array(w*h*4);data.fill(el.dataset.frame*17);
    for(let i=3;i<data.length;i+=4)data[i]=255;
    return {data};
   }};}};
  const card={dataset:{card:c.id,example:'AE 样片'},offsetWidth:144,contains:b=>b===el,querySelector:s=>s==='canvas.studio-sheet'?el:null,
   scrollIntoView(){},dispatchEvent(e){playing=!reduced&&e.type==='mouseenter';if(!playing)el.dataset.frame=6;}};
  const page={querySelectorAll:()=>[card]};
  const w={document:{hidden:false,getElementById:()=>page,documentElement:{classList:{contains:()=>reduced}},elementFromPoint:()=>el},
   setTimeout(fn,ms){now+=ms;if(playing)el.dataset.frame=Math.floor(now*30/1000)%12;fn();},performance:{now:()=>now},
   DovePanelInfo:()=>({page:'library'}),MouseEvent:class{constructor(type){this.type=type;}},matchMedia:()=>({matches:false}),
   btoa:global.btoa,devicePixelRatio:2,innerWidth:330,innerHeight:414};
  const serialized=vm.runInNewContext('('+walk.hover.toString()+')');
  const out=JSON.parse(JSON.stringify(await serialized(w,c.id,6,288,162)));
  walk.verifyFrames(audit.decode(out),c);
  a.equal(out.full,reduced?0:1);a.deepEqual(out.placed.viewport,[330,414]);a.equal(out.placed.dpr,2);
  a.equal(out.cards.length,reduced?1:12);
  a.deepEqual(out.timeline.map(t=>t[0]),reduced?[6]:[0,1,2,3,4,5,6,7,8,9,10,11,0]);
 };
 await run(false);await run(true);
});
t('arrival, hover and reset each require the actual matching frame; reduced motion retains only the cover',()=>{
 const c=card(),sample=(i,phase)=>({id:c.id,frame:i,rgb:cells[i].toString('base64'),phase});
 const make=(reduced=false)=>audit.decode({id:c.id,poster:6,before:6,after:6,reduced,
  cards:reduced?[sample(6)]:cells.map((_,i)=>sample(i)),
  still:[sample(6,'arrival'),sample(6,'reset')]});
 walk.verifyFrames(make(),c);walk.verifyFrames(make(true),c);
 for(const change of [
  s=>s.still[0]=sample(5,'arrival'),s=>s.still[1]=sample(5,'reset'),s=>s.still[1].rgb=sample(8).rgb,
  s=>s.cards[0].hash=s.cards[4].hash,s=>s.cards[0].id='flash',s=>s.cards[0]=s.cards[4],
  s=>s.after=1,s=>s.reduced=true
 ]){
  const s=make();change(s);a.throws(()=>walk.verifyFrames(s,c));
 }
});
