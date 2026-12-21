'use strict';
// Offline audit of the actual CRT control on a newly created native layer.
const {A,fs,path,sha,read,child}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const {check}=require('./legacy-chart-report.cjs'),B=require('./legacy-bpc-metric.cjs');
const {raster}=require('./legacy-crt-report.cjs'),{options}=require('./legacy-chart-crtlive.cjs');
const round=x=>+x.toFixed(7);
function difference(a,b,pitch){
 A.ok([2,6].includes(pitch));const duty=pitch===2?1:2,top=a.depth===16?65535:255;
 for(const i of [a,b]){A.equal(i.width,384);A.equal(i.height,192);A.equal(i.depth,a.depth);}
 let inner=0,outer=0,change=0,alpha=0,rows=0,white=0,dark=0,worst=0,outlier=0,mae=0;
 const read=(img,j,k)=>k===3&&img.channels===3?top:img.data[img.channels*j+k];
 for(let y=0;y<192;y++){
  const inside=y%pitch<duty;let moved=false;
  for(let x=0;x<384;x++){
   const j=y*384+x;let delta=0;
   if(read(a,j,3)!==read(b,j,3))alpha++;
   for(let k=0;k<3;k++){
    const old=read(b,j,k),val=read(a,j,k),diff=Math.abs(val-old);
    delta=Math.max(delta,diff);mae+=diff/top;
    if(x>=120&&x<168&&y>=24&&y<168&&inside){white+=old;dark+=val;}
   }
   if(delta)change++;
   if(inside){inner++;if(delta)moved=true;}
   else if(delta){outer++;worst=Math.max(worst,delta);if(delta>1)outlier++;}
  }
  if(moved)rows++;
 }
 return {pitch,duty,changed:change,alpha,inRows:rows,total:inner/384,offRows:outer,worst:round(worst/top),offOverOne:outlier,
  mae:round(mae/(384*192*3)),under:round(1-dark/Math.max(1,white))};
}
function assess(v){
 const warn=[];let last=-1;
 for(const r of v){
  const {setting,pair:p,active:raster,ev,mix}=r;
  if(Math.abs(ev+setting*.006)>.00001||mix!==(setting?100:0))warn.push(setting+' 档参数作用不符');
  if(p.alpha)warn.push(setting+' 档的隔行曝光改变覆盖');
  if(!setting&&p.changed)warn.push('零档改变画面');
  if(setting>=25&&(!raster.row.colour?.seen||p.under<.03||p.inRows!==p.total))warn.push(setting+' 档未检出稳定行距');
  if(p.offOverOne)warn.push(setting+' 档有 '+p.offOverOne+' 个区外像素变化超过一个编码级');
  if(p.under<last-.015)warn.push(setting+' 档亮度未单调变化');
  last=p.under;
 }
 return warn;
}
function audit(run,key){
 A.match(key,/^[a-f0-9]{8}\/[a-z0-9_-]{1,24}$/);
 const verification=check(run,...key.split('/')),plan=options(verification.group);
 const at=n=>child(verification.root,n),report=read(at('summary.json')),replies=new Map();
 A.deepEqual(report.plan,plan);
 A.equal(report.frames,52*plan.depths.length);A.equal(report.items.length,2*plan.depths.length);
 for(const n of fs.readdirSync(verification.root).filter(f=>/^\d{5}-candidate\.json$/.test(f))){
  const {request:q,data:{result,...meta}}=read(at(n)),f=path.basename(q.output);
  A.ok(!replies.has(f));A.ok(meta.restored);A.equal(meta.branch,q.branch);A.deepEqual(result.target,q.target);
  replies.set(f,{meta,q,n});
 }
 const rows=[],issues=[],img=f=>B.identify(at(f.file),f.bytes).image;
 for(const item of report.items){
  const {bits,type,target}=item;
  const classic=type==='crt_phosphor_burn',pitch=classic?2:6,normal=classic?100:85;
  A.ok(classic||type==='gl-crt-phosphor');A.equal(item.frames.length,22);
  A.deepEqual(item.edits.slice(0,6).map(e=>e.value),plan.positions);
  A.deepEqual(item.edits.slice(-2).map(e=>e.value),[0,target.amount]);
  for(const f of item.frames){
   const u=replies.get(f.file);A.ok(u);replies.delete(f.file);
   A.equal(u.q.target.uid,target.uid);A.equal(u.q.target.id,target.id);A.equal(u.q.target.type,type);
   A.equal(u.q.target.amount,f.amount);A.equal(u.q.beforeBits,bits);
   A.deepEqual(u.meta,f.meta);A.equal(u.meta.vertices,2+4*192/pitch);A.equal(u.meta.pitch,pitch);
   A.equal(u.meta.duty,classic?1:2);A.ok(u.meta.mask>0);
  }
  const get=(trial,branch='active')=>item.frames.find(q=>q.key==='peak'&&q.trial===trial&&q.meta.branch===branch);
  const first=get('default'),last=get('restore'),neutral=get('neutral');
  const values=[];
  for(const setting of plan.positions){
   const trial='dial-'+setting,a=get(trial),b=get(trial,'muted');A.ok(a&&b);A.equal(a.setting,setting);A.equal(b.setting,setting);
   A.equal(a.meta.opacity,b.meta.opacity);A.equal(a.meta.gain,b.meta.gain);A.equal(a.meta.mix,b.meta.mix);
   A.equal(a.meta.mask,b.meta.mask);const aa=img(a),bb=img(b);
   values.push({setting,ev:a.meta.gain,mix:a.meta.mix,opacity:a.meta.opacity,active:raster(aa,pitch),muted:raster(bb,pitch),
    pair:difference(aa,bb,pitch),source:a.sha,alternate:b.sha});
  }
  const warnings=assess(values);
  if(first.sha!==last.sha||get('dial-'+normal).sha!==first.sha)warnings.push('恢复默认档后画面不同');
  if(neutral.delta.different||neutral.delta.rgbMAE8)warnings.push('总强度归零有变化');
  for(const msg of warnings)issues.push({bits,type,msg});
  rows.push({bits,type,pitch,backend:item.backend,uid:target.uid,warnings,values,controls:item.edits,rawIssues:item.issues});
 }
 A.equal(replies.size,0);
 return {key,frames:report.frames,original:verification.project,session:verification.session,source:verification.source,
  tickets:verification.tickets,flags:verification.flags,issues,rows,hashes:verification.hashes};
}
function main(){
 const [run,key]=process.argv.slice(2),data=audit(run,key);
 const md=['# 显像管扫描线逐档对照','',
  data.frames+' 张图，运行时 '+data.flags.length+' 个提示，独立的扫描线对照 '+data.issues.length+' 个提示。比较同档同时间仅临时关闭扫描线曝光的原生画面。','',
  '灰阶区按各像素覆盖率还原亮度。目标行对照开关的相对降幅与整幅条纹对比分列。其他行按 PNG 一个编码级以上记差异，保留原始计数。','',
  '|位深|卡片|强度|EV|周期|变化行 / 目标行|目标行降幅|行间对比|区外变化|覆盖变化|','|---|---|---:|---:|---:|---:|---:|---:|---:|---:|'];
 for(const r of data.rows)for(const v of r.values)md.push('|'+[r.bits,r.type,v.setting,round(v.ev),r.pitch,v.pair.inRows+'/'+v.pair.total,v.pair.under,v.active.row.colour?.contrast??'—',v.pair.offOverOne,v.pair.alpha].join('|')+'|');
 md.push('');for(const x of data.issues)md.push('- '+x.bits+' '+x.type+' '+x.msg);
 const docs={'显像管逐档复核.md':md.join('\n')+'\n','逐档回读.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),...data},null,2)+'\n'};
 const dest=path.join(out,'显像管-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),verify=process.argv.includes('--check');
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [k,t]of Object.entries(docs)){const f=path.join(dest,k);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(t));else fs.writeFileSync(f,t,{flag:'wx'});}
 console.log(dest,data.issues.length);
}
module.exports={audit,difference,assess};if(require.main===module)main();
