'use strict';
// Independent material only, in a disposable 32 bpc chart. Layer references
// are assigned once, after every layer is in its final place. Inputs must
// be lower, distinct, disabled, and from strictly earlier compositions.
const {A,fs,path,child}=require('./legacy-plan.cjs');
const crypto=require('node:crypto'),{stableFile}=require('./legacy-chart-probe.cjs');
const engine=()=>crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
const methods=['raw','fork-same','fork-work','fork-zero','fork-red','fork-blue','fork-both','fork-lens','fork-window','fork-off','again'];
const opacity={edge:100,signed:100,window:17.5,low:.4};
const groups=['prism-split-branch','prism-split-branch-pilot'];
function options(group){
 A.ok(groups.includes(group));
 return {group,depths:[32],methods:methods.slice(),modes:group===groups[1]?['signed','edge']:Object.keys(opacity),engine:engine()};
}
function key(mode,method){return 'split-'+mode+'-'+method;}
function plan(mode,method){
 A.ok(methods.includes(method)&&Object.hasOwn(opacity,mode));
 const kind=method.slice(5),connect=method!=='raw'&&method!=='again',opaque=connect&&!['same','off'].includes(kind);
 const effect=(name,values,enabled=true)=>({name,values,enabled});
 const layer=(role,input,updates={})=>({role,input,enabled:true,adjustment:false,blend:'NORMAL',effects:[],opacity:100,
   scale:100,x:192,y:96,mask:false,collect:false,...updates});
 const comp=(id,...layers)=>({id,layers});
 const isolate=enable=>effect('ADBE Shift Channels',[[1,9],[2,2],[3,3],[4,4]],enable);
 const mixer=[];
 for(let i=0;i<3;i++)for(let j=0;j<4;j++)mixer.push([4*i+j+1,[21,72,7,0][j]]);
 mixer.push([13,0]);
 const offset=v=>effect('ADBE Exposure2',[[1,1],[22,1],[3,0],[4,v]]);
 const limit=()=>effect('ADBE Easy Levels2',[[8,1],[9,1]]);
 const recipe=[
  comp('art',layer('material','source',{mask:mode==='edge',opacity:opacity[mode]})),
  comp('luma',layer('high','art',{effects:[effect('ADBE CHANNEL MIXER',mixer),offset(-112/255),limit(),isolate(true)]}))
 ];
 for(const [k,sign] of [['red',1],['blue',-1]]){
  const yes=kind===k||['both','window','lens','off'].includes(kind);
  const envelope=kind==='window' ? .175:kind==='off'?0:1;
  const strength=kind==='lens'?0:yes ? .75*envelope:0;
  const lens=kind==='lens' ? .85:0;
  const width=384,height=192;
  const dx=sign*.022*width*strength,dy=sign*.008*height*strength,scale=100+sign*3.4*lens;
  const pad=effect('CC RepeTile',[[1,25],[2,25],[3,16],[4,16],[5,4],[6,0]]);
  recipe.push(comp(k+'-gain',
    layer(k+'-shift','luma',{x:192+dx,y:96+dy,scale,effects:[pad]}),
    layer(k+'-still','luma',{blend:'SUBTRACT'})));
  // A matte set to opaque is used only for arithmetic in a hidden branch.
  // The collector always reads A from the untouched original, never here.
  const active=kind==='zero'||yes;
  recipe.push(comp(k,layer(k+'-base','art',{effects:[isolate(opaque)]}),
    layer(k+'-boost',k+'-gain',{blend:'ADD',enabled:active,opacity:100*Math.min(.75*1.25+(lens>0 ? .125:0),1)*envelope,effects:[limit()]})));
 }
 const result=[layer('take-r','red',{enabled:false}),layer('take-g','art',{enabled:false}),
    layer('take-b','blue',{enabled:false}),layer('take-a','art',{enabled:false}),
    layer('collect','art',{collect:connect})];
 if(mode==='signed')result.push(layer('meter','source',{adjustment:true,effects:[offset(.5)]}));
 recipe.push(comp('display',...result));
 return recipe;
}
function frameSource(x,stem){
 const q=options(x.survey),last=x.op==='prismSplitEnd',i=last?q.methods.length:q.methods.indexOf(x.method);
 A.ok(last||x.op==='prismSplit');A.ok(q.modes.includes(x.mode)&&i>=0);A.equal(x.method,last?'end':q.methods[i]);
 A.equal(x.target,null);A.equal(x.frame,18);A.equal(x.beforeBits,32);A.equal(x.engine,q.engine);
 A.ok(x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
 const graph=plan(x.mode,last?'again':x.method),length=graph.reduce((v,c)=>v+1+c.layers.length,0);
 A.deepEqual(x.recipe,last?[]:graph);
 if(i===0){A.equal(x.before,null);A.deepEqual(x.oldRecipe,[]);}
 else{
  A.equal(x.before.method,q.methods[i-1]);A.equal(x.before.mode,x.mode);A.equal(x.before.epoch,x.epoch);
  A.deepEqual(x.oldRecipe,plan(x.mode,x.before.method));A.ok(x.before.comp>0&&x.before.source>0&&x.before.bytes>48);
  A.ok(x.before.layers.every(z=>Number.isSafeInteger(z)&&z>0));A.equal(x.before.layers.length,length);
  A.equal(path.resolve(x.before.output),path.resolve(x.proof,key(x.mode,x.before.method)+'.png'));
 }
 if(!last)A.equal(path.resolve(x.output),path.resolve(x.proof,key(x.mode,x.method)+'.png'));
 const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
 const code=trial.toString();A.doesNotMatch(code,/\.sampleImage\(|ADBE Set Matte|\.setValue\([^)]*\.index|\.executeCommand\(|\.purge\(/);
 return stem.replace(anchor,()=>"if(x.op==='prismSplit'||x.op==='prismSplitEnd')result=("+code+')(x,g,p,c,chart,guard);else '+anchor);
}
function trial(x,g,p,c,chart,guard){
 function ok(v,s){if(!v)throw Error(s);}
 var token=x.tag+' branch '+x.mode+' ',base=x.before,end=x.op==='prismSplitEnd';
 var recipe=base?x.oldRecipe:x.recipe,root=new Folder(x.proof),dest,prior;
 var comps={source:chart},roles={},ids=[],fx='ADBE Effect Parade',t='ADBE Transform Group',sel='ADBE Set Channels';
 var i,j,k,z,l,s,h,d,r,mat,offset=0;
 ok(x.target===null&&x.frame===18&&p.bitsPerChannel===32&&c.id===x.ids.shot&&c.numLayers===1&&
   chart.id===x.ids.chart&&chart.id!==c.id&&g.DoveRustHost.epoch()===x.epoch,'wrong chart connection');
 guard();
 if(base){
  prior=new File(base.output);
  ok(prior.exists&&prior.length===base.bytes&&prior.parent.fsName===root.fsName,'unfinished previous file');
 }else ok(x.method==='raw'&&!end,'expected raw');
 if(!end){
  dest=new File(x.output);
  ok(root.exists&&dest.parent.fsName===root.fsName&&!dest.exists&&/^[a-z0-9-]+\.png$/.test(dest.name),'bad proof file');
 }
 function confirmed(){
  var active=p.activeItem,seen=false,n;
  if(!active||active.id!==c.id){
   for(n=0;n<recipe.length;n++)if(active&&active.id===comps[recipe[n].id].id&&active.comment===token+recipe[n].id)seen=true;
   ok(!active||seen,'unexpected active composition');c.openInViewer().setActive();
  }
  ok(p.activeItem&&p.activeItem.id===c.id&&Math.abs(c.time-18/30)<.0000001&&
   p.bitsPerChannel===32&&g.DoveRustHost.epoch()===x.epoch,'trial cursor, epoch or depth changed');guard();
 }
 function pt(f,n){return f.property(f.matchName+'-'+('000'+n).slice(-4));}
 function same(a,b){
  if(typeof b==='number')return typeof a==='number'&&Math.abs(a-b)<.00005;
  if(!a||!b||a.length!==b.length)return false;
  for(var m=0;m<b.length;m++)if(!same(a[m],b[m]))return false;return true;
 }
 function read(u,value,why){
  ok(u&&!u.numKeys&&(!u.canSetExpression||(!u.expressionEnabled&&!u.expression))&&same(u.value,value),'changed '+why);
 }
 function xy(u,a,b,depth,why){
  read(u,u.value.length===3?[a,b,depth]:[a,b],why);
 }
 function testMask(q,install){
  var group=q.property('ADBE Mask Parade'),mask,path,vertices=[[48,-192],[336,-192],[336,384],[48,384]];
  if(install){
   mask=group.addProperty('ADBE Mask Atom');path=new Shape();path.vertices=vertices;path.closed=true;
   path.inTangents=[[0,0],[0,0],[0,0],[0,0]];path.outTangents=[[0,0],[0,0],[0,0],[0,0]];
   mask.name=token+'mask';mask.property('ADBE Mask Shape').setValue(path);
   mask.property('ADBE Mask Feather').setValue([3,3]);mask.maskMode=MaskMode.ADD;
  }
  ok(group.numProperties===1,'mask count');mask=group.property(1);
  ok(mask.name===token+'mask'&&mask.maskMode===MaskMode.ADD&&!mask.inverted,'mask type');
  read(mask.property('ADBE Mask Feather'),[3,3],'feather');
  var shape=mask.property('ADBE Mask Shape');path=shape.value;
  ok(!shape.numKeys&&!shape.expressionEnabled&&path.closed&&same(path.vertices,vertices)&&same(path.inTangents,[[0,0],[0,0],[0,0],[0,0]])&&
   same(path.outTangents,[[0,0],[0,0],[0,0],[0,0]]),'mask outline');
 }
 function link(q,set){
  var sources=[roles['take-r'],roles['take-g'],roles['take-b'],roles['take-a']],indices=[],refs=[],u,v,m,n;
  // All four relationships must pass before any selector value is written.
  for(n=0;n<4;n++){
   v=sources[n];
   ok(q.id===roles.collect.id&&q.containingComp.id===d.id&&q.index===(roles.meter?2:1)&&
    v&&q.id!==v.id&&v.containingComp.id===d.id&&v.index>q.index&&d.layer(v.index).id===v.id&&!v.enabled&&
    v.source.id===comps[['red','art','blue','art'][n]].id&&v.source.id!==d.id,'unsafe channel source');
   for(m=0;m<n;m++)ok(sources[m].id!==v.id,'duplicate source');
   indices.push(v.index);refs.push({id:v.id,index:v.index,source:v.source.id});
  }
  if(set){
   ok(!q.enabled&&q.property(fx).numProperties===0,'collector must be inactive');
   u=q.property(fx).addProperty(sel);ok(u.matchName===sel,'wrong colour effect');u.enabled=false;
   for(n=0;n<4;n++){
    ok(indices[n]>q.index&&d.layer(indices[n]).id===refs[n].id&&refs[n].id!==q.id,'source order changed');
    pt(u,1+2*n).setValue(indices[n]);pt(u,2+2*n).setValue(n+1);
   }
   pt(u,9).setValue(0);
  }else u=q.property(fx).property(1);
  ok(u&&u.matchName===sel&&q.property(fx).numProperties===1&&u.enabled===!set,'collector controls');
  for(n=0;n<4;n++){
   read(pt(u,1+2*n),indices[n],'source index');read(pt(u,2+2*n),n+1,'source channel');
  }
  read(pt(u,9),0,'invert');if(set)u.enabled=true;
  return refs;
 }
 function controls(q,item,create){
  var group=q.property(fx),tr=q.property(t),f,u,w,b,v;
  if(!create)ok(group.numProperties===item.effects.length+(item.collect?1:0),'effect count '+item.role);
  for(b=0;b<item.effects.length;b++){
   w=item.effects[b];if(create)ok(group.canAddProperty(w.name),'missing '+w.name);
   f=create?group.addProperty(w.name):group.property(b+1);
   ok(f&&f.matchName===w.name,'wrong effect '+item.role);if(create)f.enabled=w.enabled;
   ok(f.enabled===w.enabled,'changed effect switch '+item.role);
   for(v=0;v<w.values.length;v++){
    u=pt(f,w.values[v][0]);if(create)u.setValue(w.values[v][1]);read(u,w.values[v][1],w.name+' '+w.values[v][0]);
   }
  }
  xy(tr.property('ADBE Position'),item.x,item.y,0,item.role+' position');
  xy(tr.property('ADBE Scale'),item.scale,item.scale,100,item.role+' scale');
  read(tr.property('ADBE Opacity'),item.opacity,item.role+' opacity');
  xy(tr.property('ADBE Anchor Point'),192,96,0,item.role+' anchor');
  if(item.mask)testMask(q,create);else ok(q.property('ADBE Mask Parade').numProperties===0,'unexpected mask');
 }
 function dynamic(q,item,old){
  var tr=q.property(t),u,b;
  if(!old||item.x!==old.x||item.y!==old.y)tr.property('ADBE Position').setValue([item.x,item.y]);
  if(!old||item.scale!==old.scale)tr.property('ADBE Scale').setValue([item.scale,item.scale]);
  if(!old||item.opacity!==old.opacity)tr.property('ADBE Opacity').setValue(item.opacity);
  if(old)for(b=0;b<item.effects.length;b++)if(item.effects[b].enabled!==old.effects[b].enabled)
    q.property(fx).property(b+1).enabled=item.effects[b].enabled;
  if(!old||item.enabled!==old.enabled)q.enabled=item.enabled;
 }
 function validate(graph){
  var n,m,part,item,q,comp,refs=[],idx=0;
  for(n=0;n<graph.length;n++){
   part=graph[n];comp=comps[part.id];
   ok(comp.id===ids[idx++]&&comp.name===token+part.id&&comp.comment===comp.name&&comp.width===384&&comp.height===192&&
    Math.abs(comp.frameDuration-1/30)<.00001&&Math.abs(comp.duration-36/30)<.00001&&comp.numLayers===part.layers.length,'private comp changed');
   for(m=0;m<part.layers.length;m++){
    item=part.layers[m];q=roles[item.role];
    ok(q.id===ids[idx++]&&q.index===part.layers.length-m&&q.containingComp.id===comp.id&&q.name===token+item.role&&q.comment===q.name&&
     q.enabled===item.enabled&&q.source.id===comps[item.input].id&&q.source.id!==comp.id&&!q.locked&&!q.solo&&!q.parent&&
     !q.threeDLayer&&!q.collapseTransformation&&!q.motionBlur&&!q.timeRemapEnabled&&!q.preserveTransparency&&
     !q.hasTrackMatte&&!q.guideLayer&&!q.startTime&&q.inPoint===0&&Math.abs(q.outPoint-1.2)<.00001&&q.stretch===100&&
     q.adjustmentLayer===item.adjustment&&q.blendingMode===BlendingMode[item.blend],'private layer changed '+item.role);
    controls(q,item,false);if(item.collect)refs=link(q,false);
   }
  }
  ok(idx===ids.length,'unexpected layer count');return refs;
 }
 for(i=0;i<recipe.length;i++){
  s=recipe[i];
  if(base)h=p.itemByID(base.layers[offset++]);
  else{
   h=p.items.addComp(token+s.id,384,192,1,36/30,30);h.comment=token+s.id;h.resolutionFactor=[1,1];h.time=18/30;
  }
  ok(h&&h.id!==c.id&&h.id!==chart.id&&h.id!==x.ids.view&&h.name===token+s.id&&h.comment===h.name&&
   (base?h.numLayers===s.layers.length:!h.numLayers),'bad trial comp '+s.id);
  for(k=0;k<i;k++)ok(h.id!==comps[recipe[k].id].id,'duplicate comp');
  ids.push(h.id);
  for(j=0;j<s.layers.length;j++){
   z=s.layers[j];ok(comps[z.input]&&comps[z.input].id!==h.id&&BlendingMode[z.blend]!==undefined,'bad dependency '+z.blend);
   if(base){
    l=h.layer(s.layers.length-j);ok(l&&l.id===base.layers[offset++],'layer changed '+z.role);
   }else{
    l=h.layers.add(comps[z.input]);l.comment=token+z.role;l.name=l.comment;l.adjustmentLayer=z.adjustment;
    l.startTime=0;l.inPoint=0;l.outPoint=1.2;l.motionBlur=false;l.preserveTransparency=false;l.blendingMode=BlendingMode[z.blend];
    dynamic(l,z,null);controls(l,z,true);
   }
   ids.push(l.id);roles[z.role]=l;
  }
  comps[s.id]=h;
 }
 d=comps.display;mat=roles.collect;var meter=roles.meter?roles.meter.id:0;
 if(base)ok(offset===base.layers.length&&d.id===base.comp&&mat.id===base.source&&meter===base.meter,'wrong trial identity');
 var refs=validate(recipe);
 confirmed();
 if(end){
  ok(base.method==='again'&&!refs.length&&mat.property(fx).numProperties===0,'collector not removed');
  return {epoch:x.epoch,method:'end',mode:x.mode,closed:true,comp:d.id,source:mat.id,meter:meter,layers:ids,refs:refs};
 }
 if(base){
  // No change until both the previous file and every layer have been checked.
  for(i=0;i<recipe.length;i++)for(j=0;j<recipe[i].layers.length;j++){
   z=x.recipe[i].layers[j];l=roles[z.role];r=recipe[i].layers[j];
   if(z.collect!==r.collect){
    ok(l.id===mat.id,'wrong collector');l.enabled=false;
    if(z.collect)link(l,true);
    else{
     ok(refs.length===4&&l.property(fx).property(1).matchName===sel,'bad collector');
     l.property(fx).property(1).remove();
    }
    l.enabled=true;
   }
   dynamic(l,z,r);
  }
 }
 refs=validate(x.recipe);confirmed();
 ok(!dest.exists,'output appeared');d.saveFrameToPng(18/30,dest);
 return {epoch:x.epoch,method:x.method,mode:x.mode,plate:c.id,input:chart.id,comp:d.id,source:mat.id,meter:meter,
   frame:18,bits:p.bitsPerChannel,layers:ids,refs:refs,index:mat.index,output:dest.fsName,bytes:dest.length};
}
function verify(x,r){
 const last=x.op==='prismSplitEnd',graph=last?x.oldRecipe:x.recipe,layers={},comps={source:x.ids.chart};
 A.equal(r.epoch,x.epoch);A.equal(r.method,x.method);A.equal(r.mode,x.mode);A.ok(r.layers.every(z=>Number.isSafeInteger(z)&&z>0));
 if(x.before){A.equal(r.comp,x.before.comp);A.equal(r.source,x.before.source);A.equal(r.meter,x.before.meter);A.deepEqual(r.layers,x.before.layers);}
 let i=0;
 for(const q of graph){
  comps[q.id]=r.layers[i++];
  for(let n=0;n<q.layers.length;n++){
   const s=q.layers[n];A.ok(comps[s.input]);A.notEqual(comps[q.id],comps[s.input]);
   layers[s.role]={id:r.layers[i++],index:q.layers.length-n,source:comps[s.input]};
  }
 }
 const all=Object.values(layers).map(q=>q.id);
 A.equal(new Set(all).size,all.length);A.equal(new Set(Object.values(comps)).size,graph.length+1);
 A.ok(!Object.values(comps).includes(x.ids.shot)&&!Object.values(comps).includes(x.ids.view));
 A.equal(i,r.layers.length);A.equal(r.comp,comps.display);A.equal(r.source,layers.collect.id);A.equal(r.meter,layers.meter?.id||0);
 const linked=graph.at(-1).layers.find(v=>v.role==='collect').collect;
 A.deepEqual(r.refs,linked?['take-r','take-g','take-b','take-a'].map(t=>layers[t]):[]);
 for(const ref of r.refs){A.notEqual(ref.id,r.source);A.ok(ref.index>layers.collect.index);A.notEqual(ref.source,r.comp);}
 if(last){A.ok(r.closed);A.deepEqual(r.refs,[]);return;}
 A.equal(r.frame,18);A.equal(r.bits,32);A.equal(r.plate,x.ids.shot);A.equal(r.input,x.ids.chart);A.equal(r.index,layers.collect.index);
 A.equal(path.resolve(r.output),path.resolve(x.output));
}
function assess(mode,method,images,q,glintStats){
 const kind=method.slice(5),issues=q.issues,neutral=['same','work','zero','off'].includes(kind);
 const trace=glintStats('glint-'+(neutral?'zero':kind==='both'?'side':kind),
  {...images,['glint-'+(neutral?'zero':kind==='both'?'side':kind)]:images[method],'glint-red':images['fork-red'],'glint-blue':images['fork-blue']},mode);
 q.glint=trace;
 for(const flag of trace.flags)if(kind!=='lens'||!flag.startsWith('白脉冲'))issues.push(flag);
 if(neutral&&q.rgb.some(v=>v>2))issues.push('静止分支颜色不一致');
 const selected=neutral?[]:kind==='red'?[0]:kind==='blue'?[2]:[0,2];
 if(q.changed.some((n,i)=>n&&!selected.includes(i)))issues.push('未选分量改变');
 if(selected.some(n=>q.changed[n]===0))issues.push('所选分量没有位移');
 if(kind==='lens'){
  const [r,b]=trace.profile[1];
  if(!(r.centroid<0&&b.centroid>0))issues.push('中心左侧脉冲的径向位置错误');
 }
 if(kind==='both'){
  const [r,b]=trace.profile[1];
  if(Math.abs(r.centroid-6.336)>1.5||Math.abs(b.centroid+6.336)>1.5)issues.push('脉冲位置超过容差');
 }
 if(mode==='signed'){
  if(q.high.some((v,i)=>Math.abs(v-[3,2.48,1.84][i])>.0006))issues.push('超白值被改动');
  // The negative patch at x336 borders a bright rectangle. Any bleed is a
  // separate signal even if geometrically intended.
  if(q.negative.some((v,i)=>Math.abs(v-[-.25,-.205,-.15][i])>.0006))issues.push('负值读点改变');
 }
 return q;
}
async function run(api,checks){
 const {plan:cfg,env,report,check,invoke,loc,record,delay,flag}=api;
 A.deepEqual(cfg,options(cfg.group));A.equal(env.beforeBits,32);A.equal(env.target,null);
 for(const mode of cfg.modes){
  await check();const images={};let before=null;
  for(const method of [...cfg.methods,'end']){
   const last=method==='end',id=key(mode,method),op=last?'prismSplitEnd':'prismSplit';
   const fields={mode,method,survey:cfg.group,frame:18,before,engine:cfg.engine,recipe:last?[]:plan(mode,method),
    oldRecipe:before?plan(mode,before.method):[]};
   if(!last){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
   const ack=await invoke(op,fields);verify({...env,...fields,op},ack);
   if(last)break;
   const {image,summary}=await stableFile(fields.output,delay);A.equal(summary.pngDepth,16);report.frames++;
   summary.bytesAtReply=ack.bytes;images[method]=image;
   const data=checks.evaluate(mode,method,images);
   if(method==='raw'){checks.validateBaseline(mode,summary);A.deepEqual(data.issues,[]);}
   if(method==='again')A.deepEqual(image.data,images.raw.data);
   const row={id,method,mode,summary,receipt:ack,...data};report.items.push(row);record(id,row);
   for(const why of data.issues)flag(id,why);
   before={comp:ack.comp,source:ack.source,meter:ack.meter,layers:ack.layers,method,mode,epoch:env.epoch,output:ack.output,bytes:summary.bytes};
  }
  await check();console.log(cfg.group,mode,report.frames,report.issues.length);
 }
}
module.exports={options,frameSource,trial,verify,plan,run,assess};
