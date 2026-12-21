'use strict';
// Completed, immutable native chart receipts only. Never require native-lib.
const {fs,path,A,sha,read,child}=require('./legacy-plan.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {out}=require('../inventory/legacy-data.cjs');
const round=x=>+x.toFixed(8);
function exposure(alpha,raw,fx){return fx.slice(0,3).map((v,i)=>round((v-(1-alpha)*raw[i])/alpha));}
function frameInfo(dir,f){
 const p=child(dir,f.file),{image,summary}=metric.identify(p,f.bytes);
 A.equal(summary.sha,f.sha);A.equal(summary.pngDepth,f.pngDepth);A.deepEqual(summary.samples,f.samples);
 return image;
}
function distribution(image,raw){
 const top=image.depth===16?65535:255;
 let sum=0,sq=0,min=1,max=0,low=0,high=0,total=0;
 for(let i=0;i<image.width*image.height;i++){
  const a=image.channels===4?image.data[4*i+3]/top:1,b=raw.channels===4?raw.data[4*i+3]/top:1;
  sum+=a;sq+=(a-b)**2;min=Math.min(min,a);max=Math.max(max,a);low+=+(a-b<-.002);high+=+(a-b>.002);total++;
 }
 return {mean:round(sum/total),min:round(min),max:round(max),rms:round(Math.sqrt(sq/total)),over002:high,under002:low,total};
}
function audit(run,content,label){
 A.match(run,/^ae[0-9]+$/);A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^[A-Za-z0-9_-]{1,28}$/);
 const dir=child(process.env.DOVE_LAB,run+'/pending/bpc/'+content+'/'+label),summary=child(dir,'summary.json');
 const s=read(summary),initial=read(child(dir,'original.json')),plan=read(child(dir,'plan.json'));
 A.equal(s.content,content);A.equal(s.run,run);A.equal(s.label,label);A.equal(s.restored,true);
 A.ok(!s.error&&!s.hold&&!s.cancelled);A.equal(s.session,initial.session);
 for(const key of ['sha','layers','bpc','dirty','content','workingSpace','linear','resolution','selection'])A.deepEqual(s.returned[key],initial[key]);
 A.equal(initial.count,47);A.equal(plan.content,content);
 A.equal(new Set(s.tickets.map(x=>x.id)).size,s.tickets.length);
 const refs={},floats={},checks=[],rows=[];
 for(const base of s.base){
  A.deepEqual(base,read(child(dir,'b'+base.bits+'-raw.json')));
  refs[base.bits]={};floats[base.bits]=base.float?.values;
  for(const f of base.frames){refs[base.bits][f.key]={data:frameInfo(dir,f),sha:f.sha};checks.push(f.sha);}
 }
 for(const row of s.items){
  const {bits,type}=row,raw=refs[bits];A.deepEqual(row,read(child(dir,'b'+bits+'-'+type+'.json')));
  const byKey={},coverage={},fr=[];
  for(const f of row.frames){
   const baseline=raw[['zero','removed'].includes(f.key)?'peak':f.key];
   A.equal(f.reference,baseline.sha);const img=frameInfo(dir,f);
   const delta=metric.compare(baseline.data,img);A.deepEqual(delta,f.delta);
   if(f.key==='half')coverage.half=distribution(img,baseline.data);
   byKey[f.key]=delta;checks.push(f.sha);fr.push({key:f.key,sha:f.sha,raw:f.reference});
  }
  const v=row.float?.values,ref=floats[bits],a=row.params.amount/100;
  const branch=v&&ref?Object.fromEntries(['black','grey','high','negative'].map(k=>[k,exposure(a,ref[k],v[k])])):null;
  const full=Object.values(byKey).filter(v=>v).length;
  A.equal(full,11);
  const edge=byKey.edge,off=['zero','removed','outside','first','last'].filter(k=>byKey[k].different||byKey[k].rgbMAE8);
  const constant=Object.entries(byKey).filter(([k])=>!['half','edge','clear'].includes(k)).reduce((n,[,e])=>n+e.solidLoss,0);
  const verdict=coverage.half.over002>0||coverage.half.under002>0?'均匀半透明异常':
   coverage.half.rms===0?'半透明一致':'半透明存在量化偏差';
  const passThrough=branch&&branch.high.every(v=>v>1)&&branch.negative.every(v=>v<0);
  const alias=type==='interlace_comb'?.6:type==='vhs_tape_drop'?.275:0;
  const echo=alias?{coefficient:alias,reference:round(.5+.5*(.46+.46*.46)*.8*alias),
   observed:coverage.half.mean}:null;
  rows.push({label,bits,type,backend:row.backend,amount:row.params.amount,uid:row.target.uid,
   ...coverage,verdict,echo,off,constant,clear:byKey.clear.max,edge:{changes:edge.overOneCode,center:edge.center,exterior:edge.exterior},
   float:v,branch,passThrough,issues:row.issues,frames:fr});
 }
 A.equal(checks.length,s.frames);A.equal(rows.reduce((n,q)=>n+q.issues.length,0),s.issues);
 return {label,run,content,ae:s.ae,hash:sha(fs.readFileSync(summary)),proof:s.proof,frames:s.frames,flags:s.issues,raw:floats,rows,
  original:initial.sha,layerSignature:initial.layers,returned:s.returned.sha,sources:plan.sources};
}
function documents(runs){
 const rows=runs.flatMap(s=>s.rows),id=runs.map(s=>s.label).join('、');
 const md=['# 位深、透明与超白复核','',
  id+'。逐张复核 PNG 摘要、原片引用、逐项回执、裸像素偏差，以及 47 层测试副本的保存状态与返回哈希。只读已结束的试验。每项原告警保留，不修改判定阈值。',''];
 for(const s of runs)md.push('- '+s.label+'，内容号 '+s.content+'，'+s.frames+' 帧，'+s.rows.length+' 组，'+s.flags+' 条原始告警。');
 md.push('','## 覆盖与范围','',
  '表中末两列是对 32 位原生浮点采样做的反推。对正常混合、底图不透明的固定色块，效果分支约为（合成值 − 原片×未混入比例）÷混入比例。保留底图时，合成结果仍可能超过 1，单看合成值不足以判定效果分支保留了超白。仅用于定位，具体责任效果须在单独旁路试验中确认。','',
  '|批次|位深|卡片|半透明平均|最小至最大|边缘变化像素|超白分支 R|负值分支 R|','|---|---:|---|---:|---:|---:|---:|---:|');
 for(const q of rows)md.push('|'+[q.label,q.bits,q.type,q.half.mean,q.half.min+' – '+q.half.max,q.edge.changes,q.branch?.high?.[0]??'—',q.branch?.negative?.[0]??'—'].join('|')+'|');
 const leak=rows.filter(q=>q.clear||q.edge.exterior||q.edge.center||q.off.length||q.constant);
 const double=rows.filter(q=>q.echo&&q.half.mean>.55),clip=rows.filter(q=>q.branch&&!q.passThrough);
 md.push('','## 原因分级','',
  '- 原不透明位置丢覆盖、全透明区新增覆盖、离羽化带较远的内外侧变化，或归零与窗外不一致的组数为 '+leak.length+'。羽化带内的位置变化另外统计，几何效果可能移动边缘。','- 有 '+double.length+' 组恒定半透明显著增厚。交错梳齿和磁带掉帧在 8 位便可复现。按原生 Echo 的 2 次回声、衰减 0.46 与实际混合比推算，半透明应分别增至 0.661184 与 0.573876 附近，和实测一致。需单独校验回声起始强度及动态遮罩。','- 16/32 位部分组半透明分布跨过 127/255 至 128/255 附近，均值仍接近 0.5。它们仍是精度损失，不应归类为重复合成。16 位扫光约差一个 AE 16 位内部量化步长。','- 有 '+clip.length+' 组 32 位的超白或负值分支未保留原范围。持续亮扫保留正负范围。老显像管和磁带掉帧有主动加噪，纯黑变亮应先隔离噪声再判断。','- 不能据此证明某个效果单独负责。下一步先在校准副本上逐组旁路并对照原生浮点值，保留原有 8 位画面，单独测试回声归一和高位深路径。','',
  '执行 node qa/legacy-bpc-report.cjs '+runs[0].run+' '+runs[0].content+' '+runs.map(s=>s.label).join(' ')+' --check 可重算。');
 const fields=['批次','位深','卡片','强度','半透明最小','半透明最大','半透明平均','半透明均方根误差','额外不透明区变化','边缘变化','远外侧','内部','全透明最大','恢复异常','超白原读R','负值原读R','超白分支R','负值分支R','分类','原告警'];
 const csv=[fields,...rows.map(q=>[q.label,q.bits,q.type,q.amount,q.half.min,q.half.max,q.half.mean,q.half.rms,q.constant,q.edge.changes,q.edge.exterior,q.edge.center,q.clear,
   q.off.join('/'),q.float?.high?.[0],q.float?.negative?.[0],q.branch?.high?.[0],q.branch?.negative?.[0],q.verdict,q.issues.join('/')])];
 const esc=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
 return {'色深复核.md':md.join('\n')+'\n','色深复核.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),runs},null,2)+'\n',
  '半透明与浮点.csv':'\ufeff'+csv.map(r=>r.map(esc).join(',')).join('\r\n')+'\r\n'};
}
function main(){
 const [run,content,...labels]=process.argv.slice(2).filter(s=>s!=='--check'),check=process.argv.includes('--check');
 A.ok(labels.length);const runs=labels.map(q=>audit(run,content,q)),files=documents(runs);
 const dest=path.join(out,'色深-'+content+'-'+labels.join('-')+'-'+sha(JSON.stringify(files)).slice(0,12));
 if(!check)fs.mkdirSync(dest,{recursive:true});
 for(const [name,text] of Object.entries(files)){
  const f=path.join(dest,name);if(check||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(text));
  else fs.writeFileSync(f,text,{flag:'wx'});
 }
 console.log(dest,runs.map(q=>[q.label,q.frames,q.flags]));
}
module.exports={audit,exposure,distribution};
if(require.main===module)main();

