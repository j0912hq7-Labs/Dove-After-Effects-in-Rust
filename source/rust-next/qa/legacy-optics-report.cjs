'use strict';
// Re-evaluates *completed* chart captures. This is a pixel analysis,
// independent of the zero/positive flag count in the operator script.
const {A,fs,path,sha,read,child}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const {check}=require('./legacy-chart-report.cjs'),B=require('./legacy-bpc-metric.cjs');
const {geometry}=require('./legacy-chart-optical-bypass.cjs'),driver=require('./legacy-chart-optics.cjs');

function channel(im,x,y,k=0){
 if(im.channels===3&&k===3)return 1;
 return im.data[(y*im.width+x)*im.channels+k]/(im.depth===16?65535:255);
}
const r6=x=>Math.round(x*1e6)/1e6;
function spread(raw,image){
 // Red step between the neutral panel and the high panel at x=192.
 // Both levels come from this depth's own F18 PNG; no 32→8 transfer assumption.
 const left=channel(raw,144,96),right=channel(raw,240,96);A.ok(right-left>.1);
 function crossing(frac){
  const limit=left+frac*(right-left);let last=channel(image,140,96);
  for(let i=141;i<=244;i++){
   const v=channel(image,i,96);
   if(last<limit&&v>=limit)return i-1+(limit-last)/(v-last);
   last=v;
  }
  return null;
 }
 const p10=crossing(.1),p90=crossing(.9);
 return p10===null||p90===null?null:r6(p90-p10);
}
function rowCheck(pic){
 const max=pic.depth===16?65535:255;let changed=0,peak=0,errs=0,total=0;
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  let m=0;
  for(let k=0;k<3;k++){
   const v=Math.abs(pic.data[(y*384+x)*pic.channels+k]-pic.data[(96*384+x)*pic.channels+k]);
   m=Math.max(v,m);total+=v;
  }
  if(m>1)changed++;
  if(m>max*.01)errs++;
  peak=Math.max(peak,m);
 }
 return {max:r6(peak/max),changed,severe:errs,mae:r6(total/(192*384*3*max))};
}
function load(run,source){
 const parts=source.split('/');A.equal(parts.length,2);
 const meta=check(run,...parts),{group}=meta;
 A.ok(/^optics(?:-bypass)?(?:-pilot)?$/.test(group));
 const isBypass=group.includes('bypass'),file=f=>child(meta.root,f),json=n=>read(file(n+'.json'));
 const summary=json('summary'),records=fs.readdirSync(meta.root).sort().filter(f=>/^\d{5}-(optics|candidate)\.json$/.test(f)).map(x=>read(file(x)));
 const images=new Map();
 function get(f){
  if(!images.has(f.sha)){
   const z=B.identify(file(f.file),f.bytes);A.equal(z.summary.sha,f.sha);images.set(f.sha,z.image);
  }
  return images.get(f.sha);
 }
 let n=0;const results=[];
 for(const item of summary.items){
  const bits=item.bits,raw=json('b'+bits+'-raw').refs;
  const floats=new Map(item.floats.map(z=>[z.key,z.values]));
  const at=summary.plan.choices?.map(k=>[k,[]])||[],scenarios=new Map(at);
  const baseline=key=>raw[key]??raw[key+'18'];
  const r=get(baseline('opaque'));A.equal(rowCheck(r).changed,0);
  for(const f of item.frames){
   if(f.key==='removed')continue;
   const key=f.key,mode=f.mode,rawItem=raw[mode+f.frame]??raw[mode];
   A.ok(rawItem&&rawItem.sha===f.raw,'raw anchor '+key);
   const input=get(rawItem),pic=get(f),d=B.compare(input,pic);
   A.deepEqual(d,f.delta);
   const shape=geometry(input,pic,key,mode),row=mode==='opaque'?rowCheck(pic):null;
   const width=mode==='opaque'?spread(input,pic):null;
   if(isBypass){
    A.deepEqual(shape,f.shape);A.ok(scenarios.has(key));scenarios.get(key).push(mode);
    const q=records.find(z=>z.request.output===file(f.file));A.ok(q&&q.data.restored);
    A.equal(q.request.choice,key);A.equal(q.data.choice,key);A.equal(q.request.mode,mode);A.deepEqual(q.data.added,f.settings);
   }else{
    const q=records[n++];A.ok(q);A.deepEqual(f.read,q.data);A.equal(q.request.frame,f.frame);
    A.equal(q.request.target.uid,item.target.uid);A.equal(f.read.uid,item.target.uid);
    A.deepEqual(f.read.params,f.params);
    A.deepEqual(driver.verify(bits,f.params,f.frame,f.read),[]);
   }
   const nativeFloat=floats.get(key);
   const high=nativeFloat?.high[0],negative=nativeFloat?.negative[0];
   const issues=[];
   if(mode==='opaque'){
    if(d.solidLoss)issues.push('不透明区失去覆盖');
    if(row.changed)issues.push('等高条纹出现纵向色差');
    if(shape.vertical&&d.rgbMAE8>.01)issues.push('仅竖向模糊改变竖直条纹');
    if(shape.maxLeftRed>.01)issues.push('左部黑场受影响');
    if(high!==undefined&&(!(high>1)||!(negative<0)))issues.push('高光或负值范围受限');
   }
   if(mode==='edge'&&(shape.unexpectedLeft||shape.unexpectedRight))issues.push('透明外缘出现明显覆盖');
   if(mode==='edge'&&d.center)issues.push('内部透明度变化');
   if(mode==='half'&&d.overOneCode)issues.push('半透明误差超过一码');
   if(mode==='clear'&&d.max)issues.push('透明输入变实');
   results.push({bits,key,mode,frame:f.frame,file:f.file,sha:f.sha,read:f.read?.values,settings:f.settings,
    width,row,shape,delta:d,high,negative,issues});
  }
  for(const [k,modes]of scenarios)A.deepEqual(modes,summary.plan.modes,k);
 }
 if(!isBypass)A.equal(n,records.length);
 else A.equal(records.length,results.length+summary.items.reduce((total,q)=>total+q.floats.length,0));
 return {...meta,rows:undefined,results};
}
function printable(list){
 const md=['# 柔焦光学差分复核','',
  '分析对象为 384×192 合成测试卡。每帧校验文件哈希、引擎票据、图层身份和原始数据。所有标签须已回到同一 47 层验收副本。单次执行中没有报错，仅表示运行时的检查通过。附表另按画面特征判断。','',
  '图案只有纵向色条，任一条上从顶到底都应接近同色。记录各像素与该列中央行的最大通道差，超过一个 PNG 量化单位时计入纵向偏差。竖向模糊不应跨列混色。原始灰到亮的红通道过渡中心位于 x=192，按各自原图的 10% 和 90% 阈值线性插值测量边缘宽度。','',
  '软边检查按最左、最右各 12 列计数。只计算原本透明、处理后 Alpha 大于 0.1 的像素。正常软边过渡另计，不将羽化范围内所有覆盖变化都视为失真。32 位 PNG 具有宿主的亮度转移，超白与负值只据 sampleImage 原生读数。',''];
 const csv=[['内容号','标签','位深','档位','画面','帧','中心边缘宽度 px','纵向偏差超过一码的像素','纵向最大偏差','左上角红','左缘中央红','外圈平均 Alpha','外圈透明转明显覆盖像素','底图不透明区失去覆盖','全图最低 Alpha','全图最高 Alpha','高光 R','负值 R','观察','文件','SHA256']];
 for(const v of list){
  const reject=v.results.filter(q=>q.issues.length);
  md.push('## '+v.content+' · '+v.label+' · '+v.group,'',
   '共核对 '+v.frames+' 张图、'+v.samples+' 组浮点取样与 '+v.tickets+' 个面板请求。运行时告警 '+v.flags.length+' 条，复查发现 '+reject.length+' 个拍摄状态有待核实的画面差异。','',
   '|位深|档位|中央边宽 px|纵向偏差像素|左上角红|外圈平均 Alpha|外圈明显覆盖像素|超白 R|负值 R|',
   '|---:|---|---:|---:|---:|---:|---:|---:|---:|');
  for(const q of v.results){
   const s=q.shape;
   csv.push([v.content,v.label,q.bits,q.key,q.mode,q.frame,q.width,q.row?.changed,q.row?.max,s.top[0],s.middle[0],s.meanOuter,s.unexpectedLeft+s.unexpectedRight,q.delta.solidLoss,q.delta.min,q.delta.max,q.high,q.negative,q.issues.join('、'),q.file,q.sha]);
   if(q.mode!=='opaque')continue;
   const isBypass=v.group.includes('bypass');
   if(!isBypass&&!['ordinary','regular','i200','s1','s2','s0','max-f15','max-f21'].includes(q.key))continue;
   const edge=v.results.find(z=>z.bits===q.bits&&z.mode==='edge'&&z.key===(isBypass?q.key:q.key==='s0'?'max-edge':null));
   md.push('|'+[q.bits,q.key,q.width??'—',q.row.changed,s.top[0],edge?.shape.meanOuter??'—',edge?edge.shape.unexpectedLeft+edge.shape.unexpectedRight:'—',q.high===undefined?'—':r6(q.high),q.negative===undefined?'—':r6(q.negative)].join('|')+'|');
  }
  md.push('');
  if(v.group.includes('bypass')){
   md.push('product 和 restored 是试验前后的在用配方，bare 是两项都停用。box0 和 box1 对应单独的三遍方框模糊，分别关闭和开启重复边缘。r1 至 r3 先做 CC RepeTile 的三个模式再做同一方框模糊。后缀 -v 仅竖向。','');
  }else{
   md.push('ordinary 为原常用档，regular 为 5.0 档双 100%，i200 为旧强度 200%，s0、s1、s2 为旧强度 200%、倍率 300% 下的双向、水平、垂直。未拍摄的组合以破折号表示。','');
  }
 }
 const doc={analysis:sha(fs.readFileSync(__filename)),batches:list};
 const csvText=csv.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 return {'复核.md':md.join('\n')+'\n','空间差分.csv':'\ufeff'+csvText+'\r\n','证据.json':JSON.stringify(doc,null,2)+'\n'};
}
function main(){
 const [run,...keys]=process.argv.slice(2).filter(v=>v!=='--check'),checkOnly=process.argv.includes('--check');
 A.ok(keys.length>0);const results=keys.map(k=>load(run,k));
 const docs=printable(results),dest=path.join(out,'光学差分-'+results.map(q=>q.label).join('-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!checkOnly)fs.mkdirSync(dest,{recursive:true});
 for(const [name,txt] of Object.entries(docs)){
  const f=path.join(dest,name);if(checkOnly||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(txt));
  else fs.writeFileSync(f,txt,{flag:'wx'});
 }
 console.log(dest);
}
module.exports={load,printable,rowCheck,spread};
if(require.main===module)main();
