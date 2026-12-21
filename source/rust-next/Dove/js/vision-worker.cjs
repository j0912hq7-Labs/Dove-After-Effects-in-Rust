'use strict';
// Private stdio channel (no socket, no IPC with other copies of the panel).
const fs=require('fs'),path=require('path'),crypto=require('crypto'),readline=require('readline');
const root=path.resolve(__dirname,'..');
const vision=require('./vision-engine.cjs').open();
const stills=require('./stills.js'),smooth=require('./smooth33.js'),runner=require('./roto-runner.js');
const channel=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const send=v=>process.stdout.write(JSON.stringify(v)+'\n');
const inputError=reason=>Object.assign(Error(reason),{code:'SMOOTH_INPUT'});
const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=16384;
let current=null,closing=false;
function validate(o){
 const {jobId,dir,first,last,size}=o;
 if(!/^Dove_[a-z0-9]{5,48}$/.test(jobId)||typeof dir!=='string'||!path.isAbsolute(dir)||
    path.basename(dir)!==jobId||!/(?:^| )德芙画面$/.test(path.basename(path.dirname(dir)))||
    !Array.isArray(size)||size.length!==2||!size.every(valid)||size[0]*size[1]>33554432||
    !Number.isSafeInteger(first)||first<0||!Number.isSafeInteger(last)||last<first||last-first>4095||
    !Number.isFinite(o.gain)||o.gain<=0||o.gain>65536||
    !Number.isFinite(o.fps)||o.fps<=0||o.fps>256)throw inputError('无法确认本次画面范围，请重新取帧。');
 const parent=fs.lstatSync(path.dirname(dir)),job=fs.lstatSync(dir);
 if(!job.isDirectory()||job.isSymbolicLink()||parent.isSymbolicLink())throw inputError('本次画面目录已移动。');
 if(o.kind==='stills'||o.kind==='anchors'){
   if(o.small&&(!Array.isArray(o.small)||o.small.length!==2||!o.small.every(n=>valid(n)&&n<=2048)))throw inputError('参考画面尺寸无效。');
   const list=o.stillFrames||[first,last];
   if(!Array.isArray(list)||list.length!==2||list.some(f=>!Number.isSafeInteger(f)||f<first||f>last))throw inputError('参考画面时间越界。');
   for(const frame of list){
     const f=stills.frameFile(dir,frame),s=fs.lstatSync(f);
     if(!s.isFile()||s.isSymbolicLink()||s.size<64||s.size>320*1024*1024)throw inputError('参考画面尚未就绪。');
   }
 }else if(o.kind!=='sequence'||!o.sessionKey||typeof o.sessionKey!=='string')throw inputError('请先连接 AE 再分析当前镜头。');
}
// Register actual adjacent captured frames. Neither compressed data nor a
// full-resolution RGBA buffer crosses the worker boundary. Revalidate the
// private bytes before accepting a suggestion after a user interaction.
async function register(o,xy,expected){
 const png=require('./png.js'),list=o.stillFrames||[o.first,o.last];
 const [W,H]=o.size;
 if(!o.sessionKey||!Array.isArray(xy)||xy.length!==2||!xy.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
    list[0]>=list[1]||W*H>16777216||!o.small||Math.min(...o.small)<24||Math.max(...o.small)>960||
    Math.abs(o.small[0]*H-o.small[1]*W)>Math.max(W,H))
   throw inputError('请在两段可见的原画面上选择清晰特征。');
 const short=hash([o.dir,W,H,o.small,list,o.gain,o.rawAlpha,xy,o.sessionKey,vision.sha]);
 const signature=crypto.createHash('sha256').update(short);
 const frames=[],keys=[];
 const stop=()=>{if(o.stopped())throw inputError('已停止识别。');};
 const stamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('/');
 async function read(index){
   const f=stills.frameFile(o.dir,list[index]),s=await fs.promises.lstat(f);
   if(!s.isFile()||s.isSymbolicLink()||s.size<64||s.size>160*1024*1024)throw inputError('参考画面不可读。');
   const b=await fs.promises.readFile(f);
   if(s.size!==b.length||!png.complete(b)||b.readUInt32BE(16)!==W||b.readUInt32BE(20)!==H||
       ![8,16].includes(b[24])||![2,6].includes(b[25]))throw inputError('原画面发生变化，请刷新后再识别。');
   keys.push([f,stamp(s)]);
   signature.update(String(b.length)+':').update(b);
   stop();
   if(!expected){
     const src=png.decode(b);src.rawAlpha=o.rawAlpha;
     if(src.width!==W||src.height!==H||src.depth!==b[24]||src.channels!==(b[25]===6?4:3))
       throw inputError('参考画面格式发生变化。');
     frames.push(vision.resize(src,o.small[0],o.small[1],o.gain,o.stopped,true));
   }
 }
 for(let index=0;index<2;index++){
   o.progress('匹配镜头',index,2);
   await read(index);
   await new Promise(resolve=>setImmediate(resolve));stop();
 }
 const sha=signature.digest('hex');
 for(const [f,s] of keys)if(stamp(await fs.promises.lstat(f))!==s)throw inputError('参考画面已变化。');
 stop();
 if(expected){
   if(expected!==sha)throw inputError('参考画面已变化，请重新匹配。');
   return {sha,confirmed:true};
 }
 const found=vision.anchors(frames[0],frames[1],o.small[0],o.small[1],xy);
 return {sha,found};
}
async function execute(msg){
 const {key,q}=msg;
 if(current||!key||!q||hash(q)!==key)throw inputError('分析回执与当前镜头不符。');
 const task={key,cancelled:false};current=task;
 const start=performance.now(),stages=[];
 let stage='',stats;
 try{
   validate(q);
   const stopped=()=>closing||task.cancelled||current!==task;
   const progress=(name,done,total)=>{
     if(stopped())return;
     if(stage!==name){stage=name;stages.push({stage:name,startMs:performance.now()-start});}
     send({key,progress:[name,done,total]});
   };
   const {dir,first,last,cutFrame,fps,gain,sessionKey,version,small,size,stillFrames,cpu}=q;
   const o={root,dir,first,last,cutFrame,fps,gain,sessionKey,version,small,size,stillFrames,cpu:cpu===true,
            stopped,progress,runner,vision,hub:q.kind==='stills'&&q.hub===true,rawAlpha:q.rawAlpha,sortMap:q.sortMap===true};
   let response;
   if(q.kind==='anchors')response=await register(o,q.anchor,q.verify);
   else response=q.kind==='stills'?stills.prepare(o):await smooth.runVerified(o);
   if(q.kind==='stills'&&q.auditAlpha===true)response.opaque=await require('./coverage.cjs').check(o,q.jobId);
   if(stopped())throw Object.assign(Error('已取消画面分析。'),{code:'CANCELLED'});
   stats={kind:q.kind,jobId:q.jobId,sha:vision.sha,ms:performance.now()-start,stages,reused:!!response.reused,
       models:response.reused?null:response.vision||null,rss:process.memoryUsage().rss,heap:vision.stats().heap};
   send({key,response,stats});
 }catch(e){
   send({key,error:String(e.message||e).slice(0,1024),code:e.code||'SMOOTH_IO',unknownOutcome:!!e.unknownOutcome});
 }finally{
   vision.reset();current=null;
   if(closing)process.exitCode=0;
 }
}
function finish(){
 closing=true;
 if(current)current.cancelled=true;
 channel.close();
 if(!process.stdin.destroyed)process.stdin.destroy();
}
channel.on('line',s=>{
 try{
   if(s.length>131072)throw inputError('数据过大。');
   const m=JSON.parse(s);
   if(m.close)return finish();
   if(m.stop){if(current&&current.key===m.stop)current.cancelled=true;return;}
   if(!closing)execute(m).catch(()=>finish());
 }catch(e){finish();}
});
channel.on('close',()=>{closing=true;if(current)current.cancelled=true;});
process.stdout.on('error',finish);
send({ready:true,abi:10004,sha:vision.sha});
