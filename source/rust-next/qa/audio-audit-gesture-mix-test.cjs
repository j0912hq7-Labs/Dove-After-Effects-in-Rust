'use strict';
// Pure local checks. No host, panel or desktop entry points.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),test=require('node:test');
const M=require('./audio-audit-gesture-mix.cjs'),A=require('../Dove/js/audio-analysis');
const {clip}=require('./audio-audit-predict.cjs'),{wave}=require('../audio-core/qa/common.cjs');
const z=M.setup(process.env.DOVE_GESTURE_AUDIT),{slots,s}=z,body=fs.readFileSync(s.wav);
const orig={id:543,layer:996,source:995,win:{signature:'00112233'}};
test('only pinned synthetic windows and explicit commands',()=>{
 for(const a of [['ae502','inspect','origin','dir'],['ae501','take','grid','dir','head'],['ae501','take','origin','dir','../'],
  ['ae501','take','origin','dir'],['ae501','take','origin','dir','head','again']])assert.throws(()=>M.parse(a));
 assert.throws(()=>M.jsx({...s,which:'grid'},orig,slots.head,'0'.repeat(32)));
 assert.throws(()=>M.jsx(s,orig,slots.head,'0'.repeat(31)));
 assert(!require.cache[require.resolve('./native-lib.cjs')]);
});
for(const [key,slot]of Object.entries(slots))test('local compact view and PCM '+key,()=>{
 M.parse(['ae501','take','origin','dir',key]);
 const src=M.jsx(s,orig,slot,'0'.repeat(32));
 assert.doesNotThrow(()=>new vm.Script('(function(){'+src+'})'));
 assert.equal(src.split('g.DoveAudio.render(').length,2);assert(!/\.save\(|\.remove\(|\.time\s*=(?!=)/.test(src));
 const fd=s.spec.fd,first=slot.first*fd*48000,end=slot.last*fd*48000;
 const a=Math.floor(first),b=Math.ceil(end);
 const buf=clip(body,A.header(body,true),a,b);
 const r=M.measure(s,slot,buf);
 assert.equal(r.at,a);assert.equal(r.lastInclusive,b-1);assert.equal(r.endMissing,0);assert.equal(r.endExcess,0);
 assert.equal(r.delaySamples,r.expected-a);assert.equal(r.offsets[0].nrmse,0);
 assert.deepEqual(r.tail.map(t=>t.observed),r.tail.map(t=>t.expected));
 if(key==='pointer'){
  assert.equal(a,36836);assert.equal(r.expected,36837);
  assert.deepEqual(r.events.map(t=>[t.local,t.frame,t.physicalFrame]),[[179380,135,135],[185419,139,139],[191392,143,142],[203404,150,150]]);
  const longer=clip(body,A.header(body,true),a,b+1),extra=M.measure(s,slot,longer);
  assert.equal(extra.endExcess,1);assert.equal(extra.lastInclusive,b);
  assert.throws(()=>M.measure(s,slot,wave(48000,8,[])));
  const silent=Buffer.from(buf);silent.fill(0,44);assert.throws(()=>M.measure(s,slot,silent));
 }
});
test('AIFF signed big-endian data, 24-bit noise, last sample and sub-sample cut',()=>{
 const s0=slots.pointer,base=36836,stop=Math.ceil(s0.last*s.spec.fd*48000)-1;
 const n=stop-base,len=n*6;
 const bytes=Buffer.alloc(54+len);
 bytes.write('FORM');bytes.writeUInt32BE(bytes.length-8,4);bytes.write('AIFFCOMM',8);
 bytes.writeUInt32BE(18,16);bytes.writeUInt16BE(2,20);bytes.writeUInt32BE(n,22);bytes.writeUInt16BE(24,26);
 bytes.writeUInt16BE(16383+15,28);bytes.writeUInt32BE(48000*65536,30);
 bytes.write('SSND',38);bytes.writeUInt32BE(8+len,42);
 for(let q=0;q<2*n;q++){
  const raw=body.readInt16LE(44+4*base+q*2);bytes.writeIntBE(raw*256+(q%3)-1,54+q*3,3);
 }
 const r=M.measure(s,s0,bytes);assert.equal(r.at,base);assert.equal(r.endMissing,1);assert.equal(r.endExcess,0);
 assert.equal(r.format,'AIFF');assert.equal(r.lastInclusive,stop-1);assert.equal(r.offsets[0].maxAbsoluteLsb,1/256);
 assert.equal(r.events.find(e=>e.physicalSource===228228).frame,143);
});
test('isolated generated JSX accepts exactly the marked synthetic item, always points at its own frame and guarded ticket',()=>{
 const slot=slots.pointer,token='0102030405060708090a0b0c0d0e0f10';
 function attempt(change,expected){
  const actions=[];
  function File(n){this.fsName=n;this.alias=false;this.length=s.bytes;this.exists=true;}
  function CompItem(){}
  function FootageItem(){}
  const src=Object.assign(new FootageItem(),{id:orig.source,name:s.name+'_wav',comment:s.mark+'_wav',file:new File(s.wav.replace(/\\/g,'/'))});
  const layer={id:orig.layer,name:s.name+'_track',source:src,hasAudio:true,audioEnabled:true,locked:true,solo:false,stretch:100,
   timeRemapEnabled:false,startTime:0,inPoint:0,outPoint:s.spec.total*s.spec.fd};
  const item=Object.assign(new CompItem(),{id:orig.id,name:s.name,comment:s.mark,width:640,height:360,numLayers:1,
   duration:layer.outPoint,frameDuration:s.spec.fd,displayStartTime:0,time:s.spec.pointer*s.spec.fd,selectedLayers:[],layer:()=>layer});
  const p={renderQueue:{rendering:false,numItems:0},activeItem:item,numItems:2,item:n=>[src,item][n-1]};
  const g={DoveContent:s.content,DoveCapture:{tempTicket:(k,t)=>{assert.equal(k,'DoveAudio');assert.equal(t,token);return {getFiles:()=>[]};}},
   DoveAudio:{inspect:(target,cut,o)=>{
    assert.equal(target,item);assert.equal(cut.time,item.time);assert.equal(o.ticket,token);
    return {available:true,signature:orig.win.signature,frameCount:s.spec.total,sources:[{},{}],windowStart:slot.first*s.spec.fd,windowEnd:slot.last*s.spec.fd};
   },render:(target,cut,o)=>{
    assert.equal(target,item);assert.equal(cut.time,item.time);assert.equal(o.signature,orig.win.signature);
    assert.equal(o.ticket,token);actions.push('single synthetic render');return {guard:true};
   }}};
  change({p,g,item,src,layer});
  const script=new vm.Script('(function(){'+M.jsx(s,orig,slot,token)+'})()');
  const call=()=>script.runInNewContext({p,g,CompItem,FootageItem,File,c:{id:2,numLayers:0}},{timeout:1000});
  if(expected){assert.equal(call().guard,true);assert.deepEqual(actions,['single synthetic render']);}
  else{assert.throws(call);assert.deepEqual(actions,[]);}
 }
 attempt(()=>{},true);
 for(const alter of [x=>x.g.DoveContent='legacy',x=>x.p.activeItem={id:2},x=>x.p.renderQueue.rendering=true,
  x=>x.p.renderQueue.numItems=1,x=>x.layer.startTime=1,x=>x.item.time+=.033,x=>x.item.comment='',
  x=>x.layer.locked=false,x=>x.src.file.fsName='other',x=>x.item.selectedLayers=[{}],
  x=>x.g.DoveCapture.tempTicket=()=>({getFiles:()=>[{}]}),
  x=>x.g.DoveAudio.inspect=()=>({signature:'abc',sources:[{},{}],available:true,frameCount:299})])attempt(alter,false);
});