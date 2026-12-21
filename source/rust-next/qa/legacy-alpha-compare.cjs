'use strict';
// Read completed b1/b2 receipts only. Never contact AE or write in either trial.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const l=require('../inventory/legacy-data.cjs'),png=require('../Dove/js/png.js');
const {sha,read,regular}=require('./studio-assets.cjs'),{ledger}=require('./studio-ledger.cjs');
const {flagged}=require('./legacy-bpc-metric.cjs');
const stable=x=>sha(JSON.stringify(x)),round=x=>+x.toFixed(5),W=640,H=360,N=W*H;
const revisions=['ae501-cef97d98-b1-f43057fd2237','ae501-aac7bada-b2-9d106ce94253'];
const notes={
 'fx-vhs_tape_drop':'细密彩噪和横向残影并存，车轮周围有多色拖线。',
 'fx-crt_phosphor_burn':'边柱有弯曲、锯齿错行并有细颗粒，和直边显像管不同。',
 'fx-interlace_comb':'切口保留前车重影与车轮分色，检查是否需要更明确的交错行。',
 'fx-pixel_sort_drip':'车体向下拉出明显纵条，和水平行错位易分辨。此处只测普通模式。',
 'fx-gl-vhs-tracking':'红青分离和水平粗错行明显，需强化磁带跟踪带特征。',
 'fx-gl-crt-phosphor':'色阶更平，但与同版 VHS 的位移十分接近。需强化屏幕固定的磷光纹理。',
 'fx-gl-signal-drop':'画面变暗，横向行错位。比同期 VHS 分色弱。',
 'fx-gl-micro-jitter':'窄幅彩边，主体位置变动较小。',
 'fx-ov-anamorphic-sweep':'横向暖亮细条扫过车身和两侧立面，局部明显，全帧均差较低。',
 'fx-ov-slice-band':'多道矩形横带局部大幅左右错位，带内有模糊。'
};
function trial(name){
 const file=path.join(l.out,'画面结构-'+name,'画面结构.json'),audit=read(file);
 const {run,content,tag}=audit;a.ok(name.startsWith([run,content,tag,''].join('-')));
 const folder=path.join(process.env.DOVE_LAB,run,'pending','studio',content,tag);
 const context=read(path.join(folder,'context.json'));a.equal(stable(context),audit.context);
 const book=ledger(folder,context);
 const cached=new Map();
 function get(id,step,f){
  const r=book.receipt(id,step);a.equal(stable(r),f.receipt);
  const p=path.join(folder,id,step+'.png');regular(p);
  const bytes=fs.readFileSync(p);a.equal(sha(bytes),f.native);
  const pic=png.decode(bytes);a.deepEqual([pic.width,pic.height,pic.channels,pic.depth],[W,H,4,8]);
  return pic.data;
 }
 function raw(i){
  if(!cached.has(i)){
   const src=audit.raw[i];a.equal(i,src.i);
   const bytes=get(context.raw,'raw-'+String(i).padStart(4,'0'),src);
   for(let offset=3;offset<bytes.length;offset+=4)a.equal(bytes[offset],255);
   cached.set(i,bytes);
  }
  return cached.get(i);
 }
 function card(id){
  const c=audit.cards.find(x=>x.id===id),app=book.receipt(id,'apply');
  a.equal(stable(app),c.apply);a.deepEqual(JSON.parse(app.target.proof),c.proof);
  a.deepEqual([c.first,c.peak,c.last,c.frames.length],[12,18,23,12]);return c;
 }
 function frame(c,f){
  a.equal(audit.raw[f.i].native,f.raw);
  const pic=get(c.id,'frame-'+String(f.i).padStart(4,'0'),f);
  let min=255,count=0;for(let k=3;k<pic.length;k+=4){if(pic[k]<255)count++;if(pic[k]<min)min=pic[k];}
  a.equal(count,f.translucent);
  return {pic,min,count};
 }
 return {audit,sha256:l.sha(file),raw,card,frame};
}
function local(src,pic){
 const rows=new Float64Array(H);
 let max=0,diff=0,mae=0,big=0;
 for(let j=0,k=0;j<N;j++,k+=4){
  const r=Math.abs(src[k]-pic[k]),g=Math.abs(src[k+1]-pic[k+1]),b=Math.abs(src[k+2]-pic[k+2]),d=(r+g+b)/3;
  if(d)diff++;if(d>=10)big++;
  rows[Math.floor(j/W)]+=d;mae+=d;max=Math.max(max,r,g,b);
 }
 const peak=rows.indexOf(Math.max(...rows));rows.sort();
 return {mae:round(mae/N),max,changed:diff,over10:big,peakY:mae?peak:null,peakRow:round(rows[H-1]/W),
  hotShare:mae?round(rows.slice(H-H/10).reduce((s,x)=>s+x,0)/mae):null};
}
function assess(){
 const [old,cur]=revisions.map(trial);const raw=[];
 a.equal(old.audit.raw.length,36);a.equal(cur.audit.raw.length,36);
 for(let i=0;i<36;i++){
  a.equal(old.audit.raw[i].native,cur.audit.raw[i].native);a.deepEqual(old.raw(i),cur.raw(i));raw.push(cur.audit.raw[i].native);
 }
 const cards=flagged.map(key=>{
  const id='fx-'+key,prev=old.card(id),next=cur.card(id);a.deepEqual(prev.proof,next.proof);
  const frames=next.frames.map((f,i)=>{
   const before=prev.frames[i];a.equal(f.i,i+12);a.equal(f.i,before.i);
   const b1=old.frame(prev,before),b2=cur.frame(next,f),src=cur.raw(f.i),m=local(src,b2.pic);
   a.equal(b2.count,0,id+' '+f.i);a.ok(Math.abs(m.mae-f.mae)<.0001);
   if(i===0||i===11)a.deepEqual(b2.pic,src,id+' edge diff');
   return {i:f.i,raw:f.raw,b1:before.native,b2:f.native,min1:b1.min,min2:b2.min,count1:b1.count,count2:b2.count,
    lightY:f.lightY,greenLevels:f.greenLevels,...m};
  });
  const worst=frames.reduce((u,v)=>v.min1<u.min1?v:u);
  const total=frames.reduce((s,x)=>s+x.count1,0);
  a.ok(notes[id]&&total>0&&frames.some(f=>f.changed>0));
  return {id,name:next.name,proof:next.proof,oldApply:prev.apply,newApply:next.apply,total,
   min:worst.min1,frame:worst.i,frames,observation:notes[id]};
 });
 const pairs=cur.audit.pairs.filter(p=>Object.hasOwn(notes,p.a)&&Object.hasOwn(notes,p.b)).map(p=>{
  const q=old.audit.pairs.find(x=>(x.a===p.a&&x.b===p.b)||(x.a===p.b&&x.b===p.a));
  return {a:p.a,b:p.b,old:q?.direction,next:p.direction,difference:p.difference};
 });
 return {revisions,script:l.sha(__filename),sources:[old.sha256,cur.sha256],raw,cards,pairs,
  oldPixels:cards.reduce((s,c)=>s+c.total,0),newPixels:cards.reduce((s,c)=>s+c.frames.reduce((a,f)=>a+f.count2,0),0)};
}
function report(x){
 const rows=[['卡片','名称','帧号','旧最小α','旧α受损像素','新最小α','新α受损像素','新版相对原片RGB均差','单通道最大差','有变化像素','均差达10像素','新版最大差行','该行均差','差异最高一成行占比','亮度增量重心Y','有效绿阶','原片SHA256','b1 SHA256','b2 SHA256']];
 const md=['# 十张卡的不透明覆盖复验','','Windows AE，640 × 360，8 bpc，普通模式。比对 cef97d98 / b1 与 aac7bada / b2，只读取已完成的回执。两批 36 帧原片 SHA-256 全同，各卡参数逐项相同。F12 至 F23 每张 12 帧，F18 是切点。','',
  '旧版 120 帧中累计 '+x.oldPixels.toLocaleString('en-US')+' 个像素样本出现额外透明。修订版累计 '+x.newPixels+' 个。所有新首尾帧的 RGBA 与原帧完全一致。每张的中间帧都有 RGB 变化。','',
  '此处只证明该段不透明输入保住了覆盖。半透明、零透明、浮点负值与超白、增强模式和 macOS 都需要独立验证。以下观感来自人工看 F18，并非整段盲评。','',
  '|卡片|旧最小 α / 帧号|旧累计受损像素|新 F18 RGB 均差|新 F18 人工观察|','|---|---:|---:|---:|---|'];
 for(const c of x.cards){
  const f=c.frames[6];md.push('|'+[c.id,c.min+' / '+c.frame,c.total,f.mae,c.observation].join('|')+'|');
  for(const p of c.frames)rows.push([c.id,c.name,p.i,p.min1,p.count1,p.min2,p.count2,p.mae,p.max,p.changed,p.over10,p.peakY,p.peakRow,p.hotShare,p.lightY,p.greenLevels,p.raw,p.b1,p.b2]);
 }
 const sw=x.cards.find(c=>c.id==='fx-ov-anamorphic-sweep'),f=sw.frames[6];
 md.push('','## 局部差异和近似配方','',
  '变形宽银幕扫光在 F13 至 F22 的亮度增量重心由 '+sw.frames[1].lightY+' 移至 '+sw.frames[10].lightY+'，以画面高度归一。F18 整帧均差 '+f.mae+'，第 '+f.peakY+' 行的均差为 '+f.peakRow+'，最显著的 36 行占整帧差异 '+round(f.hotShare*100)+'%。此指标可区分局部扫光和全局提亮。','',
  '对每张卡取 F17 至 F19 与各自原帧的差分签名，余弦方向相近只能提示进一步检查，不代表视觉等价。','',
  '|卡片 A|卡片 B|b1 方向余弦|b2 方向余弦|b2 差异|','|---|---|---:|---:|---:|');
 for(const p of x.pairs)md.push('|'+[p.a,p.b,p.old??'未列出',p.next,p.difference].join('|')+'|');
 md.push('','5.1 磁带与显像管仍接近。F18 有效绿阶分别是 '+x.cards.find(c=>c.id==='fx-gl-vhs-tracking').frames[6].greenLevels+' 与 '+x.cards.find(c=>c.id==='fx-gl-crt-phosphor').frames[6].greenLevels+'。后续需增强磁带跟踪和屏幕磷光各自的特征，并复验透明度。','',
  '离线重算用 node qa/legacy-alpha-compare.cjs --check。此前需指定原采集根目录 DOVE_LAB。所有 SHA-256 和参数留在 JSON 与逐帧 CSV。');
 const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 return {'复验.md':md.join('\n')+'\n','复验.json':JSON.stringify(x,null,2)+'\n','逐帧.csv':'\ufeff'+rows.map(r=>r.map(esc).join(',')).join('\r\n')+'\r\n'};
}
function main(){
 const data=assess(),files=report(data),base=path.join(l.out,'十卡透明复验-cef97d98-aac7bada');
 const checking=process.argv.includes('--check');if(!checking)fs.mkdirSync(base,{recursive:true});
 for(const [name,txt] of Object.entries(files)){
  const dst=path.join(base,name);
  if(fs.existsSync(dst)||checking)a.equal(fs.readFileSync(dst,'utf8'),txt);
  else fs.writeFileSync(dst,txt,{flag:'wx'});
 }
 console.log(base,JSON.stringify({old:data.oldPixels,next:data.newPixels,pairs:data.pairs.length}));
}
if(require.main===module)main();
module.exports={local,assess,report};

