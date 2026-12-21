'use strict';
// Deterministic synthetic transforms and near-edge counterexamples.
// This executable never opens AE or searches for footage.
const em=require('./legacy-emblem.cjs');
const {A,read,path,fs,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs');
function specs(){
 const base=em.tests()[0],all=em.tests().map(t=>({...t,group:'nominal'}));
 let seed=30873;
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<108;i++){
  const scale=.50+1.5*rand(),angle=-30+60*rand(),portrait=i%2===0,w=portrait?120:214,h=portrait?214:120;
  const target=[.38+.24*rand(),.38+.24*rand()],anchor=[.2+.6*rand(),.2+.6*rand()];
  all.push({...base,name:'pose-'+i,group:'pose',w,h,anchor,target,scale,angle,alpha:i%3===2?.50:1,pm:i%3===2,cutout:i%4===3});
 }
 for(const group of ['crop','duplicate','radial','two-axes','border','hidden','unrelated','over-angle','over-zoom']){
  for(let n=0;n<24;n++){
   const g=n/23;
   const t={...base,name:group+'-'+n,group,angle:-28+55*g,scale:.75+g*.5,target:[.66,.51],refuse:true};
   if(group==='crop')t.target=[.971,.5];
   if(group==='duplicate'){t.twin=[.255,.53];t.target=[.741,.53];}
   if(group==='radial')t.radial=true;
   if(group==='two-axes')t.twin=[.25,.3];
   if(group==='border'){
    t.target=[.90+.10*g,.49];
    t.edgeMargin=(1-t.target[0])*t.w-.16*t.h*t.scale;
    t.refuse=t.edgeMargin<1.5;
   }
   if(group==='hidden')t.hide=true;
   if(group==='unrelated')t.different=true;
   if(group==='over-angle')t.angle=n%2===0?35+12*g:-35-12*g;
   if(group==='over-zoom')t.scale=2.10+.26*g;
   all.push(t);
  }
 }
 return all;
}
function compare(a,b){
 A.equal(a.length,b.length);A.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
 return Math.max(...a.map((v,k)=>Math.abs(v-b[k])));
}
const median=v=>[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];
function stats(rows){
 const valid=rows.filter(v=>!v.spec.refuse),bad=rows.filter(v=>v.spec.refuse);
 const result={total:rows.length,valid:valid.length,invalid:bad.length,
  status:Object.fromEntries([0,1,2,3,4,5].map(k=>[k,rows.filter(v=>v.current[0]===k).length])),
  visionDelta:Math.max(...rows.map(r=>r.matched)),
  packedMs:median(valid.map(v=>v.visionMs)),
  maxDelta:Math.max(...rows.map(r=>compare(r.native,r.current))),
  legacyDelta:Math.max(...rows.map(r=>compare(r.legacy,r.oldNative))),
  currentMedian:[0,1,2].map(i=>median(valid.map(v=>v.err[i]))),
  oldMedian:[0,1,2].map(i=>median(valid.map(v=>v.oldErr[i]))),
  max:[0,1,2].map(i=>Math.max(...valid.map(v=>v.err[i]))),
  oldMax:[0,1,2].map(i=>Math.max(...valid.map(v=>v.oldErr[i]))),
  oldHigh:bad.filter(v=>v.legacy[9]>.90).length,
  oldMs:median(valid.map(v=>v.legacyMs)),currentMs:median(valid.map(v=>v.currentMs))};
 return result;
}
function verify(e,regenerate=false){
 const expected=specs();
 A.equal(e.rows.length,expected.length);
 A.deepEqual(e.artifacts.source,em.sourceHash());
 for(const [i,row] of e.rows.entries()){
  A.deepEqual(row.spec,expected[i]);const t=row.spec,q=row.current;
  if(regenerate)A.equal(sha(em.render(t).rgba),row.rgba);
  A.ok(row.matched<.001&&row.visionReply.length===12);
  if(row.visionBytes===row.rgba)A.deepEqual(row.matched,compare(q,row.visionReply));
  A.ok(q.length===12&&q.every(Number.isFinite),t.name);
  A.deepEqual(em.errors(t,q),row.err);
  A.deepEqual(em.errors(t,row.legacy),row.oldErr);
  A.ok(compare(q,row.native)<.001,t.name+' native divergence');
  if(t.refuse){
   A.ok(q[0]>0&&q[0]<=5,t.name+' would update a protected case');
   A.deepEqual(q.slice(1,3),q.slice(3,5));A.deepEqual(q.slice(5,10),[0,0,1,0,0]);
  }else{
   A.equal(q[0],0,t.name+' rejected');A.ok(q[9]>0&&q[9]<=1&&q[10]-q[11]>=.03999);
   A.ok(row.err[0]<1.8&&row.err[1]<.045&&row.err[2]<2,t.name+' missed pose');
  }
 }
 A.deepEqual(e.stats,stats(e.rows));
}
function run(){
 return em.compiled(({match,native,artifacts})=>{
  const rows=[],source=specs(),vision=require('../Dove/js/vision-engine.cjs').open();
  const packed=(rgba,t)=>vision.anchors(rgba.subarray(0,rgba.length/2),rgba.subarray(rgba.length/2),t.w,t.h,t.anchor);
  artifacts.vision=vision.sha;
  artifacts.visionJs=sha(fs.readFileSync(require.resolve('../Dove/js/vision-engine.cjs')));
  for(const anchor of [[-1,.5],[1.5,.5],[NaN,0],[Infinity,.1]])A.throws(()=>vision.anchors(Buffer.alloc(24*24*4),Buffer.alloc(24*24*4),24,24,anchor));
  A.throws(()=>vision.anchors(Buffer.alloc(1),Buffer.alloc(1),24,24,[.5,.5]));
  for(let k=0;k<source.length;k+=8){
   const items=source.slice(k,k+8).map(em.render);
   const baseline=native(items,true),actual=native(items);
   for(const [index,item] of items.entries()){
    const {rgba,...spec}=item;
    const t0=performance.now(),current=match(item),t1=performance.now(),legacy=match(item,true),t2=performance.now();
    const transfer=!item.pm&&item.alpha!==1?em.render({...spec,pm:true}):item;
    const reference=transfer===item?current:match(transfer);
    const started=performance.now(),visionReply=packed(transfer.rgba,item),visionMs=performance.now()-started;
    const matched=compare(visionReply,reference);
    A.ok(matched<.001,spec.name+' packaged result drifted');
    rows.push({spec,rgba:sha(rgba),current,native:actual[index],legacy,oldNative:baseline[index],
     visionReply,visionMs,visionBytes:sha(transfer.rgba),matched,
     err:em.errors(spec,current),oldErr:em.errors(spec,legacy),currentMs:t1-t0,legacyMs:t2-t1});
   }
  }
  const e={date:new Date().toISOString(),node:process.version,os:process.platform,arch:process.arch,artifacts,
   harness:sha(fs.readFileSync(__filename)),wrapper:sha(fs.readFileSync(require.resolve('./legacy-emblem.cjs'))),stats:stats(rows),rows};
  verify(e);return e;
 });
}

function docs(e){
 const s=e.stats,r3=x=>x.toFixed(4);
 const md=['# 物体匹配同输入复核','',e.date+'　'+e.os+' '+e.arch,'',
  '原版的 5.1 匹配器直接取自 verification/rust-dove51-core/src/roto_track.rs。使用相同的 RGBA8 数据、宽高和前镜头锚点，分别调用原算法与本次算法的 Windows GNU 和 WebAssembly 版本。另调用开发目录中的 vision-engine.cjs 及其 vision.wasm，按 AE 图像接口提供预乘输入。直通半透明专用样本另生成等效预乘对照。','',
  '本轮都是合成图。没有调用 AE，也没有运行 macOS 版本。单帧匹配不能验证素材运动连续性。','',
  '|样本|总数|目标有效|应当拒绝|可写|被拦截|','|---|---:|---:|---:|---:|---:|'];
 for(const group of [...new Set(e.rows.map(i=>i.spec.group))]){
  const r=e.rows.filter(i=>i.spec.group===group),bad=r.filter(i=>i.spec.refuse).length;
  md.push('|'+[group,r.length,r.length-bad,bad,r.filter(i=>i.current[0]===0).length,r.filter(i=>i.current[0]!==0).length].join('|')+'|');
 }
 md.push('','共 '+s.total+' 组，其中 '+s.valid+' 组有效姿态，'+s.invalid+' 组必须拒绝。原版在必须拒绝的输入中仍有 '+s.oldHigh+' 组置信度高于 0.90。','',
  '|有效姿态|位置误差 px|缩放倍率误差|旋转误差 °|','|---|---:|---:|---:|');
 for(const [name,values] of [['5.1 中位',s.oldMedian],['当前中位',s.currentMedian],['5.1 最大',s.oldMax],['当前最大',s.max]])
  md.push('|'+[name,...values.map(r3)].join('|')+'|');
 md.push('','本次原生与 WebAssembly 最大差为 '+s.maxDelta+'，面板引擎与同输入独立编译版最大差为 '+s.visionDelta+'。','',
  '有效样本单次调用中位数为原算法 '+r3(s.oldMs)+' ms、本次算法 '+r3(s.currentMs)+' ms、开发目录桥接 '+r3(s.packedMs)+' ms。这是 Node 里的计算调用，包含复制输入和接收结果，未计 AE 取帧、工作线程或界面。调用顺序未随机化，只用于定位计算成本。','',
  '保留每组输入哈希、已知位姿、四套原始输出、当前引擎输出、拒绝码及误差。0 为可写，1 为透明或无纹理，2 为支持区域不足，3 为低相似度，4 为多个解接近，5 为变换超范围。','',
  '算法 SHA-256 为 '+e.artifacts.source.emblem+'。','',
  '开发目录 vision.wasm SHA-256 为 '+e.artifacts.vision+'。','');
 return {'同输入复核.md':md.join('\n'),'原始数字.json':JSON.stringify(e,null,2)+'\n'};
}
function report(write=false,check){
 let dir,record;
 if(check){
  A.match(check,/^[0-9a-f]{12}$/);dir=child(out,'物体匹配-'+check);
  record=read(child(dir,'原始数字.json'));verify(record,true);
 }else record=run();
 const files=docs(record),key=sha(JSON.stringify(files)).slice(0,12);
 if(check)A.equal(check,key);
 else dir=child(out,'物体匹配-'+key);
 if(write)fs.mkdirSync(dir,{recursive:true});
 if(check||write)for(const [name,text] of Object.entries(files)){
  const file=child(dir,name);
  if(write&&!fs.existsSync(file))fs.writeFileSync(file,text,{flag:'wx'});
  A.equal(sha(fs.readFileSync(file)),sha(text));
 }
 console.log(JSON.stringify({key,stored:!!(check||write),source:record.artifacts.source.emblem,vision:record.artifacts.vision,...record.stats}));
}
module.exports={run,verify,docs,specs,stats};
if(require.main===module)report(process.argv[2]==='--write',process.argv[2]==='--check'?process.argv[3]:null);
