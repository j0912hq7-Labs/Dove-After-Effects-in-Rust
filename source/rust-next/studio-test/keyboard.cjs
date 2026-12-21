'use strict';
// Compact keyboard and composition exercises using a private local Edge process.
// The panel runs in demo mode. The master field definition is read from actual host.jsx via the isolated host harness.
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),os=require('node:os');
const cp=require('node:child_process'),{edit}=require('../tests/host-harness.cjs'),{sha}=require('../qa/studio-assets.cjs');
const base=path.resolve(__dirname,'../Dove'),demo=fs.readFileSync(path.join(base,'js/demo-host.js'),'utf8');
const master=edit().dispatch('hello',{}).data.definitions.find(d=>d[0]==='master');
a.equal(master[2],0);a.equal(master[3],200);a.equal(master[5],3);
a.match(demo,/defs\.push\(\['master','主强度',0,200,100,3,'envelope'\]\);/);
const summary={scope:'Unmodified localhost demo panel with simulated host refusal; no CEP, After Effects or OS IME. The real host schema is checked separately.',
 master,originalDemo:sha(Buffer.from(demo)),checks:[],diagnostics:[]};
const profileRoot=fs.realpathSync(os.tmpdir());let scratch='';
function edgeMetadata(){
 return ['Local State','Default/Preferences'].map(key=>{
  try{const st=fs.statSync(path.join(process.env.LOCALAPPDATA,'Microsoft/Edge/User Data',key));return [key,st.size,st.mtimeMs];}
  catch(e){if(e.code==='ENOENT')return [key,'absent'];throw e;}
 });
}
const before=edgeMetadata(),spawn=cp.spawn;
cp.spawn=function(exe,args,opts){
 a.equal(path.basename(exe).toLowerCase(),'msedge.exe');
 const folder=args.find(s=>s.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
 a.equal(fs.realpathSync(folder),folder);a.equal(path.dirname(folder),profileRoot);a.match(path.basename(folder),/^dove-studio-profile-[\w-]+$/);
 a(args.includes('--disable-sync')&&args.includes('--disable-extensions')&&args.includes('--headless=new'));
 a.equal(scratch,'');scratch=folder;
 const flags=args.slice();flags.splice(-1,0,'--disable-gpu','--disable-default-apps');
 summary.isolation={temporaryProfile:path.basename(folder),headless:true,sync:false,extensions:false,hardwareGPU:false};
 return spawn.call(cp,exe,flags,opts);
};
const row='.focus-controls [data-param="master"]',range=row+' input[type=range]',box=row+' input.val';
function install(){
 const current=DoveDemoHost.request;
 const data=window.doveKeys={calls:[],events:[],step:'init',reject:false,liveReplies:0};
 DoveDemoHost.request=function(action,payload){
  if(action!=='update')return current.apply(this,arguments);
  const entry={step:data.step,master:payload.params.master,flash:payload.params.flash,target:payload.targetId,t:performance.now()};
  data.calls.push(entry);data.liveReplies++;let response;
  if(data.reject){
   data.reject=false;
   response=new Promise((resolve,reject)=>setTimeout(()=>reject(Object.assign(Error('isolated simulated refusal'),{code:'TEST_REFUSED'})),130));
  }else response=current.apply(this,arguments);
  return response.then(r=>{entry.ok=true;entry.reply=r.params.master;return r;},e=>{entry.ok=false;entry.reason=e.code;throw e;})
   .finally(()=>{data.liveReplies--;entry.ms=performance.now()-entry.t;});
 };
 const refs=()=>({f:document.querySelector('.focus-controls [data-param=master] input.val'),r:document.querySelector('.focus-controls [data-param=master] input[type=range]')});
 data.snapshot=()=>{
  const {f,r}=refs(),p=DovePanelInfo(),s=DoveStudioState(),persisted=DoveDemoHost.comp.layers.find(l=>l.id===p.bound);
  return {page:p.page,id:p.bound,value:p.params?.master,host:persisted?.params?.master??100,
   flash:p.params?.flash,commits:data.calls.length,field:f?.value,range:r?.value,step:r?.step,active:document.activeElement===f?'field':document.activeElement===r?'range':document.activeElement?.id,
   focusedParam:document.activeElement?.closest?.('[data-param]')?.dataset.param,focusedField:!!document.activeElement?.matches?.('input.val'),
   busy:s.busy,editing:s.editing,error:document.getElementById('errorBar').hidden?'':document.getElementById('errorCode').textContent};
 };
 for(const key of ['compositionstart','compositionend','keydown','keyup','focus','blur','change','beforeinput','input','search','dove-cancel']){
  document.addEventListener(key,e=>{
   if(!e.target?.closest?.('[data-param]')&&e.target?.id!=='cardSearch')return;
   const detail={step:data.step,type:e.type,code:e.keyCode,k:e.key,repeat:e.repeat,shift:e.shiftKey,
    composing:e.isComposing,input:e.target.value,target:e.target.type,focus:e.target.id,trusted:e.isTrusted,t:performance.now(),data:e.data,inputType:e.inputType};
   data.events.push(detail);
  },true);
 }
}
async function execute(p){
 const {js,key,type,call,wait,until,click,mouse,rect,size}=p;
 summary.browser=p.browserVersion;
 const snap=()=>js('doveKeys.snapshot()');
 const phase=async text=>{await js('doveKeys.step='+JSON.stringify(text));return snap();};
 const settle=async(ms=85)=>{await wait(ms);await until('!DoveStudioState().busy&&!DovePanelInfo().progress&&!doveKeys.liveReplies');};
 const alpha=()=>key('a',{windowsVirtualKeyCode:65,code:'KeyA',modifiers:2});
 const focus=async()=>{await click(box);await alpha();};
 const insert=async text=>{await focus();await type(text);};
 const draft=async(text,commit='Enter')=>{await insert(text);await key(commit);};
 const ime=text=>call('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
 const down=(k,code,autoRepeat=false,modifiers=0)=>call('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k,windowsVirtualKeyCode:code,autoRepeat,modifiers});
 const up=(k,code)=>call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:code});
 const check=async(name,predicate,diagnostic=false)=>{
  const state=await snap(),pass=!!predicate(state);
  summary.checks.push({name,pass,state,diagnostic});
  if(!pass&&diagnostic)summary.diagnostics.push({name,state});
  return state;
 };
 const matches=(s,v)=>s.value===v&&s.host===v&&Number(s.range)===v&&parseFloat(s.field)===v;
 const quiet=(s,old)=>matches(s,old.value)&&s.commits===old.commits&&!s.editing;
 const open=async()=>{
  await click('[data-card=flash]');await until('DovePanelInfo().bound&&!DoveStudioState().busy');
  if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
  await until('document.querySelector(".focus-controls [data-param=master] input.val")');
 };
 await size(620,414);await js('('+install.toString()+')()');
 await open();
 try{
  await check('live step',s=>Number(s.step)===.001&&s.value===100);
  for(const [text,expected] of [['０．００１',.001],['１４３．９９６',143.996],['＋２００．０００',200],['  １２．４６７  ',12.467],['０',0],['１００',100]]){
   const prev=await phase('typed '+text);await draft(text);await settle();
   await check('numeric '+text,s=>matches(s,expected)&&s.commits===prev.commits+1&&!s.editing);
   if(expected===143.996||expected===200){
    const bounds=await js('(()=>{const el=document.querySelector('+JSON.stringify(box)+'),r=el.getBoundingClientRect();return {value:el.value,w:r.width,client:el.clientWidth,content:el.scrollWidth,left:r.left,right:r.right,top:r.top,bottom:r.bottom};})()');
    (summary.bounds??=[]).push(bounds);
    await check('visible numeric '+expected,()=>bounds.content<=bounds.client&&bounds.left>=0&&bounds.right<=620&&bounds.top>=0&&bounds.bottom<=414,true);
   }
  }
  for(const text of ['-','.','无','', '  ', '１，２３', '１９９．７x','−０．００１','２００．００１','1e2']){
   const prev=await phase('invalid '+text);
   if(text)await draft(text);else{await focus();await key('Backspace',{windowsVirtualKeyCode:8});await key('Enter');}
   await settle(30);await check('invalid '+text,s=>quiet(s,prev));
  }
  for(const text of ['９．２８５','８０．００９']){
   const old=await phase('compose '+text);await focus();await ime(text);
   for(const k of ['Enter','Escape','ArrowUp','ArrowDown']){
    await key(k,{windowsVirtualKeyCode:229});await check('composition '+k+' '+text,s=>s.active==='field'&&s.editing&&s.value===old.value&&s.commits===old.commits);
   }
   await type(text);
   for(const k of ['Enter','Escape','ArrowUp']){await key(k,{windowsVirtualKeyCode:229});await check('post-composition '+k+' '+text,s=>s.active==='field'&&s.field===text&&s.commits===old.commits);}
   const accept=text[0]==='９';await key(accept?'Enter':'Escape');await settle();
   await check('composition exit '+text,s=>accept?matches(s,9.285)&&s.commits===old.commits+1:quiet(s,old));
  }
  const pending=await phase('composition blur');await focus();await ime('３９．８５８');
  await js('document.activeElement.blur()');await settle();
  await check('unfinished IME blur leaves model unchanged',s=>quiet(s,pending),true);
  const imeClick=await phase('composition click elsewhere');await focus();await ime('４２．４１４');
  await click('.focus-controls [data-param]:not([data-param="master"]) input.val');await settle();
  await check('IME click before explicit acceptance keeps model unchanged',s=>s.value===imeClick.value&&s.commits===imeClick.commits,true);
  await key('Escape');await settle();
  summary.numericCompositionExit=await js('doveKeys.events.filter(t=>/^composition (blur|click)/.test(t.step)&&/^(compositionend|change|blur)$/.test(t.type))');
  const cancelIme=await phase('composition explicitly cancelled before blur');await focus();await ime('８９．３３６');await ime('');
  await js('document.activeElement.blur()');await settle();
  await check('IME cancel then blur leaves model unchanged',s=>quiet(s,cancelIme));
  const edit=await phase('keyboard repeat field');await insert('７１．８００');
  for(let i=0;i<15;i++)await down('ArrowUp',38,i>0);
  await up('ArrowUp',38);await key('ArrowDown',{modifiers:8});
  await check('field draft 15 repeats then Shift down',s=>s.editing&&s.field==='71.814'&&s.commits===edit.commits);
  await key('Enter');await settle();
  await check('one field receipt after repeat',s=>matches(s,71.814)&&s.commits===edit.commits+1);
  const rollback=await phase('keyboard cancel');await insert('０．００１');
  await key('ArrowUp');await key('ArrowDown');await key('Escape');await settle();
  await check('keyboard Esc',s=>quiet(s,rollback));
  const tab=await phase('keyboard Tab');await draft('１３３．００４','Tab');await settle();
  await check('Tab commits once',s=>matches(s,133.004)&&s.commits===tab.commits+1);
  await js('document.querySelector('+JSON.stringify(range)+').focus()');
  const arrow=await phase('range one key');await key('ArrowRight');await settle();
  await check('range ArrowRight one key',s=>matches(s,133.005)&&s.commits===arrow.commits+1);
  const repeat=await phase('range held key');
  for(let i=0;i<9;i++)await down('ArrowRight',39,i>0);
  const held=await snap();await up('ArrowRight',39);await settle();
  summary.repeat={initial:repeat,held,released:await snap()};
  await check('range repeat final value',s=>matches(s,133.014));
  await check('one key hold registers once on release',s=>s.commits===repeat.commits+1&&held.commits===repeat.commits);
  const refocus=()=>js('document.querySelector('+JSON.stringify(range)+').focus()');
  for(const mode of ['escape','return','blur','tab','mixed','limit']){
   await refocus();
   const init=await phase('range repeat '+mode);
   const end=mode==='limit',k=end?'End':'ArrowRight',code=end?35:39;
   for(let i=0;i<4;i++)await down(k,code,i>0);
   await check('repeat transient '+mode,s=>s.editing&&s.commits===init.commits&&s.host===init.value&&s.value===(end?200:Number((init.value+.004).toFixed(3))));
   if(mode==='escape'){
    await key('Escape');await down(k,code,true);await down(k,code,true);
   }else if(mode==='return'||mode==='mixed'){
    for(let i=0;i<(mode==='return'?4:2);i++)await down('ArrowLeft',37,i>0);
    await up('ArrowLeft',37);
   }else if(mode==='blur')await js('document.activeElement.blur()');
   else if(mode==='tab')await key('Tab');
   await up(k,code);await settle();
   const v=end?200:Number((init.value+(mode==='mixed'?.002:.004)).toFixed(3));
   await check('repeat release '+mode,s=>mode==='escape'||mode==='return'?quiet(s,init):matches(s,v)&&s.commits===init.commits+1&&
    (mode==='tab'?s.editing&&s.focusedField&&s.focusedParam&&s.focusedParam!=='master':!s.editing));
   if(mode==='tab'){
    await key('Escape');await settle(40);
    await check('second control Escape leaves first value untouched',s=>!s.editing&&matches(s,v)&&s.commits===init.commits+1);
   }
  }
  const burst=await phase('multiple receipts'),values=[.001,.125,1,3.333,78.4,99.999,100.001,143.996,156.017,199.999,200,0,116.349];
  for(const value of values)await draft(String(value));
  await settle();
  const writes=await js('doveKeys.calls.slice('+burst.commits+').map(q=>q.master)');
  summary.burst={expected:values,observed:writes};
  await check('13 independent numbers in order',s=>matches(s,values.at(-1))&&JSON.stringify(writes)===JSON.stringify(values));

  for(const kind of ['home','escape','release']){
   const old=await phase('fine '+kind),v=await rect(range),pressed={x:Math.floor(v.x),y:Math.floor(v.y)},moved={x:pressed.x+35,y:pressed.y};
   await mouse('mouseMoved',pressed,{buttons:0,button:'none'});await mouse('mousePressed',pressed,{modifiers:8});
   await mouse('mouseMoved',moved,{modifiers:8});
   await check('fine drag preview '+kind,s=>s.editing&&s.value!==old.value&&s.commits===old.commits&&s.host===old.value);
   if(kind==='home')await mouse('mouseMoved',pressed,{modifiers:8});
   if(kind==='escape')await key('Escape');
   await mouse('mouseReleased',kind==='home'?pressed:moved,{modifiers:8});await settle();
   await check('fine drag finish '+kind,s=>kind==='release'?matches(s,s.value)&&s.commits===old.commits+1&&!s.editing:quiet(s,old));
  }
  const ref=await phase('refusal');await js('doveKeys.reject=true');await draft('１４３．９９６');await settle();
  await check('known refusal restores confirmed model, field, range',s=>s.error==='TEST_REFUSED'&&matches(s,ref.value),true);
  if(await js('!errorBar.hidden'))await click('#errorClose');
  await phase('post-refusal write');await draft('８６．４２６');await settle();
  await check('successful edit after known refusal',s=>matches(s,86.426));
  const queued=await phase('refusal with queue');await js('doveKeys.reject=true');
  await draft('１７９．００９');await draft('５６．８４６');await settle();
  await check('rejected queue does not leave an uncommitted value',s=>s.error==='TEST_REFUSED'&&matches(s,queued.value),true);
  if(await js('!errorBar.hidden'))await click('#errorClose');
  await phase('return after queue');await draft('９９．９９９');await settle();
  await check('return to 99.999',s=>matches(s,99.999));
  const cross=await phase('receipt arrives while editing');await draft('１２３．４５６');await insert('６６．１２３');
  await wait(130);
  await check('late success preserves draft',s=>s.commits===cross.commits+1&&s.field==='６６．１２３'&&s.editing,true);
  await key('Escape');await settle();
  await check('late success Escape leaves committed value',s=>matches(s,123.456)&&s.commits===cross.commits+1);
  for(const mode of ['field-cancel','field-commit','range-cancel','range-commit','ime-cancel']){
   const original=await phase('late refusal with '+mode);
   await js('doveKeys.reject=true');await draft('１３９．０００');
   const isRange=mode.startsWith('range'),submit=mode.endsWith('commit');
   if(isRange){await refocus();for(let i=0;i<3;i++)await down('ArrowRight',39,i>0);}
   else if(mode.startsWith('ime')){await focus();await ime('８．１４６');}
   else await insert('６０．４８６');
   const tentative=await snap();await settle(180);
   const rebased=await check('failed previous commit preserves '+mode,s=>s.editing&&s.error==='TEST_REFUSED'&&s.host===original.value&&s.commits===original.commits+1&&
    (isRange?s.value===139.003:s.field===tentative.field&&s.value===original.value),true);
   if(mode.startsWith('ime'))await ime('');
   if(!submit)await key('Escape');
   else if(!isRange)await key('Enter');
   if(isRange)await up('ArrowRight',39);
   await settle(100);
   const expect=submit?(isRange?139.003:60.486):original.value;
   const finalValue=await check('new gesture after refusal '+mode,s=>matches(s,expect)&&s.commits===original.commits+(submit?2:1)&&!s.editing,true);
   (summary.rebase??=[]).push({mode,original,tentative,rebased,finalValue});
   if(await js('!errorBar.hidden'))await click('#errorClose');
  }
  const resize=await phase('resized composition');await focus();await ime('８８．８');
  await size(330,520);await wait(95);await key('Enter',{windowsVirtualKeyCode:229});
  await check('narrow IME retains focus',s=>s.active==='field'&&s.editing&&s.commits===resize.commits);
  await type('８８．８');await key('Escape');await settle();await size(620,414);
  await check('narrow Esc',s=>quiet(s,resize));
  await phase('Chinese search');await click('[data-page="library"]');
  await until('DovePanelInfo().page==="library"');
  await click('#cardSearch');await alpha();await type('闪');await ime('白');
  const searchKey=async(k,code)=>{await key(k,{windowsVirtualKeyCode:code});return js('({focus:document.activeElement.id,text:cardSearch.value,library:DovePanelInfo().page==="library"})');};
  summary.search=[];
  for(const k of ['Enter','ArrowDown','Escape']){
   const row=await searchKey(k,229);summary.search.push(row);
   await check('IME navigation keeps focus '+k,()=>row.focus==='cardSearch'&&row.library);
   await check('search candidate '+k,()=>k==='Escape'?row.text.startsWith('闪'):row.text==='闪白',k==='Escape');
  }
  await ime('');await alpha();await type('闪白');await key('ArrowDown');
  const target=await js('document.activeElement.dataset.card');
  await check('Chinese result focus',()=>target==='flash');
  await key('Escape');
  const text=await js('cardSearch.value');
  await check('return from card to original search',s=>s.active==='cardSearch'&&text==='闪白');
  // Compare Chromium's built-in search escaping to an unhandled plain input in a separate document.
  // Windows IMEs commonly send 'Process' (229); the ambiguous Escape (229) is kept as a distinct case.
  summary.imeSearch=[];
  await js('(()=>{const f=document.createElement("iframe");f.id="keyboardNativeControls";document.body.appendChild(f);f.contentDocument.body.innerHTML=\'<input type="search"><input type="text">\';})()');
  const frame='document.querySelector("#keyboardNativeControls")';
  for(const owner of ['panel','search','text']){
   const input=owner==='panel'?'cardSearch':frame+'.contentDocument.querySelector("input[type='+owner+']")';
   for(const strategy of ['process','escape229','compositionCancel','escape27']){
    await phase('search IME '+owner+' '+strategy);
    await js(input+'.focus()');await alpha();await type('闪');await ime('白');
    const before=await js(input+'.value');
    if(strategy==='compositionCancel')await ime('');
    else await key(strategy==='process'?'Process':'Escape',{code:'Escape',windowsVirtualKeyCode:strategy==='escape27'?27:229});
    const after=await js(input+'.value');
    summary.imeSearch.push({owner,strategy,before,after});
    if(owner==='panel'&&strategy!=='escape229'&&strategy!=='escape27')await check('IME '+strategy+' preserves prefix',()=>before==='闪白'&&after.startsWith('闪'));
    await ime('');
   }
  }
  await js(frame+'.remove()');
  summary.searchType=await js('cardSearch.type');
  for(const t of summary.imeSearch.filter(t=>t.owner==='panel')){
   const plain=summary.imeSearch.find(u=>u.strategy===t.strategy&&u.owner===summary.searchType);
   await check('native parity '+t.strategy,()=>t.before===plain.before&&t.after===plain.after,true);
  }
  const searchContract=async(owner,doc,prefix,candidate)=>{
   const read=()=>js('(()=>{const d='+doc+',s=d.getElementById("cardSearch"),e=d.activeElement;return {value:s.value,focused:e===s,role:s.getAttribute("role"),type:s.type,card:e.dataset.card,scroll:d.getElementById("grid").parentElement.scrollTop};})()');
   const observe=async(label,predicate)=>{
    const result=await read();(summary.library??=[]).push({owner,label,result});
    await check(owner+' '+label,()=>predicate(result));
   };
   if(owner==='camera')await p.cameraClick('#cardSearch');else await click('#cardSearch');
   await alpha();await type(prefix);await ime(candidate);
   const phrase=prefix+candidate;
   await observe('role',s=>s.type==='text'&&s.role==='searchbox'&&s.focused&&s.value===phrase);
   for(const k of ['Escape','ArrowDown','Enter','Process']){
    await key(k,{code:k==='Process'?'Escape':k,windowsVirtualKeyCode:229});
    await observe('composition '+k,s=>s.focused&&s.value===phrase);
   }
   await key('Escape');await observe('composing Escape 27',s=>s.focused&&s.value===phrase);
   await ime('');await observe('cancel candidate',s=>s.focused&&s.value===prefix);
   await type(candidate);await key('ArrowDown');await observe('result selection',s=>!!s.card&&!s.focused&&s.value===phrase);
   await key('Escape');await observe('back to search',s=>s.focused&&s.value===phrase);
   await key('Escape');await observe('plain Escape',s=>s.focused&&s.value==='');
  };
  await phase('main search contract');await searchContract('main','document','闪','白');
  await size(330,520);await click('[data-page=camera]');
  const cam='document.getElementById("module-camera").contentWindow';
  await until(cam+'?.DovePanelInfo?.()?.connected&&'+cam+'.document.querySelectorAll(".studio-item").length===17');
  await phase('camera search contract');await searchContract('camera',cam+'.document','运','镜');
 }finally{
  summary.log=await js('({calls:doveKeys.calls,events:doveKeys.events})');
  summary.failures=summary.checks.filter(c=>!c.pass&&!c.diagnostic);
 }
}
const home=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a(!fs.existsSync(home),'require a fresh evidence folder');
require('./edge.cjs').run(execute).catch(e=>{summary.exception=e.stack;process.exitCode=1;}).finally(()=>{
 cp.spawn=spawn;
 summary.profileRestored=!!scratch&&!fs.existsSync(scratch);
 summary.defaultPreferencesMetadataUnchanged=JSON.stringify(edgeMetadata())===JSON.stringify(before);
 summary.sampledPreferences='Existing Local State and Default/Preferences size and last-write metadata only';
 fs.writeFileSync(path.join(home,'keyboard.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({checked:summary.checks.length,profileRestored:summary.profileRestored,
  unmodifiedMetadata:summary.defaultPreferencesMetadataUnchanged,diagnostics:summary.diagnostics.map(q=>q.name),
  failures:summary.failures?.map(q=>q.name),exception:summary.exception}));
 if(summary.failures?.length||!summary.profileRestored)process.exitCode=1;
});
