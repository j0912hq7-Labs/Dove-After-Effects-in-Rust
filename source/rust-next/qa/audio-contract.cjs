'use strict';
// Recheck the already-recorded 71519ccc AE cases and run fresh host-free
// boundary probes. This command never loads the Adobe host bridge.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const audio=require('../Dove/js/audio-analysis.js'),{wave}=require('../audio-core/qa/common.cjs');
const base=path.resolve(process.argv[2]),tag=process.argv[3]||'audio-contract';
assert.match(tag,/^[a-z0-9_-]+$/);
const raw=f=>fs.readFileSync(path.join(base,f));
const utf=f=>raw(f).toString('utf8').replace(/^\ufeff/,'');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(utf(f));
const A='windows-ae501-v2.json',C='score4.json',T='node22-near-final.log',B='near-third-checks.json',
 P='public-verified.json',S='weak-v1/held-out-summary.json',W='worker-benchmark-final.json',
 D='cursor-fixed-score.json',G='choice-ui-near-final.json',L='limits.json',U='../studio/audio-layout.json';
const ae=read(A),score=read(C),tags=Object.fromEntries(score.cases.map(c=>[c.tag,c]));
const orig=ae.summary.original,rows=Object.fromEntries(ae.runs.map(r=>[r.name.slice(3),r]));
const near=read(B),pub=read(P),study=read(S),cursor=read(D),play=read(G),limits=read(L),bench=read(W).stats,studio=read(U);
const product=f=>sha(fs.readFileSync(path.join(__dirname,'../Dove',f)));
const wasm=product('wasm/audio.wasm'),ui=product('js/audio-ui.js');
assert.equal(wasm,score.sha256.toLowerCase());assert.equal(wasm,pub.wasm.toLowerCase());
assert.equal(ui,play.uiSha);assert.equal(ui,near.ui);assert.equal(ui,read('cursor-fixed.json').ui);
assert.equal(cursor.trace,sha(raw('cursor-fixed.json')));
assert.equal(near.css,product('css/audio-near.css'));
assert.equal(ae.summary.version,'71519ccc');assert.equal(ae.runs.length,14);
assert(ae.runs.every(r=>r.measured===r.target&&r.stored===r.target&&r.delta===0));
assert.equal(ae.summary.observedFolders,15);assert.equal(ae.summary.remainingFolders,0);
assert.equal(orig.audible,false);assert(orig.fullCoverage);
for(const [prefix,head,candidate] of [['anti',37,39],['mix',153,155]]){
 for(const [i,name] of ['early','exact','late'].entries()){
  const r=rows[prefix+'-'+name];
  assert.deepEqual([r.frame,r.candidate,r.offset,r.target],[head,candidate,i-1,candidate+i-1]);
 }
}
assert.deepEqual(rows['mix-exact'].candidates,[68,155,267]);assert.deepEqual(rows.select.candidates,[155]);
assert.equal(rows.stretch.target,155);assert.equal(rows.sweep.exports,5);
assert.deepEqual([rows.off.exports,rows['off-shake'].exports,rows.empty.exports,rows.silent.exports],[0,0,0,1]);
assert.deepEqual([rows.off.target,rows['off-shake'].target,rows.empty.target,rows.silent.target,rows.shake.target],[37,37,37,37,39]);
assert.deepEqual(near.failed,[]);assert.equal(near.checks.length,24);assert.equal(near.layouts.length,68);
assert.equal(play.cases,21);assert.equal(play.auditions,84);
assert.equal(studio.layouts.length,8);assert.equal(studio.checks.length,16);
assert.equal(cursor.summary.all.eligible,1657);assert.equal(cursor.summary.all.nearest,660);
assert.equal(score.native.length,54);assert(score.native.every(x=>x.same));
assert.equal(score.totals.double.frame,760);
assert.equal(score.cases.filter(x=>x.group==='double').flatMap(v=>v.pairs).filter(x=>x.delta===0).length,746);
assert.deepEqual(tags.turn.details.map(v=>v.frame),[69,162]);
assert.equal(tags.night.anchors.filter(v=>v.found?.frame===v.frame).length,10);
assert(limits.ok&&limits.scratchRemoved);assert.equal(limits.hour.events,7800);
const tests=utf(T);
assert.match(tests,/# pass 85\b/);assert.match(tests,/# fail 0\b/);
const fd=1/30;
const ctx=(frame,step=fd)=>({cut:frame*step,frameDuration:step,firstFrame:0,lastFrame:1016});
const manual=frames=>({frames,lengthMode:'manual'});
const hit=(frame,opts={},step=fd)=>({sample:frame*1600,time:frame*step,confidence:.93,strength:.6,attack:.03,decay:.18,...opts});
const samples=[61599,61600,61601].map(sample=>{
 const at=sample/48000,f=audio.analyze(wave(48000,2,[at]),{frameDuration:fd});
 const b=f.candidates[0];assert.equal(b.sample,sample);assert(b.nearBoundary);
 const t=audio.plan(ctx(37),[b],{...manual(12),lockedSample:b.sample});
 assert.equal(t.lockedFrame,sample<61600?38:39);
 return {sample,time:t.sampleTime,frame:t.candidateFrame,quantizationMs:t.quantizationMs,visualDelta:null};
});
const reject=(fn,code)=>{try{fn();}catch(e){assert.equal(e.code,code);return {code:e.code,message:e.message};}throw Error('Unexpected acceptance');};
const edit={...ctx(417,1001/30000),editFrame:410},event=hit(417,{},edit.frameDuration);
const fit=audio.plan(edit,[event],manual(12));
assert.equal(fit.candidateFrame,417);assert.equal(fit.frames,12);
const probes={samples,edit:{context:edit,fit,short:reject(()=>audio.plan(edit,[event],manual(8)),'TIMING_CONFLICT')},
 threeFrames:reject(()=>audio.plan(ctx(37),[hit(39)],manual(3)),'TIMING_INVALID'),
 nearest:audio.plan(ctx(37),[hit(38),hit(41,{strength:1})],{}),
 strongest:audio.plan(ctx(37),[hit(38),hit(41,{strength:1})],{rule:'strongest'}),
 short:audio.plan(ctx(37),[hit(39)],{}),long:audio.plan(ctx(37),[hit(39,{decay:.8})],{}),
 weak:audio.plan(ctx(37),[hit(39,{confidence:.59})],{})};
assert.equal(probes.nearest.candidateFrame,38);assert.equal(probes.strongest.candidateFrame,41);
assert.equal(probes.weak.warning,'LOW_CONFIDENCE');assert(probes.short.frames<probes.long.frames);
assert.match(probes.threeFrames.message,/4.120/);
const list=[];
function row(line,need,scope,result,numbers,file,anchor,limit){
 assert(['通过','失败','未验'].includes(result));assert(fs.existsSync(path.join(base,file)),file);
 const id='Q'+String(list.length+1).padStart(2,'0');
 list.push({id,line,need,scope,result,numbers,file,anchor,limit});
}
const accepted='通过',failed='失败',pending='未验',host='Windows AE',offline='离线',web='Edge 142',matrix=tag+'.json';
const caseRef=(...items)=>items.map(x=>'v2-'+x).join(' / ');
const probe=(line,need,numbers,anchor,limit)=>{
 const id='Q'+String(list.length+1).padStart(2,'0');
 list.push({id,line,need,scope:offline,result:accepted,numbers,file:matrix,anchor:'probes.'+anchor,limit});
};
row('384–390','小尺五种标记','Edge 142',accepted,'8 视口、16 交互，锁拍 39',U,'layouts[0].markers','合成数据，含指针、剪口、候选、锁拍、目标');
row('391','同尺实测峰',host,pending,'仅 14 个亮度峰离线核对',A,'runs[].measured','未证实自动回填第六种标记');
row('393/405','关闭不导音频',host,accepted,'两组 0 导出，峰 37',A,caseRef('off','off-shake'),'闪白，震动开与关');
probe('393','仅选可靠拍','最近 38，最强 41，可信度 0.59 回退','nearest / strongest / weak','200 ms 内，自动门槛 0.60');
row('395/422','锁拍、归零、前中后',web,accepted,'21 组锁拍、84 次起始样本核验',G,'results[].records','含 5 例第三拍。静音浏览器，按参考选例');
row('395/422','保留旧锁与手选',web,accepted,'24 状态、68 布局、0 溢出',B,'old lock / escape / frame tie pick','合成夹具，非实机 CEP');
probe('397','剪口 410、拍 417','12 帧保留两者，8 帧明确冲突','edit','30000/1001 fps，未在 AE 核对此对帧');
probe('399','手动 3 帧','TIMING_INVALID，明确提示 4–120 帧','threeFrames','只验证 Worker 同一入口，未证实面板弹窗');
row('403','音源、混音、层偏移',host,accepted,'混音 68/155/267，单轨 155',A,caseRef('mix-exact','select'),'可听候选来自独立合成 PCM');
row('403','刷新及缓存',offline,accepted,'刷新重导，换源清掉锁拍与缓存',T,'#8 / #10 / #16','模拟请求，实际 Worker；AE 手动刷新未单验');
row('403','波形、强度、可信度',web,accepted,'8 视口。示例 77% / 86%',U,'layouts[0].stamp','界面样本为模拟量，不代表置信度校准');
probe('403','自动及手动时长','尾音短、长分别 '+probes.short.frames+'、'+probes.long.frames+' 帧，手动 12 帧','short / long / edit.fit','AE 此组只生成手动 12 帧');
row('407','非零起点、反相',host,accepted,'+3603.6 秒。48 kHz 窗内样本 62400',A,caseRef('anti-exact'),'合成相对 39 帧，不叠加显示起点');
row('407','变速、负显示起点',host,accepted,'−10 秒，层偏移 5 帧，125% 伸缩仍为 155',A,caseRef('stretch'),'未测任意非线性时间重映射');
row('407','渐起、弱起、短间隔',offline,accepted,'15/15、15/15、10/10 同帧',C,'varyingAttacks / slowRoll / shortGaps','历史样本参与过开发');
row('407/424','人声、钢琴小节位置',offline,failed,'171/276 在 50 ms 内，85/276 同帧',P,'schubert / HU33 / SC06','有声乐的小节标注，不等于声母起音标注');
row('407/424','切分',offline,failed,'25/42 同帧，89 个未指派候选',P,'syncopated / 24_ARTBeaT_Syncopated_94','未指派音头不必然是假拍');
row('407','尾音、噪声、和弦',offline,accepted,'持续和弦及低噪无自动拍，长尾有更长窗',T,'#25 / #38 / #57','有限合成负例');
row('407/420','双击与回声',offline,accepted,'760/760 同帧，原样本相同 746，可靠 757',C,'totals.double / double-0 至 double-7','旧 745 为任务基线。检测与自动选拍分开');
row('407/418','混响、换声道、干声',offline,failed,'同一处 1,357,357 → 1,357,358，847 → 848 帧',C,'differences / room-2 / swap-2 / dry-2','29.97 fps，偏 1 个采样跨舍入边界');
row('409','指针分窗、整曲',host,accepted,'4 窗 8 拍，指针复核后共 5 次导出',A,caseRef('sweep'),'局部复核与普通分析五帧一致');
row('409','长歌、接缝、取消',offline,accepted,'1 小时 600 窗 7800/7800，无漏检、无多检',L,'hour / maxWindow','8 kHz 单声道合成。62 ms 双击与取消见 Node #5、#13');
row('411','静音或无轨',host,accepted,'静音 1 导出，无轨 0 导出，均生成在 37',A,caseRef('silent','empty'),'没有同步拍，保留手动锚点');
row('411','无可靠拍',offline,accepted,'弱拍和远拍交回手动逻辑',T,'#11 / #54–56','错误输入或窗口冲突仍明确报错');
row('415/417','指针 37，重音 39',host,accepted,'−1/0/+1 得 38/39/40，偏差 0 帧',A,'v2-anti-early / exact / late','独立测试合成');
row('416/417','指针 153，重音 155',host,accepted,'−1/0/+1 得 154/155/156，偏差 0 帧',A,'v2-mix-early / exact / late','真实面板；原用户合成无可用音轨');
probe('418/422','半帧边界±1 采样','61599、61600、61601 → 38、39、39','samples','时间与量化误差详见 JSON。视觉误差留空');
row('418','非整帧的实测视觉偏差',host,pending,'整帧目标最大量化误差约 5.16×10⁻¹⁰ ms',A,'summary.maxQuantizationMs','整帧样例不覆盖非整帧视觉与子帧测量');
row('424','原主合成无轨复核',host,accepted,'6 个原窗口及 1015 尾窗覆盖 1016 帧',A,'summary.original.supplement','合成 2 仅核对可用音轨');
row('424','独立标注、先冻结再评分',offline,accepted,'第一组 25+2 段，第二组 12+12 段','holdout-before-labels.json','files / weak-v1/lock.json','同一批后续用于诊断，不能再次充当新留出集');
row('424','真音乐同帧',offline,failed,'ARTBeaT 681/867，BRID 455/563，GuitarSet 277/704',S,'summary.*.release / public-verified.artbeat','按参考同帧仍漏拍。弱起试验未达标，未接入');
row('393/424','不读标注、仅按指针',web,failed,'1657 次有参考，默认 660、最强 771、盲锁首项 629',D,'summary.all / failures','共 3175 次，另 1518 个无邻近参考不计分。复用资料');
row('428–430','闪白实际增亮峰',host,accepted,'14/14 组，70 对图，最小胜差 45.369 码值',A,'summary.minMargin / runs[].frames','每组前后各两帧，640×360，30 fps，普通模式');
row('430–438','其他卡与子帧峰',host,pending,'本组未测甩镜速度、缩放、开窗、光量撤回',A,'summary.version','不可用键或闪白结果替代，另见主线实机报告');
row('432/436','《夜行》十个音频锚点',offline,accepted,'90 至 900 每 90 帧命中，10/10',C,'night.anchors','主音频 86/86 同帧，分出 7 个回声');
row('432/436','《夜行》十处画面峰',host,pending,'未据此验证 90/450、271 和 880 个窗外帧',C,'night.anchors','只核音频。需本轮同配方实帧图');
row('868–874','《过弯》自动主候选',offline,failed,'44/46。69、162 仅在弱拍列表',C,'turn.details','可手选，自动不能承诺全中');
row('534–536','震动 × 卡点四种组合',host,accepted,'关卡点 37 帧 15.968 px，开卡点 39 帧 16.300 px',A,'switches[0..1]','同原片开关差，两组控制；未覆盖丝滑模式');
row('333/534','源轨与副本静音',host,pending,'已核原层摘要；未逐样本比对最终混音',A,'runs / summary.unchanged','未覆盖原片倒放、所有副本与丝滑的组合');
row('682','Rust 音频路径',offline,accepted,'Wasm ABI 10004，54 组与原生采样及分类相同',C,'native / sha256','桥接、导出和视图仍需 JS 与 AE');
row('783','票据归属及回收',host,accepted,'15 个独占导出目录，残留 0',A,'summary.observedFolders / remainingFolders','同名与硬链接冲突见 Node #7、#17、#71–77');
row('793/1002','计算耗时',offline,accepted,'32 轮 P50 39.876 → 12.331 ms',W,'stats.oldDirect / newDirect','不含 AE 导出、渲染与文件写入');
row('793/1002','冷启动 P95',offline,failed,'20 轮 139.864 → 165.653 ms',W,'stats.oldCold / newCold','独立进程冷启动反退，非整插件速度');
row('986/1000','最终双平台与听感','Windows / macOS',pending,'不以旧构建、静音浏览器或离线分数签收',G,'muted / host','需最终内容实机、播放设备、人耳听感及常速盲看');
const counts=Object.fromEntries([accepted,failed,pending].map(result=>[result,list.filter(x=>x.result===result).length]));
const sources=Object.fromEntries([...new Set(list.map(r=>r.file).filter(f=>f!==matrix).concat(['cursor-fixed.json','weak-v1/lock.json','windows-ae501-v2-archived.log']))].sort().map(f=>[f,sha(raw(f))]));
const archive=read('windows-ae501-v2-archived.log');
const trim=({inputProof,...rest})=>rest;
assert.deepEqual(trim(archive.summary),trim(ae.summary));assert.deepEqual(archive.switches,ae.switches);
assert.deepEqual(archive.comparison,ae.comparison);
assert.equal(pub.artbeat.primary['sameAt30.000'],681);
assert.equal(pub.schubert.primary['sameAt30.000'],85);
assert.equal(pub.syncopated.primary['sameAt30.000'],25);
assert.equal(study.summary.BRID.release.sameFrame[0],455);
assert.equal(study.summary.GuitarSet.release.sameFrame[0],277);
assert(bench.newDirect.p50Ms<bench.oldDirect.p50Ms&&bench.newCold.p95Ms>bench.oldCold.p95Ms);
const out={scope:'Audio evidence index v1. Row decisions apply only to the named input, environment and measurement.',script:sha(fs.readFileSync(__filename)),wasm,ui,node:process.version,counts,sources,probes,list};
const m=['# 音频验收索引','','按原请求行号索引，逐行结论仅覆盖所列样本与环境。Windows AE 数据来自 ae501 的 71519ccc，早于临近三拍更新。Edge 项在隔离浏览器中运行。失败表示表内有具体未命中或性能回退，未验表示本组没有相应证据。行数不能折算为交付完成度。','',
 '[逐帧图](windows-ae501-v2.html) · [原始指标和边界样本]('+matrix+') · [可筛选 TSV]('+tag+'.tsv) · [试听与失败样本](临近三拍.md) · [检测方法与数据署名](音频核验说明.md)','',
 '自动择拍只看指针 ±200 ms 内可信度至少 0.60 的主候选。最近规则优先整帧距离，平手看可信度。最强规则优先强度，平手取最近。手选才纳入弱拍。候选按合成秒数除帧时长取整，正半帧向上，再加整帧偏移。窗口同时容纳剪口、指针和目标峰，两端留原片。手动 4–120 帧。自动以起音加衰减、附近间隔和节奏系数规划 0.18–0.90 秒，在窗口允许范围内适配。','',
 '常规分析只取指针附近至多约 8 秒。整曲串行分窗，重叠至少 2 秒，中点分配接缝，超过 4096 窗拒绝。逐声道求音头，保留相反极性。录音同帧按 30 fps，具体帧率另行标记。未标注音头和无临近参考的位置不直接当成错误。','',
 '| 编号 · 原文行 | 核验项 | 环境 | 结论 | 数字与结果 | 证据和定位 | 限制 |','|---|---|---|---|---|---|---|'];
const t=['编号\t请求行号\t核验项\t环境\t结论\t数字与结果\t证据文件\t案例定位\t限制'];
for(const {id,line,need,scope,result,numbers,file,anchor,limit} of list){
 m.push('| '+[id+' · '+line,need,scope,'**'+result+'**',numbers,'['+anchor.replaceAll('[','\\[').replaceAll(']','\\]')+']('+file+')',limit].join(' | ')+' |');
 t.push([id,line,need,scope,result,numbers,file,anchor,limit].join('\t'));
}
m.push('','在 rust-next 下运行 node qa/audio-contract.cjs <音频证据目录> <未使用的英文前缀>，重新检查记录指纹、关键计数、归档结果并直接调用当前 Wasm 复测边界。此命令不启动 AE，不生成新的宿主证据。');
const files={json:JSON.stringify(out,null,2)+'\n',md:m.join('\n')+'\n',tsv:'\ufeff'+t.join('\r\n')+'\r\n'};
for(const ext of Object.keys(files))assert(!fs.existsSync(path.join(base,tag+'.'+ext)));
for(const [ext,data] of Object.entries(files))fs.writeFileSync(path.join(base,tag+'.'+ext),data,{flag:'wx'});
console.log(JSON.stringify({counts,probes:samples,edit:[fit.t0/edit.frameDuration,fit.t1/edit.frameDuration],manual3:probes.threeFrames,auto:[probes.short.frames,probes.long.frames]}));