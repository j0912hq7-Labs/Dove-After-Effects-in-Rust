'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('./edge.cjs').run(async p=>{
  const {js,size,wait,key,type,call,mouse,rect,click,until,shot}=p;
  const out={browser:p.browserVersion,source:'DoveDemoHost, production window picker and softness control',checks:[]};
  const query='.focus-controls [data-param="softness"] input.val';
  const save=()=>fs.writeFileSync(path.join(p.evidence,'window.json'),JSON.stringify(out,null,2)+'\n');
  async function check(name,expr,want=true) {
    const got=await js(expr);
    assert.deepEqual(got,want,name+': '+JSON.stringify(got));
    out.checks.push({name,got}); save();
  }
  await size(620,414);
  await js('window.calls=[];window.beforeWindow=DoveDemoHost.request;DoveDemoHost.request=function(a,q){if(a==="update")calls.push(q.params);return beforeWindow.apply(this,arguments)}');
  await require('./legacy-window.cjs')(p);
  await until('DovePanelInfo().bound && !DovePanelInfo().progress && !DoveStudioState().busy');
  if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
  await wait(350);
  await shot('window-initial');
  await check('bound to pip','DoveStudioState().bound.preset','pip');
  await check('five real controls','[...document.querySelectorAll(".focus-controls [data-param]")].map(e=>e.dataset.param)',['master','winSize','winHold','winZoom','softness']);
  await check('one feather control','document.querySelectorAll("#groups [data-param=softness]").length',1);
  await check('feather label','document.querySelector("[data-param=softness] input.val").getAttribute("aria-label")','窗口羽化 数值');
  await check('shape selector preserved','[...document.querySelectorAll(".group .seg")].some(e=>e.innerText.includes("圆形") && e.innerText.includes("圆角"))');
  await check('window picker visible','!!document.querySelector(".shot-picker.is-window").getClientRects().length');
  await check('first-screen feather','document.querySelector("[data-param=softness]").getBoundingClientRect().bottom<=document.querySelector("#page-adjust").getBoundingClientRect().bottom');
  await js('document.querySelector(".shot-picker").closest(".group").setAttribute("data-window-test","")');
  await click('[data-window-test] .studio-disclosure');
  await check('folded','!document.querySelector(".shot-picker").getClientRects().length');
  await click('.studio-locate');
  await check('locator restores folded picker','document.activeElement.classList.contains("shot-picker") && !!document.querySelector(".shot-picker").getClientRects().length');
  await check('selector still present','document.querySelectorAll("[data-window-test] .seg").length',2);
  await shot('window-picker');
  await click('.shot-picker.is-window canvas');
  await until('DovePanelInfo().frames',3500);
  const before=await js('DovePanelInfo().params');
  await check('read image does not write','calls.length',0);
  const pos=await rect('.shot-picker.is-window canvas');
  const goal={x:pos.x+pos.w*.16,y:pos.y-pos.h*.16};
  await mouse('mouseMoved',pos,{buttons:0,button:'none'});await mouse('mousePressed',pos);
  await mouse('mouseMoved',goal);await mouse('mouseReleased',goal);
  await wait(250);await until('!DoveStudioState().busy');
  await check('window position once','calls.length',1);
  const placed=await js('DovePanelInfo().params');
  assert.ok(Math.abs(placed.winX-66)<1 && Math.abs(placed.winY-34)<1 && placed.winX!==before.winX && placed.winY!==before.winY,JSON.stringify({x:placed.winX,y:placed.winY}));
  await shot('window-placed');
  for (const value of [0,37,100]) {
    await click(query);await js('document.activeElement.select()');await type(String(value));await key('Enter');
    await wait(175);await until('!DoveStudioState().busy');
    await check('committed feather '+value,'DoveDemoHost.comp.layers[0].params.softness',value);
    await check('only softness '+value,'Object.keys(calls.at(-1))',['softness']);
    await check('retained geometry '+value,'[DovePanelInfo().params.winX,DovePanelInfo().params.winY]',[placed.winX,placed.winY]);
  }
  await check('four writes and no extra','calls.length',4);
  await js('document.getElementById("page-adjust").scrollTop=0');
  for (const [w,h] of [[330,660],[420,720],[520,640],[620,414],[900,780]]) {
    await size(w,h);
    await check('width '+w,'document.getElementById("page-adjust").scrollWidth<=document.getElementById("page-adjust").clientWidth');
    await shot('window-'+w);
  }
  await check('no guard lock','!DoveKernel.locked()');
  out.writes=await js('calls');out.errors=p.errors;save();
  console.log('PIP',out.checks.length,'checks',out.writes);
}).catch(e=>{console.error(e);process.exitCode=1;});
