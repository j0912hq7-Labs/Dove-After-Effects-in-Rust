'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-bpc-metric.cjs');
const d=require('./legacy-chart-prism.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key,archive=false,interruptedMotion=false,interruptedNative=false){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),origin=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const root=archive?child(path.dirname(out),run+'/chart/'+key):origin;
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
 const disruptions=names.filter(n=>/^interrupted-\d+\.json$/.test(n));
 A.ok(!(interruptedMotion&&interruptedNative));
 if(interruptedMotion||interruptedNative){
  A.equal(disruptions.length,1);A.ok(!names.includes('summary.json'));
 }
 const s=(interruptedMotion||interruptedNative)?read(file(disruptions[0])):json('summary'),original=json('original'),plan=json('plan'),seen=new Set(),hashes={};
 if(interruptedNative){
  A.equal(s.plan.group,'prism-split-native');A.equal(s.error,'The expression evaluated to a falsy value:\n\n  A.ok(v.key&&v.name)\n');
 }else if(interruptedMotion){
  A.ok(/^prism-crt-motion8?$/.test(s.plan.group));A.equal(s.error,'图片尚未完整落盘。保留回执，不重发。');
 }else A.ok(!s.error);
 A.ok(s.restored&&!s.cancelled&&!s.hold);A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(s.rust.content,content);A.equal(original.session,s.session);A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);
 A.deepEqual(d.options(s.plan.group),s.plan);
 A.ok(same(origin,s.proof));A.equal(original.count,47);A.equal(original.dirty,false);
 const end=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(end.length,1);A.deepEqual(read(file(end[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n)),acks=new Map(),floats=new Map(),flags=[];
    const edges=new Map(),probeEdge=s.plan.group==='prism-edge';
 for(const name of names.filter(n=>n.endsWith('.json'))){
  const f=file(name),stat=fs.lstatSync(f);A.ok(stat.isFile()&&stat.nlink===1&&!stat.isSymbolicLink());hashes[name]=sha(fs.readFileSync(f));
 }
 if(/^prism-split(?:-native|-pilot|-points|-glint|-barrier|-layers|-toggle|-branch(?:-pilot)?)?$/.test(s.plan.group))return require('./legacy-prism-split-report.cjs').audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes,interruptedNative});
 if(/^prism-finish(?:-pilot)?$/.test(s.plan.group))return require('./legacy-prism-finish-report.cjs').audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes});
 if(s.plan.group==='prism-delta')return require('./legacy-prism-delta-report.cjs').audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes});
 if(/^prism-((live|plain)(-pilot)?|crt(-motion8?)?|pack)$/.test(s.plan.group))return auditProduct({run,key,root,origin,s,original,plan,names,file,json,records,hashes,interruptedMotion});
 let epoch=original.epoch;
 for(const [index,name] of records.entries()){
  A.equal(+name.slice(0,5),index+1);const op=name.slice(6,-5),record=read(file(name)),data=record.data;
  const req=record.request;A.equal(req.epoch,epoch);A.equal(req.session,s.session);A.equal(req.tag,plan.tag);
 A.equal(req.content,content);A.equal(req.op,op);A.ok(same(req.main,original.main)&&same(req.proof,origin)&&same(req.trial,s.trial));
  if(['reopen','restore','create'].includes(op)){
   const doc=data.doc||data;A.ok(doc.epoch&&doc.epoch!==epoch);epoch=doc.epoch;
   A.equal(doc.content,content);A.equal(doc.session,s.session);
  }
  A.ok(['prism','create','check','depth','restore'].includes(op));A.equal(req.target,null);
  if(op!=='prism')continue;
  A.equal(req.beforeBits,data.bits);A.equal(req.epoch,data.epoch);A.equal(req.frame,18);
  A.equal(data.restored,true);A.equal(data.method,req.method);A.equal(data.query,req.query);A.equal(data.mode,req.mode);
  A.deepEqual(req.ids,s.sets[0]);
  if(s.plan.group==='prism-fov')require('./legacy-chart-prism-fov.cjs').verify(req,data);
  if(req.query==='native'){
   if(s.plan.group==='prism-native'){
    A.equal(req.optics,true);A.ok(Array.isArray(data.result.blends));
    A.ok(data.result.details.length>0&&Array.isArray(data.result.registry));
    for(const d of data.result.details){
     A.ok(d.id);for(const [i,v] of d.props.entries())A.equal(v[0],i+1);
    }
   }
   A.deepEqual(s.effects,data.result);A.deepEqual(json('effects'),data.result);continue;
  }
  const r=data.result;A.equal(r.comp,req.ids.shot);A.equal(r.target,null);A.equal(r.bpc,req.beforeBits);
  A.equal(r.epoch,req.epoch);A.equal(r.frame,req.frame);
  const id='b'+data.bits+'-'+data.method;
        if(req.query==='edgefloat'){
            A.ok(probeEdge);A.equal(req.mode,'edge');A.equal(req.beforeBits,32);
            A.deepEqual(req.points,[42,43]);A.ok(!edges.has(id));
            edges.set(id,{spots:d.readEdge(r,req.stamp),record:name,chain:data.chain});continue;
        }
  if(req.query==='float'){
   A.deepEqual(req.points,[240,336]);A.ok(!floats.has(id));A.equal(req.mode,'opaque');
   const q=m.parseFloatPoints(r,req.stamp,req.points);A.ok(q.valid,q.error);
   floats.set(id,{spots:q.spots,record:name,chain:data.chain});continue;
  }
  A.equal(req.query,'image');A.equal(req.mode,r.mode);
 const base=path.basename(req.output);A.ok(!acks.has(base)&&same(path.join(origin,base),req.output)&&same(r.output,req.output));
  A.equal(base,id+'-'+req.mode+'.png');acks.set(base,{record:name,req,r,chain:data.chain});
 }
 A.equal(epoch,s.returned.epoch);A.ok(records.at(-1).endsWith('-restore.json'));
 A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.equal(acks.size,s.frames);
 A.equal(names.filter(n=>n.endsWith('.png')).length,s.frames);A.equal(floats.size,s.plan.methods.length);
    A.equal(edges.size,probeEdge?s.plan.methods.length:0);
 A.deepEqual(s.items.map(v=>v.id),s.plan.depths.flatMap(b=>s.plan.methods.map(k=>'b'+b+'-'+k)));
 const rows=[],sources={};let fs0;
 for(const item of s.items){
  const {id,method,bits,chain}=item;A.equal(id,'b'+bits+'-'+method);
  A.deepEqual(item,json(id));A.deepEqual(item.images.map(t=>t.mode),s.plan.modes);
  if(bits===32){
   const q=floats.get(id);A.ok(q);A.deepEqual(chain,q.chain);
   const v=q.spots;A.deepEqual(item.floats,v);
            if(probeEdge){
                const pair=edges.get(id);A.ok(pair);A.deepEqual(pair.chain,chain);
                A.deepEqual(item.edgeFloat,pair.spots);
                if(method==='again')A.deepEqual(pair.spots,edges.get('b32-raw').spots);
            }
   if(method==='raw'){fs0=v;A.ok(Math.abs(v.high[0]-3)<.005);A.ok(Math.abs(v.negative[0]+.25)<.005);}
   if(method==='again')A.deepEqual(v,fs0);
   if(v.high.some((a,k)=>k<3&&a<fs0.high[k]-.001))flags.push({id,reason:'超白被削弱'});
   if(v.negative.some((a,k)=>Math.abs(a-fs0.negative[k])>.0001))flags.push({id,reason:'负值偏移'});
  }else A.equal(item.floats,null);
  const images=[];
  for(const snap of item.images){
   const {mode,file:name}=snap;A.equal(name,id+'-'+mode+'.png');
   const body=acks.get(name);A.ok(body&&!seen.has(name));seen.add(name);A.deepEqual(body.chain,chain);
   const {image,summary}=m.identify(file(name));hashes[name]=summary.sha;
            if(method==='raw'){
                if(mode==='ramp')d.rampBaseline(summary);else m.baseline(mode,18,summary,bits);
                sources[mode]=image;
            }
   summary.bytesAtReply=body.r.bytes;
   const proof=d.measure(sources[mode],image),unit=image.depth===16?2/65535:1/255;
   A.deepEqual(snap,{mode,...summary,...proof});
   if(method==='again'){A.equal(proof.delta.different,0);A.ok(!proof.delta.rgbMAE8);}
   if(proof.delta.worst>unit+.0000001)flags.push({id:id+'/'+mode,reason:'透明度漂移'});
   if(method.startsWith('vr-')){
    if(mode==='opaque'&&!(proof.delta.rgbMAE8>.01))flags.push({id,reason:'VR 色差不可见'});
   }else if(mode==='opaque'&&!['raw','again','no-shift'].includes(method)&&proof.edge[method.endsWith('-blue')?2:0]<1)flags.push({id,reason:'亮边未移动'});
   images.push({file:name,record:body.record,mode,...proof});
  }
        rows.push({id,method,bits,chain,floats:item.floats,pointReceipt:floats.get(id)?.record,
            edgeFloat:item.edgeFloat,edgeReceipt:edges.get(id)?.record,images});
 }
 A.equal(seen.size,s.frames);A.deepEqual(flags,s.issues);
 return {run,key,group:s.plan.group,content,root,label,session:s.session,engine:s.rust.sha,frames:s.frames,
  source:plan.sources,original:original.sha,restored:s.returned.sha,rows,flags,hashes,effects:s.effects};
}
function auditProduct(input){
 const {run,key,root,origin,s,original,plan,names,file,json,records,hashes}=input;
 const crt=s.plan.group.startsWith('prism-crt'),motion=/^prism-crt-motion8?$/.test(s.plan.group),flags=[],rows=[],tickets=[],acks=new Map(),floats=new Map();
 const edits=[],pairs=[],order=[],used=new Set(),seenFloat=new Set(),operations=[];
 let epoch=original.epoch,active=null,target=null,depth=32,previous=null,reloads=0;
 const checkTarget=(t,want)=>{A.equal(t?.id||null,want?.id||null);A.equal(t?.uid||null,want?.uid||null);};
 for(const [index,name] of records.entries()){
  A.equal(+name.slice(0,5),index+1);
  const op=name.slice(6,-5),record=read(file(name)),data=record.data;
  operations.push(op);
  if(record.ticket){
   const {ticket,req}=record;
   A.equal(ticket.action,op);A.ok(!ticket.query&&!ticket.code);tickets.push(ticket);
   A.equal(req.expect.projectKey,epoch);A.equal(req.compId,s.sets[0].shot);
   if(op==='prepare'){
    A.ok(!target&&active&&!crt);A.equal(req.preset.id,'match');A.equal(req.pair,true);
    A.equal(data.done,false);A.equal(data.data.aId,active.left);A.equal(data.data.bId,active.right);previous=data.data.job.id;
   }else if(op==='build'||op==='stack'){
    A.ok(!target&&data.targetId&&data.instanceUid);A.equal(op,crt?'stack':'build');
    if(crt)A.equal(req.fx,'gl-crt-phosphor');
    else{A.equal(req.job,previous);A.equal(req.preset.id,'match');A.equal(req.rustShot.job,previous);}
    target={id:data.targetId,uid:data.instanceUid};previous=null;
   }else{
    A.ok(target);A.equal(req.targetId,target.id);
    if(op==='remove'){A.ok(data.removed&&req.expectSig);target=null;}
    else{
     A.ok(['read','update'].includes(op));A.equal(data.instanceUid,target.uid);
     if(op==='update'){
      A.ok(req.expectSig);for(const [k,v] of Object.entries(req.params))A.equal(data.params[k],v);
      edits.push({record:name,uid:target.uid,params:req.params});
     }
    }
   }
   continue;
  }
  if(op==='waitShot'){
   A.ok(!crt&&previous&&active);A.equal(record.job.id,previous);A.equal(data.shot.job,previous);
   A.ok(!data.analysis);A.equal(data.shot.a,active.left);A.equal(data.shot.b,active.right);continue;
  }
  const req=record.request;A.equal(req.epoch,epoch);A.equal(req.session,s.session);A.equal(req.tag,plan.tag);
  A.equal(req.content,s.content);A.equal(req.op,op);
  A.ok(same(req.main,original.main)&&same(req.proof,origin)&&same(req.trial,s.trial));checkTarget(req.target,target);
  if(['create','restore','prismReopen'].includes(op)){
   const doc=data.doc||data;
   A.ok(doc.epoch&&doc.epoch!==epoch);A.equal(doc.content,s.content);A.equal(doc.session,s.session);
   if(op==='create'){A.deepEqual(data.ids,s.sets[0]);A.equal(doc.bpc,32);}
   if(op==='prismReopen'){
    A.ok(!crt&&target&&active);A.equal(data.before,epoch);A.equal(doc.bpc,depth);A.equal(doc.id,active.shot);
    A.ok(same(doc.file,s.trial));checkTarget(data.target,target);reloads++;
   }
   epoch=doc.epoch;continue;
  }
  A.deepEqual(req.ids,s.sets[0]);A.equal(req.beforeBits,depth);
  if(op==='depth'){A.ok(!target&&!active);A.equal(data.epoch,epoch);A.equal(data.bpc,req.bits);depth=req.bits;continue;}
  if(op==='prismJoin'){
   A.ok(!crt&&!active&&!target);A.equal(data.depth,depth);A.equal(data.mode,req.surface);
   A.equal(data.left,s.sets[0].plate);A.notEqual(data.right,data.left);A.equal(data.shot,s.sets[0].shot);
   A.equal(!!data.plain,!!s.plan.plain);A.equal(!!req.plain,!!data.plain);
   A.equal(!!data.pack,!!s.plan.pack);A.equal(!!req.pack,!!data.pack);
   active=data;pairs.push(active);continue;
  }
  if(active)A.deepEqual(req.prismPair,active);
  if(op==='prismEnd'){A.ok(active&&!target&&data.closed);active=null;continue;}
  if(op==='check'){A.equal(data.doc.id,s.sets[0].shot);A.equal(data.doc.epoch,epoch);checkTarget(data.target,target);continue;}
  if(op==='prismPoint'){
   A.ok(!crt&&active&&depth===32);A.equal(req.frame,18);A.deepEqual(req.points,[240,336]);
   A.equal(data.epoch,epoch);A.deepEqual(data.pair,active);checkTarget(data.target,target);
   const q=m.parseFloatPoints(data.spots,req.stamp,req.points);A.ok(q.valid,q.error);
   A.equal(data.spots.epoch,epoch);A.equal(data.spots.comp,active.shot);
   previous={record:name,spots:q.spots,transfer:data.transfer};continue;
  }
  A.equal(op,motion?(target?'prismMotion':'frame'):(crt?'prismCrt':'prismPhoto'));
  if(op!=='frame')A.ok(data.restored);
  const image=crt&&op!=='frame'?data.frame:data,base=path.basename(req.output);
  A.ok(!acks.has(base)&&same(path.join(origin,base),req.output)&&same(image.output,req.output));
  checkTarget(image.target,target);A.equal(image.epoch,epoch);A.equal(image.frame,req.frame);
  if(crt){A.equal(image.bpc,depth);if(!motion)A.equal(depth,16);A.equal(image.comp,s.sets[0].shot);}
  else{
   A.ok(active);A.deepEqual(image.pair,active);A.equal(image.bits,depth);
   if(depth===32&&active.mode!=='ramp'&&!req.bypass&&req.frame===18){
    A.ok(previous?.record);A.deepEqual(previous.transfer,data.transfer);floats.set(base,previous);previous=null;
   }
  }
  order.push(base);acks.set(base,{req,image,data,name});
 }
 A.equal(epoch,s.returned.epoch);A.deepEqual(s.tickets,tickets);A.equal(operations.at(-1),'restore');
 A.ok(!active&&!previous);A.equal(s.frames,s.items.length);
 let interruption;
 if(input.interruptedMotion){
  A.ok(motion&&target);A.equal(order.length,s.frames+1);A.equal(operations.at(-2),'prismMotion');
  const planned=d.motionCrtShots(s.plan),next=planned[s.frames],missing=order.pop(),last=acks.get(missing);
  A.ok(next?.values);A.equal(missing,next.key+'.png');A.ok(!names.includes(missing)&&!names.includes('sample-'+next.key+'.json'));
  A.equal(last.name,records.at(-2));A.equal(last.image.bytes,-1);A.equal(last.req.frame,next.frame);
  A.equal(last.req.beforeBits,next.bits);A.equal(last.req.mode,next.mode);A.equal(last.req.strategy,next.strategy);
  A.deepEqual(last.req.values,next.values);A.equal(last.data.strategy,next.strategy);A.equal(last.data.poster,next.values.posterize);
  const complete=s.plan.depths.filter(bits=>planned.filter(v=>v.bits===bits).every(v=>s.items.some(t=>v.key===t.key)));
  interruption={error:s.error,planned:planned.length,missing,record:last.name,complete,restore:records.at(-1)};
  acks.delete(missing);
 }else A.ok(!target);
 A.equal(order.length,s.frames);
 A.equal(names.filter(n=>n.endsWith('.png')).length,s.frames);A.equal(reloads,pairs.length);
 const expected=[];
 if(motion){
  expected.push(...d.motionCrtShots(s.plan).slice(0,interruption?s.frames:undefined));
 }else if(crt){
  for(const cover of s.plan.cover)expected.push([-1,'raw',cover]);
  for(const poster of s.plan.precision)for(const strategy of s.plan.methods)
   for(const cover of strategy==='again'?['edge']:s.plan.cover)expected.push([poster,strategy,cover]);
  expected.push([-1,'removed','edge']);
 }else{
  for(const bits of s.plan.depths)for(const mode of s.plan.modes)for(const [step,,frames,bypass] of d.liveSteps(s.plan))
   for(const n of frames)for(const sample of d.transfers(s.plan,step,bypass))expected.push([bits,mode,step,n,sample.mute,sample.transfer]);
 }
 if(motion)A.deepEqual(s.items.map(({bits,name,frame,mode,strategy,values,key})=>({bits,name,frame,mode,strategy,values,key})),expected);
 else A.deepEqual(s.items.map(i=>crt?[i.poster,i.strategy,i.cover]:[i.bits,i.mode,i.step,i.frame,i.bypass,i.transfer?.kind]),expected);
 const refs={},base={},digests={},carriers={};let rawPoints=null;
 for(const [index,row] of s.items.entries()){
  A.deepEqual(json('sample-'+row.key),row);
  const name=row.key+'.png';A.equal(name,order[index]);A.ok(!used.has(name));used.add(name);
  const {req,image:ack,data,name:record}=acks.get(name),{image,summary}=m.identify(file(name));
  hashes[name]=summary.sha;summary.bytesAtReply=ack.bytes;
  if(motion){
   A.equal(req.frame,row.frame);A.equal(row.bits,req.beforeBits);A.equal(req.mode,row.mode);
   A.deepEqual(row.receipt,row.values?data:{frame:data});
   A.deepEqual(row.values,req.values||null);A.equal(req.strategy||'raw',row.strategy);
   if(row.values){A.equal(data.poster,row.values.posterize);A.equal(data.strategy,row.strategy);}
   const field=row.bits+'/'+row.mode+'/'+row.frame;
   if(row.name==='raw'){m.baseline(row.mode,row.frame,summary,row.bits);base[field]=image;}
   if(row.name==='geometry')refs[field]=image;
   if(row.name==='full'&&row.strategy==='stock')digests[field]=image;
   A.deepEqual(row.summary,summary);
   const delta=m.compare(base[field],image),reference=row.name==='mixed'?m.compare(refs[field],image):delta;
   A.deepEqual(row.delta,delta);A.deepEqual(row.reference,reference);
   if(row.name==='again'||row.name==='removed'){
    const same=row.name==='again'?m.compare(digests[field],image):delta;A.equal(same.different+same.rgbMAE8,0);
   }
   for(const reason of d.motionFlags(row,delta,reference))flags.push({id:row.key,reason});
  }else if(crt){
   A.equal(req.cover,row.cover);A.equal(req.strategy,row.strategy);A.equal(req.poster,row.poster);A.equal(req.mode,row.mode);
   A.deepEqual(row.receipt,data);A.deepEqual(row.summary,summary);
   if(row.strategy==='raw'){
    if(row.mode==='edge')m.baseline('edge',18,summary,16);
    else A.ok(Math.abs(summary.samples[144][3]-row.cover/100)<.0001);
    base[row.cover]=image;
   }
   if(row.strategy==='stock')refs[row.cover]=image;
   const delta=m.compare(base[row.cover],image),reference=row.poster<0?null:m.compare(refs[row.cover],image);
   A.deepEqual(row.delta,delta);A.deepEqual(row.reference,reference);
   if(delta.overOneCode)flags.push({id:row.key,reason:'透明度变化'});
   if(row.strategy==='again'||row.strategy==='removed'){
    const diff=row.strategy==='again'?reference:delta;A.equal(diff.different+diff.rgbMAE8,0);
   }
  }else{
   A.equal(row.frame,req.frame);A.equal(row.mode,req.prismPair.mode);A.equal(row.bits,req.beforeBits);
   A.equal(row.epoch,req.epoch);A.deepEqual(row.info,data.info);A.deepEqual(row.target,req.target);A.deepEqual(row.image,summary);
   A.equal(row.bypass,req.bypass);A.equal(data.bypassed,row.bypass?(row.step==='both'?2:1):0);
   if(s.plan.plain&&row.target){
    A.equal(row.bypass,false);A.ok(row.info.post);
    for(const p of [row.info.side,row.info.post])if(p){
     A.equal(p.gate,null);A.equal(p.enabled,false);A.ok(p.properties.length>=7);
     for(const [i,k] of p.properties.entries())A.equal(k.index,i+1);
    }
   }
   const field=row.bits+'/'+row.mode+'/'+row.frame;
   if(row.step==='raw'){
    if(row.mode==='ramp')d.rampBaseline(summary);else m.baseline(row.mode,row.frame,summary,row.bits);
    base[field]=image;
   }
   if(row.step==='neutral')refs[field]=image;
   A.deepEqual(row.delta,m.compare(base[field],image));
   A.deepEqual(row.reference,refs[field]?m.compare(refs[field],image):null);
   const pt=floats.get(name);
   if(pt){A.ok(!seenFloat.has(pt.record));seenFloat.add(pt.record);if(row.step==='raw')rawPoints=pt.spots;}
   A.deepEqual(row.points,pt?.spots||null);A.deepEqual(row.floatReference,pt?rawPoints:null);
   if(!row.bypass&&!row.transfer&&row.frame===18)digests[row.step]=summary.sha;
   const slot=field+'/'+row.step;
   if(s.plan.pack&&['side','post'].includes(row.step)){
    if(!row.transfer)carriers[slot]={image,sha:summary.sha};
    else{
     const v=row.transfer;A.deepEqual(v,data.transfer);A.equal(req.transfer,v.kind);A.equal(v.role,req.location);
     A.equal(v.role,row.step);A.equal(v.layer,data.info[row.step].id);A.equal(v.source,data.info[row.step].source);
     A.equal(v.component,row.step==='side'?2:3);A.equal(v.restored,true);A.ok(v.slot>=1);
     const recipe=[];
     if(!['color','again'].includes(v.kind))recipe.push('ADBE Shift Channels','ADBE Shift Channels');
     if(!['encoded','again'].includes(v.kind))recipe.push('ADBE Set Channels');
     A.deepEqual(v.program.map(x=>x.match),recipe);
    }
    A.deepEqual(row.colors,d.colorCheck(refs[field],carriers[slot].image,image,row.step));
   }
   const test={off:'raw',restore:'both',reopen:'both',zero:'neutral',removed:'raw'}[row.step];
   A.equal(row.equalTo,row.transfer?.kind==='again'?carriers[slot].sha:(test?digests[test]:null));
   if(row.step==='removed')A.equal(summary.sha,digests.raw);
   for(const reason of d.liveFlags(row))flags.push({id:row.key,reason});
  }
  rows.push({...row,record,floatRecord:floats.get(name)?.record});
 }
 A.deepEqual(s.issues,flags);A.equal(used.size,acks.size);A.equal(seenFloat.size,floats.size);
 return {run,key,group:s.plan.group,content:s.content,root,label:s.label,session:s.session,engine:s.rust.sha,frames:s.frames,
  source:plan.sources,original:original.sha,restored:s.returned.sha,rows,flags,hashes,edits,tickets:tickets.length,pairs,reloads,interruption};
}
function renderProduct(r){
 const crt=r.group.startsWith('prism-crt'),movement=/^prism-crt-motion8?$/.test(r.group);
 const md=[crt?'# 显像管色阶透明度同图复核':'# 成品实时色散与透明度复核','',r.group+' · '+r.content+' / '+r.label,'',
  r.frames+' 张图，'+r.tickets+' 条命令回执，'+r.reloads+' 次保存重开，'+r.flags.length+' 项检测信号。已核对原 47 层、文件、保存状态及实际素材与目标身份。',''];
 if(movement){
  if(r.interruption){
   const q=r.interruption;
   md.push('## 本轮中断','',
    '原计划 '+q.planned+' 张，已核验 '+r.frames+' 张。'+(q.complete.length?'仅 '+q.complete.join('、')+' 位组完整。':'没有完整的位深组。')+'未完整的组只列已存证的成对图，不能作为通过依据。','',
    q.record+' 已回执，图像 '+q.missing+' 未落盘。'+q.restore+' 已恢复原试验工程。没有补发命令或补写缺图。','');
  }
  md.push('每一行对照同一素材的现有处理和临时原始通道。对含额外位移的档位以仅几何运动的同帧作为对照，避免把应当移动的前景误计为缺陷。最大偏差记为归一化透明度。','',
   '|位深|处理|窗口帧|素材|原生不透明度|原偏差像素|试验偏差像素|原最大差|试验最大差|',
   '|---:|---|---:|---|---:|---:|---:|---:|---:|');
  for(const v of r.rows.filter(row=>row.strategy==='self')){
   const orig=r.rows.find(row=>row.key===v.key.replace(/-self$/,'-stock'));
   A.ok(orig);A.equal(orig.receipt.opacity,v.receipt.opacity);
   md.push('|'+[v.bits,v.name,v.frame,v.mode,+v.receipt.opacity.toFixed(5),orig.reference.different,v.reference.different,
    orig.reference.worst,v.reference.worst].join('|')+'|');
  }
 }else if(crt){
  md.push('以同一条原生调节效果分别比较现有网格内的调整值、去除网格、恢复透明度、以 256 档代替细网格和恢复后的原样回读。Alpha 最大差按 PNG 的 16 位码值列出，颜色均差按 8 位等效值列出。','',
   '|实际处理|恒定透明度偏差帧|恒定透明度最大差|羽化边偏差帧|羽化边最大差|相对现有颜色最大均差|','|---|---:|---:|---:|---:|---:|');
  for(const [method,name] of [['stock','原有处理'],['free','不量化'],['self','不量化和自读'],['grid','256 档']]){
   const list=r.rows.filter(v=>v.strategy===method),edge=list.filter(v=>v.mode==='edge'),other=list.filter(v=>v.mode!=='edge');
   const stats=rows=>[rows.filter(v=>v.delta.overOneCode).length+'/'+rows.length,Math.max(...rows.map(v=>Math.round(v.delta.worst*65535)))];
   md.push('|'+[name,...stats(other),...stats(edge),Math.max(...list.map(v=>v.reference.rgbMAE8))].join('|')+'|');
  }
 }else{
  if(r.group==='prism-pack'){
   md.push('绿通道在实时色散中原位，蓝通道在镜头色散中原位。使用同一张原图和同一条成品调节链，在各帧分别检查当前实现、只重读该颜色、保持原透明度、采用固定输入、交换 Alpha 和静止色、只保留编码及最后的回退复拍。每次临时操作均在同一调用内复原。','',
    '下表颜色偏差只统计中性图、当前成品与实验图均完全不透明的位置。原位色对中性图比较，其余色与当前成品比较。另行保留所有位置的 Alpha 差异。','',
    '|图层和帧|条件|Alpha 偏差像素|最大 Alpha 差|原位通道|原位色变化像素|原位色均差|另两色均差|超白 R|负值 R|',
    '|---|---|---:|---:|---|---:|---:|---:|---:|---:|');
   for(const v of r.rows.filter(r=>r.colors)){
    const col=v.colors;
    md.push('|'+[v.step+' '+v.frame,v.transfer?.kind||'成品',v.reference.different,v.reference.worst,col.channel,col.carrierChanged,col.carrierMAE8,col.otherMAE8,
     v.points?.high?.[0]??'—',v.points?.negative?.[0]??'—'].join('|')+'|');
   }
   md.push('');
  }
  if(r.group.startsWith('prism-plain')||r.group==='prism-pack'){
   const post=r.rows.find(v=>v.info.post)?.info.post;A.ok(post);
   md.push('新建图片层与后期层均未添加自读透明度通道。下列数值来自 AE 的原生效果属性。','',
    '|序号|原生名称|AE 名称|最小值|最大值|当前固定值|','|---:|---|---|---:|---:|---|');
   for(const v of post.properties)md.push('|'+[v.index,v.id,v.label,v.min??'—',v.max??'—',v.expression?'表达式':(v.value??'—')].join('|')+'|');
   md.push('');
  }
  md.push('使用同源双层与真实物体匹配卡，匹配位移归零。表内 Alpha 以本帧中性产品输出为对照，同时给出绝对原片差异。'+(r.group.startsWith('prism-plain')?'本组没有临时旁路。':'临时旁路只在私有工程移除通道回读的影响，在同一调用内恢复。'),'',
   '|位深与素材|成品档位与帧|实时层不透明度|后期层不透明度|原片 Alpha 差异像素|中性 Alpha 差异像素|中性对照最大差|颜色均差|',
   '|---|---|---:|---:|---:|---:|---:|---:|');
  for(const row of r.rows){
   const val=k=>row.info[k]?+row.info[k].opacity['f'+row.frame].toFixed(4):'—';
   md.push('|'+[row.bits+' / '+row.mode,row.step+' '+row.frame+(row.bypass?' 旁路':'')+(row.transfer?' '+row.transfer.kind:''),val('side'),val('post'),row.delta.different,
    row.reference?.different??'—',row.reference?.worst??'—',row.reference?.rgbMAE8??'—'].join('|')+'|');
  }
 }
 md.push('','逐帧文件名、回执位置、原生属性、表达式、生效范围及文件校验值见逐帧复核。检验信号需要结合具体帧区分原因。','');
 return {'实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function render(r){
 if(/^prism-split(?:-native|-pilot|-points|-glint|-barrier|-layers|-toggle|-branch(?:-pilot)?)?$/.test(r.group))return require('./legacy-prism-split-report.cjs').render({verifier:sha(fs.readFileSync(__filename)),splitVerifier:sha(fs.readFileSync(require.resolve('./legacy-prism-split-report.cjs'))),...r});
 if(/^prism-finish(?:-pilot)?$/.test(r.group))return require('./legacy-prism-finish-report.cjs').render({verifier:sha(fs.readFileSync(__filename)),finishVerifier:sha(fs.readFileSync(require.resolve('./legacy-prism-finish-report.cjs'))),...r});
 if(r.group==='prism-delta')return require('./legacy-prism-delta-report.cjs').render({verifier:sha(fs.readFileSync(__filename)),deltaVerifier:sha(fs.readFileSync(require.resolve('./legacy-prism-delta-report.cjs'))),...r});
 if(r.group==='prism-fov')return renderFov(r);
 if(r.group==='prism-native'){
  const cell=v=>v===undefined||v===null?'—':String(v).replaceAll('|','/').replace(/\r?\n/g,' ');
  const table=row=>'|'+row.map(cell).join('|')+'|';
  const md=['# 原生通道效果与合成选项','',r.group+' · '+r.content+' / '+r.label,'',
   '属性由 32 位校准副本的临时调整层逐项读取。可添加和读取属性只证明当前 Windows 宿主提供该控件。范围、混合颜色、浮点精度与透明度还需要单独画面复核。两张原图在试验前后一致。','',
   '## 混合模式','',table(['脚本枚举','显示值','内部值']),'|---|---|---:|',...r.effects.blends.map(table),'',
   '## 当前注册的通道及遮罩相关原生效果','',table(['匹配名','显示名','版本']),'|---|---|---|',...r.effects.registry.map(table)];
  for(const v of r.effects.details){
   md.push('','## '+cell(v.id),'',table(['序号','匹配名','显示名','初值','最低','最高']),'|---:|---|---|---:|---:|---:|',
    ...v.props.map(q=>table(Array.from({length:6},(_,i)=>q[i]))));
   if(v.error)md.push('',cell(v.error));
  }
  return {'原生通道属性.md':md.join('\n')+'\n','逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
 }
 if(/^prism-(crt|plain|live|pack)/.test(r.group))return renderProduct(r);
    if(r.group==='prism-edge')return renderEdge(r);
 const vr=r.group==='prism-vr';
 const md=[vr?'# 通道偏移和镜头色散的原生效果试验':'# 高光通道与透明度的原生效果试验','',r.group+' · '+r.content+' / '+r.label,'',
  r.frames+' 张图像，'+r.rows.filter(v=>v.floats).length+' 对浮点读数，'+r.flags.length+' 项信号。返回后 47 层身份、工程文件哈希和保存状态一致。','',
  '试验只在独立测试工程中给校准色卡加一个调整层，每次读取后立即移除。'+(vr?'比较实际通道偏移 8.25 像素、镜头色散 85% 与同层串联。表中的颜色差为不透明整帧平均差。':'红通道向右移动 9 像素、向下移动 2 像素。亮边差以 8 位等效码值表示。目标是亮边有变化，暗部、中性灰、超白、负值和原始透明度保留。')+'16 位容差按 2 / 65535，8 位按 1 / 255。另记录所有偏差的像素数。','',
  vr?'set 从调整层自身取回原始 Alpha，matte 用自身替换遮罩，pt 只开保留透明度，dual 叠加两种色散，raw 和 again 为处理前后的输入。':'stock 沿用原阈值，preserve 另开保留透明度，linear 采用线性曝光阈值，guard 在此基础上把静音通道压入负值，self 与 self-straight 实测调整层自身的遮罩，plate 指向测试源，full 用最大 Alpha 作反例，no-shift 保持原位。raw 与 again 用于验证原片复原。','',
  ...(r.group==='prism'?['set 读取调整层自身的 Alpha，set-original 与 set-blue 同时恢复未移动的两条颜色通道，set-linear 试验线性增益，set-extract 试验原色亮部键，simple 用曝光的逐通道参数隔离颜色后恢复 Alpha。以 blue 结尾的行测试蓝通道，其余行测试红通道。','']:[]),
  '|位深与方案|超白 RGB|负值 RGB|'+(vr?'不透明颜色差':'不透明亮边差')+'|暗部最大差|中灰最大差|半透明偏差像素|边界偏差像素|全透明偏差像素|',
  '|---|---|---|---:|---:|---:|---:|---:|---:|'];
 for(const item of r.rows){
  const pick=s=>item.images.find(r=>r.mode===s),value=q=>q?.slice(0,3).map(v=>+v.toFixed(4)).join(' / ')||'—';
  const z=pick('opaque');
  md.push('|'+[item.id,value(item.floats?.high),value(item.floats?.negative),vr?z.delta.rgbMAE8:z.edge[item.method.endsWith('-blue')?2:0],Math.max(...z.shadow),Math.max(...z.grey),
   ...['half','edge','clear'].map(k=>pick(k)?.delta.different??'—')].join('|')+'|');
 }
 md.push('','回执路径、逐帧 SHA-256、可用原生效果属性表和全部检测值见逐帧复核。此试验用于选择实现方式，产品图仍需实测。','');
 return {'通道实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function fovSignal(raw,control,trial,masked,edge){
 for(const image of [raw,control,trial,masked,edge]){
  A.equal(image.width,384);A.equal(image.height,192);A.equal(image.depth,16);A.ok([3,4].includes(image.channels));
 }
 let energy=0,reference=0,cross=0,rgb=0,core=0,peak=0,poles=0,exterior=0,loss=0,moved=0;
 const area=384*192,top=65535;
 const alpha=(image,n)=>image.channels===3?top:image.data[4*n+3];
 function chroma(image,n){
  const i=n*image.channels;return [image.data[i]-image.data[i+1],image.data[i+2]-image.data[i+1]];
 }
 for(let n=0;n<area;n++){
  const original=chroma(raw,n),before=chroma(control,n),after=chroma(trial,n);
  let changed=0;
  for(let c=0;c<2;c++){
   const v=after[c]-original[c],u=before[c]-original[c];
   energy+=v*v;reference+=u*u;cross+=v*u;changed+=Math.abs(v);
  }
  if(changed>2)moved++;
  for(let c=0;c<3;c++)rgb+=Math.abs(trial.data[n*trial.channels+c]-control.data[n*control.channels+c]);
  const a=alpha(masked,n),b=alpha(edge,n),diff=Math.abs(a-b),y=Math.floor(n/384);
  if(a===0&&b!==0)exterior++;
  if(a===top&&b!==top)loss++;
  peak=Math.max(peak,diff);
  if(y<4||y>=188)poles=Math.max(poles,diff);
  if(y>=32&&y<160)core=Math.max(core,diff);
 }
 const round=q=>+q.toFixed(8);
 return {peak,poles,core,exterior,loss,moved,chromaRms:round(255*Math.sqrt(energy/(area*2))/top),
  relative:reference>0?round(Math.sqrt(energy/reference)):null,alignment:energy*reference>0?round(cross/Math.sqrt(energy*reference)):null,
  referenceDifference:round(rgb*255/(3*area*top))};
}
function renderFov(r){
 const fov=require('./legacy-chart-prism-fov.cjs');
 const take=(method,mode)=>{
  const entry=r.rows.find(x=>x.method===method),pic=entry.images.find(v=>v.mode===mode);
  const result=m.identify(child(r.root,pic.file));A.equal(result.summary.sha,r.hashes[pic.file]);return result.image;
 };
 const opaque=take('raw','opaque'),edge=take('raw','edge'),controls={};
 for(const kind of ['rgb','lens','dual'])controls[kind]=take('vr-'+kind,'opaque');
 const lines=['# 视角、色散方向与透明度','',r.content+' / '+r.label+' · AE 32 位 · '+r.frames+' 张图，'+r.rows.length+' 组浮点读数。','',
  '同一张 384 × 192 色卡，384 × 192 全图计分。RGB 档从红蓝通道分别偏移 −8.25 和 +8.25，镜头档偏移红绿通道。各自以默认 360° × 180° 的版本作参照。','',
  '色散幅度按不透明图中 R−G 与 B−G 的变化量计算。方向一致度 1 表示同向，0 表示不相关。单纯削弱色散不能算作修复。透明度偏差按 65535 个刻度记录，两端各取 4 行，中央取 128 行。','',
  '|通道|视角|透明度峰值|两端峰值|中央峰值|透明区新增像素|不透明损失|色差像素|相对色散幅度|方向一致度|相对默认 RGB 均差|超白 R|负值 R|',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
 for(const v of r.rows.filter(x=>x.method.startsWith('vr-'))){
  const {width,height,mode}=fov.fields(v.method).fov;
  const q=fovSignal(opaque,controls[mode],take(v.method,'opaque'),edge,take(v.method,'edge'));
  v.fov={width,height,mode,...q};
  lines.push('|'+[mode,width+' × '+height,q.peak,q.poles,q.core,q.exterior,q.loss,q.moved,q.relative??'—',q.alignment??'—',
   q.referenceDifference,v.floats.high[0],v.floats.negative[0]].join('|')+'|');
 }
 lines.push('','此组只改临时调整层上的原生视角。透明度逐像素对比原片，颜色另用不透明图测量。没有裁图、修改用户素材或改写插件。复核依据还包括原始与复原图、浮点读数、原生参数回读、会话和 47 层身份。','');
 return {'视角复核.md':lines.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function renderEdge(r){
    const md=['# 色散和高光通道的边缘检查','',r.group+' · '+r.content+' / '+r.label,'',
        r.frames+' 张图像，'+r.rows.filter(v=>v.edgeFloat).length+' 组独立边缘浮点读数，'+r.flags.length+' 项检测信号。已核对项目文件、47 层原始身份及保存状态。','',
        '渐变遮罩由源图内部的亮度渐变生成，羽化遮罩直接作用在输入层。两者均与各自的未处理输入逐像素比较。差异计数保留低于阈值的量化误差，最大值以 Alpha 的 0 到 1 单位表示。原生浮点读取不经 PNG 量化。','',
        '|位深和处理|羽化偏差像素|羽化最大差|渐变偏差像素|渐变最大差|浮点 Alpha 42|浮点 Alpha 43|超白 R|负值 R|',
        '|---|---:|---:|---:|---:|---:|---:|---:|---:|'];
    const show=n=>typeof n==='number'?String(+n.toFixed(9)):'—';
    for(const i of r.rows){
        const diff=mode=>i.images.find(v=>v.mode===mode).delta,edge=diff('edge'),ramp=diff('ramp');
        md.push('|'+[i.id,edge.different,edge.worst,ramp.different,ramp.worst,show(i.edgeFloat?.x42[3]),show(i.edgeFloat?.x43[3]),
            show(i.floats?.high[0]),show(i.floats?.negative[0])].join('|')+'|');
    }
    md.push('','raw 和 again 为处理前后输入。noop 只加空调整层。alpha-only 和 matte-only 只加透明度回读。vr-rgb 使用原生色散，后缀 set 和 matte 对应恢复透明度的两种处理。set-original 为高光通道处理。独立色卡旁路结果不代替成品卡实测。','');
    return {'边缘实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function compareProduct(first,second){
 A.equal(first.group,'prism-live-pilot');A.ok(second.group==='prism-plain-pilot'||second.group==='prism-plain');
 A.equal(first.original,second.original);A.equal(first.restored,second.restored);
 const left=first.rows,right=second.rows.filter(r=>r.bits===32&&r.mode==='edge');
 A.equal(left.length,37);A.equal(right.length,25);
 const before=first.edits.map(v=>v.params),after=second.edits.slice(0,before.length).map(v=>v.params);
 A.deepEqual(after,before);A.equal(before.length,6);
 const rows=[],expected=['side','post','both'];
 for(const v of right){
  const bypass=expected.includes(v.step)||v.step==='reopen'||v.step==='restore';
  const step=['reopen','restore'].includes(v.step)?'both':v.step;
  const choices=left.filter(row=>row.step===step&&v.frame===row.frame&&row.bypass===bypass);
  A.equal(choices.length,1);const reference=choices[0];
  if(v.target){
   for(const role of ['side','post'])if(v.info[role]){
    A.equal(v.info[role].gate,null);A.equal(v.info[role].enabled,false);A.ok(v.info[role].properties.length>=7);
    if(reference.info[role]&&bypass)A.equal(reference.info[role].vr,v.info[role].vr);
   }
  }
  const raw=v.image.sha===reference.image.sha;
  const get=(trial,frame)=>{const info=m.identify(child(trial.root,frame.file));A.equal(info.summary.sha,frame.sha);return info.image;};
  const old=get(first,reference.image),now=get(second,v.image),delta=m.compare(old,now);
  const samePixels=old.channels===now.channels&&old.data.length===now.data.length&&old.data.every((v,i)=>v===now.data[i]);
  if(v.step==='raw'||v.step==='removed')A.ok(raw&&samePixels,'source chart mismatch at '+v.frame);
  rows.push({step:v.step,frame:v.frame,source:reference.image.file,sourceSha:reference.image.sha,target:v.image.file,targetSha:v.image.sha,
   raw,samePixels,delta,controlled:bypass,touched:expected.includes(v.step)});
 }
 A.equal(rows.filter(v=>v.touched).length,12);
 return {first:first.key,second:second.key,source:first.original,edits:before,rows};
}
function renderCompared(comparison){
 const md=['# 真实移除与临时旁路对照','',comparison.first+' → '+comparison.second,'',
  '两次运行均从同一份 47 层试验工程开始。每一组重新生成相同结构的四区色卡、切点和羽化遮罩，执行相同的 Rust 调参。保留两个不同内容号和各自的目标身份。','',
  '原片按四个时刻的文件和像素逐一核实。色散开启时，将旧版已临时关闭 Alpha 自读的样本，与新版未建立自读效果的成品对照。重新打开和强度恢复取旧版两类色散同时开启时的旁路作参考。','',
  '|设置|帧|文件完全相同|像素完全相同|Alpha 不同像素|Alpha 最大差|RGB 平均差|','|---|---:|---|---|---:|---:|---:|'];
 for(const v of comparison.rows)md.push('|'+[v.step,v.frame,v.raw?'是':'否',v.samePixels?'是':'否',v.delta.different,v.delta.worst,v.delta.rgbMAE8].join('|')+'|');
 md.push('','此表比较两个版本之间的路径差异。即使所有对应帧完全相同，也仍须检查相对源图的透明度、亮暗区和边缘质量。','');
 return {'旁路与移除.md':md.join('\n'),'旁路与移除.json':JSON.stringify(comparison,null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),verify=process.argv.includes('--check');
 const result=audit(run,key,process.argv.includes('--archive'),process.argv.includes('--interrupted-motion'),process.argv.includes('--interrupted-native')),docs=render(result);
 const older=process.argv.find(v=>v.startsWith('--compare='));
 if(older){
  const source=audit(run,older.slice('--compare='.length),!process.argv.includes('--compare-pending')),comparison=compareProduct(source,result);
  Object.assign(docs,renderCompared(comparison));
  console.log('matched',comparison.rows.filter(v=>v.touched&&v.samePixels).length,'of',comparison.rows.filter(v=>v.touched).length);
 }
 const dir=path.join(out,'通道旁路-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,result.frames,result.flags.length);
}
module.exports={audit,render,compareProduct,renderCompared,fovSignal};if(require.main===module)main();
