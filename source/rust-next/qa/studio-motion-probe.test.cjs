'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),
 path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {makeHost}=require('../tests/ae-mock.cjs'),timing=require('./studio-shake-time.cjs');
const C=require('../Dove/js/cam-math.js'),S=require('../Dove/js/shake-math.js');
const product=path.resolve(__dirname,'../Dove');
const lab=process.env.DOVE_MOTION_ROOT;
const old51=path.resolve(__dirname,'../../../../德芙Dove-5.1-开发中-请勿安装/Dove/js');
const code=f=>fs.readFileSync(path.join(product,'js',f),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const rig={W:640,H:360,focal:40,parallax:55,subject:[310,188]};
const shake={shakeX:2,shakeY:-3,shakeZ:4,shakeRx:2,shakeRy:-3,shakeRz:4,shakeSeed:3,shakeAmp:120};
function moves(){
 const window={};vm.runInNewContext(code('camera-presets.js'),{window});
 const p=window.DoveCamPresets;
 return plain(p.moves.map(m=>({type:m.type,window:[.25,1.25],hold:true,enabled:true,amount:50,roll:6,
  freq:1.6,side:0,seed:7,bounce:40,angle:0,...m.params,curve:p.curves[m.params.curve||0].pts})));
}
function baseline(c,s){
 const cams=moves().map(m=>c.expressions(rig,[m]));
 const shocks=[{},shake,{...shake,shakePos:0},{...shake,shakeRot:0},{shakeOn:0}].map(p=>{
  const sc=s.scene(s.geometry(640,360),s.clean(p),{t0:4,t1:4.4,cut:4.2,fps:30});
  return [s.flat(sc),s.expressions(sc)];
 });
 return [hash(cams),hash(shocks)];
}
function close(actual,expected,tolerance=1e-7){
 const x=Array.isArray(actual)?actual:[actual],y=Array.isArray(expected)?expected:[expected];
 a.equal(x.length,y.length);for(let i=0;i<x.length;i++)a(Math.abs(x[i]-y[i])<=tolerance,x[i]+' != '+y[i]);
}
function expression(src){
 const context=vm.createContext({time:0});
 const script=new vm.Script(src);
 return t=>{context.time=t;return script.runInContext(context);};
}
function sample(ex){
 const pos=expression(ex.position),rot=expression(ex.orientation),zoom=expression(ex.zoom);
 return t=>({pos:Array.from(pos(t)),rot:Array.from(rot(t)),zoom:zoom(t)});
}
function same(x,y,tol){for(const k of ['pos','rot','zoom'])close(x[k],y[k],tol);}

test('before opt-in, all expressions stay byte-identical and metadata stays sparse',()=>{
 const original=['4c1868b94b7558e992fa90dedc54386f2d8ae53874e75c0453648b4ad34aa688',
                 'e9986f16b59d4edb9bc9713b8b18aa5c5f3bd82e03fcf7e0709d8b5ff9f0aea4'];
 a.equal(moves().length,17);a.deepEqual(baseline(C,S),original);
 if(lab&&fs.existsSync(path.join(lab,'before'))){
  const load=k=>require(path.join(lab,'before',k+'-math.js'));
  a.deepEqual(baseline(load('cam'),load('shake')),original);
 }
 const h=makeHost();h.load('bridge.jsx');
 for(const p of [S.clean(shake),h.g.DoveBridge.clean(shake)]){
  for(const k of ['shakeLoop','shakeIso','shakeMotion'])a.equal(Object.hasOwn(p,k),false);
 }
 for(const m of moves()){
  const q=C.extendMotion({}, {...m});a.deepEqual(m,q);
  a.deepEqual(C.expressions(rig,[m]),C.expressions(rig,[{...m,camRev:0,camLoop:0,camPitch:0,camYaw:0,camRoll:0}]));
 }
});
test('5.1 reference noise at negative and positive phases, joins and adjacent slopes',
 {skip:!fs.existsSync(old51)&&'5.1 read-only sources absent'},()=>{
  for(const [name,actual]of [['cam',C],['shake',S]]){
   const legacy=require(path.join(old51,name+'-math.js'));
   for(const f of [0.2,1.6,5.4,10,30])for(const length of [.125,11/30,1.6,2.75])for(const seed of [1,7,42,99]){
    const fn=t=>actual.loopNoise(t,f,seed,length);
    for(let i=-33;i<=61;i++){
     const t=i/30;
     close(fn(t),legacy.loopNoise(t,f,seed,length),1e-13);close(fn(t),fn(t+length),2e-11);
    }
    close(fn(0),fn(length),1e-14);
    const h=1e-7;close((fn(h)-fn(0))/h,(fn(length)-fn(length-h))/h,0.002);
   }
  }
 });
for(const engine of ['live','bridge'])for(const shakeIso of [0,1,2,3]){
 test('paired axis '+shakeIso+' + periodic shake + F153→F155 through '+engine+' JSX',()=>{
  const ex=timing.extract(timing.sources().files);
  const r=timing.trial(ex,{...timing.replay,engine},{...shake,shakeLoop:1,shakeIso});
  a(r.identical);a(r.expressionDelta<1e-9&&r.ballDelta<1e-9);
  close(r.framePeakPanel,155,1e-4);
  for(const [key,v] of Object.entries(shake))a.equal(r.params[key],v);
  const at=f=>r.samples.find(q=>q.frame===f), peak=at(155);
  for(let i=0;i<3;i++){
   const selected=shakeIso===0||shakeIso===i+1;
   a.equal(Math.abs(peak.panelD[i])>1e-6,selected);
   a.equal(Math.abs(peak.panelAngles[i])>1e-6,selected);
   if(selected){
    a.equal(Math.sign(peak.panelD[i]),[1,-1,-1][i]);
    a.equal(Math.sign(peak.panelAngles[i]),[1,-1,1][i]);
   }
  }
  for(const f of [148,149,160,161])close(at(f).panelD.concat(at(f).panelAngles),[0,0,0,0,0,0],1e-5);
  const p=S.clean({...r.params,shakeIso:0});
  a.deepEqual(p.shakeMotion,S.clean({...shake,shakeLoop:1}).shakeMotion);
 });
}
test('isolating an empty pair switches off the output without erasing the rest',()=>{
 const p=S.clean({shakeIso:1,shakeY:7,shakeZ:0,shakeRz:10,shakeLoop:1});
 a(!S.active(p));a(S.active({...p,shakeIso:2}));a(S.active({...p,shakeIso:3}));a(!S.active({...p,shakeIso:3,shakeRot:0}));
 a.throws(()=>S.clean({shakeIso:4}));a.throws(()=>S.clean({shakeLoop:'1'}));
});
for(const [i,orig]of moves().entries()){
 test('camera '+i+' '+orig.type+' reverse, tilt, timing and expression playback',()=>{
  const base={...orig,camLoop:orig.type==='handheld'?1:0};
  const reverse=C.extendMotion({camRev:1},{...base});
  const q=C.extendMotion({camRev:1,camPitch:5,camYaw:-4,camRoll:9},{...base});
  const play=sample(C.expressions(rig,[q]));
  for(let j=0;j<=48;j++){
   const u=j/48,t=.25+u;
   const b=C.pose(rig,[base],1.25-u),r=C.pose(rig,[reverse],t),p=C.pose(rig,[q],t);
   same(r,b);same(play(t),p,0.001);
   close(p.rot,b.rot.map((x,k)=>x+[5,-4,9][k]*Math.sin(u*Math.PI)));
  }
  same(C.pose(rig,[q],.2),C.pose(rig,[],.2));
  same(C.pose(rig,[q],1.3),C.pose(rig,[],1.3));
  same(C.pose(rig,[q],.71),C.pose(rig,[q,{...q,enabled:false}],.71));
 });
}
test('non-periodic reversed handheld preserves the original AE wiggle clock',()=>{
 const q={...moves().find(m=>m.type==='handheld'),camRev:1};
 for(const name of ['position','orientation']){
  const script=new vm.Script(C.expressions(rig,[q])[name]);
  const context=vm.createContext({value:[0,0,0],time:0,seedRandom(){},wiggle(f,g,n,k,t){this.sample=t;return [0,0,0];}});
  const seen=[];context.wiggle=(...args)=>{seen.push(args);return [0,0,0]};
  context.time=.43;script.runInContext(context);a.equal(seen.length,1);
  close(seen[0].slice(-3),[1,.5,1.07]);
 }
});
test('several moves keep independent clocks, offsets and noise',()=>{
 const list=[{...moves()[3],camRev:1,camRoll:-6},{...moves()[14],camLoop:1,camYaw:3},
  {...moves()[14],camLoop:1,camRev:1,seed:20,camPitch:2,window:[.5,1.5]}];
 const play=sample(C.expressions(rig,list));
 for(let i=0;i<=60;i++){const t=i/30;same(play(t),C.pose(rig,list,t),.001);}
 a.throws(()=>C.extendMotion({camLoop:1},{type:'orbit'}));
 a.throws(()=>C.extendMotion({camPitch:-45.1},{}));
});

function cameraRig({width=640,height=360,fps=30,span=1,focal=40,kind='handheld',first=0,frames=0}={}) {
 const h=makeHost();h.load('bridge.jsx');h.load('camera.jsx');
 const c=new h.CompItem('motion',width,height,1,span+1,fps),scene=new h.CompItem('space',width,height,1,span+1,fps);
 h.project.activeItem=c;
 const src=c.layers.add(new h.FootageItem('fixture')),host=c.layers.add(scene),bg=scene.layers.add(new h.FootageItem('背景'));
 bg.name='背景';bg.threeDLayer=true;const cam=scene.layers.addCamera('德芙 · 摄像机');
 const C=h.g.DoveCamera, rig={version:1,kind:'rig',uid:'m5',sourceId:src.id,sourceName:src.name,
    size:[width,height],span:[0,span],subject:[width/2,height/2],params:{...C.rigDefaults(),focal,split:0},
    assets:{scene:scene.id},source:h.g.DoveBridge.tools.snapshot(src)};
 host.comment=C.mark+JSON.stringify(rig);
 const move=C.addMove(c,host,{type:kind,name:'测试',params:{freq:1.6,amount:55,seed:7}},first/fps,frames||Math.round(span*fps)+1,{});
 const tr=cam.property('ADBE Transform Group'),pos=tr.property('ADBE Position'),rot=tr.property('ADBE Orientation'),
       zoom=cam.property('ADBE Camera Options Group').property('ADBE Camera Zoom');
 return {C,c,scene,h,host,move,pos,rot,zoom};
}

for(const [width,height]of [[640,360],[360,640]])for(const focal of [18,40,120]){
 test('camera.jsx actual update/readback and rejection rollback '+width+'×'+height+' at '+focal+'mm',()=>{
  const {C:M,c,host,move,pos,rot,zoom}=cameraRig({width,height,focal});
  const before=()=>[host.comment,move.comment,pos.expression,rot.expression,zoom.expression];
  const old=before(),original=M.info(move);
  a.equal(original.params.camMotion,undefined);
  const p={...original.params,camLoop:1,camRev:1,camPitch:12.3,camYaw:-8.5,camRoll:5};
  M.update(move,p);
  const actual=M.info(move),m=plain(actual.params);
  a.equal(m.camLoop,1);a.equal(m.camRev,1);a.equal(m.camPitch,12.3);a.equal(m.camYaw,-8.5);a.equal(m.camRoll,5);a.equal(m.roll,6);
  a.equal(m.camMotion.length,13);a.equal(M.needsSync(c),false);
  const play=sample({position:pos.expression,orientation:rot.expression,zoom:zoom.expression});
  for(let f=0;f<=30;f++){
   const rig={W:width,H:height,focal,parallax:50,subject:[width/2,height/2]}, t=f/30;
   same(play(t),C.pose(rig,[{...m,type:'handheld',window:[0,1]}],t),.001);
  }
  const valid=before(),edge={...p,camPitch:45,camYaw:-45,camRoll:45};
  if(focal===18){
   a.throws(()=>M.update(move,edge),e=>e.code==='CAMERA_PLANE'&&e.rolledBack&&!e.partialMutation);a.deepEqual(before(),valid);
  }else{M.update(move,edge);a.equal(M.info(move).params.camPitch,45);}
  M.update(move,original.params);a.deepEqual(before(),old);
 });
}

async function runtime(){
 const wasm=path.join(lab,'target','wasm32-unknown-unknown','debug','dove_engine.wasm');
 const {instance:{exports:api}}=await WebAssembly.instantiate(fs.readFileSync(wasm));
 const calls=[],replies=[];
 function run(q){
  const bytes=Buffer.from(JSON.stringify(q));a(bytes.length<=api.dove_limit());
  const input=api.dove_input();new Uint8Array(api.memory.buffer,input,bytes.length).set(bytes);
  const n=api.dove_call(bytes.length);
  const answer=JSON.parse(Buffer.from(api.memory.buffer,api.dove_result(),n).toString('utf8'));
  calls.push(plain(q));replies.push(answer);
  if(!answer.ok)throw Error(answer.error);
  return plain(answer.data);
 }
 const engine={abi:10001,page:'motion-test',digest:hash,alive:()=>true,call:async q=>run(q),dispose(){}};
 const w={location:{search:''},DoveTransport:{build:'motion'},setInterval(){return 1},clearInterval(){},addEventListener(){},cep_node:{require(){return {load:async()=>engine}}}};
 w.parent=w;vm.runInNewContext(code('rust-dispatch.js'),{window:w,performance});
 await w.DoveRust.initialize('lab',{build:'motion',content:'local'});
 return {run,rust:w.DoveRust,checkNative(){
  const exe=path.join(lab,'target','debug',process.platform==='win32'?'dove-engine.exe':'dove-engine');
  const result=cp.spawnSync(exe,[],{windowsHide:true,encoding:'utf8',input:calls.map(q=>JSON.stringify(q)+'\n').join(''),maxBuffer:1<<22});
  a.equal(result.status,0,result.stderr);a.deepEqual(result.stdout.trim().split(/\r?\n/).map(JSON.parse),replies);
 }};
}
test('dispatch.js + actual Rust native and WASM agree on adapters, move creation, edits and rejects',
 {skip:!lab&&'set DOVE_MOTION_ROOT to an isolated local build'},async()=>{
 const {rust,checkNative}=await runtime();let seq=0;
 async function issue(payload){
  const request={requestId:'motion.'+(++seq),compId:3,targetId:7,...payload};
  a(await rust.issue(request,true,'scope'));
  a((await rust.settle(request.requestId,false)).publish);
  return request;
 }
 const h=makeHost();h.load('bridge.jsx');
 for(const action of ['prepare','build','stack','update'])for(const shakeIso of [0,1,2,3]){
  const params={...shake,shakeOn:1,shakeIso,shakeLoop:1,shakeMotion:[77]};
  const q=await issue({action,atCti:true,params,fx:'flash'});
  a.deepEqual(q.params.shakeMotion,S.clean(params).shakeMotion);
  const data=h.g.DoveBridge.clean(q.params);
  a.deepEqual(plain(data.shakeMotion),q.params.shakeMotion);
 }
 for(const mv of moves()){
  const params={amount:mv.amount,freq:1.7,seed:8,camLoop:mv.type==='handheld'?1:0,camPitch:7.5,camYaw:-2.3,camRoll:4,camRev:1,camMotion:[5]};
  const expected=C.extendMotion(params,{...params}).camMotion;
  for(const action of ['camBuild','camAdd','update']){
   const q=await issue(action==='update'?{action,params}:{action,move:{params,type:mv.type}});
   const reply=q.move?q.move.params:q.params;
   a.deepEqual(reply.camMotion,expected);
  }
 }
 const legacy=await issue({action:'camBuild',move:{type:'push',params:{amount:50}}});
 a.deepEqual(legacy.move.params,{amount:50});
 await a.rejects(issue({action:'update',params:{camYaw:46}}),/invalid motion/);
 await a.rejects(issue({action:'camAdd',move:{type:'pan',params:{camLoop:1}}}),/handheld/);
 a.equal(rust.details().pending,0);
 checkNative();rust.dispose();
});

const native=require('./studio-motion-native.cjs');
const cameraInfo=require('./studio-cam-graph.cjs').cameraInfo;
const bench=require('./studio-cam-bench.cjs');
function rigUI(route,tmp){
 const {opts,run}=native.options('run','mock5',route),card=opts.cards[0];
 const {C:M,c,h,host,move,pos,rot,zoom}=cameraRig({kind:card.type,first:18,frames:12,span:35/30});
 const lens=M.metadata(host),source=lens.sourceId;
 c.layers.add(new h.FootageItem('A'));c.time=.6;
 const mark='Dove studio QA card-'+card.id;c.comment=mark;
 const context={group:opts.group,epoch:'fixture',content:'mock'};
 const prepared={id:c.id,mark,source:[{id:source,label:'B'}]};
 function q(){return plain(M.info(move));}
 function shot(){
  const data=plain(M.metadata(move));
  return {id:c.id,mark,layers:c.numLayers,source:prepared.source,effects:[
   {kind:'camera',active:true,id:move.id,preset:card.id,uid:data.uid,params:data.params,first:18,last:29,proof:JSON.stringify(data.params)}]};
 }
 function current(){
  const state=q();
  return {comp:c.id,frame:18,moving:true,camera:{bound:move.id,params:state.params,mode:'cam-move',rigParams:state.rig.params}};
 }
 let pending,redo,field,typed,page='library',historyEffect=null;
 const events=[],writes=[],receipts=[],files=[];
 function refresh(){
  for(const [key,prop]of [['pos',pos],['rot',rot],['zoom',zoom]]){
   const ctx=vm.createContext({time:0,value:[0,0,0],seedRandom(){},wiggle(){return [0,0,0]}});
   const fn=new vm.Script(prop.expression);prop.expressionEnabled=true;prop.expressionError='';
   prop.valueAtTime=(t,pre)=>{if(pre)return prop.value;ctx.time=t;return fn.runInContext(ctx);};
  }
 }
 function update(keys){
  pending=q().params;redo=null;
  M.update(move,{...pending,...keys});
  writes.push([writes.length+1,'update','ok']);
 }
 const app={version:'27.0x78',executeCommand(n){
  a.equal(historyEffect,n);a([16,2035].includes(n));events.push(n);
  if(n===16){redo=q().params;M.update(move,pending);}
  else M.update(move,redo);
 }};
 c.openInViewer=()=>({setActive:()=>true});
 h.project.renderQueue={rendering:false};h.g.DoveRoto={isReveal:()=>false};h.g.DoveContent=context.content;h.g.DoveRustHost={epoch:()=>context.epoch};
 const local=async(task,snap,extra)=>{
  const code=bench.scopedCode(task,context,snap.s,card,snap.target,extra);
  a([native.samples,native.history,cameraInfo].includes(task));
  refresh();historyEffect=task===native.history?extra.cmd:null;
  const v=vm.runInNewContext('(function(){'+code+'})()',{g:h.g,CompItem:h.CompItem,p:h.project,app});
  return plain(v);
 };
 const driver={
  card,context,prepared,cw:'cam',h:{cfg:{extension:product},out:tmp,wait:async()=>{},focus:async()=>{},until:async()=>{},
   click:async sel=>{page=sel.includes('camera')?'library':sel.includes('settings')?'settings':'adjust';},
   call:async(type,e)=>{
    if(type==='Input.insertText')typed=Number(e.text);
    else if(e.type==='rawKeyDown')update({[field]:typed});
   },
   js:async code=>{
    if(code.includes('DoveRust.details().timings'))return plain(writes);
    if(code.includes('activeElement==='))return true;
    if(code.includes('activeElement.select')||code.includes('dispatchEvent'))return true;
    if(code.includes('const parent=e.closest'))return null;
    if(code.includes('function switches'))return {on:false,selector:'unused'};
    if(code.includes('bindings:Array.from'))return {ui:{mode:'cam-move',page,bound:move.id},bindings:[],busy:false,veil:false};
    if(code.endsWith('DovePanelInfo().page'))return page;
    throw Error('unexpected UI read '+code.slice(0,90));
   }},
  local,
  cameraClick:async sel=>{
   if(sel==='#choose'){page='adjust';return;}
   if(sel==='#cam-loop'||sel==='#cam-rev'){
    const k=sel==='#cam-loop'?'camLoop':'camRev';update({[k]:q().params[k]?0:1});return;
   }
   if(sel==='#cam-pose-reset'){update({camYaw:0,camPitch:0,camRoll:0});return;}
   field=sel.match(/data-param="(.+?)"/)?.[1];a(field);
  },
  idle:async()=>current(),current:async()=>shot(),
  configure:async()=>{await opts.defaults(driver);return {cam:true,selector:'#choose'};},
  prior:()=>null,once:async(label,data,fn)=>{a(!receipts.includes(label));receipts.push(label);return fn();},
  snapshot:async(label,k,snap)=>{
   a.equal(snap.s.id,c.id);
   // Small synthetic swatches validate the fixture comparator, never AE pixels.
   const png=require('../Dove/js/png.js'),v=label==='pose'?120:label==='loop'?100:label==='reverse'?90:80;
   const file=path.join(tmp,label+'-'+k+'.png');a(!fs.existsSync(file));files.push(file);
   fs.writeFileSync(file,png.encode(12,12,'rgb',Buffer.alloc(432,v)));return file;
  }
 };
 return {exercise:()=>run(driver),local,driver,events,receipts,writes,files,shot,M,move};
}
for(const route of ['handheld','push','history'])test('isolated real-script rehearsal '+route+' with mocked AE and synthetic swatches',async t=>{
 const os=require('node:os'),temp=fs.realpathSync(os.tmpdir()),tmp=fs.mkdtempSync(path.join(temp,'motion-driver-'));
 const mock=rigUI(route,tmp);
 t.after(()=>{
  a.equal(fs.realpathSync(tmp),tmp);a.equal(path.dirname(tmp),temp);a.match(path.basename(tmp),/^motion-driver-\w{6}$/);
  for(const file of mock.files){a.equal(path.dirname(file),tmp);if(fs.existsSync(file))fs.unlinkSync(file);}
  fs.rmdirSync(tmp);
 });
 await mock.exercise();
 a.deepEqual(mock.events,route==='history'?[16,2035]:[]);
 a.equal(mock.writes.length,route==='history'?2:route==='push'?6:8);
 a.equal(mock.receipts.at(-1),'comparison');
 if(route!=='history')a(!mock.M.info(mock.move).params.camMotion);
});
test('camera driver rejects other branches, commands, IDs, roles and malformed samples',()=>{
 a.throws(()=>native.options('replay','one','handheld'));
 a.throws(()=>native.options('run','../a','history'));
 a.throws(()=>native.options('run','ok','roto'));
 const m={kind:'move',type:'handheld',params:{camLoop:1,camRev:1},rig:'R'};
 for(const cmd of [0,2035,99])a.throws(()=>native.history({cmd,layers:4,mark:'card-handheld',rigUid:'R'},{numLayers:4},{},m),/undo target/);
 a.throws(()=>native.history({cmd:16,layers:4,mark:'card-handheld',rigUid:'R'},{numLayers:3},{},m),/undo target/);
 a.throws(()=>native.distance([1,2],[1]));a.throws(()=>native.distance([NaN],[2]));
 a.equal(native.distance([-1,360],[359,0],true),0);
});
