'use strict';
// Inventory uses only the retained 5.1 HTML/panel and the current source.
// Presence of an event handler is not evidence of pixels, timings or loading.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {dir,out,sha,rel,read}=require('./legacy-data.cjs');
const rules=[];
function group(selector,category,label,filename,needle,relation,detail){
 for(const id of selector.split(' '))rules.push({id,category,label,filename,needle,relation,detail});
}
const ready='对应入口',partial='交互或范围变化',missing='未核到直接替代';
function panel(s,c,t,n,r=ready,d=''){group(s,c,t,'js/panel.js',n,r,d);}
function js(s,c,t,f,n,r=ready,d=''){group(s,c,t,'js/'+f+'.js',n,r,d);}
const lib='素材库',gl='故障',cam='运镜',live='实例',map='渐变引导',opt='光效',shake='震动',audio='音频',roto='Roto',curve='曲线',key='关键帧',set='设置';
panel('silk-toggle',lib,'丝滑模式','smoothSwitch',partial,'普通与丝滑分别验收。需要主体或深度的卡须验证真实模型序列。');
js('tr-search',lib,'搜索','studio','function filter(',ready,'同时核旧名称与重名卡。');
panel('btn-goto-adjust',lib,'转到调节','renderGroups(',partial,'按当前实例分组。');
panel('qf-minus qf-plus f-minus f-plus insp-dur',live,'时长与帧数','function setFrames(',partial,'旧面板用秒保存、按合成帧率展示。当前按帧进行调节。');
panel('q-int insp-int',live,'主强度','function changed(',partial,'零档、强度包络和恢复要看回执。');
js('gl-rand gl-combo gl-seed gl-undo gl-redo gl-clear',gl,'随机、组合、种子、历史和清空','heritage','function mixAction(',partial,'核对锁定、互斥、随机序列和撤销边界。');
js('gl-live-cv',gl,'图像预览','heritage','function glitch(',partial,'预览与 AE 输出分别判断。');
js('gl-master',gl,'故障总量','heritage','function controls(',partial,'强度与各分量逐项核对。');
js('cam-rev',cam,'反向','motion-ui',"'cam-rev'");
js('cam-add-stack',cam,'添加到运镜栈','camera-panel','function add(',partial,'在当前镜头组加入一段。');
js('cam-amt cam-focal cam-par cam-dur cam-freq cam-blur cam-hold',cam,'单段与共用镜头参数','camera-panel','function renderGroups(',partial,'时长改由帧数表示。频率与保持只用于适用轨迹。');
js('cam-loop',cam,'循环手持','motion-ui',"'cam-loop'",partial,'5.1 为公共选择。当前只有手持显示。');
js('cam-ball-cv cam-roll btn-cam-pose-reset',cam,'姿态、滚转及复位','motion-ui','function camera(',partial,'偏航、俯仰和滚转均限定为 ±45°。');
panel('adj-refresh adj-toggle adj-readapt adj-del adj-inst-sel',live,'刷新、开关、重新适配、移除和实例选择','function renderLayers(',partial,'核对锁层、复制、粘贴和失效状态。');
panel('adj-stack btn-apply-tr btn-apply-gl btn-apply-adj',live,'套用、叠加与修改','function apply(',partial,'卡片直达，修改以实例签名为准。');
js('btn-apply-cam',cam,'写入运镜','camera-panel','function applyMove(');
panel('insp-cut-ratio',live,'切口比例与峰值','function renderGroups(',partial,'旧版比例 0.25–0.75，当前对照主峰与整帧窗口。');
panel('insp-silk-tail',live,'45/55 收尾','function renderGroups(',missing,'旧开关在 45/55 与 50/50 间切换。可手调峰值，仍需验证专用开关。');
js('btn-auto-match',live,'自动匹配','finish51','function suggest(',partial,'按 A 锚点估计 B 的位置、尺度及角度。需源一致、歧义及越界保护。');
panel('insp-blur',opt,'动态模糊','function renderGroups(');
panel('insp-curve',curve,'速度曲线','function renderCurveGrid(');
js('insp-silk-str',map,'丝滑强度','finish51',"add('silkStrength'",partial,'当前按真实运动场驱动，需逐帧数据。');
panel('insp-win-size insp-win-hold insp-win-zoom',live,'旧工程窗口参数',"['winSize', 'winHold', 'winZoom']",'已移除独立入口，保留共用调节','三张独立开窗卡已移除。读取旧实例及其他效果的共用窗口参数，不另计为入口或漏项。');
panel('insp-match-scale anchor-cv',live,'匹配比例与双锚点','matchScale',partial,'旧提交 0.5–2 倍。当前手调面板用百分比。');
js('gw-mode gw-angle gw-similar gw-luma gw-edges gw-color gw-color-range gw-depth gw-subject gw-slices gw-slice-cnt gw-invert gw-luma-bright gw-depth-near gw-subject-first gw-softness gw-smooth gw-organic gw-lvl-lo gw-lvl-hi',map,'引导权重、顺序、起点与终点','heritage','function guideControls(',partial,'渐变擦除的扩展调节按实例提供。引导层和可见原片分开验证，景深与主体需通过实拍校验。');
panel('gw-edge-glow gw-edge-width gw-silhouette gw-protect-subj gw-flow gw-flow-angle gw-flow-size gw-wriggle gw-slice-shift',map,'亮边、剪影、主体保护、流动与切片','function renderGroups(',partial,'按配方分配给不同入口，尚未证实每种旧转场可同时调节。');
panel('insp-rgb insp-lensca insp-glow insp-bloom insp-leak',opt,'通道位移、镜头色散、眩光、柔光和漏光','function renderGroups(',partial,'分别核验全域色散与仅高光，尤其是透明边界和高动态范围。');
js('insp-hi-chroma insp-exp insp-pendulum',opt,'仅高光、曝光与钟摆滚动','finish51','function controls(',partial,'旧面板曝光 −2 至 2.5 EV、滚动 ±15°。新面板 −3 至 3 EV、±25°。');
panel('sh-on btn-shake-reseed btn-shake-reset sh-pos sh-rot insp-shake sh-freq sh-x sh-y sh-z sh-rx sh-ry sh-rz',shake,'开关、种子、复位、频率及六轴调节','function renderShakeGroup(',partial,'平移与旋转按轴独立，种子和包络另核。');
js('sh-loop',shake,'震动循环','motion-ui',"'sh-loop'",partial,'5.1 写入 shakeCfg.shakeLoop。新版本应核对同周期噪声和窗口两端。');
panel('shake-canvas shake-motion-cv',shake,'震动轨迹和球体','function shakeScene(',partial,'显示、实际幅度与峰值分别核验。');
js('btn-sh-peak shake-env-cv sh-env-text',shake,'峰值、包络和数值串','shake-env-view','function create(',partial,'画布编辑有入口，首尾约束和文本导入仍需核对。');
panel('aud-src-sel btn-aud-export',audio,'合成音频来源与分析','function analyzeAudio(',partial,'按合成混音或可选音轨验证，源锁定不能漂移。');
panel('audio-file',audio,'直接读入外部 WAV','function analyzeAudio(',missing,'旧面板支持文件选择。合成音轨分析不证明可以直接选 WAV。');
js('audio-wave-cv audio-bpm',audio,'波形与速度','audio-ui','function render(',partial,'检查可试听片段、拍序和节奏单位。');
panel('btn-aud-shake',audio,'按重音生成震动包络','function beatFor(',partial,'卡点与自动生成七点包络分别核验。');
panel('btn-aud-align btn-audio-apply',audio,'对齐与应用卡点','function renderBeat(',partial,'核验偏移、弱拍边界、时长和切点不动。');
panel('btn-roto-grab btn-roto-mask btn-roto-clear roto-dyn roto-cv',roto,'取帧、描选、清除和追踪','function rotoPickPoint(',partial,'核对真实逐帧主体与多点正负提示，不能以静帧替代。');
panel('roto-int roto-choke roto-feather roto-organic roto-edgeglow roto-invert roto-mutebg',roto,'强度、边缘处理和背景开关','function renderRotoGroups(',partial,'按独立 Roto 和对应转场分别核，保留缺项。');
panel('btn-apply-roto-sel',roto,'对选择图层执行','function rotoRun(',partial,'失效项和源变动需中止写入并保留旧层。');
panel('btn-curve-play btn-read-tr curve-canvas cpt-x cpt-y curve-over btn-cpt-del',curve,'播放、读取转场、编辑控制点和过冲','function initCurveEditor(',partial,'贝塞尔、点列、多点数值与历史曲线分开复核。');
js('btn-read-curve btn-kf-ease btn-kf-bake btn-kf-protect btn-kf-copy btn-kf-paste btn-kf-rev btn-kf-rem btn-apply-curve',key,'读取、缓动、烘焙、保护、复制粘贴、反向与移除','keyframe-actions','function mount(',partial,'检查肩键、原始插值、选择恢复、手改、撤销和保存重开。');
panel('btn-set-reconn',set,'重连','reconnectBtn');
js('set-ov-shift',set,'按 Shift 叠加','studio','function syncModifier(',partial,'区分 Shift 操作和持久默认设置。');
panel('btn-repair-renderer',set,'修复渲染器',"request('repairRenderer'",partial,'兼容模式切换时调用 repairRenderer，按当前渲染器调整项目中的转场层。旧版独立点击语义另核。');
js('set-reduced-motion',set,'减少动效','studio','function movement(',partial,'需区分系统偏好和旧版手动持久开关。');
panel('set-compat',set,'兼容模式','兼容模式');
panel('btn-refresh-mem set-mem-guard',set,'内存状态与守护','function disarmMemory(',partial,'按低内存、撤销保留、后台任务和平台限制分别核对。');
panel('btn-check-all btn-refresh-all btn-cleanup-all',set,'检查、刷新与清理','function refreshMany(',partial,'逐个确认范围，不能删除工程或不相关项目。');
panel('btn-purge-img btn-purge-all',set,'图像缓存和全部内存','function purgeMemory(',partial,'清理内存须区分图像与撤销历史，不许触碰磁盘缓存。');
panel('btn-copy-diag',set,'复制诊断信息','复制诊断信息');
panel('btn-settings-check',set,'运行环境检查','function machineCheck(',partial,'检查真实执行入口，不能只按模块个数判通过。');
// Group-only controls without id. Count each value exactly once.
panel('@tab @it @for-tab',lib,'面板模块与调节页','renderGroups(',partial,'新布局按模块和实例展示。');
panel('@load',lib,'自动、双镜头和指针','function apply(',partial,'可用输入与来源签名分别核对。');
js('@cedge',cam,'运镜补边','camera-panel','function renderGroups(',partial,'镜像、平铺和留黑按实际运镜分支验证。');
panel('@dir @scope @wshape',live,'方向、范围和窗形','function renderGroups(',partial,'对应调节按转场与镜头性质显示。');
js('@edge',live,'补边选择','finish51',"add('edgeMode'",partial,'保留旧默认。活动选项仅作用于适用的双镜头实例。');
js('@iso',shake,'全轴或单轴','motion-ui','p.shakeIso = axis',partial,'旧字符串转换为全轴 0、X 1、Y 2、Z 3。');
panel('@sview',shake,'等距、正面、顶面和侧面','function shakeTabs(',partial,'手动查看轨迹，不能以静止缩略图代替。');
panel('@aoff',audio,'节拍偏移','function beatOffset(',partial,'按帧数偏移。');
panel('@cmode',curve,'贝塞尔与多点曲线','function initCurveEditor(',partial,'需要核对编辑、复制和保存。');
js('@kf',key,'原生键的动作分类','keyframe-actions','function mount(',partial,'含旧按钮和 data-kf 路由，按动作去重验收。');
panel('@rhy @df @de',set,'速度习惯、默认帧数与默认补边','function renderSettings(',partial,'按设置及重启保持复核，单次实例调节不能证明默认值已保存。');
function index(html){
 const tags=[];
 for(const [i,row] of html.split(/\r?\n/).entries())for(const tag of row.matchAll(/<(?:input|button|canvas|select|a|div|label|li|span|section|nav)\b[^>]*>/gi)){
  const id=/\bid="([^"]+)"/.exec(tag[0]);
  if(id&&/^<(?:input|button|canvas|select)\b/.test(tag[0]))tags.push({id:id[1],value:'',line:i+1,tag:tag[0]});
  for(const [,key,value] of tag[0].matchAll(/\bdata-([a-z-]+)="([^"]+)"/g)){
   if(key!=='icon')tags.push({id:'@'+key,value,line:i+1,tag:tag[0]});
  }
 }
 return tags;
}
function make(){
 const files={},cache=new Map();
 function input(v,f){
  const name=path.resolve(dir(v),f);
  if(!cache.has(name)){
   const txt=read(name).replace(/\\u([0-9a-f]{4})/ig,(_,a)=>String.fromCharCode(parseInt(a,16)));
   files[rel(name)]=sha(name);cache.set(name,txt);
  }
  return cache.get(name);
 }
 const h=input('5.1','index.html'),js=input('5.1','js/panel-51.js').split(/\r?\n/);
 const tags=index(h),table=new Map(rules.map(v=>[v.id,v]));
 assert.equal(table.size,rules.length,'重复分类');
 assert.equal(tags.filter(v=>!v.id.startsWith('@')).length,159,'5.1 静态控件有变');
 assert.equal(tags.filter(v=>v.id.startsWith('@')).length,65,'5.1 分组选项有变');
 const unclassified=tags.filter(v=>!table.has(v.id)).map(v=>v.id);
 assert.deepEqual(unclassified,[],'有未归类静态控件');
 assert.deepEqual(rules.filter(v=>!tags.some(t=>t.id===v.id)).map(v=>v.id),[],'存在未找到的旧控件');
 const unique=new Set(),rows=[];
 for(const t of tags){
  const {id,value,line}=t,r=table.get(id),selector=id[0]==='@'?'data-'+id.slice(1):'#'+id;
  const lines=[];
  const pat=new RegExp((id[0]==='@'?'':'#')+selector.replace(/^#/,'')+'(?![\\w-])');
  const delegate=id==='@tab'?'.dataset.tab':id==='@for-tab'?'.dataset.forTab':/\bdata-kf="/.test(t.tag)?'.dataset.kf':null;
  for(const [i,s] of js.entries())if(pat.test(s)||(delegate&&s.includes(delegate)))lines.push(i+1);
  const script=input('RN',r.filename),at=script.split(/\r?\n/).findIndex(s=>s.includes(r.needle))+1;
  assert.ok(at,'未找到当前源码 '+r.filename+' '+r.needle);
  const key=id+' '+value;
  assert.ok(!unique.has(key),'重复 id 或 data 属性 '+key);unique.add(key);
  const attr=k=>new RegExp('\\b'+k+'="([^"]*)"').exec(t.tag)?.[1]??'';
  const old=rel(path.join(dir('5.1'),'index.html'))+'#L'+line;
  const bind=lines.length?rel(path.join(dir('5.1'),'js/panel-51.js'))+'#L'+lines.join(','):'未按静态选择器检出，核对委托事件或动态生成';
  const current=rel(path.join(dir('RN'),r.filename))+'#L'+at;
  rows.push({id,choice:value,category:r.category,label:r.label,form:attr('type')||t.tag.match(/^<(\w+)/)[1],min:attr('min'),max:attr('max'),
   step:attr('step')||(attr('type')==='range'?'1':''),initial:attr('value'),old,bind,current,needle:r.needle,relation:r.relation,detail:r.detail});
 }
 return {rows,files};
}
function render(data){
 const {rows,files}=data,cell=x=>'"'+String(x).replace(/"/g,'""')+'"';
 function csv(entries,names){
  const lines=[Object.values(names).map(cell).join(',')];
  for(const x of entries)lines.push(Object.keys(names).map(k=>cell(x[k])).join(','));
  return '\ufeff'+lines.join('\r\n')+'\r\n';
 }
 const headings={category:'模块',id:'旧选择器或属性',choice:'分组选项',label:'用途',form:'形式',min:'最小值',max:'最大值',step:'步长',
  initial:'HTML 初值',old:'旧声明',bind:'旧面板关联行',current:'当前对照源码',needle:'定位片段',relation:'对照状态',detail:'需核实差异'};
 const md=['# 5.1 交互对照','',
  '核对 159 个带 ID 的按钮、输入框、选择框和画布，另列 '+rows.filter(r=>r.id.startsWith('@')).length+' 个分组选项。图标、脚本运行后动态创建的控件和旧别名另查对应卡片及模块，分组选项与按钮可能指向同一操作。','',
  '原 5.1 的窗口尺寸、停留和缩放按旧工程读调记录。三个独立开窗入口已移除，不计入待补。其余效果共用的控件继续按实例条件核对。','',
  '此表对照旧声明、旧面板读取位置和当前可追踪的入口。列出的代码位置只说明入口存在或可近似对照，具体功能、数值范围、跨平台可用性与实拍效果需要独立回执。带 ID 的分组按钮可能仅通过 data 属性派发。','',
  '|模块|旧控件|分组选项|未核到直接替代|','|---|---:|---:|---:|'];
 for(const name of new Set(rows.map(r=>r.category))){
  const v=rows.filter(r=>r.category===name),n=v.filter(r=>r.id.startsWith('@')).length;
  md.push('|'+[name,v.length-n,n,v.filter(r=>r.relation===missing).length].join('|')+'|');
 }
 md.push('','## 仍需核对的独立操作','');
 for(const v of rows.filter(r=>r.relation===missing))md.push('- '+v.id+' · '+v.label+'。'+v.detail);
 md.push('','## 复核','',
  '在开发目录 next/rust-next 运行 node inventory/interaction-51.cjs --dry 只读核查当前源码。RN-121 台账生成后可用 --check 对照。冻结版按说明中的内容号单独验证。','');
 return {'12-五点一交互.csv':csv(rows,headings),'13-五点一交互源码.csv':csv(Object.entries(files).map(([source,hash])=>({source,hash})),{source:'文件',hash:'SHA-256'}),'五点一交互核对.md':md.join('\n')};
}
function save(data,check){
 assert.equal(check,true,'regenerate the complete ledger in a fresh directory');
 for(const [name,body] of Object.entries(render(data))){
  const target=path.join(out,'RN-121',name);
  assert.ok(fs.readFileSync(target,'utf8')===body,name+' 与当前源码不一致');
 }
}
module.exports={make,index,render,save};
if(require.main===module){
 const [action='--dry',...rest]=process.argv.slice(2);
 assert(!rest.length&&['--dry','--check'].includes(action));
 const r=make();if(action==='--check')save(r,true);else render(r);
 console.log(r.rows.length,Object.keys(r.files).length);
}

