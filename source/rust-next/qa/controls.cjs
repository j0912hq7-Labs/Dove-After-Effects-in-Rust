'use strict';
const {fs,id,cfg,path,out,errors,call,js,log,wait,ensure,shot,info,status,probe,host,literal,fixture,main,val,assert}=require('./native-lib.cjs');
const bigOutput=path.join(cfg.proof,'images',cfg.content);fs.mkdirSync(bigOutput,{recursive:true});
const op=process.argv[3];
async function until(expr,ms=12000) {
 const t=Date.now();do{
  if(errors.length)throw Error(errors.join('|'));
  if(await js('Boolean('+expr+')'))return;
  const err=await js('(()=>{const e=document.getElementById("errorBar");return e&&!e.hidden?e.innerText:null})()');if(err)throw Error(err);
  await wait(90);
 }while(Date.now()-t<ms);throw Error('Expected '+expr+' after '+ms+' ms');
}
async function click(sel,modifiers=0){
 const pt=await js('(()=>{const e=document.querySelector('+JSON.stringify(sel)+'); if(!e)throw Error("missing control");e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,d=document.elementFromPoint(x,y);return {x,y,hit:d&&e.contains(d),occluded:d&&d.tagName,token:d&&d.className};})()');
 if(!pt.hit)throw Error('obscured '+sel+' '+JSON.stringify(pt));
 const q={modifiers,x:pt.x,y:pt.y,button:'left',clickCount:1};
 await call('Input.dispatchMouseEvent',{...q,type:'mouseMoved',button:'none'});await call('Input.dispatchMouseEvent',{...q,type:'mousePressed'});
 await call('Input.dispatchMouseEvent',{...q,type:'mouseReleased'});
}
async function enter(sel,value){
 await click(sel);await js('if(typeof document.activeElement.select==="function")document.activeElement.select();');await call('Input.insertText',{text:String(value)});
 await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
}
const focus=()=>js('window.dispatchEvent(new Event("focus"));true');
async function signature(){
 const src=await probe(`var rows=[],j,ks,t;
  for(i=1;i<=c.numLayers;i++){
    l=c.layer(i);if(g.DoveBridge.isBridge(l)||g.DoveStack.isFx(l))continue;
    ks=[];
    if(l.timeRemapEnabled){t=l.property('ADBE Time Remapping');for(j=1;j<=t.numKeys;j++)ks.push([t.keyTime(j),t.keyValue(j)]);}
    rows.push([l.id,l.source?l.source.id:null,l.inPoint,l.outPoint,l.startTime,l.stretch,!!l.enabled,!!l.locked,!!l.solo,!!l.timeRemapEnabled,!!l.audioEnabled,ks]);
  }
  return rows;`,{quiet:true});
 const sha=require('node:crypto').createHash('sha256').update(JSON.stringify(src)).digest('hex');
 const f=path.join(out,'layer-signature.txt');
 assert.equal(src.length,47);
 if(!fs.existsSync(f)){assert.equal(op,'aim');fs.writeFileSync(f,sha,{flag:'wx'});}else assert.equal(sha,fs.readFileSync(f,'utf8'));
 return sha;
}
async function sample(key,quality=false,at=null){
 const changeFactor=!!quality&&quality!=='keep';
 const f=path.join(quality?bigOutput:out,ensure(key)+'.png');
 if(fs.existsSync(f))throw Error('use fresh name '+key);
 if(process.env.DOVE_WRITE_LOCAL==='1'){
  const disk=fs.statfsSync(out),edge=process.argv[4]==='edge'&&/^sq-wa[0-9]{2}-/.test(key);
  // Keep the limited 51-shot audit in sync with sequence-chain.cjs.
  const reserve=edge?7.5:9;
  if(disk.bavail*disk.bsize<reserve*1024**3)throw Error('less than '+reserve+' GiB available, archive before next shot');
 }
 const t=Date.now();
 const render=await probe(`var f=new File(${literal(f.replace(/\\/g,'/'))}),old=c.resolutionFactor.slice(0);if(f.exists||!p.activeItem||p.activeItem.id!==2)throw Error('wrong comp or output');
 var t=${at===null?'c.time':Number(at)+'*fd'};try{if(${changeFactor})c.resolutionFactor=[${quality===4?4:1},${quality===4?4:1}];c.saveFrameToPng(t,f);}
 finally{if(${changeFactor})c.resolutionFactor=old;}
 return {frame:Math.round(t/fd),layers:c.numLayers,was:old};`);
 const timeout=Date.now()+120000;
 while(Date.now()<timeout){
  if(fs.existsSync(f)){
   let b;
   try{b=fs.readFileSync(f)}catch(e){
    if(!['EBUSY','EACCES','EPERM'].includes(e.code))throw e;
    log('sample-still-writing',{key,code:e.code});await wait(37);continue;
   }
   if(b.length>66&&b.toString('hex',b.length-8)==='49454e44ae426082'){
    const result={...render,key,ms:Date.now()-t,width:b.readUInt32BE(16),height:b.readUInt32BE(20),sha:require('node:crypto').createHash('sha256').update(b).digest('hex')};
    log('sample',result);return result;
   }
  }
  await wait(37);
 }
 throw Error('host frame pending');
}
async function journal(){return js('window.DoveTransport.journal().slice(-12)')}
async function ready(){
 const v=await fixture();
 assert.ok(v.engine==='com.local.dove.rust/3.4.0'&&v.access===1);assert.equal(v.comp,2);
 assert.equal(v.content,cfg.content);return v;
}
async function details(){
 return probe(`var live=null;
 for(i=1;i<=c.numLayers;i++){
  l=c.layer(i);if(!g.DoveBridge.isBridge(l)&&!g.DoveStack.isFx(l))continue;
  m=g.DoveBridge.metadata(l)||g.DoveStack.metadata(l);if(live!==null)throw Error("many");
  live={uid:m.uid,active:l.enabled,preset:m.preset,id:l.id,inF:Math.round(l.inPoint/fd),outF:Math.round(l.outPoint/fd),anchor:m.anchor/fd,a:m.aId,b:m.bId,params:m.params,frames:m.frames,light:!!m.directLight,enhanced:!!m.enhanced};
 }
 return {live:live,frame:Math.round(c.time/fd)};`,{quiet:true})
}

module.exports={...require('./native-lib.cjs'),bigOutput,until,click,enter,focus,signature,sample,journal,ready,details};
