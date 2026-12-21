'use strict';
// Explicit lab-only CEP read. No host bridge, AE project, UI, media or worker access.
// 36 kB module and two synthetic numeric rows. Compare the shipped adapter and
// the page's own WebAssembly implementation without modifying either.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {guard}=require('./audio-audit-plan.cjs'),{digest}=require('./audio-audit-predict.cjs');
const accepted=['50cfe88c0e4844a3196cb2a2a4e882886a9cf739dae031669f13d15e1bfd77ae'];
const wasm='1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a';
function packet(last){
 const rate=48000,count=350750,head=900,fd=100/2997,origin=Math.ceil(781*fd*rate)/rate;
 const f={version:1,engine:'dove-audio-rust-v5',abi:10005,windows:1,silent:false,sampleRate:rate,sampleCount:count,timeOrigin:origin,
  duration:count/rate,frameStep:.01,envelope:Array.from({length:Math.ceil(count/480)},()=>({rms:.03,flux:.002,low:.01})),candidates:[]};
 for(const sample of (last?[189703,350690]:[189703])){
  const time=origin+sample/rate;
  f.candidates.push({sample,time,frame:Math.round(time/fd),confidence:.95,strength:.86,attack:.05,decay:.2,kind:'beat'});
 }
 return [f,{frame:head,frameDuration:fd,nearest:true,selected:189703}];
}
async function evaluate(make,allowed,hash,cep,base,web){
 const node=cep.require('process'),fs=cep.require('fs'),crypto=cep.require('crypto');
 const out={node:node.versions.node,v8:node.versions.v8,page:typeof web,tests:[]};
 const check=(name,limit)=>{
  const p=base+'/'+name,s=fs.lstatSync(p);
  if(!s.isFile()||s.isSymbolicLink()||s.size>limit)throw Error('unreviewed module');
  const b=fs.readFileSync(p),h=crypto.createHash('sha256').update(b).digest('hex');
  return {b,h};
 };
 const api=check('js/audio-hints.js',24000),bin=check('wasm/audio-hints.wasm',38000);
 if(allowed.indexOf(api.h)===-1||bin.h!==hash)throw Error('unreviewed module digest');
 out.loader=api.h;out.wasm=bin.h;
 function problem(e){
  return {name:String(e.name||'Error').slice(0,32),error:String(e.message||'').replace(/(?:[A-Z]:|file:)[^\r\n]+/gi,'[path]').slice(0,240),
   locations:String(e.stack||'').match(/audio-hints\.js:\d+:\d+/g)||[]};
 }
 for(const last of [false,true]){
  const args=make(last),row={frames:args[0].candidates.map(x=>x.frame)};
  try{
   const data=await cep.require(base+'/js/audio-hints.js').inspect(args[0],args[1]);
   row.pass=Array.isArray(data.pulse)&&Array.isArray(data.weak);
  }catch(e){row.pass=false;row.problem=problem(e);}
  out.tests.push(row);
 }
 try{
  const z=await web.instantiate(new Uint8Array(bin.b),{});
  out.pageABI=z.instance.exports.hints_abi();
 }catch(e){out.pageError=problem(e);}
 return out;
}
async function main(){
 const [id,mode,arg,extra]=process.argv.slice(2);
 assert.equal(id,'ae501');assert(['check','probe'].includes(mode));assert(!extra);
 const probe='('+evaluate.toString()+')('+packet.toString()+','+JSON.stringify(accepted)+','+JSON.stringify(wasm)+',window.cep_node,DoveTransport.root(),window.WebAssembly)';
 if(mode==='check'){
  const root=path.resolve(__dirname,'../Dove');
  const out=await new Function('window','DoveTransport','return '+probe)({cep_node:{require},WebAssembly},{root:()=>root});
  assert.deepEqual(out.tests.map(v=>v.frames),[[899],[899,1000]]);
  assert(out.tests.every(t=>t.pass));assert.equal(out.pageABI,10001);
  console.log(JSON.stringify(out));assert(!require.cache[require.resolve('./native-lib.cjs')]);return;
 }
 const lab='C:\\DoveLab\\RN20261219';assert.equal(process.env.DOVE_LAB,lab);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const root=path.join(lab,id),stage=path.join(root,'cep-stage.json');guard(stage);
 const cfg=JSON.parse(fs.readFileSync(stage));assert.equal(cfg.output,root);assert.equal(cfg.run,id);
 assert.equal(cfg.fixture,path.join(root,'fixture.aep'));assert.match(cfg.content,/^[a-f0-9]{8}$/);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 const dir=path.resolve(arg);assert.equal(path.join(path.dirname(cfg.proof),'audio-audit'),dir);
 const folder=path.join(dir,'verify-3cba135b');assert.equal(fs.realpathSync(folder),folder);
 const C=require('./native-lib.cjs');
 await C.main(async()=>{
  const observe='(()=>{const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details();return {content:r.content,alive:r.alive,connected:p.connected,session:s.session,project:s.projectKey,comp:s.compId,frame:s.frame,busy:s.busy,uncertain:s.uncertain,editing:s.editing}})()';
  const before=await C.js(observe);
  assert(before.connected&&before.alive&&before.session&&before.project&&!before.busy&&!before.uncertain&&!before.editing);
  assert.equal(before.content,cfg.content);
  const out=await C.js(probe),after=await C.js(observe);assert.deepEqual(before,after);
  const name=path.join(folder,'hints-abi-'+cfg.content+'-'+Date.now()+'.json');
  fs.writeFileSync(name,JSON.stringify({before,after,out,script:digest(__filename)},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(out));
 });
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});