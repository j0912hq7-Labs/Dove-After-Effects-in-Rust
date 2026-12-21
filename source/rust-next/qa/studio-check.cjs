'use strict';
// Local regression checks only. Never import controls.cjs, native-lib.cjs or
// studio-native.cjs here. No network, Adobe API, stage files or AEPs.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),a=require('node:assert/strict');
const {test}=require('node:test');
const disk=require('./studio-assets.cjs'),{make}=require('./studio-fixture.cjs');
const {checkShot,checkEffect,rootSignature,ledger,tick,pngInfo}=require('./studio-ledger.cjs');
const {layout,convert,resize,delta,correlation,sheet,encodeRGB}=require('./studio-pixels.cjs');
const atlas=require('./studio-atlas.cjs');
const evaluate=require('./studio-evaluate.cjs');
const png=require('../Dove/js/png.js');
function workspace(fn){
 const root=fs.realpathSync(os.tmpdir()),home=fs.mkdtempSync(path.join(root,'DoveStudio-Offline-'));
 try{return fn(home);}
 finally{
  a.equal(path.dirname(fs.realpathSync(home)),root);a.match(path.basename(home),/^DoveStudio-Offline-[\w-]+$/);
  a(!fs.lstatSync(home).isSymbolicLink());
  fs.rmSync(home,{recursive:true});
 }
}
const cfg={run:'ae599',content:'9a0bc12d'},tag='test-offline';
const inputs={files:{A:'A_0000.png',B:'B_0000.png'},inputDigest:disk.inputDigest};
function simulation(){
 const items=[],files=new Map([['A_0000.png',80],['B_0000.png',80]]),renders=[];
 let seq=50,groups=0;
 class File{
  constructor(name){this.fsName=name;this.exists=files.has(name);this.length=files.get(name);this.parent={exists:true};}
 }
 class ImportOptions{constructor(f){this.file=f;}}
 class Base{
  constructor(name){
   Object.assign(this,{name,id:seq++,width:640,height:360,duration:1.2,frameDuration:1/30,pixelAspect:1,comment:''});
   items.push(this);
  }
 }
 class FootageItem extends Base{
  constructor(opt){super('Footage');this.mainSource={isStill:false};this.file=opt.file;}
 }
 class CompItem extends Base{
  constructor(name){
   super(name);
   this.list=[];this.time=0;this.displayStartTime=0;this.resolutionFactor=[1,1];
   this.layers={add:source=>{
    const l={id:seq++,source,name:'unnamed',startTime:0,inPoint:0,outPoint:1.2,
     enabled:true,stretch:100,selected:true,timeRemapEnabled:false};
    this.list.unshift(l);
    return l;
   }};
  }
  get numLayers(){return this.list.length;}
  layer(i){return this.list[i-1];}
  openInViewer(){return {setActive:()=>p.activeItem=this};}
  saveFrameToPng(t,file){a.notEqual(this.id,2);renders.push({id:this.id,t,file:file.fsName});files.set(file.fsName,100);}
 }
 const c=new CompItem('root');c.id=2;c.time=61/30;c.resolutionFactor=[2,2];c.width=2160;c.height=3840;c.duration=1016/30;
 for(let i=0;i<47;i++){const l=c.layers.add({id:1000+i});l.selected=i===1;}
 const p={activeItem:c,get numItems(){return items.length;},item:i=>items[i-1],itemByID:id=>items.find(t=>t.id===id),
  items:{addComp:(name,w,h,pixel,duration,rate)=>{
   a.deepEqual([w,h,pixel,duration,rate],[640,360,1,1.2,30]);
   return new CompItem(name);
  }},
  importFile:opt=>{
   a.deepEqual([opt.sequence,opt.forceAlphabetical,opt.importAs],[true,false,1]);
   a(Object.values(inputs.files).includes(opt.file.fsName));
   return new FootageItem(opt);
  },renderQueue:{rendering:false,numItems:0}};
 const app={beginUndoGroup:()=>{a.equal(groups++,0);},endUndoGroup:()=>{a.equal(--groups,0);}};
 const metadata=l=>l.meta;
 const g={DoveContent:cfg.content,DoveBuild:'com.local.dove.rust/3.4.0',DoveRustHost:{epoch:()=>'offline.1'},
  DoveJSON:JSON,DoveCuts:{isShot:l=>!!l.source,shots:comp=>comp.list},
  DoveBridge:{isBridge:l=>l.meta?.kind==='bridge',metadata},DoveRoto:{isRoto:l=>l.meta?.kind==='roto',metadata},
  DoveStack:{isFx:l=>l.meta?.kind==='fx',metadata,anchorOf:()=>18/30},DoveCamera:{isMove:l=>l.meta?.kind==='camera',metadata}};
 const run=(spec,action,options={})=>{
  const code=spec.code(action,action==='read'?options:{epoch:'offline.1',...options});
  const value=vm.runInNewContext('(function(){'+code+'})()',
   {p,c,app,g,File,ImportOptions,FootageItem,CompItem,ImportAsType:{FOOTAGE:1}},{timeout:1200});
  return JSON.parse(JSON.stringify(value));
 };
 const prepare=card=>{
  const spec=make(cfg,tag,card,inputs),before=run(spec,'read');
  const context={run:cfg.run,tag,session:'offline',epoch:before.epoch,content:cfg.content,rootSignature:rootSignature(before)};
  const result=run(spec,'create',{active:p.activeItem.id});
  const shot=checkShot(run(spec,'read'),context,spec.mark,true);
  a.equal(shot.id,result.comp);
  const apply=()=>{
   const kind=['ordinary','analysis'].includes(card.kind)?'bridge':card.kind;
   const l=p.activeItem.layers.add(null);
   const start=kind==='camera'?18:12;
   l.inPoint=start/30;l.outPoint=(start+12)/30;l.selected=false;
   l.meta={kind,preset:card.id,type:card.fx||card.type||'',uid:'offline'+l.id,role:'reveal',params:{peak:50},cut:.6};
   if(kind!=='fx')l.meta.window=[start/30,(start+11)/30];
   const active=checkShot(run(spec,'read'),context,spec.mark);
   return {active,target:checkEffect(active,card,shot),layer:l};
  };
  return {spec,shot,context,apply};
 };
 return {items,p,c,run,renders,prepare,groups:()=>groups};
}
test('create two independent shots using only the staged continuous inputs',()=>{
 const sim=simulation(),[bright,flash]=disk.pick('four');
 const first=sim.prepare(bright),{spec,shot,context}=first;
 a.equal(sim.items.length,6);a.equal(sim.groups(),0);
 a.deepEqual(shot.source.map(l=>[l.label,l.start,l.from,l.to]),[['B',0,.6,1.2],['A',0,0,.6]]);
 a.throws(()=>sim.run(spec,'create',{active:shot.id}),/existing shot/);
 a.throws(()=>sim.run(spec,'read',{epoch:'old'}),/generation/);
 const target={comp:shot.id};
 for(let i=0;i<36;i++){
  const req={file:'raw-'+tick(i)+'.png',target,frame:i};
  a.equal(sim.run(spec,'raw',req).frame,i);
  a.throws(()=>sim.run(spec,'raw',req),/occupied/);
 }
 a.equal(sim.renders.length,36);
 const second=sim.prepare(flash);
 a.equal(sim.items.length,7);a.notEqual(shot.id,second.shot.id);
 a.deepEqual(second.shot.source.map(s=>s.source),shot.source.map(s=>s.source));
 a.equal(rootSignature(sim.run(spec,'read')),context.rootSignature);
 a.equal(sim.c.time,61/30);
 a.throws(()=>sim.run(spec,'raw',{target,frame:2,file:'absent.png'}),/changed/);
 a.throws(()=>sim.run(second.spec,'raw',{target:{comp:2},frame:1,file:'wrong.png'}),/unowned/);
 sim.c.time+=1/30;
 a.throws(()=>checkShot(sim.run(second.spec,'read'),context,second.spec.mark),/pointer/);
});
test('reject altered source, ambiguous ownership, unsafe output or queue state',()=>{
 const sim=simulation(),[one,two]=disk.pick('four');
 const {spec,shot}=sim.prepare(one);
 const bad=make(cfg,tag,two,inputs);
 sim.p.renderQueue.rendering=true;
 a.throws(()=>sim.run(spec,'read'),/queue/);
 sim.p.renderQueue.rendering=false;
 const prev=sim.p.activeItem.comment;sim.p.activeItem.comment='other';
 a.throws(()=>sim.run(bad,'create',{active:shot.id}),/unexpected active/);
 sim.p.activeItem.comment=prev;
 sim.p.activeItem.layer(1).source.layer(1).stretch=150;
 a.throws(()=>sim.run(bad,'create',{active:shot.id}),/changed intermediate/);
 a.equal(sim.groups(),0);a.equal(sim.items.length,6);a.equal(sim.renders.length,0);
});
test('independent frame identity, peak, inclusive range, recipe and pointer checks',()=>{
 for(const card of disk.pick('bright,fx-flash,roto-0,roto-clone-echo,push')){
  const sim=simulation(),{spec,apply,shot}=sim.prepare(card),{target,active,layer}=apply();
  a.equal(target.last-target.first+1,12);
  for(let i=target.first;i<=target.last;i++){
   const got=sim.run(spec,'frame',{frame:i,target,file:'proof-'+i+'.png'});
   a.equal(got.preset,card.id);a.equal(got.target,target.id);a.equal(got.uid,target.uid);
  }
  const req={frame:target.peak,target,file:'fail.png'};
  a.throws(()=>sim.run(spec,'frame',{...req,frame:target.last+1}),/unexpected effect/);
  a.throws(()=>sim.run(spec,'raw',req),/untouched/);
  sim.p.activeItem.time=.61+1/30;
  a.throws(()=>sim.run(spec,'frame',req),/changed/);
  sim.p.activeItem.time=.6;
  layer.meta.params.peak=30;
  a.throws(()=>sim.run(spec,'frame',req),/recipe/);
  active.effects[0].last++;
  a.throws(()=>checkEffect(active,card,shot),/duration/);
  a.equal(sim.renders.length,12);
 }
});
test('immutable execution receipts isolate the session and deny blind replays',()=>workspace(home=>{
 const sim=simulation(),{context,shot}=sim.prepare(disk.pick('bright')[0]);
 const book=ledger(home,context),e=book.begin('bright','create',{active:2});
 a.deepEqual(book.outstanding(),[e]);a.equal(book.receipt('bright','create'),null);
 a.throws(()=>book.begin('bright','create',{}));a.throws(()=>book.begin('..','create',{}));
 a.throws(()=>book.finish({...e,details:{}},shot));
 book.finish(e,shot,true);
 a.deepEqual(book.receipt('bright','create'),shot);a.deepEqual(book.outstanding(),[]);
 a.throws(()=>book.begin('bright','create',{}),/cannot/);a.throws(()=>book.finish(e,shot));
 a.throws(()=>ledger(home,{...context,epoch:'offline.2'}).receipt('bright','create'));
 const frame=book.begin('bright','frame-0018',{frame:18});
 a.deepEqual(book.outstanding(),[frame]);
}));
test('separable downsampling keeps neighboring cells independent, including the row break',()=>workspace(home=>{
 const data=Buffer.alloc(640*360*3);
 const cells=[];
 for(let i=0;i<12;i++){
  const color=[10+20*i,90,235-i*20];
  data.fill(Buffer.from(color));
  const full=convert({width:640,height:360,channels:3,depth:8,data});
  a.deepEqual(full.rgb,data);cells.push(resize(full.light));
  if(i===0){
   const f=path.join(home,'first.png'),image=encodeRGB(640,360,data);
   fs.writeFileSync(f,image);a.equal(pngInfo(f).sha256,disk.sha(image));
   fs.writeFileSync(f,image.subarray(0,-1));a.throws(()=>pngInfo(f));
  }
 }
 const {data:rgb}=png.decode(sheet(cells));
 for(let i=0;i<12;i++){
  const offset=((Math.floor(i/6)*108)*layout.width+i%6*192)*3;
  a.deepEqual([...rgb.slice(offset,offset+3)],[10+20*i,90,235-i*20]);
 }
 const frame=disk.source()[0],raw=png.decode(disk.inspect(path.join(disk.base,frame.file),frame));
 const full=convert(raw);
 a.equal(delta(full.rgb,raw.data).different,0);
 a(Math.abs(correlation(full.rgb,raw.data)-1)<1e-8);
 const rgb16=Uint16Array.from(raw.data,v=>v*257);
 a.deepEqual(resize(convert({...raw,depth:16,data:rgb16}).light),resize(full.light));
}));
test('offline atlas refuses missing or changed frames and seals a complete local test set',()=>workspace(home=>{
 // These mock swatches live only in our private, disposable workspace.
 const local={...cfg,output:home},staged=disk.stage(home,true);
 const sim=simulation(),card=disk.pick('bright')[0],{context,shot,apply}=sim.prepare(card);
 const {active,target}=apply(),{id}=card;
 const folder=disk.locations(local,tag,true);
 Object.assign(context,{raw:id,input:disk.inputDigest,originalSha:'f'.repeat(64)});
 disk.save(path.join(folder,'context.json'),context);
 const book=ledger(folder,context);
 book.finish(book.begin(id,'create',{active:2}),shot);
 const files=disk.source();
 function record(kind,frame){
  const raw=kind==='raw',ref=raw?{comp:shot.id}:target,step=kind+'-'+tick(frame);
  const entry=book.begin(id,step,{target:ref,raw,frame});
  const output=path.join(folder,id,step+'.png');
  if(raw){
   const source=files.find(f=>f.frame===frame&&f.shot===(frame<18?'A':'B'));
   fs.copyFileSync(path.join(home,'studio-input-v1',source.file),output,fs.constants.COPYFILE_EXCL);
  }else{
   const swatch=Buffer.alloc(640*360*3).fill(Buffer.from([10+frame*6,54,122]));
   fs.writeFileSync(output,encodeRGB(640,360,swatch),{flag:'wx'});
  }
  const reply={comp:shot.id,target:ref.id||null,uid:ref.uid||'',frame,preset:raw?null:id};
  book.finish(entry,{frame,origin:shot.id,target:ref.id||null,reply,info:pngInfo(output)});
  return output;
 }
 for(let i=0;i<36;i++)record('raw',i);
 const setup={selector:'[data-card="bright"]',cam:false,frames:12,frame:18,scope:'full',shake:false,beat:false,silk:false};
 book.finish(book.begin(id,'apply',setup),{shot:active,target,journal:[]});
 a.throws(()=>atlas.candidate(local,[tag],'bright',staged),/unverified/);
 let last;
 for(let i=12;i<24;i++)last=record('frame',i);
 const pack=atlas.candidate(local,[tag],'finished',staged);
 a.equal(pack.report.cards.length,1);
 a.equal(pack.report.cards[0].peak,18);
 a.equal(pack.report.contexts[0].raw.length,36);
 const targetFolder=atlas.persist(local,pack);
 a.equal(atlas.persist(local,pack),targetFolder);
 const script=fs.readFileSync(path.join(targetFolder,'js/card-previews.js'),'utf8'),w={};
 vm.runInNewContext(script,{window:w},{timeout:1200});
 a.deepEqual(JSON.parse(JSON.stringify(w.DoveCardPreviews.bright)),{file:'img/studio/bright.png',frames:12,fps:30,poster:6,columns:6,source:'ae'});
 const html=fs.readFileSync(path.join(targetFolder,'index.html'),'utf8');
 new vm.Script(html.match(/<script>([\s\S]+?)<\/script>/)[1]);
 a(html.includes('img/studio/bright.png')&&html.includes('references/test-offline-0012.png'));
 const levels=evaluate.analysis(targetFolder,local);
 a.equal(levels.cards.length,1);a.equal(levels.cards[0].damaged,0);a.equal(levels.cards[0].peak,18);
 a.equal(levels.cards[0].frames.length,12);a.deepEqual(levels.pairs,[]);
 const retake='b2',second=disk.locations(local,retake,true);
 const identity={...context,tag:retake,epoch:'offline.2',session:'offline-2'};
 disk.save(path.join(second,'context.json'),identity);
 const secondBook=ledger(second,identity),mark=make(local,retake,card,staged).mark;
 function copy(step){
  const intent=book.intent(id,step),data=book.receipt(id,step);
  const op=secondBook.begin(id,step,intent.details);
  if(step==='create')data.mark=mark;
  else if(step==='apply')data.shot.mark=mark;
  else fs.copyFileSync(path.join(folder,id,step+'.png'),path.join(second,id,step+'.png'),fs.constants.COPYFILE_EXCL);
  secondBook.finish(op,data);
 }
 copy('create');
 for(let n=0;n<36;n++)copy('raw-'+tick(n));
 copy('apply');
 for(let n=12;n<23;n++)copy('frame-'+tick(n));
 const two=[tag,retake],select='bright=b2';
 a.throws(()=>atlas.candidate(local,two,'finished',staged,{select}),/unverified override/);
 copy('frame-0023');
 a.throws(()=>atlas.candidate(local,two,'finished',staged),/multiple complete/);
 const selected=atlas.candidate(local,two,'bright',staged,{select});
 a.equal(selected.report.cards[0].tag,retake);a.equal(selected.report.cards[0].mark,mark);
 a.equal(selected.report.contexts[0].raw.length,0);
 a.equal(selected.report.contexts[1].raw.length,36);
 a.equal(selected.report.rawRGB,pack.report.rawRGB);
 a.deepEqual(selected.report.picks,{bright:'b2'});
 secondBook.begin(id,'frame-0024',{frame:24});
 a.throws(()=>atlas.candidate(local,two,'finished',staged,{select}),/unverified override/);
 a.throws(()=>atlas.candidate(local,two,'finished',staged,{select,reviewOnly:true}),/unverified override/);
 fs.copyFileSync(path.join(folder,id,'frame-0012.png'),last);
 a.throws(()=>atlas.candidate(local,[tag],'bright',staged));
}));
test('explicit per-card selection cannot infer or substitute a batch',()=>{
 const selected=disk.pick('bright,rgb');
 const choose=spec=>atlas.picks(spec,['b1','b2'],selected);
 a.deepEqual(Array.from(choose('rgb=b2,bright=b1')),[['rgb','b2'],['bright','b1']]);
 a.throws(()=>choose('rgb=b2,rgb=b1'),/ambiguous/);
 a.throws(()=>choose('flash=b2'),/unrequested/);
 a.throws(()=>choose('rgb=b3'),/unknown/);
 a.throws(()=>choose('rgb=../b2'),/expected/);
});
test('alpha loss, edge and interior are independent of color or PNG depth',()=>{
 for(const depth of [8,16]){
  const ArrayType=depth===8?Uint8Array:Uint16Array,max=depth===8?255:65535;
  const data=new ArrayType(640*360*4).fill(max);
  data[3]=0;
  data[(180*640+320)*4+3]=125*max/255;
  const quality=evaluate.inspectAlpha({width:640,height:360,channels:4,depth,data});
  const black=convert({width:640,height:360,channels:4,depth,data});
  const checked=convert({width:640,height:360,channels:4,depth,data},true,true);
  a.deepEqual(black.rgb,checked.rgb);a.deepEqual(checked.alpha,{depth,min:0,max});
  a.equal(black.light[0],0);a(checked.light[0]>0);
  a.equal(checked.light[3],black.light[3]);
  a.equal(quality.min,0);a.equal(quality.zero,1);a.equal(quality.changed,2);
  a.equal(quality.edge,1);a.equal(quality.under50,2);a.deepEqual(quality.bounds,[0,0,320,180]);
  a(Math.abs(quality.equivalentPixels-(1+130/255))<1e-10);
 }
 const stats=evaluate.values(Buffer.from([0,0,0,255,255,255]));
 a.equal(stats.dark,.5);a.equal(stats.white,.5);a.equal(stats.p05,0);a.equal(stats.p95,255);
});
test('checker is neutral, stable and visible in the reduced cutout, while RGB and alpha evidence are untouched',()=>{
 const data=Buffer.alloc(640*360*4),pic={width:640,height:360,channels:4,depth:8,data};
 const cut=convert(pic,true,true),scaled=resize(cut.light),regular=convert(pic);
 a.deepEqual(cut.rgb,regular.rgb);a.deepEqual(cut.alpha,{depth:8,min:0,max:0});
 a.equal(cut.transparent,640*360);
 for(const [x,y,v]of [[4,4,88],[12,4,121],[12,12,88],[4,12,121]]){
  const i=(192*y+x)*3; a.deepEqual([...scaled.subarray(i,i+3)],[v,v,v]);
 }
 a(regular.light.every(n=>!n));a(data.every(n=>!n));
});
