'use strict';
// Read-only verification of the production panel display path. Only
// synthetic calibration charts, no file rewrite or AE transaction.
const A=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {source,receipts}=require('./studio-rgb.cjs');
const {sha,safeFile,json,decode}=require('./studio-rgb-codec.cjs');
const {open}=require('./studio-rgb-replay.cjs');
function profile(bits,opt={}){
  return {source:'saveFrameToPng',bpc:bits,gain:bits===32?10:1,space:'None',linear:false,
    blendGamma:null,gamma:null,engine:'',ocio:false,platform:'Windows',ae:'27.0x78',...opt};
}
function match(before,after,gain){
  for(const k of ['width','height','depth','channels'])A.equal(after[k],before[k]);
  const a=before.data,b=after.data,max=before.max,step=before.channels;
  let partial=0,transparent=0,clipped=0,worst=0,wrongAlpha=0;
  for(let k=0;k<a.length;k+=step){
    const alpha=step===4?a[k+3]:max;
    if(step===4&&b[k+3]!==alpha)wrongAlpha++;
    if(alpha===0)transparent++;
    else if(alpha<max)partial++;
    for(let ch=k;ch<k+3;ch++){
      const straight=alpha?a[ch]*gain/alpha:0;
      if(gain===10&&alpha&&a[ch]*gain>alpha+gain)clipped++;
      worst=Math.max(worst,Math.abs(Math.min(straight,1)*max-b[ch]));
    }
  }
  A.equal(wrongAlpha,0);A.ok(worst<=.500001,'round-trip channel error '+worst);
  return {partial,transparent,clipped,worst,wrongAlpha};
}
async function audit(run,content,label,replay){
  const dir=source(run,content,label),sum=json(dir,'summary.json');
  A.equal(sum.run,run);A.equal(sum.content,content);A.equal(sum.label,label);
  A.ok(sum.restored&&!sum.hold&&!sum.error&&!sum.cancelled);
  const {frames,space}=receipts(dir,sum);
  const records={},all=[];
  for(const item of sum.base.concat(sum.items)){
    const bp=item.bits,config=profile(bp,{ae:sum.ae,space:space[0],linear:space[1]});
    const row=records[bp]||(records[bp]={frames:0,pixels:0,same:0,converted:0,partial:0,transparent:0,
      clipped:0,worst:0,wrongAlpha:0,ms:[],base:{}});
    for(const q of item.frames){
      A.equal(frames.get(q.file).bpc,bp);frames.delete(q.file);
      const input=safeFile(dir,q.file); A.equal(q.sha,sha(input));
      const image=decode(input);
      const start=performance.now(),result=await replay.display(input,config),elapsed=performance.now()-start;
      const output=decode(result.bytes),diff=match(image,output,config.gain);
      A.equal(result.display.clipped,diff.clipped);
      A.equal(result.display.converted,bp===32||!!(diff.transparent+diff.partial));
      if(!result.display.converted)A.ok(result.bytes.equals(input));
      if(bp===32)A.match(result.display.note,/超白.*负值/);
      if(!item.type&&['peak','half','clear','edge'].includes(q.key)){
        row.base[q.key]={source:image.samples,shown:output.samples,display:result.display};
      }
      row.ms.push(elapsed);row.frames++;row.pixels+=image.width*image.height;
      row.same+=Number(result.bytes.equals(input));row.converted+=Number(result.display.converted);
      for(const key of ['partial','transparent','clipped','wrongAlpha'])row[key]+=diff[key];
      row.worst=Math.max(row.worst,diff.worst);
      all.push([q.file,q.sha,output.sha]);
    }
  }
  A.equal(frames.size,0);A.equal(sum.frames,all.length);
  for(const row of Object.values(records)){
    const sorted=row.ms.sort((a,b)=>a-b);
    row.ms={p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)]};
    A.equal(row.base.half.shown.white[3],row.base.half.source.white[3]);
    A.ok(row.base.half.shown.white[0]>.998);
  }
  return {run,content,label,ae:sum.ae,space,records,hash:sha(JSON.stringify(all))};
}
async function main(args){
  const [run,content,...labels]=args;
  A.ok(labels.length>0&&labels.length<=16&&new Set(labels).size===labels.length);
  const replay=open(),trials=[];
  for(const label of labels)trials.push(await audit(run,content,label,replay));
  return {schema:'dove-rgb-display/v1',node:process.version,bridge:replay.sources['js/frame-view.js'],trials};
}
if(require.main===module)main(process.argv.slice(2)).then(v=>process.stdout.write(JSON.stringify(v,null,2)+'\n')).catch(e=>{
  console.error(e.stack);process.exitCode=1;
});
module.exports={main,audit,profile,match};
