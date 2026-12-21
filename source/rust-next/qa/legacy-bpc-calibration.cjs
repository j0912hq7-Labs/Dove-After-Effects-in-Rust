'use strict';
// A narrowly scoped comparison of the generated test charts only.
// The original same-project comparison remains strict about AEP identity.
const {fs,path,A,read,child,sha}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const {audit}=require('./legacy-bpc-report.cjs'),B=require('./legacy-bpc-metric.cjs');
const {measure}=require('./legacy-bpc-diff.cjs'),{geometry}=require('./legacy-chart-optical-bypass.cjs');
function spanIndices(points){
 const out=[];
 for(const n of points){
  if(!out.length||out.at(-1)[1]+1!==n)out.push([n,n]);else out.at(-1)[1]=n;
 }
 return out;
}
const quant=x=>+x.toFixed(8);
function inspect(image,raw){
 let highlight=0,cutWhite=0;const opacity=[],bands=[],top=image.depth===16?65535:255;
 A.equal(image.depth,raw.depth);A.equal(image.width,384);A.equal(image.height,192);
 for(let y=0;y<192;y++){
  let lost=false,shifted=false;
  for(let x=0;x<384;x++){
   const pos=y*384+x,a=pos*image.channels,b=pos*raw.channels;
   if(image.channels===4&&image.data[a+3]!==top)lost=true;
   if(x>=192&&x<288&&Math.abs(image.data[a]-raw.data[b])>5){
    shifted=true;highlight++;
    if(image.data[a]===6553)cutWhite++;
   }
  }
  if(lost)opacity.push(y);if(shifted)bands.push(y);
 }
 return {highlight,cutWhite,opacity:spanIndices(opacity),bands:spanIndices(bands)};
}
function validate(source){
 A.match(source,/^[0-9a-f]{8}\/[a-z0-9_-]{1,24}$/);
}
function paired(a,b){
 const context=['time','selection','resolution','layers','count','dirty','bpc','workingSpace','linear','bytes','session'];
 for(const k of context)A.deepEqual(a.returned[k],b.returned[k],k);
 A.equal(a.ae,b.ae);A.equal(a.returned.count,47);A.equal(a.returned.dirty,false);
 const anchors=[];
 for(const v of a.base){
  const other=b.base.find(n=>n.bits===v.bits);if(!other)continue;
  A.deepEqual(v.float?.values,other.float?.values,'source samples');
  for(const f of v.frames){
   const pair=other.frames.find(t=>t.key===f.key);A.ok(pair);
   for(const k of ['mode','key','frame','sha','pngDepth','channels','bytes','samples'])A.deepEqual(pair[k],f[k],k);
   anchors.push([v.bits,f.key,f.sha]);
  }
 }
 A.ok(anchors.length);
 return {anchors,sameFile:a.returned.sha===b.returned.sha};
}
function marks(r){
 const p=r.issues,flags=[];
 for(const phrase of p){
  let className;
  if(phrase.includes('外侧'))className='遮罩外覆盖';
  else if(phrase.includes('半透明')){
   className=r.half.rms>.01?'大幅增加半透明覆盖':'半透明小量差';
  }else if(phrase.includes('原不透明'))className='不透明漏底';
  else if(phrase.includes('纯黑'))className='黑样变化';
  else if(phrase.includes('超白'))className='超白样变化';
  else if(phrase.includes('负值'))className='负样变化';
  else if(phrase.includes('未还原'))className='旁路不一致';
  else className='其余';
  flags.push(className);
 }
 return flags;
}
function batch(run,source){
 validate(source);
 const q=audit(run,...source.split('/')),dir=q.proof;
 const at=f=>child(dir,f),summary=read(at('summary.json'));
 const get=f=>{const r=B.identify(at(f.file),f.bytes);A.equal(r.summary.sha,f.sha);return r.image;};
 return {q,source,summary,get};
}
function analyze(run,left,right){
 const a=batch(run,left),b=batch(run,right);
 const input=paired(a.summary,b.summary);
 const details=[],matrix=[],names={};let count=0;
 const raw=(bits,key)=>b.get(b.summary.base.find(v=>v.bits===bits).frames.find(f=>f.key===key));
 for(const row of b.q.rows){
  const {bits,type}=row,q=b.summary.items.find(z=>z.bits===bits&&z.type===type);
  const flags=marks(row);for(const f of flags)names[f]=(names[f]||0)+1;count+=flags.length;
  const byKey=k=>q.frames.find(x=>x.key===k);
  const edge=geometry(raw(bits,'edge'),b.get(byKey('edge')),'edge','edge');
  const nonneutral={};
  for(const key of row.off)nonneutral[key]=inspect(b.get(byKey(key)),raw(bits,key==='zero'?'peak':key));
  const losses={};
  for(const f of q.frames)if(f.mode==='opaque'&&f.delta.solidLoss)
   losses[f.key]={...inspect(b.get(f),raw(bits,f.key)),lost:f.delta.solidLoss,min:f.delta.min};
  const entry={bits,type,backend:row.backend,amount:row.amount,flags,issues:row.issues,edge,half:row.half,neutral:nonneutral,
   losses,rawPixels:q.frames.map(f=>[f.key,f.reference,f.sha]),float:row.float};
  details.push(entry);
  const prior=a.summary.items.find(z=>z.bits===bits&&z.type===type);
  if(!prior)continue;
  A.deepEqual(q.params,prior.params);A.equal(q.frames.length,11);
  const frames=[];
  for(let i=0;i<q.frames.length;i++){
   const x=prior.frames[i],y=q.frames[i];for(const k of ['key','frame','reference','mode'])A.deepEqual(y[k],x[k],k);
   const v=measure(a.get(x),b.get(y));frames.push({key:x.key,mode:x.mode,raw:x.reference,left:x.sha,right:y.sha,...v});
  }
  matrix.push({bits,type,frames});
 }
 A.equal(count,b.q.flags);
 const context=z=>({key:z.source,source:z.q.sources,summary:z.q.hash,ae:z.summary.ae,frames:z.q.frames,original:z.q.original,
  returned:z.summary.returned,layerHash:z.q.layerSignature});
 return {run,left:context(a),right:context(b),input,names,matrix,details};
}
function printable(q){
 const md=['# 故障与叠加的受控输入对照','',
  '仅比较 AE 另建的 384×192 色卡。两批来自同一隔离宿主，分别保留原件。文件名和工程文件长度相同。','',
  '前次原工程 SHA-256 为 '+q.left.original+'。','',
  '本次原工程 SHA-256 为 '+q.right.original+'。','',
  q.input.sameFile?'本轮开始的原工程文件哈希相同。':'两次原工程文件哈希不同，同工程对照已拒绝合并。以下只核对另建色卡的结果，不作为原工程逐字节一致证据。','',
  '两批各自在恢复后逐项复核本次原工程、47 层身份、时间、选择、显示分辨率和颜色配置。共有 '+q.input.anchors.length+' 张原始色卡的文件哈希逐张一致，32 位配对基准浮点读数一致。相同卡、参数、时间、位深和底图组成 '+q.matrix.length+' 组，每组 11 帧，其他组合单独保留在当次记录。','',
  '|位深|配方数|相同输入帧|完全相同 PNG|不透明帧变色像素合计|不透明帧覆盖变化合计|',
  '|---:|---:|---:|---:|---:|---:|'];
 for(const bits of [8,16,32]){
  const group=q.matrix.filter(x=>x.bits===bits),f=group.flatMap(x=>x.frames),opaque=f.filter(x=>x.mode==='opaque');
  md.push('|'+[bits,group.length,f.length,f.filter(x=>x.left===x.right).length,opaque.reduce((s,z)=>s+z.changed,0),opaque.reduce((s,z)=>s+z.alpha,0)].join('|')+'|');
 }
 md.push('','## 当前告警原样归类','','每条告警计一次，可能来自同一张图。小量差按均匀半透明误差的均方根不超过 0.01 单列，保留全部原警告。','');
 for(const [k,n]of Object.entries(q.names))md.push('- '+k+'共 '+n+' 条。');
 md.push('','## 按位深定位','',
  '|位深|卡片|写入版本|半透明均值|外圈平均 Alpha|外圈出现明显覆盖的像素|旁路差异|异常行|',
  '|---:|---|---|---:|---:|---:|---|---|');
 const csv=[['位深','卡片','版本','半透明均值','半透明均方根','最外 24 列 Alpha 均值','外侧明显变实像素','超白 R','负值 R','原始告警']];
 for(const z of q.details){
  const ext=z.edge.unexpectedLeft+z.edge.unexpectedRight;
  const fields=[z.bits,z.type,z.backend||'普通',z.half.mean,z.half.rms,z.edge.meanOuter,ext,z.float?.high[0],z.float?.negative[0],z.issues.join('、')];csv.push(fields);
  if(!z.flags.length)continue;
  const n=Object.entries(z.losses).map(([k,a])=>k+' '+a.opacity.map(pair=>pair.join('–')).join('、'));
  md.push('|'+[z.bits,z.type,z.backend||'普通',z.half.mean,z.edge.meanOuter,ext,Object.keys(z.neutral).join('、'),n.join('、')].join('|')+'|');
 }
 md.push('','外侧统计限于左右各 12 列中原本透明、结果 Alpha 超过 0.1 的像素。色卡中黑、超白或负样的变化可以来自转色、高光、噪声、位移或范围受限，须结合指定原生滤镜旁路再判断。只能从 sampleImage 的实际浮点值判断高低范围。','');
 const enc=csv.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 return {'色卡差分.md':md.join('\n'),'全量告警.csv':'\ufeff'+enc+'\r\n',
  '核查记录.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),...q},null,2)+'\n'};
}
function main(){
 const [run,left,right]=process.argv.slice(2);const verify=process.argv.includes('--check');
 const q=analyze(run,left,right),docs=printable(q);
 const dest=path.join(out,'同输入色卡-'+left.split('/')[1]+'-'+right.split('/')[1]+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [n,text]of Object.entries(docs)){
  const f=path.join(dest,n);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(text));else fs.writeFileSync(f,text,{flag:'wx'});
 }
 console.log(dest,q.names);
}
module.exports={paired,analyze,printable,marks,inspect};
if(require.main===module)main();
