'use strict';
// Controlled, offline-source-bound experiment. No mutation of the loaded plug-in.
// Candidate injection is lexical and only affects verified temporary comps.
const {A,fs,path,child}=require('./legacy-plan.cjs'),{createHash}=require('node:crypto');
const bpc=require('./legacy-bpc-host.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {signal,flags}=require('./legacy-chart-prism-finish.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
const body=require('./legacy-prism8n-source.cjs');
const digest=s=>createHash('sha256').update(s).digest('hex'),expected='561a54452f6ac97d2474d873b7e520f70b0b4db29818fe4219555afd93903d54';
const profiles={raw:[0,0,100,0,0,.5],evup:[0,0,100,1,0,.5],evdown:[0,0,100,-1,0,.5],right:[0,0,100,0,15,.25],
 left:[0,0,100,0,15,.75],idle:[0,0,100,0,0,.5],red:[75,0,100,0,0,.5],blue:[75,0,100,0,0,.5],both:[75,0,100,0,0,.5],
 lens:[0,85,100,0,0,.5],partial:[75,0,17.5,0,0,.5],off:[75,0,0,0,0,.5],again:[0,0,100,0,0,.5],
 prior:[75,0,100,0,0,.5],after:[75,0,100,0,0,.5],priorbase:[0,0,100,0,0,.5],afterbase:[0,0,100,0,0,.5]};
function candidate(group){
 A.equal(digest(body),expected);
 const alpha=true;
 let src=body
 .replace('T.setE(T.opacity(list[i]),code);T.on(list[i],true);',
  "T.setE(T.opacity(list[i]),base+'b>0?100:0;');\n"+
  "            T.setE(props(list[i]).property(1).property(i===1?'ADBE Exposure2-0009':'ADBE Exposure2-0019'),code.slice(0,-1)+'/100;');\n"+
  "            T.on(list[i],true);");
 if(alpha)src=src.replaceAll('TrackMatteType.LUMA','TrackMatteType.ALPHA')
 .replace('set(z,13,0);limit(q);',
  "set(z,13,0);limit(q);\n                z=T.fx(q,'ADBE Shift Channels','Dove Matte Alpha');set(z,1,2);set(z,2,2);set(z,3,3);set(z,4,4);");
 A.ok(src.includes('code.slice(0,-1)'));A.equal(src.includes('Dove Matte Alpha'),alpha);
 // This affects the two private, positive difference signals alone.
 // Test whether half-code interpolation can be neutralized in AE's
 // 16-bit path with inverse gains prior to the alpha transfer.
 let pair=[];
 if(group==='prism8k-matrix'){
  for(const mul of [50,200]){
   pair.push("z=T.fx(q,'ADBE CHANNEL MIXER','Dove Signal "+mul+"');");
   for(let i=0;i<3;i++)for(let j=0;j<4;j++)pair.push('set(z,'+(1+i*4+j)+','+(i===j?mul:0)+');');
   pair.push('set(z,13,0);');
  }
 }else{
  const ev=group==='prism8k-double'?2:1;
  for(const stops of [-ev,ev]){
   pair.push("z=T.fx(q,'ADBE Exposure2','Dove Signal "+stops+"');set(z,1,1);set(z,22,1);set(z,3,"+stops+");set(z,4,0);");
  }
 }
 src=src.replace('set(z,13,0);limit(q);',()=> 'set(z,13,0);limit(q);\n                '+pair.join(''));
 A.ok(src.includes('Dove Signal '));
 return src;
}
function options(group){
 A.ok(/^prism8k(?:-matrix|-double)?$/.test(group));
 return {group,depths:[16],modes:['half','edge','window'],methods:['raw','red','blue','both','lens','partial','off','again'],
  version:8,hash:digest(candidate(group))};
}

function count(plan,i){
 const used=plan.methods.slice(0,i);
 return used.includes('red')?8:used.includes('evup')?1:0;
}
function tick(method){return method.startsWith('prior')?17:method.startsWith('after')?19:18;}
function key(x){return ['h8',x.beforeBits,x.surface,x.method].join('-');}
function source(x){
 A.ok(x.target===null);A.ok(['status','create','restore','check','depth','prismFinish','prismFinishEnd'].includes(x.op));
 const stem=bpc.source(x);
 if(x.op!=='prismFinish'&&x.op!=='prismFinishEnd')return stem;
 const plan=options(x.survey),last=x.op==='prismFinishEnd',i=last?plan.methods.length:plan.methods.indexOf(x.method);
 A.ok(last?x.method==='end':i>=0);
 A.ok(plan.depths.includes(x.beforeBits)&&plan.modes.includes(x.surface));A.ok(x.surface!=='signed'||x.beforeBits===32);
 A.equal(x.frame,18);A.equal(x.tick,tick(x.method));A.deepEqual(x.values,profiles[x.method]||null);
 A.equal(x.version,8);A.equal(x.hash,plan.hash);
 A.ok(x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
 if(i===0)A.equal(x.before,null);
 else{
  const b=x.before;A.equal(b.epoch,x.epoch);A.equal(b.hash,x.hash);A.equal(b.surface,x.surface);A.equal(b.bits,x.beforeBits);
  A.equal(b.method,plan.methods[i-1]);A.equal(b.plate,x.ids.shot);A.equal(b.chart,x.ids.chart);
  A.ok(b.graph>0&&b.comp>0&&b.comp!==b.graph&&b.art>0&&b.bytes>48);
  A.equal(path.basename(b.output),key({...x,method:b.method})+'.png');
  A.equal(path.resolve(path.dirname(b.output)).toLowerCase(),path.resolve(x.proof).toLowerCase());
  A.equal(b.rig?.layers?.length||0,count(plan,i));
 }
 if(last)A.ok(!x.output);
 else A.equal(path.resolve(x.output).toLowerCase(),path.resolve(x.proof,key(x)+'.png').toLowerCase());
 const end='})($.global.__DoveBoot || $.global);';A.equal(body.split(end).length,2);
 const isolated=candidate(plan.group).replace(end,'})(local);');
 A.doesNotMatch(isolated,/\$\.global|\b(?:app|File|Folder|system|eval)\b|selfChannel|\.setValue\([^)]*\.index|\.sampleImage\(/);
 const trial=experiment.toString().replace('/*CANDIDATE*/',()=>isolated);
 A.ok(trial.includes('g.DoveFinish51={'));A.doesNotMatch(trial,/\/\*CANDIDATE\*\//);
 const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
 return stem.replace(anchor,()=>"if(x.op==='prismFinish'||x.op==='prismFinishEnd')result=("+trial+')(x,g,p,c,chart,guard);else '+anchor)
  .replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
function experiment(x,g,p,c,chart,guard){
 function ok(v,e){if(!v)throw Error(e);}
 function same(a,b){return Math.abs(a-b)<.00001;}
 var before=x.before,done=x.op==='prismFinishEnd',signed=x.surface==='signed',win=x.surface==='window';
 var token=x.tag+' h8 '+x.beforeBits+' '+x.surface,ou,d,art,src,feed,post,host,under=null,meter=null,mask,shape,f,ctl,mf;
 var output,folder,held=g.DoveFinish51,tools=g.DoveBridge.tools,local={DoveBridge:{tools:tools}};
 var root='ADBE Effect Parade',i,z,list=[],bindings=[],steps=[],targets=[],geometry=[],matrices=[],activeIds=[],offsets=[];
 ok(!tools.journal.open()&&c.id===x.ids.shot&&c.numLayers===1&&chart.id===x.ids.chart&&x.target===null,'wrong test context');
 ok(x.frame===18&&x.beforeBits===p.bitsPerChannel&&x.surface!=='ramp'&&(!signed||p.bitsPerChannel===32),'wrong depth');
 ok(x.version===8&&x.hash&&x.tick>=17&&x.tick<=19,'wrong optical version or time');
 /*CANDIDATE*/
 ok(local.DoveFinish51&&held===g.DoveFinish51&&held!==local.DoveFinish51,'candidate is not isolated');
    if(!done){
        output=new File(x.output);folder=new Folder(x.proof);
        ok(folder.exists&&output.parent.fsName===folder.fsName&&!output.exists&&/^[a-z0-9-]+\.png$/.test(output.name),'unavailable output');
    }
    function make(label){
        var v=p.items.addComp(token+label,384,192,1,36/30,30);
        v.comment=token+label;v.resolutionFactor=[1,1];v.time=18/30;return v;
    }
    function verifyComp(v,label){
        ok(v instanceof CompItem&&v.id!==chart.id&&v.id!==c.id&&v.name===token+label&&v.comment===token+label&&
            v.width===384&&v.height===192&&same(v.frameDuration,1/30)&&same(v.duration,36/30)&&same(v.pixelAspect,1)&&
            v.resolutionFactor[0]===1&&v.resolutionFactor[1]===1,'wrong survey comp '+label);
    }
    function verifyLayer(o,id,index,label,source,active,adj,opacity,effects){
        var l=o.layer(index),a=tools.opacity(l);
        ok(id===l.id&&l.source.id===source&&l.comment===token+label&&l.containingComp.id===o.id&&
            !l.locked&&!l.parent&&!l.solo&&!l.guideLayer&&!l.threeDLayer&&!l.motionBlur&&
            l.enabled===active&&l.adjustmentLayer===adj&&l.property(root).numProperties===effects&&
            same(l.inPoint,0)&&same(l.startTime,0)&&same(l.outPoint,36/30)&&same(l.stretch,100)&&
            same(a.value,opacity)&&a.numKeys===0&&!a.expression&&!l.timeRemapEnabled,'wrong survey layer '+label);
        return l;
    }
    function tag(l,label){
        l.comment=token+label;l.name=l.comment;l.motionBlur=false;
        l.inPoint=0;l.startTime=0;l.outPoint=36/30;return l;
    }
 function ensure(){
  ok(!tools.journal.open()&&held===g.DoveFinish51&&!p.renderQueue.rendering,'host changed');
  if(!p.activeItem||p.activeItem.id!==c.id){
   var allowed=!p.activeItem||p.activeItem.id===ou.id||p.activeItem.id===d.id||p.activeItem.id===art.id;
   if(!allowed&&state.finish51&&state.finish51.branch)for(var j=0;j<3;j++)
      if(p.activeItem.id===state.finish51.branch.comps[j].id)allowed=true;
   ok(allowed,'external viewer');c.openInViewer().setActive();
  }
  guard();
 }
 function surface(){
  var alpha=win?17.5:(x.surface==='half'?50:100),w=signed?1:0,u=win?1:0,b=before;
  verifyComp(ou,' out');verifyComp(d,' screen');verifyComp(art,' art');
  ok(art.id!==ou.id&&art.id!==d.id&&art.numLayers===1,'wrong colour input');
  ok(ou.id!==d.id&&d.numLayers===1+u+w&&ou.numLayers===(state.finish51?state.finish51.layers.length:0)+3,'unexpected trial layer count');
  src=verifyLayer(art,b?b.source:src.id,1,' source',chart.id,true,false,alpha,0);
  feed=verifyLayer(ou,b?b.feed:feed.id,ou.numLayers-1,' feed',art.id,true,false,100,0);
  post=verifyLayer(ou,b?b.post:post.id,ou.numLayers-2,' post',b?b.white:post.source.id,false,true,100,0);
  ctl=verifyLayer(ou,b?b.ctl:ctl.id,ou.numLayers,' control',post.source.id,false,false,100,1);
  f=ctl.property(root).property(1);
  ok(ctl.name==='Dove Control'&&f.matchName==='ADBE Slider Control'&&f.name==='M','wrong control');
  mf=f.property(1);ok(!mf.expression&&!mf.numKeys,'edited control');
        ok(post.name==='Dove · 后期'&&post.source.width===384&&post.source.height===192,'wrong post carrier');
        var white=post.source.mainSource.color;
        ok(white&&same(white[0],1)&&same(white[1],1)&&same(white[2],1),'unexpected post color');
        mask=src.property('ADBE Mask Parade');
        ok(mask.numProperties===(x.surface==='edge'?1:0),'wrong input mask');
        if(x.surface==='edge')ok(mask.property(1).name===token+' edge'&&mask.property(1).maskMode===MaskMode.ADD,'input matte changed');
        host=verifyLayer(d,b?b.host:host.id,w+1,' host',ou.id,true,false,100,0);
        ok(host.collapseTransformation,'wrong host transform');
        if(win)under=verifyLayer(d,b?b.under:under.id,d.numLayers,' background',chart.id,true,false,100,0);
        if(signed){
            meter=verifyLayer(d,b?b.meter:meter.id,1,' meter',post.source.id,true,true,100,1);
            f=meter.property(root).property(1);
            ok(f.enabled&&f.matchName==='ADBE Exposure2'&&f.property('ADBE Exposure2-0022').value===1&&
                same(f.property('ADBE Exposure2-0004').value,0.5)&&same(f.property('ADBE Exposure2-0003').value,0),'wrong signed offset');
        }
    }
 var state={assets:{stamp:token,extra:[]},window:[12/30,24/30],peak:18/30,cut:18/30,envelope:true},k;
 if(before){
  ok(before.epoch===x.epoch&&before.bits===p.bitsPerChannel&&before.hash===x.hash&&before.plate===c.id&&
     before.chart===chart.id&&before.comp!==before.graph&&before.surface===x.surface,'wrong calibration receipt');
  d=p.itemByID(before.comp);ou=p.itemByID(before.graph);art=p.itemByID(before.art);
  state.finish51=before.rig;state.assets.extra=before.extra;
  var prior=new File(before.output);
  ok(prior.exists&&prior.length===before.bytes&&prior.parent.fsName===new Folder(x.proof).fsName,'incomplete prior frame');
 }else{
  ok(x.method==='raw'&&!done,'missing baseline');
  ou=make(' out');d=make(' screen');art=make(' art');
  src=tag(art.layers.add(chart),' source');
  feed=tag(ou.layers.add(art),' feed');
        if(win||x.surface==='half')tools.opacity(src).setValue(win?17.5:50);
        if(x.surface==='edge'){
            mask=src.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');mask.name=token+' edge';
            shape=new Shape();shape.vertices=[[48,-192],[336,-192],[336,384],[48,384]];
            shape.inTangents=[[0,0],[0,0],[0,0],[0,0]];shape.outTangents=[[0,0],[0,0],[0,0],[0,0]];shape.closed=true;
            mask.property('ADBE Mask Shape').setValue(shape);mask.property('ADBE Mask Feather').setValue([3,3]);mask.maskMode=MaskMode.ADD;
        }
        post=tag(ou.layers.addSolid([1,1,1],token+' white',384,192,1,36/30),' post');
        post.name='Dove · 后期';post.adjustmentLayer=true;post.enabled=false;
     ctl=tag(ou.layers.add(post.source),' control');ctl.enabled=false;ctl.name='Dove Control';ctl.moveToEnd();tools.fx(ctl,'ADBE Slider Control','M');
        if(win)under=tag(d.layers.add(chart),' background');
        host=tag(d.layers.add(ou),' host');host.collapseTransformation=true;
        if(signed){
            meter=tag(d.layers.add(post.source),' meter');meter.adjustmentLayer=true;
            f=tools.fx(meter,'ADBE Exposure2','Meter offset');
            f.property('ADBE Exposure2-0022').setValue(1);
            f.property('ADBE Exposure2-0003').setValue(0);
            f.property('ADBE Exposure2-0004').setValue(0.5);
        }
    }
 k={out:ou,mf:true,folder:ou.parentFolder,finishPicture:{id:art.id,start:0}};surface();ensure();
 function single(method,restore){
  var index=0;
  if(method==='red')index=3;
  if(method==='blue')index=2;
  if(!index)return;
  var rig=state.finish51,l=ou.layer(index),a=l.property(root).property(1);
  ok(rig&&rig.version===8&&rig.layers.length===8&&rig.out===ou.id&&rig.layers[index-1].id===l.id&&
    l.comment===rig.layers[index-1].tag&&l.adjustmentLayer&&l.enabled===!restore&&!l.locked&&
    l.source.id===post.source.id&&l.index<post.index&&a.matchName==='ADBE Exposure2'&&
    l.hasTrackMatte&&l.trackMatteLayer.id===ou.layer(index+2).id,'wrong component toggle');
  l.enabled=restore;
  ok(l.enabled===restore,'failed component toggle');
 }
 if(before){
  ok(same(mf.value,before.master),'master changed');
  if(state.finish51){
   ok(state.finish51.version===8&&state.finish51.out===ou.id,'wrong prior version');
   single(before.method,true);local.DoveFinish51.guard(state,k);
  }
 }
 if(done){
  ok(before.method==='again'&&state.finish51&&!ou.layer(1).enabled&&
    (state.finish51.layers.length===1||!ou.layer(2).enabled),'not switched off');
  ensure();return {closed:true,epoch:x.epoch,comp:d.id,graph:ou.id,hash:x.hash,source:src.id,plate:c.id};
 }
 var rgb=x.values[0],lens=x.values[1],amplitude=x.values[2],ev=x.values[3],roll=x.values[4],active=!!(rgb||lens),q={};
 var spec={finishHighlights:active?1:0,rgb:rgb,lensCA:lens,finishExposure:ev,finishRoll:roll};
 if(active)spec._finishHighlights=[1,1,.022,.008,3.4,1.25,160,48];
 if(ev)spec._finishExposure=[1,ev,Math.pow(2,ev)];
 if(roll)spec._finishRoll=[1,roll,roll*Math.PI/180,Math.abs(roll)*.45];
 local.DoveFinish51.clean(spec,q);q.rgb=rgb;q.lensCA=lens;
 mf.setValue(amplitude);
 local.DoveFinish51.write(state,k,q,post,String(x.values[5]),'(thisComp.layer("Dove Control").effect("M")(1)/100)');
 local.DoveFinish51.guard(state,k);surface();
 var rig=state.finish51,exposure=0,angle=0,zoom=100;
 function rendered(p){
  var v=p.valueAtTime(x.tick/30,false);
  ok(!String(p.expressionError||'')&&p.expressionEnabled,'bad gain expression '+p.matchName);return v;
 }
 if(rig){
  for(i=0;i<rig.layers.length;i++){
   z=ou.layer(i+1);
   ok(z.id===rig.layers[i].id&&z.index<post.index&&z.containingComp.id===ou.id,'wrong signal id');
   list.push(z.id);targets.push(z.enabled);
  }
  var motion=ou.layer(1).property(root);
  ok(motion.numProperties===3&&motion.property(1).matchName==='ADBE Exposure2'&&
    motion.property(3).matchName==='ADBE Geometry2','wrong motion controls');
  if(ev)exposure=rendered(motion.property(1).property('ADBE Exposure2-0003'));
  if(roll){
   angle=rendered(motion.property(3).property('ADBE Geometry2-0007'));
   zoom=rendered(motion.property(3).property('ADBE Geometry2-0003'));
  }
  if(rig.branch){
  ok(rig.branch.input.id===art.id&&rig.branch.input.start===0&&state.assets.extra.length===3&&
   ou.layer(7).source.layer(1).source.id===art.id,'wrong colour feed');
  var n,v,srcComp,side,trans,idx,collector,mt,fx,set,ex;
  for(idx=2;idx<=3;idx++){
   collector=ou.layer(idx);mt=ou.layer(idx+2);fx=mt.property(root);set=fx.property(1);
   ex=collector.property(root).property(1);
   ok(fx.numProperties===6&&set.matchName==='ADBE Set Channels'&&fx.property(2).matchName==='ADBE CHANNEL MIXER'&&
    fx.property(3).matchName==='ADBE Easy Levels2'&&collector.adjustmentLayer&&collector.blendingMode===BlendingMode.NORMAL&&
    ex.matchName==='ADBE Exposure2'&&collector.hasTrackMatte&&collector.trackMatteLayer.id===mt.id&&
    mt.isTrackMatte&&collector.trackMatteType===TrackMatteType.ALPHA&&!mt.enabled,'wrong collector');
   ok(ex.property('ADBE Exposure2-0001').value===2&&ex.property('ADBE Exposure2-0022').value===1&&
      ex.property('ADBE Exposure2-0014').value===0&&
      ex.property(idx===2?'ADBE Exposure2-0019':'ADBE Exposure2-0009').value===0,'unexpected inactive component');
   var low=fx.property(4),up=fx.property(5),gate=fx.property(6);
   ok(gate.matchName==='ADBE Shift Channels'&&gate.property(1).value===2,'wrong matte channel');
   if(x.survey==='prism8k-matrix'){
    ok(low.matchName==='ADBE CHANNEL MIXER'&&up.matchName===low.matchName&&
       low.property(1).value===50&&up.property(1).value===200,'missing inverse matrix pair');
   }else{
    var evCount=x.survey==='prism8k-double'?2:1;
    ok(low.matchName==='ADBE Exposure2'&&up.matchName===low.matchName&&
       low.property('ADBE Exposure2-0003').value===-evCount&&up.property('ADBE Exposure2-0003').value===evCount,'missing inverse offset pair');
   }
   offsets.push(active?rendered(ex.property(idx===2?'ADBE Exposure2-0009':'ADBE Exposure2-0019')):0);
   for(n=1;n<=9;n++){
    v=set.property('ADBE Set Channels-000'+n).value;
    ok(v===[6,1,7,2,8,3,0,4,0][n-1],'wrong channel input');
    if(n%2===1&&n<7)ok(v>mt.index&&ou.layer(v).id!==mt.id&&!ou.layer(v).enabled,'unsafe input');
    bindings.push(v);
   }
   var weights=idx===2?[100,-100,0,0]:[0,-100,100,0],mix=fx.property(2),value;
   for(n=1;n<=12;n++){
    value=mix.property(n).value;ok(value===weights[(n-1)%4],'incorrect colour coefficient');matrices.push(value);
   }
   steps.push(active?rendered(tools.opacity(collector)):0);
  }
  if(active)for(n=0;n<3;n+=2){
   srcComp=ou.layer(6+n).source;side=srcComp.layer(1);trans=side.property('ADBE Transform Group');
   ok(srcComp.id===rig.branch.comps[n].id&&side.source.id===ou.layer(7).source.id,'wrong transform source');
   geometry.push({position:rendered(trans.property('ADBE Position')),scale:rendered(trans.property('ADBE Scale'))});
  }
  }
  single(x.method,false);
  for(i=0;i<rig.layers.length;i++)if(ou.layer(i+1).enabled)activeIds.push(ou.layer(i+1).id);
 }
 ensure();d.saveFrameToPng(x.tick/30,output);
 return {epoch:x.epoch,bits:p.bitsPerChannel,method:x.method,surface:x.surface,hash:x.hash,graph:ou.id,comp:d.id,art:art.id,
  offsets:offsets,matrices:matrices,activeIds:activeIds,source:src.id,feed:feed.id,ctl:ctl.id,post:post.id,white:post.source.id,host:host.id,under:under?under.id:0,meter:meter?meter.id:0,
  chart:chart.id,plate:c.id,rig:rig||null,extra:state.assets.extra,ids:list,bindings:bindings,enabled:targets,opacity:steps,
  geometry:geometry,master:mf.value,exposure:exposure,angle:angle,zoom:zoom,tick:x.tick,output:output.fsName,bytes:output.length};
}
function verify(x,r){
 for(const name of ['epoch','hash'])A.equal(r[name],x[name],name);
 A.equal(r.plate,x.ids.shot);if(x.before)for(const k of ['comp','graph','source'])A.equal(r[k],x.before[k],k);
 if(x.op==='prismFinishEnd'){A.equal(r.closed,true);return;}
 A.equal(r.bits,x.beforeBits);A.equal(r.chart,x.ids.chart);A.equal(r.tick,x.tick);
 for(const field of ['surface','method'])A.equal(r[field],x[field]);
 A.equal(path.resolve(r.output).toLowerCase(),path.resolve(x.output).toLowerCase());
 A.equal(!!r.under,x.surface==='window');A.equal(!!r.meter,x.surface==='signed');
 if(x.before)for(const name of ['art','host','feed','ctl','meter','white','under','post'])A.equal(r[name],x.before[name],name);
 const comps=[r.comp,r.graph,r.plate,r.chart,r.white,r.art,...r.extra];
 const layers=[r.source,r.feed,r.ctl,r.post,r.host,...r.ids,...[r.under,r.meter].filter(Boolean)];
 for(const list of [comps,layers]){A.ok(list.every(n=>n>0&&Number.isInteger(n)));A.equal(new Set(list).size,list.length);}
 const plan=options(x.survey),n=count(plan,plan.methods.indexOf(x.method)+1);
 const [rgb,lens,M,ev,roll,P]=x.values,b=M/100,active=!!(rgb||lens);
 const near=(a,v)=>A.ok(Math.abs(a-v)<.001,a+' vs '+v);
 near(r.master,M);near(r.exposure,ev*b);near(r.angle,roll*b*Math.sin(P*2*Math.PI));near(r.zoom,100+Math.abs(roll)*.45*b);
 const actual=[];if(ev||roll)actual.push(r.ids[0]);if(active&&x.method!=='blue')actual.push(r.ids[1]);if(active&&x.method!=='red')actual.push(r.ids[2]);
 A.deepEqual(r.activeIds,actual);A.deepEqual(r.matrices,n===8?[...[100,-100,0,0,100,-100,0,0,100,-100,0,0],...[0,-100,100,0,0,-100,100,0,0,-100,100,0]]:[]);
 A.equal(r.ids.length,n);A.equal(r.extra.length,n===8?3:0);
 if(!n){A.equal(r.rig,null);A.deepEqual(r.enabled,[]);return;}
 A.equal(r.rig.version,8);A.equal(r.rig.out,r.graph);A.equal(r.rig.layers.length,n);
 A.deepEqual(r.ids,r.rig.layers.map(z=>z.id));
 A.ok(r.rig.layers.every(z=>/^\d+$/.test(z.graph)));
 if(x.before.rig)A.deepEqual(r.ids.slice(0,x.before.ids.length),x.before.ids);
 A.deepEqual(r.enabled,n===1?[!!(ev||roll)]:[!!(ev||roll),active,active,false,false,false,false,false]);
 if(n===1){A.deepEqual(r.bindings,[]);A.equal(r.rig.branch,undefined);return;}
 A.deepEqual(r.bindings,[6,1,7,2,8,3,0,4,0,6,1,7,2,8,3,0,4,0]);A.equal(r.opacity.length,2);
 near(r.opacity[1],r.opacity[0]);near(r.opacity[0],active&&M>0?100:0);
 A.equal(r.offsets.length,2);near(r.offsets[0],r.offsets[1]);near(r.offsets[0],Math.min(1,b*Math.min(1,Math.max(rgb,lens)*.0125)));
 A.equal(r.geometry.length,active?2:0);
 r.geometry.forEach(({position,scale},i)=>{
  const sign=i?-1:1;
  near(position[0],192+sign*.022*384*rgb/100*b);near(position[1],96+sign*.008*192*rgb/100*b);
  near(scale[0],100+sign*3.4*lens/100*b);near(scale[1],scale[0]);
 });
}
function inspect(surface,method,images,bits){
 const move=['evup','evdown','right','left'].includes(method),trace=['prior','after'].includes(method);
 const base=trace?images[method+'base']:images.raw,im=images[method],q=signal(surface,method,{...images,raw:base},bits);
 if(move){
  const issues=[];
  if(!q.changed.some(v=>v>100))issues.push('曝光或钟摆无明显响应');
  if(method.startsWith('ev')&&q.alpha.different)issues.push('曝光改变透明度');
  return {q,issues};
 }
 if(trace){
  const issues=[];
  if(q.alpha.different)issues.push('偏移后覆盖异常');
  if(q.peak[1]>1)issues.push('绿色有偏差');
  if(q.right[0]>2||q.left[2]>2)issues.push('前后帧出现脉冲色边');
  return {q,issues};
 }
 if(method.endsWith('base'))return {q,issues:[]};
 return {q,issues:flags(method,q)};
}
async function run(api){
 const {plan,env,report,check,loc,invoke,delay,record,flag}=api;
 A.deepEqual(plan,options(plan.group));A.equal(env.beforeBits,32);A.equal(env.target,null);
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const ack=await invoke('depth',{bits});A.equal(ack.epoch,env.epoch);A.equal(ack.bpc,bits);env.beforeBits=bits;
  }
  await check();
  for(const surface of plan.modes){
   if(surface==='signed'&&bits!==32)continue;
   const images={};let before=null;
   for(const method of [...plan.methods,'end']){
    const done=method==='end',op=done?'prismFinishEnd':'prismFinish';
    const fields={method,surface,survey:plan.group,frame:18,tick:tick(method),before,version:8,hash:plan.hash,values:profiles[method]||null};
    const id=key({...env,...fields});
    if(!done){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
    const ack=await invoke(op,fields);verify({...env,...fields,op},ack);
    if(done)break;
    const {image,summary}=await stableFile(fields.output,delay);report.frames++;images[method]=image;
    summary.bytesAtReply=ack.bytes;
    const {q,issues}=inspect(surface,method,images,bits);
    if(method==='raw'){
     if(surface!=='signed')metric.baseline(surface==='window'?'opaque':surface,18,summary,bits);
     A.deepEqual(issues,[],'baseline not usable');
    }
    if(method==='again')A.deepEqual(image.data,images.raw.data,'disabled graph did not restore the image');
    const row={id,method,surface,bits,summary,receipt:ack,...q,issues};
    report.items.push(row);record(id,row);for(const why of issues)flag(id,why);
    before={...ack,bytes:summary.bytes};
   }
   await check();console.log(plan.group,bits,surface,report.frames,report.issues.length);
  }
 }
}
module.exports={candidate,options,source,experiment,key,verify,inspect,run,profiles,tick,count};
