#!/usr/bin/env python3
"""Read-only regression of approved inputs, generated checksum and installer tables.
No ZIP, executable, installer, AE, package stage, remote service or admin rights."""
import sys,argparse,hashlib,json,runpy,re,struct,zlib
from pathlib import Path
from unittest.mock import patch
sys.dont_write_bytecode=True
ATLAS_ONLY=__name__=='__main__' and sys.argv[1:]==['--atlas-only']
if ATLAS_ONLY:
 P=runpy.run_path(str(Path(__file__).resolve().with_name('notice-profiles.py')))
 check=P['require']
else:
 import bundle as b
 P=b.NOTICE['P']
 V=runpy.run_path(str(b.HERE/'verify-release.py'))
 intake=runpy.run_path(str(b.HERE/'review-notices.py'))
 check=b.require
def mac_extra(identity,payload):
 # Rebuild the exact MacQA table in memory. Do not run any macOS helper.
 read=lambda file:(b.QA/file).read_bytes()
 cli=read('mac-check.cjs').decode().replace('\r\n','\n').encode()
 notes=read('mac-guide.md').decode().replace('\r\n','\n').encode()
 coffee=read('mac-coffee.png')
 doc={'schema':'dove-mac-check-v1','folder':'DoveRust','identity':identity,'payload':payload,
  'fixture':{'name':'coffee.png','sha256':b.sha(coffee),'width':600,'height':400},
  'minimumBackendMajor':14,'node':'v22.14.0','kit':b.sha(cli)}
 table=P['dump'](doc)
 command=(b.QA/'mac-launch.command.in').read_text('utf8')
 for k,v in {'SCRIPT':b.sha(cli),'TABLE':b.sha(table),'FIXTURE':b.sha(coffee),'CONTENT':identity['content'],
    'ARM':payload[b.TOOLS['ARM']],'X64':payload[b.TOOLS['INTEL']]}.items():command=command.replace('@'+k+'@',v)
 extra={'MacQA/check.cjs':cli,'MacQA/README.md':notes,'MacQA/coffee.png':coffee,
  'MacQA/expected.json':table,'Verify-Mac.command':command.encode('utf8')}
 V['validate_mac_kit'](payload,identity,extra)
 return extra
def check_extras(shared,identity,kind,code,reject):
 runtime,extra=b.reviewed_inputs(shared,code,kind)
 payload={**shared,**runtime}
 if kind=='mac':extra.update(mac_extra(identity,payload))
 bits,sums=b.materials(kind,code,identity,payload,extra)
 report=b.check_materials(kind,code,payload,sums)
 manifest=bits['SHA256SUMS.txt']
 check(set(bits)==set(extra)|b.NOTICE['allowed_extras'](kind)|{'SHA256SUMS.txt'},'Unexpected release material')
 check(manifest==''.join(v+'  '+n+'\n' for n,v in sorted(sums.items())).encode(),'Incomplete generated checksum list')
 setup=bits['Installer/setup.cjs']
 def array(name):
  return json.loads(re.search(r'^const '+name+r'=(.+);$',setup.decode('utf8'),re.M).group(1))
 check(array('expected')==payload,'Installer payload mismatch')
 check(array('extras')=={k:b.sha(v) for k,v in extra.items()}|{'使用说明.html':b.sha(bits['使用说明.html'])},'Installer notice mismatch')
 for n in extra:check(sums[n]==b.sha(extra[n]),'Uncovered '+n)
 for n in array('launches'):check(b.sha(setup).encode() in bits[n],'Entry does not bind installer')
 g=V['Guide']();g.feed(bits['使用说明.html'].decode());g.close()
 g.check(set(sums)|{'SHA256SUMS.txt'},kind,code)
 active=b.NOTICE['reviewed'](kind,content=code,shared=shared)
 targets=['Installer/setup.cjs','使用说明.html','Notices/README.md','Notices/DEPENDENCIES.json',
  'Notices/onnxruntime-1.30.0/ThirdPartyNotices.txt','Notices/rust-1.100.1/COPYRIGHT-library.html',
  'Notices/crates/zmij-1.0.23/LICENSE-MIT','DoveRust/bin/'+kind+'/node/LICENSE','DoveRust/wasm/engine.wasm']
 if code!=P['LEGACY']:
  targets+=['DoveRust/wasm/audio-hints.wasm','DoveRust/js/audio-hints.js',
   'Notices/HINTS-CREDITS.txt',*sorted(P['LOCK_NAMES'])]
  credits=extra['Notices/HINTS-CREDITS.txt']
  check(b.sha(credits)==P['CREDIT'] and P['CREDIT'].encode() in extra['Notices/README.md'],'Credits SHA-256 not retained')
  data=P['parse'](extra['Notices/DEPENDENCIES.json'])
  check(data['optionalBeatHints']['attributionSHA256']==P['CREDIT'] and
   data['optionalBeatHints']['sha256']==P['HINT'],'Bad data component reference')
  module=data['rustArtifacts']['audio-hints.wasm']
  check(module['lock'] is None and module['arguments']==P['ROUTE'] and module['cargoDependencies']==[],'Incorrect direct rustc route')
  check(all(row['lock']==b.sha(extra[row['lockNotice']]) for name,row in data['rustArtifacts'].items() if name!='audio-hints.wasm'),'Lock not bound to binary metadata')
 else:check('Notices/HINTS-CREDITS.txt' not in extra,'Historical notes mixed with later credit')
 def probe(table):
  b.NOTICE['evaluate'](table,active['expected'],kind)
  check(set(table)==set(active['expected'])|b.NOTICE['allowed_extras'](kind),'Missing installer or guide')
 for key in targets:
  reject(kind+' missing '+key,lambda:probe({k:v for k,v in sums.items() if k!=key}))
  if key in active['expected']:reject(kind+' modified '+key,lambda:probe({**sums,key:'0'*64}))
 # Hash values for code templates are checked separately by verify-release.py.
 for name in ['DoveRust/js/music.wav','DoveRust/lyrics.tsv','DoveRust/private/clip.mov','DoveRust/img/studio/unverified.png',
    'DoveRust/.env','DoveRust/wasm/other.wasm','DoveRust/samples.beats','labels/notes.jams','Notices/weights.npy',
    'MacQA/unexpected.mp3','DoveRust/js/unknown.js','DoveRust/qa/project.aep','DoveRust/bin/other/worker.node']:
  reject(kind+' added '+name,lambda:probe({**sums,name:'0'*64}))
 return dict(platform=kind,runtimeFiles=len(runtime),notices=report['notices'],wasm=report['wasm'],
  expectedPackageFiles=len(sums)+1,expectedManifest=b.sha(manifest),expectedSetup=b.sha(setup),installerBindsAllNotices=True)
def synthetic_atlas(reject):
 # Exercise both the importer and the origin in memory. The fake scene digest
 # is scoped to this test only. No real receipt, source file or profile is read.
 sha=P['sha'];dump=P['dump'];base=P['BASE'];dev=base/'stub-dev';source=dev/'Dove'
 studio=base.parents[1]/'studio';master=studio/'chocolate-960';tag='cocoa99999';batch_tag='ch91'
 current=studio/'rig/gallery-release-32/atlas-review/imports/ae501'/tag
 capture='aabbccdd';batch_id='abcdef1234567890';frameHash=lambda n:sha(str(n).encode())
 raw={};local={};cards=[];layout=P['COCOA_LAYOUT']
 check(P['ATLAS_COUNTS']==dict(sheets=121,frames=1452,librarySheets=104,cameraSheets=17),'Wrong public counts')
 check(len(P['ATLAS_ROWS'])==121 and len(P['ATLAS_FILES'])==121,'Registry mismatch')
 check([c[0] for c in P['ATLAS_ROWS'][:4]]==['bright','flash','rgb','timeslice'],'Wrong first cards')
 check(sum(k=='camera' for _,k in P['ATLAS_ROWS'])==17,'Wrong camera total')
 seed={name:frameHash(name) for name in ('index.html','camera.html','jsx/bootstrap.jsx','jsx/vendor/json2.js','js/audio-ui.js',
  'wasm/engine.wasm','wasm/audio.wasm','wasm/vision.wasm')}
 seed['CSXS/manifest.xml']=P['MANIFEST']
 P['scope'](seed,False)
 modern={**seed,**P['HINT_ANCHOR_PATH'],'wasm/audio-hints.wasm':P['HINT']}
 P['scope'](modern,True)
 active={**modern,'css/atelier.css':frameHash(1),'img/dove-script.svg':frameHash(2)}
 reject('missing entire active atlas',lambda:P['scope'](active,True))
 complete={**active,P['CATALOG']:frameHash(3),**{f:frameHash(f) for f in P['ATLAS_FILES']}}
 P['scope'](complete,True)
 reject('missing script',lambda:P['scope']({k:v for k,v in complete.items() if k!=P['CATALOG']},True))
 for deleted in ('pip','slit','portal'):
  reject('same count with retired sheet '+deleted,lambda:P['scope']({k.replace('bright.png',deleted+'.png'):v for k,v in complete.items()},True))
  reject('loose old poster '+deleted,lambda:P['scope']({**complete,'img/poster-'+deleted+'.svg':frameHash(5)},True))
 check(P['COCOA_POSTERS']=={'fx-glow':-2,'timeslice':1,'roto-2':-2,'voronoi-shatter':-1,
   'fx-ov-anamorphic-sweep':-1,'fx-ov-velvet-vignette':-1,'pixel-sort-melt':-1,'fx-gl-signal-drop':-2},'Unexpected poster overrides')
 def chunk(typ,data):return struct.pack('>I',len(data))+typ+data+struct.pack('>I',zlib.crc32(typ+data))
 def png(w,h,i):
  prefix=bytes.fromhex('89504e470d0a1a0a')+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'sRGB',b'\0')
  row=b'\4'+bytes(w*3)
  return prefix+chunk(b'IDAT',zlib.compress(bytes([4,i])+row[2:]+row*(h-1),1))+chunk(b'IEND',b'')
 def virtual(name):
  path=dev/'qa'/name;raw[path]=('mock-only '+name).encode();return sha(raw[path])
 names=['chocolate-cover','chocolate-profile','chocolate-qa','studio-atlas','studio-pixels','studio-gallery','studio-assets','studio-ledger','studio-fixture']
 tools={k:virtual(k+'.cjs') for k in names}
 generators={k:virtual('chocolat/'+k) for k in ['atelier.py','signature.cjs','master.cjs']}
 gate={'A':[640,360],'B':[960,540]}
 meta=dict(frameRate=[30,1],width=640,height=360,encoding='sRGB RGB8',framesPerShot=36,gate=gate,sensorMm={'A':36,'B':54},
    centerCrop=[160,90,640,360],aSource='7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c',source=generators)
 frames=[]
 for i in range(72):
  side='A' if i<36 else 'B';n=i%36;name=f'{side}/{side}_{n:04d}.png'
  data=png(*gate[side],i);raw[master/name]=data
  frames.append(dict(shot=side,frame=n,file=name,sha256=sha(data),bytes=len(data)))
 raw[master/'manifest.json']=dump(dict(metadata=meta,frames=frames));scene=sha(raw[master/'manifest.json'])
 for i,(key,kind) in enumerate(P['ATLAS_ROWS']):
  path='img/studio/'+key+'.png';sheet=png(1728,324,i)
  P['check_sheet'](sheet,layout);local[path]=sheet
  cards.append(dict(id=key,kind=kind,name='示意 '+str(i),file=path,tag=batch_tag,first=1,last=12,peak=7,
    background='checker' if key=='roto-cutout' else 'black',cover=6+P['COCOA_POSTERS'].get(key,0),
    captureContent=capture,batchIdentity=batch_id,sha256=sha(sheet),bytes=len(sheet),
    frames=[dict(i=j+1,native=frameHash(j),receipt=frameHash(j),cell=frameHash(j),rgb=frameHash(j)) for j in range(12)]))
 fake=lambda p:raw[p]
 def regular(p,folder=False):
  if folder and p==current:return p
  raise AssertionError('unexpected disk lookup')
 with patch.dict(P['studio_review'].__globals__,{'read':fake,'regular':regular,'COCOA_SOURCE':scene}):
  local[P['CATALOG']]=P['catalog_bytes'](cards,scene)
  html=b'<script src="js/card-previews.js" defer></script>\n  <script src="js/studio.js" defer></script>'
  local.update({'camera.html':html,'index.html':html,'jsx/bootstrap.jsx':b"var TABLE = 'mock';"})
  shared={k:sha(v) for k,v in local.items()}
  shared.update({'wasm/engine.wasm':frameHash(123),'wasm/vision.wasm':frameHash(321)})
  for k,v in local.items():raw[source/k]=v
  files={'overlay/Dove/'+k:shared[k] for k in local if k!='jsx/bootstrap.jsx'}
  files.update({'review/'+c['file']:c['sha256'] for c in cards})
  linked={k:shared[k] for k in ('index.html','camera.html')}
  origin=dict(schema='dove-studio-atlas-v1',run='ae501',source=scene,captureContent=capture,reviewOnly=False,
    rawRGB=frameHash('rgb'),layout=layout,script=frameHash('originScript'),tags=[batch_tag],tools=tools,cards=cards,
    group='all',missing=[],unselected=[])
  name='origins/'+batch_id+'.json';raw[current/name]=dump(origin);files[name]=sha(raw[current/name])
  batch=dict(identity=batch_id,checked=121,content=capture,originReviewOnly=False,audit=files[name],tags=[batch_tag],
    sourceScript=origin['script'],tools=tools)
  snap=dict(content=capture,engine=shared['wasm/engine.wasm'],vision=shared['wasm/vision.wasm'],seal=frameHash('seal'),diff=[])
  trace=dict(schema='dove-studio-import-v1',run='ae501',eligible=True,review=False,source=scene,layout=layout,cards=cards,
    sources=[snap],batches=[batch],linked=linked,raw=origin['rawRGB'],script=shared[P['CATALOG']],
    tools={'importer':virtual('studio-import.cjs'),'assets':tools['studio-assets']},core=P['studio_core'](source,shared))
  def verify(changes=None,tables=None):
   raw[current/'trace.json']=dump({**trace,**(changes or {})});files['trace.json']=sha(raw[current/'trace.json'])
   raw[current/'files.json']=dump(files)
   return P['studio_review'](source,{**shared,**(tables or {})},tag,dev)
  result=verify()
  check(all(result[k]==v for k,v in P['ATLAS_COUNTS'].items()),'Complete virtual gallery rejected')
  for k,v in [('eligible',False),('review',True),('source',frameHash(5)),('layout',{}),('core',frameHash(1)),
      ('sources',[snap,snap]),('sources',[{**snap,'diff':['js/panel.js']}]),('linked',{}),('cards',cards[:-1]),
      ('batches',[{**batch,'originReviewOnly':True}]),('batches',[{**batch,'checked':124}])]:
   reject('synthetic atlas changed '+k,lambda:verify({k:v}))
  for k in ['wasm/engine.wasm','js/card-previews.js','img/studio/timeslice.png']:
   reject('synthetic atlas unexpected '+k,lambda:verify(tables={k:frameHash('changed')}))
  retired=[]
  for key in ('pip','slit','portal'):
   path='img/studio/'+key+'.png'
   removed=dict(cards[0],id=key,file=path,sha256=frameHash(key));retired.append(removed)
   reject('deleted id replacing public card '+key,lambda:P['require_atlas_cards']([removed,*cards[1:]]))
   reject('removed sheet '+key,lambda:verify(tables={path:frameHash(key)}))
   reject('poster alias '+key,lambda:P['catalog_bytes']([dict(cards[0],file=path),*cards[1:]],scene))
   reject('extra poster '+key,lambda:P['catalog_bytes']([dict(cards[0],poster=path),*cards[1:]],scene))
  reject('retired 124-card registry',lambda:P['require_atlas_cards'](cards+retired))
  reject('reordered registry',lambda:P['require_atlas_cards']([cards[1],cards[0],*cards[2:]]))
  reject('wrong camera count',lambda:P['require_atlas_cards']([dict(cards[0],kind='camera'),*cards[1:]]))
  reject('eleven frames',lambda:P['require_atlas_cards']([dict(cards[0],frames=cards[0]['frames'][:-1]),*cards[1:]]))
  reject('extra frame',lambda:P['require_atlas_cards']([dict(cards[0],frames=cards[0]['frames']+[{}]),*cards[1:]]))
  for v in (-1,True,7,12):
   reject('invalid poster '+str(v),lambda:P['catalog_bytes']([dict(cards[0],cover=v),*cards[1:]],scene))
  reject('wrong cell size',lambda:P['check_sheet'](sheet,P['STUDIO_LAYOUT']))
  reject('trailing data',lambda:P['check_sheet'](sheet+b'RIFF',layout))
  raw[current/name]+=b' '
  reject('synthetic atlas wrong batch digest',lambda:verify())
 return dict(kind='synthetic atlas controls only',**P['ATLAS_COUNTS'],registered=False)
def run_atlas_only():
 results=[]
 def reject(name,fn):
  try:fn()
  except ValueError:results.append(name);return
  raise AssertionError(name+' unexpectedly accepted')
 result=synthetic_atlas(reject)
 print(json.dumps(dict(ok=True,negativeControls=len(results),installerExecuted=False,archiveGenerated=False,**result)))
def review(source,code,tag,history):
 source=b.normalized(source)
 shared=b.tree(source)
 identity=b.TOOLS['manifest'](lambda n:(source/n).read_bytes(),set(shared),'DoveRust',code)
 actual=P['load_profile'](code,shared)
 check(P['detect'](shared)==code,'Bootstrap did not resolve to this exact review')
 if tag is None and actual['record'].get('studioDemo'):tag=actual['record']['studioDemo']['tag']
 fresh,digest=P['plan'](source,shared,code,b.DEV,tag)
 check(all(raw==P['read'](P['profile_folder'](code)/n) for n,raw in fresh.items()),'Reviewed evidence is not reproducible')
 results=[]
 def reject(name,fn):
  try:fn()
  except (ValueError,AssertionError,KeyError,FileNotFoundError) as err:results.append(dict(case=name,reason=str(err)[:145]));return
  raise AssertionError(name+' unexpectedly accepted')
 observations=[check_extras(shared,identity,kind,code,reject) for kind in ['win','mac']]
 modern=code!=P['LEGACY']
 for leaf in ['private.wav','test.aep','img/sheet.png','notation.jams','beats.tsv','js/labels.js','js/fixture.cjs',
   'wasm/new.wasm','jsx/../private.key','img/studio/x.png','audio-core/hints/model.rs']:
  reject('forbidden source '+leaf,lambda:P['scope']({**shared,leaf:'f'*64},modern))
 opposite=P['LEGACY'] if modern else P['INITIAL']
 reject('wrong content profile',lambda:P['load_profile'](opposite,shared))
 reject('missing compiler module',lambda:P['scope']({k:v for k,v in shared.items() if k!='wasm/engine.wasm'},modern))
 reject('wrong compiler artifact digest',lambda:P['load_profile'](code,{**shared,'wasm/engine.wasm':'0'*64}))
 reject('unknown snapshot fingerprint',lambda:P['detect']({**shared,'jsx/bootstrap.jsx':'f'*64}))
 reject('wrong CEP identity',lambda:P['scope']({**shared,'CSXS/manifest.xml':'0'*64},modern))
 reject('misplaced atlas tag',lambda:P['plan'](source,shared,code,b.DEV,'../x'))
 inspected=intake['inspect_module'](source,shared,code,'engine.wasm')
 check(inspected['state']=='inspection-only' and inspected['registration'] is False,'Module intake must not approve')
 reject('nonlocal module intake',lambda:intake['inspect_module'](source,shared,code,'../engine.wasm'))

 # Inject a changed read instead of editing any project, registry or evidence.
 def altered(path):
  return lambda p: P['read'](p)+(b'!' if Path(p)==path else b'')
 for rel in ('core/Cargo.lock','audio-core/Cargo.lock','vision-core/Cargo.lock'):
  with patch.dict(P['fingerprint'].__globals__,{'read':altered(b.DEV/rel)}):
   reject('altered '+rel,lambda:P['validate_build_inputs'](b.DEV,actual))
 if modern:
  for rel in ['audio-core/qa/build.ps1','audio-core/hints/model.rs','audio-core/hints/lib.rs','audio-core/qa/build-hints.ps1','core/Cargo.toml']:
   with patch.dict(P['fingerprint'].__globals__,{'read':altered(b.DEV/rel)}):
    reject('altered '+rel,lambda:P['validate_build_inputs'](b.DEV,actual))
  for name in ['Notices/locks/audio-core/Cargo.lock','Notices/HINTS-CREDITS.txt','Notices/README.md',
     'Notices/DEPENDENCIES.json','notice-files.json','cargo-evidence.json']:
   with patch.dict(P['load_profile'].__globals__,{'read':altered(actual['root']/name)}):
    reject('local profile drift '+name,lambda:P['load_profile'](code,shared))
  from itertools import product
  routes=[P[k] for k in ('HINT_LEGACY_PATH','HINT_WORKER_PATH','HINT_ANCHOR_PATH')]
  keys=list(routes[0])
  for option in product(*(sorted({row[k] for row in routes}) for k in keys)):
   route=dict(zip(keys,option))
   merged={**shared,**route}
   if route in routes:
    check(P['hint_route'](merged)==route,'Known audio adapter rejected')
    for k in keys:
     reject('altered adapter '+k,lambda:P['scope']({**merged,k:'7'*64},True))
   else:
    reject('mixed adapter '+' '.join(v[:8] for v in option),lambda:P['scope'](merged,True))
  reject('missing paired loader',lambda:P['scope']({k:v for k,v in shared.items() if k!='js/audio-hints.js'},True))
  reject('new unreviewed optional model',lambda:P['scope']({**shared,'wasm/audio-hints.wasm':'1'*64},True))
 real_read=P['read']
 for label,raw in [('hidden audio',b'RIFF0000WAVE...'),('hidden annotations',b'{"annotations":[]}'),
    ('encoded recording',b'var x="data:audio/aac;base64,AA"'),('unreviewed embedded block',b'var x="'+b'Z'*4096+b'"')]:
  leaf='js/other-code.js'
  with patch.dict(P['basic_component_checks'].__globals__,{'read':lambda p:raw if p==source/leaf else real_read(p)}):
   reject(label,lambda:P['basic_component_checks'](source,{**shared,leaf:b.sha(raw)},modern))
 # The build inventory is intercepted in memory, never written to disk.
 capture=[]
 reports=[dict(platform=r['platform'],archive='unused',sha256='0'*64,bytes=0,entries=r['expectedPackageFiles'],
    identity=identity,payload=shared,notices={'noticeProfileSHA256':digest}) for r in observations]
 with patch.object(b,'emit',lambda p,obj:capture.append(obj)):
  b.release_meta(b.HERE,source,reports)
  check(capture[0]['noticeProfile']==digest and capture[0]['noticeIndex']==actual['record']['evidence']['notice-files.json'] and
    capture[0]['cargoEvidence']==actual['record']['evidence']['cargo-evidence.json'],'Inventory lost notice hashes')
  reports[-1]['notices']['noticeProfileSHA256']='0'*64
  reject('mixed platform notice profile',lambda:b.release_meta(b.HERE,source,reports))
  check(len(capture)==1,'Unsafe inventory produced')
 history_result=None
 synthetic=synthetic_atlas(reject) if modern else None
 if history:
  folder=P['BASE'].parents[1]/'studio/atlas-review/imports/ae501/hist1'
  trace=P['get'](folder,'trace.json')
  check(P['sha'](P['catalog_bytes'](trace['cards']))==trace['script'],'Unexpected studio catalog format')
  reject('historical mixed atlas',lambda:P['validate_import_header'](trace))
  card=trace['cards'][0]
  png=P['read'](folder/'review'/card['file']);P['check_sheet'](png)
  check(P['sha'](png)==card['sha256'],'Historical card example changed')
  for name,changed in [('trailing audio',png+b'RIFF'),('truncated PNG',png[:-12]),('corrupted metadata',png[:12]+b'tEXt'+png[16:])]:
   reject(name,lambda:P['check_sheet'](changed))
  history_result=dict(scope='Historical script format and one PNG checked. Historical import rejected. No eligible new capture claimed.',
   script=trace['script'],card=card['id'],image=card['sha256'])
 return dict(content=code,shared=len(shared),profile=digest,identity=identity,materialTables=observations,
   syntheticAtlas=synthetic,atlas=actual['record'].get('studioDemo'),negativeControls=len(results),rejections=results,history=history_result)
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--source',required=True,type=Path)
 parser.add_argument('--content',required=True)
 parser.add_argument('--atlas-tag')
 parser.add_argument('--historical-atlas',action='store_true')
 parser.add_argument('--full',action='store_true')
 a=parser.parse_args()
 result=review(a.source,a.content,a.atlas_tag,a.historical_atlas)
 if not a.full:result.pop('rejections')
 print(b.js(dict(ok=True,method='offline metadata and memory tables only',archiveGenerated=False,
  installerExecuted=False,applicationAccessed=False,**result)))
if __name__=='__main__':
 if ATLAS_ONLY:run_atlas_only()
 else:main()
