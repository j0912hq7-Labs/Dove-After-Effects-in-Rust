'use strict';
// Recheck each image on disk. No AE calls. Never use one version's output
// to mark another complete. D and E differ only by the tested build flag.
const [id,content,d,e]=process.argv.slice(2);
const fs=require('node:fs'),p=require('node:path'),h=require('node:crypto'),a=require('node:assert/strict');
a.match(id,/^ae[0-9]+$/);a.match(content,/^[a-f0-9]{8}$/);for(const t of [d,e])a.match(t,/^[a-z0-9-]+$/);
const root=p.join(process.env.DOVE_LAB,id,'pending'),home=p.join(root,'dormant',content);
const sha=raw=>h.createHash('sha256').update(raw).digest('hex');
const read=(t,k)=>JSON.parse(fs.readFileSync(p.join(home,t,k+'.json'),'utf8'));
const stages=['base','s1-flow','s2-master','s3-master','s4-silhouette','s5-match','s6-reveal','undo','redo'];
function batch(t,mode){
 const q=read(t,'request'),hook=read(t,'hook'),done=read(t,'complete'),uid=done.target.uid;
 a.equal(q.content,content);a.equal(q.tag,t);a.equal(q.type,mode);a.equal(q.id,id);
 a.ok(q.source&&uid);a.equal(hook.token,q.token);a.equal(hook.planned,15);a.equal(hook.realized,mode==='D'?0:15);
 a.equal(hook.used,1);a.equal(hook.closed,false);a.equal(done.final.layers,47);a.equal(done.final.items,q.initial.items);a.deepEqual(done.final.instances,[]);
 const seq=q.level==='three'?[59,61,63]:[61], masks=mode==='D'?stages.map(()=>0):[15,14,14,14,10,2,0,2,0],stamp=[];
 for(const [i,k] of stages.entries()){
   const r=read(t,k),rig=i>=7?read(t,k+'-ack'):r.rig;
   a.equal(rig.mask,masks[i]);a.equal(r.frames.length,seq.length);
   if(i===0||i>=7)a.equal(r.target.uid,uid);
   if(i>0&&i<7){
     const act=r.changes;a.equal(act.length,1);a.equal(act[0].uid,uid);a.equal(act[0].code,'');a.equal(r.doc.live.params[r.field],r.value);
     a.equal(r.doc.live.uid,uid);a.equal(r.ui.state.bound.uid,uid);a.equal(r.ui.error,null);
   }
   a.equal(rig.count,rig.rows.reduce((n,row)=>n+row[2].length,0));a.equal(rig.params.master,i===2?35:100);
   const hashes=r.frames.map((x,j)=>{
     const f=seq[j];a.equal(x.frame,f);a.equal(x.key,'dg-'+t+'-'+k+'-'+f);
     const png=fs.readFileSync(p.join(root,'images',content,x.key+'.png'));
     a.equal(png.readUInt32BE(16),2160);a.equal(png.readUInt32BE(20),3840);a.equal(sha(png),x.sha);return x.sha;
   });
   stamp.push({k,rig,hashes,ms:r.elapsed||r.buildMs||null});
 }
 for(const [m,n] of [[1,3],[5,7],[6,8]])a.deepEqual(stamp[m].hashes,stamp[n].hashes);
 return {q,stamp,seq,uid};
}
const left=batch(d,'D'),right=batch(e,'E');
a.notEqual(left.uid,right.uid);a.equal(left.q.source,right.q.source);a.deepEqual(left.seq,right.seq);
const rows=[];
for(const [i,k] of stages.entries()){
 const l=left.stamp[i],r=right.stamp[i];a.deepEqual(l.rig.params,r.rig.params,k+' params');
 a.deepEqual(l.hashes,r.hashes,k+' visual');
 if(!r.rig.mask)a.deepEqual(l.rig.rows,r.rig.rows,k+' ordering');
 rows.push({k,ms:[l.ms,r.ms],effects:[l.rig.count,r.rig.count],inactive:r.rig.mask,images:r.hashes,
   changedFromPrior:i===0?null:r.hashes.filter((v,j)=>v!==right.stamp[i-1].hashes[j]).length});
}
const report={id,content,d,e,frames:left.seq,source:left.q.source,pairs:stages.length*left.seq.length,rows};
fs.writeFileSync(p.join(home,'comparison-'+d+'-'+e+'.json'),JSON.stringify(report,null,2));
console.table(rows.map(({images,...row})=>row));console.log('identical pairs',report.pairs);
