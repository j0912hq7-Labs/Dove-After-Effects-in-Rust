'use strict';
// Offline double-car stimulus from the two existing procedural, 36 frame shots.
// The original manifest and the derived digest remain separate in every receipt.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),pick=require('./studio-roto-select.cjs');
const pad=k=>String(k).padStart(4,'0'),digest=f=>disk.sha(fs.readFileSync(f));
function paired(out,make=false) {
  const dir=disk.child(out,['studio-twins-v1'],make),file=path.join(dir,'manifest.json');
  const entries=disk.source(),files={},rows=[];
  if(make)a(!fs.existsSync(file),'Existing pair manifest. Use check, not a second build.');
  else disk.regular(file);
  const declared=make?null:disk.read(file);
  for(const entry of entries){
    const side=entry.shot,index=entry.frame;
    a(['A','B'].includes(side));a(Number.isSafeInteger(index)&&index>=0&&index<36);
    const sub=disk.child(dir,[side],make),f=path.join(sub,side+'_'+pad(index)+'.png');
    if(index===0)files[side]=f.replace(/\\/g,'/');
    if(make)fs.writeFileSync(f,pick.pair(side,index),{flag:'wx'});
    disk.regular(f);
    rows.push({side,index,source:entry.sha256,sha256:digest(f)});
  }
  a.equal(rows.length,72);
  for(const side of ['A','B'])a.equal(fs.readdirSync(path.join(dir,side)).length,36);
  const manifest={base:disk.inputDigest,stimulus:'paired-mirror-v1',rows};
  if(make)disk.save(file,manifest);else a.deepEqual(manifest,declared);
  const hash=disk.sha(JSON.stringify(manifest));
  a.equal(hash,EXPECTED,'Unexpected paired stimulus');
  return {files,base:disk.inputDigest,pairDigest:hash};
}
const EXPECTED='569e582915cc0cf4e1aaf8fc734661b13ed0d71878c0d474dceae185b8060732';
async function model(wasm,base,folder,n) {
  a([12,18].includes(n));paired(base,false);
  fs.mkdirSync(folder);
  const root=path.join(folder,'now'),inDir=path.join(folder,'in'),outDir=path.join(folder,'out');
  fs.mkdirSync(inDir);fs.mkdirSync(outDir);
  const code=pick.stage(root,wasm),exe=pick.runtime(true);
  const runner=require(path.join(root,'js','roto-runner.js'));
  const used=[];
  for(const side of ['A','B'])for(let i=0;i<n;i++){
    const frame=18-n/2+i,k=side==='A'?Math.min(frame,17):Math.max(frame,18);
    const f=path.join(base,'studio-twins-v1',side,side+'_'+pad(k)+'.png');
    const dest=path.join(inDir,side.toLowerCase()+'_'+pad(i)+'.png');
    fs.copyFileSync(f,dest,fs.constants.COPYFILE_EXCL);
    a.equal(digest(dest),digest(f));used.push({side,i,k});
  }
  const picks={a:[.225,.53],b:[.774,.53]},t=performance.now();
  const report={scope:'simulated held cuts, Windows single-thread CPU only',n,used,picks,code,ok:false};
  try{
    const result=await runner.run({root,platform:'win32',cpu:true,exe,picks,fields:true,sides:'ab',
      job:{frames:n,job:'twins',inDir,outDir,dir:outDir}});
    report.ms=performance.now()-t;report.seg=result.seg;
    report.masks={};
    for(const side of ['a','b']){
      report.masks[side]=Array.from({length:n},(_,k)=>pick.metric(path.join(outDir,side+'mask_'+pad(k)+'.png')));
      for(const m of report.masks[side])a(m.pixels>50&&(side==='a'?m.right<.02:m.right>.98));
    }
    report.ok=true;console.log('ok',n,report.ms,result.seg.vision);
  }catch(e){report.message=e.message;report.code=e.code;throw e;}
  finally{disk.save(path.join(folder,'report.json'),report);}
}
module.exports={paired,model};
if(require.main===module){
 const [op,id,wasm,folder,n]=process.argv.slice(2),base=disk.config(id);
 a.equal(id,'ae501');
 if(op==='model')model(path.resolve(wasm),base.output,path.resolve(folder),Number(n)).catch(e=>{console.error(e);process.exitCode=1;});
 else{a(['make','check'].includes(op));console.log(paired(base.output,op==='make'));}
}
