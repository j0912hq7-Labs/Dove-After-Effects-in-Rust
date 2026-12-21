'use strict';
// Offline only. Read immutable, completed native captures. No contact with AE,
// no CEP staging and no production-file output.
// $env:DOVE_LAB='C:\DoveLab\RN20261219'
// node qa/legacy-visual.cjs ae501 b1 cef97d98 [--dry]
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),A=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),{make}=require('./studio-fixture.cjs');
const {ledger}=require('./studio-ledger.cjs'),{frameOf,validateClean,rawReference,origin}=require('./studio-atlas.cjs');
const {metric,displacement,signature,compare,round}=require('./legacy-visual-stat.cjs');
const {out}=require('../inventory/legacy-data.cjs');
const controls=[
 ['fx-gl-pixel-corrupt','fx-gl-arcade-8bit','看像素块尺度、边缘位移、色阶层次是否可辨。'],
 ['fx-gl-negative-pulse','fx-gl-strobe-flash','检查负片与闪白的反相、灰帧、亮部剪切。'],
 ['fx-ov-flash-pulse','fx-flash','比较中心和边角亮度、时长、色温与光晕。'],
 ['fx-ov-soft-focus','fx-blur','核对暗部保留、亮部光晕和边缘清晰度。'],
 ['fx-ov-prism-leak','fx-leak','看漏光位置、冷暖与移动方向。'],
 ['fx-ov-slice-band','fx-slices','确认条带分布和局部错位，检查画面边缘。'],
 ['fx-motion_datamosh','fx-gl-datamosh-gpu','看上一帧的残留与局部错位，注意纹理和边缘。'],
 ['fx-pixel_sort_drip','pixel-sort-melt','区分纵向排序、条带拖影和转场位移。'],
 ['fx-crt_phosphor_burn','fx-gl-crt-phosphor','比较弧面、磷光、行间亮度和扫描颗粒。'],
 ['fx-bitcrush_poster','fx-jpeg_dct_melt','比较色阶数、色块对齐和残差。'],
 ['fx-gl-cyber-tear','fx-gl-micro-jitter','检查不同强度下的撕裂方向、错行和频率。'],
 ['fx-rgb_prism_tear','fx-gl-prism-glitch','比较通道分离、色偏和几何畸变。']
];
const wanted=disk.cards.filter(p=>p.family||p.fx);
const digest=value=>disk.sha(JSON.stringify(value));
function session(run,tag,content){
 const cfg=disk.config(run);
 A.match(content,/^[a-f0-9]{8}$/);
 cfg.content=content;
 const folder=disk.locations(cfg,tag,false),file=path.join(folder,'context.json');
 disk.regular(file);const context=disk.read(file);
 A.equal(context.input,disk.inputDigest);A.equal(context.run,run);A.equal(context.tag,tag);A.equal(context.content,content);
 A.ok(context.epoch&&context.session);
 for(const hash of [context.rootSignature,context.originalSha])A.match(hash,/^[a-f0-9]{64}$/);
 const book=ledger(folder,context),inputs=disk.stage(cfg.output,false),card=disk.pick(context.raw)[0];
 const clean=book.receipt(context.raw,'create');
 validateClean(clean,make(cfg,tag,card,inputs).mark);
 const open=book.outstanding().map(o=>({id:o.card,step:o.step}));
 return {cfg,tag,inputs,folder,context,book,open,clean};
}
function readCard(take,entry){
 const {card,app}=entry,{target}=app,raw=rawReference(take);
 const frames=[],samples=[];
 A.ok(target.first>=0&&target.last<raw.length&&target.last-target.first===11);
 A.ok(target.peak>target.first&&target.peak<target.last);
 for(let i=target.first;i<=target.last;i++){
  const field=frameOf(take,card.id,'frame',i,target);
  const a=raw[i].rgb,b=field.rgb,near=Math.abs(i-target.peak)<=1;
  const m=metric(a,b,near);
  if(near)samples.push(...signature(a,b));
  frames.push({i,native:field.info.sha256,receipt:field.receipt,raw:raw[i].audit.native,
   translucent:field.translucent,transparent:field.transparent,...m,
   tracks:i===target.peak?displacement(a,b):null});
 }
 const apex=frames[target.peak-target.first],max=frames.reduce((p,f)=>p.mae>=f.mae?p:f);
 const watch=[];
 if(max.mae<1)watch.push('全窗平均差过小');
 if(apex.mae<.1*max.mae)watch.push('锚点差远小于最强帧');
 if(frames.some(f=>f.translucent>0))watch.push('出现额外透明');
 if(new Set(frames.map(f=>f.native)).size!==frames.length)watch.push('存在相同输出帧');
 if(Math.max(...frames.map(f=>f.clipDelta))>.1)watch.push('高亮剪切增加超过一成');
 if(frames.some(f=>f.edgeRatio!==null&&f.edgeRatio<.07))watch.push('纹理极弱');
 if(frames.some(f=>f.greenLevels<6))watch.push('有效绿阶不足六级');
 const data={id:card.id,name:card.name,group:card.family||'既有叠加',build:take.cfg.content,tag:take.tag,
  mark:entry.prepared.mark,apply:digest(app),comp:target.comp,layer:target.id,uid:target.uid,
  proof:JSON.parse(target.proof),first:target.first,last:target.last,peak:target.peak,
  strongest:max.i,peakMAE:apex.mae,maxMAE:max.mae,watch,frames};
 return {data,samples:Int16Array.from(samples)};
}
function comparePairs(entries){
 const pairs=[];
 for(let i=0;i<entries.length;i++){
  for(let j=i+1;j<entries.length;j++){
   let a=entries[i],b=entries[j];
   const control=controls.find(([f,g])=>f===a.data.id&&g===b.data.id||g===a.data.id&&f===b.data.id);
   if(!control&&a.data.group!==b.data.group)continue;
   if(a.data.peak!==b.data.peak)continue;
   if(control&&a.data.id!==control[0])[a,b]=[b,a];
   const v=compare(a.samples,b.samples);
   if(control||v.direction>=.94||v.difference<.5)pairs.push({a:a.data.id,b:b.data.id,peak:a.data.peak,control:control?.[2]||null,...v});
  }
 }
 return pairs.sort((a,b)=>Number(!!b.control)-Number(!!a.control)||(b.direction??-2)-(a.direction??-2));
}
function assess(take){
 const pending=[],invalid=[],entries=[];
 const raw=rawReference(take);
 for(const card of wanted){
  try{
   const entry=origin(take,card);
   if(entry)entries.push(readCard(take,entry));
   else pending.push(card.id);
  }catch(e){invalid.push({id:card.id,why:String(e.message).slice(0,240)});}
 }
 const {run,tag,content,input,rootSignature}=take.context;
 const counts={heritage:entries.filter(x=>x.data.group!=='既有叠加').length,controls:entries.filter(x=>x.data.group==='既有叠加').length,
  pending:pending.length,invalid:invalid.length,frames:entries.length*12};
 const algorithms=['legacy-visual','legacy-visual-stat','studio-assets','studio-ledger','studio-atlas','studio-fixture','studio-pixels'];
 return {run,tag,content,input,rootSignature,context:digest(take.context),counts,
  algorithms:Object.fromEntries(algorithms.map(x=>[x,disk.sha(fs.readFileSync(path.join(__dirname,x+'.cjs')))])),
  raw:raw.map(x=>x.audit),cards:entries.map(x=>x.data),pending,invalid,pairs:comparePairs(entries)};
}
function tables(q){
 const header=['内容号','批次','卡号','名称','分组','图层ID','合成帧','发力点','最高差帧','RGB平均绝对差','亮度变化','中心变化','边角变化','亮区变化','暗区变化','红减蓝变化',
  '增光中心X','增光中心Y','高亮剪切增量','边缘比','水平梯度','垂直梯度','绿通道有效级数','横向间距','纵向间距','横向规律度','纵向规律度','跟踪通过','有位移','接近搜索边界',
  '水平位移','垂直位移','位移离散量','额外透明像素','原帧SHA256','成片SHA256','回执SHA256'];
 const csv=[header];
 for(const r of q.cards)for(const f of r.frames)csv.push([q.content,q.tag,r.id,r.name,r.group,r.layer,f.i,r.peak,r.strongest,f.mae,f.all.meanY,f.center.meanY,f.corner.meanY,
  f.bright,f.shadow,f.warmth,f.lightX,f.lightY,f.clipDelta,f.edgeRatio,f.xSlope,f.ySlope,f.greenLevels,f.grid?.x.spacing,f.grid?.y.spacing,f.grid?.x.coherence,
  f.grid?.y.coherence,f.tracks?.supported,f.tracks?.changed,f.tracks?.boundary,f.tracks?.medianX,f.tracks?.medianY,f.tracks?.deviation,
  f.translucent,f.raw,f.native,f.receipt]);
 const pairs=[['卡号甲','卡号乙','共同锚点','变化方向余弦','差分间平均绝对距离','强度比甲除乙','看片重点'],
  ...q.pairs.map(p=>[p.a,p.b,p.peak,p.direction,p.difference,p.energyRatio,p.control])];
 const c=q.counts;
 const text=['# 普通模式画面结构抽查','',
  q.run+'　'+q.content+'　'+q.tag+'。已核 '+c.heritage+' / 63 张历史新增卡、'+c.controls+' / 5 张既有叠加，共 '+c.frames+' 张实机帧。未齐 '+c.pending+' 张，证据异常 '+c.invalid+' 张。',
  '',
  '只读本批次 640 × 360、30 帧每秒的两段汽车素材。逐帧比对同一合成时刻的 AE 原输出，先核回执、源帧对应、层身份、内容号与 PNG 摘要。缺帧及未回执项不参评。强度、插值和手改保护另测。',
  '',
  '统计用于定位需要看片的位置，不能认定效果等价、流畅、丝滑优于普通或 macOS 已通过。原片帧 0–17 与 18–35 分属两个镜头。转场产生的不同来源混合会影响几何和亮度解释。波动可能符合创作意图。',
  '',
  '## 如何读表','',
  '- 逐帧表的亮度、色温、边缘变化均相对于同帧原片。亮区用原片亮度大于 178 的像素，暗区用小于 73 的像素。剪切量用亮度至少 251 的占比变化。边缘比用相邻像素明度差总和相除。',
  '- 中心与四角在画面横纵标准化到 −1 至 1 后，取半径平方小于 0.08 和大于 1.25 的区域。增光中心以左上为原点，横纵均归一到 0–1。',
  '- 网格间距仅测锚点及相邻帧，取梯度投影的主频，规律度小于 0.13 留空。绿通道有效级数由直方图的信息熵换算，受素材本身影响。',
  '- 纹理跟踪仅测锚点。取稀疏的 13 × 13 小块，最大搜索位移 26 像素。相关性小于 0.78 或纹理不足的点无方向结论。接近搜索边界或支持数低时应回看原片。',
  '- 卡间表用共同锚点前、中、后三帧，取 80 × 45 个位置的 RGB 差分向量。列出指定对照和同组方向余弦至少 0.94 或采样平均距离不足 0.5 的卡对。零差向量对应的方向留空。近似度高需检查机制和画面，不能据此合并卡片。',
  '',
  '## 需进一步查看','',
  ...q.cards.filter(r=>r.watch.length).map(r=>'- '+r.name+'（'+r.id+'）　'+r.watch.join('、')+'。最大差在第 '+r.strongest+' 帧。'),
  '',
  '## 指定对照','',...q.pairs.filter(p=>p.control).map(p=>'- '+p.a+' 与 '+p.b+'　方向 '+(p.direction??'缺测')+'，采样距离 '+round(p.difference,2)+'。'+p.control),
  '',
  '## 未齐与证据异常','',q.pending.join('、')||'本批没有待补卡。',...q.invalid.map(p=>'- '+p.id+'　'+p.why),''];
 function escape(data){return '\ufeff'+data.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n')+'\r\n';}
 return {'逐帧.csv':escape(csv),'卡间对比.csv':escape(pairs),'抽查说明.md':text.join('\n'),'画面结构.json':JSON.stringify(q,null,2)+'\n'};
}
function record(q){
 const folder=path.join(out,'画面结构-'+q.run+'-'+q.content+'-'+q.tag+'-'+digest(q).slice(0,12));
 const files=tables(q);
 if(!fs.existsSync(folder))fs.mkdirSync(folder);
 const dir=fs.lstatSync(folder);A.ok(dir.isDirectory()&&!dir.isSymbolicLink());
 for(const [name,value] of Object.entries(files)){
  const file=path.join(folder,name);
  if(!fs.existsSync(file))fs.writeFileSync(file,value,{flag:'wx',flush:true});
  disk.regular(file);A.equal(fs.readFileSync(file,'utf8'),value,'mismatch '+name);
 }
 return folder;
}
if(require.main===module){
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 const [run,tag,content,mode]=process.argv.slice(2);
 A.ok(!mode||mode==='--dry');
 const q=assess(session(run,tag,content));
 console.log(q.counts);
 if(q.invalid.length){console.warn(q.invalid.slice(0,5));process.exitCode=1;}
 if(q.cards.length&&mode!=='--dry')console.log(record(q));
 else{tables(q);console.log('dry',q.pairs.length,'pairs');}
}
module.exports={session,readCard,comparePairs,assess,tables,record};
