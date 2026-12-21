'use strict';
// Dual-platform parsing helpers are tested in the lab. Only the Darwin main
// path can open an installation or invoke the release's native model runner.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const {performance} = require('node:perf_hooks');
const requireThat = (ok,message) => { if (!ok) throw new Error(message); };
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const relative = (root, rel) => {
  requireThat(typeof rel==='string' && !/[\\:\u0000-\u001f]/.test(rel) &&
    rel.split('/').every(x=>x && x!=='.' && x!=='..'), '无效相对路径');
  return path.join(root,...rel.split('/'));
};
function fileHash(file) {
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  const sha=crypto.createHash('sha256'), buf=Buffer.allocUnsafe(512*1024);
  try {
    const start=fs.fstatSync(fd);
    requireThat(start.isFile() && start.size<=300*1024*1024,'文件类型或大小不符');
    let len;
    while ((len=fs.readSync(fd,buf,0,buf.length,null))>0) sha.update(buf.subarray(0,len));
    const end=fs.lstatSync(file);
    requireThat(!end.isSymbolicLink() && start.ino===end.ino && start.dev===end.dev &&
      start.size===end.size && start.mtimeMs===end.mtimeMs,'校验期间文件已变化');
    return sha.digest('hex');
  } finally {fs.closeSync(fd);}
}
function plainDir(dir) {
  const s=fs.lstatSync(dir);
  requireThat(s.isDirectory() && !s.isSymbolicLink(),'目录缺失或为链接');
  return dir;
}
function childDir(root,rel) {
  let current=plainDir(root);
  for(const name of rel.split('/')) current=plainDir(relative(current,name));
  return current;
}
function inventory(root, expected) {
  const seen=new Set(), changes=[], metadata=[];
  const dirs=new Set();
  for (const name of Object.keys(expected)) {
    relative(root,name);
    requireThat(/^[a-f0-9]{64}$/.test(expected[name]),'清单含无效摘要');
    const parts=name.split('/');
    for(let i=1;i<parts.length;i++) dirs.add(parts.slice(0,i).join('/'));
  }
  function visit(dir,prefix) {
    plainDir(dir);
    for (const leaf of fs.readdirSync(dir).sort()) {
      const key=prefix+leaf;
      const file=relative(root,key), st=fs.lstatSync(file);
      requireThat(!st.isSymbolicLink(),'安装树中存在链接');
      if(st.isDirectory()) {
        requireThat(dirs.has(key),'安装目录存在未知子目录');
        visit(file,key+'/');
        continue;
      }
      requireThat(st.isFile(),'安装目录含非常规文件');
      if ((leaf==='.DS_Store'||leaf.startsWith('._')) && st.size<131072) {metadata.push(st.size);continue;}
      requireThat(Object.hasOwn(expected,key),'安装目录存在额外文件');
      if (fileHash(file)!==expected[key]) changes.push(key);
      seen.add(key);
    }
  }
  visit(root,'');
  const missing=Object.keys(expected).filter(key=>!seen.has(key));
  return {ok:missing.length===0&&changes.length===0,checks:seen.size,changes,missing,ignoredFinderMetadata:metadata.length};
}
function decodeSummary(png,packet,kind) {
  requireThat(Buffer.isBuffer(packet) && packet.length<=4*1024*1024 && packet.length>32 &&
    packet.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'PNG 头不完整');
  const width=packet.readUInt32BE(16),height=packet.readUInt32BE(20);
  requireThat(width===600 && height===400 && png.complete(packet),'输出图像尺寸不符');
  let cursor=8,done=false,blocks=0;
  while(cursor+12<=packet.length) {
    const n=packet.readUInt32BE(cursor),tag=packet.toString('ascii',cursor+4,cursor+8);
    requireThat(cursor+12+n<=packet.length && !done && ++blocks<=8000,'PNG 块越界');
    requireThat(zlib.crc32(packet.subarray(cursor+4,cursor+8+n))===packet.readUInt32BE(cursor+8+n),'PNG 校验失败');
    cursor+=12+n;
    if(tag==='IEND')done=true;
  }
  requireThat(done && cursor===packet.length,'PNG 尾部不完整');
  const image=png.decode(packet), plane=png.luma(image);
  requireThat(image.depth===(kind==='mask'?8:16) && plane.length===width*height,'输出位深与面板约定不符');
  let lo=1,hi=0,sum=0,sum2=0,above=0,center=0,corner=0,n1=0,n2=0;
  const bins=new Set();
  for(let i=0;i<plane.length;i++) {
    const v=plane[i],x=i%width,y=Math.floor(i/width);
    requireThat(Number.isFinite(v)&&v>=0&&v<=1,'输出数值无效');
    lo=Math.min(lo,v);hi=Math.max(hi,v);sum+=v;sum2+=v*v;
    above+=Number(v>=.5);
    bins.add(Math.round(v*255));
    if(x>=230&&x<350&&y>=50&&y<180){center+=v;n1++;}
    if((x<30||x>=570)&&(y<30||y>=370)){corner+=v;n2++;}
  }
  const mean=sum/plane.length, coverage=above/plane.length;
  const std=Math.sqrt(Math.max(0,sum2/plane.length-mean*mean));
  // Smoke criteria are deliberately separated from segmentation quality.
  const ok=kind==='mask' ? lo<.15&&hi>.85&&coverage>=.005&&coverage<=.995 :
    bins.size>=16&&hi-lo>=.1&&std>=.01;
  return {ok,width,height,depth:image.depth,channels:image.channels,sha256:hash(packet),bins8:bins.size,
    min:lo,max:hi,mean,std,coverage,centerMean:center/n1,cornerMean:corner/n2};
}
function system(exe,args) {
  const result=cp.spawnSync(exe,args,{encoding:'utf8',shell:false,timeout:45000,maxBuffer:1024*1024});
  return {exit:result.status,ok:!result.error&&result.status===0,text:String(result.stdout||'').trim(),
    diagnostic:String(result.stderr||'').trim()};
}
function quarantine(file) {
  const x=system('/usr/bin/xattr',[file]);
  return x.ok?x.text.split(/\s+/).includes('com.apple.quarantine'):null;
}
function signedRuntime(file,key) {
  const mode=fs.lstatSync(file).mode&0o7777;
  let executable=true;
  try { fs.accessSync(file,fs.constants.X_OK); } catch {executable=false;}
  const signatures=system('/usr/bin/codesign',['--verify','--strict','--all-architectures','--verbose=2',file]);
  const describe=system('/usr/bin/codesign',['-dvvv',file]);
  const tag=name=>(describe.diagnostic.match(new RegExp('^'+name+'=(.+)$','m'))||[])[1]||null;
  const authorities=Array.from(describe.diagnostic.matchAll(/^Authority=(.+)$/gm),m=>m[1]);
  const attrs=quarantine(file);
  return {key,mode:mode.toString(8),executable,quarantine:attrs,verified:signatures.ok,
    verificationExit:signatures.exit,displayed:describe.ok,identifier:tag('Identifier'),team:tag('TeamIdentifier'),
    adhoc:/^Signature=adhoc\b/m.test(describe.diagnostic)||/\bflags=[^\n]*adhoc/.test(describe.diagnostic),
    authorities,ok:signatures.ok&&describe.ok&&executable&&mode===0o755&&attrs!==null};
}
function versionInfo(args) {
  const [expected,launcher,translated,optional]=args;
  const hardware=system('/usr/sbin/sysctl',['-n','hw.optional.arm64']);
  const sys=system('/usr/bin/sw_vers',['-productVersion']);
  const probe=system('/usr/sbin/sysctl',['-n','sysctl.proc_translated']);
  const apple=process.arch==='arm64'||hardware.text==='1'||translated==='1'||optional==='1';
  const native=expected===process.arch && (apple?process.arch==='arm64':process.arch==='x64') &&
    probe.text!=='1';
  return {system:sys.text,systemMajor:parseInt(sys.text,10),kernel:os.release(),node:process.version,
    hardware:apple?'Apple Silicon':'Intel',launcher,launcherTranslatedFlag:translated,optionalArmFlag:optional,
    requested:expected,nodeArch:process.arch,childProbeTranslated:probe.ok?probe.text:null,
    childProbeArm:hardware.ok?hardware.text:null,native};
}
function packageGuard(manifest) {
  const id=manifest.identity;
  requireThat(manifest.schema==='dove-mac-check-v1' && manifest.folder==='DoveRust' &&
    id.bundleId==='com.local.dove.rust' && id.version==='3.4.0' && /^[a-f0-9]{8}$/.test(id.content),
    '验证清单或扩展标识无效');
  requireThat(manifest.kit===fileHash(__filename),'验证器摘要错误');
  requireThat(fileHash(path.join(__dirname,'coffee.png'))===manifest.fixture.sha256,'测试图摘要错误');
}
function audioProbe(audio) {
  const sample=62400, sr=48000, len=sr*2,b=Buffer.alloc(44+len*4);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*4,28);
  b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
  for(let i=0;i<2400;i++){
    const p=Math.round(22000*Math.exp(-i/600)*Math.cos(2*Math.PI*900*i/sr));
    b.writeInt16LE(p,44+4*(i+sample));b.writeInt16LE(-p,46+4*(i+sample));
  }
  const f=audio.analyze(b,{frameDuration:1/30});
  const t=audio.plan({cut:37/30,frameDuration:1/30,firstFrame:0,lastFrame:60},f.candidates,
    {lengthMode:'manual',frames:12});
  requireThat(t.synced&&t.sample===sample&&t.candidateFrame===39,'音频反相卡点探针未对齐');
  return {abi:audio.ABI,sample:t.sample,candidate:t.candidateFrame};
}
function writeNew(out,leaf,data) {
  const file=relative(out,leaf);
  fs.writeFileSync(file,data,{flag:'wx',mode:0o600});
  return file;
}
function makeChild(out,key) {
  const child=relative(out,key);
  fs.mkdirSync(child,{mode:0o700});
  return child;
}
function readOutput(out,file,limit) {
  const full=relative(out,file);
  const info=fs.lstatSync(full);
  requireThat(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&info.size>0&&info.size<=limit,
    '生成结果缺失、超限或不是独立文件');
  return fs.readFileSync(full);
}
async function model(root,out,kind,fixture,manifest,step) {
  const runner=require(path.join(root,'js/roto-runner.js'));
  const png=require(path.join(root,'js/png.js'));
  const depth=kind==='depth';
  runner.check({root,depth});
  const dir=makeChild(out,kind);
  const inDir=makeChild(dir,'input'),outDir=makeChild(dir,'output');
  writeNew(inDir,'a_0000.png',fixture);
  const samples=[];
  const job={root,job:{job:'macqa-'+kind,dir,inDir,outDir,frames:1},fields:false,sides:'a',
    version:manifest.identity.version,progress:v=>{
      if(samples.length<80) samples.push({stage:String(v.stage||'').replace(/[^a-z0-9_-]/gi,'').slice(0,32),
        atMs:Math.round(performance.now()-step),done:Number.isFinite(v.done)?v.done:null});
    }};
  const answer=depth?await runner.depth(job):await runner.run(job);
  const key=depth?'depth':'seg',plane=depth?'depth_0000.png':'amask_0000.png';
  const metadata=readOutput(outDir,key+'.json',2*1024*1024);
  const info=JSON.parse(metadata.toString('utf8'));
  requireThat(info && typeof info==='object' && !Array.isArray(info) && Object.keys(info).length>0 &&
    JSON.stringify(info)===JSON.stringify(depth?answer:answer.seg),'后端返回与生成的 JSON 不一致');
  const stats=decodeSummary(png,readOutput(outDir,plane,4*1024*1024),kind);
  requireThat(fileHash(path.join(inDir,'a_0000.png'))===manifest.fixture.sha256,'输入在计算时发生变化');
  return {ok:stats.ok,expectedBackend:depth?'Core ML / Depth Anything V2 Small':'Apple Vision',
    reportedBackend:typeof info.backend==='string'?info.backend.slice(0,96):null,stats,progress:samples,
    metadataSHA256:hash(metadata),image:kind+'/output/'+plane,metadata:kind+'/output/'+key+'.json'};
}
function protectedOutput(p,home) {
  const logs=childDir(home,'Library/Logs');
  requireThat(typeof p==='string'&&path.dirname(p)===logs&&/^DoveRust-MacQA\.[A-Za-z0-9]{8}$/.test(path.basename(p)),
    '需要由同一包 Verify-Mac.command 建立独立证据目录');
  const folder=fs.lstatSync(plainDir(p));
  requireThat(folder.uid===process.getuid() && (folder.mode&0o077)===0 &&
    JSON.stringify(fs.readdirSync(p))==='["launch.txt"]','证据目录非空或权限不符');
  const log=fs.lstatSync(path.join(p,'launch.txt'));
  requireThat(log.isFile() && log.nlink===1 && log.uid===folder.uid,'启动记录无效');
  return p;
}
function publicError(e,home,base) {
  return String(e&&e.message||'未知错误').replaceAll(base,'<package>').replaceAll(home,'<home>')
    .replace(/[\u0000-\u001f]/g,' ').slice(0,420);
}
async function main() {
  if(process.platform!=='darwin') {
    console.error('只支持 macOS 实机。未读取安装目录或运行任何模型。');
    process.exitCode=64;return;
  }
  requireThat(process.getuid()!==0,'不支持提权执行');
  const home=os.userInfo().homedir;
  requireThat(home===os.homedir() && path.isAbsolute(home),'当前用户目录不一致');
  const out=protectedOutput(process.argv[2],home),base=path.dirname(__dirname);
  const report={schema:'dove-mac-result-v1',scope:'native-runtime-smoke',at:new Date().toISOString(),
    tests:[],ok:false,aeTested:false,distributionVerified:false,
    notTested:['notarization','Gatekeeper release acceptance','other physical CPU','Rosetta AE host',
      'AE CEP startup','project editing','render quality','playback','installation lifecycle']};
  const start=performance.now();
  async function test(id,fn) {
    const t=performance.now();let result;
    try { result=await fn(t); }
    catch(e) {result={ok:false,error:publicError(e,home,base)};}
    requireThat(result && typeof result.ok==='boolean','缺少校验状态');
    const record={id,ms:Math.round(performance.now()-t),...result};
    report.tests.push(record);
    writeNew(out,id+'.json',JSON.stringify(record,null,2)+'\n');
    console.log((record.ok?'通过  ':'失败  ')+id+(record.error?'  '+record.error:''));
    return result;
  }
  try {
    const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'expected.json'),'utf8'));
    packageGuard(manifest);
    report.identity=manifest.identity;report.checksumTable=fileHash(path.join(__dirname,'expected.json'));
    report.fixture=manifest.fixture;report.checkScript=manifest.kit;
    const host=report.host=versionInfo(process.argv.slice(3));
    console.log(host.hardware+' · Node '+host.node+' '+host.nodeArch+' · Dove Rust '+manifest.identity.content);
    const root=childDir(home,'Library/Application Support/Adobe/CEP/extensions/DoveRust');
    const source=childDir(base,'DoveRust');
    const expectedNode=relative(root,'bin/mac/node/'+host.requested+'/node');
    requireThat(fs.realpathSync(process.execPath)===fs.realpathSync(expectedNode),'未使用已安装的 Node');
    const native=await test('host',()=>({ok:host.native&&host.node===manifest.node&&Number.isSafeInteger(host.systemMajor),
      modelOS:host.systemMajor>=manifest.minimumBackendMajor,minimum:manifest.minimumBackendMajor}));
    const packed=await test('package',()=>inventory(source,manifest.payload));
    const installed=await test('installation',()=>inventory(root,manifest.payload));
    requireThat(packed.ok&&installed.ok,'原包或安装目录与冻结清单不一致，停止调用安装代码');
    const paths=['bin/mac/node/arm64/node','bin/mac/node/x64/node','bin/mac/PeiBaoFlowRoto'];
    const security=await test('signatures',()=>{
      const items=paths.map(key=>signedRuntime(relative(root,key),key));
      const origin={package:quarantine(base),packageFolder:quarantine(source),installed:quarantine(root),
        startup:quarantine(path.join(base,'Verify-Mac.command')),helperFromPackage:quarantine(relative(source,paths[2]))};
      const modes=paths.map(key=>(fs.lstatSync(relative(source,key)).mode&0o7777).toString(8));
      return {ok:items.every(x=>x.ok)&&modes.every(v=>v==='755'),items,origin,packageModes:modes,
        adHoc:items.some(x=>x.adhoc),gatekeeper:'unverified',developerIdAssessed:false};
    });
    if (security.adHoc) console.log('助手含 ad-hoc 签名。签名完整性不代表系统分发许可或公证。');
    requireThat(native.ok,'当前系统或 Node 与原生架构不符');
    const wasm=await test('wasm',()=>{
      const core=require(path.join(root,'js/rust-kernel.cjs')).open();
      const vision=require(path.join(root,'js/vision-engine.cjs')).open();
      const audio=audioProbe(require(path.join(root,'js/audio-analysis.js')));
      const hello=core.call({op:'hello'});vision.reset();
      return {ok:hello.abi===core.abi && vision.sha===manifest.payload['wasm/vision.wasm'],
        coreABI:hello.abi,visionSHA256:vision.sha,audio};
    });
    requireThat(wasm.ok,'Rust 模块未通过验证');
    requireThat(native.modelOS,'抠图和深度后端需要 macOS 14 或更新版本');
    requireThat(security.ok,'执行权限、签名或隔离状态无法核实，未启动助手');
    const helper=security.items[2];
    requireThat(!(helper.adhoc&&helper.quarantine),'助手带有隔离标记和 ad-hoc 签名，需核实系统放行，未变更隔离属性');
    const fixture=fs.readFileSync(path.join(__dirname,'coffee.png'));
    const userDir=makeChild(out,'runtime-home'),library=makeChild(userDir,'Library');
    makeChild(library,'Caches');
    process.env.HOME=userDir;process.env.TMPDIR=makeChild(out,'temporary')+path.sep;
    for(const key of ['mask','depth']){
      const result=await test(key,async t=>{
        requireThat(fileHash(relative(root,paths[2]))===manifest.payload[paths[2]],'助手在验证后发生变化');
        return await model(root,out,key,fixture,manifest,t);
      });
      if(result.stats&&!result.ok)console.error('图像信号未满足验证条件，请人工复查 '+result.image);
    }
    await test('postflight',()=>inventory(root,manifest.payload));
    report.ok=report.tests.length===8&&report.tests.every(x=>x.ok);
  }catch(e){report.error=publicError(e,home,base);}
  report.elapsedMs=Math.round(performance.now()-start);
  writeNew(out,'report.json',JSON.stringify(report,null,2)+'\n');
  const evidence=['report.json',...report.tests.map(test=>test.id+'.json')];
  for (const r of report.tests)if(r.image)evidence.push(r.image,r.metadata,r.id+'/input/a_0000.png');
  writeNew(out,'SHA256SUMS.txt',evidence.sort().map(k=>fileHash(relative(out,k))+'  '+k+'\n').join(''));
  console.log(report.ok?'本机运行时和两类模型已输出有效测试图。':'未通过全部运行时检查。');
  if(report.error)console.error(report.error);
  console.log('此结果不含 AE 加载、最终画质与分发公证。请保留本地 report.json 和对应测试图。');
  if(!report.ok)process.exitCode=1;
}
module.exports={inventory,decodeSummary,audioProbe,relative,packageGuard};
if(require.main===module)main().catch(e=>{console.error('无法启动本机自检。'+String(e.code||''));process.exitCode=1;});
