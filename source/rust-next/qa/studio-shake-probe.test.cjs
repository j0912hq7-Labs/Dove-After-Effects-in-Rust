'use strict';
const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const f=require('./studio-shake-fixture.cjs'),m=require('./studio-shake-measure.cjs'),n=require('./studio-shake-native.cjs');
const {rootSignature}=require('./studio-ledger.cjs'),{currentBuild,sources,extract,host,panel,trial,replay}=require('./studio-shake-time.cjs');
const {files}=sources(),ex=extract(files),S=f.S;
const fakeRoot=path.resolve(os.tmpdir(),'studio-shake-reading-fixtures','ae501');
const cfg={run:'ae501',content:'10817aaa',fixture:path.join(fakeRoot,'fixture.aep'),proof:path.join(fakeRoot,'pending'),output:fakeRoot,extension:path.join(fakeRoot,'DoveRustLab_ae501')};
function recipe(group='switches',key=null,other=cfg){
 const opt=f.args(['ae501','run','isotest',group]),card=opt.cards.find(x=>!key||key===x.key),home=f.paths(other,opt,false);
 return {opt,card,home,code:f.fixture(other,opt,card,home)};
}
function fake(key,params={},group='switches',other=cfg){
 const {opt,card,home,code}=recipe(group,key,other);
 const peak=card.beat?155:153;
 const p={...S.defaults(),flash:55,bloom:30,shakeOn:card.shake?1:0,...params};
 const meta={uid:'Dove_m_test',engine:'live',build:currentBuild,assets:{output:102},anchor:153/30,cut:153/30,window:[(peak-6)/30,(peak+5)/30],
  peak:card.beat?peak/30:null,params:p,preset:'flash',timing:card.beat?{synced:true,candidateFrame:155,offsetFrames:0}:null};
 const emitted=S.active(p)?host(ex,{...meta,width:640,height:360,fps:30},p).expressions:{};
 class CompItem{}
 const props={};
 for(const [key,src]of Object.entries(emitted)){
  const kernel=new vm.Script(src),context=vm.createContext({time:0});
  props[key]={expression:src,expressionEnabled:true,expressionError:'',valueAtTime(time,pre){a.equal(pre,false);context.time=time;return kernel.runInContext(context);}};
 }
 const layers=[{id:1,name:code.name+'_A',source:new CompItem()},{id:2,name:code.name+'_B',source:new CompItem()},
 {id:3,name:'lead',hasAudio:true,locked:true,audioEnabled:true},{id:4,name:'guide',hasAudio:true,locked:true,audioEnabled:true},
 {id:36,enabled:true,live:true}];
 const comp=Object.assign(new CompItem(),{id:101,width:640,height:360,duration:21,time:153/30,frameDuration:1/30,numLayers:5,name:code.name,comment:code.mark,layer:i=>layers[i-1]});
 const effects=[{name:'Dove 抖动补边',enabled:false},{name:'Dove 抖动',matchName:'ADBE Geometry2',enabled:S.active(p),property:k=>props[k]},
  {name:'Dove 抖动透视',enabled:!!props['ADBE Corner Pin-0001'],property:k=>props[k]}];
 const out=Object.assign(new CompItem(),{id:102,width:640,height:360,frameDuration:1/30,numLayers:1,layer:()=>({id:900,name:'Dove · 后期',enabled:true,property:()=>({numProperties:effects.length,property:i=>effects[i-1]})})});
 const context={CompItem,app:{version:'27.0x78'},p:{activeItem:comp,item:()=>comp,itemByID:()=>out,numItems:1,bitsPerChannel:8,workingSpace:'',renderQueue:{numItems:0,rendering:false}},
  c:{id:2,numLayers:47,time:2,layer:i=>({id:i}),resolutionFactor:[1,1]},g:{DoveBuild:currentBuild,DoveContent:other.content,DoveBridge:{isBridge:l=>!!l.live,metadata:()=>meta},DoveRustHost:{epoch:()=>'gen'},DoveCuts:{isShot:l=>!!l.source}},i:0,l:null};
 const read=()=>JSON.parse(JSON.stringify(vm.runInNewContext('(function(){'+code.read+'})()',context)));
 return {read,meta,p,props,effects,context,code,card,home,opt};
}
test('load order and seconds from live.info',()=>{
 const html=files['index.html'];
 const order=['js/curve-model.js','js/shake-math.js','js/peak-time.js','js/panel.js'].map(s=>html.indexOf(s));
 a(order[0]>=0&&order.every((x,i)=>i===0||x>order[i-1]));
 a.match(files['jsx/live.jsx'],/shakePeak\s*[:=]\s*visualPeak\(m\)/);
 a.match(files['jsx/host.jsx'],/out\.shakePeak\s*=\s*li\.shakePeak/);
});
for(const [key,engine,extra,p]of [
 ['pre-beat bridge','bridge',{timing:null,peak:null},{}],
 ['older engine no marker','bridge',{timing:undefined,peak:undefined},{}],
 ['unsynced bridge ignores optional marker','bridge',{timing:{synced:false}},{}],
 ['synced bridge','bridge',{},{}],
 ['explicit times synced bridge','bridge',{},{shakeEnv:'0:0,0.25:42,1:0',shakeRx:5,shakeRy:3,shakeRz:-5}],
 ['legacy live no fallback','live',{peak:null,shakePeak:null,build:'legacy',timing:null},{shakeEnv:'0:0,0.2:59,1:0'}],
 ['legacy live explicit peak','live',{build:'legacy',timing:null},{shakeEnv:'0:0,0.2:59,1:0'}],
 ['current live authoritative anchor','live',{build:currentBuild,peak:null,timing:null,shakePeak:5.115,anchor:5.115},{shakeEnv:'0:0,0.2:59,1:0'}],
 ['current live delayed beat','live',{build:currentBuild,peak:5.2,shakePeak:5.2,timing:{synced:true,offsetFrames:1}},{shakeFreq:6,shakeSeed:317}],
 ['non-interior maximum host fallback','live',{build:currentBuild,shakePeak:replay.peak},{shakeEnv:'0:99,0.6:14,1:0'}],
 ['invalid edge beat fallback','bridge',{peak:replay.window[1]},{}],
 ['short high cadence','bridge',{window:[33/120,38/120],cut:35/120,peak:36/120,fps:120},{shakeX:-13,shakeRy:7}],
 ['NTSC crop start','live',{window:[0,11*1001/24000],cut:5*1001/24000,peak:6*1001/24000,fps:24000/1001},{shakeRz:8,shakeX:4,shakeY:-1}]
]){
 test('panel ↔ '+key,()=>{
  const b={...replay,...extra,engine},v=trial(ex,b,p);
  a(v.identical);a(v.expressionDelta<1e-5);a.equal(v.ballDelta,0);
 });
}
test('older page without peak helper stays editable and preserves authored text',()=>{
 const b={...replay,engine:'live'},params=S.defaults(),before=JSON.stringify(params);
 const c=panel(ex,b,params,true);a.equal(c.window.label,'切点');a.equal(Math.round(c.scene.peakT*30),153);a.equal(JSON.stringify(params),before);
});
for(const key of f.plans.switches){
 test('four-way fixture '+key+' exercises original JSX writer and real property reader through a local evaluator',()=>{
  const q=fake(key),state=q.read(),c={rootSignature:rootSignature(state),epoch:state.epoch,bpc:8,space:''};
  m.check(state,c,q.code);const row=m.verify(state,q.card,{initial:true});
  a.equal(row.active,q.card.shake);a.equal(row.expected,q.card.beat?155:153);
  a(!q.card.shake||row.delta===0&&row.strongest===row.expected);
  a(q.code.create('gen',2,null).includes(q.code.mark));a(!q.code.create('gen',2,null).includes('__DoveAudioQA'));
 });
}
test('all 6 axes through 7 effect properties for 27 frame and half-frame samples',()=>{
 const q=fake('s1b1',{shakeX:6,shakeZ:5,shakeRx:-3,shakeRy:5,shakeRz:3,shakeEnv:'0:0,0.24:40,1:0'});
 const s=q.read();a.equal(s.live[0].measurement.expressions.length,7);
 a.equal(m.verify(s,q.card).delta,0);
});
test('reject stale epoch, dirty queue, wrong active, duplicates, aliases and stale measurements',()=>{
 const q=fake('s1b1'),s=q.read(),c={rootSignature:rootSignature(s),epoch:s.epoch,bpc:8,space:''};
 for(const change of [{epoch:'abc'},{active:2},{source:[]},{frame:155},{activeComment:'unowned'},{queue:[[70,true]]}]){
  a.throws(()=>m.check({...s,...change},c,q.code));
 }
 for(const alter of [t=>delete t.measurement.params.shakeOn,t=>t.measurement.params.shakeOn=0,t=>t.peakFrame=153,
  t=>t.measurement.values[10].values[0][0]+=1,t=>t.measurement.expressions[1]='throw Error("not trusted")',t=>t.measurement.tile=true,
  t=>t.measurement.values.shift(),t=>t.measurement.position=false,t=>t.timing.synced=false,t=>t.window[0]-=.04]){
  const r=structuredClone(s);alter(r.live[0]);a.throws(()=>m.verify(r,q.card));
 }
});
test('reader catches AE expression errors, disabled and missing properties',()=>{
 const q=fake('s1b0'),p=q.props['ADBE Geometry2-0002'];p.expressionError='host error';a.throws(q.read,/invalid shake expression/);
 p.expressionError='';p.expressionEnabled=false;a.throws(q.read,/invalid shake expression/);
 delete q.props['ADBE Geometry2-0002'];a.throws(q.read,/invalid shake expression/);
});
test('history scoped to undo fixture, file paths only for own axes branch',()=>{
 const u=fake('s1b0',{},'undo'),s=u.read(),file=path.join(u.home.folder,'axis-full.png');
 a.throws(()=>u.code.local(s,'png',file,153));a.throws(()=>u.code.local(s,'remove'));a.throws(()=>u.code.local({...s,active:2},'redo'));
 for(const op of ['undo','redo']){
  const code=u.code.local(s,op);a.equal((code.match(/app\.executeCommand\(/g)||[]).length,1);a(code.includes(op==='undo'?'Command(16)':'Command(2035)'));
  new vm.Script('(function(){'+code+'})()');
 }
 const ax=fake('s1b0',{},'axes'),v=ax.read();a.throws(()=>ax.code.local(v,'png',path.join(ax.home.folder,'..','axis-full.png'),153));
 a.throws(()=>ax.code.local(v,'png',file,154));a.throws(()=>ax.code.local(v,'undo'));
 const code=ax.code.local(v,'png',file,153);a.equal((code.match(/saveFrameToPng/g)||[]).length,1);a(!code.includes('executeCommand'));new vm.Script('(function(){'+code+'})()');
});
test('journal rollover and failed update cannot masquerade as one successful gesture',()=>{
 const prev=[{t:'old'},{t:'keep'}];a.equal(n.updates(prev,[prev[1],{action:'update',code:'ok'}]),1);
 a.equal(n.updates(prev,[...prev,{action:'status'}]),0);a.throws(()=>n.updates(prev,[{action:'update'}]));
 a.throws(()=>n.updates(prev,[...prev,{action:'update',code:'error'}]));
});
test('constrained launcher and file guards',()=>{
 for(const bad of [['ae502','run','isotest','axes'],['ae501','run','../outside','axes'],['ae501','run','isotest','not-a-test'],['ae501','rerun','isotest','undo']])a.throws(()=>f.args(bad));
 const r=recipe('switches','s0b0');a.throws(()=>r.code.create('gen',15,'mismatch'));
 a.throws(()=>f.paths({...cfg,proof:'../proof'},r.opt));a.throws(()=>f.paths({...cfg,fixture:'not-our-project.aep'},r.opt));
});
test('real PNG tracker detects translation/scale, swapped rows and unexpected alpha',()=>{
 const rows=[];
 for(const [i,amp]of [0,50,100].entries()){
  const data=new Uint8Array(640*360*4);for(let k=3;k<data.length;k+=4)data[k]=255;
  for(let y=150;y<175;y++)for(let x=300+i*10;x<340+i*10;x++)data.set([19,206,239,255],4*(y*640+x));
  const png=require('../Dove/js/png.js'),marker=m.track(png.decode(png.encode(640,360,'rgba',data)));
  rows.push({marker,formula:{amp,peakValue:[[320+i*10,180],100,0]}});
 }
 a(Math.abs(m.compareMarkers(rows).ratio-.5)<1e-9);
 a.throws(()=>m.compareMarkers([rows[0],rows[2],rows[1]]));rows[2].marker.minAlpha=.5;a.throws(()=>m.compareMarkers(rows));
});

// Fully in-memory AE surrogate. Only generated WAVs and ledgers are written to a
// unique temp directory. This catches ordering and lost-ack bugs before CEP use.
async function withSwitchDriver(t,loseReply=false){
 const tmp=fs.realpathSync(os.tmpdir()),base=fs.mkdtempSync(path.join(tmp,'dove-shake-mock-'));
 const old=process.env.DOVE_LAB;
 process.env.DOVE_LAB=base;
 t.after(()=>{
  if(old===undefined)delete process.env.DOVE_LAB;else process.env.DOVE_LAB=old;
  const actual=fs.realpathSync(base);
  a.equal(actual,base);a.equal(path.dirname(actual),tmp);a.match(path.basename(actual),/^dove-shake-mock-[a-zA-Z0-9]{6}$/);
  fs.rmSync(actual,{recursive:true});
 });
 const out=path.join(base,'ae501'),extension=path.join(out,'DoveRustLab_ae501');
 const dummy={...cfg,output:out,extension,fixture:path.join(out,'fixture.aep'),proof:path.join(out,'pending')};
 fs.mkdirSync(path.join(extension,'js'),{recursive:true});
 for(const key of ['js/shake-math.js','js/peak-time.js','js/curve-model.js','index.html','js/panel.js','js/shake-ball.js','js/shake-env-view.js']){
  fs.copyFileSync(path.join(__dirname,'../Dove',key),path.join(extension,key));
 }
 fs.writeFileSync(dummy.fixture,'mock');fs.writeFileSync(path.join(out,'layer-signature.txt'),'signature');
 fs.writeFileSync(path.join(out,'cep-stage.json'),JSON.stringify(dummy));
 const {opt,home}=recipe('switches',null,dummy);
 const snapshots={};
 for(const [i,card] of opt.cards.entries()){
  const s=fake(card.key,{},'switches',dummy).read();s.id=s.active=105+i;s.live[0].id=600+i;s.live[0].uid='Dove_mock_'+i;s.dirty=true;snapshots[card.key]=s;
 }
 const panel={alive:true,content:dummy.content,session:'fixture',epoch:'gen',comp:2,frame:0,scope:'full',shake:false,beat:false,silk:false,frames:12,page:'library',
  target:null,journal:[],source:'mix',offset:0};
 let active=null,created=0,applied=0;
 const read=key=>{
  const s=structuredClone(snapshots[key]);
  if(key!==active){s.id=null;s.live=[];s.source=[];s.active=panel.comp;s.activeComment=active?snapshots[active].activeComment:'';s.dirty=!!active;}
  else if(!panel.target)s.live=[];
  return s;
 };
 const h={id:'ae501',cfg:dummy,signature:async()=>'signature',wait:async()=>{},until:async()=>{},focus:async()=>{},
  probe:async code=>{
   const key=Object.keys(snapshots).find(k=>code.includes('name='+JSON.stringify(snapshots[k].name)));a(key);
   if(code.includes('p.items.addComp')){
    active=key;created++;panel.comp=snapshots[key].id;panel.frame=153;panel.target=null;panel.params=null;
    return {id:panel.comp,name:snapshots[key].name,frame:153,layers:4};
   }
   a(code.includes('sampleOutput'));return read(key);
  },
  js:async code=>{
   if(code.startsWith('(function panelRead'))return structuredClone(panel);
   if(code.includes('beatSwitch'))return panel.beat;
   if(code.includes('shakeSwitch'))return panel.shake;
   if(code.includes('smoothSwitch'))return panel.silk;
   if(code.includes('data-collection'))return false;
   a(code.includes('cardSearch'));return true;
  },
  click:async selector=>{
   if(selector==='#shakeSwitch')panel.shake=!panel.shake;
   else if(selector==='#beatSwitch')panel.beat=!panel.beat;
   else if(selector==='#audioAnalyze'){panel.cue={candidate:155,target:155};panel.journal.push({action:'audioInspect',code:'ok'});}
   else if(selector==='[data-card="flash"]'){
    applied++;const r=snapshots[active].live[0];panel.uid=r.uid;panel.target=r.id;panel.params=r.measurement.params;
    if(loseReply)throw Error('lost acknowledgement');
   }else if(selector==='[data-page="library"]')panel.page='library';
   else if(selector==='[data-page="adjust"]')panel.page='adjust';
   else a(['#audioReload','#beatAuto'].includes(selector));
  }
 };
 if(loseReply){
  await a.rejects(()=>n.drive(h,opt),/lost acknowledgement/);
  const st=n.status(dummy,opt,home);a.deepEqual(st.pending,['s0b0--apply']);a(!st.complete&&!st.lock);a.equal(applied,1);
 }else{
  await n.drive(h,opt);const st=n.status(dummy,opt,home);
  a(st.complete&&!st.lock);a.equal(created,4);a.equal(applied,4);a.deepEqual(st.pending,[]);
  const report=JSON.parse(fs.readFileSync(home.report,'utf8'));
  a.equal(report.results.length,4);a.equal(report.active,108);a.match(report.branch,/^node qa\/branch\.cjs ae501 sk-isotest 108 [a-f0-9]{64} save$/);
 }
 const before=applied;await a.rejects(()=>n.drive(h,opt),/fresh tag required/);a.equal(applied,before);
}
test('offline 4-case sequence stages independent audio and logs all acknowledgements',async t=>withSwitchDriver(t));
test('unknown apply result cannot be retried',async t=>withSwitchDriver(t,true));

function realScripts(card){
 const e=require('../tests/host-harness.cjs').edit(), c=new e.CompItem('Shake',640,360,1,21,30);
 for(const [name,start,stop]of [['A',0,153/30],['B',153/30,21]]){
  const l=c.layers.add(new e.CompItem(name,640,360,1,21,30));
  l.name=name;l.startTime=0;l.inPoint=start;l.outPoint=stop;l.selected=false;
  l.property('ADBE Transform Group').property('ADBE Opacity').setValue(100);
 }
 e.project.activeItem=c;c.time=153/30;
 const beat=card.beat?{synced:true,t0:149/30,t1:160/30,cut:153/30,peak:155/30,frames:12,candidateFrame:155,offsetFrames:0}:null;
 const params={shakeOn:Number(card.shake),flash:55,bloom:30};
 const r=e.card({compId:c.id,atCti:true,frames:12,params,preset:{id:'flash',name:'闪白'},beat});a(r.ok,r.error);
 const t=c._layers.find(x=>e.g.DoveBridge.isBridge(x));
 let observed=r.data;
 function measure(){
  const meta=e.g.DoveBridge.metadata(t),out=e.project.itemByID(meta.assets.output),post=out.layer('Dove · 后期');
  // The in-memory JSX harness has a property tree but no Adobe expression VM.
  // Replay the fixture's own generated code in Node, never a real host string.
  for(const layer of post.property('ADBE Effect Parade').children){
   if(!layer.enabled||!layer.name.startsWith('Dove 抖动'))continue;
   const names=layer.name.endsWith('透视')?[1,2,3,4].map(n=>'ADBE Corner Pin-000'+n):[2,3,7].map(n=>'ADBE Geometry2-000'+n);
   for(const name of names){
    const prop=layer.property(name),script=new vm.Script(prop.expression),ctx=vm.createContext({time:0});
    prop.expressionEnabled=true;prop.expressionError='';prop.valueAtTime=(time,pre)=>{a.equal(pre,false);ctx.time=time;return script.runInContext(ctx);};
   }
  }
  const ctx={CompItem:e.CompItem,project:e.project,mod:{DoveBuild:currentBuild},meta,fields:f.fields};
  const measurement=vm.runInNewContext('('+f.sampleOutput.toString()+')(project,mod,meta,fields)',ctx);
  const target={id:t.id,uid:meta.uid,preset:meta.preset,active:t.enabled,window:meta.window,anchorFrame:Math.round(30*meta.anchor),
   cut:meta.cut,peakFrame:Math.round(30*meta.peak),measurement,timing:meta.timing};
  const state=JSON.parse(JSON.stringify({live:[target]}));
  a.equal(observed.shakePeak,measurement.shakePeak);
  for(const k of f.fields)a.equal(observed.params[k],measurement.params[k]);
  const sc=panel(ex,observed,observed.params).scene;
  a.equal(Math.round((sc.t0+sc.peakU*sc.len)*30),card.beat?155:153);
  if(sc.on)a.equal(Math.round(sc.peakT*30),card.beat?155:153);
  if(measurement.position){
   const projected=S.flat(sc);
   a.deepEqual(Array.from(measurement.expressions),[projected.position,projected.scale,projected.rotation,...(projected.corners||[])]);
  }
  return state;
 }
 function update(keys){
  const result=e.dispatch('update',{compId:c.id,targetId:t.id,expectSig:observed.sig,params:{...observed.params,...keys}});
  a(result.ok,result.error);observed=result.data;return measure();
 }
 return {measure,update,e};
}
for(const card of recipe().opt.cards){
 test('real JSX prepare/build/dispatch with mocked AE 640×360 F153 '+card.key,()=>{
  const runner=realScripts(card);
  const state=runner.measure();
  const row=m.verify(state,card,{initial:true});
  a.equal(row.delta,0);a.equal(row.active,card.shake);
  if(!card.shake)return;
  const points='0:0,0.2:8,0.3:40,0.7:6,1:0';
  const next=runner.update({shakeEnv:points,shakeRx:5,shakeRy:-4,shakeRz:6});
  a.equal(next.live[0].measurement.params.shakeEnv,points);
  a.equal(next.live[0].measurement.expressions.length,7);
  a.equal(m.verify(next,card).delta,0);
  const muted=runner.update({shakeAmp:0});a(!m.verify(muted,card).active);
  const restored=runner.update({shakeAmp:100});a(m.verify(restored,card).active);
  const longer=runner.update({durationFrames:18});a.equal(Math.round((longer.live[0].window[1]-longer.live[0].window[0])*30)+1,18);
  a.equal(longer.live[0].measurement.params.shakeEnv,points);
 });
}
test('pre-2.7.5 bridge missing the shake switch stays disabled on import',()=>{
 const e=require('../tests/host-harness.cjs').edit();a.equal(e.g.DoveBridge.clean({flash:55}).shakeOn,0);
});

test('new motion branch captures F155 only and rejects wrong axis/clock/undo requests',()=>{
 const t=fake('s1b1',S.clean({shakeLoop:1,shakeIso:1,shakeX:7}),'motion5'),s=t.read(),f=path.join(t.home.folder,'axis-x.png');
 const js=t.code.local(s,'png',f,155);a.equal((js.match(/saveFrameToPng/g)||[]).length,1);
 a(js.includes('155*qa.frameDuration')&&js.includes('shakeLoop||0')&&js.includes('shakeIso||0'));
 a(!js.includes('executeCommand'));new vm.Script('(function(){'+js+'})()');
 a.throws(()=>t.code.local(s,'png',f,153));a.throws(()=>t.code.local(s,'png',path.join(t.home.folder,'axis-full.png'),155));
 a.throws(()=>t.code.local(s,'undo'));a.throws(()=>t.code.local(s,'redo'));
 const u=fake('s1b0',S.clean({shakeLoop:1,shakeIso:2}),'motionundo'),state=u.read();
 for(const label of ['undo','redo']){
  const v=u.code.local(state,label);
  a.equal((v.match(/app\.executeCommand\(/g)||[]).length,1);a(v.includes(label==='undo'?'Command(16)':'Command(2035)'));
  new vm.Script('(function(){'+v+'})()');
 }
 a.throws(()=>u.code.local(state,'png',f,155));
});
for(const group of ['motion5','motionundo'])test('scripted '+group+' exercises actual JSX output values with simulated UI and pixel identities',async()=>{
 const card=recipe(group).card, real=realScripts(card), actions=require('./studio-shake-actions.cjs');
 let state=real.measure(),writes=0;
 const historyLog=[],captures=[];
 function params(){return state.live[0].measurement.params;}
 const put=patch=>{writes++;state=real.update(patch);};
 const ui={click(id){
  if(id==='#sh-loop')put({shakeLoop:params().shakeLoop?0:1});
  else if(id.startsWith('#sh-iso-')){const n=Number(id.slice(-1));if((params().shakeIso||0)!==n)put({shakeIso:n});}
  else a(id.includes('.tab-name'));
 },enter(sel,v){
   const key=sel.match(/data-param="(\w+)"/)?.[1]||(sel==='.shake-env input'?'shakeEnv':null);
   a(key,sel);put({[key]:v});
 }};
 const step=async(label,count,fn)=>{
  const prev=writes;await fn();a.equal(writes-prev,count,label);m.verify(state,card);
  return {params:params(),confirmed:params(),flash:state.live[0].measurement.flash,bloom:state.live[0].measurement.bloom};
 };
 const capture=async name=>{
  const formula=m.verify(state,card);
  // Synthetic digest checks the comparator only. The host driver hashes the actual file.
  captures.push({formula,reply:{frame:155},marker:{minAlpha:1},image:{file:name,sha256:JSON.stringify(formula.peakValue)}});
 };
 const history=async(label,expected)=>historyLog.push([label,expected.params.shakeIso||0,expected.params.shakeLoop]);
 await actions[group]({ui,step,capture,history});
 if(group==='motion5'){
  a(actions.compareMotion(captures).restored);a.equal(params().shakeLoop,0);a.equal(params().shakeIso,0);
  captures[1].image.sha256='altered';a.throws(()=>actions.compareMotion(captures),/restore mismatch/);
 }else a.deepEqual(historyLog,[['undo',0,1],['redo',2,1]]);
});
async function isolatedPanel(){
 const listeners={},h=require('../tests/cep-harness.cjs').panel({beforeStart:w=>{
  const add=w.addEventListener,remove=w.removeEventListener;
  w.addEventListener=(k,fn)=>{(listeners[k]||=new Set()).add(fn);add.call(w,k,fn);};
  w.removeEventListener=(k,fn)=>{listeners[k]?.delete(fn);remove.call(w,k,fn);};
 }});
 await h.settle();
 const made=[];
 for(const time of [2,4]){
  h.host.select();h.host.c.time=time;
  const r=h.host.card({compId:h.host.c.id,atCti:true,frames:12,params:{shakeOn:1},preset:{id:'flash',name:'闪白'}});a(r.ok,r.error);
  made.push(h.host.transitions().find(l=>l.id===r.data.targetId));
 }
 const bind=async(i)=>{h.host.c.time=[2,4][i];h.host.select(made[i]);h.poll();await h.settle();a.equal(h.window.DovePanelInfo().bound,made[i].id);};
 await bind(0);h.calls.length=0;
 const emit=(k,x,y)=>{for(const fn of [...(listeners[k]||[])])fn({clientX:x,clientY:y,target:h.window,preventDefault(){},stopPropagation(){}});};
 const canvas=h.document.querySelector('.shake-env-canvas'),ball=h.document.querySelector('.shake-ball');
 const updates=()=>h.calls.filter(x=>x.action==='update');
 const params=()=>h.window.DovePanelInfo().params;
 return {h,canvas,ball,emit,updates,params,bind,listeners};
}
test('CEP panel holds a local draft, Escape and blur do not leak a drag into the host',async()=>{
 const {h,canvas,updates,emit,params,listeners}=await isolatedPanel(),before=params().shakeEnv;
 for(const how of ['escape','blur']){
  const n=listeners.mouseup?.size||0;
  canvas.emit('mousedown',{clientX:326,clientY:80});emit('mousemove',326,43);
  a.equal(params().shakeEnv,before);a.notEqual(h.document.querySelector('.shake-env input').value,before);
  if(how==='escape')canvas.emit('keydown',{key:'Escape'});else canvas.blur();
  emit('mouseup',326,43);await h.settle();a.equal(updates().length,0);a.equal(params().shakeEnv,before);
  a.equal(h.document.querySelector('.shake-env input').value,before);a.equal(listeners.mouseup?.size||0,n);
 }
 canvas.emit('mousedown',{clientX:326,clientY:80});emit('mousemove',326,40);emit('mouseup',326,40);
 await h.settle();a.equal(updates().length,1);a.equal(params().shakeEnv,'0,0,2,65,3,0,0');
});
test('input method candidate keys do not submit a shake point or consume Escape',async()=>{
 const {h,canvas,updates,emit,params}=await isolatedPanel();
 canvas.emit('mousedown',{clientX:326,clientY:80});emit('mouseup',326,80);
 const pt=h.document.querySelectorAll('.shake-env-point input')[1];a.equal(Number(pt.value),15);
 pt.focus();pt.emit('compositionstart');pt.value='２９．５';pt.emit('keydown',{key:'Enter',isComposing:true});
 pt.emit('keydown',{key:'Escape',keyCode:229});a.equal(h.document.activeElement,pt);
 pt.emit('compositionend');a.equal(updates().length,0);pt.emit('keydown',{key:'Enter'});await h.settle();
 a.equal(updates().length,1);a.equal(params().shakeEnv,'0,0,2,29.5,3,0,0');
});
for(const which of ['canvas','ball','wheel']){
 test('retiring a '+which+' edit cannot publish into a newly selected instance',async()=>{
  const {h,canvas,ball,updates,emit,params,bind}=await isolatedPanel();
  const before=params().shakeEnv;
  if(which==='canvas'){canvas.emit('mousedown',{clientX:326,clientY:80});emit('mousemove',326,42);}
  else if(which==='ball'){ball.emit('mousedown',{clientX:112,clientY:99});emit('mousemove',139,83);}
  else{
   ball.emit('mousedown',{clientX:116,clientY:95,shiftKey:true});emit('mouseup',116,95);
   ball.emit('wheel',{deltaMode:0,deltaY:-100,deltaX:0});
  }
  await bind(1);emit('mouseup',128,88);h.advance(300);await h.settle();
  a.equal(updates().length,0);a.equal(params().shakeEnv,before);a.deepEqual([params().shakeX,params().shakeY,params().shakeZ],[0,10,3]);
 });
}
