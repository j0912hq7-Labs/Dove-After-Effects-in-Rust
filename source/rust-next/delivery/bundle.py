#!/usr/bin/env python3
"""Deterministic, offline Dove Rust release builder and static verifier.
Requires Python 3.11+. CLI output goes to a fresh local directory only."""
from pathlib import Path,PurePosixPath
from dataclasses import dataclass
import argparse,datetime,hashlib,json,os,re,runpy,stat,sys,tempfile,zipfile,zlib,shutil,platform
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
DEV=HERE.parent
ROOT=DEV.parents[2]
LICENSES=ROOT/'3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/delivery/licensing'
WIN=Path.home()/'Dove-20261219/lab/q24-replay'
MAC=ROOT/'德芙Dove-3.4.0-macOS/Dove'
QA=DEV/'qa'
TOOLS=runpy.run_path(str(QA/'mac-audit.py'))
KIT=runpy.run_path(str(QA/'mac-prepare.py'))
NOTICE=runpy.run_path(str(LICENSES/'verify-notices.py'))
require=TOOLS['require']
sha=TOOLS['digest']
filehash=TOOLS['file_hash']
STAMP=(2026,12,19,0,0,0)
PLATFORMS={'win':'Windows-x64','mac':'macOS'}
ACTIONS={'校验文件':'check','查看状态':'status','安装或升级':'install','停用':'disable','恢复':'restore','回退':'rollback'}
def js(obj):return json.dumps(obj,sort_keys=True,separators=(',',':'),ensure_ascii=True)
def emit(p,obj):
 with p.open('x',encoding='utf8',newline='\n') as f:json.dump(obj,f,indent=2,sort_keys=True,ensure_ascii=False);f.write('\n')
def text(f):return (HERE/f).read_text('utf-8-sig')
def normalized(p):
 require('..' not in p.parts,'Explicit parent path is not accepted')
 p=p.absolute()
 for folder in [*reversed(p.parents),p]:
  s=folder.lstat()
  require(stat.S_ISDIR(s.st_mode) and not folder.is_symlink() and not getattr(s,'st_file_attributes',0)&0x400,'Linked folder '+str(folder))
 return p
def tree(folder):
 folder=normalized(folder)
 result=TOOLS['plain_files'](folder)
 for n in result:
  f=folder/n
  require(f.stat().st_nlink==1 and not getattr(f.lstat(),'st_file_attributes',0)&0x400,'Linked file '+n)
 return result
def token(name,values):
 body=text(name)
 for k,v in values.items():
  key='__'+k+'__';require(key in body,'missing token '+key);body=body.replace(key,str(v))
 require(not re.search(r'__[A-Z0-9_]+__',body),'incomplete template '+name)
 return body
def guide(kind,content,shared,bins):
 win=kind=='win'
 return token('guide.html.in',dict(
   PLATFORM='Windows x64' if win else 'macOS · Apple 芯片与 Intel',
   CONTENT=content,EXT='cmd' if win else 'command',COMMON=shared,BINS=bins,
   SPACE='600 MB' if win else '450 MB',
   UNPACK='在本地短路径选择“全部解压”。无需管理员权限。' if win else '使用访达的归档实用工具完整解压，保留脚本和程序的执行权限。',
   LOCATION=r'%APPDATA%\Adobe\CEP\extensions\DoveRust' if win else '~/Library/Application Support/Adobe/CEP/extensions/DoveRust',
   STORAGE=r'%APPDATA%\DoveRust-Packages' if win else '~/Library/Application Support/DoveRust-Packages',
   HELP='如 CMD 或 PowerShell 被策略限制，请联系管理员。不要关闭安全防护。' if win else '若访达提示来源或权限问题，先核实来源和签名。请勿删除隔离标记或关闭系统防护。',
   RUNTIME='本包适用于 Windows x64，使用随包的 Node、ONNX Runtime、IS-Net 与深度模型。' if win else '本包为 Apple 芯片和 Intel Mac 提供两套 Node。Roto 与深度助手需要 macOS 14 或更新版本，使用系统 Vision 与 Core ML。',
   EXTRA='安装校验不包含 AE 渲染。' if win else '安装后可以运行 Verify-Mac.command，从 MacQA/README.md 查看自检范围。自检不代替 AE 实机验收。'
 )).encode('utf8')
def reviewed_inputs(common,content,kind):
 # Use the exact immutable review tied to this frozen plugin. The mutable
 # development tree is never a fallback for a newer or older WASM.
 review=NOTICE['reviewed'](kind,content=content,shared=common)
 location=review['root']
 index=review['index']
 approved={s[9:]:h for s,h in review['expected'].items() if s.startswith('DoveRust/bin/')}
 require(len(approved)==(133 if kind=='win' else 7),'Unexpected runtime count')
 labels=tree(location/'Notices')
 require({'Notices/'+k:h for k,h in labels.items()}=={k:v['sha256'] for k,v in index.items()},'Notice tree drift')
 extras={n:(location/n).read_bytes() for n in index}
 require(all(sha(raw)==index[k]['sha256'] for k,raw in extras.items()),'Notice changed while reading')
 return approved,extras
def check_materials(kind,content,payload,sums):
 common={k:v for k,v in payload.items() if not k.startswith('bin/')}
 approved=NOTICE['expected'](kind,content=content,shared=common)
 result=NOTICE['evaluate'](sums,approved,kind)
 require(set(sums)==set(approved)|NOTICE['allowed_extras'](kind),'Incomplete installer or unexpected package file')
 return result
def tables(source,content,kind):
 source=normalized(source)
 require(kind in PLATFORMS and re.fullmatch('[0-9a-f]{8}',content),'platform or content')
 common=tree(source)
 require(all(not n.startswith('bin/') and not n.startswith('.') for n in common),'source must not contain a runtime or hidden root files')
 identity=TOOLS['manifest'](lambda n:(source/n).read_bytes(),set(common),'DoveRust',content)
 wanted,extras=reviewed_inputs(common,content,kind)
 root=WIN if kind=='win' else MAC
 raw={'bin/'+k:h for k,h in tree(root/'bin').items()}
 require(raw==wanted,'Inherited runtime, model or license changed')
 files={**{k:source/k for k in common},**{k:root/k for k in raw}}
 payload={**common,**raw}
 return identity,files,payload,extras
def mac_files(paths,content,scratch):
 with tempfile.TemporaryDirectory(prefix='MacQA-',dir=scratch) as tmp:
  stage=Path(tmp)
  for key,f in sorted(paths.items()):
   p=stage/'DoveRust'/key;p.parent.mkdir(parents=True,exist_ok=True)
   shutil.copyfile(f,p)
  return KIT['generated'](stage,content)
def materials(kind,content,identity,payload,extras):
 extras=dict(extras)
 win=kind=='win'
 suffix='cmd' if win else 'command'
 names={label+'.'+suffix:value for label,value in ACTIONS.items()}
 extras['使用说明.html']=guide(kind,content,identity['shared'],len(payload)-identity['shared'])
 hashes={k:sha(v) for k,v in extras.items()}
 installer=token('install.cjs.in',dict(PAYLOAD=js(payload),EXTRAS=js(hashes),ENTRIES=js(list(names)),
   HOST='win32' if win else 'darwin',CONTENT=content)).encode('utf8')
 extras['Installer/setup.cjs']=installer
 for entry,action in names.items():
  fields={'ACTION':action,'SETUP':sha(installer)}
  if win:fields.update(CONTENT=content,WIN=payload['bin/win/node/node.exe'])
  else:fields.update(ARM=payload['bin/mac/node/arm64/node'],X64=payload['bin/mac/node/x64/node'])
  body=token('entry.'+suffix+'.in',fields)
  extras[entry]=(body.replace('\n','\r\n') if win else body).encode('utf8')
 sums={**{'DoveRust/'+n:h for n,h in payload.items()},**{n:sha(b) for n,b in extras.items()}}
 extras['SHA256SUMS.txt']=''.join(h+'  '+k+'\n' for k,h in sorted(sums.items())).encode('utf8')
 return extras,sums
def mode(name):
 return 0o755 if name.endswith('.command') or name in ('DoveRust/bin/mac/PeiBaoFlowRoto','DoveRust/bin/mac/node/arm64/node','DoveRust/bin/mac/node/x64/node') else 0o644
def label(kind,content):return 'DoveRust-'+content+'-'+PLATFORMS[kind]
def filename(kind,content):return '德芙'+label(kind,content)+'.zip'
def pack(dest,kind,content,paths,extras,sums):
 for name in paths:require(not name.startswith('DoveRust/'),'nested source')
 rows={**{'DoveRust/'+k:v for k,v in paths.items()},**extras}
 require(set(rows)==set(sums)|{'SHA256SUMS.txt'},'file list mismatch')
 with zipfile.ZipFile(dest,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=False) as z:
  for n,v in sorted(rows.items()):
   TOOLS['normalized'](n)
   info=zipfile.ZipInfo(label(kind,content)+'/'+n,STAMP)
   info.create_system=3;info.external_attr=(stat.S_IFREG|mode(n))<<16
   info.compress_type=zipfile.ZIP_DEFLATED
   if hasattr(info,'compress_level'):info.compress_level=5
   else:info._compresslevel=5
   h=hashlib.sha256()
   with z.open(info,'w') as dst:
    if isinstance(v,bytes):dst.write(v);h.update(v)
    else:
     with v.open('rb') as src:
      while b:=src.read(1024*512):dst.write(b);h.update(b)
   if n!='SHA256SUMS.txt':require(h.hexdigest()==sums[n],'File changed during build '+n)
 return filehash(dest)

def binding(path,kind,content,sums):
 with zipfile.ZipFile(path) as z:
  entries=TOOLS['names_in'](z)
  require(set(entries)==set(sums)|{'SHA256SUMS.txt'},'Archive layout drift')
  for name,zinfo in entries.items():
   require(zinfo.filename==label(kind,content)+'/'+name and zinfo.date_time==STAMP,'Unexpected name/time '+name)
   require((zinfo.external_attr>>16)&0o777==mode(name),'Wrong permission '+name)
  require(z.read(entries['SHA256SUMS.txt'])==''.join(h+'  '+n+'\n' for n,h in sorted(sums.items())).encode(),'Package manifest does not match trusted inputs')
def audit(path,source,kind,content,scratch,recipe=None):
 if not recipe:
  identity,files,payload,extra=tables(source,content,kind)
  if kind=='mac':extra.update(mac_files(files,content,scratch))
  extra,sums=materials(kind,content,identity,payload,extra)
 else:identity,payload,sums=recipe
 binding(path,kind,content,sums)
 notice=NOTICE['audit'](path,source,content_id=content)
 require(notice['platform']==kind,'Wrong notices target')
 result=dict(schema='dove-rust-archive-1',identity=identity,platform=kind,archive=path.name,bytes=path.stat().st_size,sha256=notice['archiveSHA256'],
   entries=notice['entries']+1,payload=payload,notices=notice,verification='static',executed=False)
 if kind=='mac':
  m=TOOLS['audit'](path,False,content,source)
  require(m['ok'] and m['bundleSHA256']==result['sha256'] and m['installer']['payloadMatchesInstaller'] and m['installer']['setsExecutableInInstaller']
    and not m['installer']['mentionsDebugPreference'],'Mac audit failure')
  result['mac']=m
 return result
def output_dir(out,source):
 require(not os.path.lexists(out),'Output exists. Use a fresh directory.')
 normalized(out.parent)
 require(out.name and out.name not in ('.','..') and not (out.absolute().is_relative_to(source.absolute())),'Do not create output inside the product')
 out.mkdir(mode=0o700)
 return normalized(out)
def setup_inputs(source,kind,content,destination):
 identity,files,payload,extras=tables(source,content,kind)
 if kind=='mac':extras.update(mac_files(files,content,destination))
 extras,sums=materials(kind,content,identity,payload,extras)
 check_materials(kind,content,payload,sums)
 return identity,files,payload,extras,sums
def build(out,source,kind,content,scratch=None):
 identity,files,payload,extras,sums=setup_inputs(source,kind,content,scratch or out)
 final=out/filename(kind,content)
 partial=out/(final.name+'.pending')
 hash1=pack(partial,kind,content,files,extras,sums)
 report=audit(partial,source,kind,content,out,(identity,payload,sums))
 require(report['sha256']==hash1 and all(filehash(p)==payload[n] for n,p in files.items()),'Inputs changed during verification')
 require(not os.path.lexists(final),'Destination appeared while building')
 partial.rename(final)
 report['archive']=final.name
 return report
def release_meta(folder,source,results):
 shared=tree(source)
 for r in results:
  require({k:v for k,v in r['payload'].items() if not k.startswith('bin/')}==shared,'Shared sources changed between platforms')
 code=results[0]['identity']['content']
 profile=NOTICE['P']['load_profile'](code,shared)
 review=sha(NOTICE['P']['dump'](profile['record']))
 require(all(r['notices']['noticeProfileSHA256']==review for r in results),'Mixed notice profiles')
 emit(folder/'inventory.json',dict(schema='dove-rust-build-v1',sources=shared,noticeIndex=filehash(profile['root']/'notice-files.json'),
  noticeProfile=review,cargoEvidence=filehash(profile['root']/'cargo-evidence.json'),
  tools={p.name:filehash(p) for p in [*(HERE/n for n in ['bundle.py','review-notices.py','verify-release.py','install.cjs.in','guide.html.in','entry.cmd.in','entry.command.in']),
    *[QA/n for n in ['mac-prepare.py','mac-audit.py','mac-check.cjs','mac-guide.md','mac-launch.command.in','mac-coffee.png']],LICENSES/'verify-notices.py',LICENSES/'notice-profiles.py']},
  python=platform.python_version(),zlib=zlib.ZLIB_RUNTIME_VERSION,compression=5,timestamp=STAMP,
  archives={r['platform']:{k:r[k] for k in ['archive','sha256','bytes','entries','identity']} for r in results}))
def main():
 ap=argparse.ArgumentParser(description=__doc__)
 ap.add_argument('action',choices=('build','verify'))
 ap.add_argument('--source',type=Path,required=True,help='Frozen Dove/ directory, without bin/ or .debug')
 ap.add_argument('--content',required=True,help='Expected 8-character content identifier')
 ap.add_argument('--out',type=Path,required=True,help='New directory for packages and reports')
 ap.add_argument('--platform',choices=('win','mac','both'),default='both')
 ap.add_argument('--scratch',type=Path,help='Existing temporary parent for MacQA only; default is OUT')
 ap.add_argument('--archives',type=Path,help='Existing package directory for verify')
 args=ap.parse_args()
 require(bool(args.archives)==(args.action=='verify'),'Supply --archives only for verify.')
 content=args.content.lower()
 require(re.fullmatch('[a-f0-9]{8}',content),'Invalid content')
 source=normalized(args.source)
 out=output_dir(args.out,source)
 scratch=normalized(args.scratch) if args.scratch else out
 require(not scratch.is_relative_to(source),'Do not stage inside source')
 if os.name=='nt' and scratch.drive.lower()=='c:':require(shutil.disk_usage(scratch).free>=9*1024**3,'Insufficient C space for a staging copy')
 reports=[]
 for kind in (PLATFORMS if args.platform=='both' else [args.platform]):
  if args.action=='build':report=build(out,source,kind,content,scratch)
  else:report=audit(normalized(args.archives)/filename(kind,content),source,kind,content,scratch)
  emit(out/(kind+'-archive.json'),report)
  reports.append(report)
  print(js({k:report[k] for k in ['archive','bytes','entries','identity','sha256']}),flush=True)
 release_meta(out,source,reports)
if __name__=='__main__':main()
