#!/usr/bin/env python3
"""Run the exact per-user installer in the dedicated Windows test lab.
Never exercise a user's real CEP, preferences or live Adobe process probe.
Mac copies on Windows are a simulation, not a native installation check."""
from pathlib import Path
from io import BytesIO
from types import SimpleNamespace
import json,os,runpy,re,hashlib,sys,subprocess,shutil,zipfile,argparse
sys.dont_write_bytecode=True
import bundle as b
import fixtures as f
v=runpy.run_path(str(b.HERE/'verify-release.py'))
r=runpy.run_path(str(b.HERE/'test-retain.py'))
def fingerprint(st):return st.st_dev,st.st_ino,st.st_size,st.st_mtime_ns,getattr(st,'st_birthtime_ns',None),st.st_ctime_ns
class CachedArchive(BytesIO):
 """Read a verified archive once; subsequent verification passes stay in memory."""
 def __init__(self,path):
  super().__init__()
  b.require(r['regular'](path),'ZIP must be a regular local file')
  self.name=path.name;self.path=path;self.initial=fingerprint(path.stat())
  b.require(self.initial[2]<480*1024**2,'Archive exceeds this local QA memory budget')
  with path.open('rb') as inp:
   # Windows CPython can expose creation time by path and change time by descriptor as st_ctime.
   opened=fingerprint(os.fstat(inp.fileno()))
   b.require(opened[:-1]==self.initial[:-1],'Changed ZIP identity')
   shutil.copyfileobj(inp,self,1024*1024)
   b.require(fingerprint(os.fstat(inp.fileno()))==opened,'ZIP descriptor changed while reading')
   self.unchanged()
  b.require(self.getbuffer().nbytes==self.initial[2],'ZIP read was incomplete')
  self.seek(0)
 def unchanged(self):
  b.require(r['regular'](self.path) and fingerprint(self.path.stat())==self.initial,'ZIP changed during review')
 def stat(self):return SimpleNamespace(st_size=self.initial[2])
 def open(self,mode):
  b.require(mode=='rb','Read-only ZIP')
  self.seek(0);return self
 def __exit__(self,*args):return False
def lab_size(root):
 total=0
 for p in root.iterdir():
  s=p.lstat()
  # Count unrelated labs without dereferencing Windows cache junctions. Every
  # selected source, destination and reclaimable entry is independently strict.
  if s.st_file_attributes&0x400:total+=s.st_size;continue
  total+=lab_size(p) if p.is_dir() else s.st_size
 return total
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('archive',type=Path)
 parser.add_argument('--source',type=Path,required=True,help='Frozen shared Dove directory')
 parser.add_argument('--platform',choices=['win','mac'],required=True)
 parser.add_argument('--content',required=True)
 parser.add_argument('--prior',required=True)
 parser.add_argument('--prior-source',type=Path,help='Defaults to the named developer backup')
 parser.add_argument('--case',required=True,help='Fresh identifier like win-local-05 or mac-local-05')
 parser.add_argument('--sha256',help='Optional separate expected ZIP digest')
 parser.add_argument('--offline-small-lab',action='store_true',help='Bounded private test only, reserve 4.25 GiB after the full projected copies')
 args=parser.parse_args()
 kind=args.platform;stamp=args.content.lower();prior=args.prior.lower();case=args.case
 b.require(os.name=='nt' and re.fullmatch(kind+'-local-[0-9]{2}',case),'Windows test lab only')
 b.require(all(re.fullmatch('[a-f0-9]{8}',x) for x in [stamp,prior]) and stamp!=prior,'Two different content IDs required')
 home=b.normalized(f.LAB)
 b.require(not os.path.lexists(home/case),'Use a fresh test name')
 previous=b.normalized(args.prior_source or f.BACKUPS/prior/'Dove')
 source=b.normalized(args.source)
 node=b.WIN/'bin/win/node/node.exe'
 reference=b.NOTICE['json_file']('runtime-evidence.json')['runtime']['bin/win/node/node.exe']['sha256']
 b.require(r['regular'](node) and b.filehash(node)==reference,'Unknown Node test runner')
 cached=CachedArchive(args.archive)
 pre=lab_size(home)
 try:
  if args.sha256:b.require(b.filehash(cached)==args.sha256.lower(),'Unexpected archive hash')
  report=v['verify'](cached,source,kind,stamp)
  with zipfile.ZipFile(cached) as z:size=sum(i.file_size for i in z.infolist())
  priorSize=sum((previous/n).stat().st_size for n in b.tree(previous))
  maxLab=pre+3*size+priorSize+16*1024**2
  reserved=4352*1024**2 if args.offline_small_lab else 8*1024**3
  b.require(shutil.disk_usage(home).free-(maxLab-pre)>=reserved,'Insufficient projected lab disk reserve')
  cap=f.lab_cap(kind,report)
  b.require(maxLab<=cap,'Lab copies would exceed the storage budget; check prior local test artifacts')
  print(b.js({'phase':'verified','zip':report['sha256'],'maxLabEstimate':maxLab,'prior':prior,'macSimulation':kind=='mac'}),flush=True)
  f.assembled(case,kind,stamp,prior,cached,previous,report,reserve=reserved,projected=maxLab-pre)
  cached.unchanged()
 finally:cached.close()
 d=home/case
 private=d/'tool-user'
 private.mkdir()
 env={k:v for k,v in os.environ.items() if not k.upper().startswith('NODE_')}
 for key in ['APPDATA','LOCALAPPDATA','USERPROFILE','HOME','TMP','TEMP']:env[key]=str(private)
 child=subprocess.run([str(node),str(b.HERE/'test-install.cjs'),case],cwd=d,env=env,stdin=subprocess.DEVNULL,
   creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 b.require(child.returncode==0,'The isolated test did not finish. Keep its case directory for diagnosis.')
 events=list(d.glob('result-*.jsonl'));b.require(len(events)==1,'Unexpected test log count')
 result=json.loads(events[0].read_text('utf8').splitlines()[-1])
 b.require(result['kind']=='done' and not result['hostApplicationTouched'],'Interrupted run')
 runId=result['runId'];peak=max(lab_size(home),int(result['labBytes'])+pre)
 b.require(peak<=cap and fingerprint(args.archive.stat())==cached.initial,'Recheck lab footprint and ZIP identity')
 subprocess.run([sys.executable,'-B',str(b.HERE/'test-retain.py'),case,runId,'--release-lab-copies','--also-release-extraction'],
  cwd=d,env=env,stdin=subprocess.DEVNULL,check=True)
 folder=r['EVIDENCE']/(case+'-'+runId)
 b.emit(folder/'verification.json',report)
 b.emit(folder/'runner.json',dict(zipSHA256=report['sha256'],tested=case,completed=result,labBytesAtChecks=peak,labEstimate=maxLab,
    minimumDiskReserve=reserved,labCap=cap,remainingAfter=shutil.disk_usage(home).free,
    originalArchiveReadOnly=True,macNative=False,scope='Isolated Windows lifecycle. Real CMD for Check and Status only. AE process response simulated.'))
 print(b.js({'ok':True,'checks':result['passed'],'evidence':folder.name,'zipSHA256':report['sha256']}))
if __name__=='__main__':main()
