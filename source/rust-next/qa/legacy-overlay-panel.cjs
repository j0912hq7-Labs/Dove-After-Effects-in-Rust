'use strict';
// Offline Chromium only. Reads the current panel, replacing only the demo
// transport's schema so that it matches the real current host definitions.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {dev,out}=require('../inventory/legacy-data.cjs'),{base,wasm,fixture}=require('../inventory/overlay-harness.cjs');
const {definitions,install}=require('../studio-test/catalog-tables.cjs'),{sha}=require('./legacy-plan.cjs');
const browserPath=process.env.DOVE_TEST_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pkg=process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core');
const panel=path.join(dev,'Dove'),origin='https://dove.invalid/';
const labels={flash:'闪白',leak:'漏光',glow:'柔光',slices:'切片',blur:'柔焦'};
async function exercise(browser){
 const sources={},cache=new Map(),errors=[],events=[],layouts=[],rust=wasm();
 const p=await browser.newPage({viewport:{width:330,height:660},offline:true});
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7000);
 await p.route('**/*',async r=>{
  const url=r.request().url(),name=url.slice(origin.length).split('?')[0];
  if(!url.startsWith(origin)||r.request().method()!=='GET'||name.includes('..')||
     !/^(?:index\.html|(?:js|css|wasm|img)\/[a-zA-Z0-9_./-]+)$/.test(name))return r.abort();
  const type={js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',webp:'image/webp',svg:'image/svg+xml',wasm:'application/wasm'}[name.split('.').at(-1)];
  if(!type||!fs.existsSync(path.join(panel,name)))return r.fulfill({status:404});
  if(!cache.has(name)){
   const data=fs.readFileSync(path.join(panel,name));sources[name]=sha(data);cache.set(name,data);
  }
  return r.fulfill({contentType:type,body:cache.get(name)});
 });
 await p.goto(origin+'index.html?preview=1');
 await p.waitForFunction(()=>window.DovePanelInfo?.().connected&&window.DoveDemoHost&&window.DoveOverlay50);
 await p.evaluate(install,definitions());
 await p.evaluate(()=>{
  const send=DoveDemoHost.request;window.edits=[];
  DoveDemoHost.request=function(action,data){
   if(action==='update')edits.push(JSON.parse(JSON.stringify({id:data.targetId,params:data.params})));
   return send.apply(this,arguments);
  };
 });
 const state=async()=>p.evaluate(()=>({params:DovePanelInfo().params,id:DoveStudioState().bound?.targetId,count:edits.length,write:edits.at(-1)}));
 const idle=async()=>{await p.waitForFunction(()=>!DoveStudioState().busy&&!DoveStudioState().editing);};
 const mode=p.locator('[data-overlay-mode]'),row=k=>p.locator('[data-param="'+k+'"]').first();
 const value=k=>row(k).locator('input.val'),dial=k=>row(k).locator('input[type=range]');
 const input=async(k,v,action='Enter')=>{const node=value(k);await node.click();await node.fill(String(v));await node.press(action);};
 const select=v=>mode.locator('[data-v="'+v+'"]').click();
 let type='',native;
 async function open(t){
  type=t;
  if(await p.evaluate(()=>DovePanelInfo().page==='adjust'))await p.locator('[data-page=library]').first().click();
  await p.locator('#cardSearch').fill('fx-'+t);
  if(!await p.locator('[data-card="fx-'+t+'"]').count())await p.locator('#cardSearch').fill(labels[t]);
  await p.locator('[data-card="fx-'+t+'"]').first().click();
  await p.waitForFunction(k=>DoveStudioState().bound?.preset===k&&!DoveStudioState().busy,'fx-'+t);
  if(await p.evaluate(()=>DovePanelInfo().page!=='adjust'))await p.locator('[data-page=adjust]').first().click();
  await mode.waitFor();await idle();
  A.equal(await mode.getAttribute('data-overlay-mode'),t);
  const now=await state();A.ok(!('response50' in now.params));
  native=fixture(t,{rust,n:now.params.durationFrames,amount:now.params.amount,extra:now.params});
  return now;
 }
 async function edit(label,trigger,expected={},changes=1){
  await idle();const before=await state();await trigger();
  if(changes)try{await p.waitForFunction(n=>edits.length>n,before.count);}
  catch(e){throw Error([type,label,JSON.stringify(await state()),JSON.stringify(errors),e.message].join(' '));}
  await idle();const now=await state();
  A.equal(now.id,before.id,label+' target');A.equal(now.count-before.count,changes,label+' count');
  let reply=before.params;
  if(changes){
   A.equal(now.write.id,before.id);
   reply=native.put(now.write.params).params;
   for(const [k,v] of Object.entries(now.write.params))if(k in reply)A.deepEqual(reply[k],v,label+' host '+k);
   A.ok(!native.layer.comment.includes('_doveOverlay50'));
  }
  for(const [k,v] of Object.entries(expected)){
   A.deepEqual(now.params[k],v,label+' panel '+k);
   A.deepEqual(reply[k],v,label+' reply '+k);
  }
  events.push({type,label,changes,expected,values:now.params});return now;
 }
 async function layout(width,height){
  await p.setViewportSize({width,height});await idle();
  const group=p.locator('.group:has([data-overlay-mode])').first();
  const issues=await group.evaluate(g=>{
   const box=g.getBoundingClientRect(),problems=[];
   for(const el of g.querySelectorAll('button,input,label')){
    const b=el.getBoundingClientRect();if(!b.width||!b.height)continue;
    if(b.left<box.left-3||b.right>box.right+3||b.left<0||b.right>innerWidth+1)problems.push([el.tagName,el.textContent,b.x,b.width,box.x,box.width]);
   }
   return problems;
  });
  A.deepEqual(issues,[],type+' layout '+width);layouts.push({type,width,height});
 }
 for(const t of base){
  const first=await open(t),amount=first.params.amount;
  await edit('启用 5.0',()=>select(1),{response50:1,intensity50:100,amount});
  A.equal(await dial('intensity50').getAttribute('max'),'200');
  A.equal(await dial('amount').count(),0);
  await layout(280,570);await layout(420,720);await layout(330,660);
  await edit('同档不重写',()=>select(1),{response50:1},0);
  await edit('强度输入',()=>input('intensity50',173),{intensity50:173,amount});
  await edit('强度双击复位',async()=>{
   const n=dial('intensity50');await n.scrollIntoViewIfNeeded();const b=await n.boundingBox();
   await n.dblclick({position:{x:7+(b.width-14)*.865,y:b.height*.5}});
  },{intensity50:100});
  await edit('强度上限',()=>input('intensity50',200),{intensity50:200});
  if(t==='blur'){
   A.equal(await dial('blur50').getAttribute('max'),'300');
   await edit('键入模糊',()=>input('blur50',299,'Tab'),{blur50:299});
   await edit('模糊拖动',async()=>{
    const n=dial('blur50');await n.scrollIntoViewIfNeeded();
    const b=await n.boundingBox(),y=b.y+b.height*.5;
    await p.mouse.move(b.x+b.width-6,y);await p.mouse.down();await p.mouse.move(b.x+b.width*.41,y,{steps:12});await p.mouse.up();
   },{intensity50:200});
   const drag=(await state()).params.blur50;A.ok(drag>75&&drag<170);
   await edit('倍率上限',()=>input('blur50',300),{blur50:300});
   await edit('模糊方向',()=>p.locator('.group:has([data-overlay-mode])').getByRole('button',{name:'纵向',exact:true}).click(),{style50:2});
  }
  if(t==='leak')await edit('角度下限',()=>input('angle50',-180),{angle50:-180});
  if(t==='slices'){
   await edit('切片上限',()=>input('count50',24),{count50:24});
   await edit('种子',()=>input('seed50',98),{seed50:98});
  }
  const active=await state();
  await edit('切回普通',()=>select(0),{response50:0,intensity50:200,amount});
  await edit('普通强度',()=>input('amount',37),{amount:37,intensity50:200});
  await edit('恢复 5.0',()=>select(1),{...active.params,amount:37});
  await edit('5.0 归零',()=>input('intensity50',0),{amount:37,intensity50:0});
  A.equal(native.valueAt(0,Math.floor(active.params.durationFrames/2)),0);
  await edit('恢复普通值',()=>select(0),{amount:37,response50:0});
  A.deepEqual(errors,[]);
 }
 const writes=await p.evaluate(()=>edits.length);
 await p.close();return {sources,events,layouts,writes,errors,engine:rust.sha256};
}
async function main(){
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 const browser=await require(pkg).chromium.launch({headless:true,executablePath:browserPath,args:['--mute-audio','--disable-background-networking','--disable-sync','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND','--renderer-process-limit=1']});
 try{
  const q=await exercise(browser);
  if(!process.argv.includes('--dry')){
   const scope='隔离 Chromium 运行开发面板。传输为演示夹具，逐次将实际提交值送至隔离 Wasm 与 JSX 模拟宿主回读。未连接 AE。';
   const report=JSON.stringify({scope,browser:browser.version(),...q},null,2)+'\n';
   const target=path.join(out,'五卡调节-'+sha(report).slice(0,12)+'.json');
   if(fs.existsSync(target))A.equal(fs.readFileSync(target,'utf8'),report);
   else fs.writeFileSync(target,report,{flag:'wx'});
   console.log(target);
  }
  console.log({events:q.events.length,writes:q.writes,layouts:q.layouts.length,errors:q.errors});
 }finally{await browser.close();}
}
module.exports={exercise};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});

