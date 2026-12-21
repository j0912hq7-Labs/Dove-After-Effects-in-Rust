'use strict';
// Post-process a sealed native preview candidate. All imagery comes from
// the local procedural fixture. Read the corresponding immutable PNGs to
// measure missing alpha separately from the RGB presentation thumbnails.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const {layout,delta}=require('./studio-pixels.cjs'),{tick}=require('./studio-ledger.cjs');
const {sha}=disk;
function inspectAlpha(pic){
 const {width,height,depth,channels,data}=pic,max=depth===16?65535:255;
 a.deepEqual([width,height],[640,360]);a([8,16].includes(depth)&&[3,4].includes(channels));
 let min=max,maximum=channels===4?0:max,missing=0,zero=0,changed=0,under98=0,under90=0,under50=0,edge=0;
 let x0=width,y0=height,x1=-1,y1=-1;
 if(channels===4)for(let j=3;j<data.length;j+=4){
  const v=data[j];maximum=Math.max(maximum,v);if(v===max)continue;
  const u=(j-3)/4,x=u%width,y=Math.floor(u/width);
  if(x<5||y<5||x>=width-5||y>=height-5)edge++;
  min=Math.min(min,v);missing+=max-v;changed++;
  if(v===0)zero++;
  if(v<.98*max)under98++;
  if(v<.9*max)under90++;
  if(v<.5*max)under50++;
  x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
 }
 return {depth,min,max:maximum,changed,zero,under98,under90,under50,edge,
  min255:min*255/max,equivalentPixels:missing/max,coverageLoss:missing/(max*width*height),bounds:changed?[x0,y0,x1,y1]:null};
}
function crop(pic,index){
 const [w,h]=layout.cell;
 a.deepEqual([pic.width,pic.height,pic.channels,pic.depth],[layout.width,layout.height,3,8]);
 const rgb=Buffer.alloc(w*h*3);
 for(let row=0;row<h;row++){
  const offset=((Math.floor(index/layout.columns)*h+row)*layout.width+index%layout.columns*w)*3;
  rgb.set(pic.data.subarray(offset,offset+w*3),row*w*3);
 }
 return rgb;
}
function values(rgb){
 const n=rgb.length/3,bins=new Uint32Array(256);
 let sum=0,sqr=0,dark=0,white=0;
 for(let i=0;i<rgb.length;i+=3){
  const r=rgb[i],g=rgb[i+1],b=rgb[i+2];
  const y=Math.round(.2126*r+.7152*g+.0722*b);
  if(Math.max(r,g,b)<=5)dark++;
  if(Math.min(r,g,b)>=250)white++;
  sum+=y;sqr+=y*y;bins[y]++;
 }
 const quantile=f=>{let count=0;for(let i=0;i<bins.length;i++)if((count+=bins[i])>=f*n)return i;};
 return {mean:sum/n,sd:Math.sqrt(Math.max(0,sqr/n-(sum/n)**2)),p05:quantile(.05),p95:quantile(.95),white:white/n,dark:dark/n};
}
function analysis(folder,cfg){
 const seal=path.join(folder,'verified.json');disk.regular(seal);
 const verified=disk.read(seal);
 function load(key){
  const parts=key.split('/'),name=parts.pop();
  a.match(name,/^[\w-]+\.(png|json)$/);
  const where=path.join(disk.child(folder,parts),name);disk.regular(where);
  const input=fs.readFileSync(where);
  a.equal(sha(input),verified[key]);
  return input;
 }
 const report=JSON.parse(load('audit.json'));
 a.equal(report.source,disk.inputDigest);a.equal(report.run,cfg.run);
 a.equal(report.captureContent,cfg.content);a.equal(report.schema,'dove-studio-atlas-v1');
 const pack=sha(JSON.stringify(report)).slice(0,16);
 a.equal(pack,path.basename(folder));a.deepEqual(report.layout,layout);
 const cards=[],matrix=[],posters=[],sheets=[];
 for(const item of report.cards){
  const {id,name,tag}=item;
  a(disk.cards.some(c=>c.id===id));
  a.equal(item.file,'img/studio/'+id+'.png');a.equal(item.reference,'references/'+tag+'-'+tick(item.first)+'.png');
  const current=png.decode(load(item.file)),raw=png.decode(load(item.reference));
  const batch=disk.child(disk.locations(cfg,tag,false),[id]);
  const series=[];
  let prior=null;
  const frames=item.frames.map((frame,i)=>{
   a.equal(frame.i,item.first+i);
   const rgb=crop(current,i);a.equal(sha(rgb),frame.cell);
   const original=crop(raw,i),metrics=values(rgb);
   const input=path.join(batch,'frame-'+tick(frame.i)+'.png');
   disk.regular(input);
   const bytes=fs.readFileSync(input);
   a.equal(sha(bytes),frame.native);
   const alpha=inspectAlpha(png.decode(bytes));
   if(frame.alpha)a.deepEqual(frame.alpha,{depth:alpha.depth,min:alpha.min,max:alpha.max});
   a.equal(frame.translucent,alpha.changed);a.equal(frame.transparent,alpha.zero);
   const row={i:frame.i,mae:delta(rgb,original).mae,previous:prior?delta(rgb,prior).mae:null,...metrics,alpha};
   prior=rgb;series.push(rgb);
   if(frame.i===(item.cover==null?item.peak:item.cover+item.first))posters.push(rgb);
   return row;
  });
  a.equal(frames.length,12);a.equal(posters.length,1+cards.length);
  const peak=frames[item.peak-item.first],cover=frames[item.cover??(item.peak-item.first)],changed=frames.filter(f=>f.alpha.changed>0);
  const worst=frames.slice().sort((x,y)=>y.alpha.coverageLoss-x.alpha.coverageLoss)[0];
  const low=frames.slice().sort((x,y)=>x.alpha.min255-y.alpha.min255)[0];
  const distinct=frames.slice().sort((x,y)=>y.mae-x.mae)[0];
  const card={id,name,tag,bytes:item.bytes,kind:item.kind,background:item.background||'black',frameCount:frames.length,peak:peak.i,
   cover:cover.i,coverMAE:cover.mae,coverWhite:cover.white,coverDark:cover.dark,coverSpread:cover.p95-cover.p05,
   peakMAE:peak.mae,peakWhite:peak.white,peakDark:peak.dark,peakSpread:peak.p95-peak.p05,bestMAE:distinct.mae,bestFrame:distinct.i,
   damaged:changed.length,minimum:low.alpha.min255,minFrame:low.i,worstFrame:worst.i,loss:worst.alpha.coverageLoss,frames};
  cards.push(card);sheets.push(series);
 }
 for(let i=0;i<posters.length;i++)for(let j=i+1;j<posters.length;j++){
  const distance=delta(posters[i],posters[j]);
  if(distance.mae>=8)continue;
  const sequence=sheets[i].map((f,n)=>delta(f,sheets[j][n]).mae);
  matrix.push({a:cards[i].id,b:cards[j].id,mae:distance.mae,maximum:distance.maximum,
   sequence:sequence.reduce((a,b)=>a+b,0)/sequence.length,perFrame:sequence});
 }
 matrix.sort((x,y)=>x.mae-y.mae);
 return {schema:'dove-studio-evaluation-v1',tool:sha(fs.readFileSync(__filename)),pack,run:report.run,content:cfg.content,
  tags:report.tags,source:report.source,rawRGB:report.rawRGB,atlas:verified['audit.json'],cards,pairs:matrix};
}
function findings(source,folder){
 const {run,content,tags,pack,cards,pairs}=source,frames=cards.flatMap(c=>c.frames);
 const sum=(a,s)=>a.reduce((t,q)=>t+s(q),0);
 const damaged=cards.filter(c=>c.damaged).sort((a,b)=>b.loss-a.loss);
 const first=cards.filter(c=>['bright','flash','rgb','timeslice','fx-glow','fx-blur','push','dollyZoom','whipR','roto-0','depth-parallax-dive'].includes(c.id));
 const fixed=n=>n.toFixed(3),pct=n=>(100*n).toFixed(3)+'%';
 const ref=path.relative(folder,path.join(disk.reviewRoot,'atlas-review',run,'pending','studio-atlas',content,tags.join('-'),pack,'index.html')).split(path.sep).join('/');
 const text=[
 '# 实拍缩略图与 Alpha 核查','',
 '样片来自本项目自行生成的两段 640 × 360 '+(disk.chocolate?'巧克力':'车辆')+'序列，应用 12 帧效果，30 fps。采集 '+run+'，内容号 '+content+'，批次 '+tags.join('、')+'。[逐卡同帧对照]('+ref+') 与 [像素数据](frames.json)。','',
 '核查 '+cards.length+' 张、'+frames.length+' 个效果帧。按 '+layout.cell.join(' × ')+' 像素独立缩小的图集共 '+(sum(cards,c=>c.bytes)/1048576).toFixed(2)+' MiB，不含查看器、参考图和审计文件。每格哈希与封存值一致。','',
 '## 原始 Alpha','',
 '原始输入和 AE 未加效果的同帧对照均为整幅不透明。'+damaged.length+' 张卡、'+frames.filter(f=>f.alpha.changed).length+' 帧出现非满 Alpha。'+frames.filter(f=>f.alpha.zero).length+' 帧有完全透明像素。'+frames.filter(f=>f.alpha.under90).length+' 帧最低 Alpha 不足 90%。','',
 '以下以整图缺失覆盖量排序。最差帧按所有像素的 Alpha 缺失量之和除以总像素数选择。最低 Alpha 在全部帧中另取，按 0–255 计。外缘为四边 5 像素。','',
 '|卡片|帧数|最差帧|覆盖损失|受影响像素|其中外缘|其中低于 90%|最低 Alpha|最低时刻|',
 '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
 ...damaged.map(c=>{
  const q=c.frames.find(f=>f.i===c.worstFrame).alpha;
  return '|'+c.id+'|'+c.damaged+'|'+c.worstFrame+'|'+pct(c.loss)+'|'+q.changed+'|'+q.edge+'|'+q.under90+'|'+fixed(c.minimum)+'|'+c.minFrame+'|';
 }),'',
 '## 封面可读性','',
 '封面取本卡实拍窗口中的一格。另存配方发力位置，运镜以窗口中点为参照。统计值直接来自实际图集，按同帧参考比较每个 RGB 通道的平均绝对差。亮度跨度采用第 95 与第 5 百分位之差。三通道全 ≥250 计为近白，全 ≤5 计为近黑。选择封面未进行视觉测速或光量峰值判定。','',
 '|重点入口|封面帧|同帧差|亮度跨度|近白|近黑|最大差时刻|',
 '|---|---:|---:|---:|---:|---:|---:|',
 ...first.map(c=>'|'+c.id+'|'+c.cover+'|'+fixed(c.coverMAE)+'|'+c.coverSpread+'|'+pct(c.coverWhite)+'|'+pct(c.coverDark)+'|'+c.bestFrame+'|'),'',
 '近白或近黑超过 85% 的封面有 '+cards.filter(c=>Math.max(c.coverWhite,c.coverDark)>.85).length+' 张。与原片平均绝对差不足 1 的封面有 '+cards.filter(c=>c.coverMAE<1).length+' 张。','',
 '## 相近画面','',
 '相同封面有 '+pairs.filter(p=>p.maximum===0).length+' 对。下表给出均差低于 8 的前 15 对，其他组合可查数据文件。该差值仅用来定位待看镜头，不能直接判定效果等价。','',
 '|入口一|入口二|封面差|12 帧均差|','|---|---|---:|---:|',
 ...pairs.slice(0,15).map(p=>'|'+p.a+'|'+p.b+'|'+fixed(p.mae)+'|'+fixed(p.sequence)+'|'),'',
 '图集是 RGB8 预览，透明处在缩放前按线性光合成。'+(cards.some(c=>c.background==='checker')?'主体抠像有意移除背景，单独使用中性棋盘格。其他入口使用黑底。':'本批次使用黑底。')+'Alpha 统计始终读原生 PNG 的覆盖通道。有限样片不能代替原片、4K 交付画面或另一系统的验收。'
 ];
 return text.join('\n')+'\n';
}
if(require.main===module){
 const [run,content,tags,identity,...rest]=process.argv.slice(2);
 a.equal(rest.length,0);a.match(content,/^[a-f0-9]{8}$/);a.match(tags,/^[a-z0-9-]+$/);a.match(identity,/^[a-f0-9]{16}$/);
 const cfg={...disk.config(run),content};
 const root=disk.reviewRoot,home=disk.child(root,['atlas-review',run,'pending','studio-atlas',content,tags,identity]);
 const report=analysis(home,cfg);
 const folder=disk.child(root,['atlas-review','quality',identity],true);
 const records={'frames.json':JSON.stringify(report,null,2)+'\n','画面核查.md':findings(report,folder)};
 for(const [name,body] of Object.entries(records)){
  const file=path.join(folder,name);
  if(!fs.existsSync(file))fs.writeFileSync(file,body,{flag:'wx'});
  disk.regular(file);a.equal(sha(fs.readFileSync(file)),sha(body));
 }
 console.log(records['画面核查.md']);
}
module.exports={inspectAlpha,values,crop,analysis,findings};
