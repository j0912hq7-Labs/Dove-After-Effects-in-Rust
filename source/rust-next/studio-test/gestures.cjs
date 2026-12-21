'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const master='.focus-controls [data-param="master"]', flash='.focus-controls [data-param="flash"]';
function instrument() {
  const request = DoveDemoHost.request;
  window.studioExperiment = {writes:[],inputs:[],views:[],cancelled:[],edits:[]};
  DoveDemoHost.request = function (action,payload) {
    if (action==='update') studioExperiment.writes.push({
      target:payload.targetId,comp:payload.compId,params:payload.params,
      time:performance.now(),inInput:DoveStudioState().editing
    });
    return request.apply(this, arguments);
  };
  document.addEventListener('dove-cancel',e=>studioExperiment.cancelled.push({
    at:performance.now(),param:e.target.closest('.row').dataset.param,handled:e.defaultPrevented
  }),true);
  document.addEventListener('input',e=>{
    const row=e.target.closest('.row');
    if(e.target.type!=='range'||!row)return;
    const record={time:performance.now(),key:row.dataset.param,value:e.target.value};
    studioExperiment.inputs.push(record);
    requestAnimationFrame(()=>{
      record.raf=performance.now()-record.time;
      record.model=DovePanelInfo().params[record.key];
      record.display=row.querySelector('input.val').value;
    });
  },true);
  document.addEventListener('click',e=>{
    const card=e.target.closest('[data-card]');
    if(!card)return;
    const view={id:card.dataset.card,at:performance.now()};
    studioExperiment.views.push(view);
    requestAnimationFrame(()=>{
      view.raf=performance.now()-view.at;
      view.prompt=document.getElementById('progressText').innerText;
      view.busy=card.classList.contains('is-busy');
    });
  },true);
}
require('./edge.cjs').run(async p=>{
  const {js,size,wait,key,type,call,mouse,rect,click,until,shot}=p;
  const out={browser:p.browserVersion,source:'DoveDemoHost, direct mouse and keyboard CDP events; no native project',checks:[]};
  const write=async()=>{
    out.experiment=await js('studioExperiment');
    fs.writeFileSync(path.join(p.evidence,'gestures.json'),JSON.stringify(out,null,2)+'\n');
  };
  const state=()=>js('({master:DovePanelInfo().params.master,flash:DovePanelInfo().params.flash,'+
    'editing:DoveStudioState().editing,busy:DoveStudioState().busy,bound:DovePanelInfo().bound,'+
    'calls:studioExperiment.writes.length,error:document.querySelector("#errorBar").hidden?"":document.querySelector("#errorText").textContent})');
  const expect=async(name,exp)=>{
    await wait(125);await until('!DoveStudioState().busy');
    const got=await state();
    await write();
    assert.equal(got.error,'',name);
    assert.equal(got.editing,false,name+': '+JSON.stringify(got));
    for (const [k,v] of Object.entries(exp)) assert.equal(got[k],v,name+' '+k+' '+JSON.stringify(got));
    out.checks.push({name,got});console.log(name,got.master,got.flash,got.calls);
  };
  const field=async(row,value,finish='Enter')=>{
    await click(row+' input.val');
    await js('document.activeElement.select()');
    if(value) await type(value);
    else await key('Backspace',{windowsVirtualKeyCode:8});
    if(finish) await key(finish);
  };
  const thumb=async(row)=>{
    const pos=await rect(row+' input[type=range]');
    const q=await js('(()=>{const e=document.querySelector('+JSON.stringify(row+' input[type=range]')+');'+
      'return {value:+e.value,min:+e.min,max:+e.max,step:+e.step,unit:e.title}})()');
    return {...pos,x:pos.x+(pos.w-12)*((q.value-q.min)/(q.max-q.min)-.5),q};
  };
  async function begin(row,dx,shift=true) {
    const origin=await thumb(row), modifiers=shift?8:0;
    await mouse('mouseMoved',origin,{button:'none',buttons:0,modifiers});
    await mouse('mousePressed',origin,{modifiers});
    const end={x:origin.x+dx,y:origin.y};
    await mouse('mouseMoved',end,{modifiers});
    return {origin,end,modifiers,release:()=>mouse('mouseReleased',end,{modifiers})};
  }
  await size(620,414);
  await js('('+instrument.toString()+')()');
  await click('[data-card=flash]');
  await until('DovePanelInfo().bound && !DovePanelInfo().progress && !DoveStudioState().busy');
  if (await js('DovePanelInfo().page!=="adjust"')) await click('[data-page=adjust]');
  await until('document.querySelector(".focus-controls [data-param=master] input.val")');
  await wait(450);
  const initial=await state(), target=initial.bound;
  assert.ok(initial.master===100 && initial.flash>0);
  await expect('initial',{master:100,calls:0});
  await field(master,'１３７');
  await expect('full-width numeric commit',{master:137,calls:1});
  await field(master,'155','Escape');
  await expect('Escape while typing',{master:137,calls:1});
  await field(master,'bad','Escape');
  await expect('invalid draft explicitly abandoned',{master:137,calls:1});
  assert.equal(await js('document.getElementById("studioMessage").hidden'),true);
  await field(master,'');
  await expect('empty input',{master:137,calls:1});
  await field(master,'3000');
  await expect('out of range',{master:137,calls:1});
  await field(master,'12x');
  await expect('malformed input',{master:137,calls:1});
  await field(master,'１２',false);
  await js('document.activeElement.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true,data:"１２"}));document.activeElement.blur()');
  await expect('unfinished composition',{master:137,calls:1});
  await field(master,'158',false);
  for (const [w,h,ratio] of [[330,660,1],[900,800,1.5],[620,414,1]]) {
    await size(w,h,ratio);
    assert.ok(await js('document.activeElement.matches(".focus-controls [data-param=master] input.val") && document.activeElement.value==="158" && DovePanelInfo().params.master===137'));
  }
  await key('Enter');
  await expect('resize preserves focused number',{master:158,calls:2,bound:target});
  await field(master,'158',false);
  await key('ArrowDown',{modifiers:8});await key('Enter');
  const step=(await thumb(master)).q.step;
  await expect('fine numeric arrow',{master:158-step,calls:3});
  let start=(await state()).master;
  let g=await begin(master,-36,true);await wait(85);
  const adjusted=(await state()).master;
  assert.ok(adjusted<start && adjusted>start-12,JSON.stringify({adjusted,start,origin:g.origin}));
  assert.equal((await state()).calls,3);
  await shot('fine-drag');
  await g.release();
  await expect('Shift drag writes only at release',{master:adjusted,calls:4});
  g=await begin(master,-42,true);await key('Escape');await g.release();
  await expect('Escape while Shift dragging',{master:adjusted,calls:4});
  g=await begin(master,-34,false);await wait(65);
  assert.ok((await state()).master < adjusted - 12);
  await key('Escape');
  await mouse('mouseMoved',{x:g.end.x-12,y:g.end.y}); await g.release();
  await expect('Escape suppresses native drag & late echo',{master:adjusted,calls:4});
  g=await begin(master,-28,true);
  await js('document.activeElement.dispatchEvent(new PointerEvent("pointercancel",{bubbles:true,pointerId:1,isPrimary:true}))');
  await g.release();
  await expect('primary pointer cancelled',{master:adjusted,calls:4});
  g=await begin(master,0,true);await g.release();
  await expect('unchanged gesture',{master:adjusted,calls:4});
  await field(flash,'68');
  await expect('edit second control',{master:adjusted,flash:68,calls:5});
  assert.equal(await js('document.querySelectorAll(".focus-controls .is-edited").length'),2);
  await js('window.discardedGroup=document.querySelector(".focus-controls")');
  await shot('group-edited');
  await click('.focus-controls .studio-reset');
  await expect('group reset with two edited controls',{master:100,flash:initial.flash,calls:6,bound:target});
  assert.equal(await js('DoveResetGroup(discardedGroup)'),false);
  await expect('detached group rejected',{master:100,flash:initial.flash,calls:6});
  await field(master,'110'); await expect('prepare double click',{master:110,calls:7});
  const t=await thumb(master);
  await mouse('mouseMoved',t,{buttons:0,button:'none'});
  for(const clickCount of [1,2]) {
    await mouse('mousePressed',t,{clickCount});
    await mouse('mouseReleased',t,{clickCount});
  }
  await expect('double click thumb',{master:100,calls:8});
  await field(master,'125');await expect('prepare single reset',{master:125,calls:9});
  await click(master+' .restore-param');
  await expect('single reset',{master:100,calls:10});
  let value=100;
  for(let i=0;i<20;i++){
    const dx=i%2?-26:26;
    g=await begin(master,dx,true);
    await wait(35);
    const mid=await state();
    assert.equal(mid.calls,10+i);
    assert.ok(mid.master!==value);
    value=mid.master;
    await g.release();
    await expect('fine gesture '+(i+1),{master:value,calls:11+i,bound:target});
  }
  await wait(120);
  await write();
  assert.ok(out.experiment.writes.every(w=>w.target===target && w.comp===1 && !w.inInput));
  const latest=out.experiment.inputs.slice(-20);
  assert.equal(latest.length,20);
  assert.ok(latest.every(x=>x.raf>=0 && x.model===Number(x.value)));
  const timings=latest.map(x=>x.raf).sort((a,b)=>a-b);
  out.firstFeedback={metric:'range input event to requestAnimationFrame observing same model value, ms',n:timings.length,
    median:(timings[9]+timings[10])/2,p95:timings[18],max:timings[19]};
  out.locked=await js('DoveKernel.locked()');
  out.errors=p.errors;
  await write();
  assert.equal(out.locked,false);
  console.log(out.firstFeedback);
}).catch(e=>{console.error(e);process.exitCode=1;});
