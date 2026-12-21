'use strict';
// Offline only. This module never loads native-lib or opens an AEP.
// Inputs are the completed single-operator transcripts and PNG proofs.
const {fs,path,A,sha}=require('./legacy-plan.cjs'),{identify}=require('./legacy-chart-metric.cjs');
const {peakOnly}=require('./ownership-cases.cjs'),{out}=require('../inventory/legacy-data.cjs');
const zlib=require('node:zlib');
const hashs=/^[a-f0-9]{64}$/;
function folder(root,...parts){
 let at=path.resolve(root);
 for(const part of ['',...parts]){
  if(part)A.ok(/^[a-zA-Z0-9_.-]+$/.test(part)&&!/^\.{1,2}$/.test(part));
  at=path.join(at,part);
  const s=fs.lstatSync(at);A.ok(s.isDirectory()&&!s.isSymbolicLink(),'非普通目录 '+at);
 }
 return at;
}
function consume(dir,name){
 A.ok(/^[a-zA-Z0-9_-]+\.(jsonl?|png)$/.test(name),name);const f=path.join(dir,name);
 const s=fs.lstatSync(f);A.ok(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size>0&&s.size<16*1024*1024,name);
 const data=fs.readFileSync(f);A.equal(data.length,s.size);
 return data;
}
const decode=b=>b.toString('utf8').replace(/^\uFEFF/,'');
function parseReceipt(log){
 const events=decode(log).trim().split(/\r?\n/).map(line=>JSON.parse(line));
 const ids=new Set(),parts=[];
 A.ok(events.length>0&&events.length%2===0,'回执缺失');
 for(let k=0;k<events.length;k+=2){
  const start=events[k],ack=events[k+1];
  A.equal(start.type,'start');A.equal(ack.type,'ack');
  A.ok(start.token&&start.token===ack.token&&!ids.has(start.token)&&ack.ok===true);
  A.ok(Number.isFinite(Date.parse(start.at))&&Date.parse(ack.at)>=Date.parse(start.at));
  ids.add(start.token);parts.push(start);
 }
 return parts;
}
function restored(before,after){
 A.ok(before.count===47&&!before.dirty&&before.epoch&&before.main&&before.bytes>0);
 for(const v of [before.sha,before.layers])A.match(v,hashs);
 const {epoch,...a}=before,{epoch:u,...b}=after;
 A.ok(u&&u!==epoch);A.deepEqual(a,b,'恢复后工程、图层、选中项、时间或保存状态不同');
}
function linear(a,b){
 const rates=peakOnly(a,b),i=a.peak-1;
 A.equal(a.control.keys[i].v,3);A.equal(b.control.keys[i].v,6);
 const states=[a,b].map(v=>v.control.keys.slice(i-1,i+2));
 const changes=['肩键原值','线性出速度','入影响','插值类型','标签'];
 const edits=[z=>z[i-1].v+=1,z=>z[i].oe[0][0]+=1,z=>z[i].ie[0][1]+=.01,z=>z[i].lin='6613',z=>z[i].label+=1];
 for(const edit of edits){
  const invalid=JSON.parse(JSON.stringify(b));edit(invalid.control.keys);
  A.throws(()=>peakOnly(a,invalid),'错误样本未能阻止');
 }
 return {rates,states,rejected:changes};
}
function readAll(base,run,key){
 A.match(run,/^ae\d+$/);A.match(key,/^[a-f0-9]{8}\/[a-z0-9_-]{1,24}$/);
 const [content,label]=key.split('/');
 const local=folder(base,run,'ownership',content,label),proof=folder(base,run,'pending','ownership',content,label);
 const blobs={'receipts.jsonl':consume(local,'receipts.jsonl')};
 for(const f of fs.readdirSync(proof).sort()){A.ok(!Object.hasOwn(blobs,f));blobs[f]=consume(proof,f);}
 const get=name=>JSON.parse(decode(blobs[name+'.json']));
 const entries=parseReceipt(blobs['receipts.jsonl']),plan=get('plan');
 if(blobs['source-read.json']){
  const {run:id,content:stamp,readOnly,data,after}=get('source-read');
  A.equal(run,id);A.equal(content,stamp);A.equal(readOnly,true);A.deepEqual(plan.before,after);
  A.equal(entries.length,1);A.equal(entries[0].op,'source-read');A.equal(entries[0].detail.input,plan.script);
  A.equal(data.frame,plan.frame);A.ok(!data.error&&!data.fault&&data.witness&&data.ms>=0);
  return {blobs,rec:{run,content,label,host:plan.host,session:after.session,kind:'profile',data}};
 }
 const incomplete=Object.keys(blobs).filter(n=>/^interrupted-\d+\.json$/.test(n));
 A.equal(incomplete.length+(blobs['summary.json']?1:0),1);
 const result=get(incomplete.length?incomplete[0].slice(0,-5):'summary'),before=get('original');
 const {plan:task,writer}=plan;
 A.deepEqual(result.plan,task);A.deepEqual(result.writer,writer);
 for(const r of [plan,result]){A.equal(r.run,run);A.equal(r.label,label);A.equal(r.content,content);}
 A.equal(result.proof,proof);A.equal(plan.trial,path.join(local,'trial.aep'));
 A.ok(result.restored&&!result.hold&&!result.cancelled);A.deepEqual(result.flags,[]);
 A.equal(result.rust.content,content);A.equal(result.rust.alive,true);A.match(result.rust.sha,hashs);
 A.equal(before.session,result.session);A.equal(before.content,content);A.equal(before.main,path.join(path.resolve(base),run,'fixture.aep'));
 const copies=Object.keys(blobs).filter(n=>/^returned-\d+\.json$/.test(n));
 A.equal(copies.length,1);A.deepEqual(get(copies[0].slice(0,-5)),result.returned);restored(before,result.returned);
 for(const v of Object.values(plan.sources))A.match(v,hashs);
 A.equal(plan.sources['bridge.jsx'],writer.bridge);A.equal(plan.sources['live.jsx'],writer.live);
 const tickets=[],ticketIDs=new Set(),ticketSeq=new Set(),allowed=[],mismatches=[];
 for(const [i,e]of entries.entries()){
  const n=e.detail.record;A.ok(n.startsWith(String(i+1).padStart(5,'0')+'-'),n);
  const q=get(n);A.ok(!q.reply);
  if(q.ticket){
   const t=q.ticket;A.equal(e.op,t.action);A.equal(t.query,false);A.equal(q.code,t.code);
   A.equal(e.detail.input,sha(JSON.stringify(q.req)));A.ok(t.id&&t.seq>0&&!ticketIDs.has(t.id)&&!ticketSeq.has(t.seq));
   ticketIDs.add(t.id);ticketSeq.add(t.seq);tickets.push(t);
   if(q.allowed.length){
    if(!q.allowed.includes(q.code)){
     // A known rejection in a stopped run is negative evidence. It
     // must never be included in a passing case or accepted response.
     A.equal(incomplete.length,1);A.equal(mismatches.length,0);A.ok(q.code);
     A.equal(result.error,e.op+' 应拒绝 '+q.allowed.join('/')+'，返回 '+q.code+' '+q.error);
     mismatches.push({action:e.op,request:n,allowed:q.allowed,code:q.code,error:q.error});
    }else allowed.push([e.op,q.code]);
   }else A.ok(!q.code);
  }else if(e.op==='waitFrames'){A.equal(e.detail.job,q.job);A.ok(q.data.written>0);}
  else if(e.op!=='cycle'){
   A.equal(q.req.op,e.op);A.equal(q.req.content,content);A.equal(q.req.proof,proof);
   A.equal(path.dirname(q.req.trial),local);
   A.ok(q.req.trial===plan.trial||result.files.some(v=>v.file===q.req.trial));
   A.equal(q.req.epoch,e.detail.epoch);A.match(e.detail.input,hashs);
  }
 }
 A.equal(entries.at(-1).op,'restore');A.deepEqual(tickets,result.tickets);
 A.equal(entries.length,Object.keys(blobs).filter(k=>/^\d{5}-/.test(k)).length);
 for(const v of result.frames){
  const {bytesAtReply,...expected}=v;A.ok(blobs[v.file]);
  A.deepEqual(identify(path.join(proof,v.file),blobs[v.file]).meta,expected);
 }
 A.equal(result.frames.length,Object.keys(blobs).filter(k=>k.endsWith('.png')).length);
 for(const v of result.files){
  A.equal(path.dirname(v.file),local);A.match(v.sha,hashs);
 }
 let rendered=0;const cases=[],duplicate=[];
 for(const z of result.checks){
  const n=z.gate+'-'+z.case;A.deepEqual(get('check-'+n),z);
  if(cases.includes(n)){
   A.equal(incomplete.length,1);A.equal(duplicate.length,0);A.strictEqual(z,result.checks.at(-1));
   A.equal(result.error,"EEXIST: file already exists, open '"+path.join(proof,'check-'+n+'.json')+"'");
   duplicate.push(n);continue;
  }
  cases.push(n);
  if(z.gate==='G07'&&z.prepared){
   const f=get('written-'+z.prepared).frames;
   A.equal(f.length,z.frames*2);
   const names=new Set(f.map(v=>v.name));A.equal(names.size,f.length);
   for(let j=0;j<z.frames;j++)for(const side of ['a','b'])A.ok(names.has(side+'_'+String(j).padStart(4,'0')+'.png'));
   for(const v of f){A.match(v.sha,hashs);A.ok(v.bytes>0);}
   if(z.synthetic){
    A.ok(task.replacement&&/^replacement-(initial|control)$/.test(z.case));
    const v=get('synthetic-'+z.prepared);A.equal(v.synthetic,true);A.equal(v.kind,'ownership-only');
    A.equal(z.fieldCount,3*z.frames+1);A.equal(v.fields.length,z.fieldCount);
    const groups=new Set(v.fields.map(x=>x.name));A.equal(groups.size,z.fieldCount);A.ok(groups.has('tfield.png'));
    for(const x of v.fields){A.match(x.sha,hashs);A.ok(x.bytes>48);}
    for(const band of ['afield','amask','bfield'])for(let j=0;j<z.frames;j++)A.ok(groups.has(band+'_'+String(j).padStart(4,'0')+'.png'));
   }else if(z.case.startsWith('replacement-')){
    A.ok(task.replacement&&z.unchanged&&z.before!==z.manual&&z.manual===z.after);
    A.ok(['TARGET_CHANGED','LOCKED_LAYER','TARGET_GONE','SOURCE_CHANGED'].includes(z.code));
   }else A.ok(['SOURCE_CHANGED','SHOT_CHANGED'].includes(z.code));
   rendered+=f.length;
  }
 }
 A.equal(cases.length,Object.keys(blobs).filter(k=>k.startsWith('check-')).length);
 if(task.replacement&&!incomplete.length){
  A.equal(cases.length,task.mixedChange?9:8);
  if(task.mixedChange){
   for(const [j,key]of [[2,'source'],[3,'both']]){
    const test=result.checks[j];
    A.equal(test.case,'replacement-post-'+key);A.equal(test.code,'SOURCE_CHANGED');
    const hits=Object.keys(blobs).filter(n=>/^\d+-rotoBuild\.json$/.test(n)).map(n=>get(n.slice(0,-5))).filter(v=>v.req.job===test.prepared);
    A.equal(hits.length,1);A.equal(hits[0].code,test.code);A.equal(/原 Roto 或辅助层/.test(hits[0].error),key==='both');
   }
  }
  const first=result.checks[0],last=result.checks.at(-1),name=result.checks[1];
  A.equal(first.case,'replacement-initial');A.equal(last.case,'replacement-control');
  A.notEqual(first.target.id,last.target.id);A.notEqual(first.target.uid,last.target.uid);
  A.equal(name.case,'replacement-pre-name');A.equal(name.code,'TARGET_CHANGED');A.equal(name.manual,name.after);
 }
 const rec={run,content,label,host:plan.sources['host.jsx'],session:result.session,kind:task.group,ae:result.ae,
  start:result.start,finish:result.finish,restored:true,before,returned:result.returned,
  completed:!incomplete.length,checks:cases,actions:entries.length,tickets:tickets.length,allowed,
  png:result.frames.length,writtenRoto:rendered,writer:writer.sha,rust:result.rust.sha,
  checker:plan.sources['ownership-cases']};
 if(incomplete.length){
  A.ok(result.error);rec.stop=result.error;if(mismatches.length)rec.mismatches=mismatches;
  if(duplicate.length)rec.duplicateRejected=duplicate;
  if(task.group==='keys'&&blobs['00018-manual.json']&&blobs['00013-snapshot.json'])
   rec.replay=linear(get('00013-snapshot').data,get('00018-manual').data);
 }else A.equal(result.error,null);
 return {blobs,rec};
}

// Small, single-volume ZIPs. Only the validated flat proof files above.
function zip(items){
 const header=[],central=[];let offset=0,total=0;
 for(const [key,bytes] of Object.entries(items)){
  A.match(key,/^[\w-]+\.(jsonl?|png)$/);
  const name=Buffer.from(key,'ascii'),packed=zlib.deflateRawSync(bytes,{level:6}),crc=zlib.crc32(bytes);
  const h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);
  h.writeUInt32LE(crc,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(bytes.length,22);h.writeUInt16LE(name.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4,30);c.writeUInt32LE(offset,42);
  header.push(h,name,packed);central.push(c,name);offset+=h.length+name.length+packed.length;total+=c.length+name.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);
 end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(total,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...header,...central,end]);
}
function put(name,data){
 if(fs.existsSync(name)){
  const stat=fs.lstatSync(name);A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
  A.ok(fs.readFileSync(name).equals(data),'历史凭据不同，停止覆盖 '+name);return;
 }
 fs.writeFileSync(name,data,{flag:'wx'});A.ok(fs.readFileSync(name).equals(data));
}
function archive(base,run,key){
 const {rec,blobs}=readAll(base,run,key);
 const dir=path.join(out,'ownership','evidence',run,rec.content);
 fs.mkdirSync(dir,{recursive:true});folder(out,'ownership','evidence',run,rec.content);
 const raw=zip(blobs),rawHash=sha(raw),names=Object.entries(blobs).map(([name,b])=>({name,bytes:b.length,sha:sha(b)}));
 put(path.join(dir,rec.label+'.zip'),raw);
 const doc={...rec,rawHash,names};put(path.join(dir,rec.label+'.json'),Buffer.from(JSON.stringify(doc,null,2)+'\n'));
 return doc;
}
module.exports={readAll,parseReceipt,restored,linear,zip,archive};
if(require.main===module){
 const [run,...keys]=process.argv.slice(2),base=process.env.DOVE_LAB;
 A.ok(base&&path.isAbsolute(base)&&keys.length);
 for(const key of keys){
  const r=archive(base,run,key);
  console.log(key,r.kind,r.completed===true?'complete':r.kind==='profile'?'read-only':'interrupted',r.names.length,r.checks?.length||0,r.rawHash.slice(0,12));
 }
}
