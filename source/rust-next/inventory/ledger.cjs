'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {out,prev,rel,sha,root,dev,read,p5}=require('./legacy-data.cjs');
const {extract,readAt,src,cite,find,aliases}=require('./legacy-index.cjs');
const {history,current}=require('./history.cjs');
const {looks,moduleChecks}=require('./contracts.cjs');
const schema=require('./heritage-schema.cjs');
const policy=require('./catalog-policy.cjs');
const stringify=x=>typeof x==='string'?x:JSON.stringify(x??'');
const display=x=>x==null?'':stringify(x);
function csv(rows,columns){
  const q=v=>'"'+display(v).replace(/"/g,'""')+'"';
  return '\ufeff'+[Object.values(columns).map(q).join(','),...rows.map(r=>Object.keys(columns).map(k=>q(r[k])).join(','))].join('\r\n')+'\r\n';
}
function historicalAliases() {
  const entries=[];
  const source=src('5.1','jsx/transitions-51.jsx');
  for(const id of ['ALIASES','OV_ALIASES']){
    const text=readAt(source).text.match(new RegExp('var '+id+' = ({[\\s\\S]*?\\n    });'))[1];
    const dict=JSON.parse(JSON.stringify(vm.runInNewContext('('+text+')',{}, {timeout:1000,contextCodeGeneration:{strings:false,wasm:false}})));
    for(const [before,after] of Object.entries(dict))entries.push({version:'5.1 '+id,key:before,oldTarget:after.id||after,override:after.dir??'',source:cite(source,"'"+before+"'",find(source,'var '+id+' ='))});
  }
  for(const [key,oldTarget] of Object.entries(p5.LEGACY_ALIASES))entries.push({version:'5.0 LEGACY_ALIASES',key,oldTarget,override:'',source:cite(src('5.0','js/presets-50.js'),'LEGACY_ALIASES')});
  return entries;
}
const tests={
  camera:['depth-camera','inherited-controls'],overlay:['stack-time','single-dial'],roto:['roto-duration','silk-coverage'],
  transition:['quality','one-source-clock','first-step'],glitch:[]};
function testRefs(c){
  const files=c&&[...(tests[c.type]||[])];
  if(!files)return '缺入口，须补实现及回归';
  if(c.raw.adapter)files.push('new-effects-adapter33','new-effects-adapter33-review');
  if(c.id==='bright'||c.id==='flash')files.push('light-response');
  if(policy.retired(c.id))files.push('retired-presets','window-clock');
  if(c.id==='timeslice'||c.id==='datamosh')files.push('temporal-gain');
  const arr=files.map(f=>'tests/'+f+'.test.cjs');
  if(c.type==='overlay'||c.type==='glitch')arr.push('inventory/radiance.test.cjs','qa/legacy-bpc.cjs');
  if(c.type==='glitch')arr.push('inventory/channel-actions.test.cjs','qa/legacy-chart-probe.cjs','qa/legacy-chart-radiance.cjs');
  if(c.type==='overlay'&&!schema.fx[c.raw.fx])arr.push('inventory/overlay-response.test.cjs','inventory/overlay-ranges.cjs','qa/legacy-chart-overlay.cjs');
  if(c.id==='fx-blur')arr.push('qa/legacy-chart-optics.cjs');
  if(['bright','dark','similar','color'].includes(c.id))arr.push('qa/legacy-chart-bands.cjs');
  if(schema.fx[c.raw.fx]||schema.transitions[c.id])arr.push('inventory/heritage.test.cjs','inventory/preview-check.cjs');
  if(schema.transitions[c.id])arr.push('inventory/motion.test.cjs');
  if(schema.enhanced[c.id]||['gl-pixel-corrupt','gl-arcade-8bit'].includes(c.raw.fx))
    arr.push('inventory/analysis.test.cjs','inventory/legacy-fx-upgrade.cjs');
  return arr.filter(f=>fs.existsSync(path.join(dev,f))).join(' | ');
}
function input(c){
  if(!c)return '待确认原机制与输入';
  if(schema.enhanced[c.id])return '普通模式读取下方连续画面。丝滑模式使用逐帧'+
    (schema.enhanced[c.id].requiresAnalysis==='sort'?'亮度排序位移图':'运动方向与可信度图')+'，缺失或错帧停止写入。';
  if(c.type==='camera')return '镜头或运镜控制层，分层/深度取决于场景设置';
  if(c.requiresAnalysis==='mask')return (c.pair?'切口两侧的连续镜头':'当前连续镜头')+'及经核验的逐帧主体遮罩。缺分析时须停止写入。';
  if(c.requiresAnalysis==='depth')return '连续源帧及经核验的逐帧深度。缺分析时须停止写入。';
  if(c.type==='roto')return '连续镜头和随时间变化的主体遮罩，需核验模型及源帧';
  if(c.type==='glitch'||c.type==='overlay')return '播放头处下方连续画面，独立实例';
  if(c.raw.adapter)return c.pair?'前后两侧连续素材，原生写入器兼容性待实机复验':'真实持续画面，须逐帧核查镜内与复杂合成输入';
  return c.pair?'切口两侧镜头，按合成或图层范围读取':'按当前帧及切口选取镜头';
}
function receipt(rows,os) {
  const arr=rows.filter(r=>r.os===os);
  return arr.length?arr.map(r=>r.round+' · '+r.content+' · '+r.result+' · '+r.proof).join(' | '):'本台账未收到对应实机回执';
}
function makeLedger(extraReceipts=[],options={}){
  const catalog=extract();
  const {sources,modules,versions}=catalog;
  const split=policy.partition(catalog.cards,catalog.params),{compatibility,params}=split;
  const targetStatus=targets=>targets.some(policy.retired)?policy.status:'';
  const cards=split.cards.map(c=>({...c,targetStatus:targetStatus(c.targets)}));
  const activeCards=cards.filter(c=>c.version==='RN');
 // Always verify historical links. The new preview column has only the active
 // chocolate shots. Older car captures stay in their own immutable archive.
 const h=history(),all=require('./receipt-links.cjs').check();
 if(options.chocolate)policy.receipts(extraReceipts,activeCards,options.origin);
 else assert.equal(extraReceipts.length,0,'new shots need a complete, identified capture batch');
 const publicSummary=policy.publicSummary(activeCards);
 const linked=options.chocolate?all.filter(x=>x.scope!=='实拍样片'):all;
 const now=current().concat(linked,extraReceipts);
  const rn=new Map(catalog.cards.filter(c=>c.version==='RN').map(c=>[c.id,c]));
  const targets=new Map();
  for(const c of catalog.cards)for(const target of c.targets){
    if(!targets.has(target))targets.set(target,[]);
    targets.get(target).push(c);
  }
  const routeList=[];
  compatibility.routes=[];
  compatibility.receipts=now.filter(r=>policy.retired(r.id)).map(r=>({...r,status:policy.status}));
  for(const id of [...rn.keys(),...[...targets.keys()].filter(k=>!rn.has(k))]){
    const c=rn.get(id),versionsForId=targets.get(id);
    const prior=versionsForId.filter(x=>x.version!=='RN');
    const latest=prior.at(-1),desc=[...prior].reverse().find(x=>x.raw.desc)?.raw.desc;
    const orig=prior.filter(x=>x.version==='R26')[0];
    const family=c?.raw?.fx&&schema.fx[c.raw.fx]?.family;
    const location=c?(c.type==='camera'?'运镜':c.type==='roto'?'Roto':c.type==='glitch'?'故障叠加':c.type==='overlay'?'独立叠加':'转场')+' / '+c.name:'未独立接入';
    const hist=h.byCard.get(id)||[],oldRefs=hist.filter(x=>x.round!=='逐格复验');
    const errors=h.failures.filter(x=>x.id===id),current=now.filter(x=>x.id===id);
    const reason=family==='classic'?'4.0 与 5.0 的八路及频率逐个相同，保留五路上限和冲突衰减。新建的经典故障补偿回声混合，旧层保留原公式。':family==='signal'?'5.1 的另外八路及锁定、互斥规则，旧通道不可混用。':
      c?.type==='overlay'&&!family?'同层提供当前调节和独立的 5.0 曲线。零强度切换时保持归零。旧参数不自动覆盖，两个配置分别保存。':
      family==='overlay'?'5.1 光学叠加独立，与早期五种叠加分开。':orig?'沿用 R26 入口。不同版本仅建立候选关联，仍需同源逐帧与旧工程比对。':
      c?'独立迁入，保留历史名。须实测默认效果、参数和工程恢复。':'已定位旧配方与写入器。未确认独立实现前不计入新入口。';
    const migration=orig?'旧工程用副本先只读核对实例版本、标记、动画与时长。历史 ID 保留，遇未知字段或手改冲突须保留原值。':
      c?'使用上表新入口新建。旧 ID 可检索，自动还原旧工程尚未验证。':'旧版保留，未提供原位自动迁移。';
    const audit=hist.find(x=>x.round==='R26 画面');
    const legacy=hist.find(x=>x.round==='旧工程复验');
    const first=hist.find(x=>x.round==='早期 61 项');
    const evidence=[first&&('早期 '+first.run+' · '+first.engine+'，归零残差 '+first.data.归零残差像素),
      legacy&&('2.8.5 迁移 '+legacy.run+'，重开/复位/移除 '+['重开残差峰值','复位残差峰值','移除残差峰值'].map(k=>legacy.data[k]).join('/')+'，时长 '+legacy.data.旧时长+'→'+legacy.data.新时长),
      audit&&('R26 ae407 · 1998a2e0，变化 '+audit.data.changed+'/10 帧，归零差 '+audit.data.bypass+'，恢复 '+audit.data.reset)].filter(Boolean).join(' | ');
    const risks=errors.map(x=>x.round+' · '+x.issue);
  for(const r of current)if(r.issue||/不同，待查|未通过/.test(r.result))risks.push(r.round+' · '+r.content+' · '+r.result);
    const review=risks.join(' | ')||'未收录本项失败图。需独立检查首档、归零、连续运动、透明边缘与手改冲突。';
    const visual=require('./interaction-notes.cjs').notes[c?.raw?.fx||id]||schema.transitions[id]?.hint||
      schema.fx[c?.raw?.fx]?.hint||looks[id]||desc||latest?.raw?.name||id;
    const route={id,entry:location,name:c?.name||latest.name,category:(c||latest).category,
      aliases:aliases[id]||[],historical:prior.map(x=>x.version+' / '+x.id+' / '+x.name).join(' | '),
      source:c?.source||latest.source,writer:c?.entry||latest.entry,recipe:c?.recipe||null,input:input(c||latest),visual,
   status:c?(current.length?'已关联部分实机证据，见平台及内容号':orig?'沿用入口，待本轮实机复验':'独立入口，待实机验证'):'缺独立入口',decision:reason,migration,
      risk:review,tests:[testRefs(c),legacy&&'qa/legacy-run.cjs | qa/legacy-report.cjs'].filter(Boolean).join(' | '),evidence:evidence||'未关联该项历史逐卡表',proofRows:oldRefs.map(x=>x.source),
      windows:receipt(current,'Windows x64'),silicon:receipt(current,'macOS Apple 芯片'),intel:receipt(current,'macOS Intel')};
    if(policy.retired(id)){
      assert(c&&!c.visible);
      compatibility.routes.push({...route,selectable:false,entry:'本版无新建入口',status:policy.status,
        decision:'按用户要求移除新建入口和预览。保留历史 ID、默认配方和调节字段，以读取已有实例。',
        migration:'打开旧工程时按原 ID 读取，保留已保存参数。对副本复验读取、调节和撤销。新建与补拍清单不含此项。',
        risk:risks.join(' | ')||'历史证据按来源版本保存。当前版本的旧工程读调仍需独立实机验证。',
        visual:'核对旧工程中原有窗口几何、停留、缩放及手改值，不作为新卡验收。'});
    }else routeList.push({...route,publicGroup:c?policy.publicGroup(c):''});
  }
  const rnParams=new Map(params.filter(p=>p.version==='RN').map(p=>[p.id+'|'+p.key,p]));
  const keyMap={intensity:'master',glitchMaster:'amount',glitchFps:'signalRate',glitchSeed:'signalSeed',hz:'signalRate',master:'amount',
    camFocal:'focal',camDur:'durationFrames',camParallax:'parallax',camBlur:'blur',camEdge:'edge',duration:'durationFrames',
    'camMoves.amount':'amount','camMoves.curve':'curve','camMoves.freq':'freq','camMoves.hold':'hold',motionBlur:'blur',fov:'focal',
  dofOn:'dof',dof:'aperture',shake:'shakeAmp',cutRatio:'peak',rotoFeather:'feather',rotoEdgeGlow:'glow',
  'camPose.yaw':'camYaw','camPose.roll':'camRoll','camPose.pitch':'camPitch','camMoves.loop':'camLoop',
  exposure:'finishExposure',pendulumRoll:'finishRoll',highlightChroma:'finishHighlights'};
 const guided={guideMode:'gwMode',gwInvert:'gwInvert',mapSimilar:'gwSimilar',mapLuma:'gwLuma',lumaBright:'gwBright',
  mapColor:'gwColor',colorRange:'gwRange',bridgeColor:'gwTint',mapEdges:'gwEdges',mapDepth:'gwDepth',depthNear:'gwNear',
  mapSubject:'gwSubject',subjectFirst:'gwFirst',mapSlices:'gwSlices',sliceCount:'gwCount',smooth:'gwSmooth',organic:'gwOrganic',
  levelsLow:'gwLow',levelsHigh:'gwHigh'};
  const resolveParameter=p=>{
    const matches=[];
    for(const id of p.target.split(' / ')){
      if(policy.retired(id)){matches.push(id+' · '+policy.status+'，保留已存字段');continue;}
      const target=rn.get(id);
      if(!target){matches.push(id+' · 缺入口');continue;}
   if(p.scope==='通用面板未传入'){matches.push(id+' · 原叠加未发送这个面板字段');continue;}
      let k=p.key;
   if(p.version==='5.1'&&id==='gradientwipe')k=guided[k]||k;
      if(p.version==='5.0'&&target.type==='overlay'){
        const profiles={intensity:'intensity50',direction:'angle50',count:'count50',seed:'seed50',color:'tint50',style:'style50',blur:'blur50'};
        k=profiles[k]||k;
      }else if(k==='intensity'&&['overlay','camera','glitch'].includes(target.type))k='amount';
      if(k==='dof'&&['4.0','5.0'].includes(p.version))k='aperture';
      if(!rnParams.has(id+'|'+k))k=keyMap[k]||k;
      const mapped=rnParams.get(id+'|'+k);
      if(!mapped){matches.push(id+' · 待核独立参数或交互');continue;}
      const verdict=[];
   if(p.version==='5.1'&&p.key==='matchScale')verdict.push('倍率乘 100 为面板百分比');
   if(p.version==='5.1'&&p.key==='shakeIso')verdict.push('全轴、X、Y、Z 映射为 0、1、2、3');
      if(p.key!==k)verdict.push('异名');
      if(p.unit!==mapped.unit)verdict.push(p.unit+'→'+mapped.unit);
      if(p.min!=null&&(Number(p.min)!==Number(mapped.min)||Number(p.max)!==Number(mapped.max)))verdict.push('范围不同');
      if(p.step!=null&&Number(p.step)!==Number(mapped.step))verdict.push('步长不同');
      if(display(p.default)!==display(mapped.default))verdict.push('默认值不同');
      matches.push(id+' / '+k+' · '+(p.version==='RN'?'当前定义':verdict.length?verdict.join('，'):'同名同档，待验语义'));
    }
    const historical=(h.controls.get(p.id+'|'+p.key)||[]).filter(e=>e.round!=='逐格复验').map(e=>e.round+' '+e.run+' '+e.source);
    return {...p,resolution:matches.join(' | '),prior:historical.join(' | ')};
  };
  const expanded=params.map(resolveParameter);
  compatibility.params=compatibility.params.map(resolveParameter);
  const oldAliases=historicalAliases().map(a=>{
    const dest=rn.has(a.key)?[a.key]:[...targets.entries()].filter(([,cards])=>cards.some(c=>c.id===a.key)).map(([id])=>id);
    const links=dest.length?dest:Object.keys(aliases).filter(id=>aliases[id].includes(a.key));
    if(links.some(policy.retired)){
      assert(links.every(policy.retired));
      return {...a,newTarget:links.join(' / '),status:policy.status,method:'仅旧 ID 追溯，不提供新建或库内检索'};
    }
    return {...a,newTarget:links.join(' / ')||'待核',method:a.key==='fx-glow'?'保留柔光，拒绝替换为光感溶解或光斑':
      a.key.startsWith('fx-')?'保持独立叠加，不折叠到转场':'保留旧名检索，写入与像素等价另验'};
  });
  const moduleRows=[];
  for(const [name,front,host,check,test] of moduleChecks){
    const trail=[];
    for(const v of versions) {
      const files=[front,host].filter(f=>fs.existsSync(src(v,f)));
      if(files.length)trail.push(v+' · '+files.join(' + '));
    }
    const list=[front,host].map(f=>src('RN',f));
    if(name==='关键帧')list.push(src('RN','js/keyframe-actions.js'),src('RN','css/keyframe-actions.css'),
      path.join(dev,'heritage-core/src/keyframes.rs'));
    for(const f of list)if(fs.existsSync(f))readAt(f);
    moduleRows.push({name,location:list.map(rel).join(' | '),check,trail:trail.join(' | '),
      tests:name==='关键帧'?'tests/keyframe-actions.test.cjs | qa/legacy-keyframes-browser.cjs | qa/legacy-keyframes-run.cjs':
        test?'tests/'+test+'.test.cjs':(name==='历史增量'?'inventory/heritage.test.cjs | inventory/analysis.test.cjs | inventory/motion.test.cjs':'Rust 工作区及 CEP 实测'),
      status:list.every(f=>fs.existsSync(f))?'源码存在，需按平台复验':'存在路径差异，待核查'});
  }
  const doc31=path.join(root,'3.1codex方案','德芙Dove-3.1整合方案.md');
  const fromPlan=cards.filter(c=>c.version==='R26'&&c.raw.adapter).map(c=>({id:c.id,name:c.name,
    ref:cite(doc31,c.name),remark:find(doc31,c.name)?'按方案追溯，目录未见独立执行源码':'本方案未命中同名词，由后版实际配方追溯'}));
  const counts=versions.map(v=>{
    const subset=cards.filter(c=>c.version===v);
    return {version:v,total:subset.length,visible:subset.filter(c=>c.visible).length,
       declarations:catalog.cards.filter(c=>c.version===v).length,retired:v==='RN'?compatibility.cards.length:0,
       retiredParams:v==='RN'?compatibility.params.length:0,
       transition:subset.filter(c=>c.type==='transition').length,roto:subset.filter(c=>c.type==='roto').length,
       overlay:subset.filter(c=>c.type==='overlay').length,glitch:subset.filter(c=>c.type==='glitch').length,
       camera:subset.filter(c=>c.type==='camera').length,params:params.filter(p=>p.version===v).length};
  });
  const controlCount=new Set(params.filter(p=>p.version==='RN').map(p=>p.key)).size;
  const known=new Set([...routeList,...compatibility.routes].map(c=>c.id));
  assert.equal(compatibility.routes.length,policy.ids.length);
  assert(routeList.every(c=>!policy.retired(c.id)));
  policy.checkActive(routeList.filter(c=>c.status!=='缺独立入口'));
  for(const id of h.byCard.keys())assert.ok(known.has(id),'历史未映射 '+id);
  for(const item of now)assert.ok(known.has(item.id),'回执缺少入口 '+item.id);
  for(const item of routeList)assert.ok(item.visual&&item.input&&item.writer&&item.source&&item.recipe!==undefined);
  for(const p of expanded)assert.ok(p.writer.includes('#L')&&p.title&&p.unit,p.version+' '+p.id+' '+p.key);
 for(const file of ['legacy-data.cjs','legacy-index.cjs','import-legacy.cjs','contracts.cjs','history.cjs','ledger.cjs','ledger-view.cjs',
  'catalog-policy.cjs','archive-ledger.cjs','archive-ledger.test.cjs','../tests/retired-presets.test.cjs',
  'receipt-links.cjs','receipt-links.test.cjs','capture-proof.cjs','capture-proof.test.cjs','interaction-51.cjs','interaction-51.test.cjs',
  ...(options.chocolate?['chocolate-profile','chocolate-qa','chocolate-cover','chocolate-audit','studio-atlas','studio-assets','studio-evaluate',
   'studio-import','studio-ledger','studio-fixture','studio-pixels','studio-gallery'].map(f=>'../qa/'+f+'.cjs'):[]),
    'heritage-schema.cjs','motion-schema.cjs','generate-heritage.cjs','heritage.test.cjs','heritage-ui.js','heritage-writer.jsx',
    'heritage-moves.jsx','heritage-preview.js','heritage-layout.js','motion-harness.cjs','preview-check.cjs','motion.test.cjs','ledger.test.cjs',
    '../heritage-core/src/lib.rs','../heritage-core/src/layout.rs','../heritage-core/registry.json',
 '../heritage-core/src/keyframes.rs','../heritage-core/src/sort_map.rs','../tests/keyframe-actions.test.cjs',
 'freeze-ledger.cjs','../heritage-core/src/gradient.rs','../heritage-core/src/overlay.rs','../heritage-core/src/finish51.rs',
 '../heritage-core/src/emblem.rs','../heritage-core/src/lens51.rs','../Dove/jsx/finish51.jsx',
 '../Dove/js/finish51.js','../Dove/jsx/native-style32.jsx','../Dove/jsx/adapter33.jsx',
    'analysis-fixture.cjs','analysis.test.cjs','legacy-fx-upgrade.cjs','interaction-audit.cjs','interaction-notes.cjs',
    '../Dove/js/vision-engine.cjs','../vision-core/src/lib.rs',
 ...fs.readdirSync(path.join(__dirname,'../qa')).filter(x=>/^legacy-[a-z0-9-]+(?:\.test)?\.cjs$/.test(x)).sort().map(x=>'../qa/'+x)]){
    const f=path.join(__dirname,file);
    if(fs.existsSync(f))readAt(f);
  }
  const sourceList=[...sources.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([file,hash])=>({file,sha256:hash}));
  return {versions,counts,controlCount,publicSummary,cards,params:expanded,modules,routeList,compatibility,moduleRows,oldAliases,fromPlan,sourceList,
    history:{summary:h.summary,frames:h.frames,counts:h.counts,rows:h.columns,failures:h.failures},current:now.filter(r=>!policy.retired(r.id))};
}
const currentOut=path.join(out,'RN-121');
function render(data,destination=currentOut){
  const {counts,cards,params,modules,routeList,moduleRows,oldAliases,fromPlan,sourceList,history,current,compatibility}=data;
  assert.equal(counts.at(-1).total,policy.active);
  assert.equal(compatibility.cards.length,policy.ids.length);
  assert(compatibility.routes.every(c=>!c.capture&&policy.retired(c.id)));
  assert(routeList.every(c=>!policy.retired(c.id)));
 const interact=require('./interaction-51.cjs');
 const files=interact.render(interact.make());
  const add=(name,rows,columns)=>{files[name+'.csv']=csv(rows,columns);};
  add('00-逐版统计',counts,{version:'版本',total:'统计口径内的卡片和运镜',visible:'库中列举',declarations:'源码声明总数',retired:'已移除但保留兼容',retiredParams:'兼容参数行数',transition:'转场',roto:'单列 Roto',overlay:'独立叠加',glitch:'故障',camera:'运镜',params:'参数作用域行'});
  add('01-全量迁移台账',routeList,{category:'类别',publicGroup:'图鉴分类',name:'名称',id:'目标 ID',entry:'新入口',status:'状态',historical:'历版入口',aliases:'检索别名',decision:'保留依据与待验差异',migration:'工程处理',source:'声明位置',writer:'写入入口',recipe:'当前配方与控件初值',input:'适用输入',visual:'审片目标',risk:'历史异常与验证重点',tests:'相关回归文件',evidence:'历史实测摘要',proofRows:'历史原表索引',windows:'本轮 Windows x64',silicon:'本轮 macOS Apple 芯片',intel:'本轮 macOS Intel'});
  add('02-逐版原始配方',cards,{version:'版本',category:'类别',name:'原名',id:'原 ID',visible:'库中列举',engine:'入口类型',targets:'候选或历史 ID',targetStatus:'已移除项说明',lead:'常用调节',pair:'双输入标记',tier:'实现状态标记',source:'原始声明',entry:'原始写入入口',recipe:'合并初值',raw:'原始定义'});
  const paramFields={version:'版本',type:'类别',name:'名称',id:'入口 ID',scope:'作用域',key:'字段',title:'参数名',unit:'单位',default:'初值',min:'下限',max:'上限',step:'步长',condition:'依赖',decl:'定义位置',writer:'写入路径',resolution:'候选对应与差异',prior:'相关历史行'};
  add('03-参数与单位',params,paramFields);
  add('04-历史别名冲突',oldAliases,{version:'版本与字典',key:'旧别名',oldTarget:'历史解析结果',override:'方向覆盖',newTarget:'关联 ID',status:'已移除项说明',method:'处理',source:'依据'});
  add('05-模块与验收',moduleRows,{name:'功能',location:'当前实现',trail:'历版同路径线索',check:'核查方法',tests:'相关测试',status:'状态'});
  add('06-曲线震动及引导',modules,{version:'版本',module:'模块',id:'ID',name:'名称',source:'定义位置',config:'原始配方'});
  add('07-历史实测逐行',history.rows,{round:'历史批次',run:'运行',engine:'内容号',id:'入口 ID',key:'字段',source:'原表行',data:'完整原始行'});
  add('08-历史反例',history.failures,{round:'历史批次',run:'运行',id:'入口 ID',issue:'异常或待复验点',source:'记录位置',evidence:'原图索引'});
  add('09-三点一文档追溯',fromPlan,{name:'效果名',id:'对应 ID',ref:'文档定位',remark:'凭据性质'});
  add('10-来源指纹',sourceList,{file:'项目相对路径',sha256:'SHA-256'});
 const receiptFields={id:'目标 ID',os:'平台',round:'批次',content:'内容号',scope:'口径',frames:'实拍帧或采样数',uid:'原生实例 UID',issue:'原批次有提示',result:'实测结果与范围',freeze:'冻结清单',freezeSha256:'清单 SHA-256',proof:'证据',sha256:'证据 SHA-256',cross:'交叉核对',crossSha256:'核对记录 SHA-256',caseProof:'单项原始记录',caseSha256:'原始记录 SHA-256',sourceGroup:'历史源组',project:'2.8.5 工程 SHA-256',frozenEngine:'Rust 引擎 SHA-256'};
 add('11-本轮实机回执',current,receiptFields);
 add('15-已移除入口与旧工程兼容',compatibility.routes.map(c=>{
  const declaration=compatibility.cards.find(d=>d.id===c.id);
  return {...c,lead:declaration.lead,raw:declaration.raw};
 }),{id:'原 ID',name:'原名',status:'状态',entry:'新建入口',historical:'历版入口',aliases:'历史别名',
    decision:'移除范围',migration:'旧工程读调',source:'旧工程配方声明',writer:'写入路径',lead:'兼容调节',recipe:'合并配方初值',
    raw:'原始默认配方',tests:'回归入口',evidence:'历史实测摘要',risk:'待复核事项'});
 add('16-旧工程兼容参数',compatibility.params,{status:'状态',...paramFields});
 add('17-已移除项历史回执',compatibility.receipts,{status:'状态',...receiptFields});
  if(data.edition?.sample==='chocolate-960'){
   const routes=routeList.map(c=>({id:c.id,name:c.name,release:data.edition.release,inputDigest:data.edition.inputDigest,...c.capture}));
   policy.checkActive(routes);assert.equal(routes.length,policy.active);assert(routes.every(c=>c.content===data.edition.source&&c.round===data.edition.tag&&c.frame&&c.poster));
   add('14-巧克力预览索引',routes,{name:'名称',id:'目标 ID',release:'封装内容号',content:'拍摄内容号',round:'拍摄批次',uid:'宿主 UID',
    first:'首帧',last:'末帧',peak:'AE 回执峰帧',cover:'封面相对序号 (0–11)',posterFrame:'封面原帧',poster:'封面原图',posterSha256:'封面 SHA-256',
    frame:'AE 回执峰帧原图',peakSha256:'峰帧 SHA-256',sheetProof:'12 帧图集',sheetSha256:'图集 SHA-256',reference:'12 帧原片对照',referenceSha256:'对照 SHA-256',
    caseProof:'宿主回执',receiptSha256:'回执 SHA-256',proof:'全组读数',qualitySha256:'全组读数 SHA-256',inputDigest:'双镜头来源 SHA-256'});
  }
  files['迁移台账.json']=JSON.stringify(data)+'\n';
  const view=require('./ledger-view.cjs');
  files['迁移台账.html']=view.html(data,destination);
  const localNote=view.note(data);
  files['说明.md']=destination===out?localNote:localNote.replace(/\]\(([^)\r\n]+)\)/g,(orig,file)=>{
    if(Object.hasOwn(files,file))return orig;
    const resolved=path.resolve(out,file);if(!fs.existsSync(resolved))return orig;
    return ']('+path.relative(destination,resolved).replace(/\\/g,'/')+')';
  });
  return files;
}
function output(data,check=false,destination=currentOut){
  const {counts,cards,params,routeList,sourceList,history,current,compatibility,edition}=data;
  if(edition){
    assert.match(edition.release,/^[a-f0-9]{8}$/);
    assert(!Object.hasOwn(require('./archive-ledger.cjs').known,edition.release),'historical releases are read-only');
  }
  assert.equal(destination,edition?path.join(out,'冻结-'+edition.release):currentOut,'unexpected ledger destination');
  const files=render(data,destination);
  if(!check&&!fs.existsSync(destination))fs.mkdirSync(destination);
  assert(fs.lstatSync(destination).isDirectory()&&fs.realpathSync(destination)===destination);
  if(!check)assert.equal(fs.readdirSync(destination).length,0,'existing ledger, use check');
  for(const [name,s] of Object.entries(files)){
    const target=path.join(destination,name);
    if(check)assert.ok(fs.existsSync(target)&&fs.readFileSync(target,'utf8')===s,name+' 与当前源码不一致');
    else fs.writeFileSync(target,s,{flag:'wx',encoding:'utf8'});
  }
  console.log(JSON.stringify({mode:check?'check':'generate',output:rel(destination),files:Object.keys(files).length,sources:sourceList.length,
    cards:cards.length,parameterRows:params.length,historyRows:history.rows.length,latest:counts.at(-1),
    uniqueCandidates:routeList.length,retired:compatibility.routes.length,retiredParams:compatibility.params.length,pending:routeList.filter(c=>c.status==='缺独立入口').length,currentReceipts:current.length}));
}
if(require.main===module){
 const args=process.argv.slice(2);assert(args.length<=1);
 const mode=args[0]||'--dry';assert(['--dry','--build','--check'].includes(mode));
 const data=makeLedger();
 if(mode==='--dry'){
  const files=render(data);
  console.log(JSON.stringify({mode,latest:data.counts.at(-1),files:Object.keys(files).length,routeCount:data.routeList.length,
   compatibility:data.compatibility.routes.map(r=>r.id),currentReceipts:data.current.length,compatibilityReceipts:data.compatibility.receipts.length}));
 }else{
  if(mode==='--build')assert(!fs.existsSync(currentOut),'current ledger already exists, use --check');
  output(data,mode==='--check');
 }
}
module.exports={makeLedger,render,output,csv,currentOut};
