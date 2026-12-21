'use strict';
// Durable transaction boundaries. A missing callback is never treated as a
// successful operation, and a new run will never replay its payload.
const {fs,path,A,read,write,pin,sha,child,manifestSHA}=require('./legacy-plan.cjs');
const {randomUUID}=require('node:crypto');
const now=()=>new Date().toISOString();
function journal(lab) {
 const file=child(lab,'receipts.jsonl');
 function history(){
  if(!fs.existsSync(file))return [];
  const raw=fs.readFileSync(file,'utf8');A.ok(raw.endsWith('\n'),'断点尾部不完整，须先核查状态');
  return raw.trim().split('\n').map(l=>JSON.parse(l));
 }
 function append(v){fs.appendFileSync(file,JSON.stringify({at:now(),...v})+'\n',{flush:true});}
 function state(){
  let hold=null,active=null,events=0;
  for(const e of history()){
   events++;
   if(e.type==='start'){A.equal(hold,null,'已有未确认操作');hold=e;}
   else if(e.type==='ack'){
    A.equal(hold?.token,e.token,'断点回执顺序不符');
    if(hold.op==='switch'&&e.ok)active=e.active;
    hold=null;
   }else if(e.type==='unknown'){A.equal(hold?.token,e.token);hold.reason=e.reason;}
   else if(e.type==='observed'){
    A.equal(hold?.token,e.token);A.equal(hold.op,e.op);
    if(e.op==='switch')active=e.active;
    hold=null;
   }else throw Error('未知断点格式');
  }
  return {hold,active,events};
 }
 async function send(op,detail,invoke,activeAfter){
  const token=randomUUID();append({type:'start',op,token,detail});
  let reply;
  try{reply=await invoke();}
  catch(e){append({type:'unknown',token,reason:e.message});throw e;}
  if(!reply||reply.unknown||(!reply.ok&&op==='switch')){
   append({type:'unknown',token,reason:reply?.error||'宿主结果待核对'});
   throw Error('先执行 status 核对未知回执 '+token+' '+(reply?.error||''));
  }
  const entry={type:'ack',token,ok:reply.ok,error:reply.error,ticket:reply.ticket};
  if(op==='switch'&&reply.ok)entry.active=activeAfter(reply.data);
  append(entry);
  if(!reply.ok)throw Error(op+' '+reply.error);
  return reply;
 }
 return {state,send,history};
}
function lock(lab) {
 const file=child(lab,'operator.lock'),tag={pid:process.pid,token:randomUUID(),start:now()};
 write(file,tag);
 return ()=>{A.deepEqual(read(file),tag);fs.unlinkSync(file);};
}
const checkName=n=>{A.match(n,/^try-\d{13}-[a-f0-9]{8}$/);return n;};
function begin(loc,g,c) {
 const at=child(loc.proof,g.id+'/'+c.card,true);
 A.ok(!fs.existsSync(child(at,'completed.json')),'已完成的条目不能覆盖');
 const attempt=checkName('try-'+Date.now()+'-'+randomUUID().slice(0,8));
 const dest=child(at,attempt);fs.mkdirSync(dest);
 return {dest,attempt};
}
function frame(file,expectedBytes) {
 const png=fs.readFileSync(file);
 A.equal(png.length,expectedBytes);
 A.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
 A.equal(png.toString('hex',png.length-8),'49454e44ae426082');
 A.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25]],[640,360,8,6]);
 return sha(png);
}
function verify(record,g,c,cfg) {
 A.equal(record.manifestSHA,manifestSHA);A.equal(record.run,cfg.run);A.equal(record.content,cfg.content);
 A.equal(record.id,g.id);A.equal(record.card,c.card);A.equal(record.project,g.proof.source);
 A.equal(record.identity.uid,c.identity.uid);A.equal(record.before.comp,c.before.comp);
 A.equal(record.before.target,c.before.target);A.equal(record.before.uid,c.identity.uid);
 A.equal(record.before.rigUid||null,c.identity.rigUid);
 A.equal(record.removed.removed,true);A.deepEqual(record.edits.map(x=>x.name),['low','high','reset']);
 A.deepEqual(Object.keys(record.images),c.groups);
 A.ok(record.epoch&&record.session&&record.rust.sha&&record.rust.abi===10001);
 A.equal(record.rust.content,record.content);
 A.ok(record.calls.every(x=>x.ticket.id&&Number.isInteger(x.ticket.seq)&&x.action===x.ticket.action&&!x.ticket.code&&!x.ticket.query));
 A.deepEqual(record.calls.map(x=>x.action),['read',...c.groups.filter(k=>k!=='loaded'&&k!=='removed').flatMap(()=>['update','read']),...(c.before.rig?['read']:[]),'remove']);
 for(const k of c.groups)A.deepEqual(record.images[k].map(x=>x.name),c.pictures[k].map(x=>x.name));
}
function finish(loc,job,g,c,cfg,record) {
 verify(record,g,c,cfg);
 const file=child(job.dest,'capture.json');write(file,record);
 const digest=sha(fs.readFileSync(file));
 const result={attempt:job.attempt,digest,at:now(),content:cfg.content,group:g.id,card:c.card,images:Object.values(record.images).flat().length};
 write(child(loc.proof,g.id+'/'+c.card+'/completed.json'),result);
 return result;
}
function completed(loc,g,c,cfg,images=true) {
 const key=g.id+'/'+c.card+'/completed.json',hits=[];
 for(const root of new Set([loc.proof,loc.official,loc.local].filter(Boolean))) {
  if(!fs.existsSync(root))continue;
  const file=child(root,key);
  if(!fs.existsSync(file))continue;
  const m=read(file),dir=child(path.dirname(file),checkName(m.attempt));
  const rec=read(pin(child(dir,'capture.json'),m.digest));
  verify(rec,g,c,cfg);
  if(images)for(const list of Object.values(rec.images))for(const img of list)pin(child(dir,img.name),img.sha);
  A.equal(m.images,c.groups.length===7?66:42);
  if(hits.length)A.equal(hits[0].m.digest,m.digest,'本机与归档含不同的已完成回执');
  hits.push({dir,rec,m});
 }
 return hits[0];
}
module.exports={now,journal,lock,begin,frame,finish,completed,verify};
