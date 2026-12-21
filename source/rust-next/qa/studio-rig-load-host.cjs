'use strict';
// ES3. Inside an identified, disposable chart project only. No file writes,
// rendering, viewer operations or changes to render preferences. The project
// coordinator owns the close/reopen, including after a known failed call.
function host(x){
 var p=app.project,g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'];
 if(!p||!g||!g.DoveJSON)return 'missing validation engine';
 var J=g.DoveJSON,ids=x.ids,tag=x.tag,shot,plate,s=x.shell,active,hidden,input,seed,blank,bare;
 var record={},steps=[],names=['empty','four','clear','slot','copy','early','late'],fx='ADBE Effect Parade';
 var tm=36/30,pw=640,ph=360,prior,selected,first,wall=0,serial=0;
 function ok(v,m){if(!v)throw Error(m);}
 function close(a,b){return Math.abs(a-b)<.00001;}
 function now(){return (new Date()).getTime();}
 function memory(){try{return Number(app.memoryInUse)||0;}catch(e){return 0;}}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,workingSpace:String(p.workingSpace||''),
   linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering,available:typeof app.disableRendering==='boolean',
   disabled:app.disableRendering===true,bytes:memory()};
 }
 function tick(key){var n=$.hiresTimer;ok(typeof n==='number'&&isFinite(n)&&n>=0,'clock');steps.push([key,n]);}
 function start(){var discard=$.hiresTimer;wall=now();}
 function safe(){
  ok(x.profile==='load'&&p.file&&p.file.fsName===(new File(x.trial)).fsName&&g.DoveContent===x.content&&
    x.session===g.DoveSession&&g.DoveRustHost.epoch()===x.epoch&&x.initial===false&&app.disableRendering===false&&
    p.bitsPerChannel===8&&!p.renderQueue.rendering&&ids.kind==='rig'&&tag&&p.activeItem&&p.activeItem.id===ids.shot,'trial scope drift');
 }
 function get(id,key){
  var q=p.itemByID(id);
  ok(q&&q instanceof CompItem&&q.comment===tag+' '+key&&q.width===pw&&q.height===ph&&
    close(q.duration,tm)&&close(q.frameDuration,1/30),'comp '+key);return q;
 }
 function make(key){
  var a=p.items.addComp(tag+' '+key,pw,ph,1,tm,30);a.comment=tag+' '+key;return a;
 }
 function addFX(l,k){
  var q=l.property(fx).addProperty(k);ok(q&&q.matchName===k,'effect '+k);return q;
 }
 function four(c,rich){
  var k,l;
  ok(c.numLayers===0,'new precomp must be empty');
  for(k=0;k<4;k++){
   l=c.layers.add(plate);l.audioEnabled=false;l.name=['Controls','Side A','Side B','Post'][k];
   l.enabled=k!==0;l.adjustmentLayer=k===3;
   if(rich){
    if(k===0){
     addFX(l,'ADBE Slider Control').name='P';addFX(l,'ADBE Slider Control').name='E';
     addFX(l,'ADBE Slider Control').name='G';addFX(l,'ADBE Slider Control').name='M';
    }else if(k===1||k===2){
     addFX(l,'ADBE Turbulent Displace');addFX(l,'ADBE Displacement Map');addFX(l,'ADBE Gaussian Blur 2');
    }else{
     addFX(l,'ADBE Glo2');addFX(l,'ADBE Glo2');addFX(l,'ADBE Tile');addFX(l,'ADBE Geometry2');
    }
   }
  }
 }
 function verifyComp(c,kind){
  var i,l,n=kind===0?0:4,counts=[4,3,3,4],match=[['ADBE Glo2','ADBE Glo2','ADBE Tile','ADBE Geometry2'],
   ['ADBE Turbulent Displace','ADBE Displacement Map','ADBE Gaussian Blur 2'],
   ['ADBE Turbulent Displace','ADBE Displacement Map','ADBE Gaussian Blur 2'],
   ['ADBE Slider Control','ADBE Slider Control','ADBE Slider Control','ADBE Slider Control']],k,e;
  ok(c.numLayers===n,'precomp layer count '+c.id+' '+c.comment+' actual '+c.numLayers+' expected '+n+' kind '+kind);
  for(i=0;i<n;i++){
   l=c.layer(i+1);e=l.property(fx);
   ok(l.source&&l.source.id===plate.id&&l.enabled===(i!==3)&&l.adjustmentLayer===(i===0)&&
     !l.audioEnabled&&e.numProperties===(kind===2?counts[i]:0),'precomp source');
   if(kind===2)for(k=0;k<counts[i];k++)ok(e.property(k+1).matchName===match[i][k],'precomp effect order');
  }
 }
 function checkHost(l,id,asset,key){
  ok(l&&l.id===id&&l.source&&l.source.id===asset&&l.comment===tag+' '+key&&!l.audioEnabled&&
   l.enabled&&!l.solo&&!l.locked&&!l.parent&&l.collapseTransformation&&l.property(fx).numProperties===0,'host '+key);
 }
 function validate(parent,idx,full){
  var n=s.rows.length,k,rec,item,j,group=idx?'b':'a';
  ok(parent.numLayers===n+2,'unexpected additional layers');
  checkHost(parent.layer(n+1),s.slots[idx],s.empty,'slot '+group);
  for(k=0;k<n;k++){
   rec=s.rows[k];checkHost(parent.layer(n-k),rec.links[idx],rec.sources[rec.kind],'host '+group+' '+k);
   if(full)for(j=0;j<3;j++){
    item=get(rec.sources[j],'prior '+k+' '+j);verifyComp(item,j);
   }
  }
 }
 function belongs(full){
  var l,n;
  safe();shot=get(ids.shot,'shot rig');plate=get(ids.charts[0].comp,'A rig');
  ok(shot&&close(shot.time,18/30)&&plate.numLayers===1&&plate.layer(1).id===ids.charts[0].layers[0][0]&&
   plate.layer(1).comment===tag+' slate'&&plate.layer(1).source.id===ids.charts[0].layers[0][1]&&
   plate.layer(1).enabled&&plate.layer(1).property(fx).numProperties===0,'chart changed');
  l=shot.layer(shot.numLayers);
  ok(l.id===ids.left&&l.source.id===plate.id&&l.enabled&&l.comment===tag+' left rig'&&!l.selected,'sentinel changed');
  if(!s){
   ok(!x.seed&&p.numItems===x.items&&shot.numLayers===1,'unexpected chart');return;
  }
  ok(s.rich===x.seed&&s.rows&&s.rows.length<=29&&p.numItems===x.items+4+3*s.rows.length,'project item count');
  blank=get(s.empty,'empty');bare=get(s.bare,'bare');seed=get(s.rich,'rich');
  verifyComp(blank,0);verifyComp(bare,1);verifyComp(seed,2);
  hidden=get(s.hidden,'hidden');
  l=hidden.layer(hidden.numLayers);
  ok(l.id===s.sentinel&&l.source.id===plate.id&&l.comment===tag+' hidden sentinel','hidden sentinel');
  validate(shot,0,full);validate(hidden,1,false);
 }
 function setHost(l,key){
  l.comment=tag+' '+key;l.startTime=0;l.audioEnabled=false;l.collapseTransformation=true;
  l.selected=false;return l.id;
 }
 function buildSeed(){
  ok(!s&&!x.seed,'already seeded');start();
  blank=make('empty');bare=make('bare');seed=make('rich');hidden=make('hidden');
  var sentinel=hidden.layers.add(plate);sentinel.comment=tag+' hidden sentinel';sentinel.selected=false;tick('templates');
  four(bare,false);tick('plainLayers');four(seed,true);tick('richLayers');
  s={empty:blank.id,bare:bare.id,rich:seed.id,hidden:hidden.id,rows:[],sentinel:sentinel.id,slots:[]};
  s.slots.push(setHost(shot.layers.add(blank),'slot a'));tick('reserveActive');
  s.slots.push(setHost(hidden.layers.add(blank),'slot b'));tick('reserveHidden');
  x.seed=seed.id;record.id=s.rich;record.variant='loadSeed';record.workUs=steps[2][1];
 }
 function grow(){
  var k,j,rec,src=[blank,bare,seed],c,l;
  ok(x.from===s.rows.length&&x.to<=29&&x.to>x.from&&x.to-x.from<=5,'populate range');
  start();
  for(k=x.from;k<x.to;k++){
   rec={sources:[],links:[],kind:2};
   for(j=0;j<3;j++){
    c=src[j].duplicate();c.comment=tag+' prior '+k+' '+j;rec.sources.push(c.id);
   }
   tick('sources');
   l=shot.layers.add(c);tick('addActive');rec.links.push(setHost(l,'host a '+k));tick('setupActive');
   l=hidden.layers.add(c);tick('addHidden');rec.links.push(setHost(l,'host b '+k));tick('setupHidden');
   s.rows.push(rec);
  }
  record.id=s.rows[x.to-1].links[0];
 }
 function switchSource(){
  var k,j,c,n=s.rows.length,r,l;
  ok(x.from>=0&&x.to<=n&&x.to>x.from&&x.to-x.from<=5&&(x.kind===0||x.kind===1||x.kind===2),'source range');
  start();
  for(k=x.from;k<x.to;k++){
   r=s.rows[k];ok(r.kind!==x.kind,'already switched');
   c=get(r.sources[x.kind],'prior '+k+' '+x.kind);
   for(j=0;j<2;j++){
    l=(j?hidden:shot).layer(n-k);l.replaceSource(c,false);tick(j?'replaceHidden':'replaceActive');
   }
   r.kind=x.kind;
  }
  record.id=++serial;
 }
 function setSelection(parent,pick){
  var j,l,n=parent.numLayers;
  for(j=1;j<n;j++){l=parent.layer(j);if(l.selected!==!!(pick&&j===1))l.selected=!!(pick&&j===1);}
  ok(!parent.layer(n).selected,'sentinel selected');
 }
 function countSelection(parent){
  var k,sum=0;
  for(k=1;k<=parent.numLayers;k++)if(parent.layer(k).selected)sum++;
  return sum;
 }
 function test(){
  var i,key=x.method,n=s.rows.length,idx=x.viewer==='active'?0:1,parent=idx?hidden:shot;
  var slot=parent.layer(n+1),target=null,l=null,own=0,change=false,method=-1,after,begin=now();
  for(i=0;i<names.length;i++)if(names[i]===key)method=i;
  ok(method>=0&&(x.viewer==='active'||x.viewer==='hidden')&&n===x.count&&n>=1,'wrong case');
  for(i=0;i<n;i++)ok(s.rows[i].kind===x.kind,'prior source differs');
  target=make('test '+x.index);
  try{
   setSelection(parent,true);record.beforeSelection=countSelection(parent);
   ok(record.beforeSelection===1,'selection not established');
   if(key==='clear'){start();setSelection(parent,false);tick('deselect');}
   record.atStartSelection=countSelection(parent);
   ok(record.atStartSelection===(key==='clear'?0:1),'selection not set');
   start();
   if(key!=='empty'&&key!=='late'){four(target,key==='early');tick('decorate');}
   if(key==='slot'||key==='copy'){
    if(key==='copy'){
     l=slot.duplicate();tick('duplicate');own=l.id;
     ok(own!==slot.id&&l.source.id===blank.id&&parent.numLayers===n+3,'copy identity');
    }else{l=slot;change=true;}
    l.replaceSource(target,false);tick('replaceSource');
   }else{
    l=parent.layers.add(target);tick('addHost');own=l.id;
   }
   if(key==='late'){four(target,true);tick('decorate');}
   l.audioEnabled=false;l.startTime=0;
   if(!l.collapseTransformation)l.collapseTransformation=true;
   tick('hostFlags');
   record.wallMs=now()-wall;
   record.afterSelection=countSelection(parent);
   record.indexInParent=l.index;
   ok(l.source.id===target.id&&l.collapseTransformation&&!l.audioEnabled&&l.enabled&&!l.locked&&
    parent.numLayers===n+(change?2:3)&&l.id===(change?slot.id:own),'wrong target');
   // Explicit branches for ExtendScript. Empty probes must stay empty.
   if(key==='empty')verifyComp(target,0);
   else if(key==='early'||key==='late')verifyComp(target,2);
   else verifyComp(target,1);
   record.id=target.id;
  }finally{
   safe();ok(target&&target.id!==blank.id&&target.id!==seed.id&&target.id!==bare.id&&
     target.id!==parent.id&&target.comment===tag+' test '+x.index,'wrong test comp');
   var discard=$.hiresTimer;
   if(change){
    ok(l&&l.id===s.slots[idx]&&l.source&&(l.source.id===target.id||l.source.id===blank.id),'slot changed');
    if(l.source.id!==blank.id)l.replaceSource(blank,false);
   }else if(own){
    ok(l&&l.id===own&&l.id!==s.slots[idx]&&l.id!==ids.left&&l.id!==s.sentinel&&
      l.source&&(l.source.id===target.id||(key==='copy'&&l.source.id===blank.id)),'new layer changed');
    l.remove();
   }
   setSelection(parent,false);ok(parent.numLayers===n+2,'failed to release host');
   target.remove();record.cleanupUs=$.hiresTimer;
  }
  record.elapsedMs=now()-begin;
 }
 function run(){
  var i,at=now(),sum=0;
  belongs(false);
  ok(x.disable===false&&(x.op==='seed'||(x.op==='row'&&s)),'bad operation');
  record={variant:x.variant,disable:false,steps:steps,memBefore:memory(),id:0,vr:false};
  if(x.op==='seed')buildSeed();
  else if(x.variant==='grow')grow();
  else if(x.variant==='change')switchSource();
  else if(x.variant==='probe')test();
  else throw Error('unknown workload');
  if(x.variant==='grow'||x.variant==='change')record.id=x.index;
  record.elapsedMs=now()-at;
  for(i=0;i<steps.length;i++)sum+=steps[i][1];
  record.us=sum;record.shape=[640,360,4,14];record.shell=s;record.memAfter=memory();
  belongs(x.op==='seed');record.doc=doc();return record;
 }
 try{
  if(x.op==='status')record=doc();
  else if(x.op==='check'){belongs(true);record=doc();}
  else record=run();
  return J.stringify({ok:true,data:record});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,steps:steps,doc:doc()});}
}
function source(x){
 return ('('+host.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={host,source};
