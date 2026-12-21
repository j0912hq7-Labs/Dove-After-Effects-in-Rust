'use strict';
// Offline orchestration tests with generated PNG buffers and an in-memory
// host. No CEP, browser, real project or footage.
const {test}=require('node:test'),vm=require('node:vm');
const {fs,path,A,read,sha}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs');
const {init}=require('../inventory/motion-harness.cjs');
const metric=require('./legacy-bpc-metric.cjs');
const host=require('./legacy-bpc-host.cjs'),runner=require('./legacy-bpc.cjs');
const png=require('../Dove/js/png.js');
const {W,H,F}=metric;
test('ES3 脚本只允许每批两点，回读保留有符号高低值，错误标记不复用',()=>{
 const acorn=require('internal/deps/acorn/acorn/dist/acorn'),code=host.source({tag:'测试'});
 acorn.parse(code,{ecmaVersion:3,allowReserved:'never'});
 A.ok(code.includes('x.points.length<=2'));A.ok(!/[^\x00-\x7e]/.test(code));
 A.equal(metric.options().cards.length,10);A.equal(metric.options('32','pilot').cards.length,4);
 A.equal(metric.options('8,16','all').cards.length,37);
 A.throws(()=>metric.options('12','all'));A.throws(()=>metric.options('8,8','pilot'));
 A.throws(()=>metric.options('8','..'));A.throws(()=>metric.options('8','fx-blur,blur'));
 const p={bpc:32,frame:F,points:[240,336],text:'ok|3,2.5,1.8,1,-0.25,-.2,-.1,1'};
 const r=metric.parseFloatPoints(p,'ok',p.points);
 A.deepEqual(r.spots,{high:[3,2.5,1.8,1],negative:[-.25,-.2,-.1,1]});
 A.equal(metric.parseFloatPoints(p,'stale',p.points).valid,false);
 A.equal(metric.parseFloatPoints({...p,text:'ok|3,,1.8,1,-.2,.1,.2,1'},'ok',p.points).valid,false);
 A.ok(metric.floatStatus({...r.spots,black:[0,0,0,1],grey:[.18,.36,.53,1]}).negative);
});
test('不透明、半透明和外缘覆盖差值独立，区别 8 和 16 位 PNG',()=>{
 for(const [depth,List,top] of [[8,Uint8Array,255],[16,Uint16Array,65535]]){
  const raw={width:W,height:H,channels:4,depth,data:new List(W*H*4).fill(top)},next={...raw,data:raw.data.slice()};
  next.data[3]=0;next.data[4*148+3]=top-1;
  const delta=metric.compare(raw,next);
  A.equal(delta.solidLoss,2);A.equal(delta.different,2);A.equal(delta.overOneCode,1);A.equal(delta.exterior,1);
  A.equal(delta.min,0);A.equal(delta.max,1);
 }
});
function image(mode,frame){
 const bytes=Buffer.alloc(W*H*4);
 for(let i=0;i<W*H;i++){
  const x=i%W;
  const value=frame===18&&x===95?255:x<96?0:x<192?81:x<288?255:0;
  bytes[4*i]=bytes[4*i+1]=bytes[4*i+2]=value;
  bytes[4*i+3]=mode==='half'?128:mode==='clear'||mode==='edge'&&(x<48||x>335)?0:255;
 }
 return png.encode(W,H,'rgba',bytes);
}
async function dry(mode){
 const abs=fs.realpathSync(out),root=fs.mkdtempSync(path.join(abs,'bpc-test-'));
 const h=init();h.c.frameDuration=1/30;h.c.frameRate=30;h.c.time=.6;
 const cfg={output:root,fixture:path.join(root,'fixture.aep'),proof:path.join(root,'proof'),content:'abcd1234',run:'simulation'};
 fs.mkdirSync(cfg.proof);fs.writeFileSync(cfg.fixture,'offline harness placeholder',{flag:'wx'});
 const rows=Array.from({length:47},(_,i)=>[i+1]);
 fs.writeFileSync(path.join(root,'layer-signature.txt'),sha(JSON.stringify(rows)),{flag:'wx'});
 const state={file:cfg.fixture,epoch:'start',id:2,bpc:8,session:'local',content:cfg.content,dirty:false,workingSpace:'',linear:false,ae:'memory',rendering:false};
 const times=[],calls=[];let epoch=0;
 const doc=()=>({...state});
 const js=code=>vm.runInNewContext(code,{setTimeout,window:{
  DoveStudioState:()=>({busy:false,locked:false,uncertain:false,editing:false}),
  DovePanelInfo:()=>({connected:true}),
  DoveRust:{details:()=>({alive:true,content:cfg.content,abi:10001,sha:'mock',pending:0,timings:times})},
  DoveTransport:{unsettled:()=>[],session:()=>state.session,observationPending:()=>false,async request(action,payload){
   const req=JSON.parse(JSON.stringify(payload));
   times.push({id:++epoch,action});
   if(action==='recoveryState')return {counts:{test:0}};
   A.equal(req.expect.projectKey,state.epoch);delete req.expect.projectKey;
   const r=h.dispatch(action,req);A.ok(r.ok,r.error);return r.data;
  }}
 }});
 const fake=async code=>{
  const x=JSON.parse(code.slice(code.lastIndexOf(')(')+2,-1));calls.push(x.op);
  let data;
  if(x.op==='status')data=doc();
  else if(x.op==='create'){
   Object.assign(state,{file:x.trial,epoch:'trial',id:h.c.id,bpc:x.bits});
   fs.writeFileSync(x.trial,'offline harness placeholder',{flag:'wx'});
   data={doc:doc(),ids:{shot:h.c.id,plate:999,chart:15}};
  }else if(x.op==='frame'){
   if(mode==='cancel')fs.writeFileSync(path.join(path.dirname(x.trial),'cancel.json'),'{}',{flag:'wx'});
   if(mode==='unknown')throw Error('no transport acknowledgement');
   if(mode==='fail')return JSON.stringify({ok:false,error:'intentional known failure'});
   const body=image(x.mode,x.frame);
   fs.writeFileSync(x.output,body,{flag:'wx'});
   data={...x,bpc:x.beforeBits,comp:h.c.id,bytes:body.length};
  }else if(x.op==='check')data={target:x.target,doc:doc(),plate:999,shot:h.c.id,backend:'channel/3'};
  else if(x.op==='sample'){
   data={...x,comp:h.c.id,bpc:x.beforeBits,text:x.stamp+'|'+(x.points[0]===48?'0,0,0,1,.18,.36,.53,1':'3,2.5,1.8,1,-.25,-.2,-.1,1')};
  }else if(x.op==='depth'){state.bpc=x.bits;data=doc();}
  else if(x.op==='restore'){
   Object.assign(state,{file:cfg.fixture,id:2,bpc:8,epoch:'end'});data=doc();
  }else throw Error('unexpected command '+x.op);
  return JSON.stringify({ok:true,data});
 };
 const n={cfg,out:root,host:fake,js,probe:async()=>({...state,rows,resolution:[2,2],time:2.1,selection:[2,5]})};
 try{
  const run=()=>runner.test(n,'example','run','8,16,32','ov-anamorphic-sweep');
  if(mode==='fail')await A.rejects(run(),/intentional known failure/);
  else if(mode==='unknown')await A.rejects(run(),/no transport acknowledgement/);
  else await run();
  const paths=runner.paths(n,'example');A.ok(!fs.existsSync(path.join(paths.local,'operator.lock')));
  const report=read(path.join(paths.proof,fs.readdirSync(paths.proof).find(k=>/^(summary|cancelled|interrupted)/.test(k))));
  A.equal(calls.filter(v=>v==='restore').length,mode==='unknown'?0:1);
  A.equal(report.restored,mode!=='unknown');
  if(mode==='unknown'){A.equal(calls.filter(v=>v==='frame').length,1);A.equal(report.hold.op,'frame');}
  if(mode==='cancel')A.ok(report.cancelled);
  if(mode==='pass'){A.equal(report.frames,60);A.equal(report.items.length,3);A.equal(report.issues,0);A.equal(calls.filter(v=>v==='sample').length,4);}
 }finally{
  A.equal(fs.realpathSync(root),root);A.equal(path.dirname(root),abs);A.match(path.basename(root),/^bpc-test-[a-zA-Z0-9]{6}$/);
  fs.rmSync(root,{recursive:true});
 }
}
for(const mode of ['pass','fail','cancel','unknown'])test('离线调度与回执保护 '+mode,()=>dry(mode));
