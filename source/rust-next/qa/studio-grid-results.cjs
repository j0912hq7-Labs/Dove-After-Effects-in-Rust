'use strict';
// Numeric follow-up for completed pilot/full batches. Only previously
// acknowledged effects and a verified, independent raw image are accepted.
// node qa/studio-grid-results.cjs ae501 q1 [captureContent]
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),a=require('node:assert/strict');
const G=require('./studio-grid-host.cjs'),disk=require('./studio-assets.cjs'),verify=require('./studio-grid-files.cjs');
const metric=require('./studio-grid.cjs'),{aggregate}=require('./studio-grid-report.cjs'),png=require('../Dove/js/png.js');
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length,round=x=>+x.toFixed(7);
function analyze(folder,ctx,book,card,baseline){
 const record=verify.complete(folder,ctx,book,card);
 a.deepEqual(book.result(card,'finish'),{...record,id:book.result(card,'create').id});
 const probes=[],fourK=[],name=disk.pick(card)[0].name;
 function read(label,k,f){
  const step=G.key(label,k,f),r=book.result(card,step);
  const buf=fs.readFileSync(path.join(folder,card,step+'.png'));a.equal(disk.sha(buf),r.info.sha);
  const pic=png.decode(buf);
  a.deepEqual([pic.width,pic.height,pic.depth,pic.channels],[Math.ceil(2160/k),Math.ceil(3840/k),8,4]);
  return {rgba:pic.data,ms:r.observed?null:r.ms,sha:r.info.sha};
 }
 for(const f of G.frames){
  const raw=ctx.scales.map(k=>read('raw',k,f)),fi=ctx.scales.indexOf(1);a(fi>=0);
  fourK.push({frame:f,phase:'raw',sha:raw[fi].sha});
  for(const level of [1,100]){
   const label='n'+level,test=ctx.scales.map(k=>read(label,k,f));
   fourK.push({frame:f,phase:label,sha:test[fi].sha});
   const rows=ctx.scales.map((k,i)=>metric.stats(k,raw[i].rgba,test[i].rgba,test[i].ms));
   const result=metric.project(raw[fi].rgba,test[fi].rgba,rows);
   a.equal(result[fi].meanAbsError,0);
   for(const [i,row] of result.entries()){
    const prior=baseline?.probes.find(p=>p.k===row.k&&p.level===level&&p.f===f);
    const delta=prior?round(row.meanAbsError-prior.meanAbsError):null;
    let alpha=0;
    for(let j=3;j<raw[i].rgba.length;j+=4)if(raw[i].rgba[j]!==test[i].rgba[j])alpha++;
    probes.push({f,level,...row,alpha,meanErrorDeltaFrom407:delta});
   }
  }
 }
 const byFactor=ctx.scales.map(k=>{
  const scope=probes.filter(p=>p.k===k);
  const avg=(level,key)=>mean(scope.filter(p=>p.level===level).map(p=>p[key]));
  const ratio=key=>avg(1,key)/avg(100,key);
  const actual=ratio('observedStrength'),reference=ratio('referenceStrength');
  a(Number.isFinite(actual)&&Number.isFinite(reference),'zero contrast in full-strength frame set');
  const peak=scope.find(p=>p.f===61&&p.level===1);
  return {k,width:peak.w,height:peak.h,exact:peak.exact,firstRatio:round(actual),downsampledRatio:round(reference),
   deviationPP:round((actual-reference)*100),firstMAE:round(avg(1,'meanAbsError')),fullMAE:round(avg(100,'meanAbsError')),
   firstP99Upper:Math.max(...scope.filter(p=>p.level===1).map(p=>p.p99Upper)),
   fullP99Upper:Math.max(...scope.filter(p=>p.level===100).map(p=>p.p99Upper)),
   alphaChanges:scope.reduce((n,p)=>n+p.alpha,0)};
 });
 return {tag:card,name,record,probes,fourK,byFactor};
}
function table(report){
 const pct=v=>(v*100).toFixed(3)+'%';
 const summary=report.aggregate;
 const text=['# AE 预览光栅实拍复核','',
   '试验 '+report.run+'，采集构建 '+report.content+'，批次 '+report.tag+'。已确认 '+report.cards.length+' 张卡，每卡 '+report.scales.length+' 个光栅，59、61、63 帧。'+
   (summary?'7 张卡与 15 档均有实拍。':'仅报告已完成且有回执的组合。'),'',
   '首档占比按三帧绝对变化合计除以满档合计。参考值先在 4K 上计算 RGB 通道有符号差，再按覆盖面积缩小。误差为小图效果差分与缩小参考之间的平均绝对误差，单位为 8 位编码值。','',
   '|卡片|整除|像素|实拍首档占比|缩小参考占比|偏差，百分点|首档均误差|满档均误差|首档 / 满档 P99 上界|透明变化计数|',
   '|---|---|---|---:|---:|---:|---:|---:|---:|---:|'];
 for(const card of report.cards)for(const r of card.byFactor){
  text.push('|'+[card.name,r.exact?'是':'否',r.width+' × '+r.height,pct(r.firstRatio),pct(r.downsampledRatio),r.deviationPP.toFixed(3),
   r.firstMAE.toFixed(3),r.fullMAE.toFixed(3),r.firstP99Upper+' / '+r.fullP99Upper,r.alphaChanges].join('|')+'|');
 }
 text.push('','归零或 100% 恢复的逐像素差异共 '+report.issues.length+' 项。','');
 if(report.issues.length)text.push('需要复核 '+report.issues.join('、')+'。','');
 if(summary){
  const dim=k=>{const d=summary.all.find(x=>x.k===k);return d.w+' × '+d.h;};
  text.push('按原先明确的工程筛查线，7 卡首档比例偏差 ≤ 0.2 个百分点的共同最小档为 '+dim(summary.minimumRatio)+
   '。计入首档局部误差为 '+dim(summary.minimumFirst)+'，再计入满档局部误差为 '+dim(summary.minimumBoth)+'。具体阈值见 JSON 的 aggregate.thresholds。','');
 }
 text.push('直接实拍按测试脚本的指定倍率取样，不能据此认定用户界面实际应用了推荐档。需另核对首图、逐帧、按住原片、拖动与松手后的真实显示尺寸。','');
 return text.join('\n');
}
function report(cfg,tag){
 const folder=disk.child(cfg.output,['pending','studio-grid',cfg.content,tag]);
 const context=path.join(folder,'context.json');disk.regular(context);
 const ctx=disk.read(context);
 a.equal(ctx.run,cfg.run);a.equal(ctx.content,cfg.content);a.equal(ctx.tag,tag);
 a([G.pilot,G.scales].some(scales=>JSON.stringify(ctx.scales)===JSON.stringify(scales)));
 const book=G.journal(folder,ctx);a.deepEqual(book.pending(),[]);
 const source=path.join(metric.target,'measurements.json');
 const baseline=fs.existsSync(source)?disk.read(source):null;
 const result={run:ctx.run,tag,content:ctx.content,engine:ctx.engine,scales:ctx.scales,context:disk.sha(fs.readFileSync(context)),
  algorithm:disk.sha(fs.readFileSync(path.join(__dirname,'studio-grid.cjs'))),script:disk.sha(fs.readFileSync(__filename)),
  comparison:baseline?disk.sha(fs.readFileSync(source)):null,cards:[],issues:[],absent:[]};
 for(const card of G.all){
  if(!book.result(card,'finish')){result.absent.push(card);continue;}
  const row=analyze(folder,ctx,book,card,baseline?.cards.find(c=>c.tag===card));
  result.cards.push(row);result.issues.push(...row.record.issues.map(r=>card+'/'+r));
  console.log(card,row.byFactor.map(r=>r.k+' '+r.firstMAE).join(', '));
 }
 a(result.cards.length,'no confirmed captures');
 if(!result.absent.length&&ctx.scales.length===15){
  const cards=result.cards.map(c=>({...c,now:c.probes}));
  const derived=aggregate({source:{engine:ctx.engine},cards},{engine:ctx.engine});
  // Only the thresholds and native scores are shared with the historical
  // report. An in-session measurement is not a cross-build equality test.
  result.aggregate={thresholds:derived.thresholds,minimumRatio:derived.minimumRatio,
   minimumFirst:derived.minimumFirst,minimumBoth:derived.minimumBoth};
 }
 const home=disk.child(folder,['results',disk.sha(JSON.stringify(result)).slice(0,16)],true);
 for(const [name,data]of [['measurements.json',JSON.stringify(result,null,2)+'\n'],['复核.md',table(result)]]){
  const file=path.join(home,name);
  if(!fs.existsSync(file))fs.writeFileSync(file,data,{flag:'wx'});
  disk.regular(file);a.equal(fs.readFileSync(file,'utf8'),data);
 }
 console.log(home,result.issues.length,'pixel mismatches');
 if(result.issues.length)process.exitCode=1;
 return result;
}
module.exports={analyze,report,table};
if(require.main===module){
 try{os.setPriority(process.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
 const [id,tag,content]=process.argv.slice(2),cfg=disk.config(id);
 a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);if(content){a.match(content,/^[\da-f]{8}$/);cfg.content=content;}
 report(cfg,tag);
}
