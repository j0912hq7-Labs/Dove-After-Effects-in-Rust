'use strict';
// Only original synthesized controls. No access to projects, media from users,
// CEP, a listening device or microphones. Output is confined to this audit.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),cp=require('node:child_process');
const {sha,digest,clip}=require('./audio-audit-predict.cjs'),{guard}=require('./audio-audit-plan.cjs'),{wave}=require('../audio-core/qa/common.cjs');
const base=path.resolve(__dirname,'../Dove'),A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),H=require('../Dove/js/audio-hints');
const sr=48000,rootName='verify-3cba135b',label='Gesture-v7';
const locks={
 exact:'05eb84c8b313d1e78e1167947d51fd2331d4b2ec41680334ea0172669be2395d',
 half:'f06669102c2db8d4397f3ef2de7b9314cbd0ceb2fb48e960c5d55f5f3f80bf55',
 weak:'f5c01a7e7ec9155cfc56e5cfdb29de6beccc0105e0e3c2c7e01799f6ec2b2813'
};
function folder(p,mk=false){
 if(mk&&!fs.existsSync(p))fs.mkdirSync(p);
 const s=fs.lstatSync(p);assert(s.isDirectory()&&!s.isSymbolicLink()&&fs.realpathSync(p)===p);return p;
}
function space(dir,mk=false){
 const root=folder(path.resolve(dir));assert.equal(path.basename(root),'audio-audit');
 const verify=folder(path.join(root,rootName));
 return {root,verify,out:folder(path.join(verify,'gesture'),mk)};
}
function checked(root,rel,expected){
 const file=path.join(root,rel);guard(file);if(expected)assert.equal(digest(file),expected,'different '+rel);
 return file;
}
function build(key,dir){
 assert(Object.hasOwn(locks,key));
 const body=wave(sr,10,[]);
 if(key==='weak'){
  const source=path.resolve(dir,'../../20261218-rewrite/rust/night-cases/double-7.wav');
  guard(source);const original=fs.readFileSync(source);
  assert.equal(sha(original),'3e23cdff010930f081a073adfc5a048ef6b20694d2a7cbc1eda50a6d4eedbc14');
  // Deliberate weak positive control, not the original composition or an evaluation.
  for(let p=44;p<body.length;p+=2){
   const t=(p-44)/4-228228,gain=1+.2*Math.max(0,Math.min(1,(t+400)/400,(3200-t)/800));
   body.writeInt16LE(Math.round(original.readInt16LE(p)/18*gain),p);
  }
 }else{
  for(const [at,hz,level] of [[key==='half'?247200:248000,515,1800],[254400,870,1200]]){
   for(let k=0;k<6000;k++){
    const n=Math.round(level*Math.exp(-48*k/sr)*Math.cos(2*Math.PI*hz*k/sr));
    for(const ch of [0,2])body.writeInt16LE(n,44+4*(at+k)+ch);
   }
  }
 }
 assert.equal(sha(body),locks[key],'fixture bytes changed');
 return body;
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
function checkedProduct(root,dir){
 const map=JSON.parse(fs.readFileSync(checked(dir,'hint-fix/v1.json','f50a56b6e0e58f72c146a5d6bd6f4a1d55b34fc152c31b72e7a9882c03e59048')));
 const approved=Object.fromEntries(Object.entries(map).map(([k,v])=>['js/'+k,v[1]]));
 Object.assign(approved,{'jsx/audio.jsx':'bc6b4ddcc7a4370476bf0df9adf9b3b81243b99806f705d3978f37990a770f76',
  'js/audio-analysis.js':'60038afbb7ff79ea94a4da69d1d760a27fde343498000e91b34cad2f26d4d221',
  'wasm/audio.wasm':'bfef953f12b32998f081ac91c51b333f0d67227b7a0293ab209b4f2daaf5de59',
  'wasm/audio-hints.wasm':'1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a'});
 for(const [k,v] of Object.entries(approved))checked(root,k,v);
 return approved;
}
async function specimen(key,d,mode){
 const body=build(key,d.root),weak=key==='weak',pointer=weak?142:153,num=weak?2997:30,den=weak?100:1;
 const fd=weak ? .03336670003337 : 1/30,total=weak?299:300;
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
 const selected=weak?142:155,source=weak?228228:key==='half'?247200:248000;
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
 const d=space(dir,mode==='prepare'),programs=checkedProduct(base,d.verify);
 const cases={};for(const key of ['half','exact','weak'])cases[key]=await specimen(key,d,mode);
 const report={scope:'Gesture-v7. Purpose-built low-level UI controls. Offline synthetic blocks only. No playback or acoustic capture.',programs,script:digest(__filename),node:process.version,cases};
 const bytes=Buffer.from(JSON.stringify(report,null,2)+'\n');fixed(path.join(d.out,'plan.json'),bytes,mode);
 console.log(sha(bytes),Object.values(cases).map(c=>[c.key,c.dbFS,c.spec.pointer,c.spec.automatic,c.spec.selected,c.spec.quantizationMs]));
}
module.exports={locks,space,checked,checkedProduct,folder,build,specimen};
if(require.main===module){
 const [dir,mode='check',extra]=process.argv.slice(2);
 assert(['prepare','check'].includes(mode)&&!extra);os.setPriority(0,10);
 assess(dir,mode).catch(e=>{console.error(e);process.exitCode=1;});
}