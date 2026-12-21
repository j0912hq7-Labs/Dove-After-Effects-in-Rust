'use strict';
// Operator-only real AE fixture. All raster operations run in the existing
// legacy-chart disposable transaction and use its journal / hold checks.
const {A,path,child,fs}=require('./legacy-plan.cjs');
const native=require('./legacy-chart-host.cjs'),metric=require('./legacy-chart-metric.cjs');
const bands=require('./legacy-chart-bands.cjs');
const preset={id:'gradientwipe',name:'渐变擦除'};
const groupNames=['gradient-pilot','gradient','gradient-analysis'];
const levels=[0,1,5,15,25,50,75,99,100];
const neutral={gwSmooth:0,gwOrganic:0,gwLow:0,gwHigh:100,gwInvert:0,wipeAngle:0,softness:0};
const zero={gwSimilar:0,gwLuma:0,gwColor:0,gwEdges:0,gwSlices:0};
function options(group){
 A.ok(groupNames.includes(group));
 const pilot=group==='gradient-pilot',analysis=group==='gradient-analysis';
 const charts=bands.options('bands').charts.filter(v=>v.name==='levels'||(!pilot&&!analysis&&v.name==='palette'));
 return {group,charts,pilot,analysis,levels,preset,frames:[11,12,15,17,18,20,23,24]};
}
function variants(kind,plan){
 if(plan.analysis)return [
  ['depth',{...neutral,gwMode:5,gwNear:1}],['far',{gwNear:0}],['subject',{gwMode:6,gwFirst:1}],['back',{gwFirst:0}],
  ['all',{gwMode:0,gwSimilar:12,gwLuma:11,gwColor:9,gwEdges:8,gwDepth:24,gwSubject:22,gwSlices:14}],
  ['no-depth',{gwDepth:0}],['no-mask',{gwDepth:24,gwSubject:0}],['no-ai',{gwDepth:0,gwSubject:0}]
 ];
 if(kind==='palette')return [
  ['green14',{...neutral,gwMode:4,gwTint:bands.choices.green,gwRange:14}],
  ['green86',{gwRange:86}],['orange86',{gwTint:bands.choices.orange}],['orange14',{gwRange:14}],
  ['orange-invert',{gwInvert:1}],['split14',{gwMode:0,...zero,gwInvert:0,gwColor:14,gwLuma:86}],
  ['split86',{gwLuma:14,gwColor:86}],['soft',{softness:86}],['shaped',{gwLow:22,gwHigh:68}]
 ];
 const list=[
  ['classic',{}],['right',{...neutral,gwMode:1}],['reverse',{gwInvert:1}],
  ['down',{gwInvert:0,wipeAngle:90}],['bright',{gwMode:2,gwBright:1}],['dark',{gwBright:0}],
  ['mix',{gwMode:0,gwBright:1,gwSimilar:55,gwLuma:35,gwEdges:30,gwSlices:22,gwColor:15,gwCount:7}]
 ];
 if(!plan.pilot)list.push(
  ['allzero',{...zero,wipeAngle:0}],['sim',{gwSimilar:100}],['edge',{gwMode:3}],
  ['two',{gwMode:7,gwCount:2}],['thirtytwo',{gwCount:32}],['slant',{wipeAngle:-57.3}],
  ['cells',{gwMode:8}],['weather',{gwMode:9}],['gust',{gwOrganic:80}],
  ['smoothed',{gwMode:1,gwSmooth:85,wipeAngle:0}],['linear',{...neutral}],
  ['feather',{softness:86}],['classic-luma',{gwMode:-1,softness:12,guideMode:1}],
  ['classic-contour',{guideMode:2}],['classic-back',{guideMode:0}]
 );
 return list;
}
function panelPatch(target,fields){
 if(!window.DoveHeritage||!window.DoveHeritage.guidePatch)throw Error('missing gradient controls');
 const req={...fields};
 window.DoveHeritage.guidePatch(target,req);
 return req;
}
async function waitShot(prep){
 try{
  const j=prep.job;
  if (j.directLight||(!j.stills&&j.picture!=='sequence'))throw Error('expected a pair of real references');
  const written=await window.DoveGenerate.waitFrames(j,{stallMs:30000,firstMs:60000});
  const root=window.DoveTransport.root(),v=window.cep_node.require(root+'/js/vision-client.cjs');
  await v.prepare(j);
  let data;
  if(prep.gradientAnalysis) {
   if(j.rawSequence||j.picture!=='sequence'||!j.stillFrames)throw Error('analysis job was not scheduled');
   const state=window.DoveStudioState(),session=window.DoveTransport.session(),engine=window.DoveRust.details();
    if(!session||!state.projectKey||state.projectKey!==prep.gradientEpoch||state.compId!==prep.gradientComp||!engine.content)throw Error('analysis requires the active owned shot');
    const visionScope=[state.projectKey,state.compId,j.reference||[j.mode,prep.aId||null,prep.bId],j.stillFrames,prep.dt,prep.window,prep.cut];
    const sessionKey=JSON.stringify([session,visionScope,engine.content]);
    const r=await v.runVerified({root,jobId:j.id,sortMap:j.sortMap===true,dir:j.dir,first:j.first,last:j.last,cutFrame:j.stillFrames[1],
    fps:j.fps,size:j.size,gain:j.gain,rawAlpha:j.rawAlpha,version:'3.4.0',sessionKey});
   if(!r.verifiedManifest||!r.input||!r.input.length)throw Error('analysis verification missing');
   data={dir:r.dir,manifest:r.manifest,kinds:r.kinds,frames:r.frames,sizes:r.sizes,sha:r.sha,verifiedManifest:r.verifiedManifest,
    reused:r.reused===true,content:r.content||'',inputSha:r.inputSha||'',inputs:r.input.length};
  }else if(j.picture==='sequence'&&!j.rawSequence)throw Error('unexpected analysis request');
  const shot=await window.DoveRust.plan(prep);
  return {ok:true,data:{written,shot,analysis:data||null}};
 }catch(e){return {ok:false,error:String(e.message||e)};}
}
// Executed only after chartHost verifies path, project epoch, tag and all
// source identities. No active layer is ever looked up by its display name.
function probe(x,m,p){
 function ok(v,msg){if(!v)throw Error(msg);}
 var ad=m&&m.adapter,w=ad&&ad.writer,a=ad&&ad.assets,expect=x.expected,i,j,l,d,f,s,r,map,art;
 ok(x.target&&x.target.mode==='bridge'&&x.target.type==='gradientwipe'&&ad&&ad.type==='gradientwipe'&&ad.gradientVersion===1,'wrong gradient target');
 ok(w&&a&&expect&&ad.params.gwMode===expect.mode&&ad.params.gwInvert===expect.invert,'wrong gradient settings');
 function owned(id){
  var found=false;
  for(var h=0;h<a.owned.length;h++)if(a.owned[h]===id)found=true;
  var c=p.itemByID(id);
  ok(found&&c&&c instanceof CompItem&&c.width===640&&c.height===360&&c.id===id,'unknown gradient resource');
  return c;
 }
 map=owned(w.guideId);art=owned(w.artisticId);
 if(expect.guide)ok(expect.guide===map.id,'guide id changed');
 var count=0;
 for(i=1;i<=art.numLayers;i++){
  l=art.layer(i);d=l.property('ADBE Effect Parade');
  for(j=1;d&&j<=d.numProperties;j++){
   f=d.property(j);if(f.matchName!=='ADBE Gradient Wipe')continue;
   var ref=art.layer(f.property('ADBE Gradient Wipe-0003').value);
   ok(ref&&!ref.enabled&&ref.source&&ref.source.id===map.id,'guide is not the owned precomposition');
   s=f.property('ADBE Gradient Wipe-0002');
   var inv=Number(f.property('ADBE Gradient Wipe-0005').value);
   ok(inv===expect.invert&&f.enabled,'the native inversion flag differs');
   var prop=f.property('ADBE Gradient Wipe-0001');
   ok(prop.expressionEnabled&&!prop.expressionError,'broken native wipe');
   r={uid:m.uid,guide:map.id,art:art.id,mask:w.gradientMask,mode:ad.params.gwMode,invert:inv,
    soft:s.value,softMax:s.hasMax?s.maxValue:null,depth:ad.gradientDepth||null,subject:ad.gradientMask||null,
   plan:ad.gradientPlan||null,graph:w.gradientGraph,completionMax:prop.hasMax?prop.maxValue:null,
   knots:[prop.valueAtTime(12/30,false),prop.valueAtTime(18/30,false),prop.valueAtTime(23/30,false)]};
   count++;
  }
 }
 ok(count===1,'expected a single shared matte');
 if(x.op==='guideRead'){
  var file=new File(x.output),parent=new Folder(x.proof);
  ok(parent.exists&&file.parent.fsName===parent.fsName&&!file.exists&&/^[a-z0-9_-]+\.png$/.test(file.name),'bad or occupied probe path');
  map.saveFrameToPng(18/30,file);
  r.output=file.fsName;r.bytes=file.length;
 }
 return r;
}
function source(x){
 const body=native.source(x),branch="if(x.op==='frame')result=frame();";
 if(!['guideRead','reopen','undo','redo'].includes(x.op))return body;
 A.equal(x.target?.mode,'bridge');A.equal(x.target?.type,'gradientwipe');A.ok(x.expected);
 const wrap='('+probe.toString()+')(x,m,p)';
 const replace=(s,a,b)=>{A.equal(s.split(a).length,2);return s.replace(a,()=>b);};
 if(x.op==='guideRead')return replace(body,branch,"if(x.op==='guideRead'){sourceGuard();result="+wrap+';}else '+branch);
 const gate=x.op==='reopen'?"ok(x.target&&x.target.mode==='fx','only re-open an identified overlay');":
    "ok(x.target&&x.target.mode==='fx'&&x.expected,'refuse unguarded undo');";
 return replace(body,gate,'sourceGuard();'+wrap+';');
}
function expectations(p,guide){
 return {mode:p.gwMode,invert:p.gwInvert,guide:guide||null};
}
function guideValues(image){
 const values=Array.from({length:5},()=>[0,0]);let x0=0,x1=0,y0=0,y1=0,lo=255,hi=0,sat=0,edge=0,mid=0,ne=0,nm=0;
 for(let y=0,k=0;y<360;y++)for(let x=0;x<640;x++,k+=4){
  const v=image[k];lo=Math.min(lo,v);hi=Math.max(hi,v);
  const b=values[Math.floor(x/128)];b[0]+=v;b[1]++;
  if(x<128)x0+=v;if(x>=512)x1+=v;if(y<72)y0+=v;if(y>=288)y1+=v;
  if(Math.abs(image[k+1]-v)>2||Math.abs(image[k+2]-v)>2)sat++;
  if(x>=126&&x<=513&&(x+2)%128<4){edge+=v;ne++;}
  if(x%128>=46&&x%128<=82){mid+=v;nm++;}
 }
 const round=x=>+x.toFixed(4),den=128*360;
 return {lo,hi,sat,axis:[round((x0-x1)/den),round((y0-y1)/den)],
  bands:values.map(([s,n])=>round(s/n)),edgeGain:round(edge/ne-mid/nm)};
}
function readBack(v,s){
 const n=[].concat(v),m=[].concat(s);return n.length===m.length&&n.every((x,i)=>Math.abs(x-m[i])<.0001);
}
function audit(item){
 const issues=[],a=item.guide.values,r=item.native,p=item.fields;
 if(item.guide.alpha)issues.push('引导图有透明孔');
 if(a.sat)issues.push('引导图未转灰度');
 if(a.hi-a.lo<5)issues.push('引导图接近常量');
 if(item.steps.some(x=>x.alpha))issues.push('原本不透明的画面出现透明像素');
 if(item.steps.some(x=>(x.frame<=12||x.frame>=23)&&x.delta.worst>1))issues.push('窗外或端点与原图不符');
 // 5.1 expressions use percent, but AE 27 property values are unit scalars.
 // Missing completionMax is an archived v1 receipt: preserve its historical
 // verdict exactly. A host without declared limits uses the known AE scalar.
 const full=Object.hasOwn(r,'completionMax')?(r.completionMax??1):100;
 if(![1,100].includes(full)||!r.knots.every(Number.isFinite)||Math.abs(r.knots[0]/full-1)>.0001||
  Math.abs(r.knots[2]/full)>.0001||r.knots[1]<=0||r.knots[1]>=full)issues.push('原生擦除表达式端点或中点错误');
 const unit=r.softMax>=100&&r.mode!==-1?1:100;
 if(Math.abs(r.soft*unit-p.softness)>.002)issues.push('羽化比例错误');
 if(item.name==='edge'&&a.edgeGain<4)issues.push('边缘优先未覆盖分界');
 if(item.name==='right'&&(a.axis[0]<170||Math.abs(a.axis[1])>3))issues.push('水平引导轴向错误');
 if(item.name==='down'&&(a.axis[1]<170||Math.abs(a.axis[0])>3))issues.push('竖直引导轴向错误');
 if(item.name==='bright'&&a.bands[4]<a.bands[0]+140)issues.push('亮部优先极性错误');
 if(item.name==='dark'&&a.bands[0]<a.bands[4]+140)issues.push('暗部优先极性错误');
 if(/^green/.test(item.name)&&a.bands[0]<=a.bands[4])issues.push('绿色选择未命中');
 if(/^orange/.test(item.name)&&a.bands[4]<=a.bands[0])issues.push('橙色选择未命中');
 return issues;
}
function contrast(items) {
 const out=[];
 for(const [key,a,b,sameMap] of [
  ['横向反相','right','reverse',true],['明暗优先','bright','dark',false],
  ['色彩反相','orange14','orange-invert',true],['选色范围','green14','green86',false],
  ['层数','two','thirtytwo',false],['切片角度','thirtytwo','slant',false],
  ['明暗选色混合','split14','split86',false],['终点平滑','linear','feather',true],
  ['近处与远处','depth','far',false],['前景与背景','subject','back',false],
  ['七路去深度','all','no-depth',false],['七路去主体','all','no-mask',false]
 ]) {
  const l=items.find(v=>v.name===a),r=items.find(v=>v.name===b);if(!l||!r)continue;
  const same=l.guide.rgba===r.guide.rgba,deltas=[];
  for(const u of l.steps) {
   const v=r.steps.find(i=>i.frame===u.frame);if(!v)continue;
   deltas.push({frame:u.frame,changed:u.rgba!==v.rgba});
  }
  const changed=deltas.filter(v=>v.changed).length,issues=[];
  if(same!==sameMap)issues.push(same?'引导图不随通道变化':'反相或羽化改写了引导图');
  if(!changed)issues.push('可见帧逐字节相同');
  if(['right','bright','orange14'].includes(a)){
   const dx=item=>{
    const row=item.steps.find(s=>s.frame===18);
    return row.progress[0]-row.progress[4];
   };
   if((a==='right'?1:-1)*(dx(l)-dx(r))<.25)issues.push('可见画面的优先顺序未按预期反转');
  }
  out.push({key,a,b,sameMap:same,deltas,issues,changed});
 }
 return out;
}
async function run(api){
 const {plan,env,report,command,invoke,check,record,frame,flag,stable}=api;
 report.references=[];report.comparisons=[];
 for(const set of report.sets){
  if(env.kind!==set.kind){
   const ack=await invoke('activate',{next:set});A.equal(ack.epoch,env.epoch);A.equal(ack.id,set.shot);
   env.ids=set;env.kind=set.kind;await stable();await check();
  }
  const prefix=set.kind+'-',raw={};
  for(const n of [11,17,18,24]){
   const q=await frame(prefix+'source-f'+n,n);raw[n]=q;
   A.equal(q.meta.alpha,0);report.references.push(q.meta);
  }
  A.equal(raw[11].meta.rgba,raw[17].meta.rgba);A.equal(raw[18].meta.rgba,raw[24].meta.rgba);
  const left=bands.meanBands(raw[17].data,false),right=bands.meanBands(raw[18].data,false);
  const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12};
  const r=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
  adapter:preset.id,picture:plan.analysis?'sequence':'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
  A.equal(r.done,false);const prep=r.data;A.ok(prep.job?.id);let made;
  try{
   A.equal(prep.aId,set.left);A.equal(prep.bId,set.right);A.equal(Math.round(prep.cut*30),18);
   const job=await api.waitShot({...prep,gradientAnalysis:plan.analysis,gradientEpoch:env.epoch,gradientComp:env.ids.shot},waitShot);
   A.equal(job.written,prep.job.last-prep.job.first+1);A.equal(!!job.analysis,plan.analysis);
   A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,set.left);A.equal(job.shot.b,set.right);A.deepEqual(job.shot.window,prep.window);
   made=await command('build',{job:prep.job.id,params,preset,adapter:preset.id,rustShot:job.shot,depth:false,data:job.analysis||undefined});
  }catch(error){
   if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
   throw error;
  }
  A.ok(made.instanceUid&&made.targetId);env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
  function verify(v) {
   A.equal(v.targetId,env.target.id);A.equal(v.instanceUid,env.target.uid);A.equal(v.mode,'bridge');
   A.equal(v.preset,preset.id);A.equal(v.state,'ready');A.equal(v.engine,'live');A.ok(v.sig&&v.active);
   A.deepEqual(v.window.map(x=>Math.round(x*30)),[12,23]);A.equal(v.adapter.type,preset.id);
   A.equal(Object.hasOwn(v.params,'gwSubject'),plan.analysis);A.equal(Object.hasOwn(v.params,'gwDepth'),plan.analysis);
   return v;
  }
  async function read(){return verify(await command('read',{targetId:env.target.id}));}
  let state=await read();await check();A.equal(state.params.gwMode,-1);
  async function edit(patch){
   if(!Object.keys(patch).length)return;
   const sent=await api.gradientPatch({params:state.params,adapter:{type:preset.id}},patch);
   for(const k of Object.keys(patch))A.deepEqual(sent[k],patch[k]);
   const ack=verify(await command('update',{targetId:env.target.id,expectSig:state.sig,preset,params:sent}));
   state=await read();
   for(const [k,z] of Object.entries(patch)){
    A.ok(readBack(z,state.params[k])&&readBack(z,ack.params[k]),'回读与提交不符 '+k);
   }
  }
  const items=[];
  async function shot(name,patch={},frames=plan.frames){
   await edit(patch);const id=prefix+name;
   const item={id,name,set:set.kind,target:env.target,fields:state.adapter.params,master:state.params.master,steps:[]};
   const output=child(api.loc.proof,id+'-map.png');A.ok(!fs.existsSync(output));
   const nativeRead=await invoke('guideRead',{output,expected:expectations(state.params)});
   A.equal(nativeRead.uid,env.target.uid);A.equal(path.resolve(nativeRead.output).toLowerCase(),path.resolve(output).toLowerCase());
   A.equal(!!nativeRead.plan,state.params.gwMode>=0);A.ok(nativeRead.graph);
   if(nativeRead.plan)A.equal(nativeRead.plan.mask,nativeRead.mask);
   item.native=nativeRead;
   const map=await metric.completed(output);report.frames++;
   item.guide={...map.meta,values:guideValues(map.data)};
   for(const n of frames){
    const q=await frame(id+'-f'+n,n),source=raw[n<18?17:18],p=bands.meanBands(q.data,false);
    item.steps.push({...q.meta,raw:source.meta.sha,progress:p.map((rgb,i)=>bands.projection(left[i],right[i],rgb)),
     delta:metric.compare(source.data,q.data)});
   }
   item.issues=audit(item);
   for(const reason of item.issues)flag(id,reason);
   items.push(item);report.items.push(item);record(id,item);
   return item;
  }
  const midpoint=item=>item.steps.find(v=>v.frame===18).rgba;
  for(const [name,patch] of variants(set.kind,plan)){
   const cur=await shot(name,patch);
   if(name!=='reverse'||set.kind!=='levels'||plan.analysis)continue;
   for(const [op,want] of [['undo',items.find(x=>x.name==='right')],['redo',cur]]){
    await stable();const ack=await invoke(op,{expected:expectations(state.params)});
    A.equal(ack.epoch,env.epoch);A.equal(ack.id,env.ids.shot);await api.delay(320);state=await read();
    A.equal(state.params.gwInvert,want.fields.gwInvert);
    const x=await frame(prefix+op,18);A.equal(x.meta.rgba,midpoint(want));record(prefix+op,x.meta);
   }
  }
  report.comparisons.push(...contrast(items).map(v=>({...v,set:set.kind})));
  for(const v of report.comparisons.filter(v=>v.set===set.kind))for(const reason of v.issues)flag(prefix+v.a+'-'+v.b,reason);
  if(set.kind==='levels'){
   // A default 0/100 span survives even if a native pseudo-property
   // silently resets on file reload. Use two distinct non-default
   // endpoints, then verify the guide, image and update after reopening.
   const guard=await shot('saved-guide',{...neutral,gwLow:19,gwHigh:87,gwMode:7,gwCount:11,wipeAngle:32.8},[18]);
   const old=env.epoch;await stable();
   const doc=await invoke('reopen',{expected:expectations(state.params,guard.native.guide)});
   A.ok(doc.epoch&&doc.epoch!==old);env.epoch=doc.epoch;
   A.equal(path.resolve(doc.file).toLowerCase(),path.resolve(api.loc.trial).toLowerCase());A.equal(doc.id,set.shot);
   await stable();await check();state=await read();
   const back=await shot('reopened',{},[18]);
   A.deepEqual(back.fields,guard.fields);A.equal(back.native.guide,guard.native.guide);
   A.equal(back.guide.rgba,guard.guide.rgba);A.equal(midpoint(back),midpoint(guard));
   // Rebuild once after reload. The conflict guard must be stable across a save.
   await shot('retuned',{gwCount:8,wipeAngle:0},[18]);
   const reference=await frame(prefix+'before-gain',18),images=[];
   for(const master of (plan.pilot||plan.analysis?[0,100]:levels)){
    await edit({master});const pair=[];
    for(const f of [17,18]){
     const q=await frame(prefix+'gain-'+master+'-f'+f,f),ref=raw[f];
     const delta=metric.compare(ref.data,q.data);pair.push({...q.meta,delta});
     if(!master&&delta.changed)flag(prefix+'gain-0-f'+f,'归零未恢复原始画面');
     if(master===100&&f===18&&reference.meta.rgba!==q.meta.rgba)flag(prefix+'gain-100','恢复强度与原画不符');
     if(q.meta.alpha)flag(prefix+'gain-'+master,'不透明画面出现透明像素');
    }
    images.push({master,pair});
   }
   record(prefix+'gain',images);report.gains=images;
  }
  state=await read();
  const removed=await command('remove',{targetId:env.target.id,expectSig:state.sig});A.ok(removed.removed);
  env.target=null;await check();A.equal((await frame(prefix+'removed',18)).meta.rgba,raw[18].meta.rgba);
 }
}
module.exports={options,source,run,panelPatch,waitShot,probe,expectations,guideValues,readBack,audit,contrast,variants};

