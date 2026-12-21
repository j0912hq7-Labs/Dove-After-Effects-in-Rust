'use strict';
// Offline replay of rust-anything's accepted controls through the actual JSON ABI.
// No NAPI dependencies, generated wrappers or installed production artifacts.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {sha}=require('./studio-assets.cjs');
function inputs(row){
 const camera=row.fn==='cameraVector';
 const keys=camera?['camRev','camLoop','camPitch','camYaw','camRoll','amount','freq','seed']:
   ['shakeLoop','shakeIso','shakePos','shakeRot','shakeAmp','shakeX','shakeY','shakeZ','shakeRx','shakeRy','shakeRz'];
 a(camera||row.fn==='shakeVector');a(Array.isArray(row.ok));a.equal(keys.length,row.args.length);a(row.args.every(Number.isFinite));
 return {name:camera?'camMotion':'shakeMotion',params:Object.fromEntries(keys.map((k,i)=>[k,row.args[i]]))};
}
function queries(rows){
 const result=[];
 for(const [i,c]of rows.entries()){
  const {params}=inputs(c),id='motion-'+i,identity={action:'update',target:4};
  result.push({op:'issue',id,identity,params,mutation:true},{op:'settle',id,identity,serial:i+1,unknown:false});
 }
 return result;
}
function verify(rows,answers){
 a.equal(answers.length,rows.length*2);
 for(const [i,row]of rows.entries()){
  const {name}=inputs(row),ticket=answers[2*i],done=answers[2*i+1];
  a(ticket.ok&&done.ok&&done.data.publish,JSON.stringify({i,ticket,done}));
  a.equal(ticket.data.serial,i+1);
  a.deepEqual(ticket.data.params[name]??[],row.ok,row.fn+' case '+i);
 }
}
async function replay(home){
 const dir=path.resolve(home),started=new Date().toISOString(),records=path.join(dir,'port/rust/motion-rs/cases.jsonl');
 const native=path.join(dir,'target/debug',process.platform==='win32'?'dove-engine.exe':'dove-engine');
 const wasm=path.join(dir,'target/wasm32-unknown-unknown/debug/dove_engine.wasm');
 const read=(file,limit)=>{const st=fs.lstatSync(file);a(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=limit);return fs.readFileSync(file);};
 const rows=read(records,2**20).toString('utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
 a(rows.length>0&&rows.length<=5000);
 const hashes={records:sha(read(records,2**20)),native:sha(read(native,64<<20)),wasm:sha(read(wasm,16<<20))};
 const calls=queries(rows).map(q=>JSON.stringify(q));
 const run=cp.spawnSync(native,[],{input:calls.join('\n')+'\n',windowsHide:true,timeout:60000,maxBuffer:16<<20,encoding:'utf8'});
 a.equal(run.status,0,run.stderr);
 const result=run.stdout.trim().split(/\r?\n/).map(s=>JSON.parse(s));verify(rows,result);
 const wasmCode=read(wasm,16<<20);
 const {instance:{exports:m}}=await WebAssembly.instantiate(wasmCode);
 const second=calls.map(s=>{
  const data=Buffer.from(s);a(data.length<=m.dove_limit());
  const addr=m.dove_input();new Uint8Array(m.memory.buffer,addr,data.length).set(data);
  const n=m.dove_call(data.length),pointer=m.dove_result();a(n>0&&n<=m.dove_limit());
  return JSON.parse(Buffer.from(m.memory.buffer,pointer,n).toString('utf8'));
 });
 verify(rows,second);a.deepEqual(result,second);
 return {started,finished:new Date().toISOString(),cases:rows.length,shake:rows.filter(r=>r.fn==='shakeVector').length,
  camera:rows.filter(r=>r.fn==='cameraVector').length,totalIssueAndSettlePerBackend:calls.length,failed:0,hashes,
  scope:'Local JSON ABI and rust-anything record, deterministic generated controls. No NAPI gate or physical host.'};
}
module.exports={replay,inputs,verify,queries};
if(require.main===module){
 a(process.env.DOVE_MOTION_ROOT);replay(process.env.DOVE_MOTION_ROOT).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
}
