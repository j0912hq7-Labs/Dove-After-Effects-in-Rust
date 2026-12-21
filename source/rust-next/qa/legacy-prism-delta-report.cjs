'use strict';
// Offline-only. The outer audit verifies original, restoration, session,
// software content, host files, trial location and every JSON receipt.
const {A,path,read}=require('./legacy-plan.cjs');
const d=require('./legacy-chart-prism-delta.cjs'),m=require('./legacy-bpc-metric.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes}){
 A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.deepEqual(s.plan,d.options('prism-delta'));
 let epoch=original.epoch,before=null,index=0,i=0,all=0;
 const rows=[],flags=[],diagrams=new Set(),pictures=new Set(),keys=new Set();
 let images={};
 const order=s.plan.modes.flatMap(mode=>[...s.plan.methods,'end'].map(method=>({mode,method})));
 for(const name of records){
  A.equal(+name.slice(0,5),++i);
  const op=name.slice(6,-5),entry=read(file(name)),req=entry.request,result=entry.data;
  A.equal(req.session,s.session);A.equal(req.tag,plan.tag);A.equal(req.content,s.content);A.equal(req.op,op);
  A.equal(req.epoch,epoch);A.equal(req.target,null);
  A.ok(same(req.main,original.main)&&same(req.trial,s.trial)&&same(req.proof,origin));
  if(op==='create'||op==='restore'){
   const doc=result.doc||result;
   A.equal(doc.content,s.content);A.equal(doc.session,s.session);A.notEqual(doc.epoch,epoch);
   if(op==='create'){A.equal(i,1);A.equal(doc.bpc,32);A.deepEqual(result.ids,s.sets[0]);}
   else A.equal(i,records.length);
   epoch=doc.epoch;continue;
  }
  A.deepEqual(req.ids,s.sets[0]);A.equal(req.beforeBits,32);
  if(op==='check'){
   A.equal(result.doc.epoch,epoch);A.equal(result.doc.bpc,32);A.equal(result.doc.id,req.ids.shot);
   A.equal(result.target,null);continue;
  }
  const {method,mode}=order[index++],end=method==='end';
  A.equal(op,end?'prismDeltaEnd':'prismDelta');A.equal(req.method,method);A.equal(req.mode,mode);
  A.deepEqual(req.before,before);A.deepEqual(req.oldRecipe,before?d.channels(before.method):[]);
  d.source(req,"if(x.op==='frame')result=frame();");d.verify(req,result);
  if(end){before=null;images={};continue;}
  if(!before){A.ok(!diagrams.has(result.comp));diagrams.add(result.comp);}
  const row=s.items[all++],id=d.key(mode,method),f=id+'.png';
  A.equal(row.id,id);A.ok(same(path.join(origin,f),result.output));A.ok(!pictures.has(f));pictures.add(f);
  A.deepEqual(row,json(id));A.ok(!keys.has(id));keys.add(id);
  const {image,summary}=m.identify(file(f));A.equal(summary.pngDepth,16);A.equal(summary.file,f);
  hashes[f]=summary.sha;summary.bytesAtReply=result.bytes;images[method]=image;
  const metrics=d.signal(mode,method,images),issues=d.flags(mode,method,metrics);
  if(method==='raw'){
   if(mode!=='signed')m.baseline(mode,18,summary,32);
   A.deepEqual(issues,[]);
  }
  if(method==='again')A.deepEqual(image.data,images.raw.data);
  A.deepEqual(row,{id,method,mode,summary,receipt:result,...metrics,issues});
  for(const reason of issues)flags.push({id,reason});
  rows.push({...row,record:name});
  before={comp:result.comp,source:result.source,meter:result.meter,layers:result.layers,
   method,mode,epoch,output:result.output,bytes:summary.bytes};
 }
 A.equal(before,null);A.equal(index,order.length);A.equal(all,s.frames);A.equal(s.items.length,all);
 A.equal(names.filter(f=>f.endsWith('.png')).length,all);A.equal(diagrams.size,s.plan.modes.length);
 A.equal(epoch,s.returned.epoch);A.equal(records.at(-1).slice(6), 'restore.json');A.deepEqual(s.issues,flags);
 return {run,key,root,group:s.plan.group,session:s.session,content:s.content,label:s.label,engine:s.rust.sha,original:original.sha,
  restored:s.returned.sha,frames:s.frames,rows,flags,hashes,source:plan.sources,records:i};
}
function render(r){
 const md=['# 原生通道差值试验','',r.content+' / '+r.label+' · AE 32 位 · '+r.frames+' 张图、'+r.records+' 份原始回执、'+r.flags.length+' 条检测信号。','',
  '三份独立测试合成分别测不透明、正负颜色和羽化遮罩。一次只提交一张图，前一张 PNG 完整且文件长度稳定后才允许改变该测试合成。每组首帧是原片，末帧移除临时色散后与原片逐像素相同。关闭夹具后已核对原 47 层和保存状态。','',
  'stock 直接使用原生 VR。add 和 linear 分别以加法、线性光混合颜色差值。zero 保持同样的两条处理链，只把位移设为零。red 和 blue 分别测试单通道。side 叠加两路，lens 测镜头红绿两路。未在产品图上安装这些组合。','',
  '正负颜色读出只在独立测试层加 0.5，按 PNG 的十分之一编码比例换算。下表列出的是量化读数，不能替代浮点采样。透明度和单通道叠加偏差以 65535 个刻度计。色差像素数逐通道排除两码以内的量化差异。','',
  '|效果|不透明 Alpha 峰值|羽化 Alpha 峰值|羽化不透损失|变色像素 R/G/B|与原生目标 RGB 均差|较独立分量最大差|高光 RGB|负值 RGB|',
  '|---|---:|---:|---:|---|---|---|---|---|'];
 for(const method of d.options(r.group).methods){
  const [o,s,e]=['opaque','signed','edge'].map(mode=>r.rows.find(v=>v.method===method&&v.mode===mode));
  const join=row=>row.map(v=>+v.toFixed(5)).join(' / ');
  md.push('|'+[method,Math.round(o.delta.worst*65535),Math.round(e.delta.worst*65535),e.delta.solidLoss,
   join(o.changed),join(o.rgb),o.separate?join(o.separate):'—',join(s.high),join(s.negative)].join('|')+'|');
 }
 md.push('','“与原生目标 RGB 均差”按对应原生位移结果计算，被指定保持不动的通道使用原片作参照。偏差值以 8 位等效的 PNG 码值表示。具体检测项和效果参数回读见逐帧复核。','');
 return {'通道差值复核.md':md.join('\n'),'逐帧复核.json':JSON.stringify(r,null,2)+'\n'};
}
module.exports={audit,render};

