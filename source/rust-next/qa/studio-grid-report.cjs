'use strict';
// Aggregate numeric evidence only. These are explicit QA triage thresholds,
// never a change to the contractual acceptance criteria or an AE request.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {target,scales,cards,levels,frames}=require('./studio-grid.cjs');
const read=name=>JSON.parse(fs.readFileSync(path.join(target,name),'utf8'));
const save=(name,data)=>fs.writeFileSync(path.join(target,name),data);
const sum=values=>values.reduce((a,b)=>a+b,0);
const avg=values=>sum(values)/values.length;
const rounded=(v,d=6)=>Number(v.toFixed(d));
const pct=(v,d=3)=>(100*v).toFixed(d)+'%';
const quantile=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
const thresholds={width:120,height:214,firstMAE:.25,firstWorst:.5,firstAbsRatioPP:.2,firstP99Upper:2,
 fullMAE:1,fullP99Upper:12,fullFractionAbove8:.02};
function aggregate(data,selector){
 a.equal(data.source.engine,selector.engine);
 a.deepEqual(data.cards.map(c=>c.tag),cards);
 const scopes=[],picks=[];
 for(const card of data.cards){
  const {tag,name,probes,now}=card;
  const metric=(rows,k,level,key)=>rows.filter(r=>r.k===k&&r.level===level).map(r=>r[key]);
  const ratio=(rows,k,key)=>sum(metric(rows,k,1,key))/sum(metric(rows,k,100,key));
  const old4k=ratio(probes,1,'observedStrength'),new4k=ratio(now,1,'referenceStrength');
  const rows=[];
  for(const k of scales){
   const {w,h,exact}=probes.find(p=>p.k===k);
   const m=(level,key)=>metric(probes,k,level,key);
   const trial=ratio(probes,k,'observedStrength'),reference=ratio(probes,k,'referenceStrength'),newRef=ratio(now,k,'referenceStrength');
   const entry={tag,name,k,w,h,exact,old4k:rounded(old4k,9),new4k:rounded(new4k,9),oldActual:rounded(trial,9),
    oldRef:rounded(reference,9),newRef:rounded(newRef,9),oldRatioDeltaPP:rounded((trial-old4k)*100),
    oldVsRefPP:rounded((trial-reference)*100),newRefVs4kPP:rounded((newRef-new4k)*100),
    firstMAE:rounded(avg(m(1,'meanAbsError'))),firstWorst:rounded(Math.max(...m(1,'meanAbsError'))),
    firstP99Upper:Math.max(...m(1,'p99Upper')),firstAbove8:Math.max(...m(1,'fractionAbove8')),
    fullMAE:rounded(avg(m(100,'meanAbsError'))),fullWorst:rounded(Math.max(...m(100,'meanAbsError'))),
    fullP99Upper:Math.max(...m(100,'p99Upper')),fullAbove8:Math.max(...m(100,'fractionAbove8')),
    ms1:sum(m(1,'ms')),ms100:sum(m(100,'ms'))};
   const t=thresholds;
   entry.geometry=entry.exact&&w>=t.width&&h>=t.height;
   entry.firstOK=entry.geometry&&entry.firstMAE<=t.firstMAE&&entry.firstWorst<=t.firstWorst&&
    entry.firstP99Upper<=t.firstP99Upper&&Math.abs(entry.oldRatioDeltaPP)<=t.firstAbsRatioPP;
   entry.fullOK=entry.firstOK&&entry.fullMAE<=t.fullMAE&&entry.fullP99Upper<=t.fullP99Upper&&entry.fullAbove8<=t.fullFractionAbove8;
   rows.push(entry);scopes.push(entry);
  }
  const choice=key=>rows.filter(r=>r[key]).sort((a,b)=>b.k-a.k)[0].k;
  const suffix=key=>rows.filter(r=>rows.every(z=>z.k>r.k||!z.geometry||z[key])&&r.geometry).sort((a,b)=>b.k-a.k)[0].k;
  const unchanged=Array.isArray(card.checks)&&card.checks.length?card.checks.every(f=>!f.raw.pixels&&!f.raw.alpha&&f.levels.every(l=>!l.delta.pixels&&!l.delta.alpha)):null;
  picks.push({tag,name,unchanged,old4k,new4k,first:choice('firstOK'),both:choice('fullOK'),stableFirst:suffix('firstOK'),
    stableBoth:suffix('fullOK'),minFirstList:rows.filter(r=>r.firstOK).map(r=>r.k),minBothList:rows.filter(r=>r.fullOK).map(r=>r.k)});
 }
 const all=scales.map(k=>{
  const rows=scopes.filter(r=>r.k===k),s=rows[0],times=data.cards.flatMap(c=>c.probes.filter(p=>p.k===k).map(p=>p.ms));
  a.equal(times.length,42);
  const worst=field=>rows.slice().sort((a,b)=>b[field]-a[field])[0];
  return {k,w:s.w,h:s.h,exact:s.exact,geometry:s.geometry,first:rows.filter(r=>r.firstOK).length,both:rows.filter(r=>r.fullOK).length,
   firstWorst:worst('firstMAE').firstMAE,firstName:worst('firstMAE').name,fullWorst:worst('fullMAE').fullMAE,fullName:worst('fullMAE').name,
   maxRatioPP:Math.max(...rows.map(r=>Math.abs(r.oldRatioDeltaPP))),medianMs:quantile(times,.5),p95Ms:quantile(times,.95)};
 });
 const smallest=key=>Math.max(...all.filter(r=>r[key]===7).map(r=>r.k));
 const minimumRatio=Math.max(...all.filter(r=>r.geometry&&r.maxRatioPP<=thresholds.firstAbsRatioPP).map(r=>r.k));
 const result={engine:selector.engine,thresholds,all,picks,scopes,minimumRatio,minimumFirst:smallest('first'),minimumBoth:smallest('both')};
 a.equal(result.scopes.length,105);return result;
}
function human(data,selector,result){
 const {all,scopes,picks}=result,find=(id,k)=>scopes.find(q=>q.tag===id&&q.k===k);
 const dim=k=>{const r=all.find(r=>r.k===k);return r.w+' × '+r.h;};
 const pip=k=>find('pip',k),sample=selector.cases.find(c=>c.bpc===8&&c.k===18),proof=sample.proof;
 const current=selector.cases.filter(c=>c.k===18);
 const allSame=picks.filter(c=>c.unchanged).length;
 const rows=[
 '# 德芙预览尺寸的数字复核','',
 '## 可用结论','',
 '这组竖版 2160 × 3840 镜头若要覆盖至少 120 × 214 内容像素，15 档中最小的整除光栅为 **135 × 240，降采 16 倍**。108 × 192 也整除，但低于该内容下限。18、9、7 倍所需宽高有取整，不能当成等比整除样本。','',
 '画中画 1% 的三帧变化合计除以满档合计，AE407 的 120 × 214 为 '+pct(pip(18).oldActual,2)+'，135 × 240 为 '+pct(pip(16).oldActual,2)+'，4K 为 '+pct(pip(1).oldActual,2)+'。同尺寸的 4K 面积缩小参考分别为 '+pct(pip(18).oldRef,3)+' 和 '+pct(pip(16).oldRef,3)+'。','',
 '若只要求 7 卡首档占比与各自 4K 结果相差不超过 0.2 个百分点，满足这一条件的最小整除档为 **'+dim(result.minimumRatio)+'**。另查首档局部误差后的共同最小档为 **'+dim(result.minimumFirst)+'**，同时满足满档边缘观察阈值的最小档为 **'+dim(result.minimumBoth)+'**。这些是这批素材的排查线。不能由此断定人眼无差别、其他分辨率或新 AE 版本也适用。','',
 '建议先用 135 × 240 预览画中画、轮毂开窗、横缝展开和亮部先行的首档趋势。切片错位、时间切片和数据错帧可优先复测 540 × 960 的峰帧，用 1080 × 1920 检查细部。满档使用 135 × 240 时，亮部先行最坏一帧的误差 P99 上界为 '+find('bright',16).fullP99Upper+'，切片错位为 '+find('slices',16).fullP99Upper+'。细节判断不能只凭缩略图或整幅平均值。','',
 '## 文件与工况','',
 '- 只读复核 R26 内容号 1998a2e0、AE407 的 1,260 份 PNG 与原始回执。7 卡 × 15 档 × 59、61、63 帧 × 原图、归零、1%、100%。全部核对 SHA-256、PNG 终块、尺寸与格式。归零逐字节相同或解码 RGBA 后无差异。历史六档 252 组的三项指标逐项复算，绝对差低于 0.000001。','- 另读 AE501 内容号 71519ccc 的 87 份已完成 4K 图。含三张同帧原片和 7 卡 × 三时刻 × 归零、1%、100%、首次满档。开始与结束做双重哈希。当前归零逐像素回原，首次满档与强度扫回 100% 一致。7 卡中有 '+allSame+' 卡的原片、1%、满档均与 AE407 对应 4K 图逐像素相同。','- AE501 的 15 档为缩小 4K 差分的计算参考。实际 AE 小图证据来自 AE407。没有给真实 AE 发送请求，也没有对当前构建做小图实拍。','- 数据表的 630 个旧实拍比较值与 630 个当前对照值来自 7 卡 × 15 档 × 三时刻 × 两个强度。输出仅含数字与文件指纹。','',
 '## 各卡最小观察尺寸','',
 '|卡片|120 × 214 首档占比|135 × 240 首档占比|AE407 4K|AE501 4K|135 × 240 首档 / 满档误差|轻量观察|同时看满档|4K 同像素|',
 '|---|---:|---:|---:|---:|---:|---:|---:|---|',
 ...picks.map(c=>{const p=find(c.tag,16);return '|'+[c.name,pct(find(c.tag,18).oldActual),pct(p.oldActual),pct(c.old4k),pct(c.new4k),p.firstMAE.toFixed(3)+' / '+p.fullMAE.toFixed(3),dim(c.first),dim(c.both),c.unchanged?'是':'有差异'].join('|')+'|';}),'',
 '## 全部 15 档与历史耗时','',
 '|倍数|像素|整除|轻量通过数|同时通过数|首档最差均误差|满档最差均误差|比例最大偏差，百分点|取图中位 / P95，毫秒|',
 '|---:|---|---|---:|---:|---|---|---:|---:|',
 ...all.map(r=>'|'+[r.k,dim(r.k),r.exact?'是':'否',r.first,r.both,r.firstWorst.toFixed(3)+' '+r.firstName,r.fullWorst.toFixed(3)+' '+r.fullName,r.maxRatioPP.toFixed(3),r.medianMs+' / '+r.p95Ms].join('|')+'|'),'',
 '历史取图时长按每档 42 次记录池化，含不同卡、冷暖缓存与不同档位。它不能代表当前机器重复测量的时延分布，不能推导端到端提速倍数。','',
 '## 方法与排查线','',
 '每个 RGB 通道先算同帧效果减原片的有符号差分。按目标像素精确覆盖面积积分，以同尺寸真实 AE 效果差分减该参考。误差以 8 位编码单位计。首档占比为三帧 1% 绝对差合计除以三帧 100% 绝对差合计。P99 上界按剩余误差的绝对值向上取整后统计，取三帧中最差的一帧。','',
 '为避免单看平均值掩盖局部穿帮，采用以下排查线。单帧观察达线不代表成片验收通过。','',
 '- 先要求宽高整除且至少 120 × 214。轻量观察要求首档平均误差 ≤ 0.25，最差帧均误差 ≤ 0.5，最差 P99 上界 ≤ 2，对满档的首档占比与 4K 相差 ≤ 0.2 个百分点。','- 同时看满档增加平均误差 ≤ 1、最差 P99 上界 ≤ 12、单帧误差超过 8 的通道占比 ≤ 2%。这组阈值用于选择优先复核档位。最终逐像素归零、保存重开、关键边缘和运动仍按各自标准检验。','- 各卡逐档通过情况见 summary.json。分辨率越大并不保证误差单调下降。stableFirst 与 stableBoth 还要求所有更高分辨率的已测整除档一起通过。','',
 '## 实装求值与缺口','',
 '直接实例化记录在 selector.json 中的开发目录 engine.wasm。ABI '+selector.hello.data.abi+'。8、16、32 bpc 各 15 档，45 次 grid 临界预算成功、45 次少一字节拒绝、45 次 proof 调用已核对。没有运行 CEP 或操作 AE。','',
 '在 120 × 214 内容下限，8 bpc 返回 135 × 240，需要 '+sample.grid.bytes+' 字节。proof 的 grid 为 '+proof.grid.width+' × '+proof.grid.height+'，同时保留 factor 为 '+JSON.stringify(proof.factor)+'，exact 为 '+String(proof.exact)+'。原始因子与建议因子应单独核对。','',
 '|位深|当前 proof 字节|建议格按同帧数的字节|帧数|第一帧|',
 '|---:|---:|---:|---:|---:|',
 ...current.map(c=>'|'+[c.bpc,c.proof.memory,c.proof.grid.bytes*c.proof.frames.length,c.proof.frames.length,c.proof.frames[0]].join('|')+'|'),'',
 '## 实机补验建议','',
 '1. 记录捕获前后合成分辨率、时间、选层、工程代次、UID、参数摘要和回执。区分原始倍率与采集倍率。原片与效果应使用同一采集光栅，出错和取消也要核实恢复。低清光栅只服务预览。','2. 在当前冻结源上复拍 7 卡全 15 档。用 59、61、63 帧的 0%、1%、100% 优先复查画中画和两张开窗卡，再查切片、亮部和数据错帧的局部边缘。对比缩小的同次 4K 参考。','3. 按实际画面区宽高、像素长宽比与 DPR 重算需求。旋转到横向、奇数尺寸、不同位深和超预算时单独测试。保留已确认图并注明时间和刷新状态，避免把旧图当作最新值。','4. 分开测预取原片、图层提交、第一帧可见、循环填满及取消响应。用同一素材成对测冷暖缓存，至少记录十轮，保留每轮日志。','',
 '## 复核入口','',
 '在开发目录 rust-next 下运行 node qa/studio-grid.cjs，再运行 node qa/studio-grid-report.cjs。仅在可访问既有 AE407 与 AE501 对应素材的机器上运行。默认只使用已指定的试验目录。','',
 '原始数值在 [measurements.json](measurements.json)，选择器在 [selector.json](selector.json)，汇总在 [summary.json](summary.json)，逐卡交叉表在 [by-factor.csv](by-factor.csv)。'
 ];
 return rows.join('\n')+'\n';
}
if(require.main===module){
 const selector=read('selector.json'),data=read('measurements.json'),report=aggregate(data,selector);
 const keys=Object.keys(report.scopes[0]);
 const table=[keys,...report.scopes.map(row=>keys.map(k=>row[k]))];
 save('by-factor.csv','\ufeff'+table.map(row=>row.join(',')).join('\r\n')+'\r\n');
 save('summary.json',JSON.stringify(report,null,2)+'\n');
 save('预览尺寸复核.md',human(data,selector,report));
 console.log('first & both',report.minimumFirst,report.minimumBoth);
 console.table(report.picks.map(({tag,first,both,stableFirst,stableBoth,unchanged})=>({tag,first,both,stableFirst,stableBoth,unchanged})));
}
module.exports={aggregate,human};
