'use strict';
// Fully offline. No CLI operation below imports native-lib or sends real events.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const G=require('./audio-audit-gesture.cjs');
const {space,checkedProduct}=require('./audio-audit-gesture-v8-cases.cjs');
const V8=require('./audio-audit-gesture-v8.cjs');
const A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),H=require('../Dove/js/audio-hints');
const dir=process.env.DOVE_GESTURE_AUDIT;
const copy=x=>JSON.parse(JSON.stringify(x));
const ui=fs.readFileSync(path.resolve(__dirname,'../Dove/js/audio-ui.js'),'utf8');
test('single-use command names, read-only recovery and explicit playback permission',()=>{
 for(const op of G.playback){
  assert.throws(()=>G.args(['ae501',op,'half','dir']));assert.throws(()=>G.args(['ae501',op,'half','dir','--sound']));
  assert.equal(G.args(['ae501',op,'half','dir','--play']).op,op);
 }
 for(const row of [['ae502','create','half','dir'],['ae501','create','../','dir'],['ae501','retire','half','dir','create'],
  ['ae501','restore','half','dir','--play'],['ae501','recover','half','dir','bad'],['ae501','play','exact','dir']])assert.throws(()=>G.args(row));
 const l={pending:()=>[],exists:()=>false,read:k=>{assert.equal(k,'create');}};
 G.allowed('create',l);G.allowed('restore',l);
 assert.throws(()=>G.allowed('create',{...l,pending:()=>['create']}));
 assert.throws(()=>G.allowed('show',{...l,exists:()=>true}));
 for(const t of ['setup','manual','listen']){
  const before={id:'bPlus'},events={keys:[{kind:'click',id:'bPlus',trusted:true,value:''}],journal:{prior:2,now:2,matched:true,overlap:2,appended:0,watched:[]}};
  G.validateInputs(before,events);
  if(t==='manual')events.keys[0].trusted=false;
  if(t==='setup')events.journal.matched=false;
  if(t==='listen')events.journal.watched.push(['audioRender']);
  assert.throws(()=>G.validateInputs(before,events));
 }
 assert(!require.cache[require.resolve('./native-lib.cjs')]);
});
function prepare(s){
 const settings={beat:true,beatOffset:null,framesAuto:true,frames:20,audioSource:'mix',scope:'full'};
 const nodes={},journal=[{action:'audioRender',t:'06:01:02',ms:450,code:'ok'}],events=[],plays=[];
 const x=s.spec,fd=x.fd;
 const document={activeElement:null,getElementById:id=>nodes[id],createElement:element};
 function element(tag){
  const listeners={},attrs={};let text='';
  return {tagName:tag,disabled:false,hidden:false,style:{},value:'',id:null,children:[],clientWidth:325,
   isConnected:true,parentElement:null,scrollTop:0,scrollLeft:0,get options(){return this.children;},
   get textContent(){return text;},set textContent(v){text=String(v);this.children=[];},
   setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];},getAttribute(k){return attrs[k];},
   appendChild(v){if(v.id)nodes[v.id]=v;this.children.push(v);v.parentElement=this;return v;},
   getClientRects(){return this.hidden?[]:[1];},scrollIntoView(){},focus(){document.activeElement=this;},
   addEventListener(k,cb,cap=false){(listeners[k]??=[])[cap?'unshift':'push'](cb);},
   removeEventListener(k,cb){listeners[k]=listeners[k].filter(c=>c!==cb);},
   event(type,key){
    const event={keyCode:key==='Escape'?27:null,key,type,target:this,currentTarget:this,isTrusted:true,stopPropagation(){},preventDefault(){}};
    events.push([type,this.id]);for(const fn of listeners[type]||[])fn.call(this,event);
    if(type==='keydown'&&this.parentElement)this.parentElement.event(type,key);
   }
  };
 }
 for(const id of ['beatBox','beatOffset','beatWave','beatSummary','bMinus','bPlus','beatAuto','beatSwitch','audioReload','audioSource','audioAnalyze','frames','framesRow','framesHint']){
  const e=element('div');e.id=id;nodes[id]=e;
 }
 nodes.audioSource.value='mix';nodes.beatOffset.value='0';nodes.frames.value='自动';
 for(const id of ['bMinus','bPlus','beatAuto']){
  nodes[id].addEventListener('click',()=>{
   settings.beatOffset=id==='beatAuto'?null:(settings.beatOffset||0)+(id==='bMinus'?-1:1);
   nodes.beatOffset.value=String(settings.beatOffset||0);
  });
 }
 const state={session:'s',projectKey:'qa',compId:888,frame:x.pointer,frameCount:x.total,frameDuration:fd,origin:0,beat:true,audioSource:'mix',scope:'full',
  busy:false,uncertain:false,editing:false,locked:false};
 let pool=null;
 class Context{
  constructor(){this.state='running';this.destination={};}
  createBuffer(n,length,rate){
   const pcm=Array.from({length:n},()=>new Float32Array(length));
   return {duration:length/rate,rate,pcm,getChannelData:i=>pcm[i]};
  }
  createBufferSource(){
   return {connect(){},disconnect(){},stop(){},start(t,a,d){
    const local=Math.round(48000*a),length=Math.round(48000*d),b=Buffer.alloc(length*4);
    for(let k=0;k<length;k++)for(let j=0;j<2;j++)b.writeInt16LE(Math.round(32768*this.buffer.pcm[j][k+local]),4*k+2*j);
    plays.push({local,length,hash:require('node:crypto').createHash('sha256').update(b).digest('hex')});
   }};
  }
 }
 const w={AudioContext:Context,setTimeout:f=>f(),document,DoveStudioState:()=>state,DoveTimingPlan:T,
  DoveRust:{details:()=>({content:s.content,alive:true})},DovePanelInfo:()=>({page:'library',connected:true,progress:null}),
  DoveTransport:{root:()=>'/virtual',journal:()=>journal.slice()},
  localStorage:{getItem:()=>JSON.stringify(settings)},getComputedStyle:()=>({visibility:'visible'}),
  cep_node:{require:n=>n==='os'?{tmpdir:()=>'/unwritten'}:{inspectHints:o=>pool=H.inspect(o.features,o.context)}}};
 w.window=w;const env=vm.createContext(w),run=code=>copy(vm.runInContext(code,env));
 vm.runInContext(ui,env);
 const raw=fs.readFileSync(s.wav.replace(/\.wav$/,'-crop.wav'));
 const ctx={cut:x.pointer*fd,frameDuration:fd,trimmedStart:true,trimmedEnd:true,firstFrame:0,lastFrame:x.total};
 const info={sourceId:'mix',signature:'f0000000',context:ctx,frameCount:x.total,windowStart:x.first*fd,windowEnd:x.end*fd};
 const f=T.forWindow(T.alignMix(A.analyze(raw,{timeOrigin:info.windowStart,frameDuration:fd}),info),ctx,info);
 const file=fs.openSync(s.wav.replace(/\.wav$/,'-crop.wav'),'r');let audition;
 try{audition=A.excerpt(file,fs.fstatSync(file).size,f.timeOrigin,ctx.cut);}finally{fs.closeSync(file);}
 const timing=A.plan(ctx,f.candidates,{lengthMode:'manual',frames:12,rule:'nearest'});
 const scope=w.DoveAudioUI.snapshot({compId:888,projectKey:'qa'},'mix');w.DoveAudioUI.render({scope,info,features:f,timing,audition});
 const snap=()=>run(G.panel),wait=()=>pool;
 return {run,snap,wait,nodes,plays,settings,journal};
}
for(const key of ['half','exact','weak','v8-grid','v8-origin','v8-exact'])test('actual UI controls, sample blocks and locks in a simulated device: '+key,async()=>{
 assert(dir,'set DOVE_GESTURE_AUDIT to the existing audio-audit directory');
 const home=space(dir);checkedProduct(path.resolve(__dirname,'../Dove'),home.verify);
 const later=key.startsWith('v8-');
 const s=later?V8.fixture(dir,key.slice(3),'ecb82ae2'):G.fixture(dir,key,'face1234'),x=s.spec;
 const model=prepare(s),{run,snap,wait,nodes,plays}=model;
 if(!later&&s.key==='exact'){nodes.audioPick.value='strongest';nodes.audioPick.event('change');}
 const first=snap();G.scope(s,first);
 assert(G.measure(s,first).matched);
 if(later){
  assert(V8.strict(s,first).matched);
  const other=copy(first);other.picker.options[2][0]=String(Number(other.picker.options[2][0])+1);
  assert(!V8.strict(s,other).matched);
  if(s.which==='origin'){
   const old=JSON.parse(fs.readFileSync(path.join(dir,'verify-3cba135b/gesture/live/ae501/bca35d06/weak.analyze.receipt.json'),'utf8'));
   const p=V8.strict(s,old.panel);
   assert.deepEqual(p.differences,[[1,0],[1,0],[1,1],[1,0]]);assert.equal(p.matched,false);
  }
  if(s.which==='exact')assert(first.stamp.includes('量化 0.00 ms'));
  const host=require('./audio-audit-live.cjs').fragment(s);
  for(const src of [host.read,host.create,host.restore({id:888,layer:777,source:20})]){
   assert.doesNotThrow(()=>new vm.Script('(function(){'+src+'})'));
  }
 }
 const base={saved:{...first.saved,beat:false}},proofs=lifecycle(s,first);
 for(const stage of [...G.controls,...G.playback,'nearest']){
  const panel=snap(),action=G.decide(stage,s,panel,base),intent={action,panel,host:{win:5}};
  const token='fixed'+stage;assert.equal(run(G.begin(token,action)),true);
  const e=nodes[action.id];let interim=null;
  if(action.mode){
   for(const v of action.mode==='hint'?['hints']:action.values){
    e.value=v;e.event('change');if(action.mode==='hint')await wait();
   }
  }else{
   e.focus();e.event('click');
   if(action.finish){interim=snap();if(action.finish==='Escape')e.event('keydown','Escape');else nodes.audioLock.event('click');}
  }
  const proof=run(G.finish(token)),result={panel:snap(),host:{win:5},interim,events:proof};
  const r=G.validateControl(stage,s,base,intent,result);
  if(stage==='minus'||stage==='center'||stage==='plus')assert.equal(r.target,x.selected+['minus','center','plus'].indexOf(stage)-1);
  if(stage==='reset')assert.equal(plays.length,0);
  if(G.playback.includes(stage)){
   const a=plays.at(-1),i=G.playback.indexOf(stage);
   const b=i<3?x.targets[1].starts[i]:x.choices.find(item=>item.frame===x.alternate).preview;
   assert.deepEqual(a,{local:b.local,length:b.length,hash:b.sha256});
   assert.equal(r.audibility,'unobserved');
  }else if(stage!=='nearest')assert.equal(plays.length,0);
  proofs.next(stage,intent,result);
  const corrupt=copy(result);corrupt.panel.cue.candidate=999;
  assert.throws(()=>G.validateControl(stage,s,base,intent,corrupt));
 }
 proofs.done(snap());assert.equal(plays.length,5);
 assert(!require.cache[require.resolve('./native-lib.cjs')]);
});
function lifecycle(s,first){
 const x=s.spec,lookup={},keys=(stage,type)=>stage+'-'+(type||'receipt');
 const L={
  exists:(stage,type)=>!!lookup[keys(stage,type)],
  pending:()=>G.order.filter(k=>L.exists(k,'intent')&&!L.exists(k)),
  read:(stage,type)=>{const row=lookup[keys(stage,type)];assert(row);return row;}
 };
 const v0={content:s.content,base:2,baseTime:2.0333,baseHash:'untouched',id:null,active:2,activeFrame:61,queue:[],temporary:[],items:85};
 const v={...v0,id:888,layer:17,source:777,fd:x.fd,duration:x.fd*x.total,frame:x.pointer,
  active:888,activeFrame:x.pointer,items:87,win:{available:true,first:x.first,end:x.end,frameCount:x.total,source:'mix',selectedLayers:0}};
 const clean=copy(first);
 clean.beat=clean.saved.beat=clean.picker.beat=false;clean.cue=clean.picker.cue=null;clean.journal=[];
 const home=copy(clean);home.comp=home.picker.comp=2;home.frame=home.picker.frame=61;
 function put(stage,intent,row){
  G.allowed(stage,L);G.priorState(stage,s,L,intent);
  lookup[keys(stage,'intent')]=copy(intent);assert.deepEqual(L.pending(),[stage]);
  assert.throws(()=>G.allowed(stage,L));
  row.measurement=G.validate(s,L,stage,intent,row);lookup[keys(stage)]=copy(row);assert.deepEqual(L.pending(),[]);
 }
 put('create',{panel:home,host:v0},{panel:clean,host:v});
 const measured=copy(first);measured.journal.unshift({action:'audioInspect',code:'ok'});
 put('analyze',{panel:clean,host:v},{panel:measured,host:v,temp:{observed:['id'],warnings:[],remaining:[]}});
 return {next(stage,intent,result){put(stage,{...intent,host:v},{...result,host:v});},
  done(last){
   put('restore',{panel:last,host:v},{panel:home,host:{...v,active:2,activeFrame:61}});
   assert.equal(G.finalReview(s,L).restored,true);
   const reset=L.read('reset');
   reset.host.win.signature='replaced';assert.throws(()=>G.finalReview(s,L));delete reset.host.win.signature;
   reset.host.queue.push('new');assert.throws(()=>G.finalReview(s,L));reset.host.queue=[];
   const manual=L.read('manual');manual.panel.cue.candidate=0;assert.throws(()=>G.finalReview(s,L));
  }};
}
