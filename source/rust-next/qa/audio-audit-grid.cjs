'use strict';
// Dedicated no-media/no-output test on 3cba135b ae501. Does not touch an existing timeline or render.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {original,bind,save,load,hash}=require('./audio-audit-refused.cjs');
const {digest}=require('./audio-audit-predict.cjs');
const {healthy,panelExpr}=require('./audio-audit-live.cjs');
const fps=[[24000,1001],[24,1],[25,1],[2997,100],[30000,1001],[30,1],[50,1],[60000,1001]];
function build(t){
 const begin=t.code.read.slice(0,t.code.read.indexOf('var win=null;'));
 assert(begin.includes('partial fixture')&&begin.includes('different host content'));
 const code=begin+'var rates='+JSON.stringify(fps)+';'+String.raw`
 if(rq.numItems!==0||rq.rendering||!active||active.id!==2||!qa||qa.id!==15798||recording.id!==15810||a.id!==15811||
    shadow.length||Math.round(qa.time/qa.frameDuration)!==900||Math.round(c.time/c.frameDuration)!==61)throw Error('not isolated');
 var before=p.numItems,prior=qa.time,base=c.time,answer={items:p.numItems,rows:[],cleanup:[]};
 function one(qrate){
    var w=null,row={request:qrate,spans:[]},item=null;
    answer.rows.push(row);
    function record(tag,origin,duration){
       if(origin<0||duration<=0||origin+duration>w.duration-.5||duration>8.5)throw Error('probe bounds');
       if(item.timeSpanStart!==0)item.timeSpanStart=0;
       if(item.timeSpanStart!==0)throw Error('zero start refused');
       item.timeSpanDuration=duration;
       if(origin!==0)item.timeSpanStart=origin;
       row.spans.push([tag,origin,duration,item.timeSpanStart,item.timeSpanDuration]);
    }
    try{
      if(rq.rendering||rq.numItems!==0||p.numItems!==before||!p.activeItem||p.activeItem.id!==2)throw Error('lost anchor');
      w=p.items.addComp('__Dove_Audio_Window',4,4,1,14,qrate[0]/qrate[1]);
      w.displayStartTime=0;row.fd=w.frameDuration;row.fps=w.frameRate;row.duration=w.duration;
      item=rq.items.add(w);if(item.render)item.render=false;
      var d=7.30730730730731,fd=w.frameDuration;
      record('actual',0,d);
      record('plus1us',0,d+.000001);
      record('decimalA',1.23456789,7.89123456);
      record('decimalB',2.30730730730731,5.42612345);
      record('tick',1+123.49/30720,5+123.49/30720);
      record('tickNext',1+123.51/30720,5+123.51/30720);
      record('edge',1+123.5/30720,5+123.5/30720);
      record('frames',Math.round(2.4/fd)*fd,Math.round(7.25/fd)*fd);
      record('frames2',Math.round(3.7/fd)*fd,Math.round(5.123/fd)*fd);
      record('long',Math.round(4.1/fd)*fd,Math.floor(4/fd)*2*fd);
    }catch(err){row.error=String(err)+' line '+err.line;}
    finally{
      if(item)try{item.remove();}catch(e){answer.cleanup.push('queue '+e.message);}
      if(w)try{w.remove();}catch(e){answer.cleanup.push('view '+e.message);}
    }
    return !row.error&&answer.cleanup.length===0&&rq.numItems===0&&p.numItems===before&&qa.time===prior&&c.time===base;
 }
 for(var ri=0;ri<rates.length;ri++)if(!one(rates[ri]))break;
 answer.end={items:p.numItems,queue:rq.numItems,active:p.activeItem?p.activeItem.id:null,time:c.time};
 return answer;
`;
 assert(!/\.render\s*\(|\.openInViewer\s*\(|\.save\s*\(|\.file\s*=(?!=)|\.write\s*\(|\.layers\.add/.test(code));
 new Function(code);return code;
}
function report(r){
 assert.deepEqual(r.cleanup,[]);assert.equal(r.end.active,2);assert.equal(r.end.items,r.items);assert.equal(r.end.queue,0);
 assert.equal(r.rows.length,8);
 return r.rows.map((row,i)=>{
  assert(!row.error);assert.deepEqual(row.request,fps[i]);assert.equal(row.spans.length,10);
  const deltas=row.spans.map(([tag,s,n,a,b])=>({tag,start:(a-s)*1e6,len:(b-n)*1e6}));
  const onClock=(h,x,y)=>Math.abs(y-Math.round(x*h)/h)<1e-9;
  const pass=h=>row.spans.filter(([tag,s,n,a,b])=>onClock(h,n,b)&&onClock(h,s,a)).length;
  return {request:row.request,fd:row.fd,fps:row.fps,clock30720:pass(30720),clockNominal:pass(Math.round(row.fps)*1024),
   maxStartUs:Math.max(...deltas.map(x=>Math.abs(x.start))),maxLengthUs:Math.max(...deltas.map(x=>Math.abs(x.len)))};
 });
}
async function main(){
 const [id,op,arg,...rest]=process.argv.slice(2);assert.equal(id,'ae501');assert.equal(rest.length,0);
 assert(['check','probe','recover','verify'].includes(op));
 const dir=path.resolve(arg),t=['check','verify'].includes(op)?original(dir):bind(dir),code=build(t);
 const f=t.key,src=hash(code),intent=f('grid.intent'),reply=f('grid.reply'),receipt=f('grid.receipt');
 const done=load(f('restore.receipt'));assert.equal(digest(f('restore.receipt')),'5a6e3832f36242ecf7e969f4cc3c74476b5c50d20fd607daf43ba01be33c67db');
 function valid(v){
  healthy(t.s,v.host,v.panel);
  for(const k of ['content','base','baseTime','baseHash','queue','temporary','active','activeFrame','id','frame','layer','source','win'])assert.deepEqual(v.host[k],done.host[k],k);
  for(const k of ['session','project','frame','comp','source','beat','cue','offset'])assert.deepEqual(v.panel[k],done.panel[k],k);
 }
 const check=()=>{
  const a=load(intent),b=load(reply);assert.equal(a.src,src);assert.equal(b.intent,hash(a));valid(a);
  assert.equal(b.value.items,a.host.items);return b;
 };
 if(op==='check'){
  valid(done);assert.throws(()=>valid({...done,panel:{...done.panel,comp:15798}}));
  assert.throws(()=>valid({...done,host:{...done.host,queue:[[]]}}));assert(!require.cache[require.resolve('./controls.cjs')]);
  console.log({src,dispatch:fs.existsSync(intent)});return;
 }
 if(op==='verify'){
  const b=check(),r=load(receipt);assert.equal(r.reply,hash(b));valid(r);assert.equal(r.host.items,b.value.items);
  console.log(JSON.stringify(report(b.value)));return;
 }
 assert(!fs.existsSync(receipt));assert.equal(fs.existsSync(intent),op==='recover','no retry');
 const C=require('./controls.cjs');
 async function idle(){
   const panel=await C.js(panelExpr),host=await C.probe(t.code.read,{quiet:true});
   host.baseHash=hash(host.baseLayers);delete host.baseLayers;
   const v={host,panel};valid(v);return v;
 }
 C.main(async()=>{
  if(op==='probe'){
   const before=await idle();
   const x={...before,src,utc:new Date().toISOString()};save(intent,x);
   const value=await C.probe(code,{quiet:true});save(reply,{value,intent:hash(x)});
  }
  const b=check(),v=await idle();assert.equal(v.host.items,b.value.items);
  save(receipt,{...v,reply:hash(b),utc:new Date().toISOString(),recovered:op==='recover'});
  console.log(JSON.stringify(report(b.value)));
 });
}
module.exports={build,report};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});