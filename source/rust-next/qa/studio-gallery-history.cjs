'use strict';
// Read-only receipt replay. Does not open any AEP, touch a running process,
// retransmit commands, or turn incomplete trials into successful ones.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs');
const digest=/^[0-9a-f]{64}$/;
function restored(records){
 const {intent:i,receipt:r,openIntent:o,restored:v}=records;
 a(i&&r&&o&&v);
 a(i.at<=r.at&&r.at<=o.at&&o.at<=v.at);
 a.equal(i.info.dirty,true);a.equal(i.info.rendering,false);a.equal(r.res.dirty,false);
 a.equal(i.base,o.base);a.equal(o.base,v.after.base);a.notEqual(i.base,i.side);
 a.equal(i.side,r.res.file);a.equal(r.res.file,o.side);
 a.match(r.sha,digest);a.equal(o.sha,r.sha);a.match(i.originalSha,digest);
 a.equal(i.originalSha,o.originalSha);a.equal(i.originalSha,v.sha);
 a.equal(v.after.active,2);a.equal(v.after.layerCount,47);a.equal(v.after.dirty,false);
 a.match(v.signed,digest);a.equal(i.before,v.signed);
 return {layerSignature:v.signed,baseline:v.sha,stage:r.sha,at:v.at};
}
function gestures(j){
 a.equal(j.mode,'history');a.equal(j.pass,true);
 a.equal(j.before.live.uid,j.after.live.uid);a.equal(j.before.live.id,j.after.live.id);
 a.equal(j.before.frame,j.after.frame);a.equal(j.before.live.params.master,j.after.live.params.master);
 let value=j.before.live.params.master;
 const edits=[],free=[];
 for(const s of j.steps){
  const n=s.result.updates.length;
  a(n===0||n===1,'more than one write in gesture');
  if(!n){a(Math.abs(s.result.value-value)<=0.00001);a.equal(Number(s.result.value.toFixed(3)),value);free.push(s.name);continue;}
  a.notEqual(value,s.result.value);edits.push({name:s.name,from:value,to:s.result.value});value=s.result.value;
 }
 const count=edits.length;a.equal(count,4);a.equal(j.history.length,count*2);
 const expected=[...edits.slice().reverse().map(x=>[16,x.to,x.from,x.from]),...edits.map(x=>[2035,x.from,x.to,x.to])];
 a.deepEqual(j.history.map(x=>[x.cmd,x.value,x.want,x.actual]),expected);
 return {edits,zeroWrite:free,verified:expected.length};
}
function rebuild(complete,undo,redo,before,after){
 a.equal(complete.final.layers,47);a.equal(complete.final.instances.length,0);
 const pair=[];
 for(const [receipt,ack,i] of [[undo,before,-2],[redo,after,-1]]){
  const point=complete.results.at(i);
  a.equal(receipt.target.uid,complete.target.uid);a.equal(receipt.target.id,complete.target.id);
  a.equal(receipt.target.content,complete.final.content);a.equal(point.doc.live.uid,receipt.target.uid);
  a.equal(point.doc.live.id,receipt.target.id);a.equal(ack.id,point.rig.id);a.deepEqual(ack.params,point.rig.params);a.equal(ack.params.reveal,point.doc.live.params.reveal);
  const sequence=r=>r.frames.map(f=>{a.match(f.sha,digest);return [f.frame,f.width,f.height,f.sha];});
  const frames=sequence(receipt);a.equal(frames.length,3);a.deepEqual(frames,sequence(point));
  pair.push({state:ack.params.reveal,frames:frames.map(f=>f[0]),equal:frames.length,signature:d.sha(JSON.stringify(frames))});
 }
 a.notEqual(pair[0].state,pair[1].state);
 return pair;
}
function inventory(id){
 a.equal(id,'ae501');
 const cfg=d.config(id),base=d.child(cfg.output,['pending']);
 const report={schema:'studio-history-receipts-v1',at:new Date().toISOString(),current:cfg.content,branches:[],panels:[],wire:[],owners:[],dormant:[],keys:[],incomplete:[],errors:[],records:{}};
 function receipt(...parts){
  const leaf=parts.pop();a.match(leaf,/^[\w-]+\.json$/);
  const filename=path.join(d.child(base,parts),leaf);
  const info=d.regular(filename);a(info.size<=16*1024*1024);
  const data=fs.readFileSync(filename),r=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
  report.records[[...parts,leaf].join('/')]=d.sha(data);return r;
 }
 function dirs(...parts){
  return fs.readdirSync(d.child(base,parts),{withFileTypes:true}).filter(f=>f.isDirectory()&&/^[\w-]+$/.test(f.name)).map(f=>f.name);
 }
 function checked(key,fn){
  try{fn();}catch(e){report.errors.push({key,error:e.message.split('\n').slice(0,2).join(' ').slice(0,132)});}
 }
 for(const content of dirs('history')){
  if(!/^[\da-f]{8}$/.test(content))continue;
  const parent=d.child(base,['history',content]),files=fs.readdirSync(parent);
  for(const name of files){
   const m=name.match(/^branch-([\w-]+)-intent\.json$/);
   if(m)checked(content+'/'+name,()=>{
    const tag=m[1],records={},missing=[];
    for(const p of ['intent','receipt','openIntent','restored']){
     const file='branch-'+tag+'-'+p+'.json';
     if(!files.includes(file))missing.push(p);
     else records[p]=receipt('history',content,file);
    }
    if(missing.length){report.incomplete.push({content,tag,category:'branch',missing});return;}
    if(records.restored.recovered&&!records.restored.sha){
     a.equal(records.restored.signed,records.intent.before);
     report.incomplete.push({content,tag,category:'recovered separately',missing:['restored.sha']});return;
    }
    report.branches.push({content,tag,...restored(records)});
   });
   if(/^studio-input-[\w-]+\.json$/.test(name))checked(content+'/'+name,()=>{
    const j=receipt('history',content,name);
    if(j.pass!==true){report.incomplete.push({content,tag:j.tag,category:'input',mode:j.mode});return;}
    if(j.mode!=='history')return;
    a.equal(j.content,content);report.panels.push({content,tag:j.tag,...gestures(j)});
   });
   if(/-wire-undo\.json$/.test(name))checked(content+'/'+name,()=>{
    const u=receipt('history',content,name),v=receipt('history',content,name.replace('-undo','-redo'));
    a(u.pass&&v.pass);a.equal(u.command.cmd,16);a.equal(v.command.cmd,2035);a.equal(u.key,v.key);
    a.equal(u.after.instances.length,1);a.equal(v.after.instances.length,1);
    const x=u.after.instances[0],y=v.after.instances[0];
    a.equal(x.uid,y.uid);a.equal(x.preset,y.preset);a.equal(x.id,y.id);
    a.notEqual(x.params.master,y.params.master);
    report.wire.push({content,preset:x.preset,values:[x.params.master,y.params.master]});
   });
  }
 }
 for(const area of ['ownership','keyframes','dormant'])for(const content of dirs(area))for(const label of dirs(area,content)){
  const parts=[area,content,label],files=fs.readdirSync(d.child(base,parts)),read=file=>receipt(...parts,file+'.json');
  const commands=op=>files.filter(x=>area==='ownership'?new RegExp('^\\d{5}-'+op+'\\.json$').test(x):x.includes(op)&&!x.includes('png')).length;
  const undo=commands('undo'),redo=commands('redo');
  if(!undo&&!redo)continue;
  const marker=area==='dormant'?'complete':'summary';
  if(!files.includes(marker+'.json')){report.incomplete.push({content,tag:label,category:area,missing:[marker]});continue;}
  checked(parts.join('/'),()=>{
   const r=read(marker);
   if(area==='ownership'){
    const pair=r.checks.find(x=>x.case==='undo-redo');a(!r.error&&r.restored&&!r.cancelled);
    if(pair)a(pair.sync&&pair.master&&undo>0&&redo>0);
    report.owners.push({content,label,undo,redo,explicitPair:!!pair,restored:true});
   }else if(area==='keyframes'){
    a(r.undo&&r.redo&&r.savedReopen&&r.handEditsProtected&&r.disabledExpressionProtected);a(!r.dirty);a.equal(r.layers,47);
    report.keys.push({content,label,undo:r.undo,redo:r.redo,reopen:r.savedReopen});
   }else report.dormant.push({content,label,pair:rebuild(r,read('undo'),read('redo'),read('undo-ack'),read('redo-ack'))});
  });
 }
 return report;
}
module.exports={restored,gestures,rebuild,inventory};
if(require.main===module){
 const [id,tag,...extra]=process.argv.slice(2);a.equal(extra.length,0);
 const report=inventory(id);
 if(tag){
  a.match(tag,/^history-[\da-z-]{1,24}$/);
  d.save(path.join(d.child(path.dirname(d.base),['atlas-review']),tag+'.json'),report);
 }
 const {branches,records,...summary}=report;
 console.log(JSON.stringify({...summary,branches:branches.length,records:Object.keys(records).length}));
 if(report.errors.length)process.exitCode=1;
}
