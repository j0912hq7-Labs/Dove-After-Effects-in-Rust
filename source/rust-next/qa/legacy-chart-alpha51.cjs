'use strict';
// Read-through differential of actual A/B, artist comp, adapter output,
// live OUT and host composite. Only the dedicated trial can be bypassed.
const {A,path,fs,child}=require('./legacy-plan.cjs');
const base=require('./legacy-chart-finish.cjs'),metric=require('./legacy-chart-metric.cjs');
const {waitShot}=require('./legacy-chart-gradient.cjs');
const variants=['host','source','host-only','uncollapsed','out','out-isolated','out-bottom',
 'adapter','art','input-a','input-b','again'];
const preserve=['host','source','pt-host','pt-sides','pt-adapter','pt-inner','pt-all','pt-clean','again'];
const mixing=['host','source','pt-inner','under','flat','swap','swap-pt','again'];
function options(group){
 if(group==='alpha51-flat'){
  const plan=options('alpha51-levels');
  // Two colours, absolutely uniform opacity. No region off the aperture
  // can enter the window at a higher opacity when the picture is scaled.
  return {...plan,group,cards:['pip','slit','portal'],charts:[{name:'translucent',
   a:[['veil',0,0,640,360,[1,0,0],50]],b:[['veil',0,0,640,360,[0,0,1],50]]}]};
 }
 if(group==='alpha51-levels')return {...base.options('finish-alpha'),group,variants:['host','source','again'],frames:[15,17,18,20],cards:['match','gradientwipe','pip','slit','portal','matchleak']};
 if(group==='alpha51-mix'||group==='alpha51-verify'){
  const plan={...base.options('finish-alpha'),group,variants:mixing,frames:[15,17,18,20],cards:['match','gradientwipe','pip']};
  if(group==='alpha51-verify')plan.variants=['host','source','adapter','again'];
  const chart=plan.charts[0];
  for(const [side,levels,color] of [[chart.a,[50,50,100,50],[1,0,0]],[chart.b,[50,100,50,50],[0,0,1]]]){
   const i=side.findIndex(r=>r[0]==='veil');A.ok(i>0);
   side.splice(i,1,...levels.map((v,x)=>['veil',160*x,140,160,80,color,v]));
  }
  return plan;
 }
 if(group==='alpha51-pt')return {...base.options('finish-alpha'),group,variants:preserve,frames:[15,18,20],cards:['match','gradientwipe','pip']};
 A.ok(['alpha51','alpha51-pilot','alpha51-optics'].includes(group));
 return {...base.options('finish-alpha'),group,variants,frames:group==='alpha51-pilot'?[18]:[15,18,20],
  cards:group==='alpha51-pilot'?['gradientwipe','match']:group==='alpha51-optics'?['gradientwipe']:['gradientwipe','match','pip']};
}
function isolated(x,g,p,target,m,c){
 function ok(v,e){if(!v)throw Error(e);}
 var t=x.target,mode=x.view,key=x.kind,T=g.DoveBridge.tools,ids=x.ids,changes=[],direct=c;
 var out=g.DoveLive.comps(m).out,ad=m.adapter,a=ad&&ad.assets,w=ad&&ad.writer,l,i,j,optic=null,source,fx=null;
 var selections=[],focus=[],sightings=[],answer,fd=1/30,marks=x.frame,primary,secondary;
 ok(t&&t.mode==='bridge'&&target.id===t.id&&m.uid===t.uid&&m.preset===t.type,'wrong trial binding');
 ok(c.id===ids.shot&&key==='translucent'&&p.bitsPerChannel===8&&m.engine==='live'&&m.aId===ids.left&&m.bId===ids.right,'not isolated pair');
 ok(out&&out.id===m.assets.output&&target.source.id===out.id&&out.width===640&&out.height===360,'unconfirmed live OUT');
 if(x.verify){
  ok(m.coverageMix===1&&m.coverageFlags&&m.coverageFlags.length===3,'missing coverage recipe');
  ok(!ad||ad.coverageMix===1,'missing writer coverage recipe');
  g.DoveLive.inspectSplit(m,{out:out});
  ok(mode==='source'||mode==='host'||mode==='adapter'||mode==='again','cannot introduce a second reserve');
 }
 ok(marks===15||marks===17||marks===18||marks===20,'unexpected sample time');
 ok('|host|source|under|flat|swap|swap-pt|pt-host|pt-sides|pt-adapter|pt-inner|pt-all|pt-clean|host-only|uncollapsed|out|out-isolated|out-bottom|adapter|art|input-a|input-b|again|'.indexOf('|'+mode+'|')>=0,'unexpected bypass');
 primary=T.findLayer(c,ids.left);secondary=T.findLayer(c,ids.right);
 ok(primary&&secondary&&c.numLayers===3,'other trial layers present');
 function alter(l,k,v){
  var old=l[k];if(old===v)return;
  changes.push(function(){l[k]=old;ok(l[k]===old,'unable to restore temporary state');});
  l[k]=v;
 }
 function owned(id){
  var comp=p.itemByID(id);
  ok(comp&&comp.id===id&&comp instanceof CompItem&&comp.width===640&&comp.height===360,'unknown intermediate');
  return comp;
 }
 function describe(comp){
  var k,rr,z,f,arr=[];
  for(k=1;k<=comp.numLayers;k++){
   z=comp.layer(k);
   rr={id:z.id,index:k,name:z.name,source:z.source?z.source.id:0,enabled:z.enabled,opacity:null,track:null,blend:String(z.blendingMode),
    adjustment:!!z.adjustmentLayer,guide:!!z.guideLayer,collapsed:!!z.collapseTransformation,pt:!!z.preserveTransparency};
   try{rr.opacity=T.opacity(z).valueAtTime(marks*fd,false);}catch(ignored){}
   try{rr.track=z.hasTrackMatte?z.trackMatteLayer.id:null;}catch(matte){}
   arr.push(rr);
  }
  return {id:comp.id,layers:arr};
 }
 if(ad){
  ok(ad.type==='gradientwipe'&&t.type==='gradientwipe','unexpected adapter');
  fx=owned(a.fx);
  for(i=1;i<=out.numLayers;i++){
   l=out.layer(i);
   if(l.source&&l.source.id===fx.id){ok(!optic,'multiple adapter outputs');optic=l;}
  }
  ok(optic&&optic.enabled,'missing adapter output');
  if(mode==='adapter')direct=fx;
  if(mode==='input-a'||mode==='input-b')direct=owned(mode==='input-a'?a.a:a.b);
  if(mode==='art'){
   var found=false;
   for(j=0;j<a.owned.length;j++)if(a.owned[j]===w.artisticId)found=true;
   ok(found,'missing artistic comp');
   direct=owned(w.artisticId);
  }
 }
 if(mode.indexOf('out')===0)direct=out;
 var file=new File(x.output),parent=new Folder(x.proof);
 ok(parent.exists&&file.parent.fsName===parent.fsName&&!file.exists&&/^[a-z0-9_-]+\.png$/.test(file.name),'refuse unsafe or occupied output');
 try{
  if(mode==='under'||mode==='swap'||mode==='flat'||mode==='swap-pt'){
   // The base remains live. Punch out only the coverage of the upper shot
   // before adding that shot's premultiplied channels. Restore in reverse.
   function hole(side,mt,typ){
    if(!side||!side.enabled||marks*fd<side.inPoint||marks*fd>=side.outPoint)return;
    var z0=out.layers.addSolid([1,1,1],'__dove_alpha_hold_'+side.id,out.width,out.height,out.pixelAspect,out.duration);
    var self=z0.source,track=false;
    changes.push(function(){ok(z0.source.id===self.id&&self.usedIn.length===1&&self.usedIn[0].id===out.id,'unknown temporary solid');z0.remove();if(self.usedIn.length===0)self.remove();});
    z0.moveAfter(side);
    z0.blendingMode=BlendingMode.SILHOUETE_ALPHA;
    if(mt){
     ok(mt.containingComp.id===out.id&&typeof z0.setTrackMatte==='function','needs shared matte');
     if(marks*fd>=mt.outPoint)alter(mt,'outPoint',out.duration);
     z0.setTrackMatte(mt,typ);track=z0.hasTrackMatte;
     ok(track&&z0.trackMatteLayer.id===mt.id,'lost matte');
    }
    var gain=T.opacity(side).valueAtTime(marks*fd,false);
    T.opacity(z0).setValue(gain);
    focus.push([side.name,gain,track?mt.id:0]);
    if(mode==='under')alter(side,'enabled',false);
    else if(mode!=='flat')alter(side,'blendingMode',BlendingMode.ALPHA_ADD);
   }
   var ownA=T.layerNamed(out,'A · 定格'),ownB=T.layerNamed(out,'B · 定格'),ownW=T.layerNamed(out,'B · 开窗'),mat=T.layerNamed(out,'Dove · 衔接遮罩 B');
   var front=marks<18,pi=t.type==='pip';
   ok(ownA&&ownB&&mat&&ownW,'bad transition');
   if(front&&!pi)hole(ownB,mat,TrackMatteType.ALPHA_INVERTED);
   if(!front&&!pi)hole(ownA,mat,TrackMatteType.ALPHA);
   if(pi&&front)hole(ownW,ownW.trackMatteLayer,TrackMatteType.ALPHA);
   if(pi&&!front)hole(ownA,ownA.trackMatteLayer,TrackMatteType.ALPHA_INVERTED);
   if(optic){
    if(mode==='swap-pt')alter(optic,'preserveTransparency',true);
    else hole(optic,null,null);
   }
  }
  if(mode.indexOf('pt-')===0){
   var hostPT=(mode==='pt-host'||mode==='pt-all'),innerPT=(mode==='pt-sides'||mode==='pt-inner'||mode==='pt-all'||mode==='pt-clean');
   var adaptPT=(mode==='pt-adapter'||mode==='pt-inner'||mode==='pt-all'||mode==='pt-clean');
   if(hostPT)alter(target,'preserveTransparency',true);
   if(adaptPT&&optic)alter(optic,'preserveTransparency',true);
   var kept=[];
   for(i=1;i<=out.numLayers;i++){
    var z=out.layer(i);
    if(z.adjustmentLayer||!z.enabled||z.isTrackMatte||z.guideLayer||(optic&&z.id===optic.id))continue;
    if(mode==='pt-clean'&&optic)alter(z,'enabled',false);
    else if(innerPT){alter(z,'preserveTransparency',true);kept.push(z.id);}
   }
   focus=[hostPT,adaptPT,innerPT,kept];
  }
  if(mode==='host-only'){alter(primary,'enabled',false);alter(secondary,'enabled',false);}
  if(mode==='source')alter(target,'enabled',false);
  if(mode==='uncollapsed')alter(target,'collapseTransformation',false);
  if(mode==='out-isolated'||mode==='out-bottom'){
   ok(optic&&fx,'requires an adapter');
   if(mode==='out-bottom')alter(optic,'enabled',false);
   else for(i=1;i<=out.numLayers;i++){
    l=out.layer(i);
    if(l.id!==optic.id&&l.enabled&&!l.adjustmentLayer)alter(l,'enabled',false);
   }
  }
  var trace=describe(direct);
  direct.saveFrameToPng(marks*fd,file);
  ok(Math.abs(c.time-18*fd)<0.000001,'pointer changed');
  answer={epoch:g.DoveRustHost.epoch(),frame:marks,uid:m.uid,shot:c.id,view:mode,comp:direct.id,
    output:file.fsName,bytes:file.length,trace:trace,focus:focus,adapter:optic?optic.id:null,live:out.id,fx:fx?fx.id:null};
 }finally{
  for(i=changes.length-1;i>=0;i--)changes[i]();
 }
 return answer;
}
function source(x){
 const body=base.source(x);
 if(x.op!=='alphaRead')return body;
 A.ok(['gradientwipe','match','pip','slit','portal','matchleak'].includes(x.target?.type));
 A.equal(x.target.mode,'bridge');A.ok(variants.concat(preserve,mixing).includes(x.view));
 const branch="if(x.op==='frame')result=frame();";A.equal(body.split(branch).length,2);
 return body.replace(branch,()=>"if(x.op==='alphaRead'){sourceGuard();result=("+isolated.toString()+')(x,g,p,target,m,c);}else '+branch);
}
function measures(data){
 const profile=[120,137,138,139,140,141,142,146,155,178,180,216,217,218,219,220,221,222,224,239];
 const center=[],extrema=[255,0];let excess=0,loss=0;
 for(const y of profile){
  const points=[];
  for(const x of [80,180,260,324,390,520]){
   const i=4*(640*y+x);points.push({x,rgba:[...data.subarray(i,i+4)]});
  }
  center.push({y,points});
 }
 for(let y=152;y<208;y++)for(let x=64;x<576;x++){
  const alpha=data[(640*y+x)*4+3];extrema[0]=Math.min(extrema[0],alpha);extrema[1]=Math.max(extrema[1],alpha);
  if(alpha>129)excess++;if(alpha<127)loss++;
 }
 return {center,extrema,excess,loss};
}

async function run(api){
 const {env,plan,report,command,invoke,check,record,frame,flag,stable}=api;
 const [set]=report.sets;A.equal(set.kind,'translucent');A.equal(set.kind,env.kind);
 const raw=await frame('raw',18);report.original=raw.meta;
 const flat=plan.group==='alpha51-flat';
 const verify=flat||plan.group==='alpha51-verify'||plan.group==='alpha51-levels';
 const dye=flat||plan.group==='alpha51-mix'||plan.group==='alpha51-verify';
 const left=dye?await frame('red',15):raw;A.equal(raw.meta.alpha,flat?230400:dye?38400:51200);A.equal(raw.meta.min,128);
 if(dye){A.equal(left.meta.alpha,flat?230400:38400);A.equal(left.meta.min,128);A.notEqual(raw.meta.rgba,left.meta.rgba);}

 for(const id of plan.cards){
  const adapter=id==='gradientwipe',preset={id,name:{gradientwipe:'渐变擦除',match:'物体匹配',pip:'画中画',slit:'横缝展开',portal:'轮毂开窗',matchleak:'匹配漏光'}[id]};
  const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,
   rgb:0,lensCA:0,bloom:0,glow:0,blur:0,flow:0,shakeOn:0,flash:0,edgeGlow:0,wriggle:0,leak:0,
   reveal:['pip','slit','portal'].includes(id)?1:0,winShape:id==='portal'?0:(id==='slit'?1:2),winSize:30,winHold:45,winZoom:0,
   match:id.startsWith('match')?85:0,matchAX:50,matchAY:50,matchBX:50,matchBY:50,matchScale:100};
  const choice=adapter?{adapter:id}:{};
  const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
    ...choice,picture:'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
  A.equal(started.done,false);const prep=started.data;A.ok(prep.job?.id);let made;
  try{
   A.equal(prep.aId,set.left);A.equal(prep.bId,set.right);A.equal(Math.round(prep.cut*30),18);
   const job=await api.waitShot({...prep,gradientAnalysis:false},waitShot);
   A.equal(job.written,prep.job.last-prep.job.first+1);A.ok(!job.analysis);
   A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,set.left);A.equal(job.shot.b,set.right);A.deepEqual(job.shot.window,prep.window);
   made=await command('build',{job:prep.job.id,params,preset,...choice,rustShot:job.shot,depth:false});
  }catch(error){
   if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
   throw error;
  }
  A.ok(made.instanceUid&&made.targetId);env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
  async function read(){
   const v=await command('read',{targetId:env.target.id});
   A.equal(v.instanceUid,env.target.uid);A.equal(v.preset,preset.id);
   A.equal(!!v.adapter,adapter);A.equal(v.state,'ready');A.ok(v.active&&v.sig);A.equal(v.engine,'live');
   return v;
  }
  let state=await read();await check();const target=env.target;
  async function edit(fields){
   const ack=await command('update',{targetId:target.id,expectSig:state.sig,preset,params:fields});
   A.equal(ack.instanceUid,target.uid);state=await read();
   for(const [k,v] of Object.entries(fields))A.equal(state.params[k],v,k);
  }
  async function take(name,view,n){
   const key=[id,name,view,n].join('-'),output=child(api.loc.proof,key+'.png');A.ok(!fs.existsSync(output));
   const ack=await invoke('alphaRead',{output,view,frame:n,verify});
   A.equal(ack.uid,target.uid);A.equal(ack.shot,set.shot);A.equal(ack.epoch,env.epoch);A.equal(ack.frame,n);A.equal(ack.view,view);
   A.equal(ack.comp,ack.trace.id);A.equal(path.resolve(output).toLowerCase(),path.resolve(ack.output).toLowerCase());
   const pic=await metric.completed(output);report.frames++;
   const baseImage=n<18?left:raw,d=metric.compare(baseImage.data,pic.data),s=measures(pic.data),p=base.signals(pic.data,raw.data);
   const row={key,id,name,view,frame:n,uid:target.uid,meta:pic.meta,ack,delta:d,pixels:s,signal:p};
   if(verify){
    const samples=[];
    for(const x of [60,135,236,292,341,425,570]){
     const i=(640*185+x)*4,c=[...pic.data.subarray(i,i+4)];
     samples.push({x,y:185,rgba:c,sum:c[0]+c[2],alpha:c[3]});
    }
    row.coverage={samples,missing:0,excess:0,baseShift:0,mismatch:0,maxRGB:0};
    for(let j=0;j<pic.data.length;j+=4){
     const diff=Math.abs(pic.data[j+3]-baseImage.data[j+3]);
     if(pic.data[j+3]+1<128)row.coverage.missing++;
     if((flat||!dye)&&diff>1)row.coverage.excess++;
     if(flat){
      const d=pic.data,err=Math.max(Math.abs(d[j]+d[j+2]-d[j+3]),d[j+1]);
      if(err>2)row.coverage.mismatch++;
      row.coverage.maxRGB=Math.max(row.coverage.maxRGB,err);
     }
     if(!dye)for(let c=0;c<3;c++)row.coverage.maxRGB=Math.max(row.coverage.maxRGB,Math.abs(pic.data[j+c]-baseImage.data[j+c]));
    }
    for(const s of samples)if(dye&&!flat){
     if(Math.abs(s.sum-s.alpha)>2||s.rgba[1]>2)row.coverage.mismatch++;
     if((s.x<144||s.x>512)&&Math.abs(s.alpha-128)>1)row.coverage.baseShift++;
    }
    const z=row.coverage;
    if(view==='host'&&(z.missing||z.excess||z.mismatch||z.baseShift))flag(key,'覆盖缺失、叠厚或预乘颜色不匹配');
   }else if(!dye&&d.alpha)flag(key,'透明度有差异');
   if(view==='source')A.equal(pic.meta.rgba,baseImage.meta.rgba);
   report.items.push(row);record('sample-'+key,row);return row;
  }
  for(const n of plan.frames){
   let ref;
   for(const view of plan.variants){
    if(!adapter&&(view==='pt-adapter'||view==='swap-pt'))continue;
    if(!adapter&&['out-isolated','out-bottom','adapter','art','input-a','input-b'].includes(view))continue;
    const item=await take('neutral',view,n);
    if(view==='host')ref=item;
    if(view==='again')A.equal(item.meta.rgba,ref.meta.rgba);
   }
  }
  if(verify){
   const ref=report.items.find(x=>x.id===id&&x.frame===18&&x.name==='neutral'&&x.view==='host');
   for(const m of (dye&&!flat?[1,25,50,75,99]:[1,5,15,25,50,75,99])){
    await edit({master:m});for(const f of [17,18])await take('m'+m,'host',f);
   }
   await edit({master:0});for(const f of [15,17,20]){
    const off=await take('off','host',f);A.equal(off.meta.rgba,(f<18?left:raw).meta.rgba);
   }
   await edit({master:100});const reset=await take('back','host',18);A.equal(reset.meta.rgba,ref.meta.rgba);
  }
  await check();state=await read();
  await edit({master:0});const zero=await take('off','host',18);if(dye)A.equal(zero.meta.rgba,raw.meta.rgba);
  await edit({master:100});await take('restored','host',18);
  if(adapter&&!dye&&!verify){
   for(const [name,fields] of [['full',{rgb:75}],['high',{finishHighlights:1}],['ev',{rgb:0,finishExposure:1}]]){
    await edit(fields);
    for(const view of (plan.group==='alpha51-pt'?['host','pt-inner','pt-clean']:['host','host-only','out']))await take(name,view,18);
   }
  }
  await check();state=await read();
  const removed=await command('remove',{targetId:target.id,expectSig:state.sig});A.ok(removed.removed);
  env.target=null;await stable();await check();
  const back=await frame(id+'-removed',18);A.equal(back.meta.rgba,raw.meta.rgba);record(id+'-removed',back.meta);
 }
}
module.exports={run,options,source,isolated,measures};

