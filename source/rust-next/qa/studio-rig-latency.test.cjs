'use strict';
// Mutates only in-memory AE doubles. Driver tests are opt-in and keep their
// synthetic, clearly labelled byte markers in the studio evidence directory.
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {source}=require('./studio-rig-latency-host.cjs'),api=require('./studio-rig-latency.cjs');
const {sha,read,child,write}=require('./legacy-plan.cjs');
function make(vr=true){
 let serial=200,clock=0;
 const fail={},track=[],ctx={};
 class Effect {
  constructor(key,old){this.matchName=key;this.name=old?.name||key;this.enabled=true;this.values={...old?.values};}
  property(key){
   const v=this.values;
   a(key.startsWith(this.matchName+'-'),key);
   return {setValue(x){if(fail.value)throw Error('set value');v[key]=x;},get value(){return v[key];}};
  }
 }
 class Layer {
  constructor(comp,source,old){
   this.comp=comp;this.id=++serial;this.source=source;this.enabled=true;this.startTime=0;this.inPoint=0;this.outPoint=1.2;this.opacity=100;
   this.list=old?old.list.map(e=>new Effect(e.matchName,e)):[];
   for(const k of ['name','comment','enabled','motionBlur','opacity'])if(old&&k in old)this[k]=old[k];
  }
  get index(){return this.comp.list.indexOf(this)+1;}
  duplicate(){
   if(fail.dup)throw Error('duplicate rejected');
   const copy=new Layer(this.comp,this.source,this);this.comp.list.splice(this.index-1,0,copy);
   return copy;
  }
  property(name){
   const me=this;
   if(name==='ADBE Transform Group')return {property:key=>{
    a.equal(key,'ADBE Opacity');return {get value(){return me.opacity;},setValue:n=>me.opacity=n};}};
   a.equal(name,'ADBE Effect Parade');
   return {get numProperties(){return me.list.length;},canAddProperty(){return vr;},property:i=>me.list[i-1],
    addProperty(id){
     if(fail.effect)throw Error('effect refused');
     const z=new Effect(id);
     z.moveTo=idx=>{if(fail.move)return;me.list.splice(me.list.indexOf(z),1);me.list.splice(idx-1,0,z);};
     me.list.push(z);return z;
    }};
  }
 }
 class CompItem{
  constructor(name,width,height,par,duration,fps){
   this.id=++serial;Object.assign(this,{name,width,height,duration,frameDuration:1/fps,list:[],time:0,resolutionFactor:[1,1]});
   this.layers={add:src=>{const item=new Layer(this,src);this.list.unshift(item);return item;}};
  }
  get numLayers(){return this.list.length;}
  layer(n){return this.list[n-1];}
  duplicate(){
   const copy=p.items.addComp(this.name,this.width,this.height,1,this.duration,30);
   copy.list=this.list.map(layer=>new Layer(copy,layer.source,layer));
   if(fail.alias)copy.list[1].list=this.list[1].list;
   return copy;
  }
  remove(){a.equal(ctx.app.disableRendering,false);p.all.splice(p.all.indexOf(this),1);}
 }
 const p={bitsPerChannel:8,renderQueue:{rendering:false},all:[],get numItems(){return this.all.length;},itemByID(id){return this.all.find(q=>q.id===id);},
  items:{addComp(...args){const c=new CompItem(...args);p.all.push(c);return c;}}};
 const x={content:'1234ffcc',session:'1',tag:'DR-1234ffcc-fd112254',trial:'virtual/test.aep',epoch:'fresh',initial:false};
 p.file={fsName:x.trial};
 const plate=p.items.addComp('a',640,360,1,1.2,30),s=p.items.addComp('s',640,360,1,1.2,30);
 plate.comment=x.tag+' A rig';s.comment=x.tag+' shot rig';s.time=.6;
 const one=plate.layers.add({id:7});one.comment=x.tag+' slate';
 const two=s.layers.add(plate);two.comment=x.tag+' left rig';
 p.activeItem=s;x.ids={shot:s.id,left:two.id,charts:[{comp:plate.id,layers:[[one.id,7]]}],kind:'rig'};x.items=p.numItems;
 let disabled=false;
 const app={project:p,version:'offline',memoryInUse:89000,get disableRendering(){return disabled;},
  set disableRendering(v){track.push(v);disabled=v;if(fail.pause&&v)throw Error('pause fault');}};
 const g={DoveJSON:JSON,DoveSession:x.session,DoveContent:x.content,DoveRustHost:{epoch:()=>x.epoch}};
 const dollar={global:{__DoveBuilds:{'com.local.dove.rust/3.4.0':g}},get hiresTimer(){clock++;return 50;}};
 Object.assign(ctx,{app,$:dollar,CompItem,File:function(f){this.fsName=f;}});
 const call=cfg=>JSON.parse(vm.runInNewContext(source({...x,...cfg}),ctx,{timeout:1500}));
 function setup(){
  const d=call({op:'seed',disable:false});a(d.ok,d.error);x.seed=d.data.id;x.vr=d.data.vr;return d.data;
 }
 return {ctx,app,p,g,x,plate,s,fail,track,call,setup,get ticks(){return clock;}};
}
test('ten variants interleave in opposite pairs and all positions balance across 20 blocks',()=>{
 for(const [mode,count] of [['pilot',1],['pair',2],['full',20]]){
  const {jobs,blocks}=api.plan(mode);a.equal(blocks,count);a.equal(jobs.length,10*count);
  const name=r=>r.variant+'/'+r.disable;
  for(let k=0;k<count;k++){
   const rows=jobs.slice(k*10,k*10+10);a.equal(new Set(rows.map(name)).size,10);
   if(k%2)a.deepEqual(rows.map(name),jobs.slice(k*10-10,k*10).map(name).reverse());
  }
  if(mode==='full')for(let pos=0;pos<10;pos++){
   const keys=jobs.filter((_,i)=>i%10===pos).map(name),uniq=[...new Set(keys)];
   a.equal(uniq.length,10);a(uniq.every(k=>keys.filter(v=>v===k).length===2));
  }
 }
 a.throws(()=>api.plan('user'));a.equal(api.stats([4,1,2,3]).median,2.5);
 a.equal(api.stats([99]).p95,null);a.equal(api.stats(Array.from({length:20},(_,i)=>i)).p95,18);
});
test('no commands or user paths, render flag restored before isolated mutation and disposal',()=>{
 const code=source({op:'status',tag:'中文路径'});
 a.doesNotMatch(code,/[^\x00-\x7e]|executeCommand|openInViewer|saveFrameToPng|app\.open|\.close\(|\.save\(|\.importFile|app\.purge/);
 for(const vr of [true,false]){
  const m=make(vr),seed=m.setup(),rows=[];
  a.equal(seed.effects,vr?8:7);a.equal(m.p.numItems,3);
  for(const job of api.plan('pilot').jobs){
   const before=m.track.length,z=m.call({op:'row',...job});
   a(z.ok,z.error);a.equal(m.app.disableRendering,false);
   a.deepEqual(m.track.slice(before),job.disable?[true,false]:[]);
   a.equal(m.p.activeItem.id,m.s.id);a.equal(m.p.numItems,3);
   const row=api.sample(job,z.data,seed.shape);rows.push({...row,hostMs:13});
   a.equal(row.stage.enter,.05);a.equal(row.stage.leave,.05);
  }
  const summary=api.summarize(rows,{ms:50});a.equal(summary.arms.length,10);a.equal(summary.deltas.length,15);
  a(summary.arms.every(r=>r.total.p95===null));
 }
});
test('ES3 fails safely on wrong scope, missing fixture, active render, busy or externally altered trial',()=>{
 const m=make(),seed=m.setup(),op={op:'row',variant:'ordered',disable:true};
 for(const patch of [{epoch:'wrong'},{session:'wrong'},{trial:'other'},{content:'11111111'},{tag:'wrong'},{seed:991},{items:99},{initial:true},{variant:'operator'}]){
  const r=m.call({...op,...patch});a(!r.ok,JSON.stringify(patch));a.equal(m.p.numItems,3);
 }
 m.p.renderQueue.rendering=true;a(!m.call(op).ok);m.p.renderQueue.rendering=false;
 m.p.activeItem=m.plate;a(!m.call(op).ok);m.p.activeItem=m.s;
 m.p.itemByID(seed.id).layer(1).enabled=false;a(!m.call(op).ok);
 a.deepEqual(m.track,[]);a.equal(m.app.disableRendering,false);
});
test('pause setter, effect, value write, order, duplicate or template alias failure leaves switch restored',()=>{
 for(const [what,mode] of [['pause','ordered'],['effect','bulk'],['value','ordered'],['move','inline'],['dup','duplicate'],['alias','clone']]){
  const m=make();m.setup();m.fail[what]=true;
  const r=m.call({op:'row',variant:mode,disable:true});
  a.equal(r.ok,false,what);a.equal(m.app.disableRendering,false,what);
  a.deepEqual(m.track,[true,false]);a.equal(m.p.numItems,3);
 }
});
test('stale, unsaved or user project cannot begin',()=>{
 const s={file:'test/fixture.aep',id:2,session:'a',epoch:'old',available:true,disabled:false,content:'12345678'};
 const cfg={fixture:s.file,content:s.content},orig={main:s.file,session:s.session,epoch:s.epoch,content:s.content,count:47,dirty:false};
 api.verifyBase(orig,s,cfg);
 for(const p of [{file:'other.bak'},{id:3},{dirty:true},{available:false},{rendering:true},{disabled:true},{epoch:'diff'},{session:'diff'},{content:'00001111'}])a.throws(()=>api.verifyBase(orig,{...s,...p},cfg));
 a.throws(()=>api.paths({cfg:{},out:'fake'},'../../host'));
});


const extend=require('./studio-rig-sides-fixture.cjs').extend;
test('new sides use ABBA 20-pair blocks with identical stacks, native linked matte, keys, masks and source IDs',()=>{
 const jobs=api.plan('sides20').jobs;
 a.equal(jobs.length,40);
 a.equal(jobs.map(q=>q.variant[0]).join(''),'dppd'.repeat(10));a(jobs.every(q=>!q.disable));
 for(const vr of [true,false]){
  const m=extend(make(vr)),seed=m.setup(),header=api.sample({index:0,variant:'inputs',disable:false},seed,seed.shape);
  const rows=[];
  for(const job of api.plan('sides').jobs){
   const result=m.call({op:'row',...job});a(result.ok,result.error);
   const z=result.data;
   a.equal(z.doc.items,m.x.items+1);a.equal(z.common,vr?6:5);a.equal(z.doc.id,m.s.id);
   a.equal(z.steps.filter(([k])=>k==='duplicate').length,job.variant==='partial'?2:0);
   const sample={...api.sample(job,z,seed.shape),hostMs:9};rows.push(sample);
   const altered=structuredClone(z);altered.shape[1][3][1][1]+=1;
   a.throws(()=>api.sample(job,altered,seed.shape));
   a.deepEqual(m.track,[]);
  }
  const sums=api.summarize(rows,header);
  a.equal(sums.savedMs.n,2);a.equal(sums.savedMs.p95,null);a.equal(sums.arms.partial.stage.replaceSource.n,2);
  rows[0].shapeSHA='changed';a.throws(()=>api.summarize(rows,header));
 }
});
test('AE internal 3-vectors are retained end-to-end on 2D sources with neutral Z only',()=>{
 const m=extend(make(),true),seed=m.setup();
 a.deepEqual(m.x.ids.charts[0].layers[0][3],[320,180,0]);
 a.deepEqual(m.x.ids.charts[1].layers[0][3],[297,162,0]);
 a.deepEqual(seed.shape[0][3],[99,99,100]);
 for(const job of api.plan('sides').jobs){
  const r=m.call({op:'row',...job});a(r.ok,r.error);api.sample(job,r.data,seed.shape);
 }
 for(const field of ['auxZ','scaleZ']){
  const n=extend(make(),true);n.fail[field]=true;
  const r=n.call({op:'seed',disable:false});a.equal(r.ok,false);a.match(r.error,/input scale|position key/);
  a.equal(n.p.numItems,n.x.items);
 }
});
test('bad source, alias, mask, key, matte, order or identity abort and remove only the disposable result',()=>{
 for(const what of ['dup','oldSource','replace','alias','mask','keys','matte','move','value','effect']){
  const m=extend(make());m.setup();m.fail[what]=true;
  const result=m.call({op:'row',variant:'partial',disable:false});
  a(!result.ok,what);a.equal(m.p.numItems,m.x.items+1,what);a.equal(m.app.disableRendering,false);
  a.equal(m.p.activeItem.id,m.s.id);
 }
 const m=extend(make());m.setup();
 for(const patch of [{profile:'other'},{epoch:'old'},{disable:true},{trial:'unknown.aep'},{content:'bad'}])
  a(!m.call({op:'row',variant:'partial',disable:false,...patch}).ok);
 m.s.layer(2).outPoint=1;a(!m.call({op:'row',variant:'partial',disable:false}).ok);
});


function loadTest(m){
 const proto=Object.getPrototypeOf(m.s.layer(1)),raw=proto.duplicate;
 Object.assign(proto,{
  replaceSource(src,fix){
   a.equal(fix,false);if(m.fail.replace){m.fail.replace=false;throw Error('synthetic replace');}this.source=src;
  },
  remove(){
   a.notEqual(this.id,m.x.ids.left);a(this.index);this.comp.list.splice(this.index-1,1);
  },
  duplicate(){
   const n=raw.call(this);n.audioEnabled=this.audioEnabled;n.collapseTransformation=this.collapseTransformation;return n;
  }
 });
 const C=Object.getPrototypeOf(m.s),copy=C.duplicate;
 C.duplicate=function(){
  const c=copy.call(this);
  for(let i=0;i<c.list.length;i++)for(const k of ['adjustmentLayer','audioEnabled'])c.list[i][k]=this.list[i][k];
  return c;
 };
 m.x.profile='load';
 m.call=opts=>JSON.parse(vm.runInNewContext(require('./studio-rig-load-host.cjs').source({...m.x,...opts}),m.ctx,{timeout:1500}));
 return m;
}
test('paired host timing with active and hidden comps, ordered source changes and stable sentinel',()=>{
 const m=loadTest(make()),first=m.call({op:'seed',disable:false});
 a(first.ok,first.error);const seed=first.data;
 const previous=api.sample({variant:'loadSeed',disable:false,index:0},seed,seed.shape);
 const checked=require('./studio-rig-load.cjs').transition;
 checked(null,null,seed,m.x.items);
 m.x.shell=seed.shell;m.x.seed=seed.id;
 const rows=[];
 for(const job of api.plan('loadPilot').jobs){
  const result=m.call({op:'row',...job});a(result.ok,result.error);
  const z=result.data;checked(m.x.shell,job,z,m.x.items);
  rows.push({...api.sample(job,z,seed.shape),hostMs:14});
  m.x.shell=z.shell;
  a(m.call({op:'check'}).ok);
 }
 const summary=api.summarize(rows,previous);
 a.equal(summary.probes,24);a.equal(summary.groups['loaded-slot'].count,29);
 a.equal(summary.groups['loaded-copy'].phases.replaceSource.n,1);
 a.deepEqual(m.x.shell.rows.map(t=>t.kind),Array(29).fill(2));
 a.equal(m.s.numLayers,31);a.equal(m.s.layer(31).id,m.x.ids.left);
 a.equal(m.p.numItems,m.x.items+4+87);
 a.deepEqual(m.track,[]);
 for(const fields of [{profile:'other'},{trial:'foreign'},{session:'stale'},{epoch:'ignored'},{seed:999999}]){
  a(!m.call({op:'check',...fields}).ok);
 }
 const bad=JSON.parse(JSON.stringify(m.x.shell));bad.rows[7].links[0]=99;
 a(!m.call({op:'check',shell:bad}).ok);
 for(const [k,variant] of [['replace','slot'],['replace','copy'],['dup','copy'],['effect','late']]){
  m.fail[k]=true;
  const result=m.call({op:'row',...api.plan('loadPilot').jobs.find(j=>j.method===variant&&j.series==='loaded')});
  a.equal(result.ok,false);m.fail[k]=false;a(m.call({op:'check'}).ok);
 }
});
test('twenty blocks retain independent comparisons and bounded host operations',()=>{
 const phases=api.plan('load20');
 a.equal(phases.blocks,20);a(phases.jobs.filter(x=>x.variant!=='probe').every(x=>x.to-x.from<=5));
 for(const group of ['initial','ten','loaded','hidden','plain','empty','return']){
  const rows=phases.jobs.filter(q=>q.series===group);
  a.equal(rows.length,140);
  for(let i=0;i<140;i+=14){
   const slice=rows.slice(i,i+14).map(q=>q.method);a.equal(new Set(slice).size,7);
   a.deepEqual(slice.slice(0,7),slice.slice(7).reverse());
  }
 }
});
// Set DOVE_STUDIO_RIG_MOCK=offlineNN for a fresh, explicitly marked local-only
// record. No native-lib import, host connection, port, desktop or shell superuser.
const tag=process.env.DOVE_STUDIO_RIG_MOCK;
test('isolated driver restores known failures and cancellations but never retries a missing host receipt',{skip:!tag},async()=>{
 a.match(tag,/^offline\d\d$/);
 const parent=child(path.dirname(require('./studio-assets.cjs').base),'rig',true),root=child(parent,tag);
 a(!fs.existsSync(root),'fresh mock label');fs.mkdirSync(root);
 const dir=child(root,'ae501',true),proof=child(dir,'pending',true),fixture=child(dir,'fixture.aep');
 write(child(root,'mock-only.json'),{label:tag,note:'In-memory host. No original AE file and no live performance data.'});
 const mainMarker='OFFLINE MOCK SINGLE-OPERATOR STATE ONLY',trialMarker='OFFLINE MOCK TRIAL, NOT AN AE FILE';
 fs.writeFileSync(fixture,mainMarker,{flag:'wx'});
 const cfg={run:'ae501',fixture,proof,content:'1234ffcc',output:dir,installed:{'wasm/engine.wasm':'7'.repeat(64)},
   extension:path.join(process.env.APPDATA,'Adobe','CEP','extensions','DoveRustLab_ae501')};
 write(child(dir,'cep-stage.json'),cfg);
 const rows=Array.from({length:47},(_,i)=>[i+1]);
 fs.writeFileSync(child(dir,'layer-signature.txt'),sha(JSON.stringify(rows)),{flag:'wx'});
 const env={DOVE_LAB:process.env.DOVE_LAB,DOVE_WRITE_LOCAL:process.env.DOVE_WRITE_LOCAL};
 const markers=[];
 process.env.DOVE_LAB=root;process.env.DOVE_WRITE_LOCAL='1';
 try{
  for(const side of [false,true,'load'])for(const mode of ['ok','cancel','failed','unknown']){
   const loading=side==='load',state=loading?loadTest(make()):side?extend(make()):make(),label='rg'+(loading?'load':side?'side':'')+mode,history=[];
   let active=false,epoch='fixture-1',calls=0;
   const orig=()=>({file:fixture,epoch,id:2,session:'1',content:cfg.content,available:true,disabled:false,rendering:false,
     dirty:false,items:80,bpc:16,workingSpace:'test',linear:true,ae:'offline'});
   const pane={connected:true,pending:[],session:'1',rust:{alive:true,abi:10001,content:cfg.content,sha:cfg.installed['wasm/engine.wasm'],pending:0}};
   const fake={cfg,out:dir,
    probe:async()=>{a(!active);return {rows,time:61/30,selection:[],resolution:[1,1],dirty:false,epoch,content:cfg.content,session:'1'};},
    js:async script=>{
      if(script.includes('function panelInfo'))return pane;
      a(script.includes('recoveryState'));
      return {ok:true,data:{counts:{work:0},schema:33,session:'1'}};
    },
    host:async script=>{
     const request=JSON.parse(script.slice(script.lastIndexOf('})(')+3,-1)),op=request.op;history.push(op);
     const send=data=>JSON.stringify({ok:true,data});
     if(op==='status'&&!active)return send(orig());
     if(op==='create'){
      a(!active);a.equal(request.main,fixture);a.equal(request.epoch,'fixture-1');
      const loc=api.paths(fake,label);a.equal(request.trial,loc.trial);
      fs.writeFileSync(loc.trial,trialMarker,{flag:'wx'});markers.push(loc.trial);
      Object.assign(state.x,{tag:request.tag,trial:loc.trial});state.p.file.fsName=loc.trial;
      state.s.comment=request.tag+' shot rig';state.plate.comment=request.tag+' A rig';
      if(side&&!loading){a.equal(request.charts[0].b.length,2);state.retag();}
      else{state.s.layer(1).comment=request.tag+' left rig';state.plate.layer(1).comment=request.tag+' slate';}
      active=true;
      return send({sets:[state.x.ids],doc:state.call({op:'status'}).data});
     }
     a(active);a.equal(state.app.disableRendering,false);
     if(op==='restore'){
      a.equal(request.epoch,state.x.epoch);a.equal(request.original.sha,sha(mainMarker));
      if(!loading)a.equal(state.p.numItems,state.x.items+1);else a.equal(state.s.layer(state.s.numLayers).id,state.x.ids.left);active=false;epoch='fixture-2';return send(orig());
     }
     if(op==='row'){
      calls++;
      if(mode==='failed'&&calls===2){if(loading)state.fail.replace=true;else state.fail.effect=true;}
      if(mode==='cancel'&&calls===1)write(api.paths(fake,label).cancel,{at:'mock-cancel'});
     }
     const result=state.call(request);
     if(mode==='unknown'&&op==='row')throw Error('synthetic missing host reply');
     return JSON.stringify(result);
    }};
   const loc=api.paths(fake,label);
   const action=()=>api.run(fake,label,'run',loading?'loadPilot':side?'sides':'pilot');
   if(['failed','unknown'].includes(mode))await a.rejects(action);else await action();
   const status=api.localStatus(loc);
   a(!status.lock);a.equal(state.app.disableRendering,false);
   a.equal(calls,{ok:loading?43:side?4:10,cancel:1,failed:loading?4:2,unknown:1}[mode]);
   if(mode==='unknown'){
    a(status.hold&&status.hold.op==='row');a.equal(history.at(-1),'row');a(active);
    const old=history.length;
    await a.rejects(action);await a.rejects(()=>api.run(fake,label,'restore'));
    a.equal(history.length,old);a(!history.includes('restore'));
   }else{
    a(!status.hold);a(!active);a.equal(history.filter(x=>x==='restore').length,1);
    a(status.control.some(s=>s.startsWith('returned-')));
    if(mode==='ok'){
     const report=read(status.summary);a.equal(report.rows.length,loading?43:side?4:10);a.equal(report.returned.sha,sha(mainMarker));
     a.deepEqual(report.results,api.summarize(report.rows,report.seed));
    }else a(!status.summary);
   }
   write(child(loc.proof,'mock-history.json'),{mode,history,simulation:true});
  }
 }finally{
  for(const f of [fixture,...markers]){
   a(path.resolve(f).startsWith(path.resolve(root)+path.sep));
   a.equal(fs.readFileSync(f,'utf8'),f===fixture?mainMarker:trialMarker);
   fs.unlinkSync(f);
  }
  for(const [k,v]of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 }
});

