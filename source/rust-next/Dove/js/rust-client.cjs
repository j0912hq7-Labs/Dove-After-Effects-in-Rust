'use strict';
const cp=require('child_process'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.resolve(__dirname,'..');
const runtime=process.platform==='win32'?path.join(root,'bin','win','node','node.exe'):path.join(root,'bin','mac','node',process.arch,'node');
const digest=q=>crypto.createHash('sha256').update(JSON.stringify(q)).digest('hex');
function load(){
  return new Promise((resolve,reject)=>{
    if(!fs.existsSync(runtime)){reject(Error('未找到与此系统匹配的本地运算组件。请完整安装插件。'));return;}
    const dir=__dirname,env=Object.assign({},process.env);
    delete env.NODE_OPTIONS; delete env.NODE_PATH; delete env.ELECTRON_RUN_AS_NODE;
    const child=cp.spawn(runtime,['--max-old-space-size=48',path.join(dir,'rust-worker.cjs')],
        {cwd:dir,env,stdio:['pipe','pipe','pipe','ipc'],serialization:'json',windowsHide:true,shell:false});
    const previews=require('./monitor-pipe.cjs').client(child);
    const pending=new Map();
    let n=0,buf='',ready=false,closed=false,hint='';
    function ping(){if(ready&&!closed&&child.stdin.writable)child.stdin.write('{"heartbeat":true}\n');}
    const bootTimer=setTimeout(()=>end('本机运算组件启动超时。'),12500);
    function end(why){
      if(closed)return;closed=true;clearTimeout(bootTimer);previews.stop();
      const error=Error(why||'本机运算组件已释放。');
      if(!ready)reject(error);
      for(const tick of pending.values()){clearTimeout(tick.timer);tick.reject(error);}
      pending.clear();
      if(child.stdin.writable)child.stdin.end();
    }
    function call(q){
      if(!ready||closed)return Promise.reject(Error('本机运算组件未连接。请重新连接。'));
      if(pending.size>=128)return Promise.reject(Error('等待处理的任务过多。请稍后再试。'));
      const id=++n,line=JSON.stringify({n:id,q:q})+'\n';
      if(Buffer.byteLength(line)>262144+64)return Promise.reject(Error('参数数据超出上限，请减小操作范围。'));
      return new Promise((res,rej)=>{
        const timer=setTimeout(()=>end('运算没有回执，请检查 AE 中的结果后再连接。'),12000);
        pending.set(id,{resolve:res,reject:rej,timer});
        try{child.stdin.write(line);}catch(e){end(e.message);}
      });
    }
    function receive(s){
      if(closed)return;
      const reply=JSON.parse(s);
      if(!ready){
        const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'wasm','engine.wasm'))).digest('hex');
        if(!reply.ready||reply.abi!==10001||reply.sha!==hash||!/^[a-f0-9]{24}$/.test(reply.page))throw Error('运算组件与面板版本不一致。');
        ready=true;clearTimeout(bootTimer);
        resolve(Object.freeze({call,ping,monitor:()=>previews.open(hash),sha:hash,page:reply.page,abi:reply.abi,digest,dispose:()=>end(),alive:()=>!closed,pid:child.pid}));
        return;
      }
      const t=pending.get(reply.n);
      if(!t)throw Error('本地运算序号不一致。');
      pending.delete(reply.n);clearTimeout(t.timer);
      if(reply.error)t.reject(Error(reply.error));else t.resolve(reply.value);
    }
    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      try{buf+=chunk;let j;while((j=buf.indexOf('\n'))>=0){receive(buf.slice(0,j));buf=buf.slice(j+1);}
        if(buf.length>524352)throw Error('返回值过大。');
      }catch(e){end(e.message);}
    });
    child.stderr.on('data',s=>{hint=(hint+s).slice(-512);});
    child.on('exit',code=>end('本机运算组件已退出（'+code+'）。'+hint));
    for(const ch of [child,child.stdin,child.stdout,child.stderr])ch.on('error',e=>end('无法连接本机运算组件。'+e.message));
  });
}
module.exports={load};