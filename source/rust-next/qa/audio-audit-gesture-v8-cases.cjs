'use strict';
// Only original synthesized controls. No access to projects, media from users,
// CEP, a listening device or microphones. Output is confined to this audit.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),cp=require('node:child_process');
const {sha,digest,clip}=require('./audio-audit-predict.cjs'),{guard}=require('./audio-audit-plan.cjs'),{wave}=require('../audio-core/qa/common.cjs');
const base=path.resolve(__dirname,'../Dove'),A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),H=require('../Dove/js/audio-hints');
const prior=require('./audio-audit-gesture-cases.cjs');
const {folder,checked}=prior;
const sr=48000,label='Gesture-v8';
const oldUI='7be88ed5744efc3b02af07c069ee71aa0704c8b2eded9522a6a32f5d23ccefc4';
const newUI='b52ecceddb5265822103fa15348d90d068a91834eea0323ac4aaea6e9cfc74bb';
const oldPlan='3a7e2987eb9b081ed8b95aa9211bda709928e58447aacaf41643bb573b1a4460';
const locks={
 origin:prior.locks.weak,
 grid:'f6b07d772bfc52c07b3b9473311e30b103a5e1435df6ee983d4b6f3f42d1f6ad',
 exact:prior.locks.exact
};
function space(dir,mk=false){
 const d=prior.space(dir);return {...d,out:folder(path.join(d.out,'v8'),mk),old:d.out};
}
function build(key,dir){
 assert(Object.hasOwn(locks,key));const d=prior.space(dir),k=key==='exact'?'exact':'weak';
 const src=fs.readFileSync(checked(d.out,'Gesture-v7-'+k+'.wav',prior.locks[k]));
 if(key!=='grid')return src;
 // Deliberate positive UI control. Move the attenuated event four samples
 // before the half frame, with an integer queue and sample origin.
 // This synthetic change is excluded from all accuracy benchmarks.
 const body=Buffer.from(src),shift=232,center=228228-shift;
 src.copy(body,44,44+4*shift);body.fill(0,body.length-4*shift);
 for(let i=44;i<body.length;i+=2){
  const t=(i-44)/4-center;
  if(t>=-400&&t<3200)body.writeInt16LE(Math.round(body.readInt16LE(i)*(1+(.88-1)*Math.max(0,Math.min(1,(t+400)/400,(3200-t)/800)))),i);
 }
 assert.equal(sha(body),locks.grid);return body;
}
function fixed(p,buf,mode){
 if(mode==='prepare'&&!fs.existsSync(p))fs.writeFileSync(p,buf,{flag:'wx'});
 guard(p);assert.equal(digest(p),sha(buf),'existing record differs');
}
function capture(file,source,origin,focus){
 const fd=fs.openSync(file,'r');let clip;
 try{clip=A.excerpt(fd,fs.fstatSync(fd).size,origin,focus);}finally{fs.closeSync(fd);}
 const pcm=clip.decode(),start=Math.round(sr*clip.timeOrigin),frames=pcm.frameCount;
 assert.equal(pcm.sampleRate,sr);assert.equal(frames,120000);assert.equal(pcm.channels.length,2);
 const bytes=Buffer.alloc(4*frames);
 for(let i=0;i<frames;i++)for(let c=0;c<2;c++)bytes.writeInt16LE(Math.round(32768*pcm.channels[c][i]),4*i+2*c);
 assert(bytes.equals(source.subarray(44+start*4,44+(start+frames)*4)));
 function span(at){
  const local=at-start,n=Math.min(20160,frames-local);assert(local>=0&&n===20160);
  const b=bytes.subarray(local*4,(local+n)*4);
  let sum=0,peak=0;
  for(let i=0;i<b.length;i+=2){const v=b.readInt16LE(i);sum+=v*v;peak=Math.max(peak,Math.abs(v));}
  return {at,local,length:n,peak,rms:Math.sqrt(sum/(b.length/2))/32768,sha256:sha(b)};
 }
 return {start,frames,sha256:sha(bytes),span};
}
function ordinaryWorker(file,timeOrigin,frameDuration,read){
 const js=path.join(base,'js/audio-worker.js'),wasm=path.join(base,'wasm/audio.wasm');
 const id='00000000000000000000000000000702';
 const request={id,file,timeOrigin,frameDuration};
 const text=cp.execFileSync(process.execPath,['--max-old-space-size=64','--v8-pool-size=1',js,wasm,'once'],
  {windowsHide:true,encoding:'utf8',input:JSON.stringify(request)+'\n',timeout:20000,maxBuffer:1024*1024});
 const lines=text.trim().split(/\r?\n/).map(t=>JSON.parse(t));
 assert(lines.every(v=>v.id===id));assert.equal(lines.filter(v=>v.type==='result').length,1);
 const a=lines.at(-1);assert.equal(a.type,'result');assert.deepEqual(a.features,read);
 return sha(Buffer.from(JSON.stringify(a.features)));
}
function checkedProduct(root,dir,mode='either'){
 assert.equal(digest(require.resolve('./audio-audit-gesture-cases.cjs')),'c5450f5355b1150e099436d3d387f8c7299be1a367f963963b21be6a338053b1');
 const original=JSON.parse(fs.readFileSync(checked(dir,'gesture/plan.json',oldPlan),'utf8'));
 const current={...original.programs},rel='js/audio-ui.js',file=checked(root,rel),now=digest(file);
 assert.equal(current[rel],oldUI);
 if(now!==oldUI){
  assert.equal(now,newUI);const js=fs.readFileSync(file,'utf8');
  const newer=["  function sign(ms) {","    var text=ms.toFixed(2);","    if (text==='-0.00' || text==='0.00') return '0.00';","    return (ms>0 ? '+' : '')+text;","  }"].join('\n');
  const older="  function sign(ms) { return (ms>0 ? '+' : '')+ms.toFixed(2); }";
  assert.equal(js.split(newer).length,2);assert.equal(sha(Buffer.from(js.replace(newer,older).replace(/\n/g,'\r\n'))),oldUI);
  current[rel]=newUI;
 }
 if(mode==='new')assert.equal(now,newUI);else assert.equal(mode,'either');
 assert.equal(Object.keys(current).length,10);
 for(const [k,v] of Object.entries(current))checked(root,k,v);
 return current;
}
async function specimen(key,d,mode){
 const body=build(key,d.root),weak=key!=='exact',fractional=key==='origin',pointer=weak?142:153,num=fractional?2997:30,den=fractional?100:1;
 const fd=fractional ? .03336670003337 : 1/30,total=fractional?299:300;
 const first=pointer-Math.floor(4/fd+1e-9),end=pointer+Math.floor(4/fd+1e-9),start=T.firstSample(first*fd,sr),stop=T.firstSample(end*fd,sr);
 let peak=0;for(let i=44;i<body.length;i+=2)peak=Math.max(peak,Math.abs(body.readInt16LE(i)));
 assert(peak<=1800);
 const name=label+'-'+key+'.wav',wav=path.join(d.out,name);fixed(wav,body,mode);
 const slice=clip(body,A.header(body,true),start,stop),file=path.join(d.out,label+'-'+key+'-crop.wav');
 fixed(file,slice,mode);
 const context={frameDuration:fd,cut:pointer*fd,pointer:pointer*fd,trimmedStart:true,trimmedEnd:true,firstFrame:0,lastFrame:total};
 const info={frameCount:total,windowStart:first*fd,windowEnd:end*fd,context};
 const raw=A.analyze(slice,{timeOrigin:first*fd,frameDuration:fd}),worker=ordinaryWorker(file,first*fd,fd,raw);
 const f=T.forWindow(T.alignMix(raw,info),context,info);
 const selected=weak?142:155,source=fractional?228228:weak?227996:248000;
 const measured=f.candidates.find(b=>b.sample+start===source);assert(measured);
 assert.equal(measured.frame,selected);assert.equal(measured.nearBoundary,key!=='exact');
 const def=A.plan(context,f.candidates,{lengthMode:'manual',frames:12,offsetFrames:0,rule:'nearest'});
 assert.equal(def.candidateFrame,weak?139:155);
 const hints=await H.inspect(f,{nearest:true,frame:pointer,frameDuration:fd,selected:def.sample});
 assert.equal(hints.weak.includes(measured.sample),weak);
 const near=f.candidates.concat(f.details).filter(x=>Math.abs(x.time-context.cut)<=.55+1e-9).sort((a,b)=>a.time-b.time);
 const excerpt=capture(file,body,f.timeOrigin,pointer*fd),{span,...clipInfo}=excerpt;
 const options=near.map(b=>({sample:b.sample,source:b.sample+start,frame:b.frame,confidence:b.confidence,kind:b.kind,
  pulse:hints.pulse.includes(b.sample),weak:hints.weak.includes(b.sample),nearBoundary:b.nearBoundary,preview:span(b.sample+start-2880)}));
 const targets=[-1,0,1].map(offset=>{
  const o={lengthMode:'manual',frames:12,offsetFrames:offset,lockedSample:measured.sample,rule:'nearest'};
  const t=A.plan(context,T.eligible(f,o),o);assert.equal(t.sample,measured.sample);assert.equal(t.lockedFrame,selected);
  const target=selected+offset;assert.equal(Math.round(t.peak/fd),target);
  return {offset,target,starts:[-1,0,1].map(delta=>({frame:target+delta,...span(Math.round((target+delta)*fd*sr))}))};
 });
 return {key,wav:name,sha256:sha(body),bytes:body.length,slice:sha(slice),worker,peak,dbFS:20*Math.log10(peak/32768),
  spec:{num,den,fd,pointer,total,first,end,source,selected,measured:measured.sample,quantizationMs:measured.quantizationMs,
   sampleOrigin:start,automatic:def.candidateFrame,alternate:weak?139:159,choices:options,targets,clip:clipInfo}};
}
async function assess(dir,mode){
 const d=space(dir,mode==='prepare'),programs=checkedProduct(base,d.verify,'new');
 const cases={};for(const key of ['grid','origin','exact'])cases[key]=await specimen(key,d,mode);
 const priorPlan=JSON.parse(fs.readFileSync(checked(d.old,'plan.json',oldPlan),'utf8'));
 for(const [k,t]of [['origin','weak'],['exact','exact']])assert.deepEqual(cases[k].spec,priorPlan.cases[t].spec);
 assert.equal(cases.grid.spec.measured,192796);assert.equal(cases.grid.spec.sampleOrigin,35200);
 const report={scope:'Gesture-v8. Purpose-built low-level UI controls. Offline synthetic blocks only. No playback or acoustic capture.',programs,script:digest(__filename),node:process.version,cases};
 const bytes=Buffer.from(JSON.stringify(report,null,2)+'\n');fixed(path.join(d.out,'plan.json'),bytes,mode);
 console.log(sha(bytes),Object.values(cases).map(c=>[c.key,c.dbFS,c.spec.pointer,c.spec.automatic,c.spec.selected,c.spec.quantizationMs]));
}
module.exports={locks,space,checked,checkedProduct,folder,build,specimen,oldPlan};
if(require.main===module){
 const [dir,mode='check',extra]=process.argv.slice(2);
 assert(['prepare','check'].includes(mode)&&!extra);os.setPriority(0,10);
 assess(dir,mode).catch(e=>{console.error(e);process.exitCode=1;});
}