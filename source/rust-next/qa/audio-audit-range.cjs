'use strict';
// Instrument one known rejected tail in an isolated project. No rendering, IO targets, saved edits, source edits, layer changes or UI clicks.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {original,bind,controller,save,load,hash}=require('./audio-audit-refused.cjs');
const {digest}=require('./audio-audit-predict.cjs');
function build(t){
 const src='C:\\DoveLab\\RN20261219\\backup\\3cba135b\\Dove\\jsx\\audio.jsx';
 assert.equal(digest(src),'679c36cb4cab52a56b2dbc98170e8b4ad7fbef148fdfc00e0f5782eb8d0f85c8');
 const text=fs.readFileSync(src,'utf8'),func=text.slice(text.indexOf('function renderPolicy('),text.indexOf('function render(c, cut, o)'));
 assert(func.includes('function audioTemplate(')&&!func.includes('.render(')&&!func.includes('new File('));
 const begin=t.code.read.slice(0,t.code.read.indexOf('var win=null;'));
 assert(begin.includes('partial fixture')&&begin.includes('different host content'));
 const code=begin+func+String.raw`
 function fail(msg,code){return Error(code+': '+msg);}
 if(p.numItems!==89||rq.numItems!==0||!active||!qa||active.id!==15798||qa.id!==15798||recording.id!==15810||a.id!==15811||
    shadow.length||Math.round(qa.time/qa.frameDuration)!==900||Math.round(c.time/c.frameDuration)!==61)throw Error('tail no longer isolated');
 var prior=qa.time,base=c.time,fr=qa.frameDuration,info=g.DoveAudio.inspect(qa,{time:prior},{sourceId:'mix'});
 if(info.signature!=='1935ad2d'||!info.available||Math.round(info.windowStart/fr)!==781||Math.round(info.duration/fr)!==219)throw Error('unexpected source');
 var answer={duration:info.duration,sourceFd:fr,sourceFps:qa.frameRate,source:qa.duration,cut:prior,rows:[],cleanup:[]};
 function trial(kind,rate,pad){
   var w=null,row={kind:kind,requested:rate,pad:pad,spans:[]},tap=null,item=null;
   answer.rows.push(row);
   function record(k,n){
     row.spans.push({op:k,requested:n,start:item.timeSpanStart,dur:item.timeSpanDuration,
       sourceFrames:item.timeSpanDuration/fr,viewFrames:item.timeSpanDuration/w.frameDuration,
       diffMs:(item.timeSpanDuration-info.duration)*1000});
   }
   function probe(k,n){
     if(!(n>0)||n>w.duration-.4*fr)throw Error('unsafe duration');
     item.timeSpanDuration=n;record(k,n);
   }
   try{
     if(rq.rendering||rq.numItems!==0||p.numItems!==89||!p.activeItem||p.activeItem.id!==15798)throw Error('precondition changed');
     w=p.items.addComp('__Dove_Audio_Window',4,4,1,info.duration+pad*fr,rate);
     row.id=w.id;w.displayStartTime=0;
     row.fd=w.frameDuration;row.fps=w.frameRate;row.duration=w.duration;row.viewFrames=w.duration/w.frameDuration;
     tap=w.layers.add(qa);tap.startTime=-info.windowStart;tap.inPoint=0;tap.outPoint=info.duration;tap.audioEnabled=true;
     row.tap=[tap.startTime,tap.inPoint,tap.outPoint];
     item=rq.items.add(w);record('new',null);
     renderPolicy(item);row.template=audioTemplate(item);record('template',null);
     if(item.timeSpanStart!==0)item.timeSpanStart=0;
     if(item.timeSpanStart!==0)throw Error('start refused');
     probe('actual',info.duration);
     probe('219fd',219*fr);
     probe('219view',219*w.frameDuration);
     probe('minus0.1frame',info.duration-.1*fr);
     probe('plus1us',info.duration+0.000001);
     probe('plus100us',info.duration+0.0001);
     probe('plus0.1frame',info.duration+.1*fr);
   }catch(err){row.error=String(err)+' line '+err.line;}
   finally{
     if(item)try{item.remove();}catch(e){answer.cleanup.push('queue '+e.message);}
     if(w)try{w.remove();}catch(e){answer.cleanup.push('view '+e.message);}
     try{if(qa.time!==prior)qa.time=prior;}catch(e){answer.cleanup.push('pointer '+e.message);}
   }
   return !row.error&&answer.cleanup.length===0&&rq.numItems===0&&p.numItems===89&&qa.time===prior&&c.time===base;
 }
 if(trial('raw',1/fr,1)&&trial('source',qa.frameRate,1))trial('decimal',29.97,2);
 answer.finalState={items:p.numItems,queue:rq.numItems,active:p.activeItem?p.activeItem.id:null,time:qa.time,base:c.time};
 return answer;
`;
 assert(!/\.render\s*\(|\.openInViewer\s*\(|\.save\s*\(|\.file\s*=(?!=)|\.write\s*\(/.test(code));
 new Function(code);
 return code;
}
function action(){
 const [id,op,which,arg,...rest]=process.argv.slice(2);assert.equal(id,'ae501');assert.equal(which,'tail');assert.equal(rest.length,0);
 assert(['check','probe','recover','verify'].includes(op));
 const dir=path.resolve(arg),t=['check','verify'].includes(op)?original(dir):bind(dir),code=build(t);
 const f=t.key,src=hash(code),intent=f('range.intent'),reply=f('range.reply'),receipt=f('range.receipt');
 const check=()=>{
  const a=load(intent),b=load(reply);assert.equal(a.src,src);assert.equal(b.intent,hash(a));assert.deepEqual(a.failure,t.failure);
  assert.deepEqual(b.value.cleanup,[]);assert.equal(b.value.finalState.active,15798);assert.equal(b.value.finalState.queue,0);assert.equal(b.value.finalState.items,89);
  t.guardState(a.host,a.panel);
  return b;
 };
 if(op==='check'){assert(!require.cache[require.resolve('./controls.cjs')]);console.log({src,dispatch:fs.existsSync(intent)});return;}
 if(op==='verify'){
  const b=check(),r=load(receipt);assert.equal(r.reply,hash(b));t.guardState(r.host,r.panel);
  console.log(JSON.stringify(b.value));return;
 }
 assert(!fs.existsSync(f('restore.intent')));assert(!fs.existsSync(receipt));assert.equal(fs.existsSync(intent),op==='recover','no retry');
 const {C,idle}=controller(t);
 C.main(async()=>{
  if(op==='probe'){
   const before=await idle();assert.equal(before.panel.beat,true);assert.deepEqual(before.host.queue,[]);assert.equal(before.host.items,89);
   const x={...before,src,utc:new Date().toISOString(),failure:t.failure};save(intent,x);
   const value=await C.probe(code,{quiet:true});save(reply,{value,intent:hash(x)});
  }
  const b=check(),v=await idle();assert.equal(v.panel.beat,true);
  save(receipt,{...v,reply:hash(b),recovered:op==='recover',utc:new Date().toISOString()});
  console.log(JSON.stringify(b.value));
 });
}
module.exports={build};
if(require.main===module)action();