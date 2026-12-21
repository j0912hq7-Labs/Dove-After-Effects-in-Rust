'use strict';
// For a single, isolated QA tab only. No external path, host, generic require or outbound call.
// The payload may only name a card in the frozen manifest and that exact digest.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs');
function adapter({media,status,trace,ready,key,faults=false,report}){
 const integrated=media.has('js/card-reader.cjs');
 const patch=integrated?null:require('../.fast/studio-integrity/patch.cjs');
 const expected=new Map(trace.cards.map(c=>[c.id,c.sha256]));
 const readerFile=path.resolve(__dirname,integrated?'../Dove/js/card-reader.cjs':'../.fast/studio-integrity/card-reader.cjs');
 const readerData=integrated?media.get('js/card-reader.cjs'):fs.readFileSync(readerFile);
 const dir=d.child(status.folder,['review']);
 const box={Buffer,require,module:{exports:{}},__dirname:path.join(dir,'js')};
 vm.runInNewContext(readerData.toString('utf8'),box,{filename:readerFile,timeout:750});
 const reader=box.module.exports;
 const next=integrated?media.get('js/studio.js'):patch.modified(media.get('js/studio.js'));
 let code=next.toString('utf8');
 report.reader=d.sha(readerData);report.modified=d.sha(next);report.origin=integrated?'Dove':'isolated trial';
 if(ready){
  const i=code.indexOf('    var unavailable = !w.cep_node'),j=code.indexOf('  function discardSheets()',i);
  a(i>0&&j>i);
  const block=code.slice(i,j);a(block.includes('reader.read(v.preset.id,m.sha)'));
  code=code.slice(0,i)+block.replaceAll('w.cep_node','w.__testNode').replaceAll('w.DoveTransport','w.__testTransport')+code.slice(j);
 }
 report.served=d.sha(code);
 media.set('js/studio.js',Buffer.from(code));
 if(patch)media.set('css/studio.css',patch.marked(media.get('css/studio.css')));
 report.css=d.sha(media.get('css/studio.css'));
function counters(enabled){
 const s=window.__testCounters={opened:0,closed:0,hiddenStarts:0,hiddenEnds:0,inFlight:0,peak:0,crops:0,full:0,failed:0,received:0,pending:0,bad:0};
 const raw=window.createImageBitmap,close=ImageBitmap.prototype.close,live=new WeakSet();
 window.createImageBitmap=function(){
  const args=arguments;
  if(!(args[0] instanceof Blob&&args[0].type==='image/png'))return raw.apply(this,args);
  if(document.hidden)s.hiddenStarts++;s.inFlight++;s.peak=Math.max(s.peak,s.inFlight);if(args.length===1)s.full++;else s.crops++;
  const promise=raw.apply(this,args);
  promise.then(bitmap=>{if(document.hidden)s.hiddenEnds++;s.opened++;s.inFlight--;live.add(bitmap);},()=>{s.failed++;s.inFlight--;});
  return promise;
 };
 ImageBitmap.prototype.close=function(){if(live.delete(this))s.closed++;return close.call(this);};
 if(!enabled)return;
 let seq=0;const calls=new Map();
 window.__qaDeliver=function(n,blob){
  if(!calls.has(n))return;
  const call=calls.get(n);calls.delete(n);s.pending--;clearTimeout(call.timer);
  if(blob===null){s.bad++;call.reject(Error('read refused'));return;}
  const binary=atob(blob),bytes=new Uint8Array(binary.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
  s.received++;call.resolve(bytes);
 };
 const api=Object.freeze({read(id,sha){
  return new Promise((resolve,reject)=>{
   const n=++seq;
   const timer=setTimeout(()=>window.__qaDeliver(n,null),10000);
   calls.set(n,{resolve,reject,timer});s.pending++;
   window.__qaSheet(JSON.stringify({n,id,sha}));
  });
 }});
 window.__testNode=Object.freeze({require(file){if(file!=='fixture/js/card-reader.cjs')throw Error('unknown module');return api;}});
 window.__testTransport=Object.freeze({root(){return 'fixture';}});
}
async function connect(p){
 if(ready){
  await p.call('Runtime.addBinding',{name:'__qaSheet'});
  const outstanding=new Set(),serial=new Set();
  p.socket.addEventListener('message',e=>{
   const packet=JSON.parse(e.data);
   if(packet.method!=='Runtime.bindingCalled'||packet.params.name!=='__qaSheet')return;
   const {executionContextId:contextId,payload}=packet.params;
   (async()=>{
    a(Number.isSafeInteger(contextId)&&contextId>0);a(payload.length<240);
    const {n,id,sha}=JSON.parse(payload),ticket=contextId+':'+n;
    a(Number.isSafeInteger(n)&&n>=1&&n<=640&&!serial.has(ticket));serial.add(ticket);
    a(expected.has(id)&&expected.get(id)===sha,'unknown sheet');
    outstanding.add(ticket);a(outstanding.size<=4);
    const record={id,contextId,n,pending:outstanding.size,at:Date.now()};report.requests.push(record);
    let reply=null;
    try{
     // Same actual dimensions and a different genuine image. Never rehash or trust a substituted source.
     const started=performance.now();
     if(faults&&id==='bright')throw Error('missing test image');
     if(faults&&(id==='flash'||id==='pip'))reader.checked(media.get('img/studio/'+id+'.png'),sha);
     const bytes=await reader.read(id===key?'smart':id,sha);
     record.diskSHA=performance.now()-started;record.bytes=bytes.length;
     a.equal(d.sha(bytes),sha);record.verified=true;reply=bytes.toString('base64');
    }catch(e){record.verified=false;record.error=String(e.message).slice(0,80);}
    outstanding.delete(ticket);
    const expression='window.__qaDeliver('+n+','+JSON.stringify(reply)+')';
    const response=await p.call('Runtime.evaluate',{expression,contextId,returnByValue:true});
    a(!response.exceptionDetails);
   })().catch(error=>report.connectionErrors.push(String(error.message).slice(0,140)));
  });
 }
 await p.call('Page.addScriptToEvaluateOnNewDocument',{source:'('+counters.toString()+')('+String(ready)+')'});
}

 return connect;
}
module.exports=adapter;
