'use strict';
// The browser owns a temporary profile. Never touch the system or CEP profile.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{run}=require('./edge.cjs');
const stats=()=>{
 const page=document.getElementById("page-adjust"),jump=document.getElementById("studioJump");
 const group=document.querySelector("#groups .focus-controls");
 const screen=document.querySelector("#adjustBody .screen"),view=page.getBoundingClientRect();
 const top=x=>x&&x.getBoundingClientRect().top-view.top;
 const s=DoveStudioState();
 return {top:page.scrollTop,max:page.scrollHeight-page.clientHeight,picture:top(screen),height:screen.clientHeight,viewport:view.height,
  controls:top(group),jump:jump.offsetWidth>0&&getComputedStyle(jump).visibility==='visible'?jump.textContent:null,
  preset:s.bound.preset,frame:s.frame,master:DovePanelInfo().params.master};
};
run(async({size,js,until,key,click,wait,shot,evidence})=>{
 const rows=[],edges=[],record=()=>fs.writeFileSync(path.join(evidence,'compact.json'),JSON.stringify({rows,edges},null,2));
 const get=()=>js('('+stats.toString()+')()');
 await size(620,414);await until('DoveStudioState().frame!==null&&!DoveStudioState().busy');
 await js('DoveDemoHost.comp.time=5;window.dispatchEvent(new Event("focus"))');
 await wait(850);await js('window.dispatchEvent(new Event("focus"))');await until('DoveStudioState().frame===120');
 // No AE bridge exists here. Use the same declared, isolated raw-view
 // stub as reflow.cjs and only inspect the client UI response.
 await js('window.DoveRawView={clear(){},keep(){},capture(){return Promise.resolve(null);}}; true');
 if(await js('DovePanelInfo().frames0!==12')){
  await click('#frames');await js('document.activeElement.select()');await js('document.execCommand("insertText",false,"12")');await key('Enter');await until('DovePanelInfo().frames0===12');
 }
 await wait(150);
 await click('[data-card="bright"]');await until('!DoveStudioState().busy&&DoveStudioState().bound?.preset==="bright"&&DovePanelInfo().page==="adjust"');await wait(460);
 await js('('+require('./proof.cjs').fixture.toString()+')(120,24)');await until('!document.getElementById("studioOriginal").disabled');
 a(await js('studioProofExperiment.confirm(120)'));
 for(const [w,h] of [[330,300],[560,320],[519,320],[520,320],[619,375]]){
  await size(w,h);await wait(100);
  await js('document.getElementById("page-adjust").scrollTop=100000');await wait(90);
  let before=await get();rows.push({w,h,before});record();
  a.equal(before.jump,'看画面');a(before.max>0);await click('#studioJump');await wait(110);
  const screen=await get();rows.at(-1).screen=screen;record();await shot('attend-'+w);
  a(screen.top<before.top);a(screen.picture+screen.height>0&&screen.picture<screen.viewport);
  if(screen.jump){
   a.equal(screen.jump,'调参数');await click('#studioJump');await wait(115);const group=await get();rows.at(-1).group=group;record();
   a.equal(group.jump,'看画面');a(Math.abs(group.controls)<8||group.top===group.max);a.equal(group.frame,before.frame);
  }else a(screen.controls===null||Math.abs(screen.controls-screen.picture)<8);
  a.equal(screen.frame,before.frame);a.equal(screen.master,before.master);
 }
 await size(620,610);await click('[data-page="camera"]');
 const child='document.querySelector("#module-camera").contentWindow';
 await until(child+'&&'+child+'.DovePanelInfo&&'+child+'.DovePanelInfo().connected');
 await js(child+'.document.querySelector("[data-page=settings]").click()');
 await until(child+'.DovePanelInfo().page==="settings"');
 a.equal(await js(child+'.DovePanelInfo().edgeDefault'),2);
 for(const [width,index,value] of [[620,2,0],[420,3,1],[330,1,2],[330,1,2],[560,2,0],[620,1,2]]){
  await size(width,510);
  const field=child+'.document.querySelector("#cameraEdgeDefault button:nth-child('+index+')")';
  await js(child+'.focus();'+field+'.focus()');
  a(await js('document.activeElement===document.querySelector("#module-camera")'));
  await key(' ',{code:'Space',windowsVirtualKeyCode:32});await wait(125);
  const result=await js('((w,t)=>({value:w.DovePanelInfo().edgeDefault,focus:w.document.activeElement===t,active:t.getAttribute("aria-pressed"),count:t.parentElement.querySelectorAll("[aria-pressed=true]").length,over:w.document.documentElement.scrollWidth-w.innerWidth}))('+child+','+field+')');
  edges.push({width,index,result});record();
  a.equal(result.focus,true);a.equal(result.value,value);a.equal(result.active,"true");a.equal(result.count,1);a(result.over<=0);
 }
 await shot('edge-final');console.log({panes:rows.length,edges:edges.length});
}).catch(e=>{console.error(e);process.exitCode=1;});
