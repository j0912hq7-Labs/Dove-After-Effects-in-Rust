'use strict';
// Read actual label bounds after the font and ResizeObserver have settled.
// Runs only in the isolated demo-host browser. It never sends an AE command.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{run}=require('./edge.cjs');
const sizes=[[330,660,1],[420,680,1],[520,680,1],[620,414,1],[620,611,1],[900,800,1],[310,207,2],[410,510,1],[610,480,1],[620,414,2],[760,650,2],[413,276,1.5],[496,331,1.25],[580,740,2],[900,605,2]];
function metrics(w){
 const doc=w.document,items=Array.from(doc.querySelectorAll('.studio-item .card')).filter(c=>!!c.clientWidth);
 const failures=[],fits={};
 for(const el of items){
  const name=el.querySelector('.name'),title=name.querySelector('span:not(.studio-alpha-badge)'),note=name.querySelector('small');
  const n=name.getBoundingClientRect(),box=title.getBoundingClientRect(),font=parseFloat(w.getComputedStyle(title).lineHeight);
  const r=doc.createRange();r.selectNodeContents(title);const b=r.getBoundingClientRect();
  const issues=[],visible=note&&note.clientWidth>1;
  const end=visible&&note.getBoundingClientRect().top>n.top-1?note.getBoundingClientRect().left:n.right-2;
  if(!name.dataset.fit||b.width===0||b.left<n.left+1||b.right>end+.25||b.top<n.top-1||b.bottom>n.bottom+1||
    box.height>font+1||title.scrollWidth>title.clientWidth+1||r.getClientRects().length!==1)issues.push('name');
  if(visible&&note.getBoundingClientRect().right>n.right+1)issues.push('badge');
  if(el.dataset.card==='dollyZoom'&&(!visible||note.textContent!=='需分层'))issues.push('layer warning lost');
  if(issues.length)failures.push({card:el.dataset.card,width:n.width,fit:name.dataset.fit,body:b.width,remaining:end-b.right,box:box.width,lines:r.getClientRects().length,issues});
  fits[name.dataset.fit]=(fits[name.dataset.fit]||0)+1;
 }
 return {count:items.length,failures,fits};
}
run(async({size,js,click,until,wait,shot,evidence})=>{
 const rows=[];
 for(const [kind,ctx] of [['main','window'],['camera','document.querySelector("#module-camera").contentWindow']]){
  if(kind==='camera'){
   await size(620,611);await click('[data-page="camera"]');
   await until(ctx+'&&'+ctx+'.DovePanelInfo&&'+ctx+'.DovePanelInfo().connected&&'+ctx+'.document.querySelectorAll(".studio-item").length===17');
  }
  await js(ctx+'.document.fonts.ready.then(()=>true)');
  for(const large of [false,true]){
   if(large)await js(ctx+'.document.querySelector("#doveLargerCards").click()');
   for(const [w,h,d] of sizes){
    await size(w,h,d);await wait(43);
    const m=await js('('+metrics.toString()+')('+ctx+')');
    rows.push({kind,w,h,d,large,...m});
    if(!large&&((w===620&&h===611)||w===420||w===330||w===900&&h===800))await shot(kind+'-'+w);
   }
  }
  await js(ctx+'.document.querySelector("#doveLargerCards").click()');
 }
 const failures=rows.filter(m=>m.failures.length||m.count!==(m.kind==='main'?104:17));
 fs.writeFileSync(path.join(evidence,'captions.json'),JSON.stringify(rows,null,2),{flag:'wx'});
 console.log({views:rows.length,items:rows.reduce((n,x)=>n+x.count,0),errors:failures.length,first:failures[0]&&failures[0].failures.slice(0,2)});
 a.equal(failures.length,0);
}).catch(e=>{console.error(e);process.exitCode=1;});
