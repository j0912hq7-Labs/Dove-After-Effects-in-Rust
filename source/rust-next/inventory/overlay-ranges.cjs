'use strict';
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const l=require('./legacy-data.cjs'),{base,wasm,legacy,fixture,error,info}=require('./overlay-harness.cjs');
const keys=[0,17,55,73,100,101,125,150,175,199,200],scale=[0,100,150,200,250,300];
const sizes=[[1920,1080],[3840,2160],[1080,1920],[641,359]];
const formula={
 flash:'独立 RGB 曝光 min(4, 3Q²I)，各色偏移 min(1, 0.12×颜色×Q²I)。旧 sharp/veil 仅在 4.0 生效。',
 leak:'角度可调，行程为 0.72 倍对角线，半径固定为 0.45 倍对角线，不透明度 min(100,100Q^1.2I)。4.0 的 size 声明 0–100，宿主实际限制为 10–100。',
 glow:'阈值 165，半径为 0.035 倍画宽取整后限于 8–220，光晕强度 0.85QI。阈值和半径手调保留在当前调节。',
 slices:'切前向右，切后向左，错位为 0.06 倍画宽×QI。沿用 5.0 的 SplitMix32 与不规则间隔。旧声明最多 30 条，实际最多 24 个候选带。',
 blur:'柔焦半径 min(300,长边×0.025×Q×I×B)。可切双向、横向、纵向。按峰值扩大安全边，保留镜像和高斯原生属性。'
};
const srcLines={flash:[553,564,994,1005],leak:[565,578,1007,1020],glow:[579,589,1022,1030],slices:[590,615,1032,1059],blur:[616,624,1061,1069]};
const target={flash:8,leak:0,glow:4,slices:1,blur:1};
const names={flash:'闪白',leak:'漏光',glow:'柔光',slices:'切片',blur:'柔焦'};
const hashes=paths=>Object.fromEntries(paths.map(p=>[p,l.sha(path.join(l.dev,p))]));
function data(){
 const rust=wasm(),old=legacy(),rows=[],profiles=[],bounds={};
 const files=hashes(['inventory/overlay-harness.cjs','inventory/overlay-ranges.cjs','Dove/jsx/stack.jsx',
  'Dove/js/overlay-50.js','heritage-core/src/overlay.rs','heritage-core/src/lib.rs']);
 const refs={...old.refs,'4.0 jsx/transitions-40.jsx':l.sha(path.join(l.dir('4.0'),'jsx/transitions-40.jsx')),
  '5.0 js/panel-50.js':l.sha(path.join(l.dir('5.0'),'js/panel-50.js'))};
 let samples=0,switches=0,peakError=0,staticError=0,maskError=0;
 for(const t of base){
  const id='fx-'+t,original=l.p5.stacks.find(c=>c.id===id);
  const d=fixture(t).a.g.DoveStack.definitions().types[t];
  bounds[t]={id,name:names[t],source:srcLines[t],formula:formula[t],
   v4:l.p4.stacks.find(c=>c.id===id).controls,v5:original.controls,defaults:d.defaults,fields:d.defs};
  A.equal(d.defaults.amount,60);A.ok(!('response50' in d.defaults));
  for(const [w,h] of sizes)for(const n of new Set([16,original.defFrames])){
   const f=fixture(t,{w,h,n,rust}),k=n/2;
   const originalExpressions=f.fields.map(i=>f.prop(i).expression);
   const lengths=t==='blur'?scale:[100];
   for(const i of keys)for(const b of lengths){
    const settings={response50:1,intensity50:i};
    if(t==='blur')Object.assign(settings,{blur50:b,style50:b%3});
    if(t==='leak')settings.angle50=i===200||i===100?-20:i-100;
    if(t==='slices')Object.assign(settings,{count50:i===100?9:2+i%23,seed50:i===100?7:i%99+1});
    if(t==='flash'&&i===101)settings.tint50=[.21173012,.944841,.8849171,1];
    if(t==='flash'&&i===125)settings.tint50=[1,.96,.9,1];
    const updated=f.put(settings),p=updated.params;
    A.equal(p.amount,65);A.ok(!f.layer.comment.includes('_doveOverlay50'));
    A.deepEqual(f.read().params,p);
    const ref=old.build(t,w,h,n,k,p),end=f.valueAt(0,n-1);A.equal(end,0);
    const peak=f.valueAt(0,k);A.equal(f.valueAt(0,0),0);
    if(!i||(t==='blur'&&!b))A.equal(peak,0);
    let max=0,mask=0,stat=0;
    for(const field of f.fields)for(let j=0;j<n-1;j++){
     max=Math.max(max,error(f.valueAt(field,j),ref.valueAt(field,j)));samples++;
    }
    for(const [field,v] of Object.entries(ref.values)){
     if(t==='blur'&&field==='3'){
      A.equal(v,1);A.equal(f.prop(3).value,0);
     }else stat=Math.max(stat,error(f.prop(+field).value,v));
    }
    if(t==='slices')mask=error(f.bands(),ref.bands);
    peakError=Math.max(peakError,max);staticError=Math.max(staticError,stat);maskError=Math.max(maskError,mask);
    const trace=[0,k/2,k,k+k/2,n-1].map(j=>[j,f.valueAt(target[t],j),ref.valueAt(target[t],j)]);
    rows.push({id,w,h,n,k,i,b:t==='blur'?b:null,max,mask,stat,trace,opacity:peak});
    if(w===1920&&n===16&&[100,200].includes(i)&&(t!=='blur'||[100,300].includes(b)))
     profiles.push({id,i,b:t==='blur'?b:null,field:info[t][1]+' / '+target[t],trace});
   }
   const plain=f.put({response50:0}).params;A.equal(plain.amount,65);
   A.deepEqual(f.fields.map(i=>f.prop(i).expression),originalExpressions);
   A.equal(f.put({response50:1}).params.intensity50,200);switches+=2;
  }
 }
 A.ok(peakError<1e-6&&staticError<1e-6&&maskError<1e-6,JSON.stringify({peakError,staticError,maskError}));
 return {scope:'离线执行旧写入器、Rust Wasm 和新版 JSX 模拟属性。没有调用 AE。',engine:rust.sha256,refs,files,
  bounds,samples,switches,peakError,staticError,maskError,profiles,rows};
}
function fmt(v){return Array.isArray(v)?v.map(fmt).join(' / '):String(+v.toFixed(7));}
function make(d){
 const md=['# 五张独立叠加的 5.0 兼容调节','',d.scope,'',
  '当前调节继续使用 0–100 强度，默认值 60。5.0 曲线需要手动启用。五张卡均有独立的 0–200% 强度，初值 100%，原卡为零时首次切换也保持零。柔焦另有 0–300% 模糊倍率，初值 100%。切换后，普通值和 5.0 的值分别记住，时长、峰位与持续时间共用。','',
  '用 I 表示 5.0 强度除以 100，B 表示柔焦倍率除以 100，Q 表示峰值为 1 的双侧贝塞尔曲线。旧版 UI 中连续出现的色散旋钮没有被五张叠加的写入器使用，也未加入本档。','',
  '|独立叠加|4.0 写入行|5.0 写入行|实际生效的参数|','|---|---:|---:|---|'];
 for(const b of Object.values(d.bounds)){
  const [a,c,m,n]=b.source;md.push('|'+[b.name,a+'–'+c,m+'–'+n,b.formula].join('|')+'|');
 }
 md.push('','上述行号分别来自 4.0 的 jsx/transitions-40.jsx 和 5.0 的 jsx/transitions-50.jsx。5.0 的 js/panel-50.js 第 1037–1042、1251–1252 行写入通用参数，jsx/core-rig.jsx 第 283–293、486–493 行在 AE 中建立独立强度和模糊控制，第 562–567、629–645 行确定双侧时间曲线。完整引用哈希、各版字段和控件范围见 JSON。','',
 '## 数值对照','',
 '同一次测试从 5.0 源文件直接执行旧曲线、旧遮罩和各卡原写入器。新版用 Rust Wasm 算出各档传递量，送入开发中的 JSX 并回读属性。共 '+d.rows.length+' 组，逐帧比较 '+d.samples+' 个动态属性值，核对 '+d.switches+' 次恢复和重新切换。最大动态差 '+d.peakError.toExponential(3)+'，静态差 '+d.staticError.toExponential(3)+'，遮罩顶点最大差 '+d.maskError.toExponential(3)+' 像素。','',
 '覆盖 1920×1080、3840×2160、1080×1920 与奇数尺寸 641×359。强度取 '+keys.join('、')+'，柔焦额外覆盖 '+scale.join('、')+'。每张卡测试原默认帧数和 16 帧。','',
 '下面截取 1920×1080 的 16 帧窗口，F8 对齐切点。显示单项原生属性值，切片的数对为偏移中心坐标。F4 和 F12 是两半曲线的中点。','',
 '|参数|强度|倍率|F4|F8|F12|旧 F15|新 F15|','|---|---:|---:|---:|---:|---:|---:|---:|');
 for(const p of d.profiles){
  const t=p.trace;md.push('|'+[p.id+' '+p.field,p.i,p.b??'—',fmt(t[1][1]),fmt(t[2][1]),fmt(t[3][1]),fmt(t[4][2]),fmt(t[4][1])].join('|')+'|');
 }
 md.push('','## 保留的边界与限制','',
 '- 柔焦旧版内嵌重复边缘置 1。在 1684170f 的 ov1/ov2 实机试验中，它会截掉镜像预扩边。新版明确置 0，让高斯读取真正的镜像边缘。该布尔量单独断言，不计入其余相同静态属性的误差。此前已生成的 5.0 层按原版本读写。',
 '- 旧版贝塞尔终点在出点，最后可见帧还有微量效果。这里只将最后可见帧单列，新版首尾都不叠加。持续 100% 是主动铺满全段，单独测试。切片依据实际帧号换方向，避免把取整到六位小数的绝对秒数误用为切点。','- 旧版调节层与漏光的物理层结构不完全相同。这里对照原生属性、颜色和遮罩，不能推断真实渲染逐像素相同。镜像补边仅适用于有可核验补边的柔焦层。缺失、重名、已手改、带关键帧或表达式的相关目标会保留原状并提示。','- 离线结果不替代 Windows 或 macOS 的真实界面、宿主渲染、保存重开和撤销验证。','',
 '运行 node inventory/overlay-ranges.cjs --check 可复核同一构建。若产品尚未安装该内核，先把 DOVE_OVERLAY_WASM 指向隔离编译的 dove_engine.wasm。');
 const csv=[['卡片','宽','高','时长','峰位帧','强度','倍率','最大动态差','静态差','蒙版差','峰值不透明度','前段中点值','切点值','后段中点值','旧末帧','新末帧']];
 for(const x of d.rows){const r=x.trace;csv.push([x.id,x.w,x.h,x.n,x.k,x.i,x.b,x.max,x.stat,x.mask,x.opacity,fmt(r[1][1]),fmt(r[2][1]),fmt(r[3][1]),fmt(r[4][2]),fmt(r[4][1])]);}
 return {'两档范围.md':md.join('\n')+'\n','逐组对照.csv':'\ufeff'+csv.map(r=>r.join(',')).join('\r\n')+'\r\n','参数与源证据.json':JSON.stringify(d,null,2)+'\n'};
}
function main(){
 const d=data(),result=make(d),tag=crypto.createHash('sha256').update(JSON.stringify(d)).digest('hex').slice(0,12);
 const dir=path.join(l.out,'五张叠加-5.0-'+tag),check=process.argv.includes('--check');
 if(!check)fs.mkdirSync(dir,{recursive:true});
 for(const [name,txt] of Object.entries(result)){
  const pathOut=path.join(dir,name);
  if(check||fs.existsSync(pathOut))A.equal(l.sha(pathOut),crypto.createHash('sha256').update(txt).digest('hex'));
  else fs.writeFileSync(pathOut,txt,{flag:'wx'});
 }
 console.log(JSON.stringify({dir,sets:d.rows.length,samples:d.samples,peakError:d.peakError,staticError:d.staticError,maskError:d.maskError}));
}
if(require.main===module)main();
module.exports={data,make};

