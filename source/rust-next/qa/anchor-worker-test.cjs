'use strict';
// Local end-to-end transport test. Use a separate worker, never contact CEP.
// node qa/anchor-worker-test.cjs <portable runtime folder> <new local sandbox> [path to captured pair]
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),a=require('node:assert/strict');
const root=p.resolve(__dirname,'../Dove'),[runtime,output,real]=process.argv.slice(2);
const png=require(p.join(root,'js/png.js')),stills=require(p.join(root,'js/stills.js'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const record={started:new Date().toISOString(),files:{},results:[]};
a.ok(runtime&&output&&!fs.existsSync(output));
const stage=p.resolve(output),bin=p.join('bin','win','node','node.exe');
fs.mkdirSync(stage,{recursive:false});
for(const file of [bin,'wasm/vision.wasm',...fs.readdirSync(p.join(root,'js')).filter(s=>/\.c?js$/.test(s)).map(s=>p.join('js',s))]){
 const f=p.join(file===bin?runtime:root,file),d=p.join(stage,file);
 a.ok(fs.lstatSync(f).isFile());fs.mkdirSync(p.dirname(d),{recursive:true});
 fs.copyFileSync(f,d,fs.constants.COPYFILE_EXCL);
 const hash=sha(fs.readFileSync(f));a.equal(sha(fs.readFileSync(d)),hash);record.files[file]=hash;
}
function pattern(w,h,dx,dy,fade){
 const bytes=Buffer.alloc(w*h*4);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const x=i-dx-w/2,y=j-dy-h/2,k=(j*w+i)*4;
  const t=Math.min(1,Math.max(0,(28-Math.hypot(x,y))/10));
  const v=Math.round((114+55*Math.sin(x*.32+y*.19)+46*Math.cos(y*.22-x*.14)+(x>3&&x<14&&y<0?26:0))*t);
  bytes[k]=v;bytes[k+1]=v;bytes[k+2]=Math.floor((v+40*t)*.8);bytes[k+3]=fade?0:255;
 }
 return png.encode(w,h,'rgba',bytes);
}
const W=288,H=192,id='Dove_motionprobe1',dir=p.join(stage,'锚点 对照 德芙画面',id);
fs.mkdirSync(dir,{recursive:true});
const f=i=>stills.frameFile(dir,i);
for(const [n,b] of [[60,pattern(W,H,0,0,false)],[61,pattern(W,H,22,-12,false)],[62,pattern(W,H,22,-12,true)]])fs.writeFileSync(f(n),b,{flag:'wx'});
const q={dir,id,size:[W,H],small:[W,H],first:59,last:63,stillFrames:[60,61],fps:30,gain:1,anchor:[.5,.5],sessionKey:'owner-1/project-1',rawAlpha:'straight'};
const client=require(p.join(stage,'js/vision-client.cjs'));
let active;
async function run(tag,query,code){
 const t=performance.now(),log={tag,progress:[]};record.results.push(log);
 try{
  const r=await client.anchors({...query,progress:(...items)=>{log.progress.push(items);if(query.progress)query.progress(...items);}});
  log.read=r;log.elapsed=performance.now()-t;log.pid=client.status().pid;
  if(!active)active=log.pid;
  a.ok(active&&active===log.pid&&r&&/^[a-f0-9]{64}$/.test(r.sha));
  a.ok(!code);return r;
 }catch(e){
  log.error=[e.code,e.message];if(code){a.equal(e.code,code);return;}
  throw e;
 }
}
async function main(){
 const answer=await run('synthetic',q),v=answer.found;
 a.equal(v.length,12);a.equal(v[0],0);a.ok(Math.abs(v[5]*W-22)<1&&Math.abs(v[6]*H+12)<1);
 const verify={...q,verify:answer.sha};a.equal((await run('verify',verify)).confirmed,true);
 for(const patch of [{sessionKey:'owner-2'},{anchor:[.1,.5]},{rawAlpha:'black-v1'},{gain:2},{stillFrames:[60,62]}])
  await run('stale-'+Object.keys(patch)[0],{...verify,...patch},'SMOOTH_INPUT');
 for(const patch of [{anchor:[-.1,.5]},{stillFrames:[60,60]},{stillFrames:[61,60]},{small:[200,200]}])
  await run('invalid-'+Object.keys(patch)[0],{...q,...patch},'SMOOTH_INPUT');
 a.notEqual((await run('transparent',{...q,stillFrames:[60,62]})).found[0],0);
 fs.writeFileSync(f(61),pattern(W,H,-17,18,false));
 await run('replaced-image',verify,'SMOOTH_INPUT');
 let stop=false;
 await run('cancel',{...q,stopped:()=>stop,progress:()=>{stop=true;}},'CANCELLED');
 a.equal(client.status().busy,false);
 const after=await run('reentry',q);
 a.notEqual(after.sha,answer.sha);a.equal(after.found[0],0);
 if(real){
  const stillFrames=[60,61];
  const actual={...q,id:p.basename(real),dir:real,first:55,last:66,stillFrames,size:[2160,3840],small:[540,960],fps:30000/1001,rawAlpha:'black-v1'};
  record.inputs=stillFrames.map(i=>sha(fs.readFileSync(stills.frameFile(real,i))));
  const test=await run('live-pair',actual);
  a.equal(test.found.length,12);
  a.ok((await run('live-verify',{...actual,verify:test.sha})).confirmed);
  a.deepEqual(record.inputs,stillFrames.map(i=>sha(fs.readFileSync(stills.frameFile(real,i)))));
 }
 const status=client.status();
 a.ok(status.stats.every(s=>!s.models&&s.kind==='anchors'&&s.sha===record.files['wasm/vision.wasm']));
 record.stats=status.stats;
 record.passed=true;
 console.log({passed:true,n:record.results.length,pid:active,stats:status.stats.map(x=>Math.round(x.ms)),live:record.results.find(l=>l.tag==='live-pair')?.read.found});
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 client.close();fs.writeFileSync(p.join(stage,'proof.json'),JSON.stringify(record,null,2),{flag:'wx'});
});
