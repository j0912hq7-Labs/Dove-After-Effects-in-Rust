'use strict';
// Pure Node. No connection to AE/CEP, no user project, all synthetic receipts
// marked 00000000 and kept in a unique disposable test directory.
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const d=require('./studio-assets.cjs'),kit=require('./studio-cam-vintage-fixture.cjs');
const driver=require('./studio-cam-vintage.cjs'),measure=require('./studio-cam-vintage-audit.cjs');
const bench=require('./studio-cam-bench.cjs'),{ledger,rootSignature,tick,pngInfo}=require('./studio-ledger.cjs');
const run='ae501',content='00000000',tag='vrnode',plan=kit.sources();
const ref=path.resolve(kit.evidence,'../../../20261218-rewrite');
function scratch(t){
 const temp=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(temp,'dove-ruler-only-'));
 const out=d.child(root,[run],true),cfg={run,content,output:out,fixture:path.join(out,'fixture.aep')};
 t.after(()=>{
  a.equal(fs.realpathSync(root),root);a.equal(path.dirname(root),temp);a.match(path.basename(root),/^dove-ruler-only-[\w-]{6}$/);
  fs.rmSync(root,{recursive:true,force:false});
 });
 return {root,out,cfg,folder:kit.location(cfg,tag,true)};
}
function mock(){
 const items=[],calls=[],records=[],app={version:'27.0x78',beginUndoGroup(){calls.push('begin');},endUndoGroup(){calls.push('end');}};
 let num=100;
 class CompItem{
  constructor(name,width,height,pixelAspect,duration,fps){
   Object.assign(this,{name,width,height,pixelAspect,duration,frameDuration:1/fps,id:++num,comment:'',data:[],resolutionFactor:[1,1],
     displayStartTime:0,time:0});
   this.layers={add:source=>this.add(source),addSolid:(color,name,width,height,pixelAspect,duration)=>this.add({color,name,width,height,pixelAspect,duration,id:++num})};
   items.push(this);
  }
  get numLayers(){return this.data.length;}
  layer(i){return this.data[i-1];}
  add(src){
   const pos={expressionEnabled:true,expressionError:'',expression:''};
   const y={source:src,id:++num,name:src.name,enabled:true,stretch:100,selected:true,property:()=>({property:()=>pos}),pos};
   this.data.unshift(y);this.data.forEach((l,i)=>l.index=i+1);return y;
  }
  openInViewer(){p.activeItem=this;return {setActive(){return true;}};}
  saveFrameToPng(time,file){records.push([this.id,Math.round(time*30),file.name]);}
 }
 const c=new CompItem('immutable',2160,3840,1,1016/30,30);c.id=2;c.time=1.033;
 for(let i=0;i<47;i++)c.add({id:i+800,name:'keep'+i});
 const p={activeItem:c,renderQueue:{rendering:false,numItems:0},items:{addComp:(...args)=>new CompItem(...args)},
  get numItems(){return items.length;},item:i=>items[i-1],itemByID:id=>items.find(x=>x.id===id),bitsPerChannel:8,workingSpace:'',linearizeWorkingSpace:false};
 const g={DoveRustHost:{epoch:()=>'offline'},DoveContent:content,DoveBuild:'com.local.dove.rust/3.4.0',
  DoveJSON:JSON,DoveCuts:{isShot:l=>l.source instanceof CompItem,shots:c=>c.data},
  DoveRoto:{isReveal:l=>l.kind==='roto',metadata:l=>l.meta},DoveCamera:{isMove:l=>l.kind==='camera',metadata:l=>l.meta}};
 const box={p,g,c,app,CompItem,File:function(file){this.name=file;this.exists=fs.existsSync(file);this.parent={exists:fs.existsSync(path.dirname(file))};}};
 const evaluate=code=>JSON.parse(JSON.stringify(vm.runInNewContext('(function(){'+code+'})()',box,{timeout:900})));
 return {p,c,g,calls,app,records,evaluate};
}
function context(root,card){
 return {run,content,epoch:root.epoch,rootSignature:rootSignature(root),cards:[card.id],group:card.id,
  session:'offline-only',fixture:'none',tag,input:kit.inputDigest,vintage:true,color:kit.profile(root),
  tool:{active:{'wasm/vision.wasm':'placeholder'}}};
}
function fx(comp,card){
 const rec=card.reference,prev=d.read(path.join(ref,rec.run,'result.json')).cases.find(c=>c.id===card.id);
 const layer=comp.add({id:900,name:'placeholder'});layer.kind=card.kind;
 layer.meta={uid:'U_'+card.id,window:prev.window,params:{...prev.built,durationFrames:12},preset:card.id,cut:rec.reference/30};
 return layer;
}
test('all 21 cards keep their individual historic recipe, anchor and owner',()=>{
 a.equal(kit.selection('all').length,21);a.equal(kit.selection('plain').length,16);
 a.equal(kit.selection('camera').length,17);a.equal(kit.selection('roto').length,4);
 a.throws(()=>kit.selection('flash'));a.throws(()=>kit.selection('..'));
 a.equal(kit.selection('dollyZoom')[0].reference.split,true);
 a.deepEqual(kit.selection('handheld')[0].reference.params,{amount:40,freq:1.6});
 a.equal(kit.selection('impact')[0].reference.params.amount,60);
 const near=kit.selection('roto-0')[0].reference;
 a.deepEqual([near.cti,near.first,near.last,near.metadataDuration],[60,54,65,20]);
});
test('historical directory, label and frozen build are independent of existing studios',t=>{
 const {cfg,folder}=scratch(t);
 a.notEqual(folder,d.locations(cfg,tag,true));a.throws(()=>kit.location(cfg,'b1',true));a.throws(()=>kit.location(cfg,'vr../',true));
 const names=new Set();
 for(const card of plan.shots){
  const descriptor=kit.descriptor(cfg,tag,card);names.add(descriptor.name);names.add(descriptor.mark);
  a(descriptor.mark.includes('ae501 00000000 vrnode'));
 }
 a.equal(names.size,42);
 const card=plan.shots[0];
 a.throws(()=>kit.descriptor(cfg,tag,{...card,reference:{...card.reference,cti:18}}));
 a.throws(()=>kit.manifest(cfg,tag,'all',{content:'ffffffff'}));
 a.throws(()=>kit.manifest(cfg,tag,'all',{content,cards:plan.shots,twins:true}));
 a.throws(()=>kit.manifest(cfg,tag,'camera',{content,cards:plan.shots,twins:false}));
});
for(const id of ['push','dollyZoom','roto-0','roto-3'])test('serialized isolated fixture, identity and captures '+id,t=>{
 const {cfg,folder}=scratch(t),m=mock(),card=kit.selection(id)[0],x=kit.descriptor(cfg,tag,card),r=card.reference;
 const read=()=>m.evaluate(x.code('read')),root=read(),ctx=context(root,card),epoch=root.epoch;
 const create=()=>m.evaluate(x.code('create',{active:2,epoch}));
 a.equal(root.shot,null);a.equal(root.root.length,47);
 m.p.renderQueue.rendering=true;a.throws(create);m.p.renderQueue.rendering=false;
 m.p.bitsPerChannel=32;a.throws(create);m.p.bitsPerChannel=8;
 m.g.DoveContent='ffffffff';a.throws(create);m.g.DoveContent=content;
 m.p.activeItem={id:8};a.throws(create);m.p.activeItem=m.c;
 a.throws(()=>m.evaluate(x.code('create',{active:2,epoch:'other'})));
 a.deepEqual(m.calls,[]);
 const made=create();a.equal(made.frame,r.cti);a.notEqual(made.comp,2);
 a.deepEqual(m.calls,['begin','end']);a.throws(create);
 const state=read(),shot=kit.checkShot(state,ctx,x.mark,true);a.equal(state.rootTime,1.033);a.equal(rootSignature(state),rootSignature(root));
 a.equal(shot.layers,2);a.equal(shot.source[0].label,'A');a.equal(shot.source[1].from,.5);
 a.equal(m.p.activeItem.layer(1).source.layer(2).pos.expression,'[45+time*180,180]');
 const home=d.child(folder,[id],true),file=stage=>path.join(home,'png-'+stage+'-'+tick(r.first)+'.png').replace(/\\/g,'/');
 const raw={epoch,frame:r.first,file:file('original'),target:{comp:shot.id}};
 a.throws(()=>x.code('raw',{...raw,file:file('created')}));
 a.throws(()=>x.code('raw',{...raw,target:{comp:2}}));
 a.throws(()=>x.code('raw',{...raw,file:path.join(folder,'probe.png')}));
 a.throws(()=>x.code('raw',{...raw,frame:r.first-1}));
 a.equal(m.evaluate(x.code('raw',raw)).frame,r.first);
 const comp=m.p.activeItem,layer=fx(comp,card);
 a.throws(()=>m.evaluate(x.code('raw',raw)));
 const now=kit.checkShot(read(),ctx,x.mark),target=kit.targetOf(card,now,shot);
 const capture=()=>m.evaluate(x.code('frame',{...raw,file:file('created'),target}));
 a.equal(capture().uid,layer.meta.uid);a.equal(m.records.length,2);
 const scoped=bench.scopedCode(function(x,c,l){return {id:l.id,time:c.time};},ctx,now,card,target,{});
 a.equal(m.evaluate(scoped).id,layer.id);
 a.throws(()=>bench.scopedCode(bench.historyTask,ctx,now,card,target,{cmd:16}));
 m.p.activeItem=m.c;a.throws(capture);m.p.activeItem=comp;
 comp.time+=1/30;a.throws(capture);comp.time-=1/30;
 layer.meta.uid='changed';a.throws(capture);layer.meta.uid=target.uid;
 layer.meta.params.durationFrames=18;a.throws(capture);
 a.equal(m.records.length,2);a.equal(rootSignature(read()),rootSignature(root));
});
test('owner directories must be new, no neighboring ID may vanish or appear',t=>{
 const {out}=scratch(t),a0={Dove:['Dove_x'],Cam:['Cam_x'],Roto:['Roto_x']};
 const art={meta:{sequence:path.join(out,'fixture 德芙画面','Dove_y'),uid:'Roto_y',dir:path.join(out,'fixture 德芙Roto','Roto_y','out')}};
 const a1={...a0,Dove:['Dove_x','Dove_y'],Roto:['Roto_x','Roto_y']},c=kit.selection('roto-2')[0];
 a.deepEqual(driver.ownership(out,c,a0,a1,art).fresh,{Dove:['Dove_y'],Cam:[],Roto:['Roto_y']});
 a.throws(()=>driver.ownership(out,c,a1,a1,art));
 a.throws(()=>driver.ownership(out,c,a0,{...a1,Cam:[]},art));
 a.throws(()=>driver.ownership(out,c,a0,{...a1,Cam:['Cam_x','Cam_z']},art));
 a.throws(()=>driver.ownership(out,c,a0,a1,{meta:{...art.meta,sequence:path.join(out,'Dove_y')}}));
 a.throws(()=>driver.ownership(out,kit.selection('push')[0],a0,a1,{}));
 const cam=kit.selection('dollyZoom')[0],mv={m:{rigUid:'Cam_p'},masks:{directory:'Cam_p'}};
 a.throws(()=>driver.ownership(out,cam,a0,a0,mv));
 a.deepEqual(driver.ownership(out,cam,a0,{...a0,Cam:['Cam_p','Cam_x']},mv).fresh.Cam,['Cam_p']);
});
test('only a rendered 12-frame interval justifies the old Roto metadata correction',()=>{
 const r=kit.selection('roto-0')[0];
 const m=measure.parameterDiff(r,{durationFrames:20,hold:35},{durationFrames:12,hold:35});
 a.equal(m.corrections.length,1);a.equal(m.drift.length,0);
 a.equal(measure.parameterDiff(r,{durationFrames:20},{durationFrames:18}).drift.length,1);
 a.equal(measure.parameterDiff(kit.selection('push')[0],{durationFrames:20},{durationFrames:12}).drift.length,1);
});
test('a one-frame lag, repeated content, alpha loss and new opaque edge are recorded separately',()=>{
 const img=v=>({width:2,height:1,channels:4,depth:8,data:Buffer.from([v,v,v,255,v,v,v,255])});
 const raw=img(15),old=img(45),oldPrev=img(23),next=img(91);
 const unchanged=measure.compare(old,old,raw,oldPrev,next,null),lag=measure.compare(old,oldPrev,raw,oldPrev,next,d.sha(oldPrev.data));
 const clean={drift:[]};a.equal(measure.verdict([unchanged],clean).status,'identical');
 a(lag.changes.includes('new-repeat')&&lag.changes.includes('exact-previous'));
 a.equal(measure.verdict([lag],clean).status,'inspect-blocker');
 const soft=measure.compare(old,img(44),raw,oldPrev,next,null);a.equal(measure.verdict([soft],clean).status,'review-differences');
 const alpha=img(0);alpha.data[3]=0;
 const r=measure.compare(old,alpha,raw,null,null,null);
 a.equal(r.actual.alphaLoss,1);a.equal(r.edge,1);a(r.changes.includes('new-black-edge'));
 a.equal(measure.verdict([measure.compare(raw,raw,raw,null,null,null)],clean).status,'inspect-blocker');
});
test('a pending or changed receipt is never treated as an analyzed frame',t=>{
 const {cfg,folder}=scratch(t),card=kit.selection('push')[0],ctx=context({epoch:'offline',depth:8,space:'',linear:false},card);
 const op={tag,content,cards:[card],group:card.id};
 d.save(path.join(folder,'exercise.json'),ctx);
 const {book}=measure.metadata(folder,cfg,op);
 const job=book.begin('push--png-original-0018','apply',{stage:'test-only'});
 a.throws(()=>measure.metadata(folder,cfg,op));
 a.throws(()=>book.begin('push--png-original-0018','apply',{}));
 book.finish(job,{reply:'synthetic'});
 a.equal(measure.metadata(folder,cfg,op).book.outstanding().length,0);
 const file=path.join(folder,'push--png-original-0018','apply.intent.json');
 fs.writeFileSync(file,JSON.stringify({...job,sent:'altered'}));
 a.throws(()=>measure.metadata(folder,cfg,op));
});
test('source and result receipts replay 12 identical archived frame pairs without AE',async t=>{
 const {cfg,folder}=scratch(t),m=mock(),card=kit.selection('push')[0],x=kit.descriptor(cfg,tag,card);
 const read=()=>m.evaluate(x.code('read')),root=read(),ctx=context(root,card),epoch=root.epoch;
 m.evaluate(x.code('create',{active:2,epoch}));const clean=kit.checkShot(read(),ctx,x.mark,true);
 const layer=fx(m.p.activeItem,card),shot=kit.checkShot(read(),ctx,x.mark),target=kit.targetOf(card,shot,clean);
 const op={tag,content,group:card.id,cards:[card]},home=d.child(folder,[card.id],true);
 d.save(path.join(folder,'exercise.json'),ctx);
 const book=ledger(folder,{...ctx,tag:tag+'-'+ctx.input});
 function complete(key,result,details={offlineOnly:true}){
  const entry=book.begin(card.id+'--'+key,'apply',details);
  return book.finish(entry,result);
 }
 complete('create',clean);
 const series=[];
 for(let i=18;i<=29;i++){
  for(const name of ['original','created']){
   const generated=name==='created',key='png-'+name+'-'+tick(i),file=path.join(home,key+'.png');
   const original=path.join(ref,'ae226','push-'+(generated?'created':'clean')+'-'+i+'.png');
   fs.copyFileSync(original,file,fs.constants.COPYFILE_EXCL);if(!generated)series.push(driver.clean(i,file));
   const reply={frame:i,comp:shot.id,target:generated?target.id:null};
   if(generated){reply.uid=target.uid;reply.preset=card.id;}
   complete(key,{reply,info:pngInfo(file),frame:i,target:generated?target:{comp:shot.id}});
  }
 }
 complete('apply',{target,m:{source:clean.source[0].id,id:target.id,uid:target.uid,rp:{split:0,blur:0,layers:0}},
  directories:{fresh:{Dove:[],Roto:[],Cam:[]}}},{comp:shot.id,original:series});
 complete('verified',{mark:x.mark,uid:layer.meta.uid,params:layer.meta.params});complete('complete',{shot});
 const report=await measure.summarize(cfg,op);
 a.equal(report.pairs,12);a.deepEqual(report.results.identical,['push']);a.equal(report.results.review.length,0);
 const p=path.join(home,'png-original-0018.png'),other=path.join(home,'png-original-0019.png');
 fs.copyFileSync(other,p);
 a.throws(()=>driver.clean(18,p));await a.rejects(measure.summarize(cfg,op));
});
for(const id of ['push','roto-2'])test('serialized bench against a temporary root has no shared writes '+id,async t=>{
 const {root,cfg,out,folder}=scratch(t),card=kit.selection(id)[0],ctx=mock();
 const anchor=card.reference.cti,owner=card.kind==='camera'?'A':'B';
 const original=process.env.DOVE_LAB;
 process.env.DOVE_LAB=root;
 t.after(()=>{if(original===undefined)delete process.env.DOVE_LAB;else process.env.DOVE_LAB=original;});
 fs.writeFileSync(cfg.fixture,'offline mock');
 fs.writeFileSync(path.join(out,'layer-signature.txt'),'test-stub');
 d.save(path.join(out,'cep-stage.json'),cfg);
 const options={op:'run',tag,group:id,content,cards:[card],twins:false,vintage:true,tool:{test:'offline'}};
 const key=path.join(out,'studio-operation.lock'),conditions=[];
 const idle=()=>{
  const active=ctx.p.activeItem,l=active.data.find(v=>v.kind);
  return {alive:true,connected:true,content,comp:active.id,session:'test',epoch:'offline',
   frame:Math.round(active.time*30),moving:!!(l&&card.kind==='camera'),page:'library',locked:false,
   bound:l&&card.kind==='roto'?{id:l.id,uid:l.meta.uid}:null,camera:l&&card.kind==='camera'?{bound:l.id,mode:'cam-move'}:null};
 };
 const fake={id:run,out,cfg:{...cfg,proof:path.join(out,'pending'),extension:path.join(out,'DoveRustLab_ae501')},
  log:()=>{},wait:()=>{},click:()=>{throw Error('no inputs in synthetic bench');},focus:()=>{},
  signature:()=> 'test-stub',until:condition=>{conditions.push(condition);},
  js:expr=>{a(expr.includes('const s=DoveStudioState()'));return idle();},
  probe:code=>{
   a(fs.existsSync(key));const before=ctx.records.length,y=ctx.evaluate(code);
   if(before!==ctx.records.length){
    const [comp,i,file]=ctx.records.at(-1);a.equal(comp,ctx.p.activeItem.id);a.equal(path.resolve(path.dirname(path.dirname(file))),folder);
    const stage=y.target?'created':'clean';fs.copyFileSync(path.join(ref,card.reference.run,id+'-'+stage+'-'+i+'.png'),file,fs.constants.COPYFILE_EXCL);
   }
   return y;
  }};
 d.save(key,{pid:0,test:'other-driver'});
 await a.rejects(bench.drive(fake,options,async()=>{}),/EEXIST/);
 a.equal(d.read(key).pid,0);fs.unlinkSync(key);
 let visited=0;
 await bench.drive(fake,options,async b=>{
  visited++;a.equal(b.prepared.frame,anchor);a(b.context.vintage);
  const first=card.reference.first;
  const path1=await b.snapshot('original',first);
  a.equal(driver.clean(first,path1),plan.proof.times[first].rgba);
  const layer=fx(ctx.p.activeItem,card);
  await b.once('apply',{synthetic:true},async()=>({id:layer.id}));
  const s=await b.state(12);a.equal(s.target.id,layer.id);
  const info=await b.local(function(x,c,l){return {id:l.id,label:x.owner};},s,{owner});
  a.equal(info.id,layer.id);a.equal(info.label,owner);
  await b.snapshot('created',first,s);
 });
 a.equal(visited,1);a(!fs.existsSync(key));a(conditions.some(c=>c.includes('frame==='+anchor+'&&')));
 a(!fs.existsSync(path.join(out,'pending','studio')));
 a.equal(ctx.records.length,2);a.equal(ctx.p.activeItem.time,anchor/30);a.equal(ctx.c.numLayers,47);
 a.equal(measure.metadata(folder,cfg,options).book.outstanding().length,0);
 const stale={...options,tool:{test:'tampered'}};
 await a.rejects(bench.drive(fake,stale,async()=>{throw Error('cannot enter here');}),/strictly deep-equal/);
 a(!fs.existsSync(key));
});
