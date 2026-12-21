'use strict';
// Count user-facing activations and mode switches. Simulated composition,
// read-only synthetic proof images. The waits separate observable states,
// not elapsed native host timings. Never connect to CEP.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {fixture}=require('./proof.cjs');
function observe(){
 const requests=[],input=[],scroll=[];
 window.workflow={input,requests,scroll};
 // Give signalApplied the same navigation guard as a connected reader.
 // No host pixels or native writes. The track itself remains the demo host.
 window.DoveRawView={clear(){},keep(){},capture(){return Promise.resolve(null);}};
 const host=DoveDemoHost.request;
 DoveDemoHost.request=function(action,q){
  if(!['read','status','selected'].includes(action)){
   requests.push({action,id:q.targetId??null,master:q.params?.master??null,...(action==='stack'?{payload:q}:{})});
  }
  if(action==='stack'&&workflow.rejectStack)return new Promise((_,reject)=>setTimeout(()=>
   reject(Object.assign(Error('测试柔光回滚'),{code:'DEMO_ROLLBACK',rolledBack:true})),260));
  return host.apply(this,arguments);
 };
 const name=e=>e.closest('[data-card]')?.dataset.card||e.closest('[data-page]')?.dataset.page||
   e.closest('[data-param]')?.dataset.param||e.closest('button')?.id||e.id||e.className;
 document.addEventListener('pointerdown',e=>input.push({kind:'pointer',target:name(e.target),x:e.clientX,y:e.clientY,trusted:e.isTrusted}),true);
 document.addEventListener('keydown',e=>input.push({kind:'keyboard',key:e.key,trusted:e.isTrusted}),true);
 document.addEventListener('beforeinput',e=>{
  if(e.target.matches('input.val'))input.push({kind:'typing',target:name(e.target),trusted:e.isTrusted});
 },true);
 document.addEventListener('scroll',e=>{
  const target=e.target;
  if(target.id==='page-library'||target.id==='page-adjust')scroll.push({target:target.id,top:target.scrollTop});
 },true);
}
function targetState(selector){
 const el=document.querySelector(selector);
 if(!el)return null;
 const rect=el.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
 const displayed=el.contains(document.elementFromPoint(x,y));
 return {x,y,displayed};
}
function topState(){
 const selectors=['#pageTitle','#chip','#studioAddGlow','.studio-instance'];
 const controls=selectors.map(selector=>{
  const v=document.querySelector(selector),r=v.getBoundingClientRect();
  return {selector,left:r.left,right:r.right,width:r.width,height:r.height,scroll:v.scrollWidth,client:v.clientWidth,
   visible:v.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),label:v.textContent,title:v.title};
 });
 return {controls,scope:document.querySelector('.studio-scope').textContent,
  pointer:document.querySelector('.studio-frame').textContent,page:document.body.dataset.studioPage};
}
function geometry(layout,width,id){
 const controls=layout.controls;
 a.equal(layout.page,'adjust'); a.equal(layout.pointer,'指针 120 帧');
 a.equal(layout.scope,'原范围');  // Demo host omits per-instance scope.
 for(let i=0;i<controls.length;i++){
  const c=controls[i];
  a(c.visible&&c.left>0&&c.right<width&&c.width>12&&c.height>11,JSON.stringify(c));
  if(i)a(controls[i-1].right<c.left,'overlap '+c.selector);
  if(i!==1)a(c.scroll<=c.client+1,'clipped '+c.selector);
 }
 a(controls[1].width>=80);a.equal(controls[3].label,'闪白 · #'+id);
 a(controls[2].title.includes('指针 120 帧')&&controls[2].title.includes('全画面'));
}
const ready='!DoveStudioState().busy&&!DovePanelInfo().progress&&DovePanelInfo().page==="adjust"';
const shortcut='document.getElementById("studioAddGlow")',available='!'+shortcut+'.hidden&&!'+shortcut+'.disabled';
async function boot(p,width,height,reload){
 const {js,until,size,click,key,type,wait}=p;
 if(reload)await p.reload();
 await size(width,height);
 await until('DoveStudioState().frame!==null&&!DoveStudioState().bound&&!DoveStudioState().busy');
 await wait(250);
 await js('DoveDemoHost.comp.time=5;window.dispatchEvent(new Event("focus"))');
 await wait(180);
 if(await js('DoveStudioState().frame!==120'))await js('window.dispatchEvent(new Event("focus"))');
 await until('DoveStudioState().frame===120');
 if(await js('DovePanelInfo().frames0!==12')){
  await click('#frames');await js('document.activeElement.select()');await type('12');await key('Enter');
  await until('DovePanelInfo().frames0===12');
 }
 await js('document.getElementById("page-library").scrollTop=0;('+observe.toString()+')()');
 a(await js(shortcut+'.hidden'));
}
async function failureCases(p,report){
 const {js,until,click,key,type,rect,mouse,wait}=p;
 const checkpoint=async name=>{
  await until(ready);
  const got=await js('({id:DovePanelInfo().bound,preset:DoveStudioState().bound.preset,master:DovePanelInfo().params.master,'+
   'stack:DovePanelInfo().stack.length,requests:workflow.requests.filter(q=>q.action==="stack").length,'+
   'updates:workflow.requests.filter(q=>q.action==="update").length})');
  report.checks.push({name,...got}); return got;
 };
 await boot(p,330,660,true);
 await js('cardSearch.value="闪白";cardSearch.dispatchEvent(new Event("input"))');
 await click('[data-card="flash"]');
 await until(ready+'&&'+available);
 await click('.focus-controls [data-param="master"] input.val');
 await js('document.activeElement.select()');await type('5');await key('Enter');
 await until(ready+'&&DovePanelInfo().params.master===5&&'+available);
 const before=await checkpoint('before');
 a.equal(before.master,5);a.equal(before.updates,1);a.equal(before.requests,0);
 a.equal(before.stack,1);
 await js('workflow.rejectStack=true;window.workflow.actual=DoveStudioState');
 const inject=async patch=>js('window.DoveStudioState=()=>{const s=workflow.actual();'+patch+';return s};DoveStudio.refresh()');
 for(const patch of ['s.projectKey="reopened"','s.session="next"','s.selection="changed"','s.frame++',
  's.revision++','s.bound.targetId++','s.bound.uid="changed"','s.bound.sig="new"']){
  const point=await rect('#studioAddGlow');
  await mouse('mousePressed',point); await inject(patch); await wait(55);
  await mouse('mouseReleased',point); await inject('');await wait(55);
  a.deepEqual(await checkpoint(patch),before,patch);
 }
 for(const patch of ['s.locked=true','s.uncertain=true','s.busy=true','s.editing=true','s.outside=true',
  's.compId++','s.bound.active=false','s.bound.scope={mode:"layer"}','s.bound.fx="glow"','s.bound.roto=true']){
  await inject(patch);await until('!('+available+')');
  await js(shortcut+'.click()');
  await inject('');await until(available);a.deepEqual(await checkpoint(patch),before);
 }
 await js(shortcut+'.focus()');
 await key('Enter',{autoRepeat:true,text:'\r'});
 a.deepEqual(await checkpoint('held Enter'),before);
 await click('#studioAddGlow',{clickCount:2});
 a.deepEqual(await checkpoint('second half of double click'),before);
 await click('#studioAddGlow');
 await until('DoveStudioState().busy&&'+shortcut+'.disabled');
 await js(shortcut+'.click()');
 await until('!errorBar.hidden&&errorCode.textContent==="DEMO_ROLLBACK"&&'+available);
 a.deepEqual(await checkpoint('rolled back after request, second click while busy'),{...before,requests:1});
 a(await js('errorText.textContent.includes("已恢复原样")'));
 await p.shot('quick-glow-rollback-330');
 await click('#errorClose');
 await js('workflow.rejectStack=false;'+shortcut+'.focus()');
 a(await js('document.activeElement==='+shortcut));
 await key('Enter',{text:'\r'});
 await until(ready+'&&DovePanelInfo().fx==="glow"&&'+shortcut+'.hidden');
 const retry=await checkpoint('explicit retry with Enter');
 a.equal(retry.requests,2); a.equal(retry.stack,2); a.equal(retry.updates,1);
 a.equal(await js('cardSearch.value'),'闪白');
 await click('#layers .layer-chip:not(.is-current)');
 await until(ready+'&&DovePanelInfo().bound==='+before.id+'&&'+available);
 a.deepEqual(await checkpoint('reselect previous flash'),{...before,requests:2,stack:2});
 await js('localStorage.setItem("dove.settings.next",JSON.stringify({...JSON.parse(localStorage.getItem("dove.settings.next")||"{}"),classicExtras:false}))');
 await boot(p,330,660,true);
 await click('[data-card="flash"]');await until(ready);
 a(await js(shortcut+'.hidden&&!document.querySelector("[data-card=fx-glow]")'));
 report.checks.push({name:'classic extra intentionally hidden',hidden:true});
 console.log(report.checks.length,'workflow safety checks');
}
require('./edge.cjs').run(async p=>{
 const {js,until,click,key,type,rect,mouse,wait}=p;
 const report={browser:p.browserVersion,source:'Simulated 24 fps demo clock, navigation via a capture stub, synthetic numbered proof charts, no native writes.',cases:[],checks:[]};
 const save=()=>fs.writeFileSync(path.join(p.evidence,'workflow.json'),JSON.stringify(report,null,2)+'\n');
 for(const [width,height]of [[330,660],[620,414],[420,611],[520,720],[900,800]])for(const quick of [true,false]){
  await boot(p,width,height,report.cases.length);
  const gates=[],actions=[];
  const gate=async(label,expr)=>{
   await until(expr);
   gates.push(label);
  };
  async function press(label,selector,hold=false){
   const prior=await js('('+targetState.toString()+')('+JSON.stringify(selector)+')');
   a(prior,'missing '+selector);
   const point=await rect(selector,!prior.displayed);
   const hit=await js('('+targetState.toString()+')('+JSON.stringify(selector)+')');
   a(hit?.displayed,'cannot reach '+selector);
   actions.push({label,selector,requiresReposition:!prior.displayed,x:Math.round(point.x),y:Math.round(point.y)});
   await mouse('mouseMoved',point,{button:'none',buttons:0});await mouse('mousePressed',point);
   if(hold)return ()=>mouse('mouseReleased',point);
   await mouse('mouseReleased',point);
  }
  await press('添加闪白','[data-card="flash"]');
  await gate('闪白已绑定',ready+'&&DoveStudioState().bound?.preset==="flash"');
  const original=await js('DovePanelInfo().bound');
  await until(available);
  const layout=await js('('+topState.toString()+')()');
  if(quick)await p.shot('quick-glow-'+width+'x'+height);
  geometry(layout,width,original);
  if(quick) await press('叠加柔光','#studioAddGlow');
  else {
   await press('返回转场库','[data-page="library"]');
   await until('DovePanelInfo().page==="library"');
   await press('叠加柔光','[data-card="fx-glow"]');
  }
  await gate('两层都存在',ready+'&&DovePanelInfo().fx==="glow"&&DovePanelInfo().stack.length===2');
  await until(shortcut+'.hidden');
  await press('选回闪白','#layers .layer-chip:not(.is-current)');
  await gate('回到原闪白层',ready+'&&DovePanelInfo().bound==='+original);
  await press('精确输入主强度','.focus-controls [data-param="master"] input.val');
  const selected=await js('document.activeElement.selectionStart===0&&document.activeElement.selectionEnd===document.activeElement.value.length');
  if(!selected)await key('a',{code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
  await type('5');await key('Enter');
  await gate('同一层已更新',ready+'&&DovePanelInfo().bound==='+original+'&&DovePanelInfo().params.master===5');
  await js('('+fixture.toString()+')(120,24)');
  await until('!document.getElementById("studioOriginal").disabled');
  a(await js('studioProofExperiment.confirm(120)'));
  const release=await press('按住看同帧原片','#studioOriginal',true);
  await gate('已见同帧原片','document.getElementById("studioFrameLabel").textContent==="原片 · 120 帧"');
  await release();
  await until('document.querySelector(".studio-overlay").hidden');
  await press('启动短循环','#studioLoop');
  await gate('12 帧已就绪','document.getElementById("studioFrameLabel").textContent.startsWith("循环")');
  await key('Home');
  await until('document.getElementById("studioFrameLabel").innerText==="逐帧 · 120 帧"');
  await key('ArrowRight');
  await until('document.getElementById("studioFrameLabel").innerText==="逐帧 · 121 帧"');
  await key('Escape');
  await until('document.querySelector(".studio-overlay").hidden');
  await wait(80);
  const data=await js('({...workflow,reads:studioProofExperiment.replies.map(q=>({frame:q.frame,original:q.original})),writes:studioProofExperiment.writes,stack:DovePanelInfo().stack})');
  const modes=[],pointer=[];
  for(const event of data.input){
   a(event.trusted,'only genuine browser dispatch is counted');
   const mode=event.kind==='pointer'?'pointer':'keyboard';
   if(modes.at(-1)!==mode)modes.push(mode);
   if(event.kind==='pointer')pointer.push(event);
  }
  a.equal(pointer.length,quick?6:7);a.equal(data.stack.length,2);a.equal(data.writes.length,0);
  const stack=data.requests.filter(q=>q.action==='stack'); a.equal(stack.length,1);
  a.equal(stack[0].payload.fx,'glow');a.equal(stack[0].payload.expect.time,5);
  if(!quick)a.deepEqual(stack[0],report.cases.at(-1).requests.find(q=>q.action==='stack'));
  a.equal(data.reads.filter(q=>!q.original).length,11);
  a.equal(data.reads.filter(q=>q.original).length,1);
  a.equal(data.requests.filter(q=>q.action==='update'&&q.id===original&&q.master===5).length,1);
  const trajectory=pointer.slice(1).reduce((v,q,i)=>v+Math.hypot(pointer[i].x-q.x,pointer[i].y-q.y),0);
  const result={width,height,quick,layout,presses:pointer.length,modeSwitches:modes.length-1,scrollToTarget:actions.filter(v=>v.requiresReposition).length,
   straightLinePixels:Math.round(trajectory),gates,actions,modes,selectAllRequired:!selected,...data};
  report.cases.push(result);
  console.log(width,height,result.presses,'presses',result.modeSwitches,'mode switches',result.scrollToTarget,'scrolls',result.gates.length,'gates');
  save();
 }
 await failureCases(p,report);
 save();
}).catch(err=>{console.error(err);process.exitCode=1;});
