'use strict';
// Chromium-only interaction tests on a fresh offline origin. No project, CEP,
// operating-system desktop, native calls or installed panel are touched.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {dev,out}=require('../inventory/legacy-data.cjs');
const {definitions,install}=require('../studio-test/catalog-tables.cjs');
const {sha}=require('./legacy-plan.cjs');
const browserPath=process.env.DOVE_TEST_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pkg=process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core');
const {chromium}=require(pkg);
function source(){
 const read=f=>fs.readFileSync(path.join(dev,'inventory',f),'utf8');
 return read('heritage-ui.js').replace('/*__DATA__*/{}',()=>JSON.stringify(require('../inventory/heritage-schema.cjs')))
  .replace('/*__LAYOUT__*/',()=>read('heritage-layout.js')).replace('/*__PREVIEW__*/',()=>read('heritage-preview.js'));
}
const panel=path.join(dev,'Dove'),origin='https://dove.invalid/';
async function exercise(browser,templates){
 const sources={},cache=new Map(),errors=[],events=[],layouts=[];
 const p=await browser.newPage({viewport:{width:330,height:660},offline:true});
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(6200);
 await p.route('**/*',async r=>{
  const url=r.request().url(),name=url.slice(origin.length).split('?')[0];
  if(!url.startsWith(origin)||r.request().method()!=='GET'||name.includes('..')||
     !/^(?:index\.html|(?:js|css|wasm|img)\/[a-zA-Z0-9_./-]+)$/.test(name))return r.abort();
  const type={js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',webp:'image/webp',svg:'image/svg+xml',wasm:'application/wasm'}[name.split('.').at(-1)];
  if(!type||!fs.existsSync(path.join(panel,name)))return r.fulfill({status:404});
  if(!cache.has(name)){
   const data=templates&&name==='js/heritage.js'?Buffer.from(source()):fs.readFileSync(path.join(panel,name));
   sources[name]=sha(data);cache.set(name,data);
  }
  return r.fulfill({contentType:type,body:cache.get(name)});
 });
 await p.goto(origin+'index.html?preview=1');
 await p.waitForFunction(()=>window.DovePanelInfo?.().connected&&window.DoveDemoHost&&window.DoveHeritage);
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
 async function open(id){
  if(await p.evaluate(()=>DovePanelInfo().page==='adjust'))await p.locator('[data-page=library]').first().click();
  await p.locator('#cardSearch').fill(id);
  await p.locator('[data-card="fx-'+id+'"]').first().click();
  await p.waitForFunction(k=>DoveStudioState().bound?.preset===k&&!DoveStudioState().busy,'fx-'+id);
  if(await p.evaluate(()=>DovePanelInfo().page!=='adjust'))await p.locator('[data-page=adjust]').first().click();
  await p.locator('.studio-channel').first().waitFor();await idle();
  A.equal(await p.locator('.studio-channel').count(),8);
  return state();
 }
 const group=p.locator('.group:has(.studio-channel)'),dock=group.locator('[data-signal]');
 const tools=group.locator('.curve-chips').first();
 const row=k=>p.locator('[data-param="'+k+'"]').first();
 const dial=k=>row(k).locator('input[type=range]');
 const input=async (k,v,action='Enter')=>{
  const n=row(k).locator('input.val');await n.click();await n.fill(String(v));await n.press(action);
 };
 const press=name=>group.getByRole('button',{name,exact:true}).click();
 const edit=async(label,trigger,expected,count=1)=>{
  await idle();const prev=await state();await trigger();
  if(count)await p.waitForFunction(n=>edits.length>n,prev.count);
  await idle();const next=await state();
  A.equal(next.id,prev.id,label+' target');A.equal(next.count-prev.count,count,label+' count');
  if(count)A.equal(next.write.id,prev.id);
  for(const [k,v] of Object.entries(expected||{})){
   A.equal(next.params[k],v,label+' panel '+k);
   if(count)A.equal(next.write.params[k],v,label+' queued '+k);
  }
  events.push({label,count,id:prev.id,values:expected});
  return next;
 };
 async function layout(){
  const signs=await group.evaluate(g=>{
   const outer=g.getBoundingClientRect(),issues=[];
   for(const node of g.querySelectorAll('button,select,input,summary,label')){
    const b=node.getBoundingClientRect();
    if(!b.width||!b.height)continue;
    if(b.left<outer.left-1||b.right>outer.right+1||!['INPUT','SELECT'].includes(node.tagName)&&node.scrollWidth>node.clientWidth+1)
     issues.push([node.tagName,node.innerText,b.width,node.scrollWidth]);
   }
   return {w:innerWidth,h:innerHeight,issues,extra:g.scrollWidth-g.clientWidth};
  });
  layouts.push(signs);A.deepEqual(signs.issues,[],JSON.stringify(signs));A.ok(signs.extra<=1);
 }
 const classic=await open('rgb_prism_tear');
 await edit('锁定第一路',()=>row('rgb_split').locator('[aria-pressed]').click(),{signalLocks:1});
 const r=await edit('随机跳过锁定',()=>press('随机组合'),{rgb_split:90,signalLocks:1});
 A.notEqual(r.params.signalSeed,classic.params.signalSeed);
 await edit('撤回随机',()=>press('上一步'),{signalSeed:classic.params.signalSeed,signalLocks:1});
 await edit('重做随机',()=>press('下一步'),{signalSeed:r.params.signalSeed,signalLocks:1});
 await dock.locator('summary').click();
 await edit('清空时保留锁定',()=>press('清空未锁定'),{signalLocks:1,rgb_split:90,slice_displace:0});
 await edit('重复清空无空历史',()=>press('清空未锁定'),{signalLocks:1,rgb_split:90},0);
 const hex=dock.locator('input[aria-label="十六进制种子"]');
 await edit('精确十六进制',async()=>{await hex.click();await hex.fill('#7A3F');await hex.press('Enter');},{signalSeed:0x7a3f});
 await edit('空值不写',async()=>{await hex.click();await hex.fill('');await hex.press('Enter');},{signalSeed:0x7a3f},0);
 await edit('切换频率',()=>press('60 Hz'),{signalRate:60});
 await edit('同频率不重复',()=>press('60 Hz'),{signalRate:60},0);
 await dock.locator('select').first().selectOption('vhs_tape_drop');
 await edit('经典配方',()=>press('套用通道'),{signalLocks:1,rgb_split:90,slice_displace:50,signalRate:12});
 await edit('关闭一条',()=>dock.locator('[data-switch=slice_displace]').click(),{slice_displace:0});
 await edit('恢复上次值',()=>dock.locator('[data-switch=slice_displace]').click(),{slice_displace:50});
 await edit('解锁',()=>row('rgb_split').locator('[aria-pressed]').click(),{signalLocks:0});
 await edit('键入通道',()=>input('rgb_split',67),{rgb_split:67});
 await edit('取消键入',()=>input('rgb_split',5,'Escape'),{rgb_split:67},0);
 await edit('整组复位',()=>group.locator('.studio-reset').click(),{rgb_split:90,slice_displace:35,signalSeed:0x7a3f,signalRate:12});
 for(const [width,height] of [[330,660],[420,720],[520,640],[620,414],[900,800]]){
  await p.setViewportSize({width,height});await dock.locator('summary').scrollIntoViewIfNeeded();await layout();
 }
 await p.evaluate(()=>{window.staleCommand=document.querySelector('[data-switch=slice_displace]');});
 const signal=await open('gl-pixel-corrupt');A.notEqual(signal.id,classic.id);
 await edit('过期按钮不回写',()=>p.evaluate(()=>staleCommand.click()),{blockTear:86,scanlines:0},0);
 await edit('较小手动值优先于互斥强项',()=>input('scanlines',12),{scanlines:12,blockTear:0});
 await edit('撤回互斥一整步',()=>press('上一步'),{scanlines:0,blockTear:86});
 await edit('重做互斥一整步',()=>press('下一步'),{scanlines:12,blockTear:0});
 await edit('双击归零',async()=>{
  const t=dial('scanlines');await t.scrollIntoViewIfNeeded();
  const b=await t.boundingBox();await t.dblclick({position:{x:7+(b.width-14)*.12,y:b.height*.5}});
 },{scanlines:0});
 const moved=await edit('拖动只入队一次',async()=>{
  const t=dial('blockTear');await t.scrollIntoViewIfNeeded();
  const b=await t.boundingBox(),y=b.y+b.height/2;
  await p.mouse.move(b.x+8,y);await p.mouse.down();await p.mouse.move(b.x+b.width*.68,y,{steps:12});await p.mouse.up();
 },{scanlines:0});A.ok(moved.params.blockTear>0);
 await edit('锁定互斥项',()=>row('blockTear').locator('[aria-pressed]').click(),{signalLocks:4});
 await edit('阻止覆盖锁定',()=>input('scanlines',87),{scanlines:0,blockTear:moved.params.blockTear},0);
 await edit('解除互斥锁定',()=>row('blockTear').locator('[aria-pressed]').click(),{signalLocks:0});
 if(!await dock.evaluate(e=>e.open))await dock.locator('summary').click();
 await dock.locator('select').first().selectOption('gl-prism-glitch');
 await dock.locator('select').last().selectOption('gl-negative-pulse');
 await edit('双配方',()=>press('混合两组'),{rgbSplit:77,lumaInvert:43,displacement:29,blockTear:0,posterize:0});
 await edit('5.1 新种子',()=>press('切换种子'),{signalSeed:(signal.params.signalSeed*13+7)%991+1});
 const edits=await p.evaluate(()=>window.edits);
 A.deepEqual(errors,[]);
 await p.close();
 return {templates,sources,events,layouts,edits,errors};
}
async function main(){
 os.setPriority(0,os.constants.priority.PRIORITY_LOW);
 const browser=await chromium.launch({headless:true,executablePath:browserPath,args:['--mute-audio','--disable-background-networking','--disable-sync','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND','--renderer-process-limit=1']});
 try{
  const q=await exercise(browser,process.argv.includes('--templates'));
  if(!process.argv.includes('--dry')){
   const scope='产品面板在隔离无头浏览器运行，传输由演示夹具代替，核对每次发送值。没有连接 AE。';
   const report=JSON.stringify({scope,browser:browser.version(),...q},null,2)+'\n';
   const target=path.join(out,'故障调节-'+(q.templates?'模板':'产品')+'-'+sha(report).slice(0,12)+'.json');
   if(!fs.existsSync(target))fs.writeFileSync(target,report,{flag:'wx'});
   A.equal(fs.readFileSync(target,'utf8'),report);console.log(target);
  }
  console.log(q.events.length,'events',q.layouts.length,'sizes',q.edits.length,'writes');
 }finally{await browser.close();}
}
module.exports={exercise};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
