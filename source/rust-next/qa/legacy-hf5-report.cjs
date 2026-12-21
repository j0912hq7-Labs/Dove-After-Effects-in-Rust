'use strict';
// Independent audit of the signed floating-point transfer. No AE code.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {out}=require('../inventory/legacy-data.cjs');
const frames=[15,17,18,20],levels={base:null,initial:100,level1:1,level25:25,level50:50,level99:99,level0:0,level100:100,reopen:100,removed:null};
const order=Object.entries(levels).flatMap(([name,master])=>frames.map(frame=>({name,master,key:name+'-'+frame,frame})));
const near=(v,expect,t=1e-6)=>A.ok(Number.isFinite(v)&&Math.abs(v-expect)<t,v+' expected '+expect);
function color(q,frame,master,pair,gains){
 A.ok(q&&q.plate>0&&q.seq>0&&q.plate!==q.seq);A.equal(q.master,master);A.equal(q.matte,1);near(q.first,.4);
 A.equal(q.clip.length,2);A.notEqual(q.clip[0].id,q.clip[1].id);
 for(const [i,seg] of q.clip.entries()){
  A.ok(seg.id>0&&![pair.left,pair.right].includes(seg.id));A.equal(seg.src,pair.source);
  near(seg.inTime,.2*(1-i));near(seg.outTime,.2*(2-i));near(seg.start,-.4);
 }
 const x=(frame-12)/11;
 for(const target of ['a','b','w']){
  const layer=q[target];A.equal(layer.source,q.plate);A.equal(layer.audio,false);A.equal(layer.gain,null);
  A.equal(layer.wipe,target==='a'?false:null);A.equal(layer.matte,target==='w'?'Dove · 窗口':'Dove · 衔接遮罩 B');
  near(layer.time,target==='a'?(1-(1-x)**2)/6:.2+x*x/6);
  near(layer.opacity,master*gains[frame]);
 }
}
function parse(request,data,seen){
 const spot=data.spots;A.equal(spot.comp,request.ids.shot);A.equal(spot.epoch,request.epoch);A.equal(spot.frame,request.testFrame);
 A.equal(spot.error,'');A.equal(spot.bpc,32);A.deepEqual(spot.points,[240,336]);A.deepEqual(spot.target,request.target);
 const [id,payload,...rest]=spot.text.split('|');A.deepEqual(rest,[]);A.match(id,/^[a-f0-9]{12}$/);
 A.equal(id,request.stamp);A.ok(!seen.has(id));seen.add(id);
 const values=payload.split(',');A.equal(values.length,8);A.ok(values.every(a=>a.trim()&&Number.isFinite(Number(a))));
 return {high:values.slice(0,4).map(Number),negative:values.slice(4).map(Number)};
}
function report(archive=false){
 const root=archive?path.join(path.dirname(out),'ae501/chart/08bc943c/hf5'):path.join(process.env.DOVE_LAB,'ae501/pending/chart/08bc943c/hf5');
 const files=fs.readdirSync(root);const digest=crypto.createHash('sha256'),seen=new Set(),names=files.filter(n=>/^\d{5}-.*\.json$/.test(n)).sort();
 function read(n){
  A.ok(files.includes(n));const f=path.join(root,n),st=fs.lstatSync(f);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.size<4000000);
  const b=fs.readFileSync(f);digest.update(n+'\0').update(b);return JSON.parse(b.toString().replace(/^\uFEFF/,''));
 }
 const s=read('summary.json'),original=read('original.json'),plan=read('plan.json');
 A.equal(s.content,'08bc943c');A.equal(s.label,'hf5');A.equal(s.run,'ae501');A.equal(s.ae,'27.0x78');
 A.equal(s.plan.group,'float-signed');A.deepEqual(s.plan,plan.plan);A.equal(s.session,original.session);A.equal(s.content,original.content);
 A.ok(!s.error&&!s.cancelled&&!s.hold&&s.restored);A.equal(s.frames,0);A.deepEqual(s.issues,[]);A.equal(s.items.length,40);A.equal(names.length,109);
 A.equal(original.count,47);A.equal(original.dirty,false);A.deepEqual({...s.returned,epoch:original.epoch},original);
 A.equal(plan.sources['legacy-chart-float'],'e54c9002983dfd97d6e50bd94e7a7d0e142800b19efe89674ec61ed3b90777e0');
 const points=[],tickets=[],states=[],gains={},raw={},epochs=[original.epoch];
 let pair,epoch=original.epoch,target=null,last=null,photo,job,sig,updates=0,links,stats;
 let peak=0,changed=[],idx=0;
 for(const n of names){
  A.equal(+n.slice(0,5),++idx);
  const op=n.slice(6,-5),row=read(n),{request:req,data:d}=row;
  if(req){
   A.equal(req.op,op);A.equal(req.session,s.session);A.equal(req.content,s.content);A.equal(req.epoch,epoch);
   A.equal(req.main,original.main);A.equal(req.trial,s.trial);A.equal(req.tag,plan.tag);A.deepEqual(req.target,target);
   if(op==='create'||op==='prismReopen'||op==='restore'){
    const doc=d.doc||d;A.equal(doc.session,s.session);A.equal(doc.content,s.content);A.ok(!epochs.includes(doc.epoch));A.ok(!doc.dirty);
    if(op==='prismReopen'){A.equal(d.before,epoch);A.deepEqual(d.target,target);A.equal(doc.bpc,32);}
    if(op==='restore'){A.equal(idx,names.length);A.equal(doc.file,original.main);A.equal(doc.epoch,s.returned.epoch);A.equal(doc.bpc,8);}
    epoch=doc.epoch;epochs.push(epoch);continue;
   }
   if(op==='prismJoin'){pair=d;A.equal(pair.depth,32);A.equal(pair.mode,'edge');A.equal(pair.plain,true);A.notEqual(pair.left,pair.right);continue;}
   A.equal(d.doc.epoch,epoch);A.equal(d.doc.bpc,32);
   if(op==='prismEnd'){A.equal(d.closed,true);continue;}
   if(op==='check'){A.deepEqual(d.target,target);continue;}
   A.equal(op,'prismPoint');A.equal(req.signed,true);A.deepEqual(req.prismPair,pair);A.deepEqual(d.pair,pair);A.deepEqual(d.target,target);
   const step=order[points.length],{key,master,frame}=step;
   A.equal(frame,req.testFrame);A.equal(!!target,master!==null);
   const values=parse(req,d,seen),record={key,stamp:req.stamp,frame,color:d.color||null,trial:null,values};
   A.deepEqual(record,read('float-'+key+'.json'));A.deepEqual(record,s.items[points.length]);points.push(record);
   if(master===null)A.equal(record.color,null);
   else{
    if(step.name==='initial')gains[frame]=d.color.a.opacity/100;
    A.ok(gains[frame]>0&&gains[frame]<=1);if(frame===18)A.equal(gains[frame],1);
    color(d.color,frame,master,pair,gains);
    const shape=[d.color.plate,d.color.seq,...d.color.clip.map(v=>v.id)];
    if(!links)links=shape;else A.deepEqual(shape,links);
    A.equal(master,last.params.master);
   }
   if(step.name==='base'){
    raw[frame]=values;
    for(const [p,e] of [['high',[3,2.48,1.84,1]],['negative',[-.25,-.205,-.15,.28279]]])for(let k=0;k<4;k++)near(values[p][k],e[k],.00001);
   }
   if(step.name==='removed')A.deepEqual(values,raw[frame]);
   for(const patch of ['high','negative'])for(let k=0;k<4;k++){
    const gap=Math.abs(values[patch][k]-raw[frame][patch][k]);peak=Math.max(peak,gap);
    if(gap>0)changed.push({key,patch,k,gap});A.ok(gap<.002);
   }
   continue;
  }
  if(op==='waitShot'){
   A.deepEqual(row.job,job);A.equal(d.written,12);A.equal(d.analysis,null);A.ok(job.rawSequence&&!job.stills);A.equal(job.gain,10);
   A.equal(job.first,12);A.equal(job.last,23);A.deepEqual(job.stillFrames,[17,18]);
   A.equal(d.shot.a,pair.left);A.equal(d.shot.b,pair.right);A.equal(d.shot.job,job.id);photo=d.shot;continue;
  }
  A.equal(row.ticket.action,op);A.ok(!row.ticket.code);tickets.push(row.ticket);
  A.equal(row.req.compId,pair.shot);A.equal(row.req.expect.projectKey,epoch);
  if(op==='prepare'){job=d.data.job;A.equal(row.req.preset.id,'match');continue;}
  if(op==='build'){A.deepEqual(row.req.rustShot,photo);target={mode:'bridge',id:d.targetId,uid:d.instanceUid,type:'match'};}
  if(op==='update'||op==='remove')A.equal(row.req.expectSig,sig);
  if(op==='remove'){A.ok(d.removed);A.equal(d.targetId,target.id);target=null;continue;}
  A.ok(['build','read','update'].includes(op));A.equal(d.targetId,target.id);A.equal(d.instanceUid,target.uid);A.equal(d.preset,'match');
  A.ok(d.active&&d.sig);A.equal(d.engine,'live');A.equal(d.state,'ready');
  A.equal(d.params.match,0);A.equal(d.params.lensCA,0);A.equal(d.params.rgb,0);
  if(op==='read'){states.push(d);if(states.length===1)stats={target:target.id,uid:target.uid};}
  if(op==='update'){A.equal(row.req.params.master,d.params.master);updates++;}
  last=d;sig=d.sig;
 }
 A.equal(updates,6);A.equal(target,null);A.equal(points.length,40);A.deepEqual(tickets,s.tickets);A.equal(epochs.length,4);
 A.deepEqual(states.map(v=>v.params.master),[100,1,25,50,99,0,100,100]);
 A.deepEqual({...states.at(-1),sig:states[0].sig},states[0]);
 return {root,content:s.content,session:s.session,records:names.length,tickets:tickets.length,epochs,stats,links,gains,
   states:states.map(d=>[d.params.master,d.sig]),samples:points.length,pixels:points.length*2,comparedChannels:points.length*8,
   peak,changed,original:original.sha,layerHash:original.layers,digest:digest.digest('hex')};
}
module.exports={parse,color,report};
if(require.main===module)console.log(JSON.stringify(report(process.argv.includes('--archive')),null,2));
