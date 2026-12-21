#!/usr/bin/env python3
"""Frozen content profiles; purely local. Reading one never executes a build."""
from pathlib import Path
import json,hashlib,re,os,stat
BASE=Path(__file__).resolve().parent
PROFILES=BASE/'profiles'
LEGACY='027029e8'
INITIAL='ad6853e7'
CREDIT='33faa8a9087f11591f90863bd682f43bdc6c666c84957c54128a77d1dfa2f2d8'
SEALED={LEGACY:'f89442972c2d7842b4f896b075e3d84a6f45a419e868b0406565703d5b31bc5b',INITIAL:'3430a21da2f5afedac0e073a7603fcafd87355dab85c2d6a64fed7157a2489bf'}
HINT='1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a'
AUDIO_LEDGER='38602cf060d63cab99e7314674a974c3a2c941dfca7dcbfa4e9f18943376e342'
MODEL='d977a0a7a8c1b78cf87d72ab0e2a4b0f152bb315e949c285bb53cbe2297d320d'
MANIFEST='8d22d5d45a8645f9ccc677af924239885e3649f17bf272cb231f6661b6776fe6'
PINS={'cargo-evidence.json':'2ecdd359f387fb354c3158ac93d9ebebae992fc756a16b78387447b4611b8b1e',
 'runtime-evidence.json':'1ba453b9ed72887f0cac6ad55c3633982e9f301596d46d11acaccf0c51b418a3',
 'notice-files.json':'c6bc7586a53d9ed3b9b5ef090d635165bcb8c486ec8df910be14e4275cd3eea0'}
MODULES={'engine.wasm':'core','vision.wasm':'vision-core','audio.wasm':'audio-core'}
GRAPH='c347fd623c3a327240ad778e1872b6d2ed11c6e3b3ff1f3eeeadf5d4454e5d73'
LOCK_NAMES={'Notices/locks/'+p+'/Cargo.lock' for p in MODULES.values()}
DRIVER={'audio-core/qa/build.ps1':'7d3e627e88b68aa868d8125133cfd23b7ec138daab7fa2ab9e9ce0afc2f45d70'}
HINT_INPUTS=('audio-core/qa/build-hints.ps1','audio-core/hints/lib.rs','audio-core/hints/model.rs')
ROUTE=['rustc','lib.rs','--crate-name','dove_audio_hints','--edition','2021','--crate-type','cdylib','--target','wasm32-unknown-unknown','-O','-C','codegen-units=1','-C','panic=abort','-C','strip=symbols','-C','link-arg=--max-memory=4194304']
def require(value,reason):
 if not value:raise ValueError(str(reason))
def sha(data):return hashlib.sha256(data).hexdigest()
def dump(obj):return (json.dumps(obj,sort_keys=True,indent=2,ensure_ascii=False)+'\n').encode('utf8')
def regular(p,folder=False):
 s=p.lstat()
 require((stat.S_ISDIR if folder else stat.S_ISREG)(s.st_mode) and not p.is_symlink() and
         not getattr(s,'st_file_attributes',0)&0x400 and (folder or s.st_nlink==1),'Non-regular or linked path '+str(p))
 return p
def read(p):
 require(p.resolve()==p.absolute(),'Indirect input '+str(p))
 return regular(p).read_bytes()
def fingerprint(p):return sha(read(p))
def parse(raw):
 def checked(rows):
  out=dict(rows);require(len(rows)==len(out),'Duplicate object key');return out
 return json.loads(raw.decode('utf-8-sig'),object_pairs_hook=checked)
def get(root,name):return parse(read(root/name))
def valid_code(code):require(isinstance(code,str) and re.fullmatch('[0-9a-f]{8}',code),'Expected an 8 digit lower-case content ID')
def safe_name(name):
 return bool(isinstance(name,str) and name and len(name)<360 and '\\' not in name and ':' not in name and
  not any(x in ('','.','..') or x.endswith((' ','.')) for x in name.split('/')) and not any(ord(x)<32 for x in name))
def profile_folder(code):valid_code(code);return PROFILES/code
def notice_root(code):return BASE if code==LEGACY else profile_folder(code)
def stock():
 for name,pin in PINS.items():require(fingerprint(BASE/name)==pin,'Baseline evidence drift '+name)
 index=get(BASE,'notice-files.json');cargo=get(BASE,'cargo-evidence.json')
 data=get(BASE,'Notices/DEPENDENCIES.json')
 require(cargo['deps']==data['engineDependencies'] and data['releaseClearance']=='incomplete','Baseline dependencies changed')
 require(data['platformRuntimes']==get(BASE,'runtime-evidence.json')['runtime'],'Baseline runtimes changed')
 require(len(index)==31 and set(cargo['artifacts'])==set(MODULES),'Unexpected baseline inventory')
 for name,row in index.items():
  require(safe_name(name) and name.startswith('Notices/'),'Untrusted baseline name')
  b=read(BASE/name)
  require(len(b)==row['bytes'] and sha(b)==row['sha256'],'Baseline notice drift '+name)
 return index,cargo,data
# These are adapter code identities, independent of the frozen model, the
# training evidence and the compiler. Pin each complete call path together.
HINT_LEGACY_PATH={
 'js/audio-hints.js':'50cfe88c0e4844a3196cb2a2a4e882886a9cf739dae031669f13d15e1bfd77ae',
 'js/audio-worker.js':'37c0acee150f9c2905d4f099bbe9cfd16f0ffd2e5fac1f56f06f79b1bf1a141a',
 'js/audio-runner.js':'32a9f89a35905ce3b0f426863e7754081d151f1b27e77a35f60cf46e5b1d8036',
}
HINT_WORKER_PATH={
 'js/audio-hints.js':'401f119d97e326672db48e397c9582e026c3e6a23a093917c61f5a7f2f9d829d',
 'js/audio-worker.js':'d73c864cc99643433899e42a6f22d6d08cfc7a30ff16e2df9e95165975035666',
 'js/audio-runner.js':'3894ee9425ba62235d007b300d28f736fd7f0d392895b9fdba43ce1ef255f516',
}
# Same local inference and model. Pass the integer-anchored window and
# the crop identity through both the runner and its child.
HINT_ANCHOR_PATH={
 'js/audio-hints.js':'401f119d97e326672db48e397c9582e026c3e6a23a093917c61f5a7f2f9d829d',
 'js/audio-worker.js':'0f0d10a9a92cb6c833e510cca7810f63ec3bfc0e5f2b82e71017a5c869e14529',
 'js/audio-runner.js':'d03fe4f74130e591baf9c412eb70bdce81e921c51a934931d527dcbb6b54e8f8',
}
def hint_route(files):
 for path in (HINT_LEGACY_PATH,HINT_WORKER_PATH,HINT_ANCHOR_PATH):
  if all(files.get(k)==v for k,v in path.items()):return path
 raise ValueError('Unreviewed or mixed audio hint call path')
def hint_record(artifacts,sources,authors):
 result=dict(module='wasm/audio-hints.wasm',sha256=HINT,bytes=artifacts['audio-hints.wasm']['bytes'],
  adapter='js/audio-hints.js',adapterSHA256=sources['js/audio-hints.js'],
  attribution='Notices/HINTS-CREDITS.txt',attributionSHA256=CREDIT,developmentModelSHA256=MODEL,
  training={'BRID':12,'GuitarSet':12},normalizationAndWeights=97,
  sources=authors,trainingRecordingsIncluded=False,annotationsIncluded=False,
  validationRecordingsIncluded=False,automaticReplacement=False)
 route=hint_route(sources)
 if route in (HINT_WORKER_PATH,HINT_ANCHOR_PATH):
  result['execution']={'mode':'local-worker','adapterChain':route.copy()}
 return result
def scope(files,modern):
 require(files.get('CSXS/manifest.xml')==MANIFEST,'Unexpected CEP manifest')
 require({'index.html','camera.html','jsx/bootstrap.jsx','jsx/vendor/json2.js','js/audio-ui.js'}<=set(files),'Incomplete frozen source')
 for name,h in files.items():
  require(safe_name(name) and re.fullmatch('[a-f0-9]{64}',h),'Invalid source record')
  require(not re.search(r'(?i)(?:^|/|[.-])(?:private|annotation[s]?|label[s]?|training|holdout|fixture[s]?|lyrics|jams|beats|bindings\.json)(?:[./_-]|$)',name),'Unreviewed source data '+name)
  require(re.fullmatch(r'(?:CSXS/manifest\.xml|(?:index|camera)\.html|img/[\w.-]+\.svg|img/studio/[\w-]+\.png|css/[\w.-]+\.css|js/[\w.-]+\.(?:cjs|js)|jsx/[\w.-]+\.jsx|jsx/vendor/json2\.js|wasm/[\w.-]+\.wasm)',name,re.ASCII),
    'Unreviewed document, audio, label or media '+name)
 sheets=atlas_names(files)
 gallery=bool(sheets) or CATALOG in files or (modern and {'css/atelier.css','img/dove-script.svg'}<=set(files))
 if gallery:
  require(modern and CATALOG in files and sheets==ATLAS_FILES,'Expected 104 library and 17 camera sheets with their catalog')
  require(not any(re.match(r'^img/(?:poster[-_.])?(?:pip|slit|portal)(?:[-_.]|$)',name,re.I) for name in files),'Unexpected removed poster')
 modules={k[5:] for k in files if k.startswith('wasm/')}
 require(modules==set(MODULES)|({'audio-hints.wasm'} if modern else set()),'Unexpected or missing WASM')
 require(('js/audio-hints.js' in files)==modern,'Hint adapter and module must be paired')
 if modern:
  require(files['wasm/audio-hints.wasm']==HINT,'Unreviewed audio-hints.wasm')
  hint_route(files)
def detect(common):
 boot=common.get('jsx/bootstrap.jsx')
 require(boot is not None,'Missing bootstrap identity')
 matches=[]
 for p in sorted(regular(PROFILES,True).iterdir()):
  if re.fullmatch('[0-9a-f]{8}',p.name):
   regular(p,True)
   if get(p,'profile.json').get('shared',{}).get('jsx/bootstrap.jsx')==boot:matches.append(p.name)
 require(len(matches)==1,'Unknown or ambiguous bootstrap; review its frozen source before release')
 return matches[0]
def load_profile(code,common=None):
 valid_code(code)
 folder=profile_folder(code);root=notice_root(code)
 regular(folder,True)
 record=get(folder,'profile.json')
 require(record['content']==code and record['schema']=='dove-licensed-inputs-v1','Wrong profile')
 require(record['clearance']=='incomplete','Invalid clearance')
 require(sha(dump(record))==read(folder/'profile.sha256').decode('ascii').strip(),'Profile digest changed')
 if code in SEALED:require(sha(dump(record))==SEALED[code],'Known profile changed')
 shared=record['shared'];modern=code!=LEGACY
 scope(shared,modern)
 if atlas_names(shared):
  studio=record.get('studioDemo',{})
  scene,layout=scene_for(studio.get('tag'))
  require(cocoa_tag(studio.get('tag')) and studio.get('sourceManifest')==scene and studio.get('layout')==layout and
   studio.get('script')==shared[CATALOG] and all(type(studio.get(k)) is int and studio[k]==v for k,v in ATLAS_COUNTS.items()),'Atlas evidence not retained')
 else:require('studioDemo' not in record,'Unexpected atlas reference')
 if common is not None:require(common==shared,'Frozen files differ from reviewed snapshot '+code)
 index,cargo,data=stock()
 for name,expected in record['evidence'].items():
  require(name in ('notice-files.json','cargo-evidence.json'),'Unexpected evidence selector')
  require(fingerprint(root/name)==expected,'Reviewed evidence changed '+name)
 require(set(record['evidence'])=={'notice-files.json','cargo-evidence.json'},'Missing reviewed evidence')
 review=get(root,'cargo-evidence.json');notice=get(root,'notice-files.json')
 require(review['deps']==cargo['deps'] and review['graphs']==cargo['graphs'] and review['target']==cargo['target'] and
  review['lockedButUnselected']==cargo['lockedButUnselected'] and review['toolchain']==cargo['toolchain'],'Unreviewed Rust dependency graph')
 require(set(notice)==set(index)|({'Notices/HINTS-CREDITS.txt'}|LOCK_NAMES if modern else set()),'Changed notice inventory')
 for name,row in notice.items():
  if name not in LOCK_NAMES and name not in ('Notices/HINTS-CREDITS.txt','Notices/README.md','Notices/DEPENDENCIES.json'):
   require(index.get(name)==row,'Unreviewed notice '+name)
  b=read(root/name)
  require(len(b)==row['bytes'] and sha(b)==row['sha256'],'Changed notice '+name)
 current=get(root,'Notices/DEPENDENCIES.json')
 require(all(current[k]==v for k,v in data.items() if k!='schema'),'Baseline dependencies not retained')
 require(record.get('studioDemo')==current.get('studioDemo'),'Atlas notice drift')
 require(shared[data['json2']['path']]==data['json2']['sha256'],'Changed vendor JSON code')
 modules=review['artifacts']
 require(set(modules)=={k[5:] for k in shared if k.startswith('wasm/')},'Unmatched WASM')
 for name,a in modules.items():
  require(a['sha256']==shared['wasm/'+name] and a['rustc']==data['compiler']['commit'],'Incorrect artifact '+name)
  if name in MODULES:
   require(a['crate']==MODULES[name] and a['lock']==cargo['artifacts'][name]['lock'],'Wrong Cargo.lock '+name)
 if modern:
  graph=graph_data()
  require(record['graphSHA256']==GRAPH and review['manifests']==graph['inputs'],'Unreviewed manifest evidence')
  for cargoName in MODULES.values():
   rel='Notices/locks/'+cargoName+'/Cargo.lock'
   require(notice[rel]['sha256']==graph['locks'][cargoName+'/Cargo.lock'],'Lock file not retained '+cargoName)
  a=modules['audio-hints.wasm']
  require(a['route']=='rustc' and a['lock'] is None and a['crate'] is None and a['arguments']==ROUTE and a['cargoDependencies']==[],'Hint route must use rustc directly')
  require(a['inputs']==graph['directRustc']['inputs'],'Hint sources do not match independent compilation')
  require(a['sha256']==HINT and a['bytes']==36727 and set(a['inputs'])==set(HINT_INPUTS),'Wrong hint inputs')
  require(notice['Notices/HINTS-CREDITS.txt']['sha256']==CREDIT,'Missing attribution')
  require(current['rustArtifacts']==modules and current['content']==code and current['schema']=='dove-local-technical-notices-v2','Mismatched compiled modules')
  require(current['optionalBeatHints']==hint_record(modules,shared,record['authors']),'Mismatched hint record')
  require(b'HINTS-CREDITS.txt' in read(root/'Notices/README.md'),'README does not reference attribution')
  require(record['audioLedgerSHA256']==AUDIO_LEDGER,'Unknown training evidence')
 else:
  require(modules==cargo['artifacts'] and notice==index,'Unexpected legacy artifact')
 return dict(record=record,root=root,index=notice,cargo=review,data=current)
def graph_data():
 raw=read(BASE/'ad6853e7/graph.json')
 require(sha(raw)==GRAPH,'Changed offline Cargo evidence')
 return parse(raw)
def plugin_at(source):
 source=Path(source).absolute()
 if (source/'Dove').is_dir():source=source/'Dove'
 require(source==source.resolve(),'Indirect source path')
 regular(source,True)
 return source
def shared_files(source):
 source=plugin_at(source);out={};fold=set()
 for folder,dirs,files in os.walk(source,followlinks=False,onerror=lambda e:(_ for _ in ()).throw(e)):
  for n in dirs:regular(Path(folder)/n,True)
  for n in files:
   p=Path(folder)/n;k=p.relative_to(source).as_posix()
   require(len(out)<5000 and safe_name(k) and k.casefold() not in fold,'Bad frozen input '+k)
   require(regular(p).stat().st_size<=8*1024*1024,'Unexpectedly large shared source '+k)
   out[k]=fingerprint(p);fold.add(k.casefold())
 return out
def validate_build_inputs(dev,profile):
 if profile['record']['content']==LEGACY:
  checks={r['crate']+'/Cargo.lock':r['lock'] for r in profile['cargo']['artifacts'].values()}
 else:
  g=graph_data();checks={**g['locks'],**g['inputs'],**g['directRustc']['inputs'],**DRIVER}
 for rel,pin in checks.items():require(fingerprint(dev/rel)==pin,'Reviewed dependency or hint input changed '+rel)
def basic_component_checks(source,shared,modern,atlas_tag=None):
 scope(shared,modern)
 for name,h in shared.items():
  raw=read(source/name)
  require(sha(raw)==h,'Source changed during review '+name)
  if name.startswith('wasm/'):
   require(raw.startswith(b'\0asm\x01\0\0\0'),'WASM version '+name)
   continue
  if name.startswith('img/studio/'):
   check_sheet(raw,scene_for(atlas_tag)[1]);continue
  require(not raw.startswith((b'RIFF',b'RF64',b'FORM',b'ID3',b'fLaC',b'OggS',b'MZ',b'PK\x03\x04')) and raw[4:8]!=b'ftyp','Media or archive signature in code '+name)
  text=raw.decode('utf-8-sig')
  require('\x00' not in text and not re.search(r'(?i)data:(?:audio|video)/|[a-z]:[\\/](?:users|DoveLab)[\\/]|\.jams\b|GuitarSet-|BRID-\d{4}',text),
    'Source may contain private names, media or evaluation labels '+name)
  if name.endswith(('.js','.jsx','.cjs')) and text.lstrip()[:1] in ('[','{'):
   try:json.loads(text)
   except ValueError:pass
   else:raise ValueError('Raw JSON presented as code '+name)
  # The preexisting signed footer contains one vector outline, reviewed unchanged.
  for encoded in re.findall(r'[a-zA-Z0-9+/=]{4096,}',text):
   require(name=='js/kernel.js' and sha(encoded.encode())=='ba7281400c292026dd793bad97dadae30ae50d34e28b2f5e9f6862a769813a27',
      'Unreviewed embedded data in '+name)
def audio_data(shared):
 evidence=BASE.parents[1]/'audio-audit'
 raw=read(evidence/'audit-manifest.json')
 require(sha(raw)==AUDIO_LEDGER,'Audio data review changed')
 ledger=parse(raw);credits=read(evidence/'HINTS-CREDITS.txt');text=credits.decode('utf8')
 require(sha(credits)==CREDIT==ledger['review']['HINTS-CREDITS.txt'],'Hint attribution changed')
 require(all(ledger['product'][k]==v for k,v in DRIVER.items()),'Unrecognized audio build driver')
 require(ledger['trainingCount']==24 and ledger['coefficients']==97 and ledger['uniqueWav']==58 and
  ledger['review']['shadow/model.json']==MODEL,'Unreviewed fit')
 require(ledger['product']['Dove/wasm/audio-hints.wasm']==shared['wasm/audio-hints.wasm']==HINT and
  ledger['product']['Dove/js/audio-hints.js']==HINT_LEGACY_PATH['js/audio-hints.js'],'Hint training baseline or module differs')
 hint_route(shared)
 require([a['doi'] for a in ledger['authors']]==['10.5281/zenodo.14051323','10.5281/zenodo.3371780'],'Unexpected training source')
 for src in ledger['authors']:
  require(src['license']=='cc-by-4.0' and all(msg in text for msg in [src['doi'],src['record'],'https://creativecommons.org/licenses/by/4.0/',*src['creators']]),'Incomplete attribution')
 return ledger['authors'],credits
def render_readme(code,credits):
 body=read(BASE/'Notices/README.md').decode('utf8')
 old='wasm/audio.wasm、wasm/engine.wasm、wasm/vision.wasm'
 require(body.count(old)==1,'Baseline README format')
 body=body.replace(old,old+'、wasm/audio-hints.wasm')
 return (body.rstrip()+'\n\n'+(
  '## 本次构建 '+code+' 的可选节拍提示\n\n'
  '用户主动选择“查看节拍提示”时，面板给已经测得的起音加标记。默认选拍、原音轨和候选顺序保持原样。'
  '标签可能漏掉音乐拍点或提示别的声音，建议结合原声试听。\n\n'
  '训练采用 BRID 与 GuitarSet 各 12 段公开演奏及原有标注，生成标准化常量和线性权重。'
  '作者、版本、来源、改动和 CC BY 4.0 地址见 [HINTS-CREDITS.txt](HINTS-CREDITS.txt)。'
  '训练、验收和示例录音及标注均未随包提供。请保留这份署名和原始许可链接。\n\n'
  '- HINTS-CREDITS.txt 的 SHA-256 为 '+sha(credits)+'。\n'
  '- wasm/audio-hints.wasm 的 SHA-256 为 '+HINT+'。它使用 rustc 1.100.1 直接编译，没有 Cargo 依赖或独立的 Cargo.lock。'
  '源码输入摘要和编译参数见 [DEPENDENCIES.json](DEPENDENCIES.json) 中的 rustArtifacts。Rust 标准库通知同样适用。\n'
  '- engine、audio 和 vision 三个 WASM 由 Cargo 构建。保留 [核心锁文件](locks/core/Cargo.lock)、'
  '[音频锁文件](locks/audio-core/Cargo.lock) 和 [视觉锁文件](locks/vision-core/Cargo.lock)。'
  '核心锁文件同时列出未由本目标选中的包。实际目标依赖按上表和第三方通知核对。\n'
  '- 以上信息只针对这次构建。公开录音的归属不解除其他模型、运行时和原生组件的分发限制。\n')).encode('utf8')
def plan(source,shared,code,dev,atlas_tag=None):
 """Propose an exact inventory. No writes. A changed source requires another review."""
 valid_code(code);modern=code!=LEGACY
 source=plugin_at(source)
 basic_component_checks(source,shared,modern,atlas_tag)
 index,cargo,data=stock();g=graph_data()
 record=dict(schema='dove-licensed-inputs-v1',content=code,clearance='incomplete',shared=shared)
 outputs={}
 if atlas_names(shared):
  record['studioDemo']=studio_review(source,shared,atlas_tag,dev)
 elif atlas_tag is not None:raise ValueError('Atlas tag supplied for source without a card atlas')
 if modern:
  for rel,pin in {**g['locks'],**g['inputs'],**g['directRustc']['inputs'],**DRIVER}.items():
   require(fingerprint(dev/rel)==pin,'Dependencies or reviewed code changed, repeat review '+rel)
  require(g['graphs']==cargo['graphs'] and g['compiler']==cargo['toolchain'],'Compiler or locked dependency mismatch')
  authors,credits=audio_data(shared)
  record.update(authors=authors,audioLedgerSHA256=AUDIO_LEDGER,graphSHA256=GRAPH)
  artifacts=cargo['artifacts']
  for name,pkg in MODULES.items():
   artifacts[name].update(route='cargo',target=cargo['target'],lockNotice='Notices/locks/'+pkg+'/Cargo.lock')
  artifacts['audio-hints.wasm']=dict(route='rustc',target=cargo['target'],crate=None,lock=None,cargoDependencies=[],
    inputs=g['directRustc']['inputs'],arguments=ROUTE,rustc=data['compiler']['commit'])
  cargo.update(manifests=g['inputs'],graphEvidenceSHA256=GRAPH)
 for name,row in cargo['artifacts'].items():
  raw=read(source/'wasm'/name)
  require(set(re.findall(rb'rustc[\\/]([a-f0-9]{40})',raw))=={data['compiler']['commit'].encode()},'Unreviewed Rust compiler '+name)
  require(sha(raw)==shared['wasm/'+name],'Changed module during review')
  if not modern:require(row['sha256']==sha(raw),'Unexpected legacy binary')
  row.update(sha256=sha(raw),bytes=len(raw))
 require(shared[data['json2']['path']]==data['json2']['sha256'],'Vendor JSON code changed')
 if modern:
  data.update(schema='dove-local-technical-notices-v2',content=code,rustArtifacts=cargo['artifacts'],
    optionalBeatHints=hint_record(cargo['artifacts'],shared,authors))
  if 'studioDemo' in record:data['studioDemo']=record['studioDemo']
  outputs={name:read(BASE/name) for name in index}
  outputs['Notices/HINTS-CREDITS.txt']=credits
  outputs['Notices/DEPENDENCIES.json']=dump(data)
  outputs['Notices/README.md']=render_readme(code,credits)
  if 'studioDemo' in record:
   require(record['studioDemo']['sourceManifest']==COCOA_SOURCE,'Unreviewed gallery source')
   outputs['Notices/README.md']+=('\n### 巧克力预览图集\n\n两段巧克力镜头由项目自行建模、布光和渲染。104 张库卡和 17 张运镜卡共 121 张静音 RGB 图集，每张展示本卡在 After Effects 中的 12 帧实际输出，共 1452 帧。主体抠像用中性棋盘显示透明度。原片清单和审核批次摘要见 DEPENDENCIES.json 的 studioDemo。图集不包含用户工程、声音或用户视频。\n').encode('utf8')
  for name,lock in g['locks'].items():
   raw=read(dev/name);require(sha(raw)==lock,'Changed lock '+name)
   outputs['Notices/locks/'+name]=raw
  index={n:dict(bytes=len(b),sha256=sha(b)) for n,b in outputs.items()}
  outputs['notice-files.json']=dump(index)
  outputs['cargo-evidence.json']=dump(cargo)
 record['evidence']={k:sha(outputs[k]) if modern else PINS[k] for k in ('notice-files.json','cargo-evidence.json')}
 outputs['profile.json']=dump(record)
 digest=sha(outputs['profile.json'])
 outputs['profile.sha256']=(digest+'\n').encode('ascii')
 return outputs,digest
def register(code,outputs,approved):
 require(re.fullmatch('[0-9a-f]{64}',approved) and sha(outputs['profile.json'])==approved,'Approval digest differs from proposed inventory')
 require(parse(outputs['profile.json'])['content']==code,'Content mismatch')
 dest=profile_folder(code)
 PROFILES.mkdir(exist_ok=True)
 regular(PROFILES,True)
 require(not os.path.lexists(dest),'An existing review cannot be replaced')
 # Never delete a pending partial review automatically.
 pending=PROFILES/('.review-'+code+'-'+os.urandom(6).hex())
 pending.mkdir()
 for name,raw in outputs.items():
  require(safe_name(name),'Invalid output name')
  path=pending/name;path.parent.mkdir(exist_ok=True,parents=True)
  with path.open('xb') as stream:stream.write(raw)
  require(read(path)==raw,'Read-back mismatch '+name)
 require(not os.path.lexists(dest),'Content already registered')
 pending.rename(dest)
 return load_profile(code)

# Registered card art is derived solely from the project's own 72-frame scene.
# PNG source names alone never authorize a new or previously reviewed image.
STUDIO_SOURCE='e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445'
STUDIO_LAYOUT={'source':[640,360],'width':1152,'height':216,'cell':[192,108],'columns':6,'count':12,'fps':30}
COCOA_SOURCE='9031a555b87f2897dd86da446b140f57bcfa4b18a174d2ffcf33907c0bde127a'
COCOA_LAYOUT={'source':[640,360],'width':1728,'height':324,'cell':[288,162],'columns':6,'count':12,'fps':30}
COCOA_POSTERS={'fx-glow':-2,'timeslice':1,'roto-2':-2,'voronoi-shatter':-1,
 'fx-ov-anamorphic-sweep':-1,'fx-ov-velvet-vignette':-1,'pixel-sort-melt':-1,'fx-gl-signal-drop':-2}
# Reviewed public order and kind. Capture manifests and package names must
# agree even if a card is swapped for a retired ID without changing totals.
ATLAS_GROUPS=(
 ('ordinary',
  'bright flash rgb timeslice smart similar dark color edges mist ink liquid wriggle slices '
  'lens glow match matchleak'),
 ('roto',
  'roto-0 roto-1 roto-2 roto-3'),
 ('ordinary',
  'supercar burn silhouette leak'),
 ('fx',
  'fx-flash fx-leak fx-slices fx-glow fx-blur'),
 ('ordinary',
  'datamosh lumasplit pixelstretch whip zoom cardflip gradientwipe cells fracture weather'),
 ('fx',
  'fx-rgb_prism_tear fx-vhs_tape_drop fx-crt_phosphor_burn fx-jpeg_dct_melt fx-interlace_comb '
  'fx-pixel_sort_drip fx-motion_datamosh fx-scan_slice_snap fx-bitcrush_poster '
  'fx-signal_loss_static fx-chroma_feedback fx-cyber_shatter_glitch fx-gl-cyber-tear '
  'fx-gl-vhs-tracking fx-gl-datamosh-gpu fx-gl-crt-phosphor fx-gl-strobe-flash '
  'fx-gl-negative-pulse fx-gl-pixel-corrupt fx-gl-signal-drop fx-gl-prism-glitch '
  'fx-gl-cocoa-corrupt fx-gl-arcade-8bit fx-gl-micro-jitter fx-ov-cocoa-gold-bokeh '
  'fx-ov-prism-leak fx-ov-anamorphic-sweep fx-ov-velvet-vignette fx-ov-film-halftone '
  'fx-ov-flash-pulse fx-ov-slice-band fx-ov-soft-focus'),
 ('ordinary',
  'dove-silk-glide dove-silk-ribbon elastic-chocolate-snap elastic-slide golden-caramel-flare '
  'meltflow-blur whip-pan-l whip-tilt-u whip-tilt-d zoom-pull superzoom-dive spin-vortex '
  'optics-fisheye bokeh-rack anamorphic-halation ripple-wave pixel-sort-melt shutter-drag '
  'crystal-facet molten-cocoa-pour liquid-glass voronoi-shatter quadtree-mosaic paper-fold-3d '
  'louver-shutter'),
 ('analysis',
  'depth-parallax-dive roto-glass-cloak roto-cutout roto-glow-edge roto-bg-blur roto-clone-echo'),
 ('camera',
  'push pull impact rotatePush dollyZoom zoomIn zoomOut panL panR riseUp riseDown orbitL orbitR '
  'breathe handheld whipL whipR'),
)
ATLAS_ROWS=tuple((name,kind) for kind,group in ATLAS_GROUPS for name in group.split())
ATLAS_FILES=frozenset('img/studio/'+name+'.png' for name,_ in ATLAS_ROWS)
ATLAS_COUNTS=dict(librarySheets=104,cameraSheets=17,sheets=121,frames=1452)
require(len(ATLAS_FILES)==len(ATLAS_ROWS)==121 and sum(k=='camera' for _,k in ATLAS_ROWS)==17 and
 not {'pip','slit','portal'}.intersection(dict(ATLAS_ROWS)),'Invalid public card registry')
def require_atlas_cards(cards):
 require(isinstance(cards,list) and len(cards)==121 and all(isinstance(c,dict) for c in cards),'Expected exactly 121 cards')
 require(tuple((c.get('id'),c.get('kind')) for c in cards)==ATLAS_ROWS,'Unexpected public card, order or category')
 for c in cards:
  require(c.get('file')=='img/studio/'+c['id']+'.png','Unexpected sheet or poster file')
  require(not {'poster','posterFile','posterPath'}.intersection(c),'Covers must be in-sheet frame indices')
  require(isinstance(c.get('frames'),list) and len(c['frames'])==12,'Expected 12 frames per card')
 require(sum(len(c['frames']) for c in cards)==1452,'Expected exactly 1452 frames')
def check_cover(c):
 require(all(type(c.get(k)) is int for k in ('first','peak','last','cover')) and
  0<=c['peak']-c['first']<12 and c['last']-c['first']==11,'Invalid peak or capture range')
 require(0<=c['cover']<12 and c['cover']==c['peak']-c['first']+COCOA_POSTERS.get(c['id'],0),'Unreviewed cover')
def cocoa_tag(tag):
 return isinstance(tag,str) and bool(re.fullmatch('cocoa[1-9][0-9]{0,8}',tag))
def scene_for(tag):
 return (COCOA_SOURCE,COCOA_LAYOUT) if cocoa_tag(tag) else (STUDIO_SOURCE,STUDIO_LAYOUT)
def cocoa_previews(studio,dev,trace,original):
 # This second implementation checks the render inputs and cover offsets
 # independently from the JavaScript catalog generator.
 master=studio/'chocolate-960'
 manifest=get(master,'manifest.json')
 meta=manifest['metadata']
 require(meta['frameRate']==[30,1] and meta['width']==640 and meta['height']==360 and
  meta['encoding']=='sRGB RGB8' and meta['framesPerShot']==36,'Unexpected chocolate master')
 require(meta['gate']=={'A':[640,360],'B':[960,540]} and meta['sensorMm']=={'A':36,'B':54} and meta['centerCrop']==[160,90,640,360] and
  meta['aSource']=='7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c','Unexpected camera gate')
 require(set(meta['source'])=={'atelier.py','signature.cjs','master.cjs'},'Unexpected generator')
 for name,digest in meta['source'].items():
  require(fingerprint(dev/'qa/chocolat'/name)==digest,'Unreviewed plate generator '+name)
 require(len(manifest['frames'])==72 and len({r['sha256'] for r in manifest['frames']})==72,'Missing or repeated master frames')
 for i,r in enumerate(manifest['frames']):
  stem='A' if i<36 else 'B';num=i%36
  require(r['file']==f'{stem}/{stem}_{num:04d}.png' and r['shot']==stem and r['frame']==num,'Unrecognized chocolate plate location')
  blob=read(master/r['file'])
  require(sha(blob)==r['sha256'] and len(blob)==r['bytes'],'Changed chocolate plate')
  require([int.from_bytes(blob[i:i+4],'big') for i in (16,20)]==meta['gate'][stem] and blob[24:26]==bytes((8,2)),'Unexpected RGB plate')
 required={'chocolate-cover','chocolate-profile','chocolate-qa','studio-atlas','studio-pixels','studio-gallery','studio-assets','studio-ledger','studio-fixture'}
 require(set(original['tools'])==required,'Missing chocolate conversion evidence')
 for k in required:
  require(original['tools'][k]==fingerprint(dev/'qa'/(k+'.cjs')),'Different preview generator '+k)
 require(not original['missing'] and not original['unselected'] and original['group']=='all','Incomplete chocolate gallery')
 require(original['tags']==trace['batches'][0]['tags'] and all(re.fullmatch('ch[0-9]{2,3}',t) for t in original['tags']),'Unexpected render group')
 for prior,c in zip(original['cards'],trace['cards'],strict=True):
  require(all(k in c and c[k]==v for k,v in prior.items() if k!='reference'),'Rendered card differs from import')
  require(c['background']==('checker' if c['id']=='roto-cutout' else 'black'),'Unexpected alpha presentation')
  require(all(is_hash(x['rgb']) for x in c['frames']) and len({x['cell'] for x in c['frames']})==12 and len({x['rgb'] for x in c['frames']})==12,'Static or duplicate frame')
  check_cover(c)
 require(set(COCOA_POSTERS)<=set(c['id'] for c in trace['cards']),'Reviewed cover absent from registry')
CATALOG='js/card-previews.js'
def atlas_names(shared):return {n for n in shared if n.startswith('img/studio/')}
def is_hash(value):return isinstance(value,str) and re.fullmatch('[a-f0-9]{64}',value) is not None
def check_sheet(raw,layout=STUDIO_LAYOUT):
 require(layout in (STUDIO_LAYOUT,COCOA_LAYOUT),'Unsupported layout')
 width,height=layout['width'],layout['height']
 import struct,zlib
 require(len(raw)<2*1024*1024 and raw.startswith(b'\x89PNG\r\n\x1a\n'),'Atlas PNG signature or size')
 parts={};i=8
 for kind in (b'IHDR',b'sRGB',b'IDAT',b'IEND'):
  require(i+12<=len(raw) and raw[i+4:i+8]==kind,'Unexpected PNG metadata or chunk')
  size=int.from_bytes(raw[i:i+4],'big')
  require(i+12+size<=len(raw),'Bad PNG length')
  parts[kind]=raw[i+8:i+8+size]
  require(zlib.crc32(kind+parts[kind])==int.from_bytes(raw[i+8+size:i+12+size],'big'),'PNG chunk checksum')
  i+=12+size
 require(i==len(raw) and not parts[b'IEND'] and parts[b'sRGB']==b'\0','Invalid PNG tail or profile')
 require(parts[b'IHDR']==struct.pack('>IIBBBBB',width,height,8,2,0,0,0),'Unexpected card sheet dimensions or encoding')
 stride=width*3+1;limit=stride*height
 z=zlib.decompressobj()
 pixels=z.decompress(parts[b'IDAT'],limit+1)
 require(len(pixels)==limit and pixels[::stride]==b'\x04'*height and z.eof and not z.unconsumed_tail and not z.unused_data,'Unexpected Paeth scanlines or hidden payload')
def studio_core(source,shared):
 normalized=[]
 for k,v in sorted(shared.items()):
  if k==CATALOG or k.startswith('img/studio/'):continue
  if k=='jsx/bootstrap.jsx':
   raw,n=re.subn(rb"var TABLE = '[^']*';",b"var TABLE = '';",read(source/k))
   require(n==1,'Expected one studio bootstrap table')
   v=sha(raw)
  if k in ('index.html','camera.html'):
   raw=read(source/k)
   inserted=b'<script src="js/card-previews.js" defer></script>'
   require(raw.count(inserted)==1 and raw.index(inserted)<raw.index(b'js/studio.js'),'Wrong atlas script position')
   cleaned,n=re.subn(re.escape(inserted)+rb'\r?\n  ',b'',raw)
   require(n==1,'Unexpected atlas page format')
   v=sha(cleaned)
  normalized.append([k,v])
 return sha(json.dumps(normalized,separators=(',',':'),ensure_ascii=False).encode())
def catalog_bytes(cards,scene=STUDIO_SOURCE):
 require(scene in (STUDIO_SOURCE,COCOA_SOURCE),'Unsupported catalog')
 if scene==COCOA_SOURCE:require_atlas_cards(cards)
 entries={}
 for c in cards:
  key=c['id']
  require(re.fullmatch('[A-Za-z0-9_-]+',key) and key not in entries and key not in ('__proto__','constructor','prototype'),'Invalid repeated card ID')
  entry={'file':c['file'],'frames':12,'fps':30,'poster':c['peak']-c['first'],'columns':6,'source':'ae'}
  if scene==COCOA_SOURCE:
   check_cover(c)
   entry.update(poster=c['cover'],sample='chocolate-960',inputDigest=COCOA_SOURCE,cell=COCOA_LAYOUT['cell'])
  if c['background']=='checker':entry['background']='checker'
  entry.update(name=c['name'],captureContent=c['captureContent'],captureBatch=c['tag'],sourceProof=c['sha256'])
  entries[key]=entry
 code='(function(w){\n  "use strict";\n  w.DoveCardPreviews=Object.freeze('+json.dumps(entries,ensure_ascii=False,indent=2)+');\n'
 return (code+'  if(w.dispatchEvent&&w.Event)w.dispatchEvent(new w.Event("dove-card-previews"));\n})(window);\n').encode()
def validate_import_header(trace,tag=None):
 scene,layout=scene_for(tag)
 require(trace['schema']=='dove-studio-import-v1' and trace['run']=='ae501','Unrecognized atlas import')
 require(trace['eligible'] is True and trace['review'] is False,'Historical or unapproved atlas prohibited')
 require(cocoa_tag(tag) and trace['source']==scene and trace['layout']==layout,'Unreviewed card source or layout')
 require_atlas_cards(trace['cards'])
 require(len(trace['sources'])==1 and trace['sources'][0]['diff']==[],'Mixed or changed render sources')
 require(len(trace['batches'])==1 and type(trace['batches'][0]['checked']) is int and trace['batches'][0]['checked']==121,'Incomplete render batch')
 capture=trace['sources'][0]['content'];valid_code(capture)
 require(trace['batches'][0]['content']==capture and all(c['captureContent']==capture for c in trace['cards']),'Inconsistent capture build')
 require(len({c['sha256'] for c in trace['cards']})==121,'Duplicate sheets')
 return capture
def studio_review(source,shared,tag,dev):
 require(cocoa_tag(tag),'A verified cocoa import tag is required for all 121 PNG sheets (--atlas-tag TAG)')
 require(atlas_names(shared)==ATLAS_FILES,'Missing or extra gallery sheet')
 studio=BASE.parents[1]/'studio'
 scene,layout=scene_for(tag)
 proof=studio/'rig/gallery-release-32' if cocoa_tag(tag) else studio
 folder=proof/'atlas-review/imports/ae501'/tag
 regular(folder,True)
 file_index=read(folder/'files.json');files=parse(file_index)
 raw=read(folder/'trace.json')
 require(sha(raw)==files['trace.json'],'Studio trace differs from import ledger')
 trace=parse(raw);capture=validate_import_header(trace,tag)
 require(fingerprint(studio/('chocolate-960' if cocoa_tag(tag) else 'coupe-640')/'manifest.json')==scene,'Changed procedural card sources')
 require(trace['tools']=={'importer':fingerprint(dev/'qa/studio-import.cjs'),'assets':fingerprint(dev/'qa/studio-assets.cjs')},'Import audit tools changed')
 require(trace['core']==studio_core(source,shared),'Atlas belongs to a different normalized implementation')
 snap=trace['sources'][0]
 require(snap['engine']==shared['wasm/engine.wasm'] and snap['vision']==shared['wasm/vision.wasm'] and is_hash(snap['seal']),'Renderer or frozen input mismatch')
 require(trace['script']==shared[CATALOG]==sha(catalog_bytes(trace['cards'],scene)),'Unexpected generated atlas script')
 require(trace['linked']=={k:shared[k] for k in ('index.html','camera.html')},'Missing page binding')
 require({k[13:]:v for k,v in files.items() if k.startswith('overlay/Dove/')}==
  {k:shared[k] for k in atlas_names(shared)|{CATALOG,'camera.html','index.html'}},'Mismatched import overlay')
 batch=trace['batches'][0]
 require(re.fullmatch('[a-f0-9]{16}',batch['identity']) and batch['originReviewOnly'] is False,'Invalid batch proof')
 origin='origins/'+batch['identity']+'.json'
 origin_raw=read(folder/origin)
 require(sha(origin_raw)==files[origin]==batch['audit'],'Changed batch evidence')
 capture_data=parse(origin_raw)
 require(capture_data['schema']=='dove-studio-atlas-v1' and capture_data['captureContent']==capture and capture_data['run']=='ae501' and
  capture_data['reviewOnly'] is False and capture_data['source']==scene and capture_data['rawRGB']==trace['raw'] and
  capture_data['layout']==layout and capture_data['script']==batch['sourceScript'] and
  capture_data['tags']==batch['tags'] and capture_data['tools']==batch['tools'],'Atlas origin record differs from the approved trace')
 require_atlas_cards(capture_data['cards'])
 require({c['id']:c['sha256'] for c in capture_data['cards']}==
  {c['id']:c['sha256'] for c in trace['cards']},'Atlas contains unrelated cards')
 require({k[7:] for k in files if k.startswith('review/img/studio/')}==ATLAS_FILES,'Unexpected review sheet')
 cocoa_previews(studio,dev,trace,capture_data)
 for card in trace['cards']:
  name=card['file']
  require(name=='img/studio/'+card['id']+'.png' and shared.get(name)==card['sha256']==files['review/'+name],'Card image not traced to reviewed import')
  require(card['batchIdentity']==batch['identity'] and card['tag'] in batch['tags'],'Mismatched capture identity')
  require(0<=card['peak']-card['first']<12 and card['last']-card['first']==11,'Poster outside sequence')
  frames=card['frames']
  require(len(frames)==12 and len({x['native'] for x in frames})==12,'Repeated or missing native frames')
  require(all(x['i']==card['first']+i and all(is_hash(x[k]) for k in ('native','receipt','cell')) for i,x in enumerate(frames)),'Unverified cell sequence')
  sheet=read(source/name)
  require(card['bytes']==len(sheet) and card['sha256']==sha(sheet),'Card byte count or digest changed')
 return dict(importer='dove-studio-import-v1',sourceManifest=scene,capture=capture,tag=tag,
   traceSHA256=sha(raw),filesSHA256=sha(file_index),core=trace['core'],script=trace['script'],layout=layout,**ATLAS_COUNTS)
