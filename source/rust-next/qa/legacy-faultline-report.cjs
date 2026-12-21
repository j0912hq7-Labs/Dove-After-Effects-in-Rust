'use strict';
// Offline reconstruction. Each candidate is matched to the panel-created
// layer, native bypass settings and actual PNG. Do not trust summary labels.
const {fs,path,A,sha,read,child}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const B=require('./legacy-bpc-metric.cjs'),{check}=require('./legacy-chart-report.cjs');
const {geometry}=require('./legacy-chart-optical-bypass.cjs');
const round=n=>+n.toFixed(6),plain=n=>n===undefined?'—':n;
function compare(raw,target){
 const h=target.height,w=target.width,maximum=target.depth===16?65535:255;
 A.equal(h,192);A.equal(w,384);A.equal(raw.depth,target.depth);
 const channel=(image,x,y,i)=>image.channels===3&&i===3?1:image.data[(y*w+x)*image.channels+i]/maximum;
 let left=384,right=-1,top=192,bottom=-1,loss=0,count=0,weight=0,total=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const base=channel(raw,x,y,3),newAlpha=channel(target,x,y,3);
  if(base>=1-1e-9&&newAlpha<base){
   left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x,right);bottom=Math.max(y,bottom);loss++;
  }
  if(x>=48&&x<=144&&y>=48&&y<144){
   const v=Math.max(0,channel(target,x,y,0)-channel(target,144,y,0));total+=v;weight+=x*v;
  }
  if(base===0&&newAlpha>.1)count++;
 }
 return {bounds:loss?[left,top,right,bottom]:null,loss,visibleOnClear:count,centroid:total?round(weight/total):null};
}
function load(run,key){
 A.match(run,/^ae\d+$/);A.match(key,/^[a-f0-9]{8}\/[a-z0-9_-]{1,24}$/);
 const [content,label]=key.split('/'),index=check(run,content,label);
 A.match(index.group,/^faultline(?:-|$)/);
 const at=f=>child(index.root,f),s=read(at('summary.json')),raw=new Map(),receipts=new Map(),queue=[];
 for(const bits of s.plan.depths){
  const origin=read(at('b'+bits+'-raw.json'));
  for(const [k,q]of Object.entries(origin.refs)){
   const {image}=B.identify(at(q.file),q.bytes);A.equal(q.sha,index.hashes[q.file]);
   raw.set(bits+'/'+k,{image,ref:q});
  }
 }
 for(const file of fs.readdirSync(index.root).filter(f=>/^\d{5}-candidate\.json$/.test(f)).sort()){
  const {request:q,data:r}=read(at(file));A.ok(r.restored);
  const uid=q.target.uid,hit=s.items.find(x=>x.bits===q.beforeBits&&x.target.uid===uid);
  A.ok(hit);A.deepEqual(q.target,hit.target);
  if(q.query==='observe'){A.deepEqual(r,hit.observation);continue;}
  A.equal(r.choice,q.choice);A.deepEqual(q.expected,hit.observation.layers);A.deepEqual(r.layers,q.expected);
  if(q.query==='float'){
   const t=B.parseFloatPoints(r.result,q.stamp,q.points);A.ok(t.valid);
   const f=hit.floats.find(v=>v.key===q.choice);
   A.deepEqual(t.spots,f.values);queue.push(f);
  }else{
   A.equal(q.query,'png');const k=path.basename(q.output);A.ok(!receipts.has(k));receipts.set(k,{file,q,r});
  }
 }
 const rows=[],commands=s.items.reduce((v,x)=>v+x.floats.length,0);
 A.equal(queue.length,commands);A.equal(new Set(queue).size,commands);
 const details=[];
 for(const {bits,type,target,frames,floats,observation}of s.items){
  for(const f of frames){
   const found=receipts.get(f.file);A.ok(found);receipts.delete(f.file);
   const {file,q,r}=found;A.equal(q.frame,f.frame);A.equal(q.mode,f.mode);A.equal(q.choice,f.choice);
   A.deepEqual(q.target,target);A.deepEqual(r.settings,f.settings);A.equal(r.originalOpacity,f.opacity);
   const {image}=B.identify(at(f.file),f.bytes),origin=raw.get(bits+'/'+f.key);
   A.equal(origin.ref.sha,f.raw);A.deepEqual(geometry(origin.image,image,f.key,f.mode),f.shape);
   const section=compare(origin.image,image);
   details.push({file,source:origin.ref.file,image:f.file,hash:f.sha,sourceHash:f.raw,section});
  }
  for(const choice of new Set(frames.map(f=>f.choice))){
   const chosen=frames.filter(f=>f.choice===choice),frame=k=>chosen.find(f=>f.key===k);
   const section=k=>details.find(t=>t.image===frame(k)?.file)?.section;
   const peak=frame('peak'),edge=frame('edge'),mid=frame('half'),sample=floats.find(v=>v.key===choice)?.values;
   const pos=choice.match(/(?:^|-)no-(\d+)$/);
   const muted=pos?observation.layers.find(v=>v[0]===Number(pos[1])):null;
   if(pos)A.ok(muted);
   const cases=chosen.filter(v=>v.mode==='opaque');
   rows.push({label,type,bits,choice,muted:muted?.[2],uid:target.uid,
    before:frame('before')?.delta.solidLoss,peak:peak?.delta.solidLoss,after:frame('after')?.delta.solidLoss,
    worst:cases.length?Math.max(...cases.map(v=>v.delta.solidLoss)):undefined,
    min:cases.length?Math.min(...cases.map(v=>v.delta.min)):undefined,
    alphaMin:mid?.delta.min,alphaMax:mid?.delta.max,halfWrong:mid?.delta.overOneCode,
    edge:edge?.shape.meanOuter,stray:edge?edge.shape.unexpectedLeft+edge.shape.unexpectedRight:undefined,
    center:edge?.delta.center,visible:section('edge')?.visibleOnClear,
    peakRGB:peak?.delta.rgbMAE8,peakSha:peak?.sha,halfRGB:mid?.delta.rgbMAE8,
    centroid:section('peak')?.centroid,centroidHalf:section('half')?.centroid,
    high:sample?.high?.[0],negative:sample?.negative?.[0],files:chosen.map(v=>v.file)});
  }
 }
 A.equal(receipts.size,0);
 return {run,content,label,root:index.root,group:index.group,session:index.session,project:index.project,
  frames:index.frames,tickets:index.tickets,samples:index.samples,flags:index.flags,details,rows,hashes:index.hashes};
}
function printable(batches){
 const headers=['批次','位深','效果','试验','临时关闭','不透明底损失最大像素数','最小不透明度','前一帧损失','峰值帧损失','后一帧损失',
 '半透明最小','半透明最大','半透明偏差超过一码','边缘外圈均值','外圈覆盖大于0.1','内部缺口','透明变可见','峰值均差8码','半透明均差8码','白脉冲中心','半透明白脉冲中心','高光R','负值R','峰值SHA256'];
 const csv=[headers],md=['# 原生效果旁路与像素复查','',
 '只使用临时试验工程的受控图。每个结果都核对过目标图层、写入顺序、滤镜开关、参数还原、原图与实拍哈希。画面检查另行判断，表内短横线表示该条件无采样。',''];
 for(const b of batches){
  md.push('## '+b.content+' / '+b.label,'','共 '+b.frames+' 张图，'+b.samples+' 次浮点回读，'+b.tickets+' 次面板调用。试验脚本告警 '+b.flags.length+' 条。','');
  const all=b.rows.filter(r=>r.choice==='plain'&&r.before!==undefined);
  if(all.length){
   const good=all.filter(r=>!r.worst),bad=all.filter(r=>!!r.worst);
   md.push('关闭整幅扩边后，'+good.length+' 项的三个不透明帧均无缺口，另有 '+bad.length+' 项在至少一帧出现缺口。','',
    '需要继续定位的卡片包括 '+bad.map(r=>r.type+'（最多 '+r.worst+' 像素）').join('、')+'。','');
  }
  md.push('|位深|卡片|临时处理|不透明底损失峰值|半透最小|半透最大|外圈均值|峰值均差|超白 R|负值 R|',
   '|---|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for(const r of b.rows){
   csv.push([b.label,r.bits,r.type,r.choice,r.muted,r.worst,r.min,r.before,r.peak,r.after,r.alphaMin,r.alphaMax,
    r.halfWrong,r.edge,r.stray,r.center,r.visible,r.peakRGB,r.halfRGB,r.centroid,r.centroidHalf,r.high,r.negative,r.peakSha]);
   if(r.muted&&r.worst===b.rows.find(x=>x.type===r.type&&x.bits===r.bits&&x.choice===(r.bits===8?'full':'plain'))?.worst)continue;
   md.push('|'+[r.bits,r.type,r.muted||r.choice,r.worst,r.alphaMin,r.alphaMax,r.edge,r.peakRGB,r.high,r.negative]
    .map(v=>typeof v==='number'?round(v):plain(v)).join('|')+'|');
  }
  md.push('');
 }
 md.push('均差按 8 位码值表示。32 位 PNG 为预乘预览，超白与负值来自 AE 原生浮点回读。半透明最小值和最大值分开记录，以区分暗部整体增厚和局部发光扩张。任何按保护开关使峰值均差降为零的状态都需检查画面是否随之一同消失。','');
 return {'旁路核查.md':md.join('\n'),'差分明细.csv':'\uFEFF'+csv.map(row=>row.map(q=>q??'').join(',')).join('\r\n')+'\r\n',
  '逐帧与回执.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),batches},null,2)+'\n'};
}
function main(){
 const [run,...keys]=process.argv.slice(2).filter(v=>v!=='--check');A.ok(keys.length);
 const reports=keys.map(q=>load(run,q)),docs=printable(reports);
 const dest=path.join(out,'滤镜旁路-'+reports.map(q=>q.label).join('-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),verify=process.argv.includes('--check');
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [k,t]of Object.entries(docs)){const f=path.join(dest,k);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(t));else fs.writeFileSync(f,t,{flag:'wx'});}
 console.log(dest);
}
module.exports={compare,load,printable};if(require.main===module)main();
