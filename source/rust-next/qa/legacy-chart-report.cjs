'use strict';
// Offline. Validate only *completed* operator runs and create a new,
// content-derived report. No AE, CEP, user files or project loading.
const {fs,path,A,sha,read,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs');
const M=require('./legacy-chart-metric.cjs'),B=require('./legacy-bpc-metric.cjs');
const {distribution}=require('./legacy-bpc-report.cjs');
const {pulse}=require('./legacy-chart-radiance.cjs');
const timing=require('./legacy-chart-bands.cjs');
const round=x=>+x.toFixed(8);
const same=(x,y)=>path.resolve(x).toLowerCase()===path.resolve(y).toLowerCase();
function check(run,content,label){
 A.match(run,/^ae[0-9]+$/);A.match(content,/^[0-9a-f]{8}$/);A.match(label,/^[a-z0-9_-]{1,28}$/);
 const root=child(process.env.DOVE_LAB,run+'/pending/chart/'+content+'/'+label),at=f=>child(root,f);
 const files=fs.readdirSync(root).sort(),json=f=>read(at(f+'.json')),s=json('summary'),orig=json('original'),plan=json('plan');
 A.ok(s.restored&&!s.error&&!s.cancelled&&!s.hold,'only completed and restored runs');
 A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);A.ok(same(root,s.proof));
 A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);A.equal(s.session,orig.session);
 const end=files.filter(f=>/^returned-[0-9]+\.json$/.test(f));A.equal(end.length,1);A.deepEqual(s.returned,read(at(end[0])));
 for(const key of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])A.deepEqual(s.returned[key],orig[key],key);
 A.equal(orig.count,47);A.equal(orig.dirty,false);A.equal(s.content,orig.content);A.equal(s.rust.content,s.content);
 const records=files.filter(f=>/^[0-9]{5}-[^.]+\.json$/.test(f)),acks=new Map(),floats=[],tickets=[],hashes={};
 const index={run,content,label,root,group:s.plan.group,host:s.ae,session:s.session,frames:s.frames,items:s.items.length,
  flags:s.issues,commands:records.length,tickets:s.tickets.length,project:orig.sha,layers:orig.layers,returned:s.returned.sha,source:plan.sources};
 for(const name of files.filter(f=>f.endsWith('.json'))){
  const st=fs.lstatSync(at(name));A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);hashes[name]=sha(fs.readFileSync(at(name)));
 }
 let epoch=orig.epoch;
 for(const [i,f] of records.entries()){
  A.equal(+f.slice(0,5),i+1);const q=read(at(f)),op=f.slice(6,-5);
  if(q.ticket){
   A.equal(q.ticket.action,op);A.ok(!q.ticket.query&&!q.ticket.code);
   A.equal(q.req.expect.projectKey,epoch);tickets.push(q.ticket);continue;
  }
  if(op==='waitShot'){A.equal(q.data.shot.job,q.job.id);continue;}
  const req=q.request,r=q.data.result||q.data;
  A.equal(req.op,op);A.equal(req.session,s.session);A.equal(req.content,s.content);A.equal(req.tag,plan.tag);A.equal(req.epoch,epoch);
  A.ok(same(req.trial,s.trial)&&same(req.proof,root)&&same(req.main,orig.main));
  if(op==='create'||op==='reopen'||op==='restore'){
   const doc=q.data.doc||q.data;A.ok(doc.epoch&&doc.epoch!==epoch);epoch=doc.epoch;
   A.equal(doc.content,s.content);A.equal(doc.session,s.session);
  }
  if(['candidate','probe'].includes(op)&&q.data.result)A.ok(q.data.restored);
  if(req.output){
   const name=path.basename(req.output);A.ok(same(req.output,at(name))&&same(req.output,r.output));A.ok(!acks.has(name));
   if(op!=='mapRead'){
    A.equal(r.epoch,req.epoch);A.equal(r.frame,req.frame);A.equal(r.comp,req.ids.shot);A.deepEqual(r.target,req.target);A.equal(r.bpc,req.beforeBits);
   }else A.ok(r.restored&&r.uid===req.target.uid);
   acks.set(name,{op,req,r});
  }
  if(req.stamp){
   A.equal(r.epoch,req.epoch);A.equal(r.comp,req.ids.shot);A.deepEqual(r.target,req.target);
   const z=B.parseFloatPoints(r,req.stamp,req.points);A.ok(z.valid,z.error);
   floats.push({bits:req.beforeBits,uid:req.target?.uid||'',key:req.caseName,mask:req.mask,index:req.index,normalize:!!req.normalize,values:z.spots});
  }
 }
 A.deepEqual(tickets,s.tickets);A.equal(new Set(tickets.map(t=>t.id)).size,tickets.length);
 A.equal(records.at(-1).slice(6),'restore.json');A.equal(epoch,s.returned.epoch);
 A.equal(acks.size,s.frames);A.equal(files.filter(f=>f.endsWith('.png')).length,s.frames);
 const seen=new Set(),rows=[],statics={},loaded={},driver=s.plan.group.split('-')[0];
 function get(f,uid){
  A.ok(!seen.has(f.file),f.file+' duplicate');seen.add(f.file);
  const ack=acks.get(f.file);A.ok(ack,f.file+' missing ack');
  A.equal(ack.req.target?.uid||'',uid||'');
  if(f.frame!==undefined)A.equal(f.frame,ack.req.frame);
  if(f.bytesAtReply!==undefined)A.equal(f.bytesAtReply,ack.r.bytes);
  if(f.read&&ack.r.read)A.deepEqual(f.read,ack.r.read);
  const file=at(f.file);
  if(f.pngDepth){
   const {image,summary}=B.identify(file,f.bytes);A.equal(summary.sha,f.sha);A.deepEqual(summary.samples,f.samples);
   A.equal(summary.pngDepth,f.pngDepth);A.equal(summary.channels,f.channels);hashes[f.file]=summary.sha;return image;
  }
  const {data,meta}=M.identify(file);
  for(const [key,value] of Object.entries(meta))A.deepEqual(f[key],value,f.file+' '+key);
  hashes[f.file]=meta.sha;return data;
 }
 function float(uid,key,values){
  const actual=floats.find(z=>z.uid===uid&&z.key===key&&JSON.stringify(z.values)===JSON.stringify(values));
  A.ok(actual,'float observation absent '+uid+' '+key);
 }
 if(driver==='overlay'){
  A.deepEqual(s.raw,json('raw').frames);for(const f of s.raw)statics[f.sha]=get(f);
 }else if(driver==='bands'){
  A.deepEqual(s.comparisons,json('pairs'));
  for(const f of s.references)statics[f.sha]=get(f);
 }else{
  for(const bits of s.plan.depths){
   const raw=json('b'+bits+'-raw');loaded[bits]={};
   const values=raw.before||raw.raw||raw.baseline;
   if(values)float('',undefined,values);
   for(const [key,value] of Object.entries(raw.refs||{opaque:raw.opaque,half:raw.half})){
    const image=get(value);loaded[bits][key]=image;statics[value.sha]=image;
   }
  }
 }
 const bands={};
 for(const item of s.items){
  const {type,bits,target}=item,key=driver==='overlay'?type:driver==='bands'?item.set+'-'+item.name:'b'+bits+'-'+type;
  const uid=target.uid;
  A.deepEqual(item,json(key));
  const row={type,bits,uid,backend:item.backend||'',trial:key,frames:[]};rows.push(row);
  if(driver==='probe'){
   const refs={};
   for(const p of item.pairs){
    const q=floats.find(z=>z.uid===uid&&z.mask===p.mask&&z.index===p.index&&z.normalize===p.normalize&&JSON.stringify(z.values)===JSON.stringify(p.actual));
    A.ok(q,'missing probe float '+uid+' '+p.mask+' '+p.index);
    const raw=json('b'+bits+'-raw').raw,a=target.amount/100;
    for(const k of ['high','negative'])A.deepEqual(q.values[k].slice(0,3).map((z,i)=>+((z-(1-a)*raw[k][i])/a).toFixed(7)),p[k]);
    A.equal(p.kept,p.high.every(v=>v>1.001)&&p.negative.every(v=>v<-.001));
   }
   row.isolated=item.pairs.filter(p=>p.mask==='only').map(p=>({effect:p.effect[1],kept:p.kept,high:p.high,negative:p.negative}));
   for(const f of item.images){
    const image=get(f,uid);refs[f.mode]??=image;
    A.deepEqual(B.compare(loaded[bits][f.mode],image),f.delta);A.deepEqual(B.compare(refs[f.mode],image),f.vsOriginal);
    row.frames.push({key:f.label+'-'+f.mode,alpha:f.delta.min,max:f.delta.max,mae:f.vsOriginal.rgbMAE8,loss:f.delta.solidLoss});
   }
  }else if(driver==='radiance'){
   const refs={};
   for(const q of item.cases){
    const entry={key:q.key,high:q.float?.high[0],negative:q.float?.negative[0],settings:q.settings};row.frames.push(entry);
    if(q.float)float(uid,q.key==='restored'?'full':q.key,q.float);
    for(const mode of ['opaque','half']){
     const f=q[mode],image=get(f,uid);refs[mode]??=image;
     A.deepEqual(B.compare(loaded[bits][mode],image),f.delta);A.deepEqual(B.compare(refs[mode],image),f.vsFirst);
     if(mode==='opaque'){
      A.deepEqual(pulse(image),f.pulse);Object.assign(entry,{min:f.delta.min,loss:f.delta.solidLoss,mae:f.vsFirst.rgbMAE8,pulse:f.pulse.sd});
     }else entry.half=distribution(image,loaded[bits].half);
    }
   }
  }else if(driver==='bands'){
   const mirror=s.plan.charts.find(z=>z.name===item.set).mirror;
   const baseline=n=>timing.meanBands(statics[s.references.find(z=>z.file===item.set+'-raw-f'+n+'.png').sha],mirror);
   const before=baseline(17),after=baseline(18);
   const pics=[];
   for(const f of item.maps){
    const data=get(f,uid);A.deepEqual(timing.meanBands(data,mirror).map(x=>x[1]),f.values);
   }
   for(const f of item.steps){
    const data=get(f,uid);A.deepEqual(timing.meanBands(data,mirror),f.bands);A.deepEqual(M.compare(statics[f.raw],data),f.delta);
    A.deepEqual(f.progress,f.bands.map((v,i)=>timing.projection(before[i],after[i],v)));
    pics.push({frame:f.frame,data});
   }
   const result=timing.summarize(item);for(const name of Object.keys(result))A.deepEqual(result[name],item[name]);
   Object.assign(row,{half:item.half,contrast:item.contrast,flags:item.issues,maps:item.maps.map(f=>[f.variant,f.values])});
   const group=item.name.replace(/(?:14|86)$/,'');
   if(item.name.endsWith('14'))bands[item.set+'-'+group]=pics;
   if(item.name.endsWith('86')){
    const prior=bands[item.set+'-'+group],name=item.set+'-'+(group==='similar'?'14-86':group);
    const pair=s.comparisons.find(v=>v.name===name);A.deepEqual(pair,{name,...timing.paired(prior,pics)});
    row.pair={changed:pair.changed,peak:pair.peak,mae:pair.mae};delete bands[item.set+'-'+group];
   }
  }else{
   row.edits=item.edits.length;
   for(const f of item.frames){
    const image=get(f,f.key==='removed'?'':uid);
    if(driver==='overlay')A.deepEqual(M.compare(statics[f.raw],image),f.delta);
    else A.deepEqual(B.compare(statics[f.raw],image),f.delta);
    row.frames.push({key:f.key,min:f.min!==undefined?round(f.min/255):f.delta.min,loss:f.alpha??f.delta.solidLoss,edge:f.edge,mae:f.delta.mae,flags:f.issues,hash:f.rgba});
   }
   if(item.floats){
    for(const f of item.floats)float(uid,undefined,f.values);row.floats=item.floats;
   }
  }
 }
 A.equal(seen.size,s.frames);
 return {...index,otherReceipts:records.length-s.tickets.length,samples:floats.length,rows,hashes};
}
function printable(list){
 const head=['# 受控画面与旁路核查','','从已经恢复的试验副本回执重算像素结果。每一批独立核对 47 层基线哈希、返回的工程身份、连续请求和引擎回执。所有 PNG 与同名回执绑定，并核对最终文件、裸像素或抽样值和逐项差异。','',
  '表中“告警”为原执行脚本记录。诊断类脚本只验证请求是否执行及还原，实际画面结论由以下行逐一判断。RGB 平均绝对误差仅比较原不透明底图。半透明 PNG 的 RGB 为预乘值，半透只用原始 Alpha 统计。32 位场景范围只采用宿主的浮点采样。','',
  '|内容号|批次|项目|图像|原生浮点组|引擎回执|原告警|','|---|---|---:|---:|---:|---:|---:|'];
 for(const q of list)head.push('|'+[q.content,q.label,q.items,q.frames,q.samples,q.tickets,q.flags.length].join('|')+'|');
 if(list.some(x=>x.group==='radiance-lens'))head.push('','## 如何读旁路值','',
  '带正负样本的整机试验只在 32 位进行，8 位和 16 位记录像素覆盖。下表分开列出控件旁路与完整图层。真实画面通过与否需在对应版本重拍。','',
  '- 单独开启指定效果时，先扣除原片直通部分。多个颜色通道的完整向量见核查记录。任一效果分支高光不超过 1.001 或负样本不低于 −0.001，就列为范围受限。位移将测量点移出原色块时仍需结合位置复核。',
  '- gain 只检验 Echo 及局部曝光补偿，保留原有扩边和波形插件。该组能说明覆盖修复效果，高低样本仍可能被后续旧效果截断。',
  '- repeat-box0 为镜像延展后做三遍方框模糊并关闭重复边缘，repeat-turb8 在延展后施加水平扰动。脉冲位移只在有足够可见标记时参考。');
 const rows=[['版本','批次','位深','配方','对照','不透明底图最低α','额外透明像素','半透明平均α','半透明最低α','半透明最高α','超白R','负值R','不透明底RGB平均偏差','脉冲位移标准差','告警']];
 for(const q of list){
  head.push('','## '+q.label+' · '+q.group,'');
  for(const r of q.rows){
   const base=[q.content,q.label,r.bits??8,r.trial];
   if(r.isolated){
    const lost=r.isolated.filter(z=>!z.kept);
    head.push('- '+r.trial+'，'+(r.isolated.length?(lost.length?'单独传递正负样本受限的效果有 '+lost.map(z=>z.effect).join('、'):'单独开启的效果均保留了正负样本'):'本组仅检查覆盖与还原，不作浮点判断')+'。');
    for(const f of r.isolated)rows.push([...base,f.effect,'','','','','',f.high[0],f.negative[0],'','',f.kept?'':'正负色块范围受限']);
   }else if(r.half){
    head.push('- '+r.trial+'，五带半程帧 '+r.half.join('、')+'，前两带相对后两带的进度差 '+r.contrast+(r.pair?'，与窄档不同 '+r.pair.changed+' 帧':'')+'。');
   }else if(q.group.startsWith('radiance')){
    const row=r.frames.find(f=>f.key==='gain')||r.frames.find(f=>f.key==='repeat-box0')||r.frames.find(f=>f.key==='repeat-turb8');
    if(row)head.push('- '+r.trial+' 的 '+row.key+'，不透明底新增透明 '+row.loss+' 像素，半透明平均 '+row.half.mean+(row.high!==undefined?'，高低样本 '+round(row.high)+' 和 '+round(row.negative):'')+'。');
   }else head.push('- '+r.trial+'，调节 '+r.edits+' 次，实拍 '+r.frames.length+' 帧，原记录 '+q.flags.filter(x=>x.id.indexOf(r.type+'/')===0||x.id.indexOf(r.bits+'/')===0).length+' 条告警。');
   for(const f of r.frames)rows.push([...base,f.key,f.min??f.alpha,f.loss,f.half?.mean,f.half?.min,f.half?.max,f.high,f.negative,
    q.group.startsWith('radiance')?f.mae:'',f.pulse,f.flags?.join('、')]);
  }
  if(q.flags.length)head.push('','告警详情见核查记录。');
 }
 const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 return {'受控画面复核.md':head.join('\n')+'\n','像素对照.csv':'\ufeff'+csv+'\r\n','核查记录.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),batches:list},null,2)+'\n'};
}
function main(){
 const [run,...pairs]=process.argv.slice(2).filter(x=>x!=='--check'),verify=process.argv.includes('--check');
 A.ok(pairs.length);const reports=pairs.map(v=>{
  const a=v.split('/');A.equal(a.length,2);const q=check(run,...a);console.log(q.label,q.frames,q.samples,q.tickets,q.flags.length);return q;
 });
 const docs=printable(reports),dest=path.join(out,'色卡-'+reports.map(x=>x.label).join('-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [f,txt] of Object.entries(docs)){
  const file=path.join(dest,f);
  if(verify||fs.existsSync(file))A.equal(sha(fs.readFileSync(file)),sha(txt));
  else fs.writeFileSync(file,txt,{flag:'wx'});
 }
 console.log(dest);
}
module.exports={check,printable};
if(require.main===module)main();
