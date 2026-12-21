'use strict';
const cp=require('child_process'),path=require('path'),fs=require('fs'),crypto=require('crypto');
const root=path.resolve(__dirname,'..');
const node=process.platform==='win32'?path.join(root,'bin','win','node','node.exe'):path.join(root,'bin','mac','node',process.arch,'node');
const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const failure=(msg,code='SMOOTH_IO',unknownOutcome=false)=>Object.assign(Error(msg),{code,unknownOutcome});
let worker=null,last=[],serial=0;
const waitLimit=210000,idleLimit=180000;
function send(w,q){w.child.stdin.write(JSON.stringify(q)+'\n');}
function dispose(w,why){
 if(!w||w.closed)return;
 w.closed=true;clearTimeout(w.idle);clearTimeout(w.deadline);clearInterval(w.pulse);
 if(worker===w)worker=null;
 if(w.task)w.task.reject(failure(why||'画面运算连接已结束。','SMOOTH_IO',w.sent));
 w.task=null;
 if(w.child.stdin.writable){try{w.child.stdin.end('{"close":true}\n');}catch(ignore){}}
}
function watchdog(w,ms){
 clearTimeout(w.deadline);
 w.deadline=setTimeout(()=>dispose(w,'画面分析未返回，请检查本次画面后再继续。'),ms);
}
function deliver(w){
 if(!w.ready||!w.task||w.sent||w.closed)return;
 if(w.task.stopped()){dispose(w,'已取消画面分析。');return;}
 watchdog(w,waitLimit);
 w.sent=true;send(w,{key:w.task.key,q:w.task.q});
}
function message(w,m){
 if(w.closed)return;
 if(!w.ready){
   const wanted=digest(fs.readFileSync(path.join(root,'wasm','vision.wasm')));
   if(m.abi!==10004||m.sha!==wanted||!m.ready)throw Error('本机图像组件版本不一致。');
   w.ready=true;w.sha=wanted;deliver(w);return;
 }
 const t=w.task;
 if(!t||m.key!==t.key||!w.sent)throw Error('画面回执身份不符，已保留原画面。');
 if(m.progress){
   watchdog(w,waitLimit);
   if(!t.stopped()&&t.progress)t.progress(...m.progress);
   return;
 }
 if(!m.error&&(!m.response||!m.stats||m.stats.sha!==w.sha||m.stats.jobId!==t.q.jobId||
    (t.q.kind==='sequence'&&(!m.response.sha||m.response.sha.manifest!==m.response.verifiedManifest||
    path.resolve(m.response.dir)!==path.resolve(t.q.dir,'analysis')))))throw Error('画面验证不完整，请重新取帧。');
 clearTimeout(w.deadline);clearInterval(w.pulse);w.task=null;w.sent=false;
 w.idle=setTimeout(()=>dispose(w),idleLimit);
 if(m.stats){last.push(m.stats);if(last.length>20)last.shift();}
 if(t.stopped()||m.code==='CANCELLED')t.reject(failure('已取消画面分析。','CANCELLED'));
 else if(m.error)t.reject(failure(m.error,m.code,!!m.unknownOutcome));
 else t.resolve(m.response);
}
function launch(){
 if(!fs.existsSync(node))throw failure('缺少本地画面计算组件。请完整安装德芙。');
 const env=Object.assign({},process.env);
 delete env.NODE_OPTIONS;delete env.NODE_PATH;delete env.ELECTRON_RUN_AS_NODE;
 const child=cp.spawn(node,['--max-old-space-size=384',path.join(__dirname,'vision-worker.cjs')],{
   cwd:__dirname,windowsHide:true,shell:false,stdio:['pipe','pipe','pipe'],env});
 const w={child,task:null,ready:false,closed:false,sent:false};let pending='',err='';
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stdout.on('data',chunk=>{
   try{
     pending+=chunk;
     if(pending.length>2097152)throw Error('分析回执过大。');
     let i;
     while((i=pending.indexOf('\n'))>=0){const s=pending.slice(0,i);pending=pending.slice(i+1);message(w,JSON.parse(s));}
   }catch(e){dispose(w,e.message);}
 });
 child.stderr.on('data',s=>{err=(err+s).slice(-480);});
 for(const emitter of [child,child.stdin,child.stderr,child.stdout])emitter.on('error',e=>dispose(w,'画面分析组件未就绪。'+e.message));
 child.on('close',code=>dispose(w,'画面分析组件已退出（'+code+'）。'+err));
 watchdog(w,15000);return w;
}
function schedule(kind,o){
 return new Promise((resolve,reject)=>{
   const stopped=o.stopped||(()=>false);
   if(stopped())return reject(failure('已取消。','CANCELLED'));
   if(!worker||worker.closed)worker=launch();
   const w=worker;
   if(w.task)return reject(failure('前一个画面任务还没有结束。'));
   clearTimeout(w.idle);
   const q={kind,n:++serial,nonce:crypto.randomBytes(12).toString('hex'),jobId:o.id||o.jobId,dir:o.dir,
     first:o.first,last:o.last,cutFrame:o.cutFrame,size:o.size,stillFrames:o.stillFrames,small:o.small,
     fps:o.fps,gain:o.gain||1,rawAlpha:o.rawAlpha==='black-v1'?'black-v1':'straight',sessionKey:o.sessionKey,version:o.version,cpu:o.cpu===true,sortMap:o.sortMap===true};
   if(kind==='stills'&&o.auditAlpha===1)q.auditAlpha=true;
   if(kind==='stills'&&o.hub===true)q.hub=true;
   if(kind==='anchors'){q.anchor=o.anchor;q.verify=o.verify||null;}
   const json=JSON.stringify(q);
   if(Buffer.byteLength(json)>65536){dispose(w);return reject(failure('本次画面描述过大。'));}
   const key=digest(json);
   w.task={q,key,stopped,progress:o.progress,resolve,reject};
   w.pulse=setInterval(()=>{
     if(!w.closed&&w.task&&w.task.key===key&&stopped()&&!w.task.stopping){
       w.task.stopping=true;
       if(w.sent)send(w,{stop:key});else dispose(w,'已取消。');
     }
   },75);
   deliver(w);
 });
}
module.exports={anchors:o=>schedule('anchors',o),prepare:o=>schedule('stills',o),runVerified:o=>schedule('sequence',o),
 disposeIdle(){if(worker&&worker.task)return false;dispose(worker);return true;},
 close(){dispose(worker);},
 status(){return {pid:worker?worker.child.pid:null,busy:!!(worker&&worker.task),stats:last.slice()};}};
