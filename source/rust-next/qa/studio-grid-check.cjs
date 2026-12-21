'use strict';
// Never import the native driver here. All project objects below are
// simulated in memory, and test swatches live only under a private temp root.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {test}=require('node:test'),a=require('node:assert/strict');
const G=require('./studio-grid-host.cjs'),disk=require('./studio-assets.cjs'),files=require('./studio-grid-files.cjs');
const png=require('../Dove/js/png.js');
const cfg={run:'ae599',content:'9bc2de9f'},tag='grid-test',epoch='synthetic.42';
const spec=card=>G.spec(cfg,tag,card);
function sim(){
 const items=[],seen=new Set(),attempts=[];
 const fd=1/29.97;let seq=90,groups=0,fail=false;
 class CompItem {
  constructor(){
   Object.assign(this,{id:seq++,name:'fixed',comment:'',width:2160,height:3840,duration:1016*fd,
    frameDuration:fd,time:61*fd,resolutionFactor:[18,18]});
   this.layers=Array.from({length:47},(_,i)=>({id:seq++,source:{id:7000+i},startTime:0,inPoint:i*fd,outPoint:999*fd,
     enabled:true,selected:false,stretch:100,locked:false,timeRemapEnabled:false}));
   if(items[0])this.layers=items[0].layers.map(l=>({...l,id:seq++}));
   items.push(this);
  }
  get numLayers(){return this.layers.length;}
  layer(i){return this.layers[i-1];}
  duplicate(){return new CompItem();}
  openInViewer(){return {setActive:()=>p.activeItem=this};}
  saveFrameToPng(t,file){
   a.notEqual(this.id,2);a(!seen.has(file.name));
   attempts.push({id:this.id,f:Math.round(t/fd),factor:this.resolutionFactor[0]});
   if(fail)throw Error('injected failure');
   seen.add(file.name);
  }
 }
 class File {constructor(name){this.name=name;this.exists=seen.has(name);this.parent={exists:true};}}
 const c=new CompItem();c.id=2;
 const p={activeItem:c,get numItems(){return items.length;},item:i=>items[i-1],itemByID:id=>items.find(c=>c.id===id),
  bitsPerChannel:8,renderQueue:{rendering:false,numItems:0}};
 const app={beginUndoGroup(){a.equal(groups++,0);},endUndoGroup(){a.equal(--groups,0);}};
 const g={DoveRustHost:{epoch:()=>epoch},DoveContent:cfg.content,DoveBuild:'com.local.dove.rust/3.4.0',
  DoveBridge:{isBridge:l=>!!l.meta,metadata:l=>l.meta},DoveStack:{isFx:()=>false},DoveCamera:{isMove:()=>false},
  DoveRoto:{isRoto:()=>false},DoveJSON:JSON};
 const run=(card,action,extra={})=>{
  const code=spec(card).code(action,{epoch,...extra});
  const result=vm.runInNewContext('(function(){'+code+'})()',{p,c,fd,g,app,File,CompItem},{timeout:1300});
  return JSON.parse(JSON.stringify(result));
 };
 const read=card=>run(card,'read');
 const create=card=>{
  const state=read(card);
  run(card,'create',{active:state.active,previous:state.previous,baseTime:state.root.time,baseFactor:state.root.resolution});
  return read(card).shot;
 };
 const activate=card=>{
  const meta={uid:'generated-'+card,preset:card,cut:61*fd,peak:61*fd,window:[55*fd,66*fd],params:{master:100,speed:2},
    enhanced:false,aId:11,bId:12};
  p.activeItem.layers.unshift({id:seq++,enabled:true,meta});
  return meta;
 };
 return {c,p,read,create,activate,run,attempts,setFail:v=>fail=v,groups:()=>groups};
}
test('7 clean independent viewer copies, 15 exact host requests per card and unchanged root',()=>{
 const s=sim(),root=s.read('pip').root;
 for(const card of G.all){
  const clean=s.create(card);a.equal(clean.layers,47);a.equal(clean.live,null);a.notEqual(clean.id,2);
  const before=G.guard(clean);
  const request=(guard,factor,frame,label)=>s.run(card,'frame',{guard,factor,frame,file:card+'-'+G.key(label,factor,frame)+'.png'});
  for(const k of G.scales)for(const f of G.frames){
   const r=request(before,k,f,'raw');
   a.deepEqual(r.restored,[18,18]);a.equal(r.frame,f);a.equal(r.uid,null);
  }
  const meta=s.activate(card);
  for(const n of [0,1,100]){
   meta.params.master=n;
   const active=G.guard(s.read(card).shot);
   for(const k of G.scales)for(const f of G.frames){
    const r=request(active,k,f,'n'+n);
    a.deepEqual(r.restored,[18,18]);a.equal(r.master,n);a.equal(r.uid,meta.uid);
   }
  }
  a.deepEqual(s.read(card).root,root);a.equal(s.groups(),0);
 }
 a.equal(s.attempts.length,1260);
 a.equal(new Set(s.attempts.map(r=>r.id)).size,7);
 a.equal(new Set(s.attempts.map(r=>r.factor)).size,15);
});
test('exceptions restore the original factor and stale or unowned requests cannot render',()=>{
 const s=sim(),card='pip';
 const clean=s.create(card),raw=G.guard(clean);
 const request=(guard,extra={})=>s.run(card,'frame',{guard,factor:16,frame:61,file:'proof.png',...extra});
 s.setFail(true);a.throws(()=>request(raw),/injected failure/);s.setFail(false);
 a.deepEqual(s.read(card).shot.factor,[18,18]);a.deepEqual(s.c.resolutionFactor,[18,18]);
 a.throws(()=>s.create(card),/duplication/);
 a.throws(()=>request({...raw,comp:2}));
 a.throws(()=>request(raw,{epoch:'other'}),/changed project/);
 a.throws(()=>request(raw,{frame:64}));a.throws(()=>request(raw,{factor:17}));
 request(raw);a.throws(()=>request(raw),/occupied/);
 const meta=s.activate(card);
 a.throws(()=>request(raw),/changed composition/);
 a.throws(()=>request({...raw,layers:48}),/not clean/);
 const active=G.guard(s.read(card).shot);
 meta.params.speed++;a.throws(()=>request(active),/effect changed/);meta.params.speed--;
 meta.uid='replaced';a.throws(()=>request(active),/effect changed/);
 s.p.renderQueue.rendering=true;a.throws(()=>request(active),/queue/);s.p.renderQueue.rendering=false;
 s.p.activeItem=s.c;a.throws(()=>request(active),/changed composition/);
 s.c.time+=.1;a.throws(()=>request(active),/pointer/);
 a.equal(s.attempts.length,2);
});
function disposable(task){
 const root=fs.realpathSync(os.tmpdir()),home=fs.mkdtempSync(path.join(root,'DoveGrid-Test-'));
 try{return task(home);}
 finally{
  a.equal(path.dirname(fs.realpathSync(home)),root);a.match(path.basename(home),/^DoveGrid-Test-[\w-]{6}$/);
  a(!fs.lstatSync(home).isSymbolicLink());
  fs.rmSync(home,{recursive:true});
 }
}
test('pilot receipts have one-to-one PNG and phase ownership, including clean and restore comparisons',()=>disposable(folder=>{
 const s=sim(),card='pip',ctx={run:cfg.run,content:cfg.content,epoch,tag,scales:G.pilot};
 const book=G.journal(folder,ctx),clean=s.create(card);
 const create=book.begin(card,'create',{active:2});
 a.deepEqual(book.pending(),[create]);a.throws(()=>book.begin(card,'create',{}));
 book.finish(create,clean,true);a.deepEqual(book.pending(),[]);a.throws(()=>book.finish(create,clean));
 const cache=new Map();
 const swatch=(k,effected)=>{
  const id=k+'-'+effected;
  if(cache.has(id))return cache.get(id);
  const w=Math.ceil(2160/k),h=Math.ceil(3840/k);
  const image=png.encode(w,h,'rgba',Buffer.alloc(w*h*4).fill(Buffer.from([effected?221:11,63,53,255])));
  cache.set(id,image);return image;
 };
 function frame(shot,label,k,f){
  const step=G.key(label,k,f);
  const e=book.begin(card,step,{label,k,f,shot:G.summary(shot)});
  const name=path.join(folder,card,step+'.png');
  fs.writeFileSync(name,swatch(k,label!=='raw'&&label!=='n0'),{flag:'wx'});
  const info=files.inspect(name,k);
  const reply=s.run(card,'frame',{guard:G.guard(shot),frame:f,factor:k,file:step});
  const result={reply,info,ms:15,observed:false};
  if(label==='n0'||(label==='n100'&&k===1&&f===61))result.equal='bytes';
  book.finish(e,result);
 }
 for(const k of G.pilot)for(const f of G.frames)frame(clean,'raw',k,f);
 const meta=s.activate(card),initial=s.read(card).shot;
 book.finish(book.begin(card,'apply',{}),initial);
 frame(initial,'initial',1,61);
 for(const n of [0,1,100]){
  meta.params.master=n;
  const shot=s.read(card).shot;
  book.finish(book.begin(card,'master-'+n,{}),shot);
  for(const k of G.pilot)for(const f of G.frames)frame(shot,'n'+n,k,f);
 }
 const result=files.complete(folder,ctx,book,card);a.equal(result.files,37);a.equal(result.n0,9);a.deepEqual(result.issues,[]);
 book.finish(book.begin(card,'finish',{}),{...result,id:clean.id});
 const scored=require('./studio-grid-results.cjs').analyze(folder,ctx,book,card);
 a.equal(scored.probes.length,18);
 a.equal(scored.byFactor.length,3);
 a(scored.byFactor.every(s=>s.firstRatio===1&&s.firstMAE===0&&s.fullMAE===0&&!s.alphaChanges));
 a.throws(()=>G.journal(folder,{...ctx,epoch:'stale'}).result(card,'apply'));
 const bad=path.join(folder,card,'n1-x16-63.png'),bytes=fs.readFileSync(bad);
 bytes[40]^=0x55;fs.writeFileSync(bad,bytes);
 a.throws(()=>files.complete(folder,ctx,book,card));
}));
