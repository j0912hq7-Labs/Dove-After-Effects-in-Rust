'use strict';
// This process only runs in the packaged Node runtime. Input and output stay
// on private pipes. Nothing here talks to the network or evaluates scripts.
const api=require('./rust-kernel.cjs').open();
const MAX=262144;
let buf='', closed=false;
const lease=setTimeout(()=>stop(0),90000);
lease.unref();
function stop(code) {if(closed)return;closed=true;if(process.connected)process.disconnect();process.exitCode=code;process.stdin.destroy();process.stdout.end();}
function send(reply){if(!process.stdout.write(JSON.stringify(reply)+'\n'))process.stdin.pause();}
process.stdout.on('drain',()=>{if(!closed)process.stdin.resume();});
process.stdout.on('error',()=>stop(2));
if(process.connected){
  let monitor;
  process.on('message',m=>{
    if(closed||!process.connected||!m||m.draft!==1||!Number.isSafeInteger(m.id)||m.id<=0)return;
    lease.refresh();
    let result=false;
    try{
      if(!monitor)monitor=require('./monitor-pipe.cjs').server(api.monitor());
      result=monitor(m.req);
    }catch(_){result=false;}
    try{process.send({draft:1,id:m.id,result},()=>{});}catch(_){}
  });
}
process.stdin.setEncoding('utf8');
process.stdin.on('data',s=>{
  lease.refresh();
  buf+=s;
  let end;
  while(!closed && (end=buf.indexOf('\n'))>=0){
    if(end>MAX+96){stop(3);return;}
    const line=buf.slice(0,end);buf=buf.slice(end+1);
    let n;
    try{
      const req=JSON.parse(line);
      if(req.heartbeat===true && !req.n)continue;
      n=req.n;if(!Number.isSafeInteger(n)||n<=0)throw Error('无效序号');
      send({n,value:api.call(req.q)});
    }catch(e){if(n>0)send({n,error:String(e.message||e).slice(0,240)});else stop(4);}
  }
  if(buf.length>MAX+96)stop(5);
});
process.stdin.on('end',()=>stop(0));
process.stdin.on('error',()=>stop(6));
send({ready:true,abi:api.abi,sha:api.sha,page:api.page});