'use strict';
const fs=require('fs'),p=require('path'),a=require('node:assert/strict'),crypto=require('crypto');
const [dir,oldVersion,oldTag,newVersion,newTag,cards='smart,pip,bright,flash,portal,mist',mode='inspect']=process.argv.slice(2),results=[];
for(const k of [oldVersion,oldTag,newVersion,newTag])a.match(k,/^[a-z0-9-]+$/);
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function take(content,mark,t){
 const file=p.join(dir,'matrix',content,mark,t+'.json');
 const r=JSON.parse(fs.readFileSync(file,'utf8'));
 a.ok(r.complete);a.equal(r.card,t);a.equal(r.content,content);a.equal(r.mark,mark);
 a.equal(r.images.length,21);a.equal(r.panel.click[0].trusted,true);
 const b=r.panel.rust.timings.filter(t=>t.action==='build').at(-1);a.ok(!b.code&&!b.query);
 const split={};let prev=0;
 for(const [k,end] of b.hostMs){a.ok(end>=prev);split[k]=end-prev;prev=end;}
 if(mode==='record')for(const q of r.images){
  a.equal(q.width,2160);a.equal(q.height,3840);
  a.equal(sha(p.join(dir,'images',content,q.key+'.png')),q.sha);
 }
 return {r,stats:{seen:r.panel.click[1],feedback:r.panel.click[1].ms,edit:r.panel.time,build:b.totalMs,split,marks:b.hostMs,issues:r.issues,source:sha(file)}};
}
for(const card of cards.split(',')){
 a.match(card,/^[a-z0-9-]+$/);
 const {r:x,stats:before}=take(oldVersion,oldTag,card),{r:y,stats:after}=take(newVersion,newTag,card);
 const keys=[...new Set([...Object.keys(x.live.params),...Object.keys(y.live.params)])];
 const changes=keys.filter(k=>JSON.stringify(x.live.params[k])!==JSON.stringify(y.live.params[k]));
 const diffs=[];
 for(const [i,q] of x.images.entries()){
  const z=y.images[i];for(const k of ['phase','value','frame','layers','width','height'])a.deepEqual(q[k],z[k]);
  if(q.sha!==z.sha)diffs.push([q.phase,q.frame,q.sha,z.sha]);
 }
 const result={card,before,after,total:21,equal:21-diffs.length,diffs,params:keys.length,changes,trajectory:x.timing&&y.timing&&JSON.stringify(x.timing.times.map(r=>r.slice(1)))===JSON.stringify(y.timing.times.map(r=>r.slice(1)))};
 console.log(card,'same',result.equal,'params',changes,'times',result.trajectory,'ms to edit',Math.round(before.edit),Math.round(after.edit),'host',Math.round(before.build),Math.round(after.build),'feedback',after.feedback);
 results.push(result);
}
if(mode==='record'){
 const f=p.join(dir,'matrix',newVersion,newTag,'before-'+oldVersion+'-'+oldTag+'.json');
 fs.writeFileSync(f,JSON.stringify({oldVersion,oldTag,newVersion,newTag,created:new Date(),results},null,1),{flag:'wx'});
 a.ok(results.every(r=>r.equal===21&&!r.changes.length&&r.trajectory));
}
