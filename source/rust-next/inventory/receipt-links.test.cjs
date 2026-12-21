'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const links=require('./receipt-links.cjs'),l=require('./legacy-data.cjs');
const read=f=>JSON.parse(l.read(f)),pathOf=(entry,key)=>path.join(l.root,entry[key]);
const file=path.join(l.out,'逐卡实拍关联.json');
const records=fs.existsSync(file)?read(file):null;
const fixture=round=>{const row=records.find(v=>v.round===round&&v.id==='bright');assert.ok(row);return row;};
const live=records?test:test.skip;
live('已归档原始证据只计 Windows，对照表不能冒充最新内容号或其他平台通过',()=>{
 const rounds={'合成 cards35':35,'合成 silk6':6,'合成 speed6':6,'逐帧 b1':124,'逐帧 b2':37,'位深 hp5':111,'位深 hp6':18,'位深 hp7':111,'色卡 bd1':10,'色卡 ov2':5};
 for(const [key,count] of Object.entries(rounds))assert.equal(records.filter(row=>row.round===key).length,count);
 assert.equal(new Set(records.map(r=>r.caseProof)).size,records.length);
 for(const row of records){
  assert.equal(row.os,'Windows x64');assert.match(row.content,/^[0-9a-f]{8}$/);assert.ok(row.frames>0&&row.id&&row.result);
  for(const field of ['frozenEngine','freezeSha256','sha256','caseSha256'])assert.match(row[field],/^[0-9a-f]{64}$/);
  if(row.cross)assert.match(row.crossSha256,/^[0-9a-f]{64}$/);
 }
 const first=records.find(r=>r.round==='逐帧 b1'&&r.id==='fx-ov-slice-band');
 const corrected=records.find(r=>r.round==='逐帧 b2'&&r.id===first.id);
 assert.ok(first.issue&&!corrected.issue);assert.notEqual(first.content,corrected.content);
 assert.notEqual(first.freezeSha256,corrected.freezeSha256);
 assert.notEqual(first.caseProof,corrected.caseProof);
});
live('保留实拍原始回执，拒绝错图、错实例、帧号、透明度计量和伪造字节',()=>{
 const row=fixture('逐帧 b1');
 const card=read(pathOf(row,'cross')).cards.find(z=>z.id===row.id),i=card.first;
 const quality=read(pathOf(row,'proof')).cards.find(z=>z.id===row.id);
 const png='frame-'+String(i).padStart(4,'0');
 const receipt=read(path.join(path.dirname(pathOf(row,'caseProof')),png+'.receipt.json')).data;
 const entry={...card.frames[0],id:row.id,uid:card.uid,comp:card.comp,effect:card.effect};
 const original=[entry,quality.frames[0],receipt,i];
 links.frame(...original);
 for(const alter of [
  p=>p[0].i++,p=>p[1].i++,p=>p[0].alpha.max--,p=>p[0].translucent++,p=>p[1].alpha.zero++,
  p=>p[2].origin++,p=>p[2].target++,p=>p[2].reply.uid+='x',p=>p[2].info.sha256='0'.repeat(64),
  p=>p[2].info.bytes=1,p=>p[3]++
 ]){
  const trial=structuredClone(original);alter(trial);assert.throws(()=>links.frame(...trial));
 }
 links.frame(...original);
});
live('四十七层基准、九档真实数值、三帧归零和恢复均须逐个对应',()=>{
 const row=fixture('合成 cards35'),capture=read(pathOf(row,'caseProof'));
 const verify=q=>links.matrixRecord(q,row.content,'cards35',row.id,48);
 assert.equal(verify(capture).frames,48);
 for(const alter of [
  q=>q.complete=false,q=>q.before.host.layers++,q=>q.after.layers='a'.repeat(64),q=>q.images.pop(),q=>q.images[1].key=q.images[0].key,
  q=>q.images[0].layers++,q=>q.images[0].width--,q=>q.images.find(v=>v.phase==='sweep15').value=50,
  ...['zero','back','sweep0','sweep100'].map(phase=>q=>q.images.find(v=>v.phase===phase).sha='0'.repeat(64))
 ]){
  const changed=structuredClone(capture);alter(changed);assert.throws(()=>verify(changed));
 }
 assert.equal(verify(capture).frames,48);
});

