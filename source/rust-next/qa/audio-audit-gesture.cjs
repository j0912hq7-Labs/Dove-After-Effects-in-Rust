'use strict';
// Optional operator only, scoped to ae501. The default controls do NOT play sound.
// Creation and restore switch views only inside the staged fixture. Every mutating
// stage gets a durable unique intent before any click, key or host operation.
// Unknown operations have read-only recovery. No render of a visual effect,
// desktop audio capture, microphone access, volume change or system setting change.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {locks,space,checked,checkedProduct,folder}=require('./audio-audit-gesture-cases.cjs');
const {guard}=require('./audio-audit-plan.cjs'),{digest,sha}=require('./audio-audit-predict.cjs');
const {fragment,stable,valid,healthy,panelExpr}=require('./audio-audit-live.cjs');
const {state:buttons,compare}=require('./audio-audit-hints-native.cjs');
const PLAN='3a7e2987eb9b081ed8b95aa9211bda709928e58447aacaf41643bb573b1a4460';
const controls=['show','hide','manual','lock','minus','center','plus','reset'];
const playback=['P1','P2','P3','P4','P5'];
const order=['create','analyze',...controls,...playback,'nearest','restore'];
const required=['create','analyze',...controls,'restore'];
const quote=JSON.stringify,hash=v=>sha(Buffer.from(quote(v))),now=()=>new Date().toISOString();
function load(p){guard(p);return JSON.parse(fs.readFileSync(p,'utf8'));}
function save(p,x){fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{flag:'wx'});}
function args(argv){
 const [id,op,key,arg,opt,extra]=argv;
 assert.equal(id,'ae501');assert.equal(argv.length,opt===undefined?4:5);
 assert(Object.hasOwn(locks,key)&&arg&&!extra);
 assert(['inspect','verify','controls','recover','retire',...order].includes(op));
 if(playback.includes(op))assert.equal(opt,'--play','P1–P5 each require the explicit --play option');
 else if(op==='recover')assert(order.includes(opt));
 else if(op==='retire')assert(['analyze',...controls,...playback,'nearest'].includes(opt));
 else assert.equal(opt,undefined);
 return {id,op,key,arg,opt};
}
function fixture(dir,key,content){
 const d=space(dir);assert.match(content,/^[a-f0-9]{8}$/);assert(Object.hasOwn(locks,key));
 const plan=load(checked(d.out,'plan.json',PLAN)),cfg=plan.cases[key];
 assert.equal(plan.script,digest(require.resolve('./audio-audit-gesture-cases.cjs')));
 const id='ae501',name='__DoveGesture_v7_'+content+'_'+key;
 assert.equal(cfg.key,key);assert.equal(cfg.wav,'Gesture-v7-'+key+'.wav');assert.equal(locks[key],cfg.sha256);
 return {...cfg,id,content,which:key,wav:checked(d.out,cfg.wav,cfg.sha256),mark:name+' @ '+PLAN.slice(0,16),name};
}
const panel='(()=>{const a='+panelExpr+',u='+buttons+',d=k=>document.getElementById(k);'+
 'const v=JSON.parse(localStorage.getItem("dove.settings.next")||"{}");'+
 'a.saved={offset:v.beatOffset==null?null:v.beatOffset,beat:v.beat===true,source:String(v.audioSource==null?"mix":v.audioSource),frames:v.frames,auto:v.framesAuto,scope:v.scope};'+
 'a.hear=["audioHearBefore","audioHear","audioHearAfter"].map(k=>{const x=d(k);return x&&[x.title,x.disabled,!!x.getClientRects().length];});'+
 'a.picker=u;return a;})()';
function scope(s,p){
 assert.equal(p.comp,p.picker.comp);assert.equal(p.content,s.content);
 assert.deepEqual(p.cue,p.picker.cue);assert.equal(p.project,p.picker.project);assert.equal(p.session,p.picker.session);
 assert.equal(p.beat,p.saved.beat);assert.equal(p.saved.source,'mix');
 assert([0,null,-1,1].includes(p.saved.offset));assert.equal(p.offset,p.saved.offset||0);
}
function initial(p){
 assert(!p.beat&&!p.cue&&p.offset===0&&p.source==='mix','start with beat disabled, zero offset and composition mix');
 assert([0,null].includes(p.saved.offset));
}
function measure(s,p){
 const x=s.spec,c=p.cue;
 assert(c&&p.beat&&p.source==='mix'&&p.frame===x.pointer&&p.offset===0&&['nearest','strongest'].includes(p.pick)&&p.picker.selected===p.pick);
 assert.equal(c.windowStart,x.first);assert.equal(c.windowEnd,x.end-1);assert.equal(c.locked,null);
 assert(c.candidates.every(f=>Number.isInteger(f)&&f>=x.first&&f<x.end));
 const actual=c.candidate;assert.equal(c.target,actual);
 const pulses=p.picker.options.filter(([id])=>/^\d+$/.test(id));
 const selected=pulses.find(row=>+row[0]===x.measured);
 const header=p.stamp.match(/采样\s+([\d.]+)\s*ms/),quant=p.stamp.match(/量化\s+([+-]?[\d.]+)\s*ms/);
 const ms=header?Number(header[1]):null,q=quant?Number(quant[1]):null;
 const match=!!selected&&actual===x.automatic&&(s.key==='weak'||(ms!==null&&q!==null&&Math.abs(ms-x.source/48)<.001&&Math.abs(q-x.quantizationMs)<.006&&p.stamp.includes('临界拍')===(s.key==='half')));
 return {...(p.pick==='strongest'?{observedRule:p.pick}:{}),actual,expected:x.automatic,source:x.source,selectedSample:x.measured,manualOption:selected||null,ms,quantizationMs:q===0?0:q,matched:match};
}
function checkChoice(p,s,frame,locked,offset){
 const x=s.spec,c=p.cue;
 assert(c&&p.beat&&p.source==='mix');assert.equal(c.candidate,frame);assert.equal(c.locked,locked);assert.equal(p.offset,offset);
 const selected=x.choices.find(b=>b.frame===frame);assert(selected);
 const q=(frame*x.fd-selected.source/48000)*1000;
 assert(p.stamp.includes('临界拍')===!!selected.nearBoundary,'unexpected boundary label');
 const raw=p.stamp.match(/采样\s+([\d.]+)\s*ms/),shown=p.stamp.match(/量化\s+([+-]?[\d.]+)\s*ms/);
 assert(raw&&shown&&Math.abs(Number(raw[1])-selected.source/48)<.001&&Math.abs(Number(shown[1])-q)<.006,'wrong sample clock or quantization');
 assert.equal(p.pick,String(selected.sample));assert.equal(c.target,locked===null?null:locked+offset);
 if(locked===frame)assert(p.stamp.includes('锁拍 '+frame+' 帧')&&p.stamp.includes('目标峰 '+(frame+offset)+' 帧'));
 else assert(p.stamp.includes('待锁拍 '+frame+' 帧'));
 assert.equal(p.picker.lock[2],locked===frame?'true':'false');
 assert(p.hear.every((t,i)=>t&&t[0].includes('从 '+(frame+offset+i-1)+' 帧')),'incorrect neighboring audition titles');
}
function decide(stage,s,p,base){
 const x=s.spec;
 if(stage==='show'||stage==='hide')return {id:'audioPick',mode:'hint',key:'End',code:35,n:1};
 if(stage==='nearest')return {id:'audioPick',mode:'select',key:'Home',code:36,n:1,values:['nearest']};
 if(stage==='manual'){
  const n=p.picker.options.findIndex(o=>o[0]===String(x.measured));
  const start=p.pick==='strongest'?1:0;
  assert(n>=2&&n<24&&['nearest','strongest'].includes(p.pick)&&p.picker.options[start][0]===p.pick,'chosen sample is not in this mix');
  return {id:'audioPick',mode:'select',key:'ArrowDown',code:40,n:n-start,values:p.picker.options.slice(start+1,n+1).map(row=>row[0])};
 }
 if(stage==='lock')return {id:'audioLock'};
 if(stage==='minus')return {id:'bMinus'};
 if(stage==='center'||stage==='plus')return {id:'bPlus'};
 if(stage==='reset')return {id:base.saved.offset===null?'beatAuto':'bMinus'};
 assert(playback.includes(stage));
 const ix=playback.indexOf(stage);
 if(ix<3){assert(p.hear[ix]&&!p.hear[ix][1]&&p.hear[ix][2],'listen button is disabled, hidden or expired');return {id:['audioHearBefore','audioHear','audioHearAfter'][ix]};}
 const next=x.choices.find(b=>b.frame===x.alternate);
 const which=p.picker.near.findIndex(row=>row&&!row[1]&&!row[2]&&row[3]===String(next.sample));
 assert(which>=0,'no verified quick-preview button for the alternate beat');
 return {id:'audioNear'+(which+1),finish:stage==='P4'?'Escape':'audioLock'};
}
// This token only observes the chosen control. The original CEP journal has a
// 50-entry cap and normally no request IDs. Compare retained object identity.
function begin(token,control){
 return '(()=>{const k='+quote(token)+',c='+quote(control)+',d=id=>document.getElementById(id),e=d(c.id);'+
 'if(window[k]||!e||e.disabled||!e.getClientRects().length)throw Error("hidden or disabled audio control");'+
 'const j=DoveTransport.journal();if(!j.length)throw Error("missing journal");'+
 'const r={e,events:[],j,prior:document.activeElement,scroll:[],others:[]};'+
 'for(let a=e.parentElement;a;a=a.parentElement)r.scroll.push([a,a.scrollLeft,a.scrollTop]);'+
 'r.fn=x=>{r.events.push({kind:x.type,trusted:x.isTrusted,id:x.currentTarget.id,value:x.type==="change"?x.currentTarget.value:x.type==="keydown"?x.key:""});};'+
 'window[k]=r;const on=(node,type)=>{node.addEventListener(type,r.fn,true);r.others.push([node,type]);};'+
 'on(e,c.mode?"change":"click");if(c.finish==="Escape")on(e,"keydown");if(c.finish==="audioLock")on(d("audioLock"),"click");'+
 'e.scrollIntoView({block:"nearest"});if(c.mode)e.focus({preventScroll:true});return !c.mode||document.activeElement===e;})()';
}
function finish(token){
 return '(()=>{const k='+quote(token)+',r=window[k];if(!r)return null;try{'+
 'r.others.forEach(([node,type])=>node.removeEventListener(type,r.fn,true));'+
 'if(r.prior&&r.prior.isConnected&&r.prior.focus)r.prior.focus({preventScroll:true});'+
 'r.scroll.forEach(([x,a,b])=>{if(x.isConnected){x.scrollLeft=a;x.scrollTop=b;}});'+
 'const old=r.j,fresh=DoveTransport.journal(),end=fresh.lastIndexOf(old[old.length-1]);'+
 'const matched=end>=0&&end<old.length&&fresh.slice(0,end+1).every((x,i)=>old[old.length-1-end+i]===x);'+
 'const added=matched?fresh.slice(end+1):[],watched=added.filter(x=>/^audio|prepare|build/.test(x.action)).map(x=>[x.action,x.id||x.requestId||null,x.t,x.ms,x.code]);'+
 'return {keys:r.events,journal:{matched,prior:old.length,now:fresh.length,overlap:end+1,appended:added.length,watched}};'+
 '}finally{delete window[k];}})()';
}
function validateInputs(action,proof){
 const z=proof&&proof.journal;assert(z&&z.matched&&z.overlap>0&&z.overlap<=z.prior&&z.overlap+z.appended===z.now);
 assert.deepEqual(z.watched,[],'audio or generation action during local control');
 const k=(kind,id,value='')=>({kind,id,value,trusted:true});
 const events=action.mode==='hint'?[k('change','audioPick','hints')]:action.mode==='select'?
  action.values.map(v=>k('change','audioPick',v)):[k('click',action.id)];
 if(action.finish==='Escape')events.push(k('keydown',action.id,'Escape'));
 if(action.finish==='audioLock')events.push(k('click','audioLock'));
 assert.deepEqual(proof.keys,events,'untrusted, missing or duplicate user gesture');
}
function validateControl(stage,s,base,intent,row){
 const x=s.spec,b=intent.panel,p=row.panel,events=row.events;
 scope(s,b);scope(s,p);assert.deepEqual(row.host,intent.host);
 for(const k of ['session','project','comp','frame','source','scope','content','beat'])assert.deepEqual(b[k],p[k],k);
 for(const k of ['frames','auto','source','beat','scope'])assert.deepEqual(b.saved[k],p.saved[k],k);
 assert.deepEqual(b.cue.candidates,p.cue.candidates);assert.deepEqual(b.picker.frames,p.picker.frames);
 const action=decide(stage,s,b,base);assert.deepEqual(action,intent.action);validateInputs(action,events);
 if(['show','hide'].includes(stage)){
  const result=compare(stage,b.picker,p.picker,{keys:events.keys.map(k=>({trusted:k.trusted,action:k.value})),journal:events.journal});
  if(stage==='show'&&s.key==='weak')assert(p.picker.options.some(([id,label])=>+id===x.measured&&label.startsWith('同帧弱拍')),'no live same-frame weak label');
  return result;
 }
 if(stage==='nearest'){
  assert.equal(p.pick,'nearest');assert(measure(s,p).matched);
  return {selected:p.pick,candidate:p.cue.candidate,target:p.cue.target,lock:p.cue.locked};
 }
 const offset=stage==='minus'?-1:stage==='plus'?1:0;
 const frame=stage==='P5'?x.alternate:x.selected;
 checkChoice(p,s,frame,stage==='manual'?null:frame,offset);
 if(stage==='reset')assert.equal(p.saved.offset,base.saved.offset);
 const out={candidate:p.cue.candidate,target:p.cue.target,lock:p.cue.locked,offset:p.offset,stamp:p.stamp};
 if(['P1','P2','P3'].includes(stage)){
  out.playFrame=x.selected+playback.indexOf(stage)-1;
  assert(p.stamp.includes('从 '+out.playFrame+' 帧试听'));
 }else if(['P4','P5'].includes(stage)){
  assert(row.interim);const interim=row.interim;
  assert.equal(interim.session,b.session);assert.equal(interim.comp,b.comp);assert.equal(interim.frame,b.frame);
  checkChoice(interim,s,x.alternate,x.selected,0);
  assert(interim.stamp.includes('仍锁 '+x.selected));
  out.preview=x.alternate;out.previewTarget=interim.cue.target;
 }
 if(playback.includes(stage)){assert(!p.stamp.includes('无法试听'));out.audibility='unobserved';}
 return out;
}
function ledger(home,s,mk=false){
 let p=home;
 for(const name of ['live',s.id,s.content]){
  p=path.join(p,name);
  if(mk||fs.existsSync(p))folder(p,mk);
 }
 const record=(stage,type='receipt')=>{assert(order.includes(stage));assert(/^(intent|declined|receipt|temp|observed-\d+|reply|keys|interim)$/.test(type));return path.join(p,s.key+'.'+stage+'.'+type+'.json');};
 const exists=(step,type='receipt')=>fs.existsSync(record(step,type));
 const read=(stage,type='receipt')=>{
  const file=record(stage,type),a=load(file);assert.equal(a.content,s.content);
  if(a.script!==digest(__filename)){
   const old='611f4d14bd5fe48e14847e7f2d31348372567195205cb83425677d920d05ef55';
   assert.equal(a.script,old);assert.equal(s.content,'bca35d06');checked(home,'qa-v1.cjs.txt',old);
   const allowed=load(checked(home,'qa-v1-files.json','1532fff6ab1fd592fec1407660c7b2a6aada3e8e6bd66c9ea0d0d95d16f75a9b'));
   assert.equal(digest(file),allowed[path.basename(file)],'only preserved v1 receipts');
  }
  assert.equal(a.key,s.key);assert.equal(a.asset,s.sha256);assert.equal(a.plan,PLAN);assert.equal(a.stage,stage);
  if(type==='receipt')assert.equal(a.intent,hash(read(stage,'intent')));
  return a;
 };
 const meta=stage=>({utc:now(),content:s.content,stage,key:s.key,plan:PLAN,script:digest(__filename),asset:s.sha256});
 const pending=()=>order.filter(k=>exists(k,'intent')&&!exists(k)&&!exists(k,'declined'));
 return {record,exists,read,meta,pending};
}
function allowed(stage,L){
 assert(order.includes(stage));assert.deepEqual(L.pending(),[],'unsettled action, inspect and recover before continuing');
 assert(!L.exists('restore','intent'),'already restoring');
 assert(!L.exists(stage,'intent'),'duplicate operation blocked');
 if(stage==='restore'){L.read('create');return;}
 assert(!order.some(k=>L.exists(k,'declined')),'a failed control was retired. Restore only.');
 if(stage==='create'){assert(order.every(k=>!L.exists(k,'intent')&&!L.exists(k)),'not a fresh fixture');return;}
 if(stage==='nearest'){L.read('reset');return;}
 assert(!L.exists('nearest','intent'),'already returned to nearest, restore only');
 const prior=playback.includes(stage)?'reset':order[order.indexOf(stage)-1];
 L.read(prior);
 if(playback.includes(stage)){
  assert(!L.exists('P5','intent'),'alternate already committed');
  if(stage==='P5')L.read('P4');
 }
}
function confirmHost(s,L,stage,observed){
 const {panel:p,host:v}=observed,b=L.read('create','intent');
 initial(b.panel);scope(s,p);healthy(s,v,p);stable(b.host,v);valid(s,v);
 assert.equal(p.session,b.panel.session);assert.equal(p.project,b.panel.project);
 if(stage!=='create'){
  const created=L.read('create').host;
  for(const k of ['id','source','layer','frame','duration','fd'])assert.equal(v[k],created[k]);
  assert.deepEqual(v.win,created.win,'audio window changed');
 }
 assert.equal(v.active,stage==='restore'?2:v.id);
}
function priorState(stage,s,L,before){
 const {panel:p,host:v}=before;
 if(stage==='create'){
  initial(p);assert.equal(v.id,null);assert.equal(v.active,2);assert(!v.queue.length,'lab queue must be empty');return;
 }
 confirmHost(s,L,'analyze',before);
 if(stage==='restore')return;
 if(stage==='analyze'){initial(p);return;}
 const a=L.read('analyze');
 assert(a.measurement.matched,'live export differed; retain this mismatch and restore');
 assert(p.beat&&p.picker.visible,'expand audio tools before checking');
 if(stage==='nearest'){
  assert.equal(p.saved.offset,L.read('create','intent').panel.saved.offset);
  assert(/^\d+$/.test(p.pick)&&p.cue.locked!==null);return;
 }
 if(playback.includes(stage)){
  checkChoice(p,s,s.spec.selected,s.spec.selected,0);assert.equal(p.saved.offset,L.read('create','intent').panel.saved.offset);
  return;
 }
 const earlier=L.read(order[order.indexOf(stage)-1]).panel;
 for(const k of ['session','project','comp','frame','offset','source','cue','pick','beat','scope','saved'])assert.deepEqual(earlier[k],p[k],k);
 assert.deepEqual(earlier.picker.options,p.picker.options);
 if(stage==='show'||stage==='hide')assert.equal(p.picker.options.at(-1)[1],stage==='show'?'查看节拍提示':'隐藏节拍提示');
}

// One historic operation only. v1 saved the completed render and full controls
// before its rule assertion failed. The transport journal later rolled over.
// No new operator can use these hashes for a different operation.
const historic={
 content:'bca35d06',stage:'analyze',key:'exact',id:'ae501',
 script:'611f4d14bd5fe48e14847e7f2d31348372567195205cb83425677d920d05ef55',
 intent:'00d6ba74851b4935e1542e81d1aa0612f377deecbeada9976d97d4ddff5ef522',
 temp:'fce04c3e1a5303fab482ef33c1f79c850c04c5d6df8037e4d6bdf76d3f0105ec',
 observed:'37ad35ad5f205f97814f566469009cfbec86e7ddc9fbb6c4454694eadf76d3fe',
 priorRead:'3bdf72814052b421d615758abb7b34de24923afd715b3b1426e483fcaabfd846'
};
const waveExpr='(()=>{const c=document.getElementById("beatWave");if(!c||c.hidden||c.width!==600||c.height!==56)return null;'+
 'const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let a="";'+
 'for(let i=0;i<d.length;i+=2048)a+=String.fromCharCode.apply(null,d.subarray(i,i+2048));'+
 'return {width:c.width,height:c.height,rgba:btoa(a)};})()';
function checkWave(s,image){
 assert(image&&image.width===600&&image.height===56,'missing current canvas');
 const d=Buffer.from(image.rgba,'base64');assert.equal(d.length,600*56*4);assert.equal(d.toString('base64'),image.rgba);
 const x=t=>Math.round((t-s.spec.first)*600/(s.spec.end-s.spec.first));
 const match=(t,lo,hi,color)=>{
  let hits=0;
  for(let y=lo;y<hi;y++){
   for(let i=x(t)-2;i<=x(t)+2;i++){
    const n=(600*y+i)*4;
    if(d[n+3]>=80&&color.every((v,j)=>Math.abs(v-d[n+j])<14)){hits++;break;}
   }
  }
  assert(hits>=(hi-lo)*.8,'canvas evidence missing near '+t);return {frame:t,x:x(t),hits};
 };
 const marks=[match(s.spec.pointer,0,10,[255,241,223]),match(s.spec.selected,0,10,[245,185,107]),
  match(s.spec.alternate,48,56,[145,111,77])];
 // panel.js draws after the audio UI using one-pixel strokes (#916f4d,
 // #fff1df and #f5b96b). Pin the actual half-coverage six pixels and
 // the entire 600 x 56 RGBA plane from the first canvas observation.
 const scan=[];
 for(let i=0;i<600;i++){const n=(600*51+i)*4;if(d[n+3])scan.push([i,...d.slice(n,n+4)]);}
 assert.deepEqual(scan,[[299,255,241,223,127],[300,255,241,223,127],[304,211,160,96,191],
  [305,211,160,96,191],[314,145,110,76,127],[315,145,110,76,127]]);
 assert.equal(sha(d),'ccfa417cbd8aa0f0b08cdc2b1281e3f03d2c8ee097c5b7717fe001ca8c6b9e6c');
 return {canvasSha256:sha(d),marks,originalCanvasCaptured:false};
}
function historicExact(s,L,intent,row){
 assert.equal(s.id,historic.id);assert.equal(s.content,historic.content);assert.equal(s.key,historic.key);
 const get=(type,checksum)=>{const file=L.record('analyze',type),v=load(file);assert.equal(digest(file),checksum);return v;};
 assert.deepEqual(get('intent',historic.intent),intent);assert.equal(intent.script,historic.script);
 const original=get('observed-1797723639578',historic.observed),prior=get('observed-1797723859467',historic.priorRead);
 assert.equal(original.script,historic.script);assert.equal(original.recovered,false);
 assert.equal(prior.recovered,true);assert.equal(row.recovered,true);
 assert.equal(row.script,digest(__filename));assert.equal(original.intent,hash(intent));
 assert.deepEqual(original.temp,get('temp',historic.temp));
 priorState('analyze',s,L,intent);
 confirmHost(s,L,'analyze',original);
 assert.deepEqual(original.host,intent.host);
 for(const k of ['content','stage','key','asset','plan'])assert.equal(original[k],intent[k]);
 assert.deepEqual(original.panel.journal.map(v=>[v.action,v.code]),[['audioSources','ok'],['audioInspect','ok'],['audioRender','ok']]);
 assert.deepEqual(original.panel.picker.actions,original.panel.journal.map(x=>[x.action,x.id||x.requestId||null,x.t,x.ms,x.code]));
 for(const recovery of [prior,row]){
  for(const k of ['content','stage','key','asset','plan','intent','temp','host'])assert.deepEqual(recovery[k],original[k],k);
  const expected=JSON.parse(JSON.stringify(original.panel));
  // The pinned earlier read already saw both filtered views empty. Any
  // intervening audio/prepare/build entry is grounds to refuse recovery.
  expected.journal=[];expected.picker.actions=[];
  if(recovery===row&&Date.parse(row.utc)-Date.parse(original.utc)>=300000){
   // The immutable production build expires the audition after five minutes.
   // This changes exactly the two stamps and five enabled states. Do not
   // treat this as permission to recreate the clip, render or listen.
   expected.stamp+=' · 重新分析可试听';expected.picker.stamp=expected.stamp;
   expected.hear.forEach(t=>t[1]=true);expected.picker.near.forEach(t=>t[2]=true);
  }
  assert.deepEqual(recovery.panel,expected,'host remained active but audio controls changed');
 }
 const lastRead=get('observed-1797724002307','1e94635b71d9c9ac1591c7d8873a41b8583af306609c895f11faffc43d69bdb5');
 for(const k of ['content','key','stage','asset','plan','intent','temp','host','panel','recovered','currentWave']){
  assert.deepEqual(row[k],lastRead[k],k);
 }
 const proof=checkWave(s,row.currentWave);
 proof.firstWaveObservation='1e94635b71d9c9ac1591c7d8873a41b8583af306609c895f11faffc43d69bdb5';
 const first=validate(s,L,'analyze',intent,original);
 assert(first.matched&&first.observedRule==='strongest');assert.deepEqual(measure(s,row.panel),first);
 return {...first,history:{...historic,priorJournal:'empty',currentJournal:'empty',...proof,
  source:'exact.analyze.observed-1797723639578.json',auditionExpired:row.panel.hear.every(t=>t[1])}};
}

function validate(s,L,stage,intent,row){
 confirmHost(s,L,stage,row);
 const p=row.panel,b=L.read('create','intent');
 if(stage==='create'){initial(p);return {fixture:row.host.id,source:row.host.source};}
 if(stage==='restore'){
  initial(p);assert.equal(p.frame,b.panel.frame);assert.deepEqual(p.saved,b.panel.saved);
  assert.equal(p.comp,2);return {active:p.comp,frame:p.frame,originalControls:true};
 }
 if(stage==='analyze'){
  assert(row.temp&&row.temp.observed.length===1,'expected one temporary audio render');
  assert.deepEqual(row.temp.remaining,[]);assert.deepEqual(row.temp.warnings,[]);
  if(row.recovered&&row.currentWave)return historicExact(s,L,intent,row);
  for(const action of ['audioInspect','audioRender']){
   const prior=intent.panel.journal.filter(t=>t.action===action),current=p.journal.filter(t=>t.action===action);
   assert(current.length&&current.at(-1).code==='ok');assert.notDeepEqual(current,prior,'no new '+action);
  }
  return measure(s,p);
 }
 return validateControl(stage,s,b.panel,intent,row);
}
function finalReview(s,L){
 assert.deepEqual(L.pending(),[]);
 const checks={};
 for(const stage of order){
  if(!L.exists(stage)){assert(!required.includes(stage),'missing '+stage+' receipt');continue;}
  const row=L.read(stage),intent=L.read(stage,'intent');
  priorState(stage,s,L,intent);
  const x=validate(s,L,stage,intent,row);assert.deepEqual(row.measurement,x);
  checks[stage]=row.measurement;
 }
 assert.equal(checks.analyze.matched,true);
 return {key:s.key,content:s.content,restored:true,checks,playback:playback.filter(k=>checks[k]),
  acoustic:'Not observed. Only panel events and numerical offsets have been checked.'};
}
async function launch(){
 const {id,op,key,arg,opt}=args(process.argv.slice(2)),d=space(arg);
 const lab='C:\\DoveLab\\RN20261219';assert.equal(process.env.DOVE_LAB,lab);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const out=folder(path.join(lab,id)),cfg=load(path.join(out,'cep-stage.json'));
 assert.equal(cfg.run,id);assert.equal(cfg.output,out);assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 assert.equal(path.join(path.dirname(cfg.proof),'audio-audit'),d.root);
 const s=fixture(d.root,key,cfg.content);
 checkedProduct(path.join(lab,'backup',s.content,'Dove'),d.verify);
 const L=ledger(d.out,s,op==='create'),code=fragment(s),{record,exists,read,meta}=L;
 if(op==='verify'){console.log(JSON.stringify(finalReview(s,L)));return;}
 const C=require('./controls.cjs');
 const readPanel=()=>C.js(panel),view=async()=>{
  const p=await readPanel(),v=await C.probe(code.read,{quiet:true});
  v.baseHash=hash(v.baseLayers);delete v.baseLayers;
  healthy(s,v,p);scope(s,p);return {panel:p,host:v};
 };
 const idle=async()=>{
  await C.until('!DoveStudioState().busy&&!DovePanelInfo().progress',30000);
  return view();
 };
 const activate=async(id,frame)=>{
  await C.focus();await C.until('DoveStudioState().compId==='+Number(id)+'&&DoveStudioState().frame==='+Number(frame)+'&&!DoveStudioState().busy',25000);
 };
 const press=async(key,code)=>{
  const data={key,code:key,nativeVirtualKeyCode:code,windowsVirtualKeyCode:code,modifiers:0};
  await C.call('Input.dispatchKeyEvent',{...data,type:'rawKeyDown'});
  await C.call('Input.dispatchKeyEvent',{...data,type:'keyUp'});
 };
 const setBeat=async desired=>{
  if((await readPanel()).beat===desired)return;
  await C.click('#beatSwitch');await C.until('DoveStudioState().beat==='+String(desired)+'&&!DoveStudioState().busy',20000);
  await C.wait(160);
 };
 const hostAction=async(stage,intent)=>{
  if(stage==='create'){
   const r=await C.probe(code.create,{quiet:true});save(record(stage,'reply'),r);await activate(r.id,s.spec.pointer);return;
  }
  const b=read('create','intent').panel;
  if(stage==='restore'){
   const p=intent.panel;
   if(p.saved.offset!==b.saved.offset){
    assert(Math.abs(p.offset)<=1&&b.offset===0);
    if(b.saved.offset===null)await C.click('#beatAuto');
    else{assert.notEqual(p.offset,0);await C.click(p.offset===-1?'#bPlus':'#bMinus');}
    await C.wait(150);assert.equal((await readPanel()).saved.offset,b.saved.offset);
   }
   await setBeat(false);
   const ready=await idle();confirmHost(s,L,'analyze',ready);
   const r=await C.probe(code.restore(ready.host),{quiet:true});save(record(stage,'reply'),r);await activate(2,b.frame);return;
  }
  assert.equal(stage,'analyze');await setBeat(true);
  const ready=await idle();confirmHost(s,L,'analyze',ready);assert(!ready.panel.cue);
  assert.equal(path.resolve(ready.panel.temp),path.resolve(cfg.temp));
  folder(path.resolve(cfg.temp));
  const observed=new Set(),warnings=[];
  const watch=fs.watch(cfg.temp,(ev,n)=>{if(n&&/^DoveAudio-[a-f0-9]{32}$/.test(n))observed.add(n);});
  watch.on('error',e=>warnings.push(e.message));
  try{
   await C.click('#audioAnalyze');
   await C.until('!!DoveAudioUI.cue(DoveStudioState())&&!DovePanelInfo().progress&&!DoveStudioState().busy',60000);
  }finally{
   await C.wait(140);watch.close();
   save(record(stage,'temp'),{observed:[...observed],remaining:[...observed].filter(n=>fs.existsSync(path.join(cfg.temp,n))),warnings});
  }
 };
 const control=async(stage,intent)=>{
  const {action:a,token}=intent;
  try{
   assert.equal(await C.js(begin(token,a)),true,'did not enter the intended audio control');
   if(a.mode){
    for(let i=0;i<a.n;i++){
     await press(a.key,a.code);
     if(a.mode==='select')assert.equal((await readPanel()).pick,a.values[i]);
    }
    if(a.mode==='hint')await C.until('document.getElementById("audioPick").options[document.getElementById("audioPick").options.length-1].textContent==='+quote(stage==='show'?'隐藏节拍提示':'查看节拍提示'),11000);
   }else{
    await C.click('#'+a.id);
    if(playback.includes(stage))await C.wait(620);
    if(a.finish){
     const middle=await readPanel();save(record(stage,'interim'),middle);
     checkChoice(middle,s,s.spec.alternate,s.spec.selected,0);
     if(a.finish==='Escape'){
      assert.equal(await C.js('document.activeElement.id'),a.id);
      await press('Escape',27);
     }else await C.click('#audioLock');
    }
   }
   await C.wait(110);
  }finally{save(record(stage,'keys'),await C.js(finish(token)));}
 };
 const observe=async(stage,intent,recovered)=>{
  const snapshot=await idle(),row={...meta(stage),intent:hash(intent),recovered,...snapshot};
  for(const key of ['temp','keys','interim'])if(exists(stage,key))row[key==='keys'?'events':key]=load(record(stage,key));
  if(recovered&&stage==='analyze'&&s.key===historic.key&&s.content===historic.content&&intent.script===historic.script){
   assert.deepEqual(L.pending(),['analyze']);assert.equal(digest(s.wav),s.sha256);
   assert(!fs.existsSync(path.join(cfg.temp,row.temp.observed[0])));
   row.currentWave=await C.js(waveExpr);
   const after=await idle();assert.deepEqual(after,snapshot,'read changed during canvas observation');
  }
  save(record(stage,'observed-'+Date.now()),row);
  row.measurement=validate(s,L,stage,intent,row);
  save(record(stage),row);console.log(JSON.stringify({content:s.content,key,stage,recovered,result:row.measurement}));
 };
 async function run(stage){
  allowed(stage,L);
  const before=await idle();priorState(stage,s,L,before);
  const intent={...meta(stage),...before},local=controls.includes(stage)||playback.includes(stage)||stage==='nearest';
  if(local){
   intent.action=decide(stage,s,before.panel,L.read('create','intent').panel);intent.token='__doveGesture'+crypto.randomBytes(16).toString('hex');
  }
  guard(s.wav);assert.equal(digest(s.wav),s.sha256);
  save(record(stage,'intent'),intent);
  if(local)await control(stage,intent);else await hostAction(stage,intent);
  await observe(stage,intent,false);
 }
 await C.main(async()=>{
  if(op==='inspect'){
   const {host:v,panel:p}=await view();
   console.log(JSON.stringify({key,content:s.content,active:v.active,frame:p.frame,fixture:v.id,temp:v.temporary,queue:v.queue,
    selected:p.pick,offset:p.offset,beat:p.beat,stamp:p.stamp,cue:p.cue,buttons:p.hear,pending:L.pending(),receipts:order.filter(k=>exists(k))}));return;
  }
  if(op==='retire'){
   assert.deepEqual(L.pending(),[opt]);
   const intent=read(opt,'intent'),v=await view();
   confirmHost(s,L,'analyze',v);
   // Retire a completed and observed control failure only. An active
   // render, unresolved AE write, switched fixture or missing proof blocks it.
   if(opt==='analyze'){
    const temp=load(record(opt,'temp')),row=v.panel.journal.filter(x=>x.action==='audioRender').at(-1);
    assert(row&&row.code&&!/TIMEOUT|UNKNOWN|UNCERTAIN/.test(row.code));
    assert(temp.observed.length===1&&!temp.remaining.length&&!temp.warnings.length);
    assert.deepEqual(v.host,intent.host);
    assert(v.panel.cue||row.code!=='ok');
   }else{
    const events=load(record(opt,'keys'));
    assert(events&&events.journal&&events.journal.matched&&!events.journal.watched.length);
    assert.deepEqual(v.host,intent.host);
    assert(!(await C.js('Boolean(window['+quote(intent.token)+'])')));
   }
   save(record(opt,'declined'),{...meta(opt),...v,intent:hash(intent),passed:false});
   console.log('retired failure; restore only',opt);return;
  }
  if(op==='recover'){
   assert.deepEqual(L.pending(),[opt]);await observe(opt,read(opt,'intent'),true);return;
  }
  if(op==='controls'){
   for(const stage of controls){if(exists(stage))read(stage);else await run(stage);}
   return;
  }
  await run(op);
 });
}
module.exports={waveExpr,checkWave,historicExact,PLAN,args,fixture,ledger,panel,measure,checkChoice,decide,begin,finish,validateInputs,validateControl,scope,
 initial,allowed,confirmHost,priorState,validate,finalReview,controls,playback,order};
if(require.main===module){os.setPriority(0,10);launch().catch(e=>{console.error(e);process.exitCode=1;});}