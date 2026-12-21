'use strict';
// Pure in-memory ES3 simulation, plus local software decoding of the public, generated labels.
// No extension, browser, control socket, AE or actual project access.
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const fx=require('./gop-cases.cjs'),proof=require('./gop-review.cjs'),live=require('./gop-live.cjs');
const ff=process.argv[2]||'D:\\LMV\\LMV_5080_Offline_v2\\03_runtime\\ComfyUI_windows_portable\\python_embeded\\ffmpeg.exe';
const ref=proof.reference();
function images(indices){
 const expr=indices.map(i=>'eq(n\\,'+i+')').join('+');
 const child=cp.spawnSync(ff,['-nostdin','-v','error','-threads','1','-filter_threads','1','-protocol_whitelist','file',
  '-i',p.join(proof.MEDIA,'long-gop.mp4'),'-vf','select='+expr,'-fps_mode','passthrough','-threads','1','-pix_fmt','rgb24','-c:v','png','-f','image2pipe','pipe:1'],
  {maxBuffer:64*1024*1024,windowsHide:true,timeout:60000});
 a.equal(child.status,0,String(child.stderr));
 const b=child.stdout,table=new Map();let at=0;
 for(const i of indices){
  const begin=at;a.equal(b.toString('hex',at,at+8),'89504e470d0a1a0a');at+=8;
  for(;;){
   const n=b.readUInt32BE(at),t=b.toString('ascii',at+4,at+8);at+=n+12;
   a(at<=b.length);if(t==='IEND')break;
  }
  const bytes=b.subarray(begin,at),q=fx.target(i,true),v=proof.measure(bytes,q,ref);
  a(v.picture.ok,'decoder fixture '+i+': '+JSON.stringify(v.picture));table.set(i,bytes);
 }
 a.equal(at,b.length);return table;
}
function mock(){
 let next=100;
 const media='/mock/long-gop.mp4',calls=[],seen=new Set(),items=Array.from({length:85},(_,i)=>({id:i+1,name:'sim'+i,comment:''}));
 class Folder{
  constructor(s){this.fsName=s;this.alias=false;this.exists=s==='/mock';}
 }
 class File{
  constructor(s){this.fsName=s;this.parent=new Folder(p.posix.dirname(s));this.alias=false;this.name=p.posix.basename(s);
   this.length=s===media?725849:0;this.exists=s===media||seen.has(s);}
 }
 class ImportOptions{constructor(file){this.file=file;}}
 class FootageItem{
  constructor(options){Object.assign(this,{id:++next,name:'source',comment:'',file:options.file,width:640,height:360,duration:32,frameDuration:1/30,useProxy:false,hasAudio:false});items.push(this);}
 }
 class Track{
  constructor(){this.rows=[[61/30,0],[1021/30,32]];this.expressionEnabled=false;}
  get numKeys(){return this.rows.length;}
  setValueAtTime(t,v){v=Math.fround(v);const i=this.rows.find(row=>Math.abs(row[0]-t)<1e-8);if(i)i[1]=v;else this.rows.push([t,v]);this.rows.sort((l,r)=>l[0]-r[0]);}
  keyTime(j){return this.rows[j-1][0];}
  keyValue(j){return this.rows[j-1][1];}
  removeKey(j){this.rows.splice(j-1,1);}
  setInterpolationTypeAtKey(j,incoming,outgoing){this.rows[j-1][2]=incoming;this.rows[j-1][3]=outgoing;}
  keyInInterpolationType(j){return this.rows[j-1][2];}
  keyOutInterpolationType(j){return this.rows[j-1][3];}
  valueAtTime(t){
   let index=this.rows.findIndex(([at])=>at>t);
   if(index<1)return index===0?this.rows[0][1]:this.rows.at(-1)[1];
   const [x,y]=this.rows[index-1],[x2,y2]=this.rows[index];return y+(y2-y)*(t-x)/(x2-x);
  }
 }
 class CompItem{
  constructor(name,width,height,pixelAspect,duration,fps){
   Object.assign(this,{id:++next,name,width,height,pixelAspect,duration,frameDuration:1/fps,time:0,layersList:[]});
   this.layers={add:src=>{
    const tr=new Track(),l={id:++next,source:src,enabled:true,stretch:100,remap:tr,
     property:key=>key==='ADBE Time Remapping'?tr:{numProperties:0}};
    this.layersList.unshift(l);return l;}};
   items.push(this);
  }
  openInViewer(){project.activeItem=this;}
  get numLayers(){return this.layersList.length;}
  layer(n){return this.layersList[n-1];}
  saveFrameToPng(t,file){
   a(!file.exists);a(!seen.has(file.fsName));a(t>=0&&t<this.duration);
   seen.add(file.fsName);calls.push({id:this.id,file:file.fsName,t});
  }
 }
 const original=items[1];
 Object.assign(original,{numLayers:47,width:2160,height:3840,frameDuration:1/29.97,duration:1016/29.97,
  openInViewer(){project.activeItem=this;}});
 const project={file:{alias:false},dirty:false,renderQueue:{rendering:false},bitsPerChannel:8,activeItem:original,
   get numItems(){return items.length;},items:{addComp:(...args)=>new CompItem(...args)},
   item:i=>items[i-1],itemByID:i=>items.find(x=>x.id===i),importFile:q=>new FootageItem(q)};
 const s={content:'f1e1d001',epoch:'offline.2',media,folder:'/mock',note:fx.stamp('f1e1d001','mock'),label:'mock'};
 const g={DoveContent:s.content,DoveBuild:'com.local.dove.rust/3.4.0',DoveRustHost:{epoch:()=>s.epoch},DoveBridge:{metadata:l=>l.meta}};
 const app={version:'27.0x78',disableRendering:false,beginUndoGroup(){this.undo=(this.undo||0)+1;},endUndoGroup(){this.undo--;}};
 const context={app,File,Folder,FootageItem,CompItem,ImportOptions,ImportAsType:{FOOTAGE:1},KeyframeInterpolationType:{LINEAR:42},project,g,s,original};
 const invoke=(op,q,ids,file)=>{
  const frame=vm.runInNewContext('('+fx.host.toString()+')(project,g,original,s,op,q,ids,file)',{...context,op,q,ids,file},{timeout:3000});
  return JSON.parse(JSON.stringify(frame));
 };
 return {calls,seen,s,g,project,original,invoke,app};
}
function transitions(t,ids){
 const master=t.project.itemByID(ids.master),effect=master.layers.add(null);
 effect.meta={created:'3.4.0',build:t.g.DoveBuild,engine:'live',preset:'flash',uid:'unit-zero',aId:ids.a,bId:ids.b,cut:61/30,
  scope:{mode:'full'},picture:'stills',params:{master:0}};
 return effect;
}
a.equal(fx.target(281).expected,739);
a(Math.abs(fx.target(281).stored-739.624994118953)<1e-9);
a(Math.abs(fx.target(62).stored-958.624992370605)<1e-9);
for(let f=0;f<=4080;f++)fx.target(f/4);
const plan=fx.plan(),zero=fx.follow(),ordinals=[...new Set([...plan,...zero].map(f=>f.expected))].sort((x,y)=>x-y);
const videos=images(ordinals);
const book={source:'pure-simulation-and-ffmpeg-only',conditionals:0,count:ordinals.length};
function deny(fn){
 a.throws(fn);book.conditionals++;
}
function trials(){
 const fixture='C:\\DoveLab\\RN20261219',run='ae501',output=fixture+'\\'+run;
 const cfg={run,output,fixture:output+'\\fixture.aep',sourceSha:fx.ORIGINAL,
  extension:'C:\\mock\\DoveRustLab_ae501',port:9211,installed:{'wasm/engine.wasm':'1'.repeat(64)},content:'f1e1d001'};
 a.equal(fx.config(cfg,fixture,'valid').content,cfg.content);
 for(const x of [{run:'ae502'},{output:'X:\\private'},{fixture:'X:\\personal.aep'},{sourceSha:'0'.repeat(64)},{port:42},{extension:'else'}])
  deny(()=>fx.config({...cfg,...x},fixture,'one'));
 deny(()=>fx.config(cfg,fixture,'../escape'));deny(()=>fx.target(-1));deny(()=>fx.target(1021));
 deny(()=>live.preflight(['node','gop-live.cjs','ae501','tag','run'],{DOVE_LAB:'wrong'}));
 const fake=files=>({has:key=>files.has(key)}),test=(bag,exists=false)=>live.decide(fake(new Set(bag)),plan[0],exists,'base');
 deny(()=>test(['base-000-intent']));deny(()=>test(['base-000-reply']));deny(()=>test([],true));
 a.equal(test(['base-000-intent','base-000-reply'],true),'collect');
 for(const disturb of [
  t=>t.project.dirty=true,t=>t.project.activeItem={id:6},t=>t.project.bitsPerChannel=32,
  t=>t.project.renderQueue.rendering=true,t=>t.app.version='27.1',t=>t.g.DoveContent='00000000',t=>t.project.file.alias=true,
  t=>t.original.numLayers=46,t=>t.seen.add('/mock/base-000.png'),t=>t.g.DoveRustHost.epoch=()=>'new-session'
 ]){
  const t=mock();disturb(t);deny(()=>t.invoke('create',plan[0],null,'/mock/base-000.png'));a.equal(t.calls.length,0);
 }
 const t=mock(),v=t.invoke('create',plan[0],null,'/mock/base-000.png');
 const l=t.project.activeItem.layer(1);l.remap.rows[0][1]=31.9;
 deny(()=>t.invoke('sample',plan[1],v.ids,'/mock/base-001.png'));l.remap.rows[0][1]=32;
 deny(()=>t.invoke('sample',plan[1],v.ids,'/mock/base-000.png'));
 deny(()=>t.invoke('sample',plan[1],v.ids,'/other/base-001.png'));
 const fxLayer=transitions(t,v.ids);fxLayer.meta.params.master=50;
 deny(()=>t.invoke('zero',zero[0],v.ids,'/mock/zero-000.png'));a.equal(t.calls.length,1);
 const picture=proof.png(videos.get(959)),good=fx.target(61),bad=fx.target(62);
 a.equal(proof.decode(picture,bad,ref).ok,false);
 const black={...picture,data:new Uint8Array(picture.data.length)};
 a(proof.decode(black,good,ref).flags.includes('unreadable'));
 const torn={...picture,data:picture.data.slice()};
 for(let y=14;y<=32;y++)for(let x=55;x<75;x++){const j=(y*640+x)*3;torn.data.fill(16,j,j+3);}
 a(proof.decode(torn,good,ref).flags.includes('unreadable'));
 const damaged={...picture,data:picture.data.slice()};damaged.data.fill(0,115*640*3,290*640*3);
 a(proof.decode(damaged,good,ref).flags.includes('motion-landmark'));
 const bytes=Buffer.from(videos.get(959));bytes[bytes.length-1]^=1;deny(()=>proof.png(bytes));
 book.imageNegatives=['adjacent-frame','black','damaged-tag','lost-landmark','bad-CRC'];
}
function simulate(dir){
 const t=mock(),root=p.join(dir,t.s.content,t.s.label);fs.mkdirSync(root,{recursive:true});
 const log=live.ledger(root),save=log.save,source='synthetic-only';
 fs.writeFileSync(p.join(root,'long-gop.mp4'),ref.clip,{flag:'wx'});
 let ids=null;
 for(const [phase,list] of [['base',plan],['zero',zero]]){
  if(phase==='zero')transitions(t,ids);
  save(phase+'-start',{epoch:t.s.epoch,plan:list,manifest:fx.SHA,clip:fx.MOV,raw:'ae501',aep:fx.AEP,source,tag:t.s.label,content:t.s.content});
  const rows=[];
  for(const q of list){
   const key=phase+'-'+String(q.n).padStart(3,'0'),out=fx.safeFile(root,phase,q);
   const virtual='/mock/'+p.basename(out),op=phase==='zero'?'zero':q.n===0?'create':'sample';
   a.equal(live.decide(log,q,false,phase),'issue');
   save(key+'-intent',{q,op,content:t.s.content,epoch:t.s.epoch});
   const reply=t.invoke(op,q,ids,virtual);if(!ids)ids=reply.ids;
   a.equal(reply.active,ids.master);a(Math.abs(reply.mapping-q.stored)<1e-6);a.equal(reply.origin,108000);
   a.deepEqual(reply.ids,ids);t.s.priorCursor=reply.cursor;
   save(key+'-reply',reply);
   if(phase==='zero')t.s.zeroUid=reply.zero.uid;
   const img=videos.get(q.expected);
   fs.writeFileSync(out,img,{flag:'wx'});
   const row={...proof.measure(img,q,ref),fileMs:null,replyMs:null,requestMs:reply.requestMs};
   save(key+'-done',row);rows.push(row);
   a.equal(live.decide(log,q,true,phase),'completed');
  }
  const info=proof.summarize(rows);
  save(phase+'-summary',{metrics:info,source,epoch:t.s.epoch});
  const result=proof.audit(root,phase);a(result.pixelPass);
  book[phase]={count:result.count,digitalPass:result.correct,groups:Object.keys(result.groups),host:'in-memory ES3 mock only',
    maxMeanLuma:Math.max(...rows.map(r=>r.picture.mae)),maxLandmark:Math.max(...rows.map(r=>r.picture.error))};
 }
 const status=log.status();a.equal(status.unsettled.length,0);a.equal(status.unfinished.length,0);a.equal(status.done,88);
 a.equal(t.calls.length,88);a.equal(t.app.undo,0);a.equal(t.project.activeItem.time,61/30);
 const restored=t.invoke('back',null,ids,null);a.equal(restored.active,2);
}
function main(){
 trials();
 const area=p.dirname(proof.MEDIA);
 a.equal(fs.realpathSync.native(area),area);
 const dir=fs.mkdtempSync(p.join(area,'trial-'));
 a.equal(p.dirname(dir),area);a.equal(fs.realpathSync.native(dir),dir);
 try{simulate(dir);}
 finally{
  a.equal(p.dirname(dir),area);a.equal(fs.realpathSync.native(dir),dir);a(!fs.lstatSync(dir).isSymbolicLink());
  fs.rmSync(dir,{recursive:true});
 }
 console.log(JSON.stringify(book,null,2));
}
main();
