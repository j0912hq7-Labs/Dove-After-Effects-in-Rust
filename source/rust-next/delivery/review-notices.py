#!/usr/bin/env python3
"""Review one frozen Dove directory and register its exact inventory offline.
The default is read-only. --approve takes the full review digest and creates a
new content directory. No installation, ZIP creation or network access."""
import sys,argparse,json,runpy
from pathlib import Path
sys.dont_write_bytecode=True
import bundle as b
P=runpy.run_path(str(b.LICENSES/'notice-profiles.py'))

def inspect_module(source,shared,code,name):
 """Descriptive intake only. Never approves or adds a module to a release."""
 import re
 b.require(re.fullmatch('[a-z][a-z0-9_-]{0,47}\\.wasm',name),'Expected a WASM leaf filename')
 key='wasm/'+name
 b.require(key in shared,'Module not found in the frozen source')
 raw=P['read'](source/key)
 b.require(raw.startswith(b'\0asm\x01\0\0\0') and b.sha(raw)==shared[key],'Unexpected module header or drift')
 reviewed=set(P['MODULES'])|{'audio-hints.wasm'}
 unknown=sorted(k for k in shared if k.startswith('wasm/') and k[5:] not in reviewed)
 return dict(ok=True,state='inspection-only',registration=False,content=code,file=key,sha256=b.sha(raw),bytes=len(raw),
    compilerMarkers=sorted(set(v.decode() for v in re.findall(rb'rustc[\\/]([a-f0-9]{40})',raw))),
    unknownModules=unknown,required='Confirm build route, source digests, dependencies, lock or direct compiler flags, toolchain notices, data rights, tests and explicit module list before registration.')
def compare(source,code,dev,verify=False,approve=None,atlas_tag=None,inspect=None):
 source=b.normalized(source)
 shared=b.tree(source)
 identity=b.TOOLS['manifest'](lambda n:(source/n).read_bytes(),set(shared),'DoveRust',code)
 if inspect is not None:return inspect_module(source,shared,code,inspect)
 if verify:
  checked=P['load_profile'](code,shared)
  if atlas_tag is not None:b.require(checked['record'].get('studioDemo',{}).get('tag')==atlas_tag,'Unexpected atlas tag')
  digest=P['sha'](P['dump'](checked['record']))
  state='verified'
 else:
  files,digest=P['plan'](source,shared,code,dev,atlas_tag)
  state='proposed'
  if approve:
   b.require(approve==digest,'The supplied review digest is stale or does not match')
   b.require(b.tree(source)==shared,'Source changed since review')
   checked=P['register'](code,files,digest);state='registered'
 controls={'legacy':P['LEGACY'],'firstHints':P['INITIAL']}
 def change(key):
  folder=P['profile_folder'](key)
  if not folder.exists():return None
  old=P['load_profile'](key)['record']['shared']
  return dict(added=sorted(set(shared)-set(old)),removed=sorted(set(old)-set(shared)),
    changed=sorted(k for k in set(shared)&set(old) if shared[k]!=old[k]))
 return dict(ok=True,state=state,identity=identity,reviewSHA256=digest,
   wasm={k:v for k,v in shared.items() if k.startswith('wasm/')},
   notices=len(checked['index']) if verify or approve else 31 if code==P['LEGACY'] else sum(k.startswith('Notices/') for k in files),
   changes={key:change(c) for key,c in controls.items() if c!=code},
   clearance='incomplete',scope='Offline component review only. Does not install or create an archive.')
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--source',type=Path,required=True,help='Frozen Dove directory, no bin/')
 parser.add_argument('--dev',type=Path,default=b.DEV,help='rust-next root with matching lock and hint source. Not read in --verify mode.')
 parser.add_argument('--content',required=True)
 parser.add_argument('--atlas-tag',help='Exact verified ae501 studio import tag for a complete follow-up atlas')
 op=parser.add_mutually_exclusive_group()
 op.add_argument('--inspect-module',help='Read one new WASM leaf for manual review. Never registers a module.')
 op.add_argument('--verify',action='store_true')
 op.add_argument('--approve',help='Register one new immutable profile by its full SHA-256')
 args=parser.parse_args()
 try:print(b.js(compare(args.source,args.content.lower(),args.dev.absolute(),args.verify,args.approve,args.atlas_tag,args.inspect_module)))
 except Exception as exc:
  print(b.js({'ok':False,'reason':type(exc).__name__+': '+str(exc)}))
  raise SystemExit(1)
if __name__=='__main__':main()
