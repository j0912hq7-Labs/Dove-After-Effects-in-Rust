'use strict';
// Single operator only. A fresh tag is required; no retry or resume path.
//   node qa/studio-depth-order.cjs ae501 run ds01 depth 0123abcd
//   node qa/studio-depth-order.cjs ae501 status ds01 depth 0123abcd    disk only
//   node qa/studio-depth-order.cjs ae501 verify ds01 depth 0123abcd    disk only
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const pix=require('./studio-depth-pixels.cjs'),{depthTask}=require('./studio-depth-host.cjs');
const {N,sha,tick,child,json,output}=pix;
const INPUT='e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445';
const sequence=Array.from({length:N},(_,i)=>i),ops=['order-create',...sequence.map(i=>'order-slot-'+tick(i)),'order-remove'];
function parse(args){
 a.equal(args.length,5);const [run,op,tag,group,content]=args;a.equal(run,'ae501');
 a(['status','verify','run'].includes(op));a.match(tag,/^ds\d\d$/);a.match(content,/^[a-f0-9]{8}$/);
 a(['depth','depthonly'].includes(group));
 return {run,op,tag,group,content,card:group==='depth'?'dollyZoom':'push'};
}
function locate(o,lab){
 a(lab&&path.isAbsolute(lab));const out=child(lab,o.run);
 const folder=path.join(out,'pending','studio',o.content,o.tag);
 if(o.op==='run'){
  const cfg=json(out,'cep-stage.json');a.equal(cfg.run,o.run);a.equal(cfg.content,o.content,'content changed');
  a.equal(cfg.output,out);a.equal(cfg.fixture,path.join(out,'fixture.aep'));a(path.isAbsolute(cfg.proof));
  // The staged config points to official evidence. native-lib changes cfg.proof
  // only after the bench sets DOVE_WRITE_LOCAL=1. Never use it to choose output.
  a(!fs.existsSync(path.join(out,'studio-operation.lock')),'another operation may be active');
  a(!fs.existsSync(folder),'existing trial: inspect receipts, never replay the action');
  child(out,'pending');
  for(const at of [['studio'],['studio',o.content]])if(fs.existsSync(path.join(out,'pending',...at)))child(out,'pending',...at);
 }else a.equal(child(out,'pending','studio',o.content,o.tag),folder);
 return {out,folder};
}
function identity(ctx,o){
 for(const k of ['run','tag','group','content'])a.equal(ctx[k],o[k]);
 a.equal(ctx.input,INPUT);a.equal(ctx.twins,null);a.deepEqual(ctx.cards,[o.card]);
 a(ctx.epoch&&ctx.session);a.match(ctx.fixture,/^[0-9a-f]{64}$/);a.match(ctx.rootSignature,/^[0-9a-f]{64}$/);
 return sha(JSON.stringify([ctx.run,ctx.content,ctx.epoch,ctx.session,ctx.tag,ctx.input]));
}
function binding(ctx,o,proof,comp){
 const owner=identity(ctx,o),{m,files}=proof,d=m.depth,x=d.footage;
 a.equal(x.id,files.asset);a.equal(x.id,m.map.source);a.equal(x.id,d.assets.depth);a.equal(d.stride,1);
 a.equal(d.count,N);a.equal(x.frames,N);a.equal(x.readback.useProxy,false);a.equal(x.readback.isStill,false);
 const r=x.readback;a(Math.abs(r.duration/r.frameDuration-N)<=.0001);a(Math.abs(r.frameDuration*30-1)<=.0001);
 a(Math.abs(r.compDurationPerFrame*30-1)<=.0001);a.equal(m.map.active,false);a(m.uid&&m.rigUid);
 a.equal(m.rp.layers,1);a(m.rigActive&&m.layered);a.deepEqual(m.errors,['','','']);
 a.match(files.directory,/^Cam_[a-z0-9]+$/);a.notEqual(comp,2);
 const t={tag:o.tag,comp,move:m.id,uid:m.uid,rig:m.rig,rigUid:m.rigUid,source:m.source,scene:m.scene,
   map:m.map.id,asset:x.id,directory:files.directory};
 for(const k of ['comp','move','rig','source','scene','map','asset'])a(Number.isSafeInteger(t[k])&&t[k]>0);
 t.token=sha(JSON.stringify([owner,t,files.manifest.sha,files.samples.map(k=>k.sha)])).slice(0,32);
 return t;
}
function response(r,ctx,bind,phase,created,slot){
 a.equal(r.phase,phase);a.equal(r.root,2);a.equal(r.token,bind.token);a.equal(r.shot,bind.comp);
 a.equal(r.asset,bind.asset);a.equal(r.epoch,ctx.epoch);a([8,16].includes(r.bits));
 a(Math.abs(r.frameDuration*30-1)<=.0001);a(Math.abs(r.duration/r.frameDuration-N)<=.0001);
 for(const k of ['layer','temp','items'])a(Number.isSafeInteger(r[k])&&r[k]>0,k);
 a(![2,bind.comp,bind.scene,bind.asset].includes(r.temp));a.equal(typeof r.pick,'string');
 if(phase==='create'){a(!created);return;}
 a.equal(r.items,created.items+1);for(const k of ['layer','temp','pick','duration','frameDuration','bits'])a.equal(r[k],created[k]);
 if(phase==='slot'){a.equal(r.slot,slot);a.equal(r.file,output(slot));a(Math.abs(r.time-slot/30)<.000001);}
 else{a.equal(phase,'remove');a.equal(r.removed,true);}
}
async function pngReady(folder,i,wait){
 const file=path.join(folder,output(i)),limit=Date.now()+45000;
 do{
  if(fs.existsSync(file)){
   const s=fs.lstatSync(file);a(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size<=4<<20);
   if(s.size>=68){
    const buf=Buffer.alloc(12),fd=fs.openSync(file,'r');
    try{a.equal(fs.readSync(fd,buf,0,12,s.size-12),12);}finally{fs.closeSync(fd);}
    if(buf.toString('hex')==='0000000049454e44ae426082')return;
   }
  }
  await wait(75);
 }while(Date.now()<limit);
 throw Error('awaiting a complete PNG, inspect before any further action');
}
function result(bind,created,frames,meta){
 a.deepEqual(fs.readdirSync(meta.dir).sort(),sequence.map(output));
 return {bind,created,manifest:meta.manifest,reference:meta.reference,rows:frames,...pix.classify(frames)};
}
function compareProof(m,proof){
 for(const k of ['uid','id','rigUid','rig','scene','source'])a.equal(m[k],proof.m[k]);
 for(const k of ['depth','map','rp','params'])a.deepEqual(m[k],proof.m[k]);
}
async function capture(b,o,proof,camera){
 const {out}=b.h,ctx=b.context,bind=binding(ctx,o,proof,b.prepared.id);
 a.equal(b.h.cfg.proof,path.join(out,'pending'),'bench did not switch to local evidence');
 a.equal(b.card.id,o.card);
 a.equal(child(out,'pending','studio',o.content,o.tag),b.folder);
 const dir=path.join(b.folder,'depth-frames');a(!fs.existsSync(dir));fs.mkdirSync(dir);child(b.folder,'depth-frames');
 const refs=pix.references(out,proof),meta={dir,manifest:proof.files.manifest.sha,reference:proof.files.samples.map(x=>x.sha)};
 const start=await camera.readBound(b,'cam-rig');compareProof(start.m,proof);
 a.equal(start.snap.target.comp,bind.comp);a.equal(start.snap.target.id,bind.move);
 const rows=[];
 async function send(key,phase,created,slot){
  const panel=await b.idle();a.equal(panel.comp,bind.comp);a.equal(panel.frame,18);
  a.equal(panel.camera?.bound,bind.rig);a.equal(panel.camera?.mode,'cam-rig');
  const s=await b.current(false);
  a.deepEqual(s,start.snap.s,'active shot changed');
  if(phase==='slot')a(!fs.existsSync(path.join(dir,output(slot))));
  const extra={phase,bind,created:created||null,slot:slot??null};
  const ack=await b.once(key,extra,()=>b.local(depthTask,{s,target:start.snap.target},extra));
  response(ack,ctx,bind,phase,created,slot);return ack;
 }
 const created=await send(ops[0],'create');
 // Unknown dispatch or asynchronous export status must leave the temporary
 // item untouched for inspection. Only known, fully materialized frames
 // permit removal. An invalid but complete image still has a known receipt.
 let settled=true,failed;
 try{
  for(const i of sequence){
   settled=false;await send(ops[1+i],'slot',created,i);
   await pngReady(dir,i,b.h.wait);settled=true;
   rows.push(pix.readSlot(dir,i,created.bits,refs));
  }
 }catch(e){failed=e;}
 if(!settled)throw failed||Error('unknown slot acknowledgement');
 await send(ops.at(-1),'remove',created);
 const end=await camera.readBound(b,'cam-rig');compareProof(end.m,proof);a.deepEqual(end.snap.s,start.snap.s);
 const summary=failed?{pass:false,bind,created,rows,error:String(failed.message||failed)}:result(bind,created,rows,meta);
 const saved=await b.once('order-result',{token:bind.token},async()=>summary);
 a.deepEqual(saved,summary);return saved;
}
async function execute(b,o,camera,run){
 let report;
 const once=async(key,details,fn)=>{
  const reply=await b.once(key,details,fn);
  if(key==='depth-on'){a(!report);report=await capture(b,o,reply,camera);}
  return reply;
 };
 await run({...b,once});
 a(report,'no sequence observation');a(report.pass,'depth sequence mismatch: '+(report.error||report.offenders.join(',')));
 console.log(JSON.stringify({tag:o.tag,content:o.content,asset:report.bind.asset,mae:report.maxOwnMAE,
  peak:report.maxOwnPeak,gap:report.minGap,frames:report.rows.length,pass:report.pass}));
}
function bookAt(folder,ctx,o){
 const token=identity(ctx,o),pending=[],done=new Map();
 for(const k of fs.readdirSync(folder)){
  if(k==='depth-frames'||k===o.card||k==='exercise.json'||k==='pause.txt')continue;
  const dir=child(folder,k);a(k.startsWith(o.card+'--'));
  const intent=json(dir,'apply.intent.json');a.equal(intent.token,token);a.equal(intent.card,k);a.equal(intent.step,'apply');
  if(!fs.existsSync(path.join(dir,'apply.receipt.json'))){pending.push(k);continue;}
  const r=json(dir,'apply.receipt.json');a.equal(r.token,token);a.equal(r.intent,sha(JSON.stringify(intent)));a.equal(r.recovered,false);
  done.set(k.slice(o.card.length+2),{entry:intent,data:r.data});
 }
 const get=k=>{a(done.has(k),'no confirmed receipt '+k);return done.get(k);};
 return {pending,done,get};
}
function inspect(o,base){
 const {folder,out}=base,ctx=json(folder,'exercise.json'),book=bookAt(folder,ctx,o);
 const overview={content:ctx.content,tag:ctx.tag,group:ctx.group,card:o.card,fixture:ctx.fixture,pending:book.pending,
  count:book.done.size,comp:book.done.get('create')?.data?.id,removed:book.done.get('order-remove')?.data?.removed===true,
  pass:book.done.get('order-result')?.data?.pass===true,complete:book.done.has('complete')};
 if(o.op==='status')return overview;
 a.equal(o.op,'verify');a.deepEqual(book.pending,[]);
 const get=k=>book.get(k).data,proof=get('depth-on'),prepared=get('create');
 a.equal(get('complete').shot.id,prepared.id);a.equal(prepared.frame,18);a.equal(get('depth-off').m.depth,null);
 a.equal(get('depth-off').m.rigUid,proof.m.rigUid);get('settings-restored');get('comparison');
 const bind=binding(ctx,o,proof,prepared.id),created=get('order-create'),dir=child(folder,'depth-frames');
 const refs=pix.references(out,proof),rows=[];
 for(const [j,key]of ops.entries()){
  const slot=j>0&&j<=N?j-1:null,phase=j===0?'create':slot===null?'remove':'slot';
  const rec=book.get(key),extra={phase,bind,created:j===0?null:created,slot};
  a.deepEqual(rec.entry.details,extra);response(rec.data,ctx,bind,phase,extra.created,slot);
  if(phase==='slot')rows.push(pix.readSlot(dir,slot,created.bits,refs));
 }
 const report=result(bind,created,rows,{dir,manifest:proof.files.manifest.sha,reference:proof.files.samples.map(k=>k.sha)});
 a.equal(book.get('order-result').entry.details.token,bind.token);a.deepEqual(report,get('order-result'));
 a(report.pass,'incorrect sequence order');
 return {...overview,asset:bind.asset,frames:rows.length,mae:report.maxOwnMAE,peak:report.maxOwnPeak,gap:report.minGap};
}
function main(args){
 const o=parse(args),base=locate(o,process.env.DOVE_LAB);
 if(o.op!=='run'){console.log(inspect(o,base));return;}
 const camera=require('./studio-cam-native.cjs'),bench=require('./studio-cam-bench.cjs');
 const {opts,run}=camera.options('run',o.tag,o.group);
 a.deepEqual(opts.cards.map(k=>k.id),[o.card]);
 bench.launch(opts,b=>execute(b,o,camera,run));
}
module.exports={parse,locate,identity,binding,response,capture,execute,bookAt,inspect,ops};
if(require.main===module)main(process.argv.slice(2));
