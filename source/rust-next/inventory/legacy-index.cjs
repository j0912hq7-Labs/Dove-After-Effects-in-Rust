'use strict';
// Read data and declarations from each retained version. The AE mock supplies
// constructors only, with no application, project, IPC endpoint or UI access.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {root,dir,read,rel,sha,old,camera,p4,p5,p51,targets,aliasIndex}=require('./legacy-data.cjs');
const {makeHost}=require('../tests/ae-mock.cjs');
const registry=require('./heritage-schema.cjs');
const versions=['2.8.5','3.2','3.2候选','3.3','3.4','4.0','5.0','5.1','R26','RN'];
const aliases=aliasIndex();
const cards=[], params=[], sources=new Map(), cache=new Map(), modules=[];
const cn={camera:'运镜',glitch:'故障',roto:'Roto',transition:'转场',overlay:'独立叠加'};
const plain=x=>JSON.parse(JSON.stringify(x));
const esc=k=>k.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
function readAt(file) {
  if(!cache.has(file)){
    const s=read(file);
    sources.set(rel(file),sha(file));
    cache.set(file,{text:s,lines:s.split(/\r?\n/)});
  }
  return cache.get(file);
}
function find(file,pattern,after=0) {
  const lines=readAt(file).lines;
  const i=lines.findIndex((s,index)=>index>=after && (pattern instanceof RegExp?pattern.test(s):s.includes(pattern)));
  return i<0?0:i+1;
}
function cite(file,pattern,after=0){
  const i=find(file,pattern,after);
  return rel(file)+(i?'#L'+i:'');
}
function src(v,file) {return path.join(dir(v),file);}
function code(v,file) {return readAt(src(v,file)).text;}
function evalData(text,sandbox={}){
  return plain(vm.runInNewContext('('+text+')',sandbox,{timeout:3000,contextCodeGeneration:{strings:false,wasm:false}}));
}
function dictionary(v,file,name){
  const text=code(v,file),start=new RegExp('(?:var|const)\\s+'+name+'\\s*=\\s*({[\\s\\S]*?})\\s*;');
  const match=start.exec(text);
  return match?evalData(match[1]):{};
}
function oldHost(v) {
  const h=makeHost();
  for(const file of [
    'js/curve-model.js','js/cam-math.js','js/shake-math.js','js/peak-time.js',
    'jsx/cuts.jsx','jsx/capture.jsx','jsx/bridge.jsx','js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx','jsx/live.jsx',
    'jsx/camera.jsx','jsx/roto.jsx','js/envelope-math.js','js/particle-layout32.js','jsx/native-extra33.jsx',
    'jsx/native-style32.jsx','jsx/native-particles.jsx','jsx/native.jsx','jsx/adapter33.jsx']){
    const target=src(v,file);
    if(fs.existsSync(target)) vm.runInContext(readAt(target).text,h.context,{filename:rel(target),timeout:3000});
  }
  return h.g;
}
function panel(v){
  if(v!=='RN')return old(v);
  const context=vm.createContext({window:{}},{codeGeneration:{strings:false,wasm:false}});
  for(const file of ['js/presets.js','js/heritage.js'])vm.runInContext(code(v,file),context,{filename:file,timeout:3000});
  require('./catalog-policy.cjs').checkPanel(context.window.DovePresets);
  return plain(context.window.DovePresets);
}
function descriptor(v,c,type,recipe,look,visible,file,writing,extra={}){
  const id=c.id,target=targets(v,type,id);
  const source=cite(src(v,file),new RegExp("['\"]"+esc(id)+"['\"]"));
  const aliasesForCard=[...new Set(target.flatMap(dest=>aliases[dest]||[]))];
  const card={version:v,type,category:cn[type],id,name:c.name,visible,source,
     targets:target,aliases:aliasesForCard,engine:look,entry:writing,recipe:plain(recipe),raw:c,...extra};
  cards.push(card);
  return card;
}
const units={durationFrames:'帧',duration:'秒',master:'%',amount:'%',peak:'%',angle:'°',flowAngle:'°',wipeAngle:'°',
  axis:'枚举',style:'枚举',guideMode:'枚举',winShape:'枚举',winX:'%',winY:'%',winSize:'%',winHold:'%',winZoom:'%',
  levelsLow:'%',levelsHigh:'%',matchAX:'%',matchAY:'%',matchBX:'%',matchBY:'%',centerX:'%',centerY:'%',matchScale:'%',
  seed:'整数',shakeSeed:'整数',shakeEnv:'7 点包络',curve:'归一化点列',frames:'帧',signalLocks:'位掩码',signalSeed:'整数',
  cutRatio:'比例',glitchFps:'Hz',direction:'方向',speed:'倍',anchorA:'归一化 XY',anchorB:'归一化 XY',
  rate:'周期/窗口',distance:'%',band:'%',stretch:'%',zoom:'%',turn:'°',
  intensity50:'%',angle50:'°',count50:'条',seed50:'整数',blur50:'%',style50:'枚举',tint50:'RGBA 0–1',
  matchRot:'°',camDur:'秒',camFocal:'mm',fov:'mm',camPose:'°',shakeFreq:'Hz',glitchSeed:'整数'};
const labels={curve:'速度曲线',shakeEnv:'震动包络',bridgeColor:'目标颜色',lightColor:'光色',leakColor:'漏光颜色',color:'光色',secondary:'渐变尾色',
  duration:'时长',durationFrames:'时长',guideMode:'引导模式',direction:'方向',glitchSeed:'随机种子',glitchFps:'变化频率',camPose:'相机姿态',
  'camMoves.amount':'运镜幅度','camMoves.curve':'运镜曲线','camMoves.hold':'结束保持','camMoves.loop':'循环','camMoves.freq':'频率',
  intensity:'效果强度',matchScale:'匹配缩放',matchRot:'匹配旋转',anchorA:'前镜头锚点',anchorB:'后镜头锚点',cutRatio:'切口比例',
  winShape:'窗形',edgeMode:'补边',scope:'作用范围',rotoInvert:'反向',rotoMuteBg:'隐藏背景',rotoDyn:'动态追踪',
  glitchMaster:'故障强度',silkMode:'丝滑模式',shakeOn:'启用震动',shakePos:'位置',shakeRot:'旋转',shakeLoop:'循环',shakeIso:'轴向独奏'};
function unit(key,val,provided,kind) {
  if(provided) return provided;
  if(typeof val==='boolean'||kind==='toggle')return '开关';
  if(typeof val==='string'&&key!=='shakeEnv')return '枚举';
  if(kind==='choice')return '枚举';
  if(/color$|secondary$/i.test(key))return 'RGBA 0–1';
  if(key.startsWith('camMoves.'))return ({amount:'%',freq:'Hz',hold:'开关',loop:'开关',curve:'枚举'})[key.slice(9)];
  if(units[key])return units[key];
  return '无量纲';
}
function parameter(card,key,opts){
  const val=opts.value;
  const dest=card.targets.join(' / ');
  params.push({version:card.version,type:card.category,id:card.id,name:card.name,target:dest,key,
    title:opts.title||labels[key]||key,unit:unit(key,val,opts.unit,opts.kind),
    default:val,min:opts.min,max:opts.max,step:opts.step,scope:opts.scope||'卡片',
    decl:opts.decl||card.source,writer:opts.writer||card.entry,condition:opts.condition||''});
}
function entry(v,f,fn){
  const name=src(v,'jsx/'+f+'.jsx');
  return cite(name,new RegExp('function\\s+'+fn+'\\s*\\('))+' · '+fn;
}
function trWriter(v,c,key,kind){
  if(c.fx){
    if(v==='RN'&&registry.fx[c.fx])return entry(v,'heritage','recipe')+(registry.enhanced[c.id]?' | '+entry(v,'heritage','signalLayer'):'');
    return entry(v,'stack',find(src(v,'jsx/stack.jsx'),'function recipe(')?'recipe':'write');
  }
  if(kind==='camera')return entry(v,'camera','write');
  if(kind==='roto'&&!c.adapter)return entry(v,'roto','write');
  if(c.native)return ['cells','fracture','weather'].includes(c.native)?entry(v,'native-particles','write'):entry(v,'native','writer');
  if(c.adapter&&key==='own'){
    if(registry.transitions[c.id])return entry(v,'heritage','build');
    if(['timeslice','datamosh','pixelstretch','lumasplit','cardflip'].includes(c.adapter))return entry(v,'native-extra33','build');
    if(c.adapter==='gradientwipe')return entry(v,'native-style32','build');
    if(['fracture','cells','weather'].includes(c.adapter))return entry(v,'native-particles','build');
    return entry(v,'adapter33','writeOwn');
  }
  let fn='write';
  if(/^map|^sliceCount|^softness|^levels|^bridgeColor|smooth|organic|subjectFirst|^depthNear|^lumaBright|^colorRange/.test(key))fn='writeMap';
  if(/^flow|^wriggle|^blur|^sliceShift/.test(key))fn='writeTextures';
  if(/^win|^reveal/.test(key))fn='writeWindow';
  if(/^match/.test(key))fn='writeMatch';
  if(/^flash|^light|^leak|^silhouette|^edge|^inLight|^outLight|reflection|keepMotion|highlightSafe/.test(key))fn='writeLight';
  if(/^rgb|^lensCA|^glow|^bloom/.test(key))fn='writePost';
  if(/^shake/.test(key))fn='writeShake';
  if(/^(curve|peak|durationFrames|master)$/.test(key))fn='writeEnvelope';
  const file=src(v,'jsx/live.jsx');
  if(!find(file,'function '+fn+'('))fn='write';
  return entry(v,'live',fn);
}
function related(v,c,kind,key,decl,e){
  const file=src(v,'jsx/'+decl+'.jsx');
  const label=new RegExp("[\"']"+esc(key)+"[\"']\\s*,");
  const at=cite(file,label);
  const call=(e&&e.scope==='专属')?'own':key;
  const fallback=trWriter(v,c,call,kind);
  if(v==='RN'&&registry.fx[c.fx]){
    const writer=src(v,'jsx/heritage.jsx');
    const token=new RegExp("(?:channel|knob)\\(['\"]"+esc(key)+"['\"]\\)");
    if(find(writer,token))return {decl:at,writer:cite(writer,token)+' · AE 表达式'};
    if(key==='signalLocks')return {decl:at,writer:cite(src(v,'js/heritage.js'),'function resolveMix(')+' · 互斥与保留顺序'};
    if(key==='durationFrames')return {decl:at,writer:entry(v,'stack','place')};
  }
  return {decl:at,writer:fallback};
}
let finishControls;
function extraControls(v,c,card,type,host,known,recipe){
 if(v!=='RN')return;
 const camera=type==='camera',bridge=type==='adapter33'||type==='live';
 const add=(key,title,min,max,step,unit,def,scope,condition,decl,writer)=>{
  if(known.has(key))return;
  known.add(key);
  assert.ok(decl.includes('#L')&&writer.includes('#L'),c.id+' '+key+' '+decl+' '+writer);
  parameter(card,key,{title,min,max,unit,step,value:recipe[key]??def,scope,condition,decl,writer});
 };
 const at=(f,search)=>cite(src(v,f),search);
 if(camera){
  const write=at('js/cam-math.js','function extendMotion(');
  const cam=k=>at('js/motion-ui.js',k);
  add('camRev','反向',0,1,1,'开关',0,'运镜轨迹','只反转此段采样，曲线点不改写。',cam("'cam-rev'"),write);
  if(c.type==='handheld')add('camLoop','循环手持',0,1,1,'开关',0,'运镜轨迹','仅手持段。',cam("'cam-loop'"),write);
  for(const [key,title] of [['camPitch','俯仰'],['camYaw','偏航'],['camRoll','滚转']])
   add(key,title,-45,45,.1,'°',0,'运镜轨迹','按当前段姿态采样，叠加到原运镜。',cam('var poseKeys'),write);
 }
 if(!bridge)return;
 const shakeSource=at('js/shake-math.js','function extendMotion(');
 add('shakeLoop','循环震动',0,1,1,'开关',0,'震动','只在启用震动时改变采样。',at('js/motion-ui.js',"'sh-loop'"),shakeSource);
 add('shakeIso','轴隔离',0,3,1,'枚举',0,'震动','全轴、X、Y、Z。保留未启用的轴数值。',at('js/motion-ui.js','p.shakeIso = axis'),shakeSource);
 if(!finishControls){
  const context=vm.createContext({window:{}},{codeGeneration:{strings:false,wasm:false}});
  vm.runInContext(code(v,'js/finish51.js'),context,{timeout:3000});
  finishControls={};context.window.DoveFinish51.register(finishControls);
 }
 for(const {key,label,min,max,digits,def} of Object.values(finishControls)){
  const finish=key.startsWith('finish');
  if(!finish&&c.adapter)continue;
  const fn=({finishRoll:'motion',finishExposure:'motion',finishHighlights:'optical',matchRot:'writeMatch',
   silkStrength:'writeTextures',edgeMode:'edgeMode'})[key];
  const unit=({finishRoll:'°',finishExposure:'EV',finishHighlights:'开关',matchRot:'°',silkStrength:'%',edgeMode:'枚举'})[key];
  const when=({finishHighlights:'需色彩分离或边缘色散非零。',matchRot:'需匹配强度非零。',silkStrength:'需当前镜头的逐帧运动场和已启用运动引导。',edgeMode:'镜像、平铺、黑边三选一。'})[key];
  add(key,label.split(' · ')[0],min,max,10**-digits,unit,def,finish?'光效与滚动':'双镜头',
   (when||'')+'读取旧实例不追加字段。',at('js/finish51.js',"add('"+key+"'"),entry(v,finish?'finish51':'live',fn));
 }
 if(c.adapter==='gradientwipe'){
  const writer=entry(v,'native-style32','gradient51');
  for(const [key,title,min,max,def,digits,kind] of host.DoveHeritage.guideDefs(null)){
   const condition=/^gw(Depth|Near)/.test(key)?'需要逐帧景深。':/^gw(Subject|First)/.test(key)?'需要逐帧主体。':'';
   add(key,title,min,max,10**-digits,kind==='choice'?'枚举':key==='gwCount'?'片':'%',def,'渐变引导',
    condition+'新版实例可调，-1 沿用旧引导。',at('js/heritage.js',"['"+key+"'"),writer);
  }
  add('gwTint','指定颜色',null,null,null,'RGBA 0–1',[.97,.82,.6,1],'渐变引导',
   '需要选色权重或模式。',at('jsx/adapter33.jsx',"tint=own(patch,'gwTint'"),writer);
 }
 if(c.adapter==='timeslice'){
  for(const [key,title,min,def,step] of [['bandPace','切片节奏',-100,0,1],['bandProtect','主体保护',0,85,.1]])
   add(key,title,min,100,step,'%',def,'时间切片',key==='bandProtect'?'需要逐帧主体遮罩。':'新版实例可调。',
    at('jsx/adapter33.jsx',"defs.push(['"+key+"'"),at('jsx/adapter33.jsx',key==='bandPace'?'m2.bandPower=':'r.bandProtect='));
 }
}
function legacy(v) {
  const host=oldHost(v),P=panel(v),C=camera(v);
  const visible=new Set((P.libraryPresets||P.presets).map(c=>c.id));
  const B=host.DoveBridge,R=host.DoveRoto,K=host.DoveCamera;
  const F=host.DoveStack.definitions().types;
  const adap=host.DoveAdapter?.definitions().types||{};
  const native={...host.DoveNative?.definitions().types,...host.DoveNativeParticles?.definitions().types};
  const uni=dictionary(v,'js/panel.js','UNITS');
  const camUni=dictionary(v,'js/camera-panel.js','UNITS');
  const lead=dictionary(v,'js/panel.js','lead');
  for(const c of [...P.presets,...C.moves]){
    const kind=C.moves.includes(c)?'camera':c.fx?(registry.fx[c.fx]&&registry.fx[c.fx].family!=='overlay'?'glitch':'overlay')
      :(c.roto||c.engine==='roto'||(v==='RN'&&registry.transitions[c.id]?.subject)?'roto':'transition');
    const cam=kind==='camera', type=cam?'camera':c.adapter?'adapter33':kind==='roto'?'roto':c.fx?'stack':c.native?'native':'live';
    let defs=[], initial={}, extra=[], group=type, writer=trWriter(v,c,c.adapter?'own':'',kind), hidden=[];
    let schema=type==='live'?'bridge':type;
    if(cam){
      const keys=['amount','durationFrames',...(['breathe','handheld'].includes(c.type)?[]:['hold']),
        ...({pan:['angle'],rise:['side'],orbit:['side'],whip:['side'],zoom:['side'],rotatePush:['roll'],impact:['bounce'],handheld:['freq','seed']}[c.type]||[])];
      defs=K.moveDefinitions.filter(a=>keys.includes(a[0]));
      extra=K.rigDefinitions;
      initial={...K.moveDefaults(),...K.rigDefaults()};
      for(const [key] of K.moveDefinitions)if(!keys.includes(key))hidden.push(key);
      for(const k of hidden)delete initial[k];
      group='运镜';
    }else if(type==='roto'){defs=R.definitions;initial=R.defaults();}
    else if(type==='stack'){defs=F[c.fx].defs;initial=F[c.fx].defaults;}
    else if(c.native){
      const target=native[c.native];
      assert.ok(target,v+' 未识别的原生卡 '+c.id);
      defs=target.defs;
      initial={};
      for(const k of [...defs.map(a=>a[0]),'durationFrames','peak','sustain'])if(target.defaults[k]!==undefined)initial[k]=target.defaults[k];
      if(['cells','weather','fracture'].includes(c.native))schema='native-particles';
    }else{
      defs=B.definitions;
      initial=B.defaults();
      schema='bridge';
      if(c.adapter){
        const target=adap[c.adapter];
        assert.ok(target,v+' 未识别的转场 '+c.id);
        defs=defs.filter(a=>/^(master|durationFrames|peak|rgb|lensCA|bloom|glow|shake.*)$/.test(a[0]));
        extra=target.defs;
        const allowed=new Set([...defs.map(a=>a[0]),'curve','shakeEnv']);
        initial={...Object.fromEntries(Object.entries(initial).filter(([k])=>allowed.has(k))),...target.defaults};
      }
    }
    const recipe={...initial,...c.params};
    const file=cam?'js/camera-presets.js':(v==='RN'&&(registry.fx[c.fx]||registry.transitions[c.id])?'js/heritage.js':'js/presets.js');
    const card=descriptor(v,c,kind,recipe,type,cam||visible.has(c.id),file,writer,{
      lead:lead[c.id]||'',pair:!!(c.pair||adap[c.adapter]?.pair),tier:adap[c.adapter]?.status||'',
      requiresAnalysis:v==='RN'?(registry.transitions[c.id]?.requiresAnalysis||''):''});
    const names=new Set();
    const profile50=v==='RN'&&type==='stack'&&['flash','leak','glow','slices','blur'].includes(c.fx);
    function emit(a,scope){
      const [key,title,min,max,dflt,digits,tag,unitOrKind]=a;
      names.add(key);
      let declaration=schema;
      if(scope==='专属')declaration=c.adapter&&registry.transitions[c.id]?'heritage':writer.split('/').pop().split('.jsx')[0];
      if(v==='RN'&&registry.fx[c.fx]&&registry.fx[c.fx].defs.some(t=>t[0]===key))declaration='heritage';
      const links=related(v,c,kind,key,declaration,{scope});
      if(profile50&&/50$/.test(key)){
        scope='5.0 曲线';
        links.writer=entry(v,'stack',key==='count50'||key==='seed50'?'positions50':'recipe');
      }
      if(declaration==='heritage')links.decl=card.source;
      const kindKey=declaration==='bridge'?unitOrKind:tag;
      const uiUnit=(declaration==='heritage'?unitOrKind:'')||(cam?camUni[key]:uni[key]);
      const condition=scope==='5.0 曲线'?'仅本实例明确启用后生效。强度为零时首次启用仍为零。':
        profile50&&!['durationFrames','peak','sustain'].includes(key)?'当前调节。切换到 5.0 曲线时保留原值。':
        cam&&scope==='共享镜头'?'受镜头属性、景深及分层开关约束':
        type==='live'&&scope==='live'?'共享调节定义，按显露方式、开关及输入生效':
        key==='signalLocks'?'随机时锁定，非画面旋钮':scope==='专属'?'按专属写入器范围校验':'';
      parameter(card,key,{title,min,max,value:recipe[key]??dflt,step:10**(-digits||0),scope,kind:kindKey,unit:uiUnit,condition,...links});
    }
    for(const d of defs)emit(d,group);
    for(const d of extra)emit(d,cam?'共享镜头':'专属');
  extraControls(v,c,card,type,host,names,recipe);
    if(profile50){
      const file=src(v,'js/overlay-50.js'),writer=entry(v,'stack','recipe');
      parameter(card,'response50',{title:'5.0 曲线',kind:'toggle',value:0,min:0,max:1,step:1,scope:'5.0 曲线',
        condition:'读旧项目不写入。只在用户切换时记到这个叠加实例。',decl:cite(file,'function enable('),writer});
      const enabled=plain(host.DoveStack.clean(c.fx,{...recipe,response50:1}));
      if(enabled.tint50)parameter(card,'tint50',{title:'5.0 光色',value:enabled.tint50,scope:'5.0 曲线',
        condition:'首次明确切换时才启用独立的暖色起点。',decl:cite(file,new RegExp("if \\(t === '"+c.fx+"'\\).*initial\\('tint50'")),writer});
    }
    if(v==='RN'&&registry.enhanced[c.id]){
      const alt=registry.enhanced[c.id],shared=B.definitions.filter(a=>/^(master|rgb|lensCA|glow|bloom|shake.*)$/.test(a[0]));
      const base=B.defaults();
      const panelDefaults=c.analysisParams;
      assert.equal(c.analysisAdapter,c.id);
      for(const d of [...alt.defs,...shared]){
        const [key,title,min,max,dflt,digits,tag,display]=d;
        if(names.has(key))continue;
        names.add(key);
        const extra=alt.defs.includes(d);
        parameter(card,key,{title,min,max,value:panelDefaults[key]??base[key]??dflt,step:10**(-digits||0),
          scope:'丝滑专属',kind:extra?tag:display,unit:extra?display:uni[key],condition:alt.hint,decl:card.source,
          writer:extra?entry(v,'heritage',key==='motionDelay'?'localLag':key==='motionPull'||key==='rankX'||key==='rankY'?'vector':'recipe'):entry(v,'live','build')});
      }
    }
    for(const [key,value] of Object.entries(recipe))if(!names.has(key)){
      parameter(card,key,{value,scope:'补充参数',...related(v,c,kind,key,schema)});
    }
  }
  for(const item of P.curves)modules.push({version:v,module:'转场曲线',id:item.id,name:item.name,source:cite(src(v,'js/presets.js'),item.id),config:item.pts});
  for(const item of C.curves)modules.push({version:v,module:'运镜曲线',id:item.id,name:item.name,source:cite(src(v,'js/camera-presets.js'),item.id),config:item.pts});
}
function inputs51(){
  const panel=code('5.1','js/panel-51.js'),html=code('5.1','index.html');
  const state=evalData(panel.match(/const state = ({[\s\S]*?\n    });/)[1],
    {P:p51,prefs:{},lsGet:(k,f)=>f});
  const gw=dictionary('5.1','js/panel-51.js','GW_DEF');
 const defs={},fields={};
 for(const [,id,key] of panel.matchAll(/(?:bindRange\(|\[)'#([^']+)',\s*'([^']+)'/g))fields[id]=key;
 Object.assign(fields,{'insp-match-scale':'matchScale','cam-amt':'camMoves.amount','cam-freq':'camMoves.freq',
  'cam-loop':'camMoves.loop','cam-hold':'camMoves.hold','cam-rev':'camRev','cam-roll':'camPose.roll',
  'insp-silk-tail':'silkTail','insp-hi-chroma':'highlightChroma','sh-loop':'shakeLoop',
  'sh-pos':'shakePos','sh-rot':'shakeRot','sh-on':'shakeOn','roto-dyn':'rotoDyn','roto-invert':'rotoInvert','roto-mutebg':'rotoMuteBg'});
 for(const [id,k] of Object.entries(fields)){
  const tag=html.match(new RegExp('<input\\b[^>]*\\bid="'+esc(id)+'"[^>]*>'))?.[0];
  if(!tag)continue;
  const attr=key=>(new RegExp('\\b'+key+'="([^"]+)"')).exec(tag)?.[1],toggle=attr('type')==='checkbox';
  const idx=html.indexOf(tag),beg=html.lastIndexOf('<label',idx),end=html.indexOf('</label>',idx);
  const line=beg>=0&&end>idx&&end-beg<1400?html.slice(beg,end):tag;
  const title=/<span class="sw-lbl">([^<]+)</.exec(line)?.[1]||/<span[^>]*>([^<]+)</.exec(line)?.[1];
  const label=html.match(new RegExp('id="'+esc(id)+'-val">([^<]+)</'))?.[1];
  const unit=toggle?'开关':({exposure:'EV',cutRatio:'比例',matchScale:'倍',shakeX:'像素',shakeY:'像素',shakeZ:'像素'})[k]||
   label?.match(/^(?:[-+]?\d+(?:\.\d+)?)(%|°|Hz|px|mm|s|片)$/)?.[1];
  const scale=k==='matchScale'?100:1;
  const val=(key,fallback)=>attr(key)===undefined?fallback:Number(attr(key))/scale;
  defs[k]={title,unit,min:toggle?0:val('min'),max:toggle?1:val('max'),step:toggle?1:val('step',1/scale),
   decl:cite(src('5.1','index.html'),'id="'+id+'"')};
 }
 defs.shakeIso={title:'震动轴隔离',unit:'枚举',decl:cite(src('5.1','index.html'),'id="sh-iso-bar"')};
  return {state,gw,defs};
}
const ui51=inputs51();
function modern(v,P) {
  const version=v.replace('.',''),panel='js/panel-'+version+'.js',file='js/presets-'+version+'.js';
  const groups={transition:P.transitions||P.TRANSITIONS,roto:P.roto||P.ROTOS,overlay:P.stacks||P.OVERLAYS,
      glitch:P.glitchPresets||P.GLITCH_PRESETS,camera:P.cameras||P.CAMERAS};
  for(const [kind,items] of Object.entries(groups))for(const c of items){
    const fileName={camera:'camera',glitch:'glitchify',roto:'roto'}[kind]||'transitions-'+version;
    const fn=v==='5.1'?({camera:'applyCamera',glitch:'applyGlitch',roto:'applyRoto',transition:'buildRecipeConfig',overlay:'applyOverlay'})[kind]:kind==='camera'?'apply':'build';
    const source=src(v,'jsx/'+fileName+'.jsx');
    const exact=new RegExp("['\"]"+esc(c.id)+"['\"]");
    const writer=(find(source,exact)?cite(source,exact)+' · ':'' )+entry(v,fileName,fn);
    const defaults={...c.defaults},local=[];
    for(const {id,name,min,max,step,unit,kind:k,def} of c.controls||[]){
      defaults[id]=def;
      local.push({id,title:name,min,max,step,unit,kind:k,value:def});
    }
    if(c.defFrames!==undefined&&!local.some(a=>a.id==='durationFrames')){
      defaults.durationFrames=c.defFrames;
      local.push({id:'durationFrames',value:c.defFrames});
    }
    if(v==='5.0'&&kind==='overlay'){
      // Separate the panel-wide multiplier and the actual writer inputs
      // from fields that only appear on the card declaration.
      const begin=find(source,"overlay('"+c.id+"'");
      assert.ok(begin);
      const add=(id,value,title,token,extra={})=>{
        assert.ok(!local.some(p=>p.id===id));defaults[id]=value;
        const loc=cite(source,token,begin);
        local.push({id,title,value,scope:'旧写入参数',condition:'写入器接收的附加值，并非都在卡片上单独显示。',decl:loc,writer:loc,...extra});
      };
      if(c.id==='fx-flash')add('color',[1,.96,.9,1],'光色','color(p.color');
      if(c.id==='fx-leak')add('color',[1,.56,.22,1],'光色','color(p.color');
      if(c.id==='fx-slices'){
        const at=cite(source,'T.finite(p.seed) ? p.seed : 7',find(source,'function stripes('));
        add('seed',7,'随机种子','stripes(l, p, ctx.W',{decl:at,writer:at});
        const count=local.find(d=>d.id==='count');
        count.condition='旧面板允许 2–30，写入器实际限制为 2–24。';count.writer=at;
      }
      if(c.id==='fx-blur'){
        add('style',0,'方式','T.finite(p.style)',{min:0,max:2,step:1,kind:'choice'});
        add('blur',100,'动态模糊','Q*BLR*INT',{scope:'全局倍率',unit:'%',min:0,max:300,step:1,
          condition:'合成前同时乘入旧强度和模糊倍率，旧高斯半径最大 300 像素。',
          decl:cite(src(v,panel),"id: 'blur', name:")});
      }
      const reserved={'fx-flash':['sharp','veil'],'fx-leak':['size'],'fx-glow':['threshold','radius'],'fx-slices':['shift']};
      for(const d of local)if(reserved[c.id]?.includes(d.id))d.condition='5.0 卡片有此声明，原生写入函数未读取。保留在当前调节中，5.0 曲线按旧公式处理。';
    }
    if(kind==='glitch'){
      const desc=P.glitchChannels||P.GLITCH_CHANNELS;
      for(const [i,ch] of desc.entries()){
        const value=c.channels?.[i]??c.ch?.[ch.id]??0;
        defaults[ch.id]=value;
        local.push({id:ch.id,title:ch.zh||ch.name,min:0,max:v==='5.1'?100:1,value,unit:v==='5.1'?'%':'归一化 0–1'});
      }
      if(c.hz){
        defaults.hz=c.hz;local.push({id:'hz',title:'变化频率',value:c.hz,unit:'Hz'});
      }
    }
    if(v==='5.1'){
      const {state,gw,defs}=ui51;
      let d={};
      const take=keys=>Object.fromEntries(keys.split(' ').filter(k=>state[k]!==undefined).map(k=>[k,state[k]]));
      if(kind==='transition'||kind==='overlay'){
   d={...take('duration cutRatio silkTail blur exposure highlightChroma glow leak pendulumRoll lightColor edgeMode scope silkStrength silkMode curve anchorA anchorB matchScale matchRot bridgeColor shake shakeOn shakePos shakeRot shakeLoop shakeX shakeY shakeZ shakeRx shakeRy shakeRz shakeFreq shakeSeed shakeEnv shakeIso'),
          ...gw,...c.defP,intensity:c.defInt??70,direction:c.dir??1,rgb:c.defP?.rgb??c.defRgb??0,curve:c.curve||state.curve};
      }else if(kind==='camera'){
        d=take('camFocal camParallax camDur camBlur camEdge camRev camPose');
   for(const [k,v0] of Object.entries(state.camMoves[0]))if(k!=='type')d['camMoves.'+k]=v0;
   for(const [k,v0] of Object.entries(state.camPose))d['camPose.'+k]=v0;
      }else if(kind==='roto') d=take('rotoInt rotoChoke rotoFeather rotoOrganic rotoEdgeGlow rotoInvert rotoMuteBg rotoDyn');
      else if(kind==='glitch') d=take('glitchFps glitchMaster glitchSeed');
      for(const [id,value] of Object.entries(d)){
        defaults[id]=value;
   const unused=kind==='overlay'&&!['duration','scope','intensity'].includes(id);
   local.push({id,value,scope:unused?'通用面板未传入':'面板初始值',
    condition:unused?'5.1 叠加只传入强度、时长与范围。此项仅有共享面板声明，见 panel-51.js 第 344 行。':
     id==='matchScale'?'5.1 面板以 50 至 200% 显示，提交除以 100 得倍率。':'5.1 初始状态与选卡覆盖，具体写入取决于配方及开关',
          decl:cite(src(v,panel),new RegExp('\\b'+esc(id.split('.').pop())+'\\s*:')),...defs[id]});
      }
    }
    const card=descriptor(v,c,kind,defaults,c.family||c.shaderFamily||fileName,true,file,writer,{pair:c.track===2||c.needsCut});
    for(const {id,...opts} of local)parameter(card,id,opts);
  }
  for(const [key,items] of Object.entries({GW_MODES:P.GW_MODES,SHAKE_PRESETS:P.SHAKE_PRESETS,QUICK_CURVES:P.QUICK_CURVES,CHOCO_COLORS:P.CHOCO_COLORS,GLITCH_CHANNELS:P.GLITCH_CHANNELS||P.glitchChannels})){
    for(const [i,item] of (items||[]).entries())modules.push({version:v,module:key,id:item.id??i,name:item.zh||item.name,source:cite(src(v,file),String(item.name||item.id)),config:item});
  }
  const curveFile=src(v,'js/speed-curves.js');
  if(fs.existsSync(curveFile)){
    const context={module:{exports:{}}};
    vm.runInNewContext(readAt(curveFile).text,context,{timeout:3000});
    const api=context.module.exports;
    for(const id of api.ids||[]){
      const item=plain(api.get(id));
      modules.push({version:v,module:'速度曲线',id,name:item.name||id,source:cite(curveFile,new RegExp("['\"]"+esc(id)+"['\"]")),config:item});
    }
  }
}
function extract(){
  if(cards.length)return {versions,cards,params,modules,sources};
  for(const v of versions){
    const reg={'4.0':p4,'5.0':p5,'5.1':p51}[v];
    if(reg)modern(v,reg);else legacy(v);
  }
  return {versions,cards,params,modules,sources};
}
module.exports={extract,readAt,src,cite,find,entry,aliases,cn,root};
