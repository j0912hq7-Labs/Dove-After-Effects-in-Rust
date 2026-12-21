'use strict';
// Extend only the disposable, guarded chart evaluator. All mutations below
// require an explicit operator run, session, project epoch and layer identity.
const A=require('node:assert/strict'),base=require('./legacy-chart-host.cjs'),fault=require('./ownership-fault.cjs');
function ownTrial(){
 var phase=x.phase,o,pp,q,r,u,who,cur,v,ii,left,right;
 function ownDoc(){var a=doc();a.document=g.DoveRustHost.documentKey();return a;}
 function bin(y){
  ok(isFinite(y),'non-finite native value');
  if(y===0)return [0,0];
  var e=Math.max(-149,Math.floor(Math.log(Math.abs(y))/Math.LN2)-23);
  return [Math.round(y/Math.pow(2,e)),e];
 }
 function ease(a){var z=[],j;for(j=0;j<a.length;j++)z.push([a[j].speed,a[j].influence]);return z;}
 function props(a){
  var z={enabled:!!a.expressionEnabled,expr:String(a.expression||''),keys:[]},j,b,val;
  if(!a.numKeys)z.value=a.valueAtTime(0,true);
  for(j=1;j<=a.numKeys;j++){
   val=a.keyValue(j);
   b={t:a.keyTime(j),v:val,lin:String(a.keyInInterpolationType(j)),lout:String(a.keyOutInterpolationType(j))};
   if(typeof val==='number')b.bits=bin(val);
   if(a.keyLabel)b.label=a.keyLabel(j);
   try{b.ie=ease(a.keyInTemporalEase(j));b.oe=ease(a.keyOutTemporalEase(j));}catch(noEase){b.easeError=String(noEase);}
   try{b.continuous=a.keyTemporalContinuous(j);b.auto=a.keyTemporalAutoBezier(j);}catch(noFlags){b.flagsError=String(noFlags);}
   if(a.isSpatial)b.spatial=[a.keyInSpatialTangent(j),a.keyOutSpatialTangent(j),a.keySpatialContinuous(j),a.keySpatialAutoBezier(j),a.keyRoving(j)];
   z.keys.push(b);
  }
  return z;
 }
 function animation(l){return {id:l.id,source:l.source.id,position:props(tr(l,'Position')),scale:props(tr(l,'Scale'))};}
 function animate(l,d){
  var z=tr(l,'Position'),s=tr(l,'Scale'),n=z.value.length,ks=s.value.length;
  function vec(a,b,h,depth){return depth===3?[a,b,h]:[a,b];}
  z.setValuesAtTimes([0,35*fd],[vec(320-11*d,176,0,n),vec(320+11*d,184,0,n)]);
  s.setValuesAtTimes([0,35*fd],[vec(108,108,100,ks),vec(116,116,100,ks)]);
 }
 function master(){
  var a=p.itemByID(m.assets.output),ctl=a&&a.layer('Dove Control'),f=ctl&&ctl.property('ADBE Effect Parade').property('M');
  ok(f&&f.matchName==='ADBE Slider Control'&&f.property(1).matchName==='ADBE Slider Control-0001','unrecognized master');
  return f.property(1);
 }
 function read(){
  var h={doc:ownDoc(),left:animation(left),right:animation(right),target:x.target};
  if(!x.target)return h;
  var env=m.envelope,mp=master(),i,z,k0,span,keys=env.managedKeys||[],count=x.samples||0;
  ok(env&&env.plan&&Math.round(count)===count&&count>=0&&count<=257,'bad sample request');
  h.control=props(mp);h.host={id:target.id,comp:c.id,uid:m.uid,source:target.source.id,name:target.name,
    comment:String(target.comment),enabled:!!target.enabled,locked:!!target.locked};
  h.env={linked:!!env.linked,plan:env.plan,tolerance:env.tolerance,bound:env.bakeErrorBound,managed:keys};
  h.peak=0;h.shoulder=0;
  for(i=1;i<=mp.numKeys;i++){
   z=h.control.keys[i-1];
   if(eq(z.t,env.plan.peak))h.peak=i;
   else if(!h.shoulder&&z.v>0)h.shoulder=i;
  }
  if(count){
   ok(mp.numKeys>1&&count>1,'cannot sample empty curve');
   h.values=[];k0=mp.keyTime(1);span=mp.keyTime(mp.numKeys)-k0;
   for(i=0;i<count;i++)h.values.push(mp.valueAtTime(k0+span*i/(count-1),false));
   ok(!mp.expressionError,'curve expression rejected');
  }
  return h;
 }
 function checkFile(f){
  ok(f.parent.fsName===trial.parent.fsName&&/^(saved|same-id|baseline|custom)\.aep$/.test(f.name)&&
    !f.alias&&f.fsName!==main.fsName&&!f.exists,'path already used or outside trial');
 }
 function wake(f){
  close();open(f);c=comp(ids.shot,' shot '+ids.kind);c.openInViewer();if(!eq(c.time,F*fd))c.time=F*fd;
  ok(c.id===ids.shot&&p.activeItem.id===ids.shot,'wrong comp after reopen');
  return ownDoc();
 }
 function edit(){
  var at=read(),z=master(),j=at.shoulder,idx=at.peak,orig,step,expected,dup,a,b,t,off;
  ok(x.guard&&at.host.id===x.guard.id&&at.host.uid===x.guard.uid&&at.control.keys.length===x.guard.count,'edit input changed');
  if(x.change==='peak'){
    ok(idx>0&&typeof x.value==='number'&&x.value>=0&&x.value<=200,'invalid native peak');
    z.setValueAtKey(idx,x.value);
  }else if(x.change==='ulp'){
    ok(j>0&&(x.sign===1||x.sign===-1),'no editable shoulder');
    orig=z.keyValue(j);a=bin(orig);step=Math.pow(2,a[1]);
    if(x.sign<0&&a[0]===8388608&&a[1]>-149)step/=2;
    expected=orig+x.sign*step;z.setValueAtKey(j,expected);
    ok(z.keyValue(j)===expected,'AE did not store requested float step');
  }else if(x.change==='type'||x.change==='bezier'){
    if(x.change==='bezier'){ok(m.envelope.linked===false&&z.numKeys>4,'expected baked keys');j=2;}
    ok(j>0,'missing native shoulder');
    z.setInterpolationTypeAtKey(j,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);
    z.setTemporalEaseAtKey(j,[new KeyframeEase(-3,40)],[new KeyframeEase(7,60)]);
    if(z.setLabelAtKey)z.setLabelAtKey(j,8);
  }else if(x.change==='disabled'){
    ok(!z.expression&&m.envelope.linked===false,'expected clean custom curve');
    z.expression='value * 0.95;';z.expressionEnabled=false;
  }else if(x.change==='text'){
    orig=String(z.expression);t=orig.indexOf(' ');
    ok(t>=0,'expected a normal expression');
    z.expression=orig.slice(0,t)+'\t'+orig.slice(t+1);
    ok(String(z.expression)!==orig&&String(z.expression).length===orig.length&&!z.expressionError,'text replacement failed');
  }else if(x.change==='enabled')z.expressionEnabled=false;
  else if(x.change==='delete'){ok(j>0,'missing deletable mirror');z.removeKey(j);}
  else if(x.change==='lock')target.locked=true;
  else if(x.change==='duplicate'){
    dup=target.duplicate();ok(dup&&dup.id!==target.id&&dup.source.id===target.source.id,'expected a real layer copy');
  }else throw Error('invalid native edit');
  var answer=read();if(dup)answer.duplicate=dup.id;return answer;
 }
 function changeSource(){
  var t=right,k,f;
  if(x.change==='start')t.startTime+=fd;
  else if(x.change==='remap'){
   ok(t.canSetTimeRemapEnabled,'time remap unavailable');t.timeRemapEnabled=true;
   k=t.property('ADBE Time Remapping');k.setValueAtTime(F*fd,(F+2)*fd);
  }else if(x.change==='nested'){
   k=t.source.layer(1);ok(k.comment.indexOf(tag)===0,'unowned nested input');
   tr(k,'Opacity').setValue(59);
  }else if(x.change==='effect'){
   f=t.property('ADBE Effect Parade').addProperty('ADBE Exposure2');
   f.property('ADBE Exposure2-0003').setValue(.25);
  }else if(x.change==='expr'){
   k=tr(t,'Opacity');k.expression='value*0.8;';ok(!k.expressionError,'source expression failure');
  }else throw Error('unknown prepared-source edit');
  return {doc:ownDoc(),id:t.id,source:t.source.id,start:t.startTime,remap:!!t.timeRemapEnabled,kind:x.change};
 }
 ok(x.tag.indexOf('OWN-')===0&&ids.kind==='owned'&&ids.right&&x.kind==='owned','unknown trial owner');
 c=comp(ids.shot,' shot '+ids.kind);
 ok(p.activeItem&&p.activeItem.id===c.id&&eq(c.time,F*fd)&&p.bitsPerChannel===8,'trial comp, time or depth changed');
 left=find(ids.left);right=find(ids.right);
 ok(left.source.id===ids.charts[0].comp&&right.source.id===ids.charts[1].comp&&
  left.comment===tag+' left '+ids.kind&&right.comment===tag+' right '+ids.kind,'wrong synthetic source pair');
 if(phase==='discard'){
  ok(!x.target&&trial.name==='baseline.aep'&&x.sourceCase===true,'only synthetic source edits may be discarded');
  return wake(trial);
 }
 guard();sourceGuard();
 if(phase==='animate'){
  ok(!x.target&&!tr(left,'Position').numKeys&&!tr(right,'Position').numKeys,'animation already present');
  animate(left,1);animate(right,-1);return read();
 }
 if(phase==='snapshot')return read();
 if(phase==='saveAs'||phase==='fork'){
  var f=new File(x.next);checkFile(f);
  if(phase==='fork'){
   ok(x.target&&!p.dirty&&f.name==='same-id.aep'&&trial.copy(f.fsName),'copy failed');return wake(f);
  }
  p.save(f);ok(is(f)&&!p.dirty,'Save As failed');return ownDoc();
 }
 if(phase==='reopen'){
  ok(x.target&&!p.dirty,'reopen requires saved trial');return wake(trial);
 }
 if(phase==='source'){
  ok(!x.target&&trial.name==='baseline.aep'&&x.sourceCase===true,'only a disposable G07 fixture may change');
  app.beginUndoGroup('Dove QA source');try{r=changeSource();}finally{app.endUndoGroup();}return r;
 }
 ok(x.target&&m&&m.uid===x.target.uid&&m.envelope,'expected a live trial instance');
 if(phase==='manual'){
  app.beginUndoGroup('Dove QA edit');try{r=edit();}finally{app.endUndoGroup();}return r;
 }
 if(phase==='fault'){
  ok(trial.name==='custom.aep'&&m.envelope.linked===false,'fault outside private curve');
  app.beginUndoGroup('Dove QA isolated rollback');
  try{r=privateWriter(g,target,x.fault);}
  finally{app.endUndoGroup();}
  return {outcome:r,after:read()};
 }
 if(phase==='undo'||phase==='redo'){
  ok(x.anchor&&x.anchor.id===target.id&&x.anchor.uid===m.uid,'unguarded history operation');
  u=app.findMenuCommandId(String.fromCharCode(26080,27861,25764,28040));
  q=app.findMenuCommandId(String.fromCharCode(26080,27861,37325,20570));
  ok((!u||u===16)&&(!q||q===2035),'unexpected menu commands');
  c.openInViewer().setActive();app.executeCommand(phase==='undo'?16:2035);return ownDoc();
 }
 throw Error('unknown trial phase');
}
function source(args,writer){
 let text=base.source(args);if(args.op!=='owned')return text;
 // No chart construction or export takes place inside a native key
 // observation. Keep the CEP string below the old 32k script boundary.
 for(const [lo,hi]of [['function stamp(l,key)','function sourceGuard()'],['function properties(f)','function restore()']]){
  const i=text.indexOf(lo),j=text.indexOf(hi,i);A.ok(i>0&&j>i);text=text.slice(0,i)+text.slice(j);
 }
 const needle="if(x.op==='restore')result=restore();";A.equal(text.split(needle).length,2);
 let body=ownTrial.toString();
 if(args.rotoOwner&&['saveAs','oldSnapshot','oldChange'].includes(args.phase)){
  const anchor='guard();sourceGuard();';
  A.equal(body.split(anchor).length,2);
  body=body.replace(anchor,()=> 'return ('+require('./ownership-roto.cjs').trialAction.toString()+')();');
 }
 if(args.phase==='fault'){
  const code=writer||fault.build();A.equal(args.writer,code.sha);
  body=body.replace('privateWriter(g,target,x.fault)',()=>'('+code.body+')(g,target,x.fault)');
 }
 return text.replace(needle,()=>needle+"else if(x.op==='owned')result=("+body+")();").replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={source,ownTrial};

