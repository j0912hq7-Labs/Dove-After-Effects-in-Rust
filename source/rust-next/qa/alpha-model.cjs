'use strict';
// Verify the packaged client/worker boundary, not just the pure resize function.
const fs=require('fs'),p=require('path'),a=require('node:assert/strict'),crypto=require('crypto');
const [proof,workspace,nodeFile]=process.argv.slice(2),run=p.resolve(workspace);
a.equal(p.basename(proof),'x2');a.match(p.basename(run),/^alpha-worker-[a-z0-9-]+$/);
a.ok(!fs.existsSync(run));fs.mkdirSync(run);
const dev=p.resolve(__dirname,'../Dove'),root=p.join(run,'Dove'),jobs=p.join(run,'本地 德芙画面');
fs.mkdirSync(root);fs.mkdirSync(jobs);
for(const k of ['js','wasm'])fs.cpSync(p.join(dev,k),p.join(root,k),{recursive:true,force:false,errorOnExist:true});
const f=p.join(root,'bin/win/node/node.exe');fs.mkdirSync(p.dirname(f),{recursive:true});fs.copyFileSync(nodeFile,f,fs.constants.COPYFILE_EXCL);
const load=f=>require(p.join(root,'js',f)),vision=load('vision-engine.cjs').open(),worker=load('vision-client.cjs'),stills=load('stills.js'),png=load('png.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(p.join(proof,f));
const data=JSON.parse(read('results.json'));
async function runCases(){
 const all=[];let lastPid=null;
 for(const bits of [8,16,32])for(const alpha of ['straight','black-v1']){
  const id='Dove_alpha'+bits+(alpha==='straight'?'s':'b'),dir=p.join(jobs,id),gain=bits===32?10:1;fs.mkdirSync(dir);
  const refs=[];
  for(const [i,mode] of ['half','edge','opaque'].entries()){
   const q=read('b'+bits+'-'+mode+'-raw.png');a.equal(sha(q),data.find(t=>t.bits===bits&&t.mode===mode).raw);
   const frame=png.decode(q);frame.rawAlpha=alpha;fs.writeFileSync(stills.frameFile(dir,i),q,{flag:'wx'});
   const ref=stills.shrink(frame,193,81,gain),actual=vision.resize(frame,193,81,gain);
   a.deepEqual(actual,ref);
   if(mode==='half'){
    const white=vision.resize(frame,384,192,gain)[(96*384+95)*3];
    if(alpha==='black-v1')a.ok(Math.abs(white-128)<=1);else a.ok(Math.abs(white-64)<=1);
   }
   refs.push({mode,input:sha(q),reference:sha(ref)});
  }
  const res=await worker.prepare({dir,id,size:[384,192],small:[193,81],first:0,last:2,stillFrames:[0,1],fps:30,gain,rawAlpha:alpha});
  const s=worker.status();
  for(const [i,file] of [res.a,res.b].entries()){
   const output=png.decode(fs.readFileSync(file));
   a.equal(output.channels,3);a.equal(sha(output.data),refs[i].reference);
  }
  if(lastPid!==null)a.equal(s.pid,lastPid);lastPid=s.pid;
  all.push({bits,alpha,refs,worker:s.pid,ms:s.stats.at(-1).ms});
 }
 for(let i=0;i<all.length;i+=2){
  a.notEqual(all[i].refs[0].reference,all[i+1].refs[0].reference);a.notEqual(all[i].refs[1].reference,all[i+1].refs[1].reference);
  a.equal(all[i].refs[2].reference,all[i+1].refs[2].reference);
 }
 console.log('jobs',all.length,'source cases',all.length*3,'worker',lastPid,'wasm',vision.sha);
 fs.writeFileSync(p.join(run,'results.json'),JSON.stringify({wasm:vision.sha,script:sha(fs.readFileSync(__filename)),inputs:all},null,2),{flag:'wx'});
}
runCases().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>worker.close());
