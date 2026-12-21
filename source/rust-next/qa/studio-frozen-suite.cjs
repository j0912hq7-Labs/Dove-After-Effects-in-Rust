'use strict';
// Cold isolated browser per section. All shipped assets are served as frozen bytes.
// The raw suites use the unmodified demo. Isolated metadata extensions, if present, are logged per card.
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),vm=require('node:vm');
const d=require('./studio-assets.cjs'),tool=require('./studio-frozen-view.cjs'),edge=require('../studio-test/edge.cjs');
const [content,section,...extra]=process.argv.slice(2);
a.equal(extra.length,0);a(['adjust','glitch','chain','check','smoke','glitch-raw','plain','mask','keys','isolation','mapped'].includes(section));
const out=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a.equal(path.dirname(out),path.dirname(d.base));a.match(path.basename(out),/^frozen-[a-z0-9-]+$/);a(!fs.existsSync(out));
const {media,identity}=tool.frozen('ae501',content);
const probe=process.env.DOVE_FOCUS_TRIAL||'';
let delta=null;
if(probe){
 a.match(probe,/^focus\d\d$/);const dir=d.child(path.dirname(d.base),['atlas-review',probe]);
 const info=d.read(path.join(dir,'identity.json')),key='js/heritage.js';
 a.equal(info.hashes[1],identity.snap[key]);
 const raw=fs.readFileSync(path.join(dir,'runtime.js'));
 a.equal(d.sha(raw),info.after[1]);
 function rest(buf){
  const src=buf.toString('utf8'),start=src.indexOf('    function controls('),end=src.indexOf('    function enhancedControls(');
  a(start>0&&end>start);return src.slice(0,start)+src.slice(end);
 }
 a.equal(rest(raw),rest(media.get(key)));a.equal(info.base,d.sha(Buffer.from(rest(raw))));
 media.set(key,raw);
 delta={trial:probe,scope:'isolated controls() replacement',key,sha:info.after[1],otherBytes:info.base};
}
const registry=tool.schemas(media);
let mapping=null;
if(section==='mapped'){
 const result=require('./studio-frozen-probe.cjs').build(media,identity,registry);
 media.set(result.delta.key,result.data);mapping=result.delta;
}
const views=[[620,414],[330,620],[420,620],[520,620],[900,680]];
const glitches=Array.from(d.cards).filter(c=>/^fx-gl-/.test(c.id)).map(c=>c.id);a.equal(glitches.length,12);
const report={scope:'Read-only 3cba135b candidate snapshot in isolated Edge ?preview=1, demo host only. No CEP, layer rendering or AE history.',
 frozen:identity,delta,mapping,section,at:new Date().toISOString(),checks:[],errors:[],views:[],interaction:[],chain:[],profile:{},tool:d.sha(fs.readFileSync(__filename))};
const q=JSON.stringify,snapshot='('+tool.inspect.toString()+')()';
const metadata=()=>['Local State','Default/Preferences'].map(k=>{
 const file=path.join(process.env.LOCALAPPDATA,'Microsoft/Edge/User Data',k);if(!fs.existsSync(file))return [k,false];
 const s=fs.statSync(file);return [k,s.size,s.mtimeMs];
});
report.profile.before=metadata();
const progress=()=>fs.writeFileSync(path.join(out,'progress.json'),JSON.stringify(report,null,2)+'\n');
const add=(key,ok,detail=null)=>report.checks.push({key,ok:!!ok,detail});
function visible(rect){return !!(rect&&rect.hit&&rect.full);}
const measured=(f)=>f?.number&&f?.slider&&visible(f.number)&&visible(f.slider);
function summary(v){
 const c=v.controls;
 return {screen:v.size,active:v.bound,preset:v.preset,target:v.fx||v.preset,page:v.page,first:v.fields.filter(measured).map(f=>f.key),
  keys:v.fields.filter(f=>f.pinned).map(f=>f.key),scroll:v.viewport.scroll,max:v.viewport.max,firstLayer:v.layers.findIndex(l=>l.current),
  signal:v.signal[0],chip:visible(c['#chip']),top:visible(c['.studio-instance']),extra:v.viewport.overflow};
}
function status(){
 const x=DovePanelInfo(),s=DoveStudioState();
 return {page:x.page,bound:x.bound,busy:s.busy,locked:x.locked,progress:x.progress,
  layerState:DoveDemoHost.comp.layers.map(l=>({id:l.id,active:l.active,preset:l.preset,fx:l.fx,duration:l.params.durationFrames,master:l.params.master})),
  selected:DoveDemoHost.comp.selected,summary:s.bound?.preset||null,
  notice:[...document.querySelectorAll('[role=alert],[role=status],#toast,#message')].filter(x=>x.getClientRects().length).map(x=>x.innerText?.slice(0,130)).filter(Boolean).slice(-6)};
}
function signalData(){
 const d=document.querySelector('[data-signal]');
 if(!d)return null;
 const b=[...d.querySelectorAll('button')];
 return {id:d.dataset.signal,open:d.open,choices:b.map(x=>[x.textContent,x.getAttribute('aria-pressed'),x.getAttribute('aria-label'),x.disabled]),
  fieldCount:document.querySelectorAll('#page-adjust [data-param]').length,lockCount:document.querySelectorAll('#page-adjust [data-param] button[aria-pressed]').length};
}
async function execute(p){
 const {js,click,mouse,size,key,type,wait,shot,until}=p;
 report.browser=p.browserVersion;
 const snapshotNow=()=>js(snapshot),state=()=>js('('+status.toString()+')()');
 const ready='window.DoveStudio&&DovePanelInfo().connected&&!DoveStudioState().busy&&!DovePanelInfo().progress&&!DovePanelInfo().locked';
 const ctrlA=()=>key('a',{code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
 const locate=(id)=>'[data-card="'+id+'"]';
 let count=0;
 async function boot(){
  await mouse('mouseMoved',{x:2,y:2},{button:'none',buttons:0});
  if(count++)await p.reload();
  await size(620,414);await until(ready+'&&!DoveStudioState().bound');await wait(120);
  a(await js('location.search==="?preview=1"&&!window.__adobe_cep__&&!!window.DoveDemoHost'));
  if(await js('DovePanelInfo().frames0!==12')){
   await click('#frames');await ctrlA();await type('12');await key('Enter');await until('DovePanelInfo().frames0===12');
  }
 }
 async function choose(id,shift=false){
  if((await state()).page!=='library'){await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');}
  const selector=locate(id);
  await click('#cardSearch');await ctrlA();await type(id);await wait(150);
  const found=await js('document.querySelector('+q(selector)+')?.getBoundingClientRect().width||0');
  if(!found)throw Error('missing card '+id);
  await click(selector,{modifiers:shift?8:0});
  await wait(360);await until(ready,12000);await wait(230);
  let detail=await state();
  if(detail.page==='library'&&detail.bound){
   report.interaction.push({id,libraryAfterClick:true,bound:detail.bound});
   await click('[data-page="adjust"]');await until('DovePanelInfo().page==="adjust"');await wait(190);detail=await state();
  }
  if(detail.page!=='adjust'||!detail.bound)throw Error(id+' not applied '+JSON.stringify(detail));
  return detail;
 }
 async function matrix(id,kind,full=true){
  for(const [width,height] of views){
   await size(width,height);
   await wait(90);
   const state=await snapshotNow(),name=kind+'-'+id+'-'+width;
   const snap={id,name,kind,state,summary:summary(state)};
   report.views.push(snap);
   add(name+' horizontal',state.root<=1&&state.viewport.overflow<=1);
   add(name+' top',visible(state.controls['#chip']));
   add(name+' controls',state.fields.length>0);
   add(name+' signal width',state.signal.every(x=>!x.clipped));
   if(kind==='signal')add(name+' signal visible',state.signal[0].open&&state.signal[0].buttons===17&&state.signal[0].visible===17,state.signal[0]);
   if(['plain','mask'].includes(section))add(name+' host keys',state.fields.some(f=>f.key==='bandPace')&&state.fields.some(f=>f.key==='bandProtect')===(section==='mask'));
   if(full||width===620||width===330)await shot(name);
  }
 }
 async function edit(id){
  const view=await snapshotNow();
  const field=view.fields.find(x=>x.key==='master'&&x.pinned)||view.fields.find(x=>x.pinned&&x.number)||view.fields.find(x=>x.number);
  if(!field)return;
  const selector='[data-param="'+field.key+'"] input.val';
  await click(selector);await ctrlA();
  const number=parseFloat(field.text),range=await js('(()=>{let x=document.querySelector('+q(selector)+').closest("[data-param]").querySelector("input[type=range]");return x?[+x.min,+x.max,+x.step]:null})()');
  if(!range)return;
  a(Number.isFinite(number),'non-numeric field '+field.text);
  const next=field.key==='master'&&range[2]<=.001?'73.125':String(Number((number+(number+range[2]<=range[1]?range[2]:-range[2])).toFixed(3)));
  await type(next);
  const initial=await snapshotNow(),steps=[];
  for(const tuple of [[620,414],[330,620],[420,620],[520,620],[900,680],[620,414,1.5],[620,414,2],[620,414,1]]){
   await size(...tuple);await wait(60);
   const v=await snapshotNow(),same=v.bound===initial.bound&&v.focus.key===field.key&&v.focus.number===next;
   steps.push({screen:v.size,focus:v.focus,same});add(id+' keep input '+tuple,same);
   add(id+' keep focus visible '+tuple,visible(v.focus?.rect));
  }
  await key('Enter');await wait(290);await until(ready);
  const after=await snapshotNow(),current=after.fields.find(f=>f.key===field.key)?.text;
  report.interaction.push({id,key:field.key,bound:view.bound,number,next,initial:initial.focus,range,steps,after:current,observed:await state()});
  add(id+' typed',parseFloat(current)===Number(next),current);
 }
 async function toggleLock(id){
  const sel='[data-param="rgbSplit"] button[aria-pressed]',channel='[data-switch="rgbSplit"]';
  const locked=async()=>js('(()=>{const b=document.querySelector('+q(sel)+'),c=document.querySelector('+q(channel)+');let a=document.activeElement;return {locked:b?.getAttribute("aria-pressed"),label:b?.getAttribute("aria-label"),enabled:!c?.disabled,state:c?.getAttribute("aria-pressed"),tag:a.tagName,focus:a.getAttribute("aria-label"),open:document.querySelector("[data-signal]").open}})()');
  const scroll=async selector=>{
   await js('document.querySelector('+q(selector)+').scrollIntoView({block:"center"})');await wait(130);
  };
  const before=await locked();await scroll(sel);await click(sel);await wait(500);await until(ready);
  const held=await locked();
  add('VHS lock',held.locked==='true'&&held.enabled===false&&held.state===before.state&&held.open,held);
  const increments=[];
  for(const [w,h]of views){
   await size(w,h);await wait(100);let s=await locked();increments.push(s);
   add('VHS held '+w,s.locked==='true'&&!s.enabled&&s.state===before.state&&s.open,s);
  }
  await scroll(sel);await click(sel);await wait(450);await until(ready);
  const restored=await locked();
  add('VHS unlock',restored.locked==='false'&&restored.enabled&&restored.state===before.state,restored);
  await scroll(channel);await click(channel);await wait(450);await until(ready);
  const flipped=await locked();
  add('VHS toggle',flipped.state!==before.state&&flipped.open,flipped);
  await scroll(channel);await click(channel);await wait(450);await until(ready);
  const back=await locked();add('VHS restore',back.state===before.state&&back.open,back);
  report.interaction.push({id,before,held,increments,restored,flipped,back});
 }
 async function injectSignal(id){
  if(mapping)return;
  if((id.startsWith('fx-gl-')||id==='fx-vhs_tape_drop')&&section!=='glitch-raw'){
   const fixture=await js('(async()=>{'+
    'if(window.__adobe_cep__||!window.DoveDemoHost||!window.DoveHeritage)throw Error("isolated demo required");'+
    'const key='+q(id.slice(3))+', hello=await DoveDemoHost.request("hello",{}), row='+q(registry.fx[id.slice(3)])+';'+
    'if(!row||!row.defs||!DoveHeritage.fx(key)||hello.fx.types[key])throw Error("unverified extension key "+key);'+
    'hello.fx.types[key]=row;hello.fx.order.push(key);'+
    'const after=await DoveDemoHost.request("hello",{});'+
    'return {kind:"isolated demo plus one frozen DoveStack.definitions() entry",id:key,defs:row.defs.length,visible:!!after.fx.types[key]};})()');
   a(fixture.visible);report.interaction.push({id,fixture});
  }
 }
 async function keyboardLock(id,width,height){
  await boot();await size(width,height);
  await injectSignal(id);
  const event=await choose(id);report.interaction.push({id,width,event});
  const snap=async()=>js('(()=>{const b=document.activeElement;const x=document.querySelector(\'[data-param="rgbSplit"] button[aria-pressed]\');return {tag:b.tagName,focus:b===x,button:b.innerText?.slice(0,28),aria:b.getAttribute("aria-label"),param:b.closest("[data-param]")?.dataset.param,tab:b.tabIndex,open:document.querySelector("[data-signal]").open,locked:x?.getAttribute("aria-pressed"),scroll:document.getElementById("page-adjust").scrollTop}})()');
  await click('[data-signal] summary');await wait(180);
  const start=await snap();a(start.open&&start.tag==='SUMMARY');
  const path=[],base='keys-vhs-'+width;
  for(let i=0;i<40;i++){
   await key('Tab');await wait(40);let s=await snap();path.push(s);
   if(s.focus)break;
  }
  const before=await snap(),fullBefore=await snapshotNow();
  add(base+' reached lock',before.focus&&before.locked==='false'&&visible(fullBefore.focus.rect),before);
  report.views.push({kind:'before',id,name:base+'-before',state:fullBefore,summary:summary(fullBefore)});
  await shot(base+'-before');
  if(!before.focus)throw Error("could not reach lock after 40 Tabs");
  // Chromium uses char-bearing Enter on a button, or Space release.
  const press=width===330||width===520?'Space':'Enter';
  const chord=press==='Enter'?{key:'Enter',code:'Enter',windowsVirtualKeyCode:13}:{key:' ',code:'Space',windowsVirtualKeyCode:32};
  await p.call('Input.dispatchKeyEvent',{...chord,type:'keyDown',text:press==='Enter'?'\r':' '});
  await p.call('Input.dispatchKeyEvent',{...chord,type:'keyUp'});
  await wait(500);await until(ready);
  const after=await snap(),fullAfter=await snapshotNow();
  add(base+' locks and stays open',after.open&&after.locked==='true',after);
  add(base+' keyboard focus retained',after.focus&&visible(fullAfter.focus.rect),after);
  report.views.push({kind:'after',id,name:base+'-after',state:fullAfter,summary:summary(fullAfter)});
  await shot(base+'-after');
  await key('Tab');await wait(120);const next=await snap(),fullNext=await snapshotNow();
  report.views.push({kind:'tab',id,name:base+'-tab',state:fullNext,summary:summary(fullNext)});
  await shot(base+'-tab');
  report.interaction.push({id,width,press,start,path,before,after,next});
 }
 async function inspectCard(id){
  await boot();
  await injectSignal(id);
  if(['plain','mask'].includes(section)){
   // The stock demo lacks host.jsx's adapter metadata merge (host.jsx:565).
   // Attach only those definitions and their defaults to the matching demo reply.
   const spec=registry[section];
   a.equal(id,'timeslice');a(spec?.defs?.length>0);
   const fixture=await js('(()=>{'+
    'if(window.__adobe_cep__||!window.DoveDemoHost||window.DoveRust)throw Error("demo required");'+
    'const host=DoveDemoHost,request=host.request,ad='+q(spec)+', values={...ad.params};'+
    'host.request=(method,payload)=>request.call(host,method,payload).then(result=>{'+
    'if(result?.targetId&&result.preset==="timeslice"&&result.mode==="bridge"&&result.params){'+
    'for(const key in values)if(method==="update"&&Object.prototype.hasOwnProperty.call(payload?.params||{},key))values[key]=payload.params[key];'+
    'result.adapter={...ad,params:{...values}};Object.assign(result.params,values);}return result;});'+
    'return {kind:"frozen DoveAdapter.info() merged into isolated demo response",keys:ad.defs.map(d=>d[0])};})()');
   report.interaction.push({id,fixture});
  }
  const event=await choose(id);
  report.interaction.push({id,event});
  const signal=await js('('+signalData+')()');
  if(id.startsWith('fx-gl-')){
   const first=await snapshotNow();
   report.views.push({kind:'closed',id,name:'first-'+id,state:first,summary:summary(first),signal});
   add(id+' signal details',!!signal);
   if(!signal)return;
   if(!signal.open)await click('[data-signal] summary');
   await wait(110);
   await js('document.querySelector("[data-signal] summary").scrollIntoView({block:"start"})');await wait(90);
   await matrix(id,'signal',section==='check'||['fx-gl-vhs-tracking','fx-gl-crt-phosphor'].includes(id));
   report.interaction.push({id,expanded:await js('('+signalData+')()')});
   if(id==='fx-gl-vhs-tracking'){await toggleLock(id);await edit(id);}
  }else{
   await matrix(id,'adjust');await edit(id);
  }
 }
 async function chain(){
  await boot();
  async function row(name){
   const panel=await snapshotNow(),current=await state();
   const sample={name,current,panel,summary:summary(panel)};
   report.chain.push(sample);await shot(name);return sample;
  }
  const g1=(await choose('flash')).bound;await row('g1-flash');
  const g2=(await choose('pip')).bound;const top=await row('g2-pip');
  add('G1 G2 distinct',g1!==g2&&top.panel.layers.length===2);
  const pick=top.panel.layers.findIndex(l=>l.ref==='bridge:'+g1);
  if(pick<0)throw Error('G1 not in layer strip');
  await click('#layers .layer-chip:nth-of-type('+(pick+1)+')');
  await until(ready+'&&DovePanelInfo().bound==='+g1);await wait(150);
  const selected=await row('g1-selected');
  add('select G1',selected.current.selected===g1&&selected.panel.layers[pick].current);
  await matrix('g1','chain');
  await size(620,414);
  await choose('timeslice',true);
  const after=await row('g1-shift-replacement');
  const changed=after.current.layerState.filter(l=>l.preset==='timeslice').map(l=>l.id);
  report.demoReplacement={wanted:g1,actual:changed,g2,limitedToDemo:true};
  add('demo replacement target',changed.length===1&&changed[0]===g1,report.demoReplacement);
  if(mapping){
   const upper=after.current.layerState.find(l=>l.id===g2);
   add('G2 preserved',upper&&upper.preset==='pip'&&after.panel.layers[0].ref==='bridge:'+g2&&after.summary.firstLayer===pick);
   add('G1 adapter on replacement',after.summary.first.includes('bandPace')&&after.summary.first.includes('frames'));
  }
  await matrix('replaced','chain');
 }
 async function isolation(id,ctrl){
  await boot();await injectSignal(id);
  const first=(await choose(id)).bound;
  const lock='[data-param="'+ctrl+'"] button[aria-pressed]';
  const sel='[data-signal] summary';
  const snapshot=async()=>js('(()=>{'+
   'const x=document.querySelector("[data-signal]"),q=document.querySelector('+q(lock)+'),b=document.activeElement;'+
   'const hist=[...x.previousElementSibling.querySelectorAll("button")];'+
   'const rows=DoveDemoHost.comp.layers.map(x=>[x.id,x.fx,x.params.signalLocks,x.params.signalRate,x.params.signalSeed]);'+
   'return {bound:DovePanelInfo().bound,rows,open:x.open,history:hist.map(x=>[x.innerText,x.disabled]),tag:b.tagName,pressed:q.getAttribute("aria-pressed"),focused:q===b,address:b.getAttribute("aria-label")||b.innerText?.slice(0,15),same:window.__oldButton===q,hidden:!b.getClientRects().length};})()');
  const stamp=async(name,check)=>{
   await wait(370);await until(ready);
   const info=await snapshot();report.interaction.push({id,name,info});
   add(id+' '+name,check(info),info);return info;
  };
  const open=async()=>{if(!(await snapshot()).open)await click(sel);await wait(130);};
  const hit=async name=>{
   const button='(()=>{const d=document.querySelector("[data-signal]"),root=d.parentElement;return [...root.querySelectorAll("button")].find(b=>b.textContent==='+q(name)+')})()';
   const pos=await js('(()=>{const b='+button+'; if(!b||b.disabled)throw Error("unavailable "+'+q(name)+');b.scrollIntoView({block:"center"});const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
   await wait(60);a(await js('document.elementFromPoint('+pos.x+','+pos.y+').closest("button")==='+button));
   await mouse('mouseMoved',pos,{button:'none',buttons:0});await mouse('mousePressed',pos);await mouse('mouseReleased',pos);
  };
  await open();
  await js('window.__oldButton=document.querySelector('+q(lock)+');true');
  await click(lock);
  await stamp('lock',s=>s.pressed==='true'&&s.focused&&s.rows[0][2]===1&&!s.same&&s.open);
  await hit('上一步');
  await stamp('last undo to redo',s=>s.pressed==='false'&&s.address==='下一步'&&s.rows[0][2]===0&&s.open);
  await hit('下一步');
  await stamp('last redo to undo',s=>s.pressed==='true'&&s.address==='上一步'&&s.rows[0][2]===1&&s.open);
  const rate=(await snapshot()).rows[0][3]===12?15:12;
  await hit(rate+' Hz');
  await stamp('rate',s=>s.address===rate+' Hz'&&s.rows[0][3]===rate&&s.open);
  await hit('上一步');
  await stamp('undo with more steps',s=>s.address==='上一步'&&s.rows[0][3]!==rate&&s.rows[0][2]===1&&s.open);
  await hit('下一步');
  await stamp('rate redo',s=>s.address==='上一步'&&s.rows[0][3]===rate&&s.rows[0][2]===1&&s.open);
  for (const name of ['混合两组','套用通道','清空未锁定','切换种子']){
   await hit(name);await stamp(name,s=>s.address===name&&s.rows[0][2]===1&&s.open);
  }
  const pre=await snapshot();
  await js('window.__oldButton.click();true');await stamp('retired lock inert',s=>JSON.stringify(s)===JSON.stringify(pre));
  await js('window.__oldButton=document.querySelector('+q(lock)+');true');
  const second=(await choose(id)).bound;await open();
  const current=await stamp('second same name',s=>s.bound!==first&&s.bound===second&&s.pressed==='false'&&s.rows.length===2&&s.rows[0][2]===0&&s.rows[1][2]===1&&s.history[0][1]&&s.history[1][1]);
  await js('window.__oldButton.click();true');await stamp('stale instance inert',s=>JSON.stringify(s)===JSON.stringify(current));
  await click(lock);
  await stamp('second independent',s=>s.bound===second&&s.pressed==='true'&&s.focused&&s.rows[0][2]===1&&s.rows[1][2]===1);
  await hit('上一步');await stamp('second undo',s=>s.rows[0][2]===0&&s.rows[1][2]===1&&s.address==='下一步');
  await click('#layers .layer-chip:nth-of-type(2)');await until(ready+'&&DovePanelInfo().bound==='+first);
  await stamp('restored first',s=>s.bound===first&&s.pressed==='true'&&s.rows[0][2]===0&&s.rows[1][2]===1);
 }
 if(section==='isolation'){
  for(const [id,ctrl] of [['fx-gl-vhs-tracking','rgbSplit'],['fx-vhs_tape_drop','rgb_split']]){
   try{await isolation(id,ctrl);}catch(e){report.errors.push({id,error:e.stack});await shot('failed-'+id);}
   finally{progress();}
  }
  return;
 }
 if(section==='keys'){
  for(const [width,height] of views){
   const id='fx-gl-vhs-tracking';
   try{await keyboardLock(id,width,height);}catch(e){report.errors.push({id,width,error:e.stack});}
   finally{progress();}
  }
  return;
 }
 const cases=section==='mapped'?['chain','timeslice','fx-gl-vhs-tracking']:['plain','mask'].includes(section)?['timeslice']:section==='adjust'?['flash','pip','timeslice']:section.startsWith('glitch')?glitches:section==='chain'?['chain']:section==='smoke'?['fx-gl-vhs-tracking']:['flash','fx-gl-vhs-tracking','chain'];
 for(const id of cases){
  try{if(id==='chain')await chain();else await inspectCard(id);}
  catch(e){report.errors.push({id,error:e.stack,where:await state().catch(()=>null)});await shot('failed-'+id).catch(()=>{});}
  finally{progress();}
 }
}
edge.run(execute,{kind:'verified '+content+(probe?' + '+probe:''),media,initialSize:[620,414]}).catch(e=>{report.errors.push({id:'runtime',error:e.stack});}).finally(()=>{
 report.profile.after=metadata();report.profile.unchanged=JSON.stringify(report.profile.before)===JSON.stringify(report.profile.after);
 report.end=new Date().toISOString();
 report.failures=report.checks.filter(x=>!x.ok);d.save(path.join(out,'layout.json'),report);
 console.log({views:report.views.length,issues:report.errors.map(x=>[x.id,x.error.slice(0,230)]),checks:report.checks.length,
 failures:report.failures.length,examples:report.failures.slice(0,5),profile:report.profile.unchanged});
 if(report.errors.length)process.exitCode=1;
});
