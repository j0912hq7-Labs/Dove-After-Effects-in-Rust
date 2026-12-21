'use strict';
// Offline, read only. Usage:
// node qa/audio-audit.cjs <ae501 scratch or archived session root> [audio proof output directory] [tag]
// Without an output directory all checks run and only a compact summary is printed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {decode,stats,track,sha}=require('./audio-png-check.cjs');
const {cases,build}=require('./audio-assets.cjs');
const [input,out,tag='windows-ae501-v2']=process.argv.slice(2);
assert.ok(input);assert.match(tag,/^[a-z0-9_-]{1,60}$/);
const base=path.resolve(input),id=path.basename(base),version='71519ccc',old='7fac62c0';
assert.equal(id,'ae501');
function dir(d){const s=fs.lstatSync(d);assert(s.isDirectory()&&!s.isSymbolicLink(),d);return d;}
function inside(parent,child){const rel=path.relative(parent,child);return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);}
function walk(d,...s){
 dir(d);for(const part of s){
  assert(part&&part!=='.'&&part!=='..'&&path.basename(part)===part);
  d=dir(path.join(d,part));
 }
 return d;
}
const local=fs.existsSync(path.join(base,'pending/audio',version));
const audio=local?walk(base,'pending','audio'):walk(base,'audio');
const actual=walk(audio,version),prior=walk(audio,old);
const artifacts=new Map();
function bytes(folder,n,group='session'){
 assert.equal(path.basename(n),n);
 const file=path.join(folder,n),s=fs.lstatSync(file);
 assert(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<32*2**20,file);
 const b=fs.readFileSync(file);
 assert.equal(b.length,s.size);
 if(n!=='native.jsonl'){
  const key=group+'/'+n;
  const hash=sha(b);
  if(artifacts.has(key))assert.equal(artifacts.get(key).sha256,hash);
  artifacts.set(key,{path:key,bytes:b.length,sha256:hash});
 }
 return b;
}
const parse=b=>JSON.parse(b.toString('utf8').replace(/^\ufeff/,''));
const load=(folder,n,g)=>parse(bytes(folder,n,g));
const read=n=>load(actual,n,version);
const names=fs.readdirSync(actual);
const inspectName=names.find(n=>/^v2-inspect-\d+\.json$/.test(n));
assert(inspectName);
const origin=read(inspectName);
assert.equal(origin.p.content,version);assert.equal(origin.v.base,2);
assert.equal(origin.v.anyAudibleLayer,false);
assert(origin.v.windows.length>1);
let end=0;
for(const [_frame,available,start,stop,sources] of origin.v.windows){
 assert.equal(available,false);assert.equal(sources,1);assert(start<=end+1e-6&&stop>start);end=stop;
}
// This historical inspect stopped at exclusive frame 1014. Its source
// list was global. Do not describe this monitor as a 1016-frame sample.
const tailFrames=1016-Math.round(end*1016/origin.v.scanDuration);
assert.equal(tailFrames,2);
function baseline(f){
 assert.equal(f.originalSha,origin.v.sha);assert.equal(f.originalTime,origin.v.baseTime);
 assert.equal(f.rendering,false);assert.deepEqual(f.queue,origin.v.queue);
}
function journalDelta(prev,next){
 // The host journal retains the last 50 events, including actions not
 // sampled by this fixture. Locate the still-retained common suffix.
 let n=Math.min(prev.length,next.length);
 while(n&&JSON.stringify(prev.slice(-n))!==JSON.stringify(next.slice(0,n)))n--;
 assert(n>0||!prev.length||!next.length,'journal rotated before we could disambiguate events');
 const added=next.slice(n);
 assert(added.every(x=>x.code==='ok'&&Number.isFinite(x.ms)));
 return added;
}
function sessionFiles(){
 return local?base:walk(base,'sessions',version,'cards35');
}
const sessionKey='ae501/sessions/71519ccc/cards35';
const supplement=load(sessionFiles(),'audio-ts1015.json','session');
assert.equal(supplement.id,2);assert.equal(supplement.time,origin.v.baseTime);
assert.equal(supplement.available,false);assert.equal(supplement.choices,1);
assert.equal(supplement.duration,origin.v.scanDuration);
assert.equal(supplement.end,supplement.duration);
assert.equal(Math.round(supplement.duration/supplement.step),1016);
assert.equal(Math.round(supplement.start/supplement.step),1015-Math.floor(4/supplement.step));
assert(supplement.start<=end&&supplement.end>end);
function failedCase(){
 const created=load(prior,'anti-exact-create.receipt.json',old);
 const intent=load(prior,'anti-exact-analyze.intent.json',old);
 assert.equal(created.content,old);assert.equal(intent.content,old);
 assert.equal(created.after.id,intent.before.id);
 assert.equal(intent.before.frame,37);
 assert(!fs.existsSync(path.join(prior,'anti-exact-analyze.receipt.json')));
 assert(!fs.existsSync(path.join(prior,'anti-exact-apply.intent.json')));
 const session=sessionFiles(),q=n=>load(session,n+'.json');
 const shot=q('audio-anti-shots'),target=q('audio-head-aim');
 assert.equal(shot.visible,0);assert.equal(shot.head,null);
 assert.equal(target.id,created.after.id);assert.equal(target.frame,37);assert.equal(target.visible,0);
 const journal=bytes(session,'native.jsonl').toString('utf8').split(/\r?\n/);
 const errors=journal.filter(x=>x.includes('NO_TARGET')).flatMap(x=>{
  const record=JSON.parse(x),r=record.data?.now?.rust;
  if(r?.content!==old)return [];
  return r.timings.filter(v=>v.action==='audioInspect'&&v.frame===37&&v.code==='NO_TARGET')
   .map(v=>({code:v.code,seq:v.seq,frame:v.frame,snapshotAt:record.at,eventSha:sha(Buffer.from(JSON.stringify(v)))}));
 });
 assert.ok(errors.length);
 const now=q('audio-head-only'),token=q('audio-head-only.intent');
 assert.equal(token.id,id);assert.equal(token.content,version);
 assert.equal(now.cue.candidate,39);assert.equal(now.cue.target,39);
 assert.ok(now.j.some(v=>v.action==='audioInspect'&&v.code==='ok'));
 const render=now.j.find(v=>v.action==='audioRender'&&v.code==='ok');assert(render);
 return {session:sessionKey,
  before:{content:old,comp:created.after.id,visible:0,receipt:false,inspect:errors[0]},
  after:{content:version,comp:target.id,visible:0,frame:37,candidate:now.cue.candidate,target:now.cue.target,renderMs:render.ms,analysisOnly:true}};
}
const comparison=failedCase();
const durations=(a)=>({count:a.length,min:Math.min(...a),median:[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)/2)]/2+[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]/2,max:Math.max(...a)});
const dirs=new Set(),ids=new Set(),layers=new Set(),knownInputs=new Map(),runs=[],renders=[],builds=[];
const count=(seq,action)=>seq.filter(x=>x.action===action).length;
function audit(key,spec){
 const name='v2-'+key,target=spec.hit===null?spec.pointer:spec.hit+spec.offset;
 const stages={};
 for(const stage of ['create','analyze','apply']){
  const k=name+'-'+stage+'.';
  const before=read(k+'intent.json'),reply=read(k+'receipt.json'),temp=read(k+'temp.json');
  for(const f of [before,reply]){
   assert.equal(f.caseId,name);assert.equal(f.stage,stage);assert.equal(f.content,version);
   assert.deepEqual(f.spec,spec);assert.equal(f.panel.content,version);
   assert.ok(!f.panel.uncertain&&!f.panel.busy&&!f.panel.progress&&!f.panel.locked&&f.panel.connected&&f.panel.engine);
   assert.equal(f.panel.session,origin.p.session);
  }
  assert(Date.parse(before.time)<=Date.parse(reply.time));baseline(before.before);baseline(reply.after);
  assert.deepEqual(temp,reply.temp);assert.deepEqual(temp.warnings,[]);assert.deepEqual(temp.remaining,[]);
  for(const ticket of temp.observed){assert.match(ticket,/^DoveAudio-[a-f0-9]{32}$/);assert(!dirs.has(ticket));dirs.add(ticket);}
  const added=journalDelta(before.panel.journal,reply.panel.journal);
  const exports=added.filter(x=>x.action==='audioRender');
  assert.equal(exports.length,temp.observed.length);
  for(const event of exports)renders.push(event.ms);
  if(stage!=='create'){
   const picture=bytes(actual,name+'-'+stage+'.png',version);
   assert.equal(picture.toString('hex',0,8),'89504e470d0a1a0a');
   assert.equal(picture.toString('hex',picture.length-8),'49454e44ae426082');
  }
  stages[stage]={before,reply,added};
 }
 const {create,analyze,apply}=stages,root=create.reply.after,meta=apply.reply.after.live[0],panel=analyze.reply.panel;
 assert.equal(create.before.before.id,null);assert.equal(root.name,'__DoveAudioQA_'+id+'_'+name);
 assert(!ids.has(root.id));ids.add(root.id);
 assert.equal(root.source.length,2+spec.layers.length);assert.equal(root.live.length,0);assert(root.id!==2);
 assert.equal(analyze.reply.after.live.length,0);assert.equal(apply.reply.after.live.length,1);
 assert.equal(meta.preset,'flash');assert(meta.active&&meta.uid&&!layers.has(meta.uid));layers.add(meta.uid);
 for(const s of Object.values(stages)){
  const a=s.reply.after,p=s.reply.panel;
  assert.equal(a.id,root.id);assert.equal(a.active,root.id);assert.equal(a.frame,spec.pointer);
  assert.equal(a.activeName,root.name);assert.equal(a.activeComment,root.name+' @ '+version);
  assert(Math.abs(a.origin-spec.origin)<.001&&Math.abs(a.fd-1/30)<1e-8);
  assert.deepEqual(a.source,root.source);assert.equal(p.comp,root.id);assert.equal(p.frame,spec.pointer);
  if(s!==create){
   assert.equal(s.before.before.id,root.id);assert.deepEqual(s.before.before.source,root.source);
   assert.equal(p.shake,!!spec.shake);assert.equal(p.beat,!spec.off);assert.equal(p.scope,'full');assert(!p.silk);
  }
 }
 const videos=root.source.filter(x=>x.shot);
 assert.equal(videos.length,2);assert(videos.every(x=>x.precomp&&!x.hasAudio&&x.enabled));
 const clipA=videos.find(x=>x.name===root.name+'_A'),clipB=videos.find(x=>x.name===root.name+'_B');
 assert.equal(Math.round(clipA.to/root.fd),spec.pointer);assert.equal(Math.round(clipB.from/root.fd),spec.pointer);
 assert.equal(create.before.assets.length,spec.layers.length);
 for(const [tag,start,stretch] of spec.layers){
  const src=root.source.find(x=>x.name===root.name+'_'+tag),asset=create.before.assets.find(a=>a.tag===tag);
  assert.ok(src.hasAudio&&src.heard&&src.locked&&!src.remapped&&!src.solo);
  assert(Math.abs(src.start-start)<1e-5);assert.equal(src.stretch,stretch);
  if(!knownInputs.has(tag))knownInputs.set(tag,sha(build(tag)));
  assert.equal(asset.sha,knownInputs.get(tag));
  if(local){
   const folder=walk(base,'audio-input-v2');
   assert.equal(path.resolve(asset.file),path.join(folder,'v2-'+tag+'.wav'));
   assert.equal(sha(bytes(folder,'v2-'+tag+'.wav','input')),asset.sha);
  }
  if(spec.select===tag)assert.equal(String(panel.source),String(src.id));
 }
 if(!spec.select&&!spec.off)assert.equal(panel.source,'mix');
 const renderCount=spec.off||!spec.layers.length?0:spec.scan?5:1;
 assert.equal(count(analyze.added,'audioRender'),renderCount);
 assert.equal(count(apply.added,'audioRender'),0);
 assert.equal(count(analyze.added,'audioInspect'),spec.off?0:spec.scan?6:1);
 assert.equal(count(apply.added,'audioInspect'),spec.off?0:1);
 assert.equal(count(apply.added,'prepare'),1);assert.equal(count(apply.added,'build'),1);
 assert.equal(apply.reply.panel.bound,meta.id);
 assert.equal(meta.anchorFrame,spec.pointer);assert.equal(Math.round(meta.cut/root.fd),spec.pointer);
 assert.equal(Math.round((meta.window[1]-meta.window[0])/root.fd)+1,12);
 let sample=null,quantizationMs=null;
 if(spec.hit!==null){
  const t=meta.timing;
  assert(t.synced&&t.confidence>=.6);assert.equal(t.rule,'nearest');assert.equal(t.basis,'manual');assert.equal(t.frames,12);
  assert.equal(t.offsetFrames,spec.offset);assert.equal(t.candidateFrame,spec.hit);assert.equal(t.lockedFrame,null);
  assert.equal(Math.round(t.peak/root.fd),target);assert.equal(meta.peakFrame,target);
  assert.equal(panel.offset,spec.offset);assert.equal(panel.cue.candidate,spec.hit);assert.equal(panel.cue.target,target);
  assert.equal(panel.cue.locked,null);assert(Math.abs(t.quantizationMs)<1e-6);
  assert.equal(t.sample,Math.round((spec.hit-panel.cue.windowStart)*48000/30));
  assert(Math.abs(t.sampleTime-spec.hit/30)<1e-7);
  if(spec.select)assert.deepEqual(panel.cue.candidates,[155]);
  if(key.startsWith('mix-'))assert.deepEqual(panel.cue.candidates,[68,155,267]);
  if(spec.scan)assert.match(panel.sweep,/4 窗.*8 个可靠拍/);
  sample=t.sample;quantizationMs=t.quantizationMs;
 }else{
  assert.equal(meta.timing,null);assert.equal(meta.peakFrame,null);
  assert(!panel.cue||panel.cue.candidate===null);
  if(key==='silent')assert.match(panel.summary,/静音/);
  if(key==='empty')assert.match(panel.summary,/没有可用/);
 }
 const buildMs=apply.added.find(v=>v.action==='build').ms;builds.push(buildMs);
 const light=read(name+'-light.measurement.json');
 assert.equal(light.stats.length,5);assert.equal(light.measured,target);assert.equal(light.target,target);assert.equal(light.delta,0);
 const frames=[];
 for(let frame=target-2;frame<=target+2;frame++){
  const images=['before','after'].map(stage=>{
   const item='audio-'+name+'-'+stage+'-'+frame;
   const ticket=read(item+'.intent.json');
   assert.equal(ticket.source,root.id);assert.equal(ticket.frame,frame);assert.equal(ticket.stage,stage);
   assert.equal(ticket.content,version);assert.equal(ticket.caseId,name);
   return decode(bytes(actual,item+'.png',version));
  });
  const visual=stats(...images),old=light.stats[frame-target+2];
  assert.equal(old.frame,frame);assert.equal(old.w,640);assert.equal(old.h,360);
  assert.equal(visual.ref,old.ref);assert.equal(visual.dest,old.dest);
  assert(Math.abs(visual.dY-old.dY)<1e-9);
  assert.equal(visual.alpha,old.alpha);assert.equal(visual.gaps,old.drop);
  assert.equal(visual.changed,old.rgb);assert.equal(visual.alpha,0);
  assert(Math.abs(visual.mae-old.mae)<1e-9);
  const markers=images.map(track);
  assert.equal(markers[0].length,1);
  assert.equal(markers[0][0].side,frame<spec.pointer?'A':'B');
  frames.push({frame,...visual,markers});
 }
 const order=frames.slice().sort((a,b)=>b.dY-a.dY),peak=order[0];
 assert.equal(peak.frame,target);assert(peak.dY>0&&peak.dY>order[1].dY);
 return {name,composition:root.id,layer:meta.id,origin:root.origin,frame:spec.pointer,
  beat:panel.beat,shake:panel.shake,candidate:spec.hit,candidates:panel.cue?.candidates||[],rule:meta.timing?.rule||null,
  windowStart:panel.cue?.windowStart??null,localSample:sample,sampleTime:meta.timing?.sampleTime??null,
  confidence:meta.timing?.confidence??null,quantizationMs,offset:spec.hit===null?null:spec.offset,
  target,stored:meta.peakFrame??meta.anchorFrame,measured:peak.frame,delta:peak.frame-target,increment:peak.dY,
  runnerUp:order[1].dY,exports:renderCount,exportMs:analyze.added.filter(x=>x.action==='audioRender').map(x=>x.ms),buildMs,
  recovered:Object.entries(stages).filter(([,v])=>v.reply.recovered).map(([k])=>k),frames};
}

for(const [key,spec] of Object.entries(cases)){
 try{runs.push(audit(key,spec));}catch(e){console.error('failed case',key);throw e;}
}
function compareSwitch(a,b){
 const x=runs.find(v=>v.name==='v2-'+a),y=runs.find(v=>v.name==='v2-'+b);
 assert.equal(x.beat,y.beat);assert(!x.shake&&y.shake);assert.equal(x.target,y.target);
 const deltas=x.frames.map((f,i)=>{
  const g=y.frames[i];assert.equal(f.frame,g.frame);assert.equal(f.ref,g.ref);assert.notEqual(f.dest,g.dest);
  const target=f.markers[0][0].side;
  const one=f.markers[1].find(k=>k.side===target),two=g.markers[1].find(k=>k.side===target);
  assert(one&&two);
  const dx=two.x-one.x,dy=two.y-one.y;
  return {frame:f.frame,side:target,dx,dy,pixels:Math.hypot(dx,dy)};
 });
 const best=deltas.slice().sort((a,b)=>b.pixels-a.pixels)[0];
 assert(best.pixels>1);assert.equal(best.frame,x.target);
 return {off:x.name,on:y.name,target:x.target,observed:best.frame,largestShiftPixels:best.pixels,deltas};
}
function equalPair(a,b){
 const x=runs.find(v=>v.name==='v2-'+a),y=runs.find(v=>v.name==='v2-'+b);
 const matched=x.frames.filter((v,i)=>v.frame===y.frames[i].frame&&v.ref===y.frames[i].ref&&v.dest===y.frames[i].dest);
 assert.equal(matched.length,5);return {a,b,matched:matched.length};
}
const switches=[compareSwitch('off','off-shake'),compareSwitch('anti-exact','shake')];
const identical=[equalPair('off','silent'),equalPair('off','empty'),equalPair('anti-exact','sweep'),equalPair('mix-exact','select'),equalPair('mix-exact','stretch')];
assert.equal(dirs.size,15);assert.equal(renders.length,15);assert.equal(runs.length,14);
const summary={id,version,cases:runs.length,covered:runs.filter(x=>x.delta===0).length,pairs:runs.length*5,
 samples:runs.filter(x=>x.localSample!==null).length,unchanged:runs.filter(x=>x.localSample===null).length,
 minMargin:Math.min(...runs.map(x=>x.increment-x.runnerUp)),maxDelta:Math.max(...runs.map(x=>Math.abs(x.delta))),
 maxQuantizationMs:Math.max(...runs.map(x=>Math.abs(x.quantizationMs||0))),
 observedFolders:dirs.size,remainingFolders:0,renderMs:durations(renders),buildMs:durations(builds),
 recovered:runs.filter(r=>r.recovered.length).map(r=>[r.name,r.recovered]),
 inputProof:local?'verified recorded WAV bytes and rebuilt from generator':'verified recorded SHA with offline generator',
 original:{id:origin.v.base,windows:origin.v.windows.length,tailFrames,coverageEnd:end,supplement,fullCoverage:true,seconds:origin.v.scanDuration,audible:origin.v.anyAudibleLayer,sha:origin.v.sha},
 panelShots:runs.length*2};
console.log(JSON.stringify({summary,switches,comparison},null,2));

const titles={
 'anti-early':'反相 · 提前一帧','anti-exact':'反相 · 对齐','anti-late':'反相 · 推后一帧',
 'mix-early':'混音 · 提前一帧','mix-exact':'混音 · 对齐','mix-late':'混音 · 推后一帧',
 silent:'有轨静音',empty:'无音轨',off:'卡点关 · 震动关',shake:'卡点开 · 震动开','off-shake':'卡点关 · 震动开',
 stretch:'125% 伸缩',sweep:'整曲分窗',select:'单选主音轨'
};
function title(r){return titles[r.name.slice(3)];}
const tableColumns=['测试','指针帧','候选帧','偏移帧','目标帧','存储帧','实测帧','误差帧','最高增亮','AE 导出次数'];
const columns=r=>[title(r),r.frame,r.candidate??'—',r.offset===null?'—':r.offset>0?'+'+r.offset:r.offset,r.target,r.stored,r.measured,r.delta,r.increment.toFixed(3),r.exports];
const signed=v=>(v>0?'+':'')+v;
const prefix='Windows AE · ae501 · 71519ccc';
function markdown(){
 const body=[
  '# 闪白音频卡点 · Windows AE 实测复核',
  '',
  '**14 组实测的最亮增量均落在计划整帧。** 从 14 个独立测试合成取出 70 对原片和效果 PNG，另有 28 张分析、生成面板截图。每组只覆盖目标峰前后各两帧。图像为 640 × 360、30 fps 的合成测试素材，闪白使用手动 12 帧、普通模式、全画面。这里没有验证子帧、完整窗口、真实歌曲听感、其他效果或 macOS。',
  '',
  '[打开逐帧图和面板实录]('+tag+'.html) · [完整记录与指纹]('+tag+'.json) · [逐项表格]('+tag+'.tsv)',
  '',
  '## 真实结果',
  '',
  '| '+tableColumns.join(' | ')+' |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...runs.map(r=>'| '+columns(r).join(' | ')+' |'),
  '',
  '无可靠拍时按 37 帧原指针执行，存储帧取实例锚点，未生成同步拍。表中“最高增亮”是对应帧效果减原片后有符号的平均亮度变化，单位为八位码值。RGB 权重为 0.2126、0.7152、0.0722。逐张检查 PNG CRC、解码后的 RGBA SHA256、平均 RGB 误差、增亮与透明度，70 对结果均与 Rust 测量相符。五帧内各组的第一与第二高增亮相差至少 '+summary.minMargin.toFixed(2)+' 个码值。未见任何 alpha 变化。',
  '',
  '## 操作与音轨',
  '',
  '- 真实剪口和播放头始终保留在 37 或 153。10 组同步输入里，37 帧指针对应 1.300 秒、窗口内第 62,400 个采样。153 帧指针的窗口始于 33 帧，局部采样 195,200 对应合成 5.166667 秒。采样序号自零计。AE 记录的量化误差绝对值最高 '+summary.maxQuantizationMs.toExponential(3)+' 毫秒，舍入后的目标偏差为 0 帧。',
  '- 反相立体声的合成显示起点约为 +3603.6 秒。偏移一秒的主音轨混合辅助轨后，候选为 68、155、267，单选主轨后仅剩 155。伸缩测试采用 −10 秒显示起点、5/30 秒图层偏移和 125% 伸缩，仍定位 155。',
  '- 整曲扫描 4 窗检得 8 个可靠拍，并重新导出指针附近的视图，合计 5 次。未扫描的普通分析每组导出 1 次。两组关闭卡点的测试以及无声轨测试均无音频导出。静音文件导出 1 次，结果保留手动锚点。所有生成阶段复用已验证结果，没有再次导出。',
  '- 震动关与开的两对测试使用逐帧相同原片。以同侧标记相对背景的红蓝色差加权计算重心。卡点关时最大变化为 '+switches[0].largestShiftPixels.toFixed(3)+' 像素，位于 37 帧。卡点开时最大变化为 '+switches[1].largestShiftPixels.toFixed(3)+' 像素，位于 39 帧。前后景转场也能改变重心，所以各帧比较的是相同闪白条件下震动开关之间的差。此值不能代表三轴参数的单独标定。',
  '- 无轨、静音和关闭卡点三组的同帧原片彼此相同，生成的同帧效果图也彼此相同。局部与整曲反相分析的对齐组五帧相同。混音、单选主轨和伸缩三种 155 帧对齐组也逐像素相同。',
  '',
  '## 安全性与耗时',
  '',
  '42 组创建、分析和应用意图各有对应回执。v2-anti-exact 的创建回执在只读核查后补录。视频预合成的 audioEnabled 可以为真，即使 hasAudio 为假。各组原合成的图层状态摘要、原指针、渲染队列和新建测试合成的素材层记录均未改变。文件监控在 15 次音频导出中看到 15 个不同的临时目录，结束时均已移除，无监控告警。该检查只覆盖本次观察到的目录和记录字段。',
  '',
  'AE 音频导出请求共 15 次，最短、中位、最长分别为 '+[summary.renderMs.min,summary.renderMs.median,summary.renderMs.max].join('、')+' 毫秒。14 次构建请求依次为 '+[summary.buildMs.min,summary.buildMs.median,summary.buildMs.max].join('、')+' 毫秒。数值取自面板滚动日志的增量，未包含全部点击等待、首张画面、重放和用户操作。',
  '',
  '## 旧失败与新版本边界',
  '',
  '在实际内容 7fac62c0 的首个测试合成中，纯色层均被镜头筛选排除，audioInspect 在指针 37 返回 NO_TARGET，原提交未收到成功回执，也未执行生成。内容 71519ccc 在同一测试合成 '+comparison.before.comp+'、同一指针和 0 个可见镜头下，独立音频分析读取了第 39 帧。此项仅复核独立分析。14 组真实点击闪白使用两段新建预合成，两项证据分开计算。',
  '',
  '原合成初次六个窗口均未发现可选独立音轨，音源列表只有混音项。末窗止于 '+end.toFixed(6)+' 秒，距离合成尾部还有 '+tailFrames+' 帧。第 1015 帧的补查窗口自 '+supplement.start.toFixed(6)+' 秒开始，至合成末尾 '+supplement.end.toFixed(6)+' 秒，和前窗重叠，仍无可用声音。七个窗口合计覆盖全部 1,016 帧。参见[尾窗回执](../ae501/sessions/71519ccc/cards35/audio-ts1015.json)。独立测试合成不计入原合成。',
  '',
  '此报告只对应 71519ccc。之后的脚本、界面清理或构建物需要单独核实版本。输入记录和截图均未改写，页面内直接嵌入本次复核的 PNG。重新核验可在 rust-next 下执行 '+String.fromCharCode(96)+'node qa/audio-audit.cjs <ae501证据目录>'+String.fromCharCode(96)+'。可选第二参数为本轮音频证据目录，第三参数为新的输出文件名前缀，已有报告不会覆盖。',
 ];
 return body.join('\n')+'\n';
}
function tsv(){
 const header=[...tableColumns,'测试代号','合成 ID','图层 ID','窗口首帧','局部采样','合成采样时间秒','量化误差毫秒','置信度','启用震动','五帧增亮码值','导出耗时毫秒','构建耗时毫秒'];
 const rows=runs.map(r=>[...columns(r),r.name,r.composition,r.layer,r.windowStart,r.localSample,r.sampleTime,
  r.quantizationMs,r.confidence,r.shake,r.frames.map(x=>x.dY.toFixed(5)).join(' '),r.exportMs.join(' '),r.buildMs]);
 return '\ufeff'+[header,...rows].map(a=>a.join('\t')).join('\r\n')+'\r\n';
}

if(out){
 const output=dir(path.resolve(out));
 assert.equal(path.basename(output),'audio');
 assert(!inside(base,output),'refusing to write within the AE evidence');
 const names=['json','tsv','md','html'].map(ext=>path.join(output,tag+'.'+ext));
 assert(!names.some(n=>fs.existsSync(n)),'existing report, provide a different tag');
 const visual=require('./audio-view.cjs');
 const pictures=(name,session=false)=>bytes(session?sessionFiles():actual,name,session?'session':version).toString('base64');
 const html=visual({tag,prefix,title,summary,tableColumns,columns,runs,pictures,switches});
 const sourceSha=Object.fromEntries(['audio-audit.cjs','audio-png-check.cjs','audio-view.cjs','audio-assets.cjs'].map(n=>[n,sha(fs.readFileSync(path.join(__dirname,n)))]));
 const files=Array.from(artifacts.values()).sort((a,b)=>a.path.localeCompare(b.path,'en'));
 const record={schema:1,summary,comparison,switches,identical,runs,sourceSha,
  evidence:{versionRoot:'ae501/audio/',sessionRoot:sessionKey,inputs:'ae501/audio-input-v2 reconstructed by qa/audio-assets.cjs',files}};
 const data=[JSON.stringify(record,null,2)+'\n',tsv(),markdown(),html];
 for(const [i,dest] of names.entries()){
  fs.writeFileSync(dest,data[i],{encoding:'utf8',flag:'wx'});
  console.log(tag+'.'+path.extname(dest).slice(1),sha(fs.readFileSync(dest)));
 }
}
