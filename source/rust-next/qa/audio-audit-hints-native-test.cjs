'use strict';
// Unit tests only. This file cannot open a CEP connection or send keystrokes.
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {state,begin,finish,compare,same,mode}=require('./audio-audit-hints-native.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
function mock(){
 const document={activeElement:null},window={},listeners=new Set();
 const root={isConnected:true,scrollLeft:8,scrollTop:100,parentElement:null};
 const prior={isConnected:true,focus(){document.activeElement=this;}};
 prior.focus();
 const picker={parentElement:root,disabled:false,value:'nearest',getClientRects:()=>[{}],
  options:[{value:'nearest',textContent:'最近可靠拍'},{value:'48000',textContent:'30 帧'},{value:'hints',textContent:'查看节拍提示'}],
  focus(){document.activeElement=this;},
  scrollIntoView(){root.scrollTop=777;root.scrollLeft=0;},
  addEventListener(k,cb,capture){assert(capture);assert.equal(k,'change');listeners.add(cb);},
  removeEventListener(k,cb,capture){assert(capture);assert.equal(k,'change');listeners.delete(cb);}
 };
 document.getElementById=k=>k==='audioPick'?picker:null;
 const journal=[{action:'audioInspect',id:'a'}];
 const env=vm.createContext({window,document,getComputedStyle:()=>({visibility:'visible'}),
   DoveStudioState:()=>({session:'s',projectKey:'p',compId:8,frame:29,audioSource:'mix',beat:true,scope:'new'}),
   DovePanelInfo:()=>({page:'library',connected:true}),DoveRust:{details:()=>({content:'abc',alive:true})},
   DoveAudioUI:{cue:()=>({candidate:30,target:30})},DoveTransport:{journal:()=>journal.slice()}});
 const call=script=>vm.runInContext(script,env);
 return {call,root,prior,picker,listeners,document,window,journal};
}
test('offline probe focuses once, records trusted flag and restores focus, scroll, listener and token',()=>{
 const {call,root,prior,picker,listeners,document,window}=mock(),token='temporary';
 assert.equal(mode(clone(call(state))),'查看节拍提示');
 assert.equal(call(begin(token)),true);assert.equal(document.activeElement,picker);
 assert.throws(()=>call(begin(token)));assert.equal(listeners.size,1);
 assert.equal(root.scrollTop,777);
 picker.value='hints';for(const record of listeners)record({isTrusted:true,target:picker});
 assert.deepEqual(clone(call(finish(token))).keys,[{trusted:true,action:'hints'}]);assert.equal(call(finish(token)),null);
 assert.equal(document.activeElement,prior);assert.equal(root.scrollTop,100);assert.equal(root.scrollLeft,8);
 assert.equal(listeners.size,0);assert(!window[token]);
});
test('closed, missing or disabled picker cannot dispatch',()=>{
 for(const t of ['closed','missing','disabled']){
  const {call,picker,listeners}=mock();
  if(t==='closed')picker.getClientRects=()=>[];
  if(t==='missing')picker.options.pop();
  if(t==='disabled')picker.disabled=true;
  assert.throws(()=>mode(clone(call(state))));
  assert.throws(()=>call(begin('guard')));assert.equal(listeners.size,0);
 }
});
test('identity checks reject changed context, untrusted events, changed rows, stale labels or duplicate keys',()=>{
 const before=clone(mock().call(state));before.stamp='候选 30 帧';before.summary='白线为指针';before.frames=['12',false,false,'','手动'];
 before.lock=['锁拍',false,'false'];before.near=[['30',false,false,'48000']];before.sourceValue='mix';
 const after=clone(before);after.options[1][1]='节拍倾向 · 30 帧';after.options.at(-1)[1]='隐藏节拍提示';after.stamp+=' · 节拍倾向 30 帧';
 const events=[{trusted:true,action:'hints'}];
 assert.equal(compare('show',before,after,events).count,1);
 assert.equal(compare('hide',after,before,events).count,0);
 for (const k of ['session','project','comp','frame','source','sourceValue','beat','scope','cue','offset','selected','summary','frames','lock','near','actions','content']){
  const tampered=clone(after);tampered[k]='other';assert.throws(()=>same(before,tampered),k);
 }
 for(const e of [[],[...events,...events],[{trusted:false,action:'hints'}],[{trusted:true,action:'48000'}]])
  assert.throws(()=>compare('show',before,after,e));
 for(const fix of [x=>x.options.splice(1,1),x=>x.options[1][0]='old',x=>x.options[1][1]='31 帧',x=>x.options.reverse(),x=>x.stamp='候选 30 帧'])
  {const tmp=clone(after);fix(tmp);assert.throws(()=>compare('show',before,tmp,events));}
 const leak=clone(before);leak.stamp=after.stamp;assert.throws(()=>compare('hide',after,leak,events));
 const blank=clone(after);blank.stamp='候选 30 帧 · 附近未见明显节拍倾向';blank.options[1][1]=before.options[1][1];
 assert.equal(compare('show',before,blank,events).count,0);
 assert(!Object.keys(require.cache).some(k=>/[\\/]controls\.cjs$/.test(k)));
});

test('journal identities distinguish rollover from duplicate, erased and newly dispatched audio actions',()=>{
 for(const mode of ['rolled','duplicate','erased','same-time','prepare','build']){
  const {call,picker,listeners,journal}=mock(),token='proof';
  journal.unshift({action:'audioRender',id:'old'});
  while(journal.length<50)journal.push({action:'status'});
  const before=clone(call(state));before.stamp='measured';
  assert.equal(call(begin(token)),true);
  picker.value='hints';for(const key of listeners)key({isTrusted:true,target:picker});
  journal.shift();
  if(mode==='erased')journal.length=0;
  if(mode==='same-time')journal[journal.length-1]={action:'status'};
  journal.push(mode==='duplicate'?{action:'audioInspect',id:'a'}:{action:['build','prepare'].includes(mode)?mode:'status'});
  const event=clone(call(finish(token)));
  const after=clone(before);after.actions=clone(call(state)).actions;after.options.at(-1)[1]='隐藏节拍提示';
  after.stamp+=' · 附近未见明显节拍倾向';
  if(mode==='rolled'){
   assert.equal(event.journal.overlap,49);assert.equal(event.journal.appended,1);
   assert.deepEqual(event.journal.watched,[]);
   assert.equal(compare('show',before,after,event).count,0);
  }else assert.throws(()=>compare('show',before,after,event),mode);
 }
});
