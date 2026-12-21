'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const core=require('./studio-rig-copy.cjs'),{source}=require('./studio-rig-copy-host.cjs');
function mock(count=1,modified=false){
 let item=0,layerId=1000,added=0,mode=null,prior=null,deleted=null,paused=false;
 const calls=[],store=[],files={},enabled={active:true,type:2,setActive(){return this.active=true;}};
 const tag='DR-abc12345-aa555555';
 function File(s){this.fsName=s;this.name=s.slice(s.lastIndexOf('/')+1);this.parent={fsName:s.slice(0,s.lastIndexOf('/'))};
  Object.defineProperty(this,'exists',{get(){return Object.hasOwn(files,s);}});
  Object.defineProperty(this,'length',{get(){return this.exists?128:0;}});
 }
 function Folder(s){this.fsName=s;this.exists=true;}
 const empty=name=>({numProperties:0,matchName:name});
 const prop=value=>({value,matchName:'leaf',numKeys:0,propertyType:1,propertyValueType:0,canSetExpression:true,expression:'',expressionEnabled:false});
 function transform(){
  const props={'ADBE Anchor Point':prop([320,180,0]),'ADBE Position':prop([320,180,0]),'ADBE Scale':prop([100,100,100]),'ADBE Opacity':prop(100),'ADBE Rotate Z':prop(0)};
  for(const [k,v]of Object.entries(props))v.matchName=k;
  return {matchName:'ADBE Transform Group',property(k){return typeof k==='number'?Object.values(props)[k-1]:props[k];},numProperties:5};
 }
 class Layer{
  constructor(src,c){
   Object.assign(this,{id:++layerId,source:src,containingComp:c,numProperties:15,enabled:true,selected:false,collapseTransformation:false,
    startTime:0,inPoint:0,outPoint:1.2,stretch:100,autoOrient:0,trackMatteType:0,effectsActive:true,blendingMode:1,
    label:0,selectedProperties:[],name:'untitled',comment:'',quality:2,samplingQuality:3,frameBlendingType:4});
   const f=empty('ADBE Effect Parade');f.addProperty=k=>{f.numProperties++;return {matchName:k};};
   // The indexed root list is from AE 27.0x78, ecb82ae2/rgcp02/005-seed.
   this.v=Object.fromEntries(["ADBE Marker","ADBE Time Remapping","ADBE MTrackers","ADBE Mask Parade","ADBE Effect Parade","ADBE Transform Group","ADBE Layer Styles","ADBE Plane Options Group","ADBE Extrsn Options Group","ADBE Material Options Group","ADBE Audio Group","ADBE Data Group","ADBE Layer Overrides","ADBE Layer Sets","ADBE Source Options Group"].map(k=>[k,empty(k)]));
   if(modified){
    const child=modified==='alternate'?
     {...prop(null),matchName:'ADBE Layer Source Alternate',isModified:true,propertyValueType:91,
      canSetExpression:false,canSetAlternateSource:false,alternateSource:null,essentialPropertySource:null}:
     {...prop(1),matchName:'default option',isModified:true};
    this.v['ADBE Source Options Group']={matchName:'ADBE Source Options Group',numProperties:1,isModified:true,property:()=>child};
   }
   Object.assign(this.v,{'ADBE Effect Parade':f,'ADBE Transform Group':transform(),
    'ADBE Time Remapping':{...prop(0),matchName:'ADBE Time Remapping'},
    'ADBE Marker':{...prop(null),matchName:'ADBE Marker',propertyValueType:13}});
  }
  get index(){return this.containingComp.items.indexOf(this)+1;}
  property(k){return typeof k==='number'?Object.values(this.v)[k-1]:this.v[k];}
  duplicate(){
   calls.push('duplicate');if(mode==='alias')return this;
   const h=new Layer(this.source,this.containingComp),id=h.id,v=h.v;
   Object.assign(h,this,{id,v,selected:false});this.containingComp.items.splice(this.index-1,0,h);return h;
  }
  replaceSource(src,expressions){a.equal(expressions,false);a.equal(this.comment,'');if(mode==='replace')throw Error('replace');
   this.source=src;calls.push('replace');
  }
  moveBefore(other){
   const q=this.containingComp.items;q.splice(this.index-1,1);q.splice(other.index-1,0,this);
   if(paused&&['steal','both','none','foreign','properties','viewer'].includes(mode)){
    for(const l of q)if(mode!=='both')l.selected=false;
    if(mode==='foreign')q[1].selected=true;else this.selected=mode!=='none';
    if(mode==='properties')this.containingComp.selectedProperties=[1];
    if(mode==='viewer')enabled.active=false;
   }
  }
  remove(){this.containingComp.items.splice(this.index-1,1);}
 }
 class CompItem{
  constructor(name){
   Object.assign(this,{id:++item,name,width:640,height:360,comment:name,pixelAspect:1,duration:1.2,frameDuration:1/30,time:.6,
    selectedProperties:[],resolutionFactor:[1,1],items:[]});store.push(this);
   this.layers={add:src=>{const h=new Layer(src,this);this.items.unshift(h);return h;},
    addSolid:()=>{
     const h=this.layers.add({id:++item});
     if(mode==='parked'){h.startTime=.1;h.outPoint=1.8;h.inPoint=.3;h.enabled=false;
      if(this.items.length===2)this.items.push(this.items.shift());}
     return h;
    }};
  }
  remove(){a(this.comment.endsWith(' control'));a(store.includes(this));store.splice(store.indexOf(this),1);}
  get usedIn(){return store.filter(c=>c.items.some(v=>v.source===this));}
  get numLayers(){return this.items.length;}
  get selectedLayers(){return this.items.filter(t=>t.selected);}
  layer(i){return this.items[i-1];}
  openInViewer(){return enabled;}
  saveFrameToPng(t,file){files[file.fsName]=t;}
  duplicate(){
   const t=new CompItem(this.name);
   for(const u of this.items.slice().reverse()){const n=t.layers.add(u.source);
    n.v['ADBE Effect Parade'].numProperties=u.v['ADBE Effect Parade'].numProperties;}
   return t;
  }
 }
 const c=new CompItem(tag+' shot rig'),plate=new CompItem(tag+' A rig');
 const sl=plate.layers.addSolid();sl.comment=tag+' slate';
 const left=c.layers.add(plate);left.comment=tag+' left rig';
 const original=new CompItem(tag+' original'),donor=c.layers.add(original);
 const m={uid:'test-owner',directLight:true,preset:'flash',params:{master:100,flash:55,durationFrames:12},
  assets:{output:original.id},window:[.4,.8]};
 Object.assign(donor,{label:12,comment:'DOVE '+JSON.stringify(m),collapseTransformation:true,name:'flash',inPoint:13/30,outPoint:.8});
 const trial='temp/rig.aep',opts={kind:'rig',trial,profile:'copy',token:'t',content:'abc12345',session:'s',epoch:'s.3',tag,count,initial:false,
  ids:{shot:c.id,left:left.id,kind:'rig',charts:[{comp:plate.id,layers:[[sl.id,sl.source.id]]}]},owner:{uid:m.uid,id:donor.id,sig:'123'}};
 const p={activeItem:c,bitsPerChannel:8,file:new File(trial),renderQueue:{rendering:false},itemByID:id=>store.find(q=>q.id===id),
  get numItems(){return store.length;},items:{addComp:name=>new CompItem(name)}};
 const g={DoveJSON:JSON,DoveContent:opts.content,DoveSession:'s',DoveRustHost:{epoch:()=>opts.epoch},
  DoveBridge:{metadata:l=>l.comment.startsWith('DOVE ')?JSON.parse(l.comment.slice(5)):null}};
 const ctx={File,Folder,CompItem,TrackMatteType:{NO_TRACK_MATTE:0},PropertyType:{PROPERTY:1},PropertyValueType:{LAYER_INDEX:17,MASK_INDEX:18,MARKER:13,NO_VALUE:91,CUSTOM_VALUE:92},
  BlendingMode:{NORMAL:1},AutoOrientType:{NO_AUTO_ORIENT:0},ViewerType:{VIEWER_COMPOSITION:2},
  $:{hiresTimer:7,global:{__DoveBuilds:{'com.local.dove.rust/3.4.0':g}}},
  app:{activeViewer:enabled,project:p,version:'fake',disableRendering:false,memoryInUse:99000,
   beginUndoGroup(){a(!paused);paused=true;prior=c.items.slice();deleted=null;added++;},
   endUndoGroup(){a(paused);paused=false;},findMenuCommandId:()=>0,
   executeCommand(id){a(!paused);calls.push(id);if(id===16){deleted=c.items.slice();c.items=prior;}
    else if(id===2035)c.items=deleted;else a.fail('unexpected command');}
  }};
 function raw(op,adjust={}){return JSON.parse(vm.runInNewContext(source({...opts,op,...adjust}),ctx,{timeout:800}));}
 function call(op,extra){const r=raw(op,extra);a(r.ok,op+' '+r.error);return r.data;}
 function seed(){
  const z=call('seed');opts.shell=z.shell;
  for(let from=0;from<count-1;from+=4)opts.shell=call('grow',{from,to:from+4}).shell;
  return call('focus');
 }
 return {c,p,opts,enabled,donor,left,added:()=>added,raw,call,seed,calls,files,fault:v=>mode=v,paused:()=>paused};
}

for(const count of [1,29])test('isolated '+count+'-host sequence compares exact order, two selection roles, output identity and undo',()=>{
 const f=mock(count),old=f.donor.comment,base=f.seed();
 core.checkState(base,f.opts,null,null);
 const build=(method,added)=>{
  const t=f.call('construct',{method,before:base.order,added});
  core.checkState(t.state,f.opts,null,t.state.extra);
  a.deepEqual(t.state.order.slice(1),base.order);a.equal(t.firstWas,base.order[0][0]);a(core.phases(t).ms>0);
  a.equal(old,f.donor.comment);a(!f.paused());return t.state;
 };
 const act=(cmd,from,to)=>{
  f.call(cmd===16?'undo':'redo',{command:cmd,before:from.order,extra:from.extra});
  core.checkState(f.call('read',{extra:to.extra}),f.opts,to,to.extra);
 };
 const direct=build('add',null);
 act(16,direct,base);const trial=build('copy',direct.newFlags);
 const png={before:trial.order,extra:trial.extra,frame:18,folder:'temp',frameName:'copy-18',output:'temp/copy-18.png'};
 a(f.call('frame',png).bytes>0);a(!f.raw('frame',png).ok);
 a(!f.raw('frame',{...png,output:'other/copy-18.png',folder:'other'}).ok);
 a(!f.raw('undo',{command:16,before:base.order,extra:trial.extra}).ok);
 a(!f.raw('undo',{command:2035,before:trial.order,extra:trial.extra}).ok);
 act(16,trial,base);act(2035,base,trial);
 f.call('closeCheck');a.deepEqual(f.calls,[16,'duplicate','replace',16,2035]);
});
test('a donor with keys, disabled expression, matte, custom effect, references or altered provenance cannot reach duplicate',()=>{
 const tr=l=>l.property('ADBE Transform Group').property('ADBE Opacity');
 const reject=[
  l=>{tr(l).expression='value'},l=>{tr(l).numKeys=2},l=>{tr(l).value=50},l=>{tr(l).propertyValueType=17},
  l=>{l.parent={id:5}},l=>{l.isTrackMatte=true},l=>{l.trackMatteLayer={}},l=>{l.property('ADBE Effect Parade').numProperties=1},
  l=>{l.property('ADBE Mask Parade').numProperties=1},l=>{l.property('ADBE Marker').numKeys=1},
  l=>{l.property('ADBE Layer Styles').isModified=true},l=>{l.essentialProperty={numProperties:1}},
  l=>{l.v['ADBE Time Remapping']={numKeys:1,propertyType:1}},l=>{l.selectedProperties=[tr(l)]},
  l=>{l.selected=true},l=>{l.label=3},l=>{l.comment+=' '},l=>{l.source.width=200},l=>{l.source.useProxy=true},
  l=>{l.locked=true},l=>{l.name='changed'},l=>{l.solo=true},l=>{l.timeRemapEnabled=true},l=>{l.shy=true},
  l=>{l.threeDLayer=true},l=>{l.motionBlur=true},l=>{l.blendingMode=4},l=>{l.preserveTransparency=true},
  l=>{l.collapseTransformation=false},l=>{l.stretch=90},l=>{l.property('ADBE Transform Group').property('ADBE Position').value[0]=25}
 ];
 for(const change of reject){
  const f=mock(),base=f.seed();change(f.donor);
  const r=f.raw('construct',{method:'copy',added:base.flags,before:base.order});
  a(!r.ok,String(change));a(!f.calls.length&&f.added()===0);
 }
});

test('named and indexed marker, transforms, time remap and dormant nested properties have identical gates',()=>{
 function indexAs(l,key,value){
  const k=Object.keys(l.v).indexOf(key)+1,base=l.property.bind(l);a(k>0);
  l.property=which=>which===k?value:base(which);
 }
 const dormant=(v)=>({numProperties:1,matchName:'ADBE Audio Group',property:()=>({
  matchName:'audio',numProperties:1,property:()=>({matchName:'levels',propertyType:1,propertyValueType:1,
   numKeys:0,canSetExpression:true,expression:'',expressionEnabled:false,...v})})});
 const alter=[
  l=>{l.v['ADBE Data Group'].numProperties=1;},l=>{l.v['ADBE Layer Sets'].numProperties=1;},
  l=>{l.v['ADBE Data Group'].isModified=true;},l=>{l.v['ADBE Layer Sets'].isModified=true;},
  l=>{l.v['ADBE Source Options Group'].isModified=true;},
  l=>{l.v['ADBE Source Options Group']={...dormant({numKeys:1}),matchName:'ADBE Source Options Group'};},
  l=>indexAs(l,'ADBE Marker',{...l.v['ADBE Marker'],numKeys:1}),
  l=>indexAs(l,'ADBE Marker',{...l.v['ADBE Marker'],expression:'value'}),
  l=>indexAs(l,'ADBE Marker',{...l.v['ADBE Marker'],propertyValueType:1}),
  l=>indexAs(l,'ADBE Marker',{...l.v['ADBE Marker'],matchName:'unknown'}),
  l=>indexAs(l,'ADBE Marker',l.v['ADBE Effect Parade']),
  l=>indexAs(l,'ADBE Effect Parade',{matchName:'ADBE Effect Parade',numProperties:1}),
  l=>indexAs(l,'ADBE Audio Group',dormant({numKeys:1})),
  l=>indexAs(l,'ADBE Audio Group',dormant({expression:'thisComp.layer(1)'})),
  l=>indexAs(l,'ADBE Audio Group',dormant({propertyValueType:17})),
  l=>indexAs(l,'ADBE Audio Group',dormant({})),
  l=>{l.v['ADBE Audio Group']=dormant({numKeys:1});},
  l=>{l.v['ADBE Audio Group']=dormant({expression:'disabled'});},
  l=>{l.v['ADBE Audio Group']=dormant({propertyValueType:18});},
  l=>{l.v['ADBE Audio Group']=dormant({isModified:true});},
  l=>{const t=l.v['ADBE Transform Group'];indexAs(l,'ADBE Transform Group',{...t,property:k=>k==='ADBE Opacity'?{...t.property(k),value:37}:t.property(k)});},
  l=>{l.v['ADBE Time Remapping']={propertyType:1,numKeys:1,matchName:'ADBE Time Remapping'};},
  l=>{l.v['ADBE Marker'].numKeys=4;indexAs(l,'ADBE Marker',{...l.v['ADBE Marker'],numKeys:0});}
 ];
 for(const mutate of alter){
  const f=mock(),base=f.seed();mutate(f.donor);
  const r=f.raw('construct',{method:'copy',added:base.flags,before:base.order});
  a(!r.ok,String(mutate));a.match(r.error,/donor rejected:.+roots \[.*ADBE/);a(!f.calls.length&&f.added()===0);
 }
 const f=mock();
 const clean=f.seed();a(clean.flags.indexed.includes('ADBE Marker'));a(clean.flags.checked>10);
});
test('both methods preserve only owned focus inside the measured undo group and record the native auto-selection',()=>{
 for(const count of [1,29])for(const mode of ['steal','both','none']){
  const f=mock(count),b=f.seed();f.fault(mode);
  let direct;
  for(const method of ['add','copy']){
   const v=f.call('construct',{method,before:b.order,added:direct?.newFlags});
   const result=core.phases(v);a(result.detail.preservePick>0);a.deepEqual(v.state.selected,b.selected);
   a.deepEqual(result.pick.observed.picked,mode==='none'?[]:mode==='both'?[v.state.extra,...b.selected.picked]:[v.state.extra]);
   a.deepEqual(result.pick.restored,b.selected);a(!f.paused());
   a.throws(()=>core.phases({...v,pick:{...v.pick,observed:{...v.pick.observed,picked:[999]}}}));
   f.call('undo',{command:16,before:v.state.order,extra:v.state.extra});
   core.checkState(f.call('read',{extra:null}),f.opts,b,null);direct=v.state;
  }
 }
});
test('foreign layers, properties or viewer during construction and any post-Undo drift are never silently reselected',()=>{
 for(const mode of ['foreign','properties','viewer']){
  const f=mock(),b=f.seed();f.fault(mode);
  const r=f.raw('construct',{method:'add',before:b.order});
  a(!r.ok);a.match(r.error,/foreign selection|unexpected focus/);a.equal(f.c.numLayers,2);a(!f.paused());
 }
 const f=mock(),b=f.seed(),v=f.call('construct',{method:'add',before:b.order});
 f.call('undo',{command:16,before:v.state.order,extra:v.state.extra});f.left.selected=false;
 a(!f.raw('read',{extra:null}).ok);a(!f.left.selected);a.deepEqual(f.calls,[16]);
});
test('the two timed solid colors get explicit ranges even if default duration and layer insertion differ',()=>{
 const f=mock();f.fault('parked');const b=f.seed();
 const target=f.p.itemByID(f.opts.shell.target);
 a.deepEqual(target.items.map(l=>[l.startTime,l.inPoint,l.outPoint,l.enabled]),[[0,.6,1.2,true],[0,0,.6,true]]);
 target.layer(1).outPoint=1.1;
 const z=f.raw('construct',{method:'copy',added:b.flags,before:b.order});
 a(!z.ok);a.match(z.error,/color layer 0 expected.* actual/);a(!f.calls.length);
});
test('NO_VALUE media replacement must be explicitly readable, unset and unlinked',()=>{
 const f=mock(1,'alternate'),base=f.seed();a(base.flags.options.includes('no media replacement'));
 const orig=f.donor.v['ADBE Source Options Group'].property(1);
 for(const change of [{numKeys:1},{canSetAlternateSource:true},{essentialPropertySource:{id:78}},{alternateSource:{id:32}},
  {matchName:'new slot'},{canSetAlternateSource:undefined},{alternateSource:undefined},{essentialPropertySource:undefined}]){
  const old={...orig};Object.assign(orig,change);
  const r=f.raw('construct',{method:'copy',before:base.order,added:base.flags});
  a(!r.ok,JSON.stringify(change));a(!f.calls.length&&!f.added());Object.assign(orig,old);
 }
 const x=f.call('construct',{method:'copy',before:base.order,added:base.flags});
 a.deepEqual(x.state.newFlags,base.flags);
});
test('a modified source default needs a fresh identical generated control, with no keys or references',()=>{
 const valid=mock(1,true),base=valid.seed();
 a(base.flags.options.includes('modified=true'));a.equal(valid.donor.source.usedIn.length,1);
 const add=valid.call('construct',{method:'add',before:base.order});
 valid.call('undo',{extra:add.state.extra,before:add.state.order,command:16});
 const copy=valid.call('construct',{method:'copy',added:add.state.newFlags,before:base.order});
 a.deepEqual(copy.state.newFlags,add.state.newFlags);
 for(const changes of [{value:3},{isModified:false},{numKeys:1},{propertyValueType:17},{expression:'value'}]){
  const f=mock(1,true),items=f.p.numItems;
  Object.assign(f.donor.v['ADBE Source Options Group'].property(1),changes);
  const ack=f.raw('seed');a(!ack.ok,JSON.stringify(changes));a.equal(f.p.numItems,items);
  a.equal(f.donor.source.usedIn.length,1);a(!f.calls.length);
 }
});
test('unknown frame, viewer, trial path, ownership, profile or configuration blocks the operation before any mutation',()=>{
 const f=mock(),base=f.seed(),req={method:'copy',added:base.flags,before:base.order};
 for(const patch of [{epoch:'changed'},{content:'f00dcafe'},{profile:'other'},{session:'s2'},{trial:'another.aep'},{kind:'fx'},
   {owner:{...f.opts.owner,id:f.left.id}},{count:29},{added:{}},{before:[]}]){
  a(!f.raw('construct',{...req,...patch}).ok,JSON.stringify(patch));
 }
 f.enabled.active=false;a(!f.raw('construct',req).ok);f.enabled.active=true;
 f.c.time+=1/30;a(!f.raw('construct',req).ok);f.c.time=.6;
 f.left.parent=f.donor;a(!f.raw('construct',req).ok);
 a(!f.added()&&!f.calls.length);
});
test('alias or replaceSource fault never removes or edits the original layer',()=>{
 for(const mode of ['alias','replace']){
  const f=mock(),old=f.donor.comment,base=f.seed();f.fault(mode);
  const r=f.raw('construct',{method:'copy',added:base.flags,before:base.order});
  a(!r.ok);a.equal(f.c.numLayers,2);a.equal(old,f.donor.comment);a(!f.paused());
  core.checkState(f.call('read'),f.opts,base,null);
 }
});
test('receipt image check rejects stale or aliased frames and unconfirmed readback',()=>{
 const samples={};for(const key of ['base-18','add-13','add-18','add-repeat','revert-18','copy-13','copy-18','copy-repeat','undo-18','redo-13','redo-18']){
  const [type,id]=key.split('-');const f=id==='13'?13:18;
  samples[key]={f,bytes:2048,dim:[640,360,8,4],pixels:(['base','undo','revert'].includes(type)?'a':f===13?'b':'c').repeat(64)};
 }
 a.equal(core.matrix(samples).visible18,'c'.repeat(64));
 for(const key of Object.keys(samples)){
  const stale=structuredClone(samples);stale[key].pixels='d'.repeat(64);a.throws(()=>core.matrix(stale),key);
 }
 a.equal(core.parse(['ae501','rgcp01','run','pilot']).count,1);
 a.equal(core.parse(['ae501','rgcp02','run','loaded']).count,29);
 for(const v of [['ae501','rgcp01','run'],['ae503','rgcp03','run','pilot'],['ae501','rgcp04','undo'],['ae501','rgcp01','run','manual']])a.throws(()=>core.parse(v));
});
test('in-memory coordinator checks chronology, rollbacks, cancellation and unknown receipts with no live host',async()=>{
 const path=require('node:path').posix,fs=require('node:fs'),png=require('../Dove/js/png.js');
 const original=require('./legacy-plan.cjs'),{steps,chronology}=require('./studio-rig-copy-review.cjs');
 const fixture='mock-disposable/'+Date.now(),trial='temp/rig.aep',root='proof';
 // No project, marker or picture is read from or written to disk in this test.
 // Native transport is deliberately absent and attempts to import it fail.
 const src=require.resolve('./studio-rig-copy.cjs'),code=fs.readFileSync(src,'utf8');
 const baseline=code.match(/const baseline='([a-f0-9]{64})';/)[1];
 const compiled=vm.compileFunction(code,['require','module','__filename','setTimeout','console']);
 const rest={connected:true,pending:[],session:'s',rust:{alive:true,abi:10001,content:'abc12345',sha:'7'.repeat(64),pending:0}};
 const picture=(rgb)=>{
  const a=Buffer.alloc(640*360*3);a.fill(Buffer.from(rgb));return png.encode(640,360,'rgb',a);
 };
 const images=[picture([12,31,89]),picture([40,65,95]),picture([86,43,28])];
 for(const [size,failure]of [[1,''],[29,''],[1,'cancel'],[1,'refuse'],[1,'lost']]){
  const f=mock(size),label='rgcpmock',token=f.opts,records=new Map(),data=new Map(),sent=[],cert={hold:null};
  let active=false,locked=false,epoch='e0',closed=0,visited=0;
  const cfg={output:'temp',fixture,content:token.content,installed:{'wasm/engine.wasm':rest.rust.sha}};
  const loc={owner:'temp',trial,local:'temp',proof:root,lock:'lock',cancel:'cancel'};
  const job=token.owner,base=()=>({id:2,file:fixture,available:true,disabled:false,rendering:false,
   session:'s',epoch,content:cfg.content,bpc:8,workingSpace:'None',linear:false,dirty:false});
  const mem={existsSync:k=>records.has(k)||data.has(k),readdirSync:()=>[],statSync:k=>({size:data.get(k)?.length}),
   readFileSync(k){
    if(data.has(k))return data.get(k);
    if(records.has(k))return Buffer.from(JSON.stringify(records.get(k)));
    if([src,require.resolve('./studio-rig-copy-host.cjs'),require.resolve('./legacy-chart-host.cjs'),require.resolve('./studio-rig-read.cjs')].includes(k))
     return fs.readFileSync(k);
    throw Error('unknown simulated read '+k);
   }};
  const marker=Buffer.from('self-contained fixture identity');
  data.set(fixture,marker);
  const plan={...original,path,fs:mem,child:(d,k)=>path.join(d,k),write(k,v){a(!records.has(k));records.set(k,structuredClone(v));},
   sha:b=>b===marker?baseline:original.sha(b)};
  const fakeReceipt={history:()=>[],state:()=>cert,async send(name,t,invoke){
   a(!cert.hold);cert.hold=name;sent.push(name);const out=await invoke();
   a(!out.unknown);cert.hold=null;a(out.ok,name+' '+out.error);return out;
  }};
  const stub=(id)=>{
   if(id==='./legacy-plan.cjs')return plan;
   if(id==='./legacy-proof.cjs')return {journal:()=>fakeReceipt,now:()=>new Date().toISOString(),lock:()=>{a(!locked);locked=true;return ()=>locked=false;}};
   if(id==='./legacy-keyframes-run.cjs')return {close:(a,b)=>a===b,mainFixture:async()=>({...base(),sha:baseline,main:fixture,count:47,time:1.1})};
   if(id==='./studio-assets.cjs')return {regular(){},config:()=>cfg};
   if(id==='./studio-rig-read.cjs')return {...require(id),makeArgs:()=>loc};
   if(['./legacy-run.cjs','./legacy-chart-host.cjs','./studio-rig-copy-host.cjs','./studio-rig-latency.cjs','node:crypto','../Dove/js/png.js'].includes(id))return require(id);
   throw Error('unexpected transport or import '+id);
  };
  stub.resolve=require.resolve;
  const m={exports:{}};compiled(stub,m,src,f=>f(),{log(){}});
  const h={cfg,until:async()=>{},js:async script=>{
   if(script.includes('function panelInfo'))return rest;
   if(script.includes('window.dispatchEvent'))return true;
   if(script==='DoveStudioState()')return {scope:'full'};
   if(script.endsWith('("recoveryState",{})'))return {ok:true,data:{schema:33,session:'s',counts:{}}};
   if(script.includes('})("prepare",'))return {ok:true,data:{data:{job:{directLight:true,id:job.uid}}}};
   if(script.includes('})("build",')){
    f.c.items.unshift(f.donor);return {ok:true,data:{targetId:f.donor.id,instanceUid:job.uid,compId:f.c.id,preset:'flash',sig:job.sig}};
   }
   throw Error('unrecognized mock JS');
  },host:async script=>{
   const tail=script.slice(script.lastIndexOf('})(')+3,-1),q=JSON.parse(tail.split(',function eligible(')[0]),answer=data=>JSON.stringify({ok:true,data});
   if(q.op==='status'&&!active)return answer(base());
   if(q.op==='create'){
    a(!active);active=true;
    const plate=f.left.source;
    f.c.comment=q.tag+' shot rig';plate.comment=q.tag+' A rig';plate.layer(1).comment=q.tag+' slate';
    f.left.comment=q.tag+' left rig';f.c.items.shift();
    data.set(trial,Buffer.from('isolated trial'));return answer({sets:[token.ids],doc:f.raw('status').data});
   }
   a(active);
   if(q.op==='restore'){closed++;active=false;epoch='e1';return answer(base());}
   if(q.op==='construct'&&q.method==='copy'){
    visited++;if(failure==='refuse')f.fault('replace');
   }
   const result=f.raw(q.op,{...q,owner:q.owner});
   if(q.op==='frame'&&result.ok)data.set(q.output,images[q.extra?(q.frame===18?2:1):0]);
   if(failure==='lost'&&q.op==='undo')throw Error('synthetic unknown command');
   if(failure==='cancel'&&q.op==='seed')data.set('cancel',Buffer.from('CANCEL'));
   return JSON.stringify(result);
  }};
  const action=()=>m.exports.run(h,m.exports.parse(['ae501',label,'run',size===1?'pilot':'loaded']));
  if(failure)await a.rejects(action);
  else{
   const s=await action();a.deepEqual(sent,steps(size));a.equal(s.samples['copy-18'].pixels,s.samples['add-18'].pixels);
   const events=Object.fromEntries(s.events.map(e=>[e.name,records.get(root+'/'+e.k+'.json').reply.data]));
   const z=chronology(s,events,records.get(root+'/created.json'),records.get(root+'/owner.json'));a.equal(z.history.length,3);
   const altered=structuredClone(s);altered.samples['copy-repeat'].pixels='f'.repeat(64);a.throws(()=>chronology(altered,events,records.get(root+'/created.json'),records.get(root+'/owner.json')));
  }
  a(!locked);a.equal(closed,failure==='lost'?0:1);
  if(failure==='lost'){a.equal(cert.hold,'baseline-undo');a(active);a.equal(sent.at(-1),'baseline-undo');a.equal(visited,0);}
  else{a(!active&&!cert.hold);a.equal(visited,failure==='cancel'?0:1);}
 }
});

