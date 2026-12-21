'use strict';
// The native layer opacity is held fixed for all variants of each card.
// Premultiplied colour and alpha are measured independently on the grey
// plateau. The original Venetian Blinds step is an isolated control only.
const {A,fs,path,sha,read,child}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const {load}=require('./legacy-faultline-report.cjs'),{identify}=require('./legacy-bpc-metric.cjs');
const average=v=>v.reduce((n,x)=>n+x,0)/v.length,round=x=>+x.toFixed(7);
function pattern(values,pitch){
 A.ok(values.length>0&&values.length%pitch===0&&[2,6].includes(pitch));
 const phase=Array.from({length:pitch},(_,i)=>average(values.filter((_,j)=>j%pitch===i)));
 const lo=Math.min(...phase),hi=Math.max(...phase),L=phase.indexOf(lo),H=phase.indexOf(hi);
 let repeats=0,total=0;
 for(let i=0;i<values.length;i+=pitch){
  if(values[i+H]-values[i+L]>.03*Math.max(hi,1/255))repeats++;total++;
 }
 const span=hi>0?(hi-lo)/hi:0;
 return {phase:phase.map(round),contrast:round(span),consistent:round(repeats/total),seen:hi>.001&&span>.035&&repeats>=.8*total};
}
function raster(img,pitch){
 A.equal(img.width,384);A.equal(img.height,192);const peak=img.depth===16?65535:255;
 const row=[],col=[];let holes=0;
 for(let y=24;y<168;y++)for(let x=120;x<168;x++){
  const b=(y*384+x)*img.channels,a=img.channels===4?img.data[b+3]/peak:1;
  const c=(.2126*img.data[b]+.7152*img.data[b+1]+.0722*img.data[b+2])/peak;
  const entry=[a,c,a>0?c/a:0];if(a===0)holes++;
  (row[y-24]||(row[y-24]=[])).push(entry);(col[x-120]||(col[x-120]=[])).push(entry);
 }
 function check(rows){
  const probe=k=>pattern(rows.map(v=>average(v.map(r=>r[k]))),pitch);
  return {alpha:probe(0),premultiplied:probe(1),colour:holes?null:probe(2)};
 }
 return {holes,row:check(row),column:check(col)};
}
function audit(run,key){
 const verified=load(run,key);A.equal(verified.group,'faultline-crt');A.equal(verified.frames,92);
 const at=x=>child(verified.root,x),q=read(at('summary.json')),checks=[],issues=[];
 for(const item of q.items){
  const {type,bits,observation}=item,pitch=type==='gl-crt-phosphor'?6:2;
  A.equal(observation.pitch,pitch);A.equal(item.frames.length,19);
  for(const f of item.frames){
   const test=raster(identify(at(f.file),f.bytes).image,pitch),r=test.row,d=f.delta;
   const row={bits,type,pitch,key:f.key,choice:f.choice,file:f.file,sha:f.sha,opacity:f.opacity,settings:f.settings,
    test,loss:d.solidLoss,halfError:f.mode==='half'?d.overOneCode:null,min:d.min,max:d.max};
   checks.push(row);
   if(f.choice==='off')A.ok(!d.different&&!d.rgbMAE8);
   if(['append','line'].includes(f.choice)){
    const flags=[];
    if(f.mode==='opaque'&&d.solidLoss)flags.push('不透明底有损失');
    if(f.mode==='half'&&d.overOneCode)flags.push('半透明变化');
    if(!r.colour?.seen)flags.push('未测出稳定的隔行明暗');
    if(r.alpha.seen)flags.push('Alpha 也存在周期');
    if(flags.length)issues.push({file:f.file,flags});
   }
  }
 }
 return {key,frames:verified.frames,host:verified.host,session:verified.session,checks,issues,flags:verified.flags,hashes:verified.hashes};
}
function main(){
 const [run,key]=process.argv.slice(2),r=audit(run,key);
 const md=['# 显像管隔行专项','',
 '只重建旧版百叶窗步骤。4.0 与 5.0 采用 2 像素间距，5.1 采用 6 像素间距与 1 像素羽化。各方案保持相同外层不透明度。full 为当前完整效果，blinds 为旧步单独测试，line 为分行曝光，append 为当前效果加分行曝光。','',
 '对 48×144 像素灰片逐行取样，分别读预乘颜色、覆盖和可恢复的非预乘亮度。低于 3.5% 的相位差或少于 80% 的周期保持同向，不计为稳定隔行。透明为零时无法据预乘颜色恢复亮度。','',
 '|位深|效果|条件|间距|分行亮度差|重复占比|横列差|覆盖相位差|不透明底漏出|',
 '|---|---|---|---:|---:|---:|---:|---:|---:|'];
 for(const q of r.checks.filter(v=>v.key==='peak')){
  const a=q.test.row;
  md.push('|'+[q.bits,q.type,q.choice,q.pitch,a.colour?.contrast??'—',a.colour?.consistent??'—',q.test.column.colour?.contrast??'—',a.alpha.contrast,q.loss].join('|')+'|');
 }
 md.push('','拍摄 '+r.frames+' 帧。原始试验告警 '+r.flags.length+' 条，候选独立复查 '+r.issues.length+' 条。','');
 const docs={'扫描线复核.md':md.join('\n'),'颜色与覆盖.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
 const dest=path.join(out,'隔行-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),verify=process.argv.includes('--check');
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [k,t]of Object.entries(docs)){const f=path.join(dest,k);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(t));else fs.writeFileSync(f,t,{flag:'wx'});}
 console.log(dest,r.issues.length);
}
module.exports={raster,pattern,audit};if(require.main===module)main();
