'use strict';
// Independent review only. Does not open AE or use the transport.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto'),png=require('../Dove/js/png.js');
const [root,op='check',version='4719e730']=process.argv.slice(2);
a.equal(version,'4719e730');a(['check','publish','verify'].includes(op));
const audit=p.join(root,'audio-audit'),base=p.join(audit,'blind-03b9e0b5'),out=p.join(audit,'host-'+version);
const home=op==='check'?p.join(process.env.DOVE_LAB,'ae501','pending'):p.join(root,'ae501');
const folder=p.join(home,'audio-blind',version),history=p.join(home,'history',version);
const read=f=>fs.readFileSync(f),sha=f=>crypto.createHash('sha256').update(f).digest('hex'),hash=f=>sha(read(f)),load=f=>JSON.parse(read(f));
const canonical=(f,h)=>{a.equal(hash(f),h,p.basename(f));return read(f);};
const lock='43cf0560b5f5ab45ebd67bdb4ba361dec83e2655186ec2d407c84f60d4a03719';
const manifest=JSON.parse(canonical(p.join(base,'forecast-seal.json'),lock));
const expected=JSON.parse(canonical(p.join(base,'ae-expected.json'),manifest.files['ae-expected.json']));
const info=canonical(p.join(audit,'blind-errors-03b9e0b5/excerpts.csv'),'611931eb4daf493a9faa03cc7b5439d72c759810b1f0d5f71d391311d155f8a0').toString().trim().split(/\r?\n/).slice(1);
const truth=Object.fromEntries(info.map(t=>{const v=t.split(',');return [v[0],{seconds:+v[5],beat:+v[6],frame:+v[7]}];}));
const order=['C06','C03','C04','C01','C02','C05','C07','C08'];
const ledger=[],raw=new Map(),sessions=new Set(),seenDirs=new Set(),mixRefs=new Map();
const allPNG=new Set();
function image(f,ref){
 const b=canonical(f,ref.sha),x=png.decode(b);a.deepEqual([x.width,x.height,x.depth,x.channels],[640,360,8,4]);a(!allPNG.has(f));allPNG.add(f);
 let sum=0,alpha=0;
 for(let i=0;i<x.data.length;i+=4){sum+=2126*x.data[i]+7152*x.data[i+1]+722*x.data[i+2];if(x.data[i+3]!==255)alpha++;}
 let luma=sum/10000/640/360;a(Math.abs(luma-ref.luma)<1e-7);a.equal(ref.alpha,alpha);
 return {file:p.basename(f),luma,alpha,sha:ref.sha};
}
function check(i){
 const label='mu'+String(i).padStart(2,'0'),key=i<=8?order[i-1]:order[Math.floor((i-9)/2)],offset=i<=8?0:(i%2?-1:1);
 const dir=p.join(folder,label),at=k=>p.join(dir,k),get=k=>{
   const o=load(at(k+'.json'));a.deepEqual([o.key,o.offset,o.label,o.content],[key,offset,label,version]);return o.value;
 };
 const plan=expected.clips.find(x=>x.tag===key),expert=truth[key];
 a.equal(Math.round(expert.seconds*30),expert.frame);
 a.equal(hash(p.join(base,plan.clip)),manifest.files[plan.clip]);
 const intent=get('create-intent'),created=get('create-ack'),baseView=get('analyze-intent'),observed=get('analysis-ack'),after=get('flash-ack'),m=get('measurement'),reset=load(at('reset-receipt.json')).data;
 const meta=after.after.live[0],t=meta.timing,h=observed.panel;
 a.equal(intent.seal,lock);a.equal(intent.hash,plan.sha256);a.equal(intent.forecast,manifest.files['ae-expected.json']);
 a.equal(intent.beg.frame,61);a.equal(intent.beg.comp,2);a(!intent.beg.beat&&!intent.beg.cue&&!intent.beg.offset&&!intent.beg.saved.auto&&intent.beg.saved.frames===12);
 a.equal(h.pick,'nearest');a.equal(h.source,'mix');a.equal(h.cue.locked,null);a.equal(h.frame,120);a.equal(h.comp,created.id);a.equal(h.cue.windowStart,0);a.equal(h.cue.windowEnd,239);
 a(!sessions.has(h.project));sessions.add(h.project);
 a.deepEqual(baseView.clean,observed.shot);a.deepEqual(after.after.original,intent.base.original);
 a.equal(after.after.live.length,1);a.equal(meta.preset,'flash');a(meta.active&&t.synced&&t.rule==='nearest'&&t.basis==='manual');
 a.equal(t.frames,12);a.equal(t.cut,4);a.equal(t.offsetFrames,offset);a.equal(t.lockedFrame,null);
 for(const k of ['analysis-temp','flash-temp']){
  const w=get(k);a(!w.remaining.length&&!w.warnings.length);
  for(const n of w.seen){a(!seenDirs.has(n));seenDirs.add(n);}
  for(const [,v]of w.headers)a.equal(v.rate,m.rate);
 }
 const selection=h.cue.candidate,target=selection+offset,sourceSec=t.sample/m.rate;
 a.equal(selection,t.candidateFrame);a.equal(Math.round(sourceSec*30),selection);
 a.equal(Math.round(t.peak*30),target);a.equal(meta.peakFrame,target);
 a(Math.abs(sourceSec-t.sampleTime)<1e-9);a.equal(t.sample,m.sample);a.equal(m.rate,48000);
 a(Math.abs(t.quantizationMs-1000*(selection/30-sourceSec))<1e-5);
 a.equal(h.cue.target,selection);
 a.equal(get('flash-intent').poised.cue.target,target);
 if(offset!==0){a.equal(get('offset-ack').offset,offset);a.equal(get('offset-ack').cue.target,target);}
 a.equal(reset.comp,2);a.equal(reset.frame,61);a(!reset.beat&&!reset.cue&&!reset.offset);
 const back=load(p.join(history,'branch-'+label+'-restored.json'));
 a.equal(back.sha,intent.original);a.equal(back.after.active,2);a.equal(back.after.items,85);a(!back.after.dirty);a.equal(back.after.layerCount,47);
 for(const v of baseView.clean.source){
   const z=after.after.source.find(x=>x.id===v.id);a.deepEqual(z,v);
 }
 const frames=[];
 for(let j=target-2;j<=target+2;j++){
   let pair={frame:j};for(const stage of ['before','after']){
    const n=stage+'-'+j,it=get(n+'-intent'),ack=get(n+'-ack');
    a.equal(it.scene,created.id);a.equal(ack.result.id,created.id);a.equal(it.frame,j);a.equal(ack.result.frame,j);a.equal(ack.metric.frame,j);
    const code=n+'.png';a.equal(ack.metric.file,code);pair[stage]=image(at(code),ack.metric);
   }
   if(raw.has(j))a.equal(raw.get(j),pair.before.sha);else raw.set(j,pair.before.sha);
   pair.lift=pair.after.luma-pair.before.luma;frames.push(pair);
 }
 const sorted=frames.slice().sort((x,y)=>y.lift-x.lift);
 const cand=h.picker.options.filter(([v])=>/^\d+$/.test(v)).map(([v,s])=>({sample:+v,frame:Math.round(+v/m.rate*30),label:s}));
 const weak=key==='C06'&&offset===0;
 if(weak){const open=get('hints-shown'),closed=get('hints-hidden');a.deepEqual(open.cue,closed.cue);a.deepEqual(open.cue,h.cue);a(!h.stamp.includes('同帧有弱拍')&&open.stamp.includes('同帧有弱拍')&&!closed.stamp.includes('同帧有弱拍'));}
 if(!offset)mixRefs.set(key,t.sample);else a.equal(mixRefs.get(key),t.sample);
 const visual=sorted[0].frame;a.equal(visual,m.visual);a.equal(sorted[0].lift>sorted[1].lift,true);
 ledger.push({key,label,offset,expert,sourceHz:expected.sampleRate,sourceSample:plan.decision.code,sourceChoice:plan.decision.frame,rate:m.rate,sample:t.sample,
  observedSeconds:sourceSec,sampleDiffMs:1000*(sourceSec-expert.seconds),quantizationMs:t.quantizationMs,selection,
  frameError:selection-expert.frame,target,visual,visualError:visual-target,alpha:frames.reduce((n,r)=>n+r.after.alpha+r.before.alpha,0),
  peakMargin:sorted[0].lift-sorted[1].lift,confidence:t.confidence,candidates:cand,available:cand.some(u=>u.frame===expert.frame),stamp:h.stamp,frames,weakHint:weak,
  time:get('analysis-temp').headers,hash:hash(at('measurement.json')),sourceHash:intent.script});
}
for(let i=1;i<=24;i++){
 const reset=p.join(folder,'mu'+String(i).padStart(2,'0'),'reset-receipt.json');
 if(op==='check'&&!fs.existsSync(reset))break;
 check(i);
}
const defaults=ledger.filter(r=>!r.offset);
const total={version,seal:lock,shots:ledger.length,pictures:allPNG.size,independent:raw.size,windows:seenDirs.size,headers:ledger.filter(x=>x.time.length).length,
 rate:[...new Set(ledger.map(r=>r.rate))],sameAsInput:defaults.filter(r=>r.sourceChoice===r.selection).length,
 expert:defaults.filter(r=>r.frameError===0).length,possible:defaults.filter(r=>r.available).length,aligned:ledger.filter(r=>!r.visualError).length,
 alpha:ledger.reduce((v,r)=>v+r.alpha,0),minMargin:Math.min(...ledger.map(r=>r.peakMargin))};
console.log(total);
if(op!=='check')a.equal(ledger.length,24);
if(op!=='check'){
 const waveforms={};
 for(const plan of expected.clips){
  const pcm=canonical(p.join(base,plan.clip),plan.sha256),n=1888,t=(pcm.length-44)/4;const bands=[];
  for(let i=0;i<n;i++){
   let top=0;for(let k=Math.floor(i*t/n);k<Math.floor((i+1)*t/n);k++)for(let j=0;j<2;j++)top=Math.max(top,Math.abs(pcm.readInt16LE(44+4*k+j*2)));
   bands.push(Math.round(top*255/32768));
  }
  waveforms[plan.tag]=bands;
 }
 const md=[
 '# 实测鼓点与闪白峰值 · '+version,'',
 'AE 2027 Windows x64，在 8 个独立录音片段各测 −1、0、+1 帧。每次创建新的 640×360 运动镜头。A、B 切口和指针均在第 120 帧，30 fps，合成起点为零。混音中只有一条未变速的鼓乐，按最近可靠拍，手动时长 12 帧。各档在目标前后 2 帧逐张比较原图和闪白图亮度。','',
 '每次从录音 12 至 20 秒的原始 44.1 kHz 双声道 PCM 开始。实机读到 '+total.headers+' 个 48 kHz 导出头。源音频、预测清单及 9 个音频引擎文件按 SHA-256 核对。预测先封存，实拍脚本不读标注。此处考察新录音上的最近起音与专家节拍，两者含义不同，不能仅凭起音接近指针认定听感正确。','',
 '默认与先前独立预测同帧 '+total.sameAsInput+'/8。默认与指针最近的专家拍同帧 '+total.expert+'/8。候选列表中含专家帧 '+total.possible+'/8。所选目标和实拍峰值同帧 '+total.aligned+'/24，次高帧至少低 '+total.minMargin.toFixed(3)+' 级。共独立核对 '+total.pictures+' 张 PNG，非满 Alpha 像素 '+total.alpha+'。仅比较本批运动夹具，不代表任意镜头。','',
 '|片段|专家 ms / 帧|AE 样本 / ms|采样减专家 ms|量化 ms|选择 / 偏差帧|可选同帧|−1、0、+1 实拍峰值|',
 '|---|---:|---:|---:|---:|---:|---|---|',
 ...defaults.map(x=>'|'+[x.key,(1000*x.expert.seconds).toFixed(3)+' / '+x.expert.frame,x.sample+' / '+(1000*x.observedSeconds).toFixed(3),x.sampleDiffMs.toFixed(3),x.quantizationMs.toFixed(3),x.selection+' / '+x.frameError,x.available?'有':'无',ledger.filter(r=>r.key===x.key).sort((a,b)=>a.offset-b.offset).map(r=>r.visual).join('、')].join('|')+'|'),'',
 'C06 仅打开提示时出现「指针同帧有弱拍」，展开再收起仍选 F117。C04 的实机起音晚于专家拍不到 10 ms，分处不同帧。没有替换录音、按答案改选、丢弃偏离样本或在此批数据调参。试听仍待人工判断。','',
 '录音由 Martín Rocamora、Luis Jure 提供，来自 [Uruguayan candombe drumming – beat and downbeat tracking data set](https://doi.org/10.60895/redata/AY9CGZ)，V1，许可 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。此处仅取指定八秒、解码并本地核验，未放入插件 ZIP。','',
 '[实拍与试听](index.html) · [封存时间及方案](../blind-03b9e0b5/AE-plan.md) · [逐帧数据](measurements.json) · [录音和全段得分](../blind-03b9e0b5/README.md)',''
 ].join('\n');
 const result={total,ledger,order,program:hash(__filename)};
 const page=read(p.join(__dirname,'audio-blind-view.html')).toString().replace('/*SCORE*/null',()=>JSON.stringify({...result,waveforms}).replace(/</g,'\\u003c'));
 const files={'README.md':md,'measurements.json':JSON.stringify(result,null,1),'index.html':page};
 files['SHA256.txt']=Object.entries(files).map(([n,v])=>sha(v)+'  '+n).join('\n')+'\n';
 if(op==='publish')fs.mkdirSync(out);
 for(const [n,v]of Object.entries(files)){
  const f=p.join(out,n);if(op==='publish')fs.writeFileSync(f,v,{flag:'wx'});
  a.equal(hash(f),sha(v),n);
 }
 console.log(op,out,hash(p.join(out,'SHA256.txt')));
}
