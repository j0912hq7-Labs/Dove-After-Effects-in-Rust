'use strict';
// Compare already completed native trials. Measurements are paired by input
// SHA, bit depth, card, parameters, actual frame, source mode, and channel.
// Alpha and encoded RGB have separate units. No host or CEP imports.
const {fs,path,A,sha,read,child}=require('./legacy-plan.cjs');
const {audit}=require('./legacy-bpc-report.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {out}=require('../inventory/legacy-data.cjs');
const round=n=>+n.toFixed(8);
function measure(x,y){
 for(const k of ['width','height','depth'])A.equal(x[k],y[k],k);
 const max=x.depth===8?255:65535,N=x.width*x.height;
 let covered=0,changed=0,alpha=0,over=0,worst=0,premul=0,straight=0;
 const bins=new Uint32Array(256);
 for(let i=0;i<N;i++){
  const j=i*x.channels,k=i*y.channels,ax=x.channels===4?x.data[j+3]:max,ay=y.channels===4?y.data[k+3]:max;
  alpha+=+(ax!==ay);
  // Do not divide by tiny alpha or infer invisible RGB.
  if(Math.min(ax,ay)<max*.05)continue;
  covered++;let peak=0;
  for(let z=0;z<3;z++){
   const u=x.data[j+z],v=y.data[k+z],d=Math.abs(u-v)*255/max;
   premul+=d;straight+=Math.abs(u/ax-v/ay)*255;
   peak=Math.max(peak,d);
  }
  worst=Math.max(worst,peak);bins[Math.min(255,Math.ceil(peak))]++;changed+=+(peak>0);over+=+(peak>8);
 }
 let n=0,p99=0;
 for(;p99<bins.length;p99++){n+=bins[p99];if(n>=covered*.99)break;}
 return {covered,alpha,changed,over8:over,p99:covered?p99:null,worst:covered?round(worst):null,
  premultiplied:covered?round(premul/(3*covered)):null,straight:covered?round(straight/(3*covered)):null};
}
function scope(q){
 const limits=q.branch&&Object.fromEntries(['black','high','negative'].map(k=>[k,q.branch[k]]));
 const channels=limits?{
  high:limits.high.filter(x=>x>1.001).length,negative:limits.negative.filter(x=>x<-.001).length,
  floor:Math.max(...limits.black.map(Math.abs))
 }:null;
 const coverage={lost:q.constant,clear:q.clear,outer:q.edge.exterior,solid:q.edge.center,half:q.half.mean,error:q.half.rms,off:q.off};
 return {uid:q.uid,backend:q.backend,amount:q.amount,limits,channels,coverage,issues:q.issues};
}
function batch(run,key){
 A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),r=audit(run,content,label),dir=child(process.env.DOVE_LAB,run+'/pending/bpc/'+key);
 A.ok(path.resolve(r.proof).toLowerCase()===path.resolve(dir).toLowerCase());
 const json=read(child(dir,'summary.json'));
 const find=(bits,type)=>json.items.find(x=>x.bits===bits&&x.type===type);
 const load=f=>{
  const pic=metric.identify(child(dir,f.file),f.bytes);
  A.equal(pic.summary.sha,f.sha);return pic.image;
 };
 return {key,r,json,dir,find,load};
}
function compare(run,from,to){
 const x=batch(run,from),y=batch(run,to);
 for(const k of ['ae','original','layerSignature'])A.deepEqual(x.r[k],y.r[k],k);
 for(const k of ['workingSpace','linear','resolution','time','selection','count'])A.deepEqual(x.json.returned[k],y.json.returned[k],k);
 const rows=[],missing=[],added=[];
 for(const a of x.r.rows){
  const {bits,type}=a,b=y.r.rows.find(z=>z.bits===bits&&z.type===type);
  if(!b){missing.push([bits,type]);continue;}
  const old=x.find(bits,type),fresh=y.find(bits,type);
  A.deepEqual(old.params,fresh.params,type+' parameters');
  A.deepEqual(old.frames.map(f=>[f.key,f.mode,f.frame,f.reference]),fresh.frames.map(f=>[f.key,f.mode,f.frame,f.reference]),type+' controls');
  A.equal(old.frames.length,11);
  const values={},caveats=[];
  for(const [j,prior] of old.frames.entries()){
   const next=fresh.frames[j];const v=measure(x.load(prior),y.load(next));
   values[prior.key]={...v,left:prior.sha,right:next.sha,raw:prior.reference};
   if(['zero','outside','first','last','removed'].includes(prior.key)&&(v.changed||v.alpha))caveats.push(prior.key+' 旁路与旧版不一致');
   if(bits===8&&prior.mode==='opaque'&&v.changed)caveats.push(prior.key+' 不透明底 RGB 有变化');
  }
  const oldView=scope(a),now=scope(b);
  if(now.channels&&(now.channels.high<3||now.channels.negative<3))caveats.push('原生分支正负样本有通道受限');
  if(now.coverage.lost||now.coverage.clear||now.coverage.outer||now.coverage.solid)caveats.push('覆盖或内外侧存在新异常');
  rows.push({bits,type,old:oldView,new:now,values,caveats});
 }
 A.ok(rows.length,'两批没有同条件样本');
 for(const r of y.r.rows)if(!x.find(r.bits,r.type))added.push([r.bits,r.type]);
 return {run,from,to,proof:[x.r.proof,y.r.proof],sha:[x.r.hash,y.r.hash],source:[x.r.sources,y.r.sources],input:x.r.original,layers:x.r.layerSignature,
  ae:x.r.ae,workingSpace:x.json.returned.workingSpace,linear:x.json.returned.linear,rows,missing,added,flags:[x.r.flags,y.r.flags]};
}
function docs(r){
 const text=['# 原生叠加与故障的同帧复核','',r.from+' → '+r.to+'。两批均来自 '+r.run+' 隔离试验，AE '+r.ae+'。原始 47 层工程、图层、工作空间、分辨率、输入参考图、帧号、位深与卡片参数逐项核对。只配对同时具备的样本，共 '+r.rows.length+' 组，每组 11 张图。新旧单批告警共 '+r.flags[0]+' 和 '+r.flags[1]+' 条。','',
  '8 位的目标是维持原本合格的不透明画面。表中峰值差按峰帧逐像素比较预乘 RGB，表示整张图的平均绝对误差，取值按 255 码表达。16 和 32 位的高光保留、位移方式及半透明补偿发生了变化，不能用像素完全相同作为通过条件。','',
  '|位深|卡片|版本|峰帧平均差|峰帧变化像素|原半透|新半透|原开窗外差异|新开窗外差异|新告警|','|---:|---|---|---:|---:|---:|---:|---:|---:|---:|'];
 const fmt=v=>v===null?'—':v;
 for(const q of r.rows)text.push('|'+[q.bits,q.type,q.old.backend+' → '+q.new.backend,fmt(q.values.peak.premultiplied),q.values.peak.changed,q.old.coverage.half,q.new.coverage.half,q.old.coverage.off.length,q.new.coverage.off.length,q.new.issues.length].join('|')+'|');
 text.push('','## 高低色块的原生采样','',
  '按不透明底和所设混入比例反推效果分支。亮样本阈值 1.001，负样本阈值 −0.001。若效果会移动取样位置、着色、加光或失焦，仍须检查控制图与单独旁路，不能凭阈值直接归因。','',
  '|卡片|高光 R 旧 → 新|负值 R 旧 → 新|新高光通道数|新负值通道数|新黑色最大偏差|','|---|---:|---:|---:|---:|---:|');
 for(const q of r.rows.filter(v=>v.bits===32)){
  const X=q.old.limits,Y=q.new.limits;A.ok(X&&Y,'32 位原始数据缺失');
  text.push('|'+[q.type,X.high[0]+' → '+Y.high[0],X.negative[0]+' → '+Y.negative[0],q.new.channels.high,q.new.channels.negative,q.new.channels.floor].join('|')+'|');
 }
 text.push('','## 需复核的样本','');
 const warnings=[];
 for(const q of r.rows)if(q.caveats.length||q.new.issues.length)warnings.push('- '+q.bits+' 位 '+q.type+'，'+[...q.caveats,...q.new.issues].join('、')+'。');
 text.push(...(warnings.length?warnings:['未触发本对照的自动标记。']), '',
  '未配对的原批次样本 '+r.missing.length+' 组，后批次 '+r.added.length+' 组。完整列表见 JSON。CSV 另列非预乘差。仅双方 Alpha 均至少 0.05 的可见区参与 RGB 统计，透明覆盖始终逐像素全检。浮点判断仅用宿主原值，PNG 的 RGB 只比较同位深编码值。','');
 const csv=[['位深','卡片','位置','可见像素','变色像素','超过8码','透明变化像素','峰值差','99分位上界','预乘平均差','除去预乘后平均差','原片哈希','前哈希','后哈希']];
 for(const q of r.rows)for(const [key,t] of Object.entries(q.values))csv.push([q.bits,q.type,key,t.covered,t.changed,t.over8,t.alpha,t.worst,t.p99,t.premultiplied,t.straight,t.raw,t.left,t.right]);
 return {'同帧核查.md':text.join('\n'),'同帧核查.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),...r},null,2)+'\n',
  '同帧比较.csv':'\ufeff'+csv.map(z=>z.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n')+'\r\n'};
}
function main(){
 const [run,left,right]=process.argv.slice(2),check=process.argv.includes('--check');
 A.notEqual(left,right);
 const q=compare(run,left,right),files=docs(q),folder=path.join(out,'色深对照-'+left.replace('/','-')+'-'+right.replace('/','-')+'-'+sha(JSON.stringify(files)).slice(0,12));
 if(!check)fs.mkdirSync(folder,{recursive:true});
 for(const [name,body] of Object.entries(files)){
  const dest=path.join(folder,name);
  if(check||fs.existsSync(dest))A.equal(sha(fs.readFileSync(dest)),sha(body));
  else fs.writeFileSync(dest,body,{flag:'wx'});
 }
 console.log(folder,q.rows.length,q.flags,q.missing.length,q.added.length);
}
module.exports={measure,scope,compare,docs};
if(require.main===module)main();
