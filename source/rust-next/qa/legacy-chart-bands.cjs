'use strict';
// Reconstruct the documented 640x360 synthetic charts in the disposable
// project. No files, projects, captured images or scripts are imported from
// prior runs. Colour coordinates are the measured source values from ae178
// and ae180; prior native frame 60 now corresponds to private chart F18.
const {A,fs,path,child,sha}=require('./legacy-plan.cjs'),native=require('./legacy-chart-host.cjs');
const metric=require('./legacy-chart-metric.cjs');
const levels=[[9,32,9],[55,78,55],[110,133,110],[172,195,172],[223,246,223]];
const colors=[[13,191,64],[59,159,52],[115,119,39],[163,85,27],[219,46,13]];
const choices={green:[.05,.75,.25,1],orange:[.86,.18,.05,1],original:[.44901964,.46862748,.15294118,1]};
const width=640,height=360,frames=Array.from({length:12},(_,j)=>12+j);
const round=x=>+x.toFixed(6);
const norm=rgb=>rgb.map(v=>v/255);
const specs={
 similar:{mapSimilar:100,mapLuma:0,mapColor:0,mapEdges:0,softness:88,smooth:85,organic:0,flow:0,wriggle:0,rgb:0,blur:0,lensCA:0,bloom:0,edgeGlow:0,
  curve:[[0,0],[.32,.07],[.68,.93],[1,1]],shakeOn:0},
 bright:{reflection:0,keepMotion:0,inLight:65,outLight:0,levelsLow:20,levelsHigh:80,lightColor:[1,.98,.96,1],mapLuma:84,lumaBright:1,
  mapSimilar:16,mapColor:0,softness:24,smooth:36,organic:0,edgeGlow:20,edgeWidth:7,flow:0,wriggle:0,rgb:0,blur:0,lensCA:0,bloom:12,
  mapSubject:40,curve:[[0,0],[.32,.07],[.68,.93],[1,1]],shakeOn:0},
 dark:{mapLuma:70,lumaBright:0,mapSimilar:30,mapColor:0,softness:32,smooth:28,organic:40,flow:10,wriggle:14,rgb:10,blur:28,
  bloom:0,mapSubject:40,curve:[[0,0],[.15,.35],[.5,.8],[1,1]],shakeOn:0},
 color:{mapLuma:0,mapEdges:0,mapSimilar:0,mapSubject:0,mapColor:100,bloom:0,edgeGlow:0,flow:0,wriggle:0,rgb:0,
  blur:0,lensCA:0,smooth:0,organic:0,softness:16,levelsLow:0,levelsHigh:100,bridgeColor:choices.green,colorRange:14,shakeOn:0}
};
const names={similar:'相似先融',bright:'亮部先行',dark:'暗部先行',color:'颜色先行'};
function chart(name,mirror,colour){
 const palette=(colour?colors:levels).slice();if(mirror)palette.reverse();
 const fixed=colour?[31,61,232]:[153,102,153];
 return {name,mirror,colour,a:[['incoming',0,0,width,height,norm(fixed)]],b:palette.map((rgb,i)=>['b'+i,i*128,0,128,height,norm(rgb)])};
}
function options(group){
 A.ok(['bands','bands-pilot'].includes(group));
 const list=[chart('levels',false,false),chart('palette',false,true)];
 if(group==='bands')list.push(chart('reverse',true,false),chart('mirror',true,true));
 return {group,charts:list,frames,range:[14,86],source:{levels:'ae178 / ae179',color:'ae180 / ae181',similar:'ae176 / ae177'}};
}
function meanBands(rgba,mirror){
 A.equal(rgba.length,width*height*4);
 const rows=[];
 for(let band=0;band<5;band++){
  const center=(mirror?4-band:band)*128+64,acc=[0,0,0];let area=0;
  for(let y=72;y<288;y+=2)for(let x=center-28;x<center+28;x+=2){
   const off=4*(y*width+x);for(let k=0;k<3;k++)acc[k]+=rgba[off+k];area++;
  }
  rows.push(acc.map(c=>round(c/area)));
 }
 return rows;
}
function projection(src,dst,x){
 const delta=dst.map((v,i)=>v-src[i]),len=delta.reduce((n,v)=>n+v*v,0);
 A.ok(len>1200,'参照色差不足');return round(x.reduce((s,v,i)=>s+(v-src[i])*delta[i],0)/len);
}
function summarize(record){
 const {steps}=record;
 const half=Array.from({length:5},(_,k)=>steps.find(r=>r.progress[k]>=.5)?.frame??null);
 const span=half.some(v=>v===null)?null:Math.max(...half)-Math.min(...half);
 const early=[0,1],late=[3,4];
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const front=steps.filter(s=>s.frame>=14&&s.frame<=22);
 const contrast=round(avg(front.map(s=>avg(early.map(k=>s.progress[k]))-avg(late.map(k=>s.progress[k])))));
 const issues=[];
 if(half.includes(null))issues.push('有分带未跨过一半');
 if(steps.some(f=>f.alpha))issues.push('产生额外透明');
 if(steps.some(f=>f.black>=width*height*.98))issues.push('近全黑画面');
 if(steps.some(f=>(f.frame===12||f.frame===23)&&(f.delta.changed||f.delta.alpha)))issues.push('应当中性的首尾与原片不符');
 const sign=record.name==='bright'||record.name==='orange14'?-1:record.name==='dark'||record.name==='green14'?1:0;
 if(sign&&sign*contrast<.025)issues.push('先后顺序不明显或反向');
 if(sign&&(span===null||span===0))issues.push('五带同时跨过一半');
 return {half,span,contrast,issues};
}
function paired(a,b){
 A.equal(a.length,b.length);
 const diffs=a.map((r,i)=>{A.equal(r.frame,b[i].frame);return {frame:r.frame,...metric.compare(r.data,b[i].data)};});
 return {changed:diffs.filter(d=>d.changed).length,peak:Math.max(...diffs.map(d=>d.changed)),mae:round(Math.max(...diffs.map(d=>d.mae))),diffs};
}
// The comparison checks the real guide, including its native selector and
// inversion switch. Only this private chart's generated map may be rendered.
function mapRead(x,m,project){
 function ok(v,msg){if(!v)throw Error(msg);}
 ok(x.target&&x.target.type==='color'&&m&&m.assets&&m.assets.map&&m.uid===x.target.uid,'not an identified generated colour map');
 var map=project.itemByID(m.assets.map),c=project.itemByID(x.ids.shot),i,j,k,key=null,invert=null,layer=null,group,f;
 ok(map&&map instanceof CompItem&&map.id===m.assets.map&&map!==c&&c&&m.aId===x.ids.left&&m.bId===x.ids.right,'map owner mismatch');
 ok(m.assets.stamp===m.uid&&map.parentFolder&&map.parentFolder.id===m.assets.folder,'map or folder no longer owned');
 for(i=1;i<=map.numLayers;i++){
  group=map.layer(i).property('ADBE Effect Parade');if(!group)continue;
  for(j=1;j<=group.numProperties;j++){
   f=group.property(j);
   if(f.matchName==='ADBE Linear Color Key2'){
    ok(!key,'duplicate native key');key=f;layer=map.layer(i);
   }
  }
 }
 ok(key&&layer,'missing colour selector');
 group=layer.property('ADBE Effect Parade');
 for(k=1;k<=group.numProperties;k++){
  f=group.property(k);if(f.matchName==='ADBE Invert'){ok(!invert,'duplicate invert');invert=f;}
 }
 ok(invert&&key.enabled&&layer.enabled,'missing native invert state');
 var file=new File(x.output),dir=new Folder(x.proof);
 ok(file.parent.fsName===dir.fsName&&dir.exists&&!file.exists&&/^[a-z0-9_-]+\.png$/.test(file.name),'unsafe map destination');
 var flag=!!invert.enabled,v=key.property('ADBE Linear Color Key2-0007'),prev=v.value;
 ok(!v.numKeys&&(!v.canSetExpression||!v.expression)&&m.keyColorVersion===1&&!flag&&prev===1,'unmanaged colour selector state');
 ok(x.variant==='live'||x.variant==='invert'||x.variant==='old','unrecognized polarity test');
 try{
  if(x.variant==='old')v.setValue(2);
  if(x.variant!=='live')invert.enabled=true;
  map.saveFrameToPng(0,file);
 }finally{
  if(!!invert.enabled!==flag)invert.enabled=flag;
  if(v.value!==prev)v.setValue(prev);
 }
 ok(!!invert.enabled===flag&&v.value===prev,'colour selector restoration failed');
 return {id:map.id,layer:layer.id,uid:m.uid,selector:prev,invert:flag,version:m.keyColorVersion,restored:true,
  color:key.property('ADBE Linear Color Key2-0003').value,width:map.width,height:map.height,output:file.fsName,bytes:file.length};
}
function source(x){
 const text=native.source(x);if(x.op!=='mapRead')return text;
 const at="if(x.op==='frame')result=frame();";A.equal(text.split(at).length,2);
 return text.replace(at,()=>"if(x.op==='mapRead')result=("+mapRead.toString()+")(x,m,p);else "+at);
}

// A complex pair may require the actual continuous picture window even in
// ordinary mode. The two small references do not replace that window.
function sourcePlan(prep,set,trial){
 const j=prep.job,raw=j.rawSequence===true,r=j.reference;
 A.match(j.id,/^Dove_[a-z0-9]+$/i);
 A.equal(path.basename(trial),'chart.aep');
 const folder=path.join(path.dirname(path.resolve(trial)),'chart 德芙画面',j.id);
 A.equal(path.resolve(j.dir).toLowerCase(),folder.toLowerCase(),'wrong chart capture folder');
 A.equal(prep.wantsDepth,false);A.equal(j.directLight,false);A.equal(j.stills,!raw);
 A.equal(j.picture,raw?'sequence':'stills');A.equal(j.rawSequence,raw);
 A.equal(j.mode,'full');A.equal(j.rawAlpha,'black-v1');A.equal(j.sortMap,false);
 A.equal(j.referenceFactor,1);A.equal(j.fps,30);A.equal(j.gain,1);A.equal(j.hidden,0);
 A.deepEqual(j.size,[640,360]);A.deepEqual(j.small,[640,360]);
 A.equal(r.scope,'full');A.equal(r.bpc,8);A.equal(r.par,1);A.deepEqual(r.hidden,[]);
 A.equal(r.a,set.left);A.equal(r.b,set.right);A.equal(prep.aId,r.a);A.equal(prep.bId,r.b);
 A.ok(set.left>0&&set.right>0&&set.left!==set.right);
 A.deepEqual([j.first,j.last],raw?[12,23]:[17,18]);
 A.deepEqual(j.stillFrames,raw?[17,18]:null);
 A.equal(prep.frames,12);A.equal(prep.fps,30);A.ok(Math.abs(prep.dt-1/30)<1e-8);
 A.ok(Math.abs(prep.cut-.6)<1e-8&&Math.abs(prep.window[0]-.4)<1e-8&&Math.abs(prep.window[1]-23/30)<1e-8);
 const selected=raw?frames.slice():[17,18];
 return {id:j.id,site:set.shot,kind:set.kind,folder,mode:raw?'sequence':'stills',a:r.a,b:r.b,references:[17,18],selected};
}
function decodeInput(bytes){
 A.ok(Buffer.isBuffer(bytes)&&bytes.length>48&&bytes.length<8*1024*1024);
 A.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
 A.equal(bytes.toString('hex',bytes.length-12),'0000000049454e44ae426082');
 const {crc32}=require('node:zlib');
 let offset=8,end=false;
 while(offset<bytes.length){
  A.ok(offset+12<=bytes.length);const n=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8);
  A.ok(offset+12+n<=bytes.length&&!end);
  if(offset===8){
   A.equal(type,'IHDR');A.equal(n,13);A.equal(bytes.readUInt32BE(16),640);A.equal(bytes.readUInt32BE(20),360);
   A.equal(bytes[24],8);A.ok(bytes[25]===2||bytes[25]===6);
  }else A.notEqual(type,'IHDR');
  A.equal(crc32(bytes.subarray(offset+4,offset+8+n)),bytes.readUInt32BE(offset+8+n),'PNG CRC '+type);
  end=type==='IEND';offset+=12+n;
 }
 A.ok(end);
 const pic=require('../Dove/js/png.js').decode(bytes);
 A.equal(pic.width,640);A.equal(pic.height,360);A.equal(pic.depth,8);A.ok(pic.channels===3||pic.channels===4);
 const data=Buffer.alloc(640*360*4,255);
 for(let i=0,k=0;i<640*360;i++,k+=4){
  const u=i*pic.channels;data[k]=pic.data[u];data[k+1]=pic.data[u+1];data[k+2]=pic.data[u+2];
  if(pic.channels===4&&pic.data[u+3]!==255)throw Error('unexpected transparent source pixel '+i);
 }
 return {size:bytes.length,sha:sha(bytes),rgba:sha(data)};
}
function verifyEvidence(plan,control,evidence){
 A.deepEqual(evidence.plan,plan);A.equal(evidence.inputs.length,plan.selected.length);
 for(let i=0;i<plan.selected.length;i++){
  const n=plan.selected[i],e=evidence.inputs[i],side=n<18?17:18,raw=control[side].meta;
  const bytes=Buffer.from(e.payload,'base64');A.equal(bytes.toString('base64'),e.payload);
  const check=decodeInput(bytes);A.equal(check.rgba,raw.rgba,'captured frame differs from control F'+n);
  A.deepEqual(e,{frame:n,source:n<18?plan.a:plan.b,reference:side,referenceSha:raw.sha,
   file:'f_'+String(n).padStart(6,'0')+'.png',...check,payload:e.payload});
 }
}
async function inspectCapture(plan,control,delay){
 const base=path.dirname(path.dirname(plan.folder));
 const folder=child(base,'chart 德芙画面/'+plan.id);
 A.equal(folder,plan.folder);A.ok(!fs.lstatSync(base).isSymbolicLink());
 const names=plan.selected.map(n=>'f_'+String(n).padStart(6,'0')+'.png');
 const list=()=>fs.readdirSync(folder).filter(v=>/^f_.*\.png$/i.test(v)).sort();
 A.deepEqual(list(),names,'unexpected frame list');
 const status=f=>{
  const a=fs.lstatSync(f);
  A.ok(a.isFile()&&a.nlink===1&&!a.isSymbolicLink()&&a.size>48&&a.size<8*1024*1024,'unsafe captured image');
  return [a.dev,a.ino,a.size,a.ctimeMs,a.mtimeMs];
 };
 const paths=names.map(v=>child(folder,v)),identities=paths.map(status);
 A.equal(new Set(identities.map(a=>a.slice(0,2).join('/'))).size,names.length,'same file used twice');
 await delay(60);A.deepEqual(list(),names);
 const inputs=paths.map((f,i)=>{
  const n=plan.selected[i],side=n<18?17:18;
  A.deepEqual(status(f),identities[i],'unstable image');
  const bytes=fs.readFileSync(f);A.equal(bytes.length,identities[i][2]);
  const check=decodeInput(bytes);A.deepEqual(status(f),identities[i],'image changed during read');
  A.equal(check.rgba,control[side].meta.rgba,'raw picture does not match F'+side+' for F'+n);
  return {frame:n,source:n<18?plan.a:plan.b,reference:side,referenceSha:control[side].meta.sha,
   file:names[i],...check,payload:bytes.toString('base64')};
 });
 A.deepEqual(list(),names);A.deepEqual(paths.map(status),identities);
 return {plan,inputs};
}
async function waitShot(prep){
 const j=prep.job;
 try{
  const raw=j.picture==='sequence'&&j.rawSequence===true&&j.stills===false;
  const still=j.stills===true&&!j.rawSequence&&(!j.picture||j.picture==='stills');
  if(j.directLight||prep.wantsDepth||prep.gradientAnalysis||(!still&&!raw))throw Error('expected an ordinary chart reference or raw sequence');
  if(raw&&(j.first!==12||j.last!==23||!Array.isArray(j.stillFrames)||j.stillFrames.length!==2||
     j.stillFrames[0]!==17||j.stillFrames[1]!==18))throw Error('unverified reference window');
  const written=await window.DoveGenerate.waitFrames(j,{stallMs:30000,firstMs:60000});
  // Ordinary live maps consume the original panel's two reduced references.
  // Use the same local Rust worker entry as framesThenBuild, with no model.
  const vision=window.cep_node.require(window.DoveTransport.root()+'/js/vision-client.cjs');
  await vision.prepare(j);
  const shot=await window.DoveRust.plan(prep);
  return {ok:true,data:{written,shot,stills:still,rawSequence:raw}};
 }catch(e){return {ok:false,error:String(e.message||e)};}
}
async function run(api){
 const {plan,env,report,command,invoke,check,record,frame,flag,stable,waitShot:prepareClock}=api;
 const comparisons=[],mirrors={};report.comparisons=comparisons;report.references=[];
 const checkPair=(name,a,b)=>{
  const q=paired(a,b);comparisons.push({name,...q});
  if(q.changed===0)flag(name,'两档逐帧相同');
  return q;
 };
 for(const set of report.sets){
  if(env.kind!==set.kind){
   const ack=await invoke('activate',{next:set});A.equal(ack.epoch,env.epoch);A.equal(ack.id,set.shot);
   env.ids=set;env.kind=set.kind;await stable();await check();
  }
  const def=plan.charts.find(q=>q.name===set.kind),control={};
  for(const n of [11,17,18,24]){
   const q=await frame(set.kind+'-raw-f'+n,n);control[n]=q;
   A.equal(q.meta.alpha,0);report.references.push(q.meta);
  }
  A.equal(control[11].meta.rgba,control[17].meta.rgba);A.equal(control[18].meta.rgba,control[24].meta.rgba);
  const left=meanBands(control[17].data,def.mirror),right=meanBands(control[18].data,def.mirror);
  const expectedA=def.colour?[31,61,232]:[153,102,153],expectedB=def.colour?colors:levels;
  for(let i=0;i<5;i++)for(let j=0;j<3;j++){
   A.ok(Math.abs(left[i][j]-expectedA[j])<=2,'参照 A 色值不符');
   A.ok(Math.abs(right[i][j]-expectedB[i][j])<=2,'参照 B 色值不符');
  }
  const types=def.colour?['color']:['similar','bright','dark'];
  for(const type of types){
   const preset={id:type,name:names[type]},params={...specs[type],peak:50,master:100,durationFrames:12};
   const prepare={params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,picture:'stills',directLight:false,
    expect:{projectKey:env.epoch,time:18/30}};
   const r=await command('prepare',prepare);A.equal(r.done,false);
   const prep=r.data;A.ok(prep.job?.id);let result;
   try{
    A.equal(prep.aId,set.left);A.equal(prep.bId,set.right);A.equal(Math.round(prep.cut*30),18);
    const plan=sourcePlan(prep,set,env.trial),job=await prepareClock(prep,waitShot);
    A.equal(job.stills,plan.mode==='stills');A.equal(job.rawSequence,plan.mode==='sequence');
    A.equal(job.written,prep.job.last-prep.job.first+1);A.ok(job.shot&&job.shot.job===prep.job.id);
    A.equal(job.shot.a,set.left);A.equal(job.shot.b,set.right);A.deepEqual(job.shot.window,prep.window);
    const inputs=await inspectCapture(plan,control,api.delay);
    record(set.kind+'-'+type+'-inputs',inputs);
    result=await command('build',{job:prep.job.id,params,preset,rustShot:job.shot,depth:false});
   }catch(e){
    if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(e.message+'。取消回执 '+cancel.message);}
    throw e;
   }
   A.ok(result.instanceUid&&result.targetId);env.target={mode:'bridge',id:result.targetId,uid:result.instanceUid,type};
   function verify(r){
    A.equal(r.instanceUid,env.target.uid);A.equal(r.targetId,env.target.id);A.equal(r.mode,'bridge');
    A.equal(r.preset,type);A.equal(r.state,'ready');A.equal(r.engine,'live');A.ok(r.active&&r.sig);
    A.equal(Math.round(r.cut*30),18);A.deepEqual(r.window.map(v=>Math.round(v*30)),[12,23]);return r;
   }
   let state=verify(await command('read',{targetId:env.target.id}));await check();
   const read=async()=>{state=verify(await command('read',{targetId:env.target.id}));};
   async function shot(name,patch={}){
    if(Object.keys(patch).length){
     const ack=verify(await command('update',{targetId:env.target.id,expectSig:state.sig,params:patch}));
     await read();
     for(const [k,v] of Object.entries(patch)){
      for(const r of [ack,state])A.ok([].concat(v).every((n,i)=>Math.abs([].concat(r.params[k])[i]-n)<.0001),'参数回读不符 '+k);
     }
    }
    const key=set.kind+'-'+name,item={set:set.kind,type,name,target:env.target,profile:state.params,steps:[],maps:[],similarity:state.similarityMode||null};
    const images=[];
    if(type==='color'){
     for(const variant of name==='green14'?['live','invert','old','live']:['live']){
      const output=child(api.loc.proof,key+'-map-'+item.maps.length+'-'+variant+'.png');
      const ack=await invoke('mapRead',{variant,output});A.equal(ack.uid,env.target.uid);A.ok(ack.restored);
      A.equal(ack.width,width);A.equal(ack.height,height);A.equal(path.resolve(ack.output).toLowerCase(),path.resolve(output).toLowerCase());
      const q=await metric.completed(output);report.frames++;
      const values=meanBands(q.data,def.mirror).map(ch=>round(ch[1]));
      item.maps.push({...q.meta,...ack,bytesAtReply:ack.bytes,bytes:q.meta.bytes,variant,values});
     }
     if(item.maps.length===4){
      const [fresh,inverted,old,restored]=item.maps;
      A.equal(fresh.rgba,restored.rgba,'反相诊断后未恢复引导图');
      if(Math.max(...fresh.values)-Math.min(...fresh.values)<32)flag(key,'新选色引导的色带差异不足');
      if(fresh.values[4]-fresh.values[0]<120)flag(key,'选绿色时绿色未明显先于橙色');
      if(fresh.values.some((x,i)=>Math.abs(255-x-inverted.values[i])>3))flag(key,'反相不互补');
      item.oldFlat=old.values.every(x=>x<1);
      if(!item.oldFlat)flag(key,'旧选色对照没有复现全黑引导');
      await read();
     }
     if(name==='orange14'&&item.maps[0].values[0]-item.maps[0].values[4]<120)flag(key,'选橙色时橙色未明显先于绿色');
    }
    for(const j of frames){
     const q=await frame(key+'-f'+j,j),src=control[j<18?17:18],bands=meanBands(q.data,def.mirror);
     const progress=bands.map((v,i)=>projection(left[i],right[i],v));
     item.steps.push({...q.meta,raw:src.meta.sha,bands,progress,delta:metric.compare(src.data,q.data)});
     images.push({frame:j,data:q.data});
    }
    Object.assign(item,summarize(item));
    for(const reason of item.issues)flag(key,reason);
    if(!def.mirror)mirrors[name]=item.half;
    else if(mirrors[name]&&item.half.some((v,i)=>Math.abs(v-mirrors[name][i])>1))flag(key,'镜像后按颜色重排跨越帧偏差超过一帧');
    record(key,item);report.items.push(item);
    console.log('bands',key,item.half.join('/'),item.contrast,'issues',item.issues.length);return images;
   }
   if(type==='similar'){
    const a=await shot('similar14',{mapSimilar:14}),b=await shot('similar86',{mapSimilar:86});
    checkPair(set.kind+'-14-86',a,b);
   }else if(type==='color'){
    for(const name of Object.keys(choices)){
     const a=await shot(name+'14',{bridgeColor:choices[name],colorRange:14});
     const b=await shot(name+'86',{colorRange:86});checkPair(set.kind+'-'+name,a,b);
    }
   }else await shot(type);
   await read();
   const removed=await command('remove',{targetId:env.target.id,expectSig:state.sig});A.ok(removed.removed);
   env.target=null;await check();
   const post=await frame(set.kind+'-'+type+'-removed',18);A.equal(post.meta.rgba,control[18].meta.rgba,'移除后未恢复原片');
   report.references.push(post.meta);
  }
 }
 record('pairs',comparisons);
}
module.exports={options,source,run,meanBands,projection,summarize,paired,waitShot,mapRead,choices,specs,names,
 sourcePlan,decodeInput,inspectCapture,verifyEvidence};

