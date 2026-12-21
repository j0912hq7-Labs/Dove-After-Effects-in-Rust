'use strict';
// Compare what the product would actually write to an AE layer, separately
// from its public name, thumbnail, ID, controls and catalogue description.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {init,make,schema}=require('./motion-harness.cjs');
const {trial}=require('./analysis-fixture.cjs');
const {dir,read,sha,rel,p4,p5,p51,out}=require('./legacy-data.cjs');
const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const defs=Object.values(schema.fx).concat(Object.values(schema.transitions));
const array=x=>JSON.parse(JSON.stringify(x));
const FX='ADBE Effect Parade';
const CONTROL=['ADBE Slider Control','ADBE Color Control','ADBE Checkbox Control'];
const legacy=[
 ['4.0',p4.glitchPresets.concat(p4.transitions)],
 ['5.0',p5.glitchPresets.concat(p5.transitions)],
 ['5.1',p51.GLITCH_PRESETS.concat(p51.OVERLAYS,p51.TRANSITIONS,p51.ROTOS)]
];
const templates=['heritage-ui.js','heritage-writer.jsx','heritage-moves.jsx','heritage-schema.cjs','motion-schema.cjs','interaction-audit.cjs','interaction-notes.cjs','analysis-fixture.cjs','analysis.test.cjs'];
const oldWriter=(v,d)=>{
 const sub=['classic','signal'].includes(d.family)?'glitchify.jsx':d.subject?'roto.jsx':'transitions-'+v.replace('.','')+'.jsx';
 const file=path.join(dir(v),'jsx',sub),lines=read(file).split(/\r?\n/);
 const numbers=[];lines.forEach((x,i)=>{if(x.includes(d.id))numbers.push(i+1);});
 return v+'/jsx/'+sub+(numbers.length?'#L'+numbers.join(','):'（共用写入器）');
};
function origin(d){
 const old=[];
 for(const [v,arr] of legacy){
  const card=arr.find(c=>c.id===d.id);if(!card)continue;
  const map=card.usesWasmMap?.slot||card.map||'';
  old.push({version:v,writer:oldWriter(v,d),name:card.name||card.label,description:card.desc||'',map,track:card.track,
   params:card.ch||card.channels||card.defP||(card.controls||[]).map(x=>[x.id,x.def,x.min,x.max,x.unit]),amount:card.defInt,hz:card.hz});
 }
 A.ok(old.length,d.id+' has no origin');
 return old;
}
function collect(h,d){
 let layers,kind,params,backend;
 if(schema.fx[d.id]){
  const r=h.dispatch('stack',{atCti:true,fx:d.id,params:{},compId:h.c.id,frames:12,scope:'full'});
  A.ok(r.ok,d.id+' '+r.error);const layer=h.c.layer(1);layers=[layer];params=r.data.params;
  kind=layer.adjustmentLayer?'单层调节':'单层光色';
  backend=h.g.DoveStack.metadata(layer).heritageBackend;
 }else{
  const t=make(h,d.id);
  A.ok(t.result.ok,d.id+' '+t.result.error);
  layers=t.fx._layers.filter(l=>l.name!=='Dove Control');
  params=t.req.params;backend=t.meta.adapter.backend||'';
  kind=d.requiresAnalysis?'逐帧 '+d.requiresAnalysis:d.pair?'连续双镜头':'连续镜头';
 }
 const controls=new Map(),refs=new Set(),groups=[],methods=[],symbols=new Map();
 for(const l of layers){
  for(const p of l.property(FX).children)if(CONTROL.includes(p.matchName)){
   if(controls.has(p.name))A.deepEqual(controls.get(p.name),p.children[0].value);
   controls.set(p.name,p.children[0].value);
  }
 }
 const normalize=(expr,withValues)=>{
  // Replace random composition IDs and UI labels. An unconnected slider
  // cannot make two otherwise identical graph digests different.
  const code=expr.replace(/comp\("Dove_[A-Za-z0-9_]+_FX"\)/g,'comp("FX")');
  return code.replace(/effect\("([^"]+)"\)\(1\)/g,(part,name)=>{
   if(!controls.has(name))return part;
   refs.add(name);if(!symbols.has(name))symbols.set(name,symbols.size);
   return withValues?JSON.stringify(controls.get(name)):'D'+symbols.get(name);
  }).replace(/\s+/g,' ');
 };
 function visit(p){
  const tag=p.matchName||'';
  if(CONTROL.includes(tag))return null;
  const nodes=(p.children||[]).map(visit).filter(Boolean);
  if(p.expression)return [tag,{formula:normalize(p.expression,false),applied:normalize(p.expression,true)},nodes];
  let value=p.value;
  if(value?.vertices)value=[value.vertices,value.inTangents,value.outTangents,!!value.closed];
  return [tag,nodes.length?null:value,nodes];
 }
 for(const layer of layers){
  if(layer.name==='Dove Look')continue;
  const chain=[];
  for(const fx of layer.property(FX).children)if(!CONTROL.includes(fx.matchName))chain.push(fx.matchName);
  if(layer.property('ADBE Mask Parade').children.length)chain.push('Mask');
  if(layer.timeRemapEnabled)chain.push('TimeRemap');
  if(layer.trackMatteLayer)chain.push('Matte');
  if(!chain.length)chain.push('Transform');
  methods.push(chain.join(' → '));
  groups.push([!!layer.adjustmentLayer,layer.blendingMode,layer.trackMatteType,layer.enabled,visit(layer.props)]);
 }
 const summary=[...new Set(methods)].map(s=>s+(methods.filter(x=>x===s).length>1?' ×'+methods.filter(x=>x===s).length:'')).join(' / ');
 const materialize=key=>JSON.parse(JSON.stringify(groups,(k,v)=>v?.formula&&v?.applied?v[key]:v));
 const app=materialize('applied'),form=materialize('formula');
 const matrix=schema.lists[d.family];
 let mix=null;
 if(matrix){
  const m=h.g.DoveHeritage.resolveMix(d.id,params);
  mix=Object.fromEntries(matrix.map((k,i)=>[k,Math.round(m.source[i]*m.scale[i]*100)/100]).filter(([,v])=>v!==0));
 }
 return {kind,backend,layers:groups.length,methods:summary,graph:hash(form),applied:hash(app),
  dials:[...refs],mix,defaults:array(h.g.DoveHeritage.defaults(d))};
}
function rows(){
 const {notes,risks}=require('./interaction-notes.cjs');
 A.equal(defs.length,63);A.equal(Object.keys(notes).length,63);A.equal(risks.length,8);
 const all=defs.map(d=>{
  const host=init();host.context.app.project.bitsPerChannel=8;
  const info=collect(host,d),old=origin(d);
  let high;
  if(schema.fx[d.id]){
   const sample=bits=>{const h=init();h.context.app.project.bitsPerChannel=bits;return collect(h,d);};
   const b16=sample(16),b32=sample(32);A.equal(b16.applied,b32.applied,d.id+' high-depth writer drift');
   high={backend:b32.backend,methods:b32.methods,graph:b32.graph,applied:b32.applied,changes:b32.applied!==info.applied};
  }
  const publicId=schema.fx[d.id]?'fx-'+d.id:d.id;
  const risk=risks.findIndex(x=>x.id===d.id);
  A.ok(notes[d.id],d.id+' lack criteria');
  let enhanced;
  if(schema.enhanced[publicId]){
   const {h,t}=trial(publicId);A.ok(t.result.ok,t.result.error);
   const r=t.meta.adapter.writer,source=t.fx._layers.find(x=>x.id===r.outputLayerId);
   const layers=[source,...[r.vectorId,r.clockId].filter(Boolean).flatMap(id=>h.project.itemByID(id)._layers)];
   A.ok(t.meta.assets.data[schema.enhanced[publicId].requiresAnalysis]===r.fieldAsset);
   enhanced={input:schema.enhanced[publicId].requiresAnalysis,
    defaults:array(h.g.DoveHeritage.defaults(schema.enhanced[publicId])),
    methods:layers.map(l=>l.property(FX).children.filter(f=>!CONTROL.includes(f.matchName)).map(f=>f.matchName).join(' → ')).filter(Boolean).join(' / '),
    frameCount:t.meta.data.frames[1]-t.meta.data.frames[0]+1,verifiedById:true};
  }
  return {id:d.id,publicId,name:d.name,family:d.family,risk:risk===-1?'':risk+1,old,...info,high,enhanced,note:notes[d.id]};
 });
 A.equal(new Set(all.map(d=>d.applied)).size,all.length,'identical materialized graph defaults');
 for(const item of all){
  item.shared=all.filter(x=>item.graph===x.graph&&item.id!==x.id).map(x=>x.id);
  if(!item.mix)continue;
  const keys=schema.lists[item.family];
  const nearest=all.filter(x=>x!==item&&x.family===item.family).map(x=>{
   const difference=keys.map(k=>(item.mix[k]||0)-(x.mix[k]||0));
   return {id:x.id,distance:Math.round(Math.hypot(...difference)*100)/100};
  }).sort((a,b)=>a.distance-b.distance)[0];
  item.nearest=nearest;
 }
 return all;
}
function report(){
 const {risks}=require('./interaction-notes.cjs'),list=rows(),groups=new Set(list.map(x=>x.graph)).size;
 const csv=[
  ['优先审片','ID','名称','族','旧版来源','旧图场','输入','有效非零通道（%）','最近配方（仅八通道）','参数距离','画面层数','原生效果序列','丝滑附加输入','丝滑原生效果序列','同结构其他卡','表达式引用','去掉参数后的结构指纹','代入默认值的结构指纹','画面核对与已知差异','实机状态','8位叠加写入版本','16和32位叠加写入版本','16和32位原生效果序列','16和32位代入默认值的结构指纹'],
  ...list.map(x=>[x.risk,x.publicId,x.name,({classic:'4/5 故障',signal:'5.1 故障',overlay:'5.1 叠加',layout:'分块'})[x.family]||(x.id.startsWith('roto-')?'主体':'镜头'),
   x.old.map(y=>y.writer).join(' | '),x.old.filter(y=>y.map).map(y=>y.version+' '+y.map).join(' | '),x.kind,x.mix||'',x.nearest?.id||'',x.nearest?.distance||'',
    x.layers,x.methods,x.enhanced?.input||'',x.enhanced?.methods||'',x.shared.join(' '),x.dials.join(' | '),x.graph,x.applied,x.note,'这里只核对结构，Windows 和 macOS 逐帧结果须另验',
    x.high?x.backend:'',x.high?.backend||'',x.high?.methods||'',x.high?.applied||''])
 ];
 const sources=templates.map(f=>path.join(__dirname,f)).concat(['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx','jsx/adapter33.jsx','js/vision-engine.cjs','wasm/vision.wasm'].map(f=>path.join(dir('RN'),f)));
 for(const tag of ['4.0','5.0','5.1'])for(const f of ['jsx/glitchify.jsx','jsx/roto.jsx','jsx/transitions-'+tag.replace('.','')+'.jsx','js/presets-'+tag.replace('.','')+'.js'])sources.push(path.join(dir(tag),f));
 const lines=[
 '# 新增效果的八项优先审片',
 '',
 '这里覆盖 4.0、5.0 与 5.1 合计新增的 63 张卡。包括 12 张早期故障、12 张 5.1 故障、8 张叠加、27 张镜头效果和 4 张独立主体效果。跨版本同名项只计一次。',
 '',
 '## 当前核对范围',
 '',
 '普通叠加和故障的 32 个入口分别在 8、16、32 位设置下构建。16 和 32 位的原生效果序列与默认参数一致，其中 '+list.filter(x=>x.high?.changes).length+' 项和 8 位的配方不同。旧图层依旧按创建时的版本号更新。高位深的水平扰动保留正负范围，条带间距、模式差异和自然度须逐张审片。',
 '',
 '在独立内存宿主中，调用实际生成的 JS 和 JSX 构建 63 张卡。取同一 12 帧窗口，去掉图层名、卡名、随机合成 ID 与滑块显示名。逐层收集效果 matchName、遮罩、混合方式、时间重映射、写入值和表达式。保留写死的数值和互斥衰减系数。',
 '',
 '将实际被表达式引用的控件换成占位符后，有 '+groups+' 种结构。代入默认值后有 '+new Set(list.map(x=>x.applied)).size+' 种。两张结构相同只表明共用运算，结构不同也不能证明肉眼可辨。八通道距离只计算同一版本、互斥衰减后的默认百分比欧氏距离，不计频率、色彩和画面。测试宿主走 CPU 通道柔化分支，VR 色差分支另验。没有渲染 AE 像素，也未读取用户工程。',
 '',
 '## 统一取样',
 '',
  '初审的 47 种运算结构保存在“初审”前缀资料中。修订后的动态数据融化和像素拉丝瀑布各有普通与丝滑两条路径。上面的结构统计取普通路径。两条丝滑路径另以 12 帧输入走相同写入器，采集实际追加的效果链并检查分析源 ID。亮度排序使用产品 Wasm 处理测试彩条，运动图输入仍是合成夹具。四项旧式表达式的升级与保护结果见叠加层升级记录。',
  '',
 '用可追溯的隔离副本，保留原片、同帧零强度、默认、5、50、100、恢复默认、移除以及最近邻卡的对应帧。至少覆盖入、峰前两帧、峰、峰后两帧、出和窗外。所有比对对齐到同一合成帧、同一分辨率、同一色深，运动区域和静止区域单独记。保存内容号、原始 PNG、作用范围、图层 ID、实际通道回读和表达式状态。判断“变了”还要指出变化集中在哪个区域。重复同一设置以确认噪声基线。随机项固定种子。各平台各跑一次。',
 '',
 '对故障卡先关掉非目标通道，画面和目标通道都回到零时不得仍有色偏、暗边、黑缝或额外透明。多叠一层、撤回、保存重开，保护原有图层和手改键。增强依赖连续分析，少一帧或校验不符应明确停止，保留已有实例。',
 ''
 ];
 for(const [i,r] of risks.entries()){
  const hit=list.find(x=>x.id===r.id);A.ok(hit);
  lines.push('## '+(i+1)+'　'+hit.name+'　'+hit.publicId,'',hit.note,'','**对照**　'+r.control,'','**通过条件**　'+r.pass,'','**需退回**　'+r.fail,'','来源见 '+hit.old.map(x=>x.writer).join('、')+'。','');
 }
 const q=v=>'"'+(typeof v==='string'?v:JSON.stringify(v)).replace(/"/g,'""')+'"';
 return {
  '63张配方结构.csv':'\ufeff'+csv.map(row=>row.map(q).join(',')).join('\r\n')+'\r\n',
  '63张配方结构.json':JSON.stringify({scope:'离线结构与表达式，不包含 AE 画面',sources:sources.map(f=>[rel(f),sha(f)]),cards:list.length,graphs:groups,list},null,2)+'\n',
  '八项优先审片.md':lines.join('\n')+'\n'
 };
}
function main(){
 const files=report(),old=process.argv.includes('--first'),check=process.argv.includes('--check');
 for(const [name,contents] of Object.entries(files)){
  const file=path.join(out,(old?'初审-':'')+name);
  if(check)A.equal(read(file),contents.replace(/^\ufeff/,''),file+' outdated');
  else fs.writeFileSync(file,contents,{flag:old?'wx':'w'});
 }
 const {cards,graphs,list}=JSON.parse(files['63张配方结构.json']);
 console.log({cards,graphs,applied:new Set(list.map(x=>x.applied)).size,sources:list.filter(x=>x.old.some(y=>y.version==='5.1')).length});
}
module.exports={collect,rows,report};
if(require.main===module)main();

