'use strict';
// Offline only. Usage with DOVE_LAB set: node qa/studio-rgb.cjs ae501 aac7bada hp3 hp4
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {sha,safeFile,json,floats,points,sample,compare}=require('./studio-rgb-codec.cjs');
const {open}=require('./studio-rgb-replay.cjs');
const receiptId=q=>q?JSON.stringify([q.type,q.id,q.uid,q.amount]):'raw';
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function source(run,content,label){
  A.match(run,/^ae[1-9][0-9]*$/);A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^[A-Za-z0-9_-]{1,28}$/);
  const lab=process.env.DOVE_LAB; A.ok(lab&&path.isAbsolute(lab),'Set DOVE_LAB to the local trial root');
  let dir=lab;
  for(const part of [run,'pending','bpc',content,label]){
    dir=path.join(dir,part);
    const s=fs.lstatSync(dir);A.ok(s.isDirectory()&&!s.isSymbolicLink());
  }
  return dir;
}
function receipts(dir,s){
  const files=fs.readdirSync(dir).sort(), frames=new Map(), samples=new Map(), spaces=new Set(),stamps=new Set();
  for(const name of files.filter(n=>/^\d+-(?:sample|frame|check)\.json$/.test(n))){
    const {request:r,data:d}=json(dir,name);
    A.equal(r.epoch,s.epoch);A.equal(r.session,s.session);A.equal(r.content,s.content);A.ok(same(r.proof,dir));
    A.deepEqual(r.ids,s.ids);A.deepEqual(d.target,r.target);
    if(r.op==='check'){
      A.equal(d.doc.epoch,s.epoch);A.equal(d.doc.session,s.session);A.equal(d.doc.bpc,r.beforeBits);A.equal(d.doc.id,s.ids.shot);
      spaces.add(JSON.stringify([d.doc.workingSpace,d.doc.linear]));continue;
    }
    A.equal(d.epoch,s.epoch);A.equal(d.bpc,r.beforeBits);A.equal(d.comp,s.ids.shot);A.equal(d.frame,r.frame);
    if(r.op==='frame'){
      A.equal(d.mode,r.mode); A.ok(same(r.output,d.output)&&same(path.dirname(d.output),dir));
      const key=path.basename(d.output);A.ok(!frames.has(key));frames.set(key,d);
    }else{
      A.equal(r.op,'sample');A.equal(d.bpc,32);A.equal(d.frame,18);A.deepEqual(d.points,r.points);
      A.ok(!stamps.has(r.stamp));stamps.add(r.stamp);
      const key=receiptId(d.target),record=samples.get(key)||{};
      for(const [k,v] of Object.entries(sample(r.stamp,d.points,d.text,d.error))){
        A.ok(!record[k]);record[k]=v;
      }
      samples.set(key,record);
    }
  }
  A.equal(spaces.size,1);A.equal(frames.size,s.frames);
  A.equal(files.filter(n=>n.endsWith('.png')).length,s.frames);
  A.equal(stamps.size,2*samples.size);
  return {frames,samples,space:JSON.parse([...spaces][0]),calls:stamps.size};
}
async function audit(run,content,label,replay){
  const dir=source(run,content,label),summaryBytes=safeFile(dir,'summary.json',16<<20),s=JSON.parse(summaryBytes);
  A.ok(s.restored&&!s.hold&&!s.cancelled&&!s.error&&same(s.proof,dir));A.equal(s.label,label);A.equal(s.run,run);
  A.equal(s.content,content);A.equal(s.rust.content,content);A.ok(s.epoch&&s.session);
  const journal=receipts(dir,s),rows=[],chunks=new Set(),color=new Set(),digests=[];
  let checked=0,diffBytes=0,diffFrames=0,diffMax=0,expectedBytes=0;
  for(const r of s.base.concat(s.items)){
    const id=r.type||'raw',bpc=r.bits;A.match(id,/^[a-z0-9_-]+$/);A.ok([8,16,32].includes(bpc));
    A.deepEqual(json(dir,'b'+bpc+'-'+id+'.json'),r);
    const target=r.target||null,gain=bpc===32?10:1;
    let peak=null,half=null;
    for(const q of r.frames){
      A.equal(q.file,'b'+bpc+'-'+id+'-'+q.key+'.png');
      const t=journal.frames.get(q.file); A.ok(t);journal.frames.delete(q.file);
      A.equal(t.bpc,bpc);A.equal(t.frame,q.frame); A.equal(t.mode,q.mode);
      A.deepEqual(t.target,q.key==='removed'?null:q.key==='zero'?{...target,amount:0}:target);
      const bytes=safeFile(dir,q.file);
      A.equal(bytes.length,q.bytes);A.equal(sha(bytes),q.sha);digests.push([q.file,q.sha]);
      const {image,js}=await replay.read(bytes);
      A.equal(image.depth,bpc===8?8:16);A.equal(image.depth,q.pngDepth);A.equal(image.channels,q.channels);
      chunks.add(image.chunks.join('/'));color.add(JSON.stringify(image.color));
      for(const [x,value] of Object.entries(q.samples)){
        const code=image.code(Number(x));
        for(let c=0;c<4;c++)A.ok(Math.abs(value[c]-code[c]/image.max)<0.00000001);
      }
      // hp3/hp4 contain original saveFrameToPng exports. Use the same
      // source marker now propagated through capture and smooth33.
      js.rawAlpha='black-v1';
      const proxy=replay.shrink(js,bpc,128,64);
      checked++;expectedBytes+=128*64*3;
      diffBytes+=proxy.diff.count;diffMax=Math.max(diffMax,proxy.diff.max);diffFrames+=Number(proxy.diff.count>0);
      if(q.key==='peak'){
        const full=replay.shrink(js,bpc,384,192);
        peak={file:q.file,sha:q.sha,pngDepth:image.depth,code:Object.fromEntries(Object.entries(points).map(([k,x])=>[k,image.code(x)])),
          samples:image.samples,proxy,full};
      }
      if(q.key==='half'){
        const legacy=replay.shrink({...js,rawAlpha:'straight'},bpc,128,64);
        half={samples:image.samples,proxy,legacy};
        if(id==='raw')for(const copy of [proxy.js,proxy.wasm]){
          A.ok(Math.abs(copy.white[0]-128)<=1,'black-premultiplied samples darkened twice');
        }
      }
    }
    A.ok(peak&&half);
    const actual=bpc===32?journal.samples.get(receiptId(target)):null;
    let numeric=null,picker=null;
    if(bpc===32){
      A.ok(actual);journal.samples.delete(receiptId(target));A.deepEqual(actual,r.float.values);
      A.deepEqual(Object.keys(actual).sort(),floats.slice().sort());
      numeric=compare(peak.samples,actual,gain);
      picker=replay.grid(floats.map(k=>actual[k]));
    }
    rows.push({id,bpc,gain,peak,half,actual,numeric,picker});
  }
  A.equal(checked,s.frames);A.equal(journal.frames.size,0);A.equal(journal.samples.size,0);
  return {run,content,label,ae:s.ae,summary:sha(summaryBytes),framesDigest:sha(JSON.stringify(digests)),
    space:journal.space,verified:checked,pickerProbes:journal.calls,chunks:[...chunks],profiles:[...color].map(v=>JSON.parse(v)),
    resize:{shape:[128,64],bytes:expectedBytes,diffBytes,diffFrames,diffMax},rows};
}
async function main(args){
  const [run,content,...labels]=args;
  A.ok(labels.length>0&&labels.length<=16&&new Set(labels).size===labels.length);
  const replay=open(),trials=[];
  for(const label of labels)trials.push(await audit(run,content,label,replay));
  const overlap=[];
  for(let i=1;i<trials.length;i++){
    for(const a of trials[0].rows){
      const b=trials[i].rows.find(v=>v.id===a.id&&v.bpc===a.bpc);if(!b)continue;
      overlap.push({a:trials[0].label,b:trials[i].label,bpc:a.bpc,id:a.id,
        samePeak:a.peak.sha===b.peak.sha,sameSamples:JSON.stringify(a.actual)===JSON.stringify(b.actual)});
    }
  }
  return {schema:'dove-rgb-readback/v2',node:process.version,rawAlpha:'black-v1',inputs:replay.sources,trials,overlap};
}
if(require.main===module)main(process.argv.slice(2)).then(v=>process.stdout.write(JSON.stringify(v,null,2)+'\n'))
  .catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={main,audit,source,receipts};
