'use strict';
const path=require('node:path');
const {root,out}=require('./legacy-data.cjs');
function app(data) {
  const $=id=>document.getElementById(id);
  function el(tag,text,kind){
    const a=document.createElement(tag);
    if(text!==undefined)a.textContent=String(text);
    if(kind)a.className=kind;return a;
  }
  function val(x){return x==null?'':typeof x==='object'?JSON.stringify(x):String(x);}
  function link(file,text){
    const a=el('a',text||file.split('/').pop());a.href=data.base+'/'+file;a.target='_blank';a.rel='noopener';a.title=file;return a;
  }
  function section(name,body){
    const v=el('section');v.appendChild(el('h3',name));v.appendChild(typeof body==='string'?el('p',body):body);$('item').appendChild(v);
  }
  function detail(c){
    $('item').replaceChildren();
    if(!c)return;
    const title=el('h2',c.name);title.appendChild(el('small',c.id));$('item').appendChild(title);
    const chips=el('div',undefined,'chips');
    for(const s of [c.category,c.status,c.entry])chips.appendChild(el('span',s));$('item').appendChild(chips);
    if(c.capture){
      const r=c.capture,ref=el('p');
      if(data.edition.sample==='chocolate-960'){
        const box=el('div'),sheet=el('img'),col=r.cover%6,row=Math.floor(r.cover/6);
        box.style.cssText='overflow:hidden;width:min(100%,288px);aspect-ratio:16/9;border-radius:9px;background:#392118;margin:.75rem 0';
        sheet.style.cssText='display:block;width:600%;max-width:none;height:auto;transform:translate('+(-col/6*100)+'%,'+(-row*50)+'%)';
        sheet.alt=c.name+' · 巧克力实拍，封面第 '+r.posterFrame+' 帧';
        sheet.src=data.base+'/'+r.sheetProof;box.appendChild(sheet);$('item').appendChild(box);
        ref.append('候选 '+data.edition.release+' · 巧克力实拍 '+r.content+' / '+r.round+' · '+r.first+'–'+r.last+' 帧\n',
          link(r.poster,'库封面 F'+r.posterFrame+'（相对序号 '+r.cover+'）'),'　',link(r.frame,'AE 回执峰帧 F'+r.peak),'　',
          link(r.sheetProof,'效果图集'),'　',link(r.reference,'原片图集'),'　',link(r.caseProof,'宿主回执'),'　',link(r.proof,'全组读数'));
      }else ref.append('候选 '+data.edition.release+' · 预览来自 '+r.content+' / '+r.round+' · ',link(r.caseProof,'宿主回执'),'　',link(r.frame,'峰值原图'),'　',link(r.proof,'全组读数'));
      section('预览来源',ref);section('采样结果',r.result);
    }
    section('审片目标',c.visual);section('输入',c.input);section('保留与迁移',c.decision+c.migration);
    section('关键反例与风险',c.risk);
    const place=el('p');
    place.append('配方 ',link(c.source),'　写入 ',link(c.writer.split(' · ')[0]),'　',c.writer.split(' · ').slice(1).join(' · '));
    section('源码与相关回归',place);
    $('item').appendChild(el('p',c.tests,'small'));
    const controls=data.params[c.id]||[];
    if(controls.length){
      const t=el('table'),head=el('tr');
      for(const s of ['参数','初值','范围','单位','位置'])head.appendChild(el('th',s));t.appendChild(head);
      for(const [key,name,v,min,max,unit,writer] of controls){
        const row=el('tr');
        const cell=el('td',name);cell.appendChild(el('small',key));row.appendChild(cell);
        for(const s of [val(v),min==null?'':min+' 至 '+max,unit])row.appendChild(el('td',s));
        const ref=el('td');ref.appendChild(link(writer.split(' · ')[0]));row.appendChild(ref);t.appendChild(row);
      }
      const box=el('div',undefined,'grid');box.appendChild(t);
      section('本版参数与单位',box);
    }
    section('本轮分平台回执',['Windows x64　'+c.windows,'macOS Apple 芯片　'+c.silicon,'macOS Intel　'+c.intel].join('\n'));
    section('历史实测，独立批次',c.evidence);
    const refs=el('div',undefined,'refs');
    for(const ref of c.proofRows)refs.appendChild(link(ref));
    $('item').appendChild(refs);
    section('历版入口',c.historical.split(' | ').join('\n'));
    if(c.aliases.length)section('可追溯名称与别名',c.aliases.join('　'));
  }
  const model=data.routes.map(c=>({...c,search:[c.id,c.name,c.category,c.aliases.join(' '),c.historical,c.visual,
    ...(data.params[c.id]||[]).map(p=>p[0]+' '+p[1])].join(' ').toLowerCase()}));
  for(const v of new Set(model.map(c=>c.category)))$('category').add(new Option(v,v));
  function show(){
    const search=$('query').value.trim().toLowerCase().split(/\s+/);
    const subset=model.filter(c=>(!$('category').value||c.category===$('category').value)&&
      (!$('gap').checked||c.status==='缺独立入口')&&search.every(k=>c.search.includes(k)));
    $('results').textContent=subset.length+' 项';
    $('list').replaceChildren();
    for(const card of subset){
      const button=el('button');button.type='button';
      button.append(el('span',card.name),el('small',card.id+'　'+card.category));
      if(card.status==='缺独立入口')button.appendChild(el('i','待补'));
      button.onclick=()=>{
        const prev=$('list').querySelector('[aria-current=true]');
        if(prev)prev.removeAttribute('aria-current');
        button.setAttribute('aria-current','true');
        detail(card);$('item').scrollTop=0;
      };
      $('list').appendChild(button);
    }
    if(subset.length)$('list').firstChild.click();else $('item').replaceChildren(el('p','没有匹配项，试试原名或参数名。'));
  }
  $('query').oninput=show;$('category').onchange=show;$('gap').onchange=show;show();
}
function html(data,destination=out){
  const params={};
  for(const p of data.params.filter(x=>x.version==='RN'))(params[p.id]||=[]).push([p.key,p.title,p.default,p.min,p.max,p.unit,p.writer]);
  const routes=data.routeList.map(({recipe,...c})=>c);
  const base=path.relative(destination,root).replace(/\\/g,'/');
  const info=JSON.stringify({params,routes,base,edition:data.edition}).replace(/</g,'\\u003c').replace(/[\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16));
  const last=data.counts.at(-1),pending=routes.filter(c=>c.status==='缺独立入口').length;
  const retained=data.compatibility?.routes.length||0;
 const documents=['01-全量迁移台账.csv','02-逐版原始配方.csv','03-参数与单位.csv','04-历史别名冲突.csv','05-模块与验收.csv','07-历史实测逐行.csv','08-历史反例.csv','10-来源指纹.csv','11-本轮实机回执.csv','12-五点一交互.csv','13-五点一交互源码.csv','五点一交互核对.md','说明.md'];
 if(data.edition?.sample==='chocolate-960')documents.push('14-巧克力预览索引.csv');
 if(retained)documents.push('15-已移除入口与旧工程兼容.csv','16-旧工程兼容参数.csv','17-已移除项历史回执.csv');
  return '<!doctype html><html lang="zh-Hans"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>德芙 Dove · 迁移台账</title>'+
    '<style>*{box-sizing:border-box}body{margin:auto;max-width:1350px;background:#faf7f2;color:#332521;font:15px/1.6 "Segoe UI","Microsoft YaHei UI",sans-serif;padding:1.4rem}header{display:flex;align-items:baseline;flex-wrap:wrap;gap:.8rem}h1,h2,h3,p{margin:0}h1{font-size:23px}h2{font-size:26px}h3{font-size:14px;letter-spacing:.06em;color:#78452b;margin-bottom:4px}strong{font-size:20px;color:#753e24}a{color:#7e4227;text-underline-offset:3px}nav,.refs,.chips{display:flex;gap:.4rem 1rem;flex-wrap:wrap}nav{font-size:13px;margin:1rem 0}main{display:grid;grid-template-columns:minmax(240px,30%) 1fr;gap:1rem}aside,article{height:calc(100vh - 190px);min-height:430px;background:white;border:1px solid #e8dfd5;border-radius:16px}aside{display:flex;flex-direction:column;overflow:hidden}article{overflow:auto;min-width:0;padding:1.3rem 1.5rem}#list{overflow:auto}small,.small{display:block;font:12px/1.5 Consolas,monospace;color:#75675e;overflow-wrap:anywhere}section{margin-top:1.15rem}p{white-space:pre-line;overflow-wrap:anywhere}label,.refs{font-size:13px}.chips span{font-size:12px;background:#f6ede3;color:#78452b;padding:.25rem .55rem;border-radius:6px}.chips{margin-top:.5rem;gap:.4rem}.filters{padding:.85rem;display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}input,select,button{font:inherit;color:inherit}input[type=search]{width:100%;padding:.5rem;border-radius:8px;border:1px solid #ddcdc2}select{border:0;padding:.3rem;background:#faf7f2;border-radius:6px}#results{font-size:12px;margin-left:auto}button{position:relative;text-align:left;display:block;border:0;background:#fff;width:100%;padding:.65rem 1rem;border-top:1px solid #f2e9e1;cursor:pointer}button[aria-current=true]{background:#613b2c;color:white}button[aria-current=true] small{color:#eadcd6}button:not([aria-current]):hover{background:#fbf1e7}i{position:absolute;right:1rem;top:.75rem;font-style:normal;font-size:12px;border:1px solid;padding:0 .3rem;border-radius:4px}.grid{overflow:auto;max-height:360px}table{width:100%;font-size:13px;border-collapse:collapse}th{background:#f7f0e8;text-align:left;position:sticky;top:0}th,td{padding:.45rem;border-bottom:1px solid #f1eae3}td{max-width:200px;overflow-wrap:anywhere}tr:hover{background:#faf7f2}@media(max-width:760px){body{padding:.7rem}main{grid-template-columns:1fr}aside{height:42vh;min-height:240px}article{height:auto;padding:1rem}h2{font-size:22px}}</style>'+
    '<header><h1>德芙 Dove · 迁移台账</h1><span>本版入口 <strong>'+last.total+'</strong></span><span>缺独立入口 <strong>'+pending+'</strong></span><span>旧工程兼容 <strong>'+retained+'</strong></span><span>历版参数作用域 <strong>'+data.params.length+'</strong></span></header>'+
    '<p>按机制归并。旧版样张和源码声明仅作追溯，实机验收按平台及冻结内容号单独记录。</p>'+
    (retained?'<p>已移除的入口不参与搜索、预览或待补统计。旧工程默认值与读调映射见 15–17 表。</p>':'')+'<nav>'+ 
    documents.map(d=>'<a href="'+d+'">'+d.replace(/^\d+-|\.\w+$/g,'')+'</a>').join('')+'</nav>'+
    '<main><aside><div class="filters"><input type="search" id="query" placeholder="搜卡名、旧 ID 或参数" aria-label="搜索卡名、旧 ID 或参数"><select id="category" aria-label="分类"><option value="">所有分类</option></select><label><input type="checkbox" id="gap">只看待补</label><span id="results" aria-live="polite"></span></div><div id="list"></div></aside><article id="item"></article></main>'+
    '<script>('+app.toString()+')('+info+');</script></html>\n';
}
function note(d){
  const last=d.counts.at(-1),missing=d.routeList.filter(c=>c.status==='缺独立入口');
  const cases=d.current.filter(x=>x.caseProof),sum=rows=>rows.reduce((n,x)=>n+Number(x.frames),0);
  const detail=Array.from(new Set(cases.map(x=>x.scope))).map(scope=>{
    const group=cases.filter(x=>x.scope===scope);
    return '|'+[scope,group.length,new Set(group.map(x=>x.id)).size,sum(group),group.filter(x=>x.issue).length].join('|')+'|';
  });
  const e=d.edition;
  return ['# 德芙 Dove 迁移台账','',
    ...(e?['候选内容号 '+e.release+'。预览来自 Windows 实机 '+e.source+' / '+e.tag+'，共 '+last.total+' 项，每项 12 帧，640×360。逐卡可看峰值图片与回执。封装预览后内容号发生改变，最终宿主验证另查实测报告。','',
    '当前清单 SHA-256 为 '+e.freezeSha256+'，预览来源档案 SHA-256 为 '+e.traceSha256+'。','',
    ...(e.sample==='chocolate-960'?['[巧克力预览索引](14-巧克力预览索引.csv) 单列 '+last.total+' 个入口。图集每格 288 × 162，封面序号从 0 起，共 '+e.posterOverrides+' 项封面与回执峰帧不同。这里的峰帧按 AE 宿主回执记录，亮度、速度或几何变化的视觉峰值仍需按效果机制另核。此前其他镜头的逐卡预览保留在历史档案，不计入本版预览。','',
      '双镜头输入清单 SHA-256 为 '+e.inputDigest+'。完整图集 '+e.pack+'，逐帧读数 SHA-256 为 '+e.digest+'。','']:[]),
    '在开发目录执行以下核对，不会连接 AE。','',
    '    node --max-old-space-size=768 inventory/freeze-ledger.cjs '+[e.release,e.tag,e.pack,e.digest,e.asset,'verify'].join(' '),'']:[]),
    '双击“迁移台账.html”离线检索。每项可查看新旧入口、审片目标、参数与写入器、历史实测和分平台缺口。表格中的路径相对项目根目录，#L 后为源码行号。离开工作区后表格和检索仍可用，源码链接依赖原始目录结构。','',
    '## 范围和统计口径','',
    'RN 指当前 rust-next 的面板注册表和宿主静态定义。当前 '+last.total+' 个入口，包括 '+last.transition+' 张转场、'+last.roto+' 个单列 Roto、'+last.overlay+' 种叠加、'+last.glitch+' 个故障配方及 '+last.camera+' 个运镜。缺独立入口 '+missing.length+' 项。注册数量不代表完成或通过。','',
    '以上按源码类型归类。图鉴按浏览分类列为 '+Object.entries(d.publicSummary).map(([label,n])=>n+' 张'+label).join('、')+'。主体液态玻璃显影在源码中属于转场，在图鉴中归入主体。叠加包含故障配方。','',
    '## 已移除入口与旧工程兼容','',
    '本版移除 '+d.compatibility.routes.map(c=>c.name+'（'+c.id+'）').join('、')+'。素材库、新建、卡片搜索、图集、待补项和本版验收分母都不含这三项。已保存的图层仍须能按原 ID 读取并调节，旧工程的已存数值优先。其他效果共用的窗口参数按实例条件保留。','',
    'RN 仍有 '+last.declarations+' 套源声明，其中 '+last.retired+' 套仅用于兼容。原始默认配方、别名及旧版本对应关系见 [15 表](15-已移除入口与旧工程兼容.csv)，另有 '+last.retiredParams+' 条 [兼容参数](16-旧工程兼容参数.csv) 和 '+d.compatibility.receipts.length+' 条 [兼容项历史回执](17-已移除项历史回执.csv)。这些回执来自旧批次，当前内容号的旧工程复验单列。','',
    '| 版本 | 转场 | 单列 Roto | 独立叠加 | 故障 | 运镜 | 统计项数 | 参数作用域行 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...d.counts.map(c=>'| '+[c.version,c.transition,c.roto,c.overlay,c.glitch,c.camera,c.total,c.params].join(' | ')+' |'),'',
    '5.1 的 54 张转场中已含 5 张 Roto 转场，另有 4 个独立主体操作。4.0 与 5.0 的故障逐张比对通道及频率后归并。5.1 的八个通道和互斥定义另列。旧版柔光、柔焦继续独立。5.1 的同名别名字典有冲突，见 04 表。3.1 在根目录找到的是方案，按文档追溯，未当作已运行版本。','',
    '03 表共有 '+d.params.length+' 个“版本、入口、字段”组合，当前版有 '+d.controlCount+' 个不同字段名。共享控件按适用入口重复列出。5.1 的面板初始值和每次选卡覆盖值按声明合并，包含被条件隐藏的共用控制。单位来自控件标签或写入计算，未标明量纲处记为无量纲。字段对应是候选索引。异名、单位变化、时长换算、开关、曲线、手改值及实际视觉效果必须按旧工程副本另验。不能将表中合并默认值覆盖到用户项目。','',
    '写入路径给出实际宿主分派函数或表达式定义。回归文件表示相关检查范围，运行结果独立保存。画面描述用于审片，不代表已有同源实拍。','',
    '另见 [63 张配方结构](63张配方结构.csv)、[八项优先审片](八项优先审片.md) 与 [关键帧面板离线检查](关键帧面板-离线.json)。早期故障的动态数据融化和像素拉丝瀑布各有普通叠加和逐帧增强两种路径，保留原 ID，不重复统计入口。普通路径保留单层可编辑调节，丝滑路径对应方向及可信度位移图和按亮度排序的位移图。手动检查需核对真实引导图图层 ID 和源帧时钟。','',
    '## 五种早期叠加与色深','',
    '闪白、漏光、柔光、切片和柔焦各自保留当前调节与可选 5.0 曲线。03 表把五个独立的强度上限 200、柔焦倍率上限 300，以及光色、方向、方式、种子和条数列为兼容参数。5.0 切片面板显示 2–30 条，原脚本写入限制为 2–24 条。其余只在旧卡片上声明的控件也保留索引，按源码注明实际读写情况。','',
    '旧实例保留创建时的配方。新建 16 或 32 位柔焦改用镜像延展和三遍原生方框模糊，按受控图边缘过渡宽度换算半径。扩边取样、伽马和边缘亮度可能与旧版不同。新建经典故障的回声只补偿本支路，归零、手改保护、切换工程位深都需分别复核。','',
    '原生键另见 [Windows 实机回执与两版 Rust 的同输入核对](关键帧同输入-aac7bada-edf177689d3f/原生关键帧复核.md)。aac7bada 上检查了 15 个操作、两次烘焙、撤销重做、保存重开、恢复与手改保护。归档引擎与 abd3f8da 对应的 50 个采样时刻一致。此次离线核对未运行新版 AE 宿主。','',
    '旁路与旧版帧见 [受控图 608 帧复核](色卡-pr1-pr2-rd1b-rd2-rd3-ov1-ov2-37478648cf66/受控画面复核.md)。其中 1684170f 在旧式柔焦上仍出现不透明素材边缘漏底。诊断原生效果时的独立结果不代表修订版成品已经通过。','',
    '5.1 的控制、分组、旧版控件识别和当前对应代码单列在 [交互核对](五点一交互核对.md)、[逐控件清单](12-五点一交互.csv) 和 [源码指纹](13-五点一交互源码.csv)。清单保留名称相近、入口合并、单位变换和未直接迁入的操作。','',
    '物体匹配的 [原版和 Rust 同输入复核](物体匹配-12348dfad510/同输入复核.md) 记录了合成样本的位移、旋转、尺度误差和低置信拒绝。真实场景、原生宿主和复杂遮挡需另查实拍回执。','',
    '## 证据边界','',
    '历史 07 表汇总 '+d.history.rows.length+' 条历史原始行。61 项逐卡表对应早期 9cc99c61，ae407 画面表对应 1998a2e0。调参复验、迁移修前、迁移复验均各自独立。旧工程复验中 4 项 Roto 仍有 20 → 12 帧数值差异。历史 35 张普通卡的画面统计中有 3 项峰值在第 60 帧，需复核与参数峰位的关系。旧工程迁移和取帧结果不得拼成当前版成绩。','',
    '本台账导入 '+d.current.length+' 条本轮实机回执。空表表示本台账尚未关联对应记录，团队的宿主验证以同级实测资料为准。本轮回执须有平台、运行、冻结内容号、冻结清单与证据路径及两个 SHA-256。Node 模拟、Wasm 构建、安装或源码相同都不构成实机通过。','',
    ...(cases.length?[
      '11 表中有 '+cases.length+' 条额外的独立样本记录，覆盖 '+new Set(cases.map(x=>x.id)).size+' 个不同入口，计 '+sum(cases)+' 个图像样本。相同入口、不同内容号和不同试验分别保留。信号列按有提示的记录计数，包含历史反例、测试图量化差异和需人工判读的画面，不等于失败总数或最终通过项数。','',
      '|样本范围|记录|不同入口|图像样本|有提示的记录|','|---|---:|---:|---:|---:|',...detail,'',
    ]:[]),
    ...(d.current.some(x=>x.content==='7fac62c0')?[
      'Windows x64 的 AE 27.0x78 在 7fac62c0 上打开八份生成的 2.8.5 测试工程副本。50 个目标及 17 个运镜空间按原 UID 核对。每项检查 12 个合成帧，低档、高档、复位分别回读。同一历史帧在重开、复位和移除后与对应基准的最大像素残差均为 0。四项旧 Roto 按实际捕获的 12 帧读取，旧面板标注为 20 帧。',
      '和前轮 b9f26bb3 的 2,124 个采样图比较，轮廓先行（edges）的 6 个调参帧有差异，低高档最大差由 230,400 像素变为 8,657 像素。详见 11 表、17 表、Windows-旧工程-ae501-7fac62c0 文件夹与归档报告的 05 表。这批证据仅对应此次 Windows 冻结内容号和 640 × 360 测试工程。后续源码和 macOS 需要另行验收。',''
    ]:[]),
    '## 仍缺少独立入口','',...(missing.length?missing.map(c=>'- '+c.name+'（'+c.id+'）'):['本表无空白入口，仍需逐平台验收。']),'',
    '## 复现','',
    '在开发目录 next/rust-next 开 PowerShell。脚本读取根目录的只读旧源码与原计划的历史证据，不运行 AE。先确认生成文件一致，再生成并验证台账。','',
    '    node inventory/generate-heritage.cjs --check',
    '    node --max-old-space-size=768 --expose-internals --test --test-concurrency=1 inventory/*.test.cjs',
    '    node inventory/interaction-audit.cjs --check',
    '    node --max-old-space-size=768 --test --test-concurrency=1 qa/legacy-qa.test.cjs tests/keyframe-actions.test.cjs qa/legacy-chart-bands.test.cjs qa/legacy-chart-optics.test.cjs',
    '    node inventory/revision-audit.cjs --dry',
    '    node inventory/legacy-fx-upgrade.cjs --check',
    '    node --max-old-space-size=768 inventory/archive-ledger.cjs dc35a8da',
    '    node --max-old-space-size=768 inventory/archive-ledger.cjs bf3735c0',
    ...(d.current.some(x=>x.content==='7fac62c0')?['    node inventory/import-legacy.cjs ae501 7fac62c0 hot-5 report-1797696000086 --check']:[]),
    '    node --max-old-space-size=768 inventory/receipt-links.cjs --check',
    ...(e?[]:['    node --max-old-space-size=768 inventory/ledger.cjs --dry',
    '    node --max-old-space-size=768 inventory/ledger.cjs --build',
    '    node inventory/interaction-51.cjs --check',
    '    node --max-old-space-size=768 inventory/ledger.cjs --check']),'',
    '历史逐卡实拍关联表由 receipt-links.cjs 只读复核，保留移除前的统计。未封装版的 --build 只在新目录 RN-121 首次生成。已有目录使用 --check。历史冻结版只读核验清单、逐项回执与帧摘要。如需读取全部原图重新核对字节，可在 archive-ledger.cjs 的版本号后附加 --images。该选项额外重算归档原帧和导入图文件的 SHA-256。','',
    '若手动修改了 inventory 的共享定义或模板，先运行 node inventory/generate-heritage.cjs。变更后重编译使用 registry.json 的 Rust 目标，并重新冻结面板。',''].join('\n');
}
module.exports={html,note};
