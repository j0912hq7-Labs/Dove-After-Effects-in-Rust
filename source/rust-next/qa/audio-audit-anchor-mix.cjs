'use strict';
// The operator must run a fresh v9-origin synthetic composition first.
// One explicit, uniquely ticketed mix render per window. No retries, seeking,
// import or project saving. No audio from other compositions is accepted.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const {digest,sha}=require('./audio-audit-predict.cjs'),{guard}=require('./audio-audit-plan.cjs');
const V=require('./audio-audit-gesture-v9.cjs'),F=require('./audio-audit-gesture-v8-cases.cjs');
const G=require('./audio-audit-gesture.cjs'),L=require('./audio-audit-live.cjs');
const content=process.env.DOVE_AUDIO_CONTENT,ver='9.0',q=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const hash=v=>sha(Buffer.from(JSON.stringify(v))),save=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,2)+'\n',{flag:'wx'});
function read(f){guard(f);return JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));}
function setup(arg){
 assert.equal(digest(require.resolve('./audio-audit-gesture-v9.cjs')),'07bb0a74afcb5b4c75fd92373434e821a5b2ceabd6465dbbafa5648c89ea6455');
 const d=V.space(arg),s=V.fixture(d.root,'origin',content),book=V.ledger(d.out,s);
 const base='C:\\DoveLab\\RN20261219';
 const products=V.checkedLab(arg,content);
 return {base,d,s,book,slots:windows(s),products};
}
function windows(s){
 const timing=require('../Dove/js/timing-plan');
 const slots={pointer:{scanFrame:null,first:23,last:261}};
 const [a,b]=timing.scanWindows(s.spec.total,s.spec.fd);
 assert.deepEqual([a.first,a.last,a.scanFrame,b.first,b.last,b.scanFrame],[0,238,119,61,299,180]);
 slots.head=a;slots.tail=b;
 for(const f of [120,121,122,123,124])slots['at'+f]={scanFrame:f,first:f-119,last:f+119};
 return slots;
}
function jsx(s,create,slot,token){
 assert(s.id==='ae501'&&s.content===content&&s.which==='origin'&&s.sha256===F.locks.origin);
 for(const k of ['id','layer','source'])assert(Number.isInteger(create[k])&&create[k]>2);
 assert.match(create.win.signature,/^[0-9a-f]{1,8}$/);
 assert.match(token,/^[0-9a-f]{32}$/);
 const start=L.fragment(s).read.split('var win=null;');assert.equal(start.length,2);
 const scan=slot.scanFrame===null?'':'o.scanFrame='+Number(slot.scanFrame)+';';
 return start[0]+
  'if(!qa||qa.id!=='+create.id+'||!active||active.id!==qa.id||a.id!=='+create.layer+'||recording.id!=='+create.source+
   '||queue.length||shadow.length||Math.abs(qa.time/qa.frameDuration-142)>0.00001||qa.selectedLayers.length||a.solo||!a.locked)throw Error("not the dedicated lab window");'+
  'var cut={time:qa.time},o={sourceId:"mix",ticket:'+q(token)+'},v=g.DoveAudio.inspect(qa,cut,o);'+
  'if(v.signature!=='+q(create.win.signature)+'||v.frameCount!==299||!v.available||v.sources.length!==2)throw Error("mix identity changed");'+scan+
  'var area=g.DoveCapture.tempTicket("DoveAudio",o.ticket);if(!area||area.getFiles().length)throw Error("ticket not empty");'+
  'v=g.DoveAudio.inspect(qa,cut,o);if(!v.available||Math.round(v.windowStart/qa.frameDuration)!=='+slot.first+
  '||Math.round(v.windowEnd/qa.frameDuration)!=='+slot.last+')throw Error("window moved");'+
  'o.signature=v.signature;if(v.scanSignature)o.scanSignature=v.scanSignature;'+
  'return g.DoveAudio.render(qa,cut,o);';
}
function measure(s,slot,bytes,reply){
 const A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),h=A.header(bytes);
 const rate=48000,fd=s.spec.fd,first=slot.first*fd,end=slot.last*fd;
 assert.equal(h.rate,rate);assert.equal(h.channels,2);assert.equal(h.bits,16);
 const raw=A.decode(bytes),ref=fs.readFileSync(s.wav);assert.equal(sha(ref),s.sha256);
 const l=raw.channels[0],r=raw.channels[1],n=raw.frameCount;
 const src=(sample,ch)=>sample<0||sample>=480000?0:ref.readInt16LE(44+4*sample+2*ch);
 const begin=T.firstSample(first,rate),stop=T.firstSample(end,rate),expected=Math.floor(first+1e-9)*rate;
 const offsets=[],count=stop-begin,skip=begin-expected;
 assert(Number.isSafeInteger(skip)&&skip>=0&&count>0);
 // The actual guard can extend beyond the synthetic comp. Score only the
 // half-open logical window. Report every missing sample, including the end.
 const limit=Math.max(0,Math.min(count,n-skip));
 for(let at=Math.max(0,expected-5);at<=expected+5;at++){
  let diff=0,power=0,max=0,same=0;
  for(let k=skip;k<skip+limit;k++){
   const a=src(at+k,0),b=src(at+k,1),u=l[k]*32768-a,v=r[k]*32768-b;
   diff+=u*u+v*v;power+=a*a+b*b;max=Math.max(max,Math.abs(u),Math.abs(v));
   if(u===0&&v===0)same++;
  }
  offsets.push({at,nrmse:power>0?Math.sqrt(diff/power):null,maxAbsoluteLsb:max,identicalFrames:same});
 }
 offsets.sort((a,b)=>a.nrmse-b.nrmse);
 const winner=offsets[0],at=winner.at,physicalEnd=at+n;
 const prefix={length:Math.min(n,skip),matched:0};
 for(let k=0;k<prefix.length;k++)if(l[k]*32768===src(expected+k,0)&&r[k]*32768===src(expected+k,1))prefix.matched++;
 const exact=winner.nrmse===0&&offsets[1].nrmse>0&&at===expected&&winner.identicalFrames===count&&prefix.matched===skip;
 const samples=[];
 for(const i of [0,skip-1,skip,skip+count-2,skip+count-1,skip+count,n-1]){
  if(i<0||i>=n)continue;
  samples.push({raw:i,source:expected+i,expected:[src(expected+i,0),src(expected+i,1)],observed:[l[i]*32768,r[i]*32768]});
 }
 let events=[],crop=null,failure=null;
 try{
  const context={frameDuration:fd,cut:142*fd,firstFrame:0,lastFrame:299,trimmedStart:slot.first>0,trimmedEnd:slot.last<299};
  const info={...reply,context};
  T.verifyWindow(info,reply);
  const f=T.forWindow(T.alignMix(A.analyze(bytes,{timeOrigin:info.windowStart,frameDuration:fd,pcmWindow:info.pcmWindow}),info),context,info);
  crop=f.crop;
  assert.equal(crop.skip,skip);assert.equal(crop.count,count);assert.equal(f.sampleOrigin,begin);
  events=f.candidates.concat(f.details||[]).filter(e=>Math.abs(e.time-context.cut)<=.55+1e-9).sort((a,b)=>a.sample-b.sample)
   .map(e=>({local:e.sample,productSource:e.sample+begin,physicalSource:e.sample+skip+at,frame:e.frame,
    physicalFrame:T.eventFrame((e.sample+skip+at)/rate,fd),ms:1000*e.time,strength:e.strength,confidence:e.confidence}));
 }catch(e){failure=e.code||e.name;}
 const marker=events.find(e=>e.physicalSource===228228);
 const passed=!!(exact&&!failure&&marker&&marker.productSource===228228&&marker.frame===142&&marker.physicalFrame===142);
 return {passed,failure,format:h.format,bits:h.bits,rate,n,firstExact:first*rate,endExact:end*rate,expected,at,begin,stop,count,skip,crop,physicalEnd,
  delaySamples:expected-at,delayMs:(expected-at)/48,firstMissing:Math.max(0,at-expected),lastInclusive:physicalEnd-1,prefix,
  endExcess:Math.max(0,physicalEnd-stop),endMissing:Math.max(0,stop-physicalEnd),samples,events,offsets};
}
function verifyReply(s,slot,reply){
 const fd=s.spec.fd;
 assert(reply&&reply.temporary&&reply.available&&reply.sourceId==='mix'&&reply.frameCount===299);
 assert.equal(reply.scanFrame,slot.scanFrame);assert.equal(reply.sources.length,2);
 assert(Math.abs(reply.windowStart-slot.first*fd)<1e-9&&Math.abs(reply.windowEnd-slot.last*fd)<1e-9);
 assert(Math.abs(reply.context.frameDuration-fd)<1e-10);assert(/^[A-Za-z]:\\/.test(reply.file));
 assert(/^sound\.(aif|wav)$/.test(path.basename(reply.file)));
}
function parse(argv){
 const [id,op,key,arg,part]=argv;
 assert.equal(argv.length,op==='take'?5:4);assert.equal(id,'ae501');assert.equal(key,'origin');
 assert(['inspect','take','verify'].includes(op));assert(arg);if(op==='take')assert(/^(pointer|head|tail|at12[0-4])$/.test(part));
 return {id,op,key,arg,part};
}
function journal(z,mk){
 const dir=F.folder(path.join(z.d.out,'origin-mix-'+content),mk);
 return (part,type)=>{
  assert(Object.hasOwn(z.slots,part));assert(['intent.json','receipt.json','reply.json','sound.aif','sound.wav','closed.json'].includes(type));
  return path.join(dir,part+'.'+type);
 };
}
function review(z){
 const record=journal(z,false),out={};
 for(const [key,slot] of Object.entries(z.slots)){
  const f=t=>record(key,t);
  if(!fs.existsSync(f('intent.json')))continue;
  assert(fs.existsSync(f('receipt.json')),'unsettled '+key);
  const intent=read(f('intent.json')),reply=read(f('reply.json')),row=read(f('receipt.json'));
  assert.equal(intent.script,digest(__filename));assert.equal(intent.content,content);assert.equal(intent.asset,z.s.sha256);
  assert.equal(intent.source,hash(z.book.read('analyze')));
  assert.equal(intent.program,sha(Buffer.from(jsx(z.s,z.book.read('create').host,slot,intent.token))));assert.deepEqual(intent.slot,slot);assert.equal(intent.key,key);
  assert.equal(intent.version,ver);assert.equal(row.intent,hash(intent));assert.equal(row.reply,hash(reply));
  assert.deepEqual(read(f('closed.json')),{intent:hash(intent),released:true});
  verifyReply(z.s,slot,reply);
  assert.equal(path.basename(path.dirname(reply.file)),'DoveAudio-'+intent.token);
  assert.equal(row.actual,path.basename(reply.file));const raw=F.checked(path.dirname(f(row.actual)),path.basename(f(row.actual)),row.sha256);
  const n=measure(z.s,slot,fs.readFileSync(raw),reply);assert.deepEqual(row.samples,n);
  assert.deepEqual(row.after.host,intent.before.host);
  out[key]={passed:n.passed,failure:n.failure,n:n.n,at:n.at,expected:n.expected,begin:n.begin,stop:n.stop,skip:n.skip,delaySamples:n.delaySamples,endExcess:n.endExcess,endMissing:n.endMissing,
   e:n.offsets[0].nrmse,ms:row.elapsedMs,event:n.events.find(t=>t.physicalSource===228228)};
 }
 return out;
}
async function main(){
 const {id,op,part,arg}=parse(process.argv.slice(2)),z=setup(arg),{s,base,slots,book,d}=z;
 if(op==='verify'){const all=review(z);console.log(JSON.stringify(all));assert.deepEqual(Object.keys(all),Object.keys(slots));assert(Object.values(all).every(x=>x.passed));return;}
 assert.equal(process.env.DOVE_LAB,base);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const out=F.folder(path.join(base,id)),cfg=read(path.join(out,'cep-stage.json'));
 assert.equal(cfg.run,id);assert.equal(cfg.output,out);assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 assert.equal(cfg.content,content);assert.equal(path.join(path.dirname(cfg.proof),'audio-audit'),d.root);
 assert.equal(cfg.temp,path.join(out,'tmp'));F.folder(cfg.temp);assert.deepEqual(book.pending(),[]);
 const made=book.read('create'),basis=book.read('analyze');
 assert(!book.exists('restore','intent'));assert.deepEqual(basis.strict,V.strict(s,basis.panel));
 const C=require('./controls.cjs'),code=L.fragment(s);
 async function view(){
  const panel=await C.js(G.panel),host=await C.probe(code.read,{quiet:true});host.baseHash=hash(host.baseLayers);delete host.baseLayers;
  const v={panel,host};G.confirmHost(s,book,'analyze',v);
  assert.equal(path.resolve(panel.temp),cfg.temp);assert.deepEqual(host,basis.host);assert.deepEqual(host.queue,[]);
  for(const name of ['session','project','comp','frame','source','offset','beat','saved','cue','pick'])assert.deepEqual(panel[name],basis.panel[name],name);
  assert.deepEqual(panel.picker.options,basis.panel.picker.options);assert.equal(digest(s.wav),s.sha256);return v;
 }
 await C.main(async()=>{
  const before=await view();
  if(op==='inspect'){
   const dir=path.join(d.out,'origin-mix-'+content);
   console.log(JSON.stringify({active:before.host.active,frame:before.panel.frame,windows:slots,
    existing:fs.existsSync(dir)?fs.readdirSync(F.folder(dir)):[]}));return;
  }
  const record=journal(z,true),done=review(z);assert(!Object.hasOwn(done,part),'single-use window');
  const f=t=>record(part,t);for(const label of ['intent.json','receipt.json','reply.json','sound.aif','sound.wav','closed.json'])assert(!fs.existsSync(f(label)));
  const temp={TMP:process.env.TMP,TEMP:process.env.TEMP};
  let ticket;
  try{
   process.env.TMP=process.env.TEMP=cfg.temp;assert.equal(os.tmpdir(),cfg.temp);
   ticket=require('../Dove/js/audio-runner').reserveAudio();
  }finally{for(const k of ['TMP','TEMP']){if(temp[k]===undefined)delete process.env[k];else process.env[k]=temp[k];}}
  const token=ticket.token,dir=F.folder(path.join(cfg.temp,'DoveAudio-'+token));
  const slot=slots[part],src=jsx(s,made.host,slot,token);
  const intent={version:ver,content,script:digest(__filename),key:part,slot,before,source:hash(basis),token,
   utc:new Date().toISOString(),asset:s.sha256,program:sha(Buffer.from(src))};
  save(f('intent.json'),intent);
  // No second send if the host reply is unknown. Preserve the exclusive
  // ticket for inspection instead of deleting a render that may be active.
  const started=Date.now(),reply=await C.probe(src,{quiet:true}),elapsedMs=Date.now()-started;
  save(f('reply.json'),reply);verifyReply(s,slot,reply);
  const file=ticket.accept(reply);assert.equal(path.dirname(file),dir);
  let samples,sha256,released;const actual=path.basename(file);
  try{
   const identity=ticket.identity();guard(file);assert(fs.statSync(file).size<6000000);
   const raw=fs.readFileSync(file);assert.equal(ticket.identity(),identity);
   sha256=sha(raw);
   fs.writeFileSync(f(actual),raw,{flag:'wx'});assert.equal(digest(f(actual)),sha256);
   samples=measure(s,slot,raw,reply);
   assert.equal(ticket.identity(),identity);
  }finally{
   released=ticket.release();save(f('closed.json'),{intent:hash(intent),released});
  }
  assert(released&&!fs.existsSync(dir));
  const after=await view();assert.deepEqual(after.host,before.host);
  save(f('receipt.json'),{intent:hash(intent),reply:hash(reply),actual,elapsedMs,sha256,samples,after});
  console.log(JSON.stringify({part,passed:samples.passed,failure:samples.failure,elapsedMs,sha256,released,origin:samples.at,expected:samples.expected,
   delaySamples:samples.delaySamples,endExcess:samples.endExcess,endMissing:samples.endMissing,
   sample:samples.events.find(t=>t.physicalSource===228228)}));
 });
}
module.exports={setup,windows,measure,parse,jsx,review};
if(require.main===module){os.setPriority(0,10);main().catch(e=>{console.error(e);process.exitCode=1;});}