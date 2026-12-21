'use strict';
// A suite is only complete when its actual browser-byte manifest exists.
// Record any drift versus the current development tree, even after a pass.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const home=path.resolve(process.env.DOVE_STUDIO_EVIDENCE||path.join(__dirname,'evidence'));
const dev=path.resolve(__dirname,'..'),root=path.join(dev,'Dove');
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read=name=>JSON.parse(fs.readFileSync(path.join(home,name+'.json'),'utf8'));
const write=(file,text)=>fs.writeFileSync(path.join(home,file),text);
const suites=[
 ['workflow','workflow','闪白、柔光和回到原片的操作路径','cases'],
 ['matrix','layout','页面布局和操作','layouts'],
 ['gestures','gestures','参数手势、精调和取消'],
 ['camera','camera','镜头和运动分组复位'],
 ['window','window','画中画开窗与位置'],
 ['channels','channels','通道和映射'],
 ['audio-layout','audio-layout','音频控制区','layouts'],
 ['track','track','时间范围、峰点和边界'],
 ['proof','proof','同帧原片、逐帧与循环','layouts'],
 ['motion','motion','可见卡解码与悬停'],
 ['native-sheets','chart-gallery','图集切片像素和复核页','gallery'],
 ['catalog','catalog','全部卡片和别名'],
 ['test-viewer','test-viewer','程序生成车辆序列查看器','layout']
];
const now={},source={},rows=[],observed={},drift=[],problems=[];
for(const [suite,name,title,group] of suites){
 const exec=read(suite+'-assets'),data=read(name);
 a.equal(data.browser,exec.browserVersion);
 const issueCount=(data.issues?.length||0)+(data.errors?.length||0)+(data.missingSchema?.length||0)+
  (data.checks||[]).filter(c=>c?.ok===false).length+(data.locked?1:0);
 if(issueCount)problems.push({name,issueCount});
 const changes=[];
 for(const [asset,expected]of Object.entries(exec.assets)){
  if(expected.synthetic||expected.fixture)continue;
  a(!asset.includes('..'));const filename=path.join(root,asset);
  a(filename.startsWith(root+path.sep));
  if(!now[asset])now[asset]=fs.existsSync(filename)?sha(filename):'missing';
  if(now[asset]!==expected.sha256){changes.push(asset);drift.push({suite,asset,expected:expected.sha256,actual:now[asset]});}
  if(!observed[asset])observed[asset]=new Set();observed[asset].add(expected.sha256);
 }
 const script=(suite==='test-viewer'?'fixture/':'')+suite+'.cjs';
 source[script]=sha(path.join(__dirname,script));
 rows.push({suite,name,title,issueCount,checks:data.checks?.length||data.cards?.length||data.frames?.length||0,
  layouts:group?data[group].length:null,start:exec.start,end:exec.end,browser:exec.browserVersion,
  changed:changes,data:sha(path.join(home,name+'.json')),manifest:sha(path.join(home,suite+'-assets.json'))});
}
for(const name of ['edge.cjs','catalog-tables.cjs','report.cjs','fixture/viewer.html','fixture/verify.cjs'])source[name]=sha(path.join(__dirname,name));
const mixed=Object.entries(observed).filter(([,s])=>s.size>1).map(([file,s])=>({file,versions:[...s]}));
const catalog=read('catalog'),proof=read('proof'),motion=read('motion'),layouts=read('layout');
const metric=read('gestures').firstFeedback,dialog=read('camera');
const aliases=catalog.aliasChecks.reduce((n,c)=>n+c.n,0),missing=catalog.aliasChecks.flatMap(c=>c.missing);
a.equal(new Set(catalog.cards.map(c=>c.id)).size,121);
a.equal(catalog.aliasChecks.length,104);a.deepEqual(missing,[]);
a.equal(layouts.layouts.length,90);a.equal(proof.layouts.length,16);
a.deepEqual(proof.reuse.map(q=>q.requests.length),[11,11,12,12,12,12,12,12,12,12]);
a(proof.checks.length>=79);a.deepEqual(proof.experiment.writes,[]);
a.equal(dialog.undoSimulation.length,3);a.equal(metric.n,20);
const cameras=catalog.cards.filter(c=>c.camera).length;
a.equal(cameras,17);
const first=layouts.layouts.filter(q=>q.key.startsWith('library-')&&q.scale===1);
const flow=read('workflow');
a.equal(flow.cases.length,10);a.equal(flow.checks.length,25);
const ratios=flow.cases.filter(q=>q.quick).map(q=>{
 const old=flow.cases.find(b=>b.width===q.width&&b.height===q.height&&!b.quick);
 a(old);a.equal(q.presses,6);a.equal(old.presses,7);a.equal(q.modeSwitches,3);a.equal(old.modeSwitches,3);
 a.equal(q.gates.length,6);a.equal(old.gates.length,6);
 return {w:q.width,h:q.height,prior:old.straightLinePixels,after:q.straightLinePixels,
  priorScroll:old.scrollToTarget,afterScroll:q.scrollToTarget};
});
a(first.every(s=>s.first.join(',')==='bright,flash,rgb,timeslice'));
const initial=motion.checks[0],peak=Math.max(...motion.checks.map(v=>v.bytes));
a(motion.checks.every(v=>v.maximum<=2));a(motion.checks.at(-1).bytes===0);
const report={kind:'isolated headless Edge and synthetic host',source,rows,issues:problems,mixed,drift,
 cards:catalog.cards.length,aliases,cameras,modelFeedback:metric,reuse:proof.reuse,workflow:ratios,
 memory:{initialLoads:initial.fetches,initialPosters:initial.shots.length,largestMeasuredCroppedCells:peak}};
const text=[
 '# 德芙面板交互复核','',
 '本页记录隔离 Edge 的面板操作。执行时加载开发目录内的实际面板文件，事件由浏览器鼠标与键盘接口触发。宿主返回值、试听候选、图集色卡与逐帧画面使用测试数据。真实 AE 的图层、回执、撤销和 4K 画面需另查实机记录。','',
 '## 本轮结果','',
 '完成 '+rows.length+' 组用例。页面矩阵 '+layouts.layouts.length+' 个工况，实帧区 '+proof.layouts.length+' 个工况，音频区 '+read('audio-layout').layouts.length+' 个工况。发现 '+problems.length+' 组有问题。浏览器版本为 '+[...new Set(rows.map(r=>r.browser))].join('、')+'。','',
 '逐张检查 '+catalog.cards.length+' 张卡，覆盖 104 张转场、故障、叠加、主体类卡片与 '+cameras+' 张运镜。测试 '+aliases+' 个别名检索项，缺失 '+missing.length+' 项。每张卡都检查了 620 和 330 像素宽度下的调节入口、可见参数与横向裁切。','',
 '前四张为亮部先行、闪白、色彩分离、时间切片。默认界面按普通模式排布，卡片网格按面板宽度自适应。','',
 '|可用宽度|初始列数|参考截图|','|---|---:|---|',
 ...first.map(v=>'|'+v.key.split('-')[1]+'|'+v.cols+'|[转场库]('+v.key+'.png)|'),'',
 '## 剪辑路径对比','',
 '把演示合成的指针预先固定在 120 帧、窗口设为 12 帧。依次加闪白、加柔光、选回闪白、键入主强度 5、按住同帧原片再松手、启动短循环、回峰、向右一帧和退出。比较返回转场库点柔光与调节页直接点「+ 柔光」两条路径。每次都核对新增层的请求内容和原实例那一笔主强度更新。','',
 '五种尺寸上，按下指针的次数由 7 次降至 6 次，计入按住原片。鼠标和键盘之间切换 3 次。均等待 6 个可观察状态，包括绑定成功、两层就绪、重选原层、强度回填、同帧原片出现和循环就绪。每个状态的真实 AE 耗时需要另测。','',
 '|面板尺寸|原路径滚动定位|快捷滚动定位|原路径距离|快捷距离|截图|','|---|---:|---:|---:|---:|---|',
 ...ratios.map(q=>'|'+q.w+' × '+q.h+'|'+q.priorScroll+'|'+q.afterScroll+'|'+q.prior+' px|'+q.after+' px|[调节页](quick-glow-'+q.w+'x'+q.h+'.png)|'),'',
 '距离为相邻两次鼠标按下坐标的直线长度之和，不含滚动和移向键盘的手部距离。滚动定位计目标控件原本不在可点击视口内的次数。实际剪辑时，层名长度和已滚动位置会影响计算。','',
 '另有 25 项状态记录，覆盖变化的会话、工程、实例、作用范围、键盘连发、重复按下、[失败回滚](quick-glow-rollback-330.png)、显式重试与手动收起柔光。详见 [工作路径数据](workflow.json)。','',
 '## 动作与数值','',
 '- 20 次 Shift 精调，输入事件到浏览器下一次动画回调中可读到目标模型值的中位数为 '+metric.median.toFixed(2)+' 毫秒，P95 为 '+metric.p95.toFixed(2)+' 毫秒。这个数值不包含 AE 图层更新、像素渲染或屏幕扫描。','- 79 项实帧区检查包含错误目标、旧回执、取消、同帧原片、循环与可见帧复用。已确认 61 或偏移 62 时，12 帧循环只向模拟来源请求其余 11 帧。忘记旧图、会话改变、工程代次改变、实例改变、参数版本或签名改变、时间改变、实际图片改变时均请求完整 12 帧。原片不会复用效果图。','- 相机分组复位有三轮模拟撤销验证。可精确验证调用次数与状态回填，不能代替 AE 保存重开检查。','- 图集加载采用测试色卡。620 × 414 首屏发起 '+initial.fetches+' 次图集请求，显示 '+initial.shots.length+' 张通过校验的静态封面。并行解码上限为两张。最大一次采样中，保留的封面画布合计 '+(peak/1048576).toFixed(2)+' MiB，仅统计可见裁切画布的像素，不包含底层浏览器缓存、GPU 和临时解码。','',
 '## 逐项证据','',
 '|项目|检查或卡数|布局数|问题|实际字节记录|','|---|---:|---:|---:|---|',
 ...rows.map(r=>'|['+r.title+']('+r.name+'.json)|'+r.checks+'|'+(r.layouts||'—')+'|'+r.issueCount+'|[哈希]('+r.suite+'-assets.json)|'),'',
 '## 画面入口','',
 '[竖版 330 像素](proof-portrait-330x660-1.png) · [矮面板](proof-wide-620x414-1.png) · [同帧对照](proof-before.png) · [短循环](proof-loop.png) · [逐帧与回峰](proof-scrub.png) · [六种时刻](proof-markers.png) · [窗口位置](window-placed.png) · [音频](audio-330x660-1.png) · [运镜](camera-adjust-620x720-1.png) · [原创样片](coupe-view-1280.png)','',
 '## 版本差异','',
 mixed.length?'运行过程中同一路径出现多个版本。'+mixed.map(x=>x.file).join('、')+'。':'各组重复加载的文件未发现多版本混用。',
 drift.length?'汇总时发现 '+drift.length+' 处文件指纹与已执行的版本不一致。下方标明受影响的测试，发布前应在冻结版本复跑。':'汇总时与开发目录现有同路径、同名文件核对，未发现已加载资源发生变化。',
 ...rows.filter(r=>r.changed.length).map(r=>'- '+r.suite+' 使用了较早的 '+r.changed.join('、')+'。'),'',
 '脚本当前指纹、比对时实际的 SHA-256 和每次测试的精确起止时间见 [完整索引](summary.json)。此处没有对 macOS、真实多屏、系统级缩放、外接 HDR、AE 版本兼容或安装包作结论。'
 ];
write('summary.json',JSON.stringify(report,null,2)+'\n');
write('面板交互复核.md',text.join('\n')+'\n');
console.log(rows.length,'suites',problems.length,'issues',mixed.length,'mixed versions',drift.length,'source drifts');
a.deepEqual(problems,[]);
