'use strict';
// The input copies never leave the local machine. Model statistics come from
// the actual completed helper, not from the planned number of jobs.
const fs=require('fs'),p=require('path'),crypto=require('crypto'),cp=require('child_process'),assert=require('assert/strict');
const [fixture,prev,base,root,report,backend='auto',test='both']=process.argv.slice(2);
const P=require('../Dove/js/png.js'),V=require('../Dove/js/vision-engine.cjs').open();
const bin=p.join(base,'bin/win'),node=p.join(bin,'node/node.exe'),ort=p.join(bin,'ort/node_modules/onnxruntime-node');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
assert(!fs.existsSync(root)); fs.mkdirSync(root,{recursive:true});
const input=p.join(root,'frames');fs.mkdirSync(input);
const pad=i=>String(i).padStart(4,'0'),frame=i=>p.join(input,'a_'+pad(i)+'.png');
let data={input:[],backend,worker:sha(node),model:{},outputs:[],stats:{},timing:[],start:new Date().toISOString()};
assert(!fs.existsSync(report));
const checkpoint=()=>fs.writeFileSync(report,JSON.stringify(data,null,1));
for(let i=0;i<24;i++){
 const file=p.join(fixture,'raw-'+(55+i%12)+'.png'),img=i<12?P.decode(fs.readFileSync(file)):null;
 if(img)fs.writeFileSync(frame(i),P.encode(576,1024,'rgb',V.resize(img,576,1024,1)),{flag:'wx'});
 else fs.copyFileSync(frame(i%12),frame(i),fs.constants.COPYFILE_EXCL);
 data.input.push({i,file:p.basename(file),sha:sha(file),scaled:sha(frame(i))});
}
assert.equal(new Set(data.input.map(r=>r.scaled)).size,12);checkpoint();
function execute(mode,version){
 const script=version==='baseline'?p.join(prev,'Dove/js/roto-win.js'):p.join(__dirname,'../Dove/js/roto-win.js');
 const depth=mode==='depth',model=p.join(bin,'model',depth?'depth-anything-v2-small.onnx':'isnet-general-use.onnx');
 const dir=p.join(root,version+'-'+mode);
 fs.mkdirSync(dir);
 data.model[mode]=sha(model);
 const args=[script,mode,'--in',input,'--out',dir,'--count','24','--sides','a','--fields','0','--ort',ort,'--model',model,'--backend',backend];
 const begin=performance.now(),run=cp.spawnSync(node,args,{windowsHide:true,cwd:p.dirname(node),encoding:'utf8',timeout:400000,maxBuffer:1048576});
 const t=performance.now()-begin;
 if(run.error||run.status!==0)throw Error([run.error,run.status,run.stdout.slice(-700),run.stderr.slice(-400)].join(' '));
 const info=JSON.parse(fs.readFileSync(p.join(dir,depth?'depth.json':'seg.json')));
 const list=Array.from({length:24},(_,i)=>sha(p.join(dir,(depth?'depth_':'amask_')+pad(i)+'.png')));
 data.timing.push({mode,version,backend:info.backend,wallMs:t,engineMs:info.ms,frames:list});
 if(version!=='baseline'){
   assert.equal(info.vision.inferences,12);assert.equal(info.vision.hits,12);data.stats[mode]=info.vision;
 }
 console.log(mode,version,info.backend,Math.round(t),JSON.stringify(info.vision||{}));checkpoint();
 return list;
}
for(const mode of test==='both'?['segment','depth']:[test]){
 const a=backend==='auto'?execute(mode,'baseline'):null,b=execute(mode,'rust');
 const diff=a&&a.map((x,i)=>x===b[i]?null:i).filter(x=>x!==null);
 data.outputs.push({mode,diff,repeated:b.map((x,i)=>i>=12&&b[i-12]!==x?i:null).filter(x=>x!==null)});
 console.log(mode,'different from R26',diff); checkpoint();
}
data.end=new Date().toISOString();checkpoint();