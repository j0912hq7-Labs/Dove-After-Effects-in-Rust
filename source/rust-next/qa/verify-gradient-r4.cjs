'use strict';
// Read-only replay of completed floatgw runs. No host, panel, model or AE connection.
// Independent checks intentionally recompute phases and deltas from raw receipts.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
// Requires both the session-aware QA and the corresponding verified-vision helper.
const qahash='a42f5b69ee5a7a846862bb5d0944e6e27b89883c41ec6a44093bc9478946dcf0';
const ref=path.resolve(__dirname,'../qa/legacy-chart-floatgw.cjs');
const hash=buf=>crypto.createHash('sha256').update(buf).digest('hex');
A.equal(hash(fs.readFileSync(ref)),qahash,'wrong isolated QA version');
const {checkColor,options}=require(ref);
const frames=[15,17,18,20],levels={base:null,initial:100,level1:1,level25:25,level50:50,level99:99,level0:0,level100:100,reopen:100,removed:null};
const order=Object.entries(levels).flatMap(([name,master])=>frames.map(frame=>({name,master,key:name+'-'+frame,frame})));
function sequence(){
 const sampling=frames.flatMap(()=>['prismPoint','check']);
 return ['create','check','prismJoin','check',...sampling,'prepare','waitShot','build','read','check',...sampling,
 ...Array.from({length:6},()=>['update','read',...sampling]).flat(),
 'prismReopen','read',...sampling,'remove','check',...sampling,'prismEnd','check','check','restore'];
}
const near=(v,e,t=1e-5)=>A.ok(Number.isFinite(v)&&Math.abs(v-e)<t,String(v)+' expected '+e);
function parse(req,data,seen){
 const p=data.spots;A.equal(p.comp,req.ids.shot);A.equal(p.epoch,req.epoch);A.equal(p.frame,req.testFrame);
 A.equal(p.error,'');A.equal(p.bpc,32);A.deepEqual(p.points,[240,336]);A.deepEqual(p.target,req.target);
 A.deepEqual(req.points,p.points);A.equal(req.frame,18);
 const [id,payload,...tail]=p.text.split('|');A.equal(tail.length,0);A.match(id,/^[a-f0-9]{12}$/);
 A.equal(id,req.stamp);A.ok(!seen.has(id));seen.add(id);
 const fields=payload.split(',');A.equal(fields.length,8);
 A.ok(fields.every(a=>a.trim()&&Number.isFinite(Number(a))));
 return {high:fields.slice(0,4).map(Number),negative:fields.slice(4).map(Number)};
}
function records(content,label,group,names,read){
 const s=read('summary.json'),original=read('original.json'),plan=read('plan.json'),cfg=options(group);
 A.equal(s.content,content);A.equal(s.label,label);A.equal(s.run,'ae501');A.match(s.ae,/^27\./);
 A.deepEqual(s.plan,cfg);A.deepEqual(s.plan,plan.plan);A.equal(s.session,original.session);A.equal(s.content,original.content);
 A.ok(!s.error&&!s.cancelled&&!s.hold&&s.restored);A.equal(s.frames,0);A.equal(s.items.length,40);
 A.equal(original.count,47);A.equal(original.dirty,false);A.deepEqual({...s.returned,epoch:original.epoch},original);
 A.equal(plan.sources['legacy-chart-gradient'],'e85d58d29afec872ed71141ef37824ecfc3db220831b21ced9281576ea287499');A.equal(plan.sources['legacy-chart-floatgw'],qahash);A.equal(plan.content,s.content);
 const expected=sequence();A.deepEqual(names,expected.map((op,i)=>String(i+1).padStart(5,'0')+'-'+op+'.json'));
 const seen=new Set(),points=[],tickets=[],states=[],raw={},initial={},epochs=[original.epoch],gain={},issues=[];
 let pair,epoch=original.epoch,target=null,last=null,prep,job,sig,links,stats,maxContrast=0;
 const maxGap={rgb:0,alpha:0,zero:0,restore:0},changed=[];
 for(const [idx,n] of names.entries()){
  const op=expected[idx],row=read(n),{request:req,data:d}=row;
  if(req){
   A.equal(req.op,op);A.equal(req.session,s.session);A.equal(req.content,s.content);A.equal(req.epoch,epoch);
   A.equal(req.main,original.main);A.equal(req.trial,s.trial);A.equal(req.tag,plan.tag);A.deepEqual(req.target,target);
   if(op==='create'||op==='prismReopen'||op==='restore'){
    const doc=d.doc||d;A.equal(doc.session,s.session);A.equal(doc.content,s.content);A.ok(!epochs.includes(doc.epoch));A.ok(!doc.dirty);
    if(op==='prismReopen'){A.equal(d.before,epoch);A.deepEqual(d.target,target);A.equal(doc.bpc,32);}
    if(op==='restore'){A.equal(doc.file,original.main);A.equal(doc.epoch,s.returned.epoch);A.equal(doc.bpc,original.bpc);}
    epoch=doc.epoch;epochs.push(epoch);continue;
   }
   if(op==='prismJoin'){
    pair=d;A.equal(pair.depth,32);A.equal(pair.mode,'edge');A.equal(pair.plain,true);A.notEqual(pair.left,pair.right);
    A.equal(pair.contrast,cfg.contrast);A.equal(pair.source,req.ids.chart);A.equal(pair.shot,req.ids.shot);A.equal(pair.left,req.ids.plate);continue;
   }
   A.equal(d.doc.epoch,epoch);A.equal(d.doc.bpc,32);
   if(op==='prismEnd'){A.equal(d.closed,true);continue;}
   if(op==='check'){A.deepEqual(d.target,target);continue;}
   A.equal(op,'prismPoint');A.deepEqual(req.prismPair,pair);A.deepEqual(d.pair,pair);A.deepEqual(d.target,target);
   const step=order[points.length],{key,master,frame,name}=step;
   A.equal(frame,req.testFrame);A.equal(!!target,master!==null);
   const values=parse(req,d,seen),record={key,stamp:req.stamp,frame,color:d.color||null,values};
   A.deepEqual(record,read('floatgw-'+key+'.json'));A.deepEqual(record,s.items[points.length]);points.push(record);
   if(master===null)A.equal(record.color,null);
   else{
    checkColor(d.color,master,frame,cfg,pair);
    if(name==='initial'){gain[frame]=d.color.fx.opacity/100;initial[frame]=values;}
    near(d.color.fx.opacity,gain[frame]*master,.0001);
    const shape=[d.color.plate,d.color.seq,d.color.proxy,...d.color.clip.map(v=>v.id),...d.color.links.map(v=>v.id),
      ...d.color.sides.map(v=>v.id),d.color.graph&&hash(d.color.graph)];
    if(!links)links=shape;else A.deepEqual(shape,links);
    A.equal(master,last.params.master);
   }
   if(name==='base'){
    raw[frame]=values;
    const scale=cfg.contrast&&frame>=18 ? .5 : 1;
    near(values.high[3],scale);near(values.negative[3],.2827911376953125*scale,.00005);
    if(scale===1)for(const [p,e] of [['high',[3,2.48,1.84]],['negative',[-.25,-.205,-.15]]])for(let k=0;k<3;k++)near(values[p][k],e[k]);
    else A.ok(values.high[0]>1.47&&values.negative[0]<-.12);
   }
   if(name==='removed')A.deepEqual(values,raw[frame]);
   if(name==='reopen'||name==='level100')A.deepEqual(values,initial[frame]);
   for(const patch of ['high','negative'])for(let i=0;i<4;i++){
    const value=values[patch][i],original=raw[frame][patch][i],gap=Math.abs(value-original),axis=i===3?'alpha':'rgb';
    maxGap[axis]=Math.max(maxGap[axis],gap);
    if(name==='level0')maxGap.zero=Math.max(maxGap.zero,gap);
    if(name==='removed')maxGap.restore=Math.max(maxGap.restore,gap);
    if(gap>0)changed.push({key,patch,i,gap});
    const reason={patch,i,value,raw:original,d:gap};
    if(!cfg.contrast||!master){
     if(gap>.002)issues.push({id:key,reason});
    }else{
     if(i===3)maxContrast=Math.max(maxContrast,gap);
     if(i===0&&(patch==='high'?value<1.45:value>-.11))issues.push({id:key,reason});
    }
   }
   continue;
  }
  if(op==='waitShot'){
   A.deepEqual(row.job,job);A.equal(d.written,cfg.analysis?12:2);A.equal(!!d.analysis,cfg.analysis);
   A.ok(!job.rawSequence);A.equal(job.gain,10);A.equal(job.first,cfg.analysis?12:17);A.equal(job.last,cfg.analysis?23:18);
   if(cfg.analysis){
    A.deepEqual(job.stillFrames,[17,18]);A.equal(d.analysis.inputs,12);A.deepEqual(d.analysis.frames,[12,23]);
    for(const h of [d.analysis.inputSha,d.analysis.content,d.analysis.sha.manifest,d.analysis.verifiedManifest])A.match(h,/^[a-f0-9]{64}$/);
   }
   A.equal(d.shot.a,pair.left);A.equal(d.shot.b,pair.right);A.equal(d.shot.job,job.id);prep=d;continue;
  }
  A.equal(row.ticket.action,op);A.ok(!row.ticket.code);tickets.push(row.ticket);
  A.equal(row.req.compId,pair.shot);A.equal(row.req.expect.projectKey,epoch);
  if(op==='prepare'){job=d.data.job;A.equal(row.req.preset.id,'gradientwipe');A.equal(row.req.adapter,'gradientwipe');continue;}
  if(op==='build'){
   A.deepEqual(row.req.rustShot,prep.shot);A.deepEqual(row.req.data||null,prep.analysis);A.equal(row.req.adapter,'gradientwipe');
   target={mode:'bridge',id:d.targetId,uid:d.instanceUid,type:'gradientwipe'};
  }
  if(op==='update'||op==='remove')A.equal(row.req.expectSig,sig);
  if(op==='remove'){A.ok(d.removed);A.equal(d.targetId,target.id);target=null;continue;}
  A.ok(['build','read','update'].includes(op));A.equal(d.targetId,target.id);A.equal(d.instanceUid,target.uid);A.equal(d.preset,'gradientwipe');
  A.ok(d.active&&d.sig);A.equal(d.engine,'live');A.equal(d.state,'ready');
  A.equal(d.params.lensCA,0);A.equal(d.params.rgb,0);
  if(op==='read'){states.push(d);if(states.length===1)stats={target:target.id,uid:target.uid};}
  if(op==='update')A.equal(row.req.params.master,d.params.master);
  last=d;sig=d.sig;
 }
 if(cfg.contrast&&maxContrast<.01)issues.push({id:'no-change',reason:{maxContrast}});
 A.equal(target,null);A.equal(points.length,40);A.deepEqual(tickets,s.tickets);A.equal(epochs.length,4);
 A.deepEqual(states.map(v=>v.params.master),[100,1,25,50,99,0,100,100]);
 A.deepEqual(issues,s.issues);
 return {content,label,group,session:s.session,records:names.length,tickets:tickets.length,epochs,stats,links,gain,
  states:states.map(d=>[d.params.master,d.sig]),samples:points.length,pixels:points.length*2,comparedChannels:points.length*8,
  maxGap,maxContrast,issues,changed,original:original.sha,layerHash:original.layers};
}
function report(content,label,group){
 A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^[a-z0-9_-]{1,28}$/);options(group);
 const root=path.join(process.env.DOVE_LAB,'ae501/pending/chart',content,label);
 const files=fs.readdirSync(root),digest=crypto.createHash('sha256'),names=files.filter(n=>/^\d{5}-.*\.json$/.test(n)).sort();
 function read(n){
  A.ok(files.includes(n));const f=path.join(root,n),st=fs.lstatSync(f);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.size<4000000);
  const b=fs.readFileSync(f);digest.update(n+'\0').update(b);return JSON.parse(b.toString().replace(/^\uFEFF/,''));
 }
 const data=records(content,label,group,names,read);
 return {root,...data,digest:digest.digest('hex')};
}
module.exports={records,report,sequence,parse};
if(require.main===module)console.log(JSON.stringify(report(...process.argv.slice(2)),null,2));
