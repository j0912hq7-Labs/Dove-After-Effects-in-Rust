'use strict';
// Headless UI test. Never load the CEP entry point or a user browser profile.
// Native property operations are provided by our in-memory fixture. The Wasm
// kernel, panels, selection handling and stylesheets are the product files.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {scene,kernel,plan,copy}=require('./legacy-keyframes-fixture.cjs');
const {dev,out}=require('../inventory/legacy-data.cjs');
const {sha}=require('./legacy-plan.cjs');
const browserPath=process.env.DOVE_TEST_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pkg=process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core');
const {chromium}=require(pkg);
const scripts=['curve-model','curve-view','keyframe-actions','keyframe-panel'].map(x=>'js/'+x+'.js');
const styles=['dove','studio','audio-near','keyframe-actions'].map(x=>'css/'+x+'.css');
const file=x=>path.join(dev,'Dove',x);
async function examine(browser,wasm,width,height=640){
 const h=scene(),p=h.add([[0,0],[0.2,36],[0.4,100]]);
 const all=copy(p.keys),commands=[],errors=[],writes=[],screens=[];
 const page=await browser.newPage({viewport:{width,height},offline:true});
 page.setDefaultTimeout(3200);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='https://dove.invalid/'?
  r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh"><meta charset="utf-8"><title>曲线面板离线校验</title><body class="dove-unified studio" data-module="transition"><main class="stage"><section class="page is-active" id="page-curves"></section></main></body></html>'}):r.abort());
 await page.goto('https://dove.invalid/');
 await page.exposeFunction('doKeyframe',(action,payload)=>{
  commands.push(action);
  if(['keyframeApply','keyframeBake','keyframeRestore','keyframeRemove'].includes(action))writes.push(action);
  try{return {v:h.send(action,payload)};}
  catch(e){return {code:e.code,message:e.message};}
 });
 await page.exposeFunction('doRust',input=>{commands.push('rust.'+input.action);return plan(wasm,input);});
 await page.evaluate(()=>{
  window.DoveStudioState=()=>({});
  window.DoveTransport={unsettled:()=>[],async request(action,payload){
   const r=await window.doKeyframe(action,payload);
   if(r.message)throw Object.assign(Error(r.message),{code:r.code});return r.v;
  }};
  window.DoveRust={keyframes:input=>window.doRust(input)};
 });
 for(const x of styles)await page.addStyleTag({path:file(x)});
 for(const x of scripts)await page.addScriptTag({path:file(x)});
 const info=()=>page.evaluate(()=>window.DoveKeyframePanel.info());
 const trigger=async(button,expect)=>{
  const b=typeof button==='string'&&button.startsWith('#')?page.locator(button):page.getByRole('button',{name:button,exact:true});
  A.equal(await b.isDisabled(),false,button+' disabled '+(await info()).feedback);
  await b.click();await page.waitForFunction(()=>!window.DoveKeyframePanel.info().busy);
  const r=await info();A.match(r.feedback,expect,button+' '+r.feedback);return r;
 };
 const inspect=()=>trigger('读取所选关键帧',/已读取/);
 const verify=async stage=>{
  const view=await page.evaluate(()=>{
   const p=document.getElementById('page-curves'),s=document.querySelector('.kf-panel'),target=s.getBoundingClientRect();
   return {page:[p.clientWidth,p.scrollWidth],width:[s.clientWidth,s.scrollWidth],
    buttons:[...s.querySelectorAll('.kf-tools button,.kf-bake-buttons button')].map(b=>{
     const r=b.getBoundingClientRect();return {label:b.innerText,width:r.width,height:r.height,overflow:r.left<target.left-1||r.right>target.right+1||b.scrollWidth>b.clientWidth+1};
    })};
  });
  A.equal(view.buttons.length,5);A.ok(view.page[1]<=view.page[0]+1);A.ok(view.width[1]<=view.width[0]+1);
  for(const b of view.buttons)A.ok(!b.overflow&&b.height>=27&&b.width>=50,JSON.stringify(b));
  screens.push({stage,...view});
 };
 await page.getByRole('button',{name:'AE 关键帧',exact:true}).click();
 for(const op of ['copy','paste','bake','restore'])A.equal(await page.locator('#kf-'+op).isDisabled(),true);
 await inspect();
 await verify('loaded');
 const c=await trigger('#kf-copy',/已按 65/);A.equal(c.curve.length,65);
 const r=await trigger('#kf-reverse',/反向/);A.ok(Math.abs(r.curve[32][1]-.64)<1e-6);
 A.deepEqual(copy(p.keys),all);A.equal(p.expression,'');A.equal(writes.length,0);
 await trigger('#kf-paste',/已粘贴到 1/);
 A.ok(p.expressionEnabled);A.deepEqual(copy(p.keys),all);
 const applied=p.expression;
 await trigger('#kf-bake',/已烘焙 1 项属性，共 13 个采样点/);
 A.equal(p.numKeys,13);A.ok(!p.expressionEnabled);A.ok(p.expression.startsWith('value; // DOVE_BAKED_V1'));
 A.equal(await page.locator('#kf-bake').isDisabled(),true);
 await verify('baked');
 await page.locator('.kf-bake-buttons').scrollIntoViewIfNeeded();
 const image=await page.screenshot();
 const screenshot=path.join(out,'关键帧面板-离线-'+width+'x'+height+'-'+sha(image).slice(0,10)+'.png');
 if(!fs.existsSync(screenshot))fs.writeFileSync(screenshot,image,{flag:'wx'});
 A.equal(sha(fs.readFileSync(screenshot)),sha(image));
 h.reload();await inspect();
 await trigger('#kf-restore',/已还原 1 项属性/);
 A.deepEqual(copy(p.keys),all);A.equal(p.expression,applied);A.ok(p.expressionEnabled);
 await trigger('移除德芙曲线',/已恢复 1 项属性/);A.equal(p.expression,'');A.deepEqual(copy(p.keys),all);
 await trigger('#kf-bake',/已烘焙 1 项属性/);
 p.keys[1].v+=1;
 const changed=copy(p.keys);
 await inspect();A.ok((await page.locator('.kf-result').innerText()).includes('手改'));
 A.equal(await page.locator('#kf-restore').isDisabled(),true);
 A.deepEqual(copy(p.keys),changed);await verify('conflict');
 A.deepEqual(writes,['keyframeApply','keyframeBake','keyframeRestore','keyframeRemove','keyframeBake']);A.deepEqual(errors,[]);
 await page.close();
 return {width,height,screens,commands,errors,writes,handEditsPreserved:true,image:path.basename(screenshot),sha:sha(fs.readFileSync(screenshot))};
}
async function main(){
 const wasm=kernel(),browser=await chromium.launch({executablePath:browserPath,headless:true,args:[
  '--mute-audio','--disable-background-networking','--disable-sync','--disable-default-apps',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--renderer-process-limit=1']});
 try{
  const results=[];
  for(const [w,h] of [[300,640],[330,660],[420,720],[440,640],[520,640],[560,640],[620,414],[620,750],[900,800]])results.push(await examine(browser,wasm,w,h));
  const sources=scripts.concat(styles).map(x=>[x,sha(fs.readFileSync(file(x)))]);
  const report={scope:'隔离无头浏览器，产品界面和 Rust Wasm，宿主为内存属性夹具。无 AE、CEP 或用户工程。',browser:browser.version(),sources,results};
  const data=JSON.stringify(report,null,2)+'\n';
  const target=path.join(out,'关键帧面板-离线-'+sha(data).slice(0,10)+'.json');
  if(!fs.existsSync(target))fs.writeFileSync(target,data,{flag:'wx'});
  A.equal(fs.readFileSync(target,'utf8'),data);console.log(target);
  console.log(results.map(x=>[x.width,x.commands.length,x.writes.length,x.screens.length, x.errors.length]));
 }finally{await browser.close();}
}
module.exports={examine};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});

