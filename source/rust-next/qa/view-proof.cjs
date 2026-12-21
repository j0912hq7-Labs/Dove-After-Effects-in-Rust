'use strict';
const {fs,id,cfg,path,out,call,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=require('./controls.cjs');
const [tag,base='raw-quick']=process.argv.slice(3);
const file=path.join(cfg.proof,'history',cfg.content,'preview-'+ensure(tag)+'.json');
fs.mkdirSync(path.dirname(file),{recursive:true});
const record={content:cfg.content,tag,start:new Date().toISOString()},save=()=>fs.writeFileSync(file,JSON.stringify(record,null,2));
const sha=buf=>require('crypto').createHash('sha256').update(buf).digest('hex');
const image=async(sel)=>sha(Buffer.from((await js('document.querySelector('+JSON.stringify(sel)+').src')).split(',')[1],'base64'));
async function hold(q,step){
 const xy=await js('(()=>{const r=document.getElementById("studioOriginal").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
 const time=performance.now();
 const event={...xy,button:'left',clickCount:1};
 await call('Input.dispatchMouseEvent',{...event,type:'mouseMoved',button:'none'});await call('Input.dispatchMouseEvent',{...event,type:'mousePressed'});
 try {
   await until('document.querySelector(".studio-overlay:not([hidden]) img")&&(document.querySelector("#studioFrameLabel")?document.querySelector("#studioFrameLabel").dataset.frame==="'+q+'" && document.querySelector("#studioFrameLabel").innerText.includes("原片"):document.querySelector("#studioOriginal").innerText==="原片 '+q+'")',5200);
   const presented=performance.now()-time;
   const data=await image('.studio-overlay img');
   await shot(tag+'-hold-'+step);
   const ref=sha(fs.readFileSync(path.join(out,base+'-'+q+'.png')));return {source:data,ref,same:data===ref,ms:presented};
 }finally{await call('Input.dispatchMouseEvent',{...event,type:'mouseReleased'});}
}
main(async()=>{
 const pre=await ready();assert.equal(pre.instances.length,1);assert(!fs.existsSync(file));record.host=pre;record.cache=await js('DoveRawView.state()');save();
 try{
  const q=pre.frame;await until('!document.querySelector("#peakFrame").hidden && !document.querySelector(".is-proof").classList.contains("is-waiting")');
  const src=await sample(tag+'-on-'+q,false,q);record.on=await image('#peakFrame');record.ae=src.sha;assert.equal(record.on,record.ae);save();
  record.hold=await hold(q,0);await until('document.querySelector(".studio-overlay").hidden');record.back=await image('#peakFrame');save();
  assert(record.hold.same);assert.equal(record.on,record.back);assert.notEqual(record.on,record.hold.source);
  await click('#proofPrev');
  await until('document.getElementById("viewPeak").textContent.includes("'+(108000+q-1)+'")');
  record.step=await image('#peakFrame');
  record.prev=await hold(q-1,1);assert(record.prev.same);
  await click('#proofNext');await until('document.getElementById("viewPeak").textContent.includes("'+(108000+q)+'")');
  const t=performance.now();await click('#studioLoop');
  await until('document.getElementById("studioLoop").textContent.startsWith("停止")',14000);
  record.preload=performance.now()-t;save();
  record.loop=await js('new Promise(resolve=>{let rows=[],t0=performance.now();function read(t){let a=(document.getElementById("studioFrameLabel")||document.getElementById("studioLoop")).innerText;rows.push([+(t-t0).toFixed(2),a]);if(t-t0<1320)requestAnimationFrame(read);else resolve(rows);}requestAnimationFrame(read);})');
  record.distinct=Array.from(new Set(record.loop.map(r=>r[1])));
  await shot(tag+'-loop');await click('#studioLoop');await until('document.querySelector(".studio-overlay").hidden');record.afterLoop=await image('#peakFrame');save();
  assert.equal(record.on,record.afterLoop);
  record.after=await ready();assert.deepEqual(record.after,pre);
  record.pass=true;save();
  console.log(tag,record.hold.same,record.prev.same,Math.round(record.hold.ms),Math.round(record.preload),record.distinct.length,record.loop.length);
 }catch(e){record.error=e.message;save();throw e;}
});