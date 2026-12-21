'use strict';
// Offline field kit. The only executable inputs are the pinned kit and the verified installed plugin.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const zlib=require('node:zlib'),cp=require('node:child_process'),readline=require('node:readline/promises');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const serial=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const RUN=/^\d{14}-[a-f0-9]{12}$/, SHA=/^[0-9a-f]{64}$/;
const FRAMES=[48,58,59,60,61,62,72], STEPS=['01-Panel','02-Before','03-After'];
const verdicts=['untested','pass','fail','blocked'];
const questions=[
 ['panel','面板标题为德芙 Dove Rust，设置中复制诊断成功，工具显示的内容号一致'],
 ['normal','普通模式闪白在 60 帧可见，连续播放无黑帧、重复影像或错误遮挡'],
 ['control','手动 12 帧，改变强度能看到变化，并可恢复'],
 ['history','撤销和重做符合预期，原两侧预合成未被破坏'],
 ['reopen','测试工程另存、重开后转场仍可调，重新播放没有丢失'],
 ['smooth','在另一个获准的非私密实拍测试中对比过普通和丝滑的动态主体表现（只看色块请回车）'],
 ['isolation','原版面板和本版名称可分辨，操作本版不改变原版'],
 ['hostArch','已在任务管理器或活动监视器确认 AE 自身为本机原生架构']
];

const lifecycle=[
 ['fresh','在无 Rust 版的独立用户账户从同批正式 ZIP 成功首次安装'],
 ['repeat','同一内容再次安装后，状态仍为同一版本且未出现重复面板'],
 ['upgrade','从上一受管 Rust 版本升级，原版保留，状态显示可回退'],
 ['disable','停用后状态与重启 AE 的显示一致'],
 ['restore','恢复后面板重新出现并能打开'],
 ['rollback','实际回退到上一受管版本，核对内容号后又恢复了本轮版本']
];
function requireThat(v,code='INVALID'){if(!v){const e=new Error(code);e.field=code;throw e;}}
function safeErr(e){return (e&&e.field&&/^[A-Z_]{2,35}$/.test(e.field))?e.field:
 (e&&/^(EACCES|EEXIST|ENOENT|EPERM|EBUSY|ENOSPC|EIO|EROFS)$/.test(e.code)?e.code:'CHECK_FAILED');}
function same(a,b){
 const norm=s=>process.platform==='win32'?path.resolve(s).toLowerCase():path.resolve(s);
 return norm(a)===norm(b);
}
function directory(p){
 requireThat(path.isAbsolute(p),'PATH');
 let d=p;
 for(;;){
  const s=fs.lstatSync(d);
  requireThat(s.isDirectory()&&!s.isSymbolicLink(),'LINK');
  const up=path.dirname(d);if(up===d)break;d=up;
 }
 requireThat(same(fs.realpathSync.native(p),p),'LINK');return p;
}
function local(base,rel){
 requireThat(typeof rel==='string'&&rel.length>0&&rel.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[\\:\x00-\x1f]/.test(x)),'PATH');
 const p=path.join(base,rel);
 requireThat(path.relative(base,p).split(path.sep).join('/')===rel,'PATH');
 return p;
}
function exists(p){try{fs.lstatSync(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
function child(p,leaf,reuse=false){
 const f=local(directory(p),leaf);
 if(!reuse||!exists(f))fs.mkdirSync(f,{mode:0o700});return directory(f);
}
function save(p,leaf,b){const f=local(directory(p),leaf);fs.writeFileSync(f,b,{flag:'wx',mode:0o600});return f;}
function regular(p,limit){
 const s=fs.lstatSync(p);
 requireThat(s.isFile()&&s.nlink===1&&!s.isSymbolicLink()&&s.size>0&&s.size<=limit,'FILE');return s;
}
// Windows Node 22 can omit the volume serial in lstat while both open
// handles return it. Never round a Windows file index through a Number.
const bigStats={bigint:true};
function fileStats(p,limit){
 const s=fs.lstatSync(p,bigStats);
 requireThat(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.size>0n&&s.size<=BigInt(limit),'FILE');
 return s;
}
function sameFile(s,t,fromWindowsPath=false){
 const volume=s.dev===t.dev||(fromWindowsPath&&s.dev===0n&&t.dev!==0n);
 return volume&&s.ino===t.ino&&s.size===t.size&&s.nlink===1n&&t.nlink===1n&&
  s.birthtimeNs===t.birthtimeNs&&s.mtimeNs===t.mtimeNs&&s.ctimeNs===t.ctimeNs;
}
function read(p,limit=2*1024*1024,digest=false){
 directory(path.dirname(p));
 const s=fileStats(p,limit),size=Number(s.size),flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0);
 const fd=fs.openSync(p,flags);
 try{
  const first=fs.fstatSync(fd,bigStats);
  requireThat(first.isFile()&&sameFile(s,first,process.platform==='win32'),'FILE_CHANGED');
  const h=digest?crypto.createHash('sha256'):null,b=Buffer.allocUnsafe(digest?512*1024:size);
  let i=0;
  while(i<size){
   const n=fs.readSync(fd,b,digest?0:i,Math.min(b.length,size-i),i);requireThat(n>0,'SHORT_READ');
   if(h)h.update(b.subarray(0,n));i+=n;
  }
  requireThat(sameFile(first,fs.fstatSync(fd,bigStats))&&sameFile(s,fileStats(p,limit)),'FILE_CHANGED');
  directory(path.dirname(p));
  const again=fs.openSync(p,flags);
  try{
   requireThat(sameFile(first,fs.fstatSync(again,bigStats))&&sameFile(s,fileStats(p,limit)),'FILE_CHANGED');
  }finally{fs.closeSync(again);}
  return h?h.digest('hex'):b;
 }finally{fs.closeSync(fd);}
}
function inventory(root,payload){
 const pending=new Set(Object.keys(payload)),dirs=new Set();
 for(const rel of pending){
  local(root,rel);requireThat(SHA.test(payload[rel]),'TABLE');
  const a=rel.split('/');while(a.length>1){a.pop();dirs.add(a.join('/'));}
 }
 function scan(dir,prefix){
  directory(dir);
  for(const leaf of fs.readdirSync(dir)){
   const rel=prefix+leaf,f=local(root,rel);
   if(dirs.has(rel)){scan(f,rel+'/');continue;}
   requireThat(pending.delete(rel),'EXTRA');
   requireThat(read(f,1024*1024*1024,true)===payload[rel],'MISMATCH');
  }
 }
 scan(root,'');requireThat(!pending.size,'MISSING');return Object.keys(payload).length;
}
function binding(expected){
 directory(__dirname);const bytes=read(path.join(__dirname,'binding.json'));
 requireThat(hash(bytes)===expected,'TABLE');const m=JSON.parse(bytes);
 requireThat(m.schema==='dove-field-kit-1'&&m.identity.bundleId==='com.local.dove.rust'&&
  m.identity.version==='3.4.0'&&/^[0-9a-f]{8}$/.test(m.identity.content)&&SHA.test(m.releaseSHA256),'TABLE');
 for(const [k,v] of Object.entries(m.files))requireThat(hash(read(local(__dirname,k)))===v,'KIT_CHANGED');
 return m;
}
function darwinProbe(key){
 try{const v=cp.execFileSync('/usr/sbin/sysctl',['-n',key],{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']}).trim();
  return /^(0|1)$/.test(v)?v:'unknown';}catch{return 'unknown';}
}
function platform(m,args){
 const mac=process.platform==='darwin';
 requireThat(m.platform===(mac?'mac':'win')&&(mac||process.platform==='win32'),'PLATFORM');
 const home=mac?path.join(os.homedir(),'Library','Application Support'):process.env.APPDATA;
 requireThat(home&&path.isAbsolute(home),'APPDATA');
 const root=path.join(home,'Adobe','CEP','extensions','DoveRust');
 const arch=process.arch, machine=os.machine();
 requireThat(m.nodeFiles[arch]&&same(process.execPath,local(root,m.nodeFiles[arch]))&&process.version===m.nodeVersion,'WRONG_NODE');
 requireThat(read(process.execPath,256*1024*1024,true)===m.payload[m.nodeFiles[arch]],'WRONG_NODE');
 const p={node:process.version,arch,machine,os:os.release(),launcher:mac?args[0]:'cmd',translated:mac?args[1]:'n/a'};
 if(mac){
  requireThat(/^(arm64|x86_64)$/.test(p.launcher)&&['0','1','unknown'].includes(p.translated),'PLATFORM');
  p.arm=darwinProbe('hw.optional.arm64');p.nodeTranslated=darwinProbe('sysctl.proc_translated');
  p.system=cp.execFileSync('/usr/bin/sw_vers',['-productVersion'],{encoding:'utf8',timeout:5000}).trim();
  requireThat(/^\d+(\.\d+){0,3}$/.test(p.system),'PLATFORM');
  const arm=p.arm==='1'||p.translated==='1'||p.launcher==='arm64'||machine==='arm64'||args[2]==='1';
  requireThat(arch===(arm?'arm64':'x64')&&p.nodeTranslated!=='1'&&machine===(arm?'arm64':'x86_64'),'EMULATION');
 }else requireThat(machine==='x86_64'&&arch==='x64'&&!['PROCESSOR_ARCHITECTURE','PROCESSOR_ARCHITEW6432'].some(k=>/ARM/i.test(process.env[k]||'')),'EMULATION');
 return {root,p};
}

// Decode only bounded, non-interlaced PNG. Drop all ancillary chunks from copies returned for review.
function picture(raw,kind){
 const native=kind==='native',w=native?640:600,h=native?360:400;
 requireThat(raw.length<=4*1024*1024&&raw.length>56&&raw.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'PNG');
 const chunks=[raw.subarray(0,8)],parts=[];let i=8,depth,channels,done=false,count=0,seen=false;
 while(i+12<=raw.length){
  const n=raw.readUInt32BE(i),tag=raw.toString('latin1',i+4,i+8),end=i+n+12;
  requireThat(!done&&end<=raw.length&&++count<=4096&&/^[A-Za-z]{4}$/.test(tag)&&
   zlib.crc32(raw.subarray(i+4,end-4))===raw.readUInt32BE(end-4),'PNG_CRC');
  if(tag==='IHDR'){
   requireThat(i===8&&n===13&&raw.readUInt32BE(i+8)===w&&raw.readUInt32BE(i+12)===h&&
    raw[i+18]===0&&raw[i+19]===0&&raw[i+20]===0,'PNG_DIMENSIONS');
   depth=raw[i+16];channels=({0:1,2:3,4:2,6:4})[raw[i+17]];
   requireThat(channels&&[8,16].includes(depth)&&(native?channels>=3:depth===(kind==='mask'?8:16)),'PNG_DEPTH');
   seen=true;
  }else if(tag==='IDAT')parts.push(raw.subarray(i+8,end-4));
  else if(tag==='IEND'){requireThat(n===0,'PNG');done=true;}
  else requireThat(/^[a-z]/.test(tag)||tag==='PLTE','PNG');
  requireThat(seen,'PNG');
  if(['IHDR','IDAT','IEND'].includes(tag))chunks.push(raw.subarray(i,end));
  i=end;
 }
 requireThat(done&&parts.length&&i===raw.length,'PNG_INCOMPLETE');
 const size=depth/8,bpp=channels*size,stride=1+w*bpp,rowCount=h*stride;
 const data=zlib.inflateSync(Buffer.concat(parts),{maxOutputLength:rowCount});
 requireThat(data.length===rowCount,'PNG_SIZE');
 const bins=new Set();let min=1,max=0,sum=0,sum2=0,above=0,opaque=true;
 const v=k=>size===1?data[k]/255:data.readUInt16BE(k)/65535;
 for(let y=0;y<h;y++){
  const o=y*stride,filter=data[o];requireThat(filter<5,'PNG_FILTER');
  for(let x=1;x<stride;x++){
   const j=o+x,a=x>bpp?data[j-bpp]:0,b=y?data[j-stride]:0,c=(x>bpp&&y)?data[j-bpp-stride]:0;
   const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
   const delta=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):
    pa<=pb&&pa<=pc?a:pb<=pc?b:c;
   data[j]+=delta;
  }
  for(let j=o+1;j<o+stride;j+=bpp){
   const l=channels<=2?v(j):.2126*v(j)+.7152*v(j+size)+.0722*v(j+2*size);
   if(channels%2===0&&v(j+bpp-size)<.999)opaque=false;
   min=Math.min(min,l);max=Math.max(max,l);sum+=l;sum2+=l*l;above+=Number(l>=.5);bins.add(Math.floor(l*255+.5+1e-9));
  }
 }
 const mean=sum/(w*h),coverage=above/(w*h),std=Math.sqrt(Math.max(0,sum2/(w*h)-mean*mean));
 const clean=Buffer.concat(chunks);
 let patch=null;
 if(native){
  const r=v(1),g=v(1+size),b=v(1+2*size);let n=0,sumX=0,sumY=0;
  for(let y=4;y<h;y+=8)for(let x=4;x<w;x+=8){
   const p=y*stride+1+x*bpp;
   if(Math.max(Math.abs(v(p)-r),Math.abs(v(p+size)-g),Math.abs(v(p+2*size)-b))>.1){n++;sumX+=x;sumY+=y;}
  }
  patch=[Math.round(255*r),Math.round(255*g),Math.round(255*b),n,sumX,sumY];
 }
 const ok=native?opaque:kind==='mask'?min<.15&&max>.85&&coverage>=.005&&coverage<=.995:
  max-min>=.1&&std>=.01&&bins.size>=16;
 return {clean,stats:{ok,width:w,height:h,depth,mean,std,min,max,coverage,bins:bins.size,opaque,patch,sha256:hash(clean)}};
}
function audioTest(audio,cut){
 const candidate=cut+2,sample=1600*candidate,sr=48000,len=(candidate+13)*1600,b=Buffer.alloc(44+len*4);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*4,28);
 b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
 const options={frameDuration:1/30,cut:cut/30,firstFrame:0,lastFrame:candidate+12};
 const silence=audio.analyze(b,{frameDuration:1/30});
 requireThat(silence.silent&&!silence.candidates.length,'SILENCE');
 for(let i=0;i<2400;i++){
  const p=Math.round(22000*Math.exp(-i/600)*Math.cos(2*Math.PI*900*i/sr));
  b.writeInt16LE(p,44+4*(i+sample));b.writeInt16LE(-p,46+4*(i+sample));
 }
 const f=audio.analyze(b,{frameDuration:1/30}),peaks=[];
 for(const offsetFrames of [-1,0,1]){
  const t=audio.plan(options,f.candidates,{lengthMode:'manual',frames:12,offsetFrames});
  requireThat(t.synced&&t.sample===sample&&t.candidateFrame===candidate&&t.frames===12&&Math.round(t.peak*30)===candidate+offsetFrames,'AUDIO');
  peaks.push(Math.round(t.peak*30));
 }
 return {proof:{cut,sample,candidate,peaks,silence:true},features:f};
}
async function wasm(root,m){
 const mod=n=>require(path.join(root,'js',n)),core=mod('rust-kernel.cjs').open(),vision=mod('vision-engine.cjs').open();
 const hello=core.call({op:'hello'});vision.reset();
 requireThat(hello.abi===core.abi&&core.sha===m.payload['wasm/engine.wasm']&&vision.sha===m.payload['wasm/vision.wasm'],'WASM');
 const audio=mod('audio-analysis.js'),a=audioTest(audio,37),b=audioTest(audio,153);
 let hints='absent';
 if(m.payload['wasm/audio-hints.wasm']){
  const f=a.features,initial=JSON.stringify(f),q=await mod('audio-hints.js').inspect(f,{frame:37,frameDuration:1/30,nearest:true,selected:a.proof.sample});
  requireThat(Array.isArray(q.pulse)&&Array.isArray(q.weak)&&initial===JSON.stringify(f),'HINTS');
  hints='loaded';
 }
 return {coreABI:hello.abi,audioABI:audio.ABI,hints,vision:true,probes:[a.proof,b.proof]};
}
async function model(root,out,kind,photo,m){
 requireThat(hash(photo)===m.photoSHA256,'PHOTO');
 const runner=require(path.join(root,'js','roto-runner.js')),depth=kind==='depth';
 runner.check({root,depth});
 const dir=child(out,kind),inDir=child(dir,'input'),outDir=child(dir,'output');
 const src=save(inDir,'a_0000.png',photo);
 const job={root,job:{job:'field-'+kind,dir,inDir,outDir,frames:1},fields:false,sides:'a',version:m.identity.version};
 const response=depth?await runner.depth(job):await runner.run(job);
 const meta=JSON.parse(read(path.join(outDir,depth?'depth.json':'seg.json')));
 requireThat(meta&&typeof meta==='object'&&Object.keys(meta).length&&JSON.stringify(meta)===JSON.stringify(depth?response:response.seg),'BACKEND_OUTPUT');
 const plane=path.join(outDir,depth?'depth_0000.png':'amask_0000.png');
 const {stats,clean}=picture(read(plane,4*1024*1024),kind);
 requireThat(read(src,1024*1024,true)===m.photoSHA256,'PHOTO_CHANGED');
 save(out,kind+'.png',clean);
 const backend=typeof meta.backend==='string'?meta.backend.toLowerCase():'';
 const label=/^onnx-(cpu|dml|directml|cuda|gpu|cpu-fallback)$/.test(backend)?backend:
  /core[ -]?ml/.test(backend)?'coreml':/vision/.test(backend)?'vision':'unspecified';
 return {backend:label,image:stats};
}


function securityFacts(records){
 requireThat(records&&Object.keys(records).sort().join(',')==='arm64,helper,x64','SIGNATURE');
 const files={};let ok=true;
 for(const name of ['arm64','x64','helper']){
  const row=records[name],v={mode:row.mode};
  requireThat(/^[0-7]{1,4}$/.test(row.mode),'SIGNATURE');
  for(const k of ['executable','verified','described','adhoc','quarantined']){
   requireThat(typeof row[k]==='boolean'||(k==='quarantined'&&row[k]===null),'SIGNATURE');v[k]=row[k];
  }
  if(v.mode!=='755'||!v.executable||!v.verified||!v.described||v.quarantined===null||(v.adhoc&&v.quarantined))ok=false;
  files[name]=v;
 }
 return {ok,files};
}
function macSecurity(root,m){
 const files={};
 for(const [key,rel] of Object.entries({...m.nodeFiles,helper:'bin/mac/PeiBaoFlowRoto'})){
  const file=local(root,rel);
  const invoke=(bin,args)=>cp.spawnSync('/usr/bin/'+bin,[...args,file],{shell:false,encoding:'utf8',timeout:30000,maxBuffer:512*1024});
  const mode=(regular(file,256*1024*1024).mode&0o7777).toString(8);
  let executable=true;try{fs.accessSync(file,fs.constants.X_OK);}catch{executable=false;}
  const sign=invoke('codesign',['--verify','--strict','--all-architectures']),description=invoke('codesign',['-dvvv']);
  const attrs=invoke('xattr',[]);
  files[key]={mode,executable,verified:sign.status===0,described:description.status===0,
   adhoc:/^Signature=adhoc\b/m.test(description.stderr||'')||/\bflags=[^\n]*adhoc/.test(description.stderr||''),
   quarantined:attrs.status===0?String(attrs.stdout).split(/\s+/).includes('com.apple.quarantine'):null};
 }
 return securityFacts(files);
}

function stamp(){return new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'+crypto.randomBytes(6).toString('hex');}
function makeScripts(out,m,id,template,root){
 requireThat(RUN.test(id)&&path.basename(out)===id&&hash(template)===m.files['ae.txt'],'SCRIPT');
 const js=s=>JSON.stringify(s).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const args={id,root,out,version:m.identity.version,content:m.identity.content,build:m.identity.bundleId+'/'+m.identity.version,
  platform:m.platform,frames:FRAMES};
 for(let i=0;i<3;i++){
  const text=template.toString('utf8').replace('/*FIELD_INPUT*/null',()=>js({...args,step:i+1}));
  requireThat(text!==template.toString('utf8'),'SCRIPT');
  save(out,STEPS[i]+'.jsx','\ufeff'+text);
 }
}
async function start(base,m,expected,root,p){
 const id=stamp(),out=child(child(base,'Runs',true),id);
 const r={schema:'dove-field-runtime-1',id,bindingSHA256:expected,content:m.identity.content,platform:m.platform,
  releaseSHA256:m.releaseSHA256,program:p,checks:{}};
 console.log('本次现场记录在',out);
 const step=async(k,label,fn)=>{
  console.log('正在核对'+label+'…');
  const began=performance.now();let item;
  try{
   const data=await fn();
   item={ok:!data.image||data.image.ok,data};
   if(!item.ok)item.error='IMAGE_RANGE';
  }catch(e){item={ok:false,error:safeErr(e)};}
  item.ms=Math.round(performance.now()-began);
  r.checks[k]=item;
  save(out,k+'.step.json',serial(item));
  console.log(label+(item.ok?' · 通过':' · 未通过 '+item.error));
  return item.ok;
 };
 const inv=()=>({count:inventory(root,m.payload)});
 const installed=await step('install','安装文件',inv);
 if(installed){
  if(m.platform==='mac'){
   r.macSecurity=macSecurity(root,m);
   save(out,'mac-security.step.json',serial(r.macSecurity));
   console.log(r.macSecurity.ok?'两份 Node 与助手签名、执行位和隔离状态已核实。':'Mac 安全检查受阻，保留状态，不调用助手。');
   const home=child(out,'runtime-home');child(child(home,'Library'),'Caches');
   process.env.HOME=home;process.env.TMPDIR=child(out,'temporary')+path.sep;
  }
  const wasmOK=await step('wasm','Rust 内核、视觉、音频与提示',()=>wasm(root,m));
  const input=read(path.join(base,'coffee.png'));
  for(const name of ['mask','depth']){
   await step(name,name==='mask'?'独立抠图推理':'独立深度推理',async()=>{
    requireThat(wasmOK,'WASM');
    if(m.platform==='mac'){
     requireThat(r.macSecurity.ok,'SIGNATURE');
     const helper='bin/mac/PeiBaoFlowRoto';
     requireThat(read(local(root,helper),256*1024*1024,true)===m.payload[helper],'MISMATCH');
    }
    if(p.system&&parseInt(p.system,10)<14)requireThat(false,'MACOS_TOO_OLD');
    return model(root,out,name,input,m);
   });
  }
  if(await step('after','运行后的完整安装目录',inv)&&wasmOK&&(!r.macSecurity||r.macSecurity.ok)){
   child(out,'Before');child(out,'After');
   makeScripts(out,m,id,read(path.join(base,'ae.txt')),root);
   console.log('请先读 ReadMe.html。只在新建的空项目里手动运行 01-Panel.jsx。');
  }
 }
 save(out,'runtime.json',serial(r));
 console.log('保留 Runs 中的本机文件。需要带回核验时运行 02-Collect。');
 return Object.values(r.checks).every(x=>x.ok)?0:2;
}
const codes=['OK','SENT','FORMAT','CANCEL','PANEL','AE','PROJECT','DIAGNOSTIC','SESSION','OUTPUT','WRONG_FILE','SCOPE','LAYERS','SEQUENCE','FRAME','INTERRUPTED','OTHER'];
function stage(out,id,content,step){
 const name=STEPS[step-1],f=path.join(out,name+'.txt');
 if(!exists(f))return {step,code:exists(path.join(out,name+'.intent'))?'INTERRUPTED':'UNTESTED'};
 const fields=read(f,512).toString('utf8').replace(/^\ufeff/,'').trim().split('|');
 requireThat(fields.length===13&&fields[0]==='D1'&&fields[1]===id&&fields[2]===content&&fields[3]===String(step)&&
  codes.includes(fields[4])&&/^[0-9.]{1,24}$/.test(fields[5])&&/^(?:[0-9a-f]{8}|0)$/.test(fields[6])&&
  fields.slice(7).every(x=>/^\d{1,10}$/.test(x)),'AE_RECEIPT');
 return {step,code:fields[4],ae:fields[5],token:fields[6],ids:fields.slice(7,11).map(Number),cut:+fields[11],frames:+fields[12]};
}
function witness(out,r){
 const a=[1,2,3].map(i=>stage(out,r.id,r.content,i));
 const ok=a[0].code==='OK';
 let valid=ok;
 for(let j=0;j<3;j++){
  const t=a[j];
  if(t.code==='OK'||t.code==='SENT'){
   requireThat(t.code===(j===0?'OK':'SENT'),'AE_STAGE');
   requireThat(valid&&t.ae===a[0].ae&&t.token===a[0].token&&t.token!=='0'&&parseInt(t.ae,10)>=22,'AE_SESSION');
   if(j>=1)requireThat(t.ids.slice(0,3).every(x=>x>0)&&new Set(t.ids.slice(1,3)).size===2,'AE_SOURCE');
   if(j===2)requireThat(t.ids.slice(0,3).every((x,i)=>x===a[1].ids[i])&&t.ids[3]>0&&t.cut===60&&t.frames===12,'AE_TRANSITION');
  }else valid=false;
 }
 return a.map(t=>({step:t.step,code:t.code,ae:t.ae||'0',sessionConfirmed:t.code==='OK'||t.code==='SENT',cut:t.cut||0,frames:t.frames||0}));
}
function measure(pics){
 const delta=FRAMES.map(n=>pics['After-'+n+'.png'].mean-pics['Before-'+n+'.png'].mean);
 const peak=Math.max(...delta.slice(1,-1)),center=delta[FRAMES.indexOf(60)];
 const controlled=FRAMES.every(f=>{
  const [r,,b,n,x,y]=pics['Before-'+f+'.png'].patch;
  return n>=55&&n<=110&&(f<60?b-r:r-b)>15&&Math.abs(y/n-(f<60?103:257))<=6&&
   Math.abs(x/n-(f<60?73+494*f/120:567-494*f/120))<=8;
 });
 const ok=controlled&&Object.values(pics).every(p=>p.opaque)&&center>=.05&&Math.abs(center-peak)<=.005&&
  Math.abs(delta[0])<=.005&&Math.abs(delta[delta.length-1])<=.005;
 return {frames:FRAMES,delta,controlled,ok};
}
function safeRuntime(r,m,id,expected){
 requireThat(RUN.test(id)&&r.schema==='dove-field-runtime-1'&&r.id===id&&r.bindingSHA256===expected&&r.releaseSHA256===m.releaseSHA256&&
   r.content===m.identity.content&&r.platform===m.platform,'RUN');
 const p=r.program;
 requireThat(p&&p.node===m.nodeVersion&&m.nodeFiles[p.arch]&&['x86_64','arm64'].includes(p.machine)&&
  /^[0-9.]{1,48}$/.test(p.os)&&['arm64','x86_64','cmd'].includes(p.launcher)&&['n/a','1','0','unknown'].includes(p.translated),'MACHINE');
 const safe={node:p.node,arch:p.arch,machine:p.machine,os:p.os,launcher:p.launcher,translated:p.translated};
 if(m.platform==='mac'){
  requireThat(/^\d+(\.\d+){0,3}$/.test(p.system)&&[p.arm,p.nodeTranslated].every(k=>['0','1','unknown'].includes(k)),'MACHINE');
  Object.assign(safe,{arm:p.arm,nodeTranslated:p.nodeTranslated,system:p.system});
 }
 const checks={};
 for(const key of ['install','wasm','mask','depth','after']){
  const c=r.checks[key];if(!c)continue;
  requireThat(typeof c.ok==='boolean'&&Number.isSafeInteger(c.ms)&&c.ms>=0,'CHECK');
  const result=checks[key]={ok:c.ok,ms:c.ms};
  if(!c.ok){
   requireThat(['CHECK_FAILED','EACCES','EPERM','EEXIST','ENOSPC','EIO','EROFS','EBUSY','ENOENT','INVALID','FILE','FILE_CHANGED','TABLE',
    'SHORT_READ','LINK','PATH','EXTRA','MISMATCH','MISSING','WASM','SILENCE','AUDIO','HINTS','PHOTO','PHOTO_CHANGED','BACKEND_OUTPUT',
    'SIGNATURE','PNG','PNG_CRC','PNG_DIMENSIONS','PNG_DEPTH','PNG_INCOMPLETE','PNG_SIZE','PNG_FILTER','IMAGE_RANGE','MACOS_TOO_OLD'].includes(c.error),'CODE');
   result.error=c.error;
  }
  if(!c.data){requireThat(!c.ok,'CHECK');continue;}
  const d=c.data;
  if(key==='install'||key==='after'){
   requireThat(c.ok&&d.count===Object.keys(m.payload).length,'COUNT');result.count=d.count;
  }else if(key==='wasm'){
   const canonical=[37,153].map(cut=>({cut,sample:1600*(cut+2),candidate:cut+2,peaks:[cut+1,cut+2,cut+3],silence:true}));
   requireThat(c.ok&&[d.coreABI,d.audioABI].every(v=>Number.isSafeInteger(v)&&v>0)&&d.vision===true&&
    d.hints===(m.payload['wasm/audio-hints.wasm']?'loaded':'absent')&&JSON.stringify(d.probes)===JSON.stringify(canonical),'WASM');
   Object.assign(result,{coreABI:d.coreABI,audioABI:d.audioABI,hints:d.hints,vision:true,probes:canonical});
  }else{
   requireThat(SHA.test(d.image.sha256)&&/^(vision|coreml|unspecified|onnx-(cpu|gpu|cuda|dml|directml|cpu-fallback))$/.test(d.backend),'CHECK');
   result.backend=d.backend;result.imageSHA256=d.image.sha256;
  }
 }
 let macSecurity=null;
 if(m.platform==='mac'&&checks.install&&checks.install.ok){
  macSecurity=securityFacts(r.macSecurity&&r.macSecurity.files);
  requireThat(macSecurity.ok===r.macSecurity.ok,'SIGNATURE');
 }
 return {id,content:m.identity.content,platform:m.platform,releaseSHA256:m.releaseSHA256,bindingSHA256:expected,program:safe,checks,macSecurity};
}
function copyResults(base,out,m,id,expect,manual,withPictures,root){
 const original=JSON.parse(read(path.join(out,'runtime.json'),65536)),r=safeRuntime(original,m,id,expect);
 const ae=witness(out,r),files={},images={};
 function include(name,p,kind){
  const {clean,stats}=picture(read(p,4*1024*1024),kind);
  files[name]=clean;images[name]=stats;return stats;
 }
 for(const k of ['mask','depth'])if(r.checks[k]&&r.checks[k].imageSHA256){
  const stats=include(k+'.png',path.join(out,k+'.png'),k);
  requireThat(r.checks[k].imageSHA256===stats.sha256&&r.checks[k].ok===stats.ok,'MODEL_CHANGED');
 }
 for(const [index,side] of [[1,'Before'],[2,'After']]){
  if(withPictures&&ae[index].code==='SENT')for(const n of FRAMES){
   const name=side+'-'+n+'.png';include(name,path.join(out,side,n+'.png'),'native');
  }
 }
 const native=withPictures&&ae[2].code==='SENT'?measure(Object.fromEntries(Object.entries(images).filter(([k])=>k.includes('-')))):null;
 const answers={};for(const [key] of questions.concat(lifecycle)){
  requireThat(verdicts.includes(manual[key]),'ANSWER');answers[key]=manual[key];
 }
 let finalInstall;
 try{finalInstall={ok:true,count:inventory(root,m.payload)};}catch(e){finalInstall={ok:false,error:safeErr(e)};}
 const field={schema:'dove-field-report-1',...r,finalInstall,ae,manual:answers,native,images};
 files['field.json']=serial(field);
 const manifest=Object.keys(files).sort().map(n=>hash(files[n])+'  '+n+'\n').join('');
 const dest=child(child(base,'Reports',true),r.content+'-'+r.platform+'-'+r.program.arch+'-'+id);
 for(const [k,blob] of Object.entries(files))save(dest,k,blob);
 save(dest,'SHA256SUMS.txt',manifest);
 return {dest,field,digest:hash(Buffer.from(manifest))};
}
async function collect(base,m,expected,root){
 const runs=directory(path.join(base,'Runs'));
 const list=fs.readdirSync(runs).filter(x=>RUN.test(x)).sort().reverse().filter(x=>{
  try{return exists(path.join(directory(path.join(runs,x)),'runtime.json'));}catch{return false;}
 });
 requireThat(list.length,'NO_RUN');
 const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:!!process.stdin.isTTY});
 const lines=rl[Symbol.asyncIterator]();
 async function ask(label){
  process.stdout.write(label);const next=await lines.next();requireThat(!next.done,'CANCEL');return next.value;
 }
 try{
  for(let i=0;i<list.length;i++)console.log((i+1)+' · '+list[i]+'（UTC）');
  const choice=await ask('输入本次记录前的数字，空白取消。 ');
  if(!choice)return 1;
  requireThat(/^[1-9][0-9]{0,4}$/.test(choice)&&+choice<=list.length,'SELECTION');
  const id=list[+choice-1],out=directory(path.join(runs,id));
  const r=safeRuntime(JSON.parse(read(path.join(out,'runtime.json'),65536)),m,id,expected);
  requireThat(!exists(path.join(base,'Reports',r.content+'-'+r.platform+'-'+r.program.arch+'-'+id)),'ALREADY_EXPORTED');
  const ae=witness(out,r);
  console.log('SENT 表示 AE 已收到请求，图片会在附上后单独核验。');
  console.log('现场步骤',ae.map(t=>STEPS[t.step-1]+' '+t.code).join(' / '));
  const manual={};
  console.log('逐项填写。回车=未测，1=亲自通过，2=有问题，3=受阻。不要根据自动检查代填。');
  for(const [key,label] of questions){
   const x=await ask(label+'  ');
   requireThat(/^[0123]?$/.test(x),'ANSWER');manual[key]=verdicts[Number(x||'0')];
  }
  const supplement=await ask('若已在独立测试账户做过安装验收，输入 1 补录。回车跳过，全部保留未测。 ');
  requireThat(/^[01]?$/.test(supplement),'ANSWER');
  for(const [key,label] of lifecycle){
   const x=supplement==='1'?await ask(label+'  '):'';
   requireThat(/^[0123]?$/.test(x),'ANSWER');manual[key]=verdicts[Number(x||'0')];
  }
  let allow=false;
  if(ae[1].code==='SENT'){
   console.log('请查看本次 Before、After 目录的图片。只有确认均为本工具制作的测试色块且没有个人内容时，才附上原生对照图。');
   allow=(await ask('输入 1 附上对照，直接回车将跳过。 '))==='1';
  }
  if(allow){
   for(const [side,i] of [['Before',1],['After',2]])if(ae[i].code==='SENT'){
    for(const n of FRAMES)picture(read(path.join(out,side,n+'.png'),4*1024*1024),'native');
   }
   console.log('已核对本轮提交的帧文件尺寸、格式与 CRC。');
  }
  if((await ask('报告为一次性输出。输入 1 整理到 Reports，其他键取消。 '))!=='1')return 1;
  const {dest,field,digest}=copyResults(base,out,m,id,expected,manual,allow,root);
  if(!field.finalInstall.ok)console.log("归档时安装目录已不一致，请保留这轮失败记录。");
  console.log('本机已整理，请只带回这个目录\n'+dest+'\n清单 SHA-256  '+digest);
  console.log(field.native?(field.native.ok?'闪白峰值和边界帧在约定范围。':'闪白数值未通过，请复核原图。'):'缺少完整对照图，原生取帧待核。');
  console.log('报告已写入。整理成功仅表示本地归档完成。');
  return 0;
 }finally{rl.close();}
}
async function main(args){
 const [action,expected,...mac]=args;
 requireThat(['start','collect'].includes(action)&&SHA.test(expected),'LAUNCH');
 const m=binding(expected),{root,p}=platform(m,mac);
 console.log('德芙 Dove Rust · '+m.identity.version+' / '+m.identity.content+' · '+m.platform+' '+p.arch);
 if(action==='start')return start(__dirname,m,expected,root,p);
 return collect(__dirname,m,expected,root);
}
module.exports={sameFile,picture,inventory,wasm,model,makeScripts,stage,witness,measure,copyResults,safeRuntime,FRAMES,questions,lifecycle,securityFacts};
if(require.main===module)main(process.argv.slice(2)).then(c=>{process.exitCode=c;}).catch(e=>{
 const code=safeErr(e);
 console.error('本次未完成 · '+code+'。请查看 ReadMe.html 的排查说明，保留已产生的记录，不要重复建层。');
 process.exitCode=3;
});
