#!/usr/bin/env python3
"""Keep manifests and readback evidence, optionally reclaim exact lab copies only.
No real user directories or arbitrary paths. No recursive delete."""
from pathlib import Path
import sys,re,stat,json,hashlib,os,shutil,argparse
LAB=Path('C:/DoveLab/RN20261219/installer-test')
EVIDENCE=Path(__file__).resolve().parents[4]/'3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/delivery/installer-dev'
def check(test,reason):
 if not test:raise ValueError(str(reason))
def regular(p):
 s=p.lstat()
 return stat.S_ISREG(s.st_mode) and not (getattr(s,'st_file_attributes',0)&0x400) and s.st_nlink==1
def realdir(p):
 for n in (p,*p.parents):
  s=n.lstat()
  check(stat.S_ISDIR(s.st_mode) and not getattr(s,'st_file_attributes',0)&0x400,n)
 check(p.resolve()==p,'Alias directory')
 return p
def digest(p):
 check(regular(p),p)
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def save(p,data):
 with p.open('xb') as f:f.write(data)
def proof(root,e):
 realdir(root)
 names=[];folders=[]
 def examine(p):
  realdir(p)
  for f in p.iterdir():
   check(not f.lstat().st_file_attributes&0x400,'Reparse point')
   if f.is_dir():
    examine(f);folders.append(f)
   else:
    n=f.relative_to(root).as_posix()
    check(n in e and digest(f)==e[n],'Unverified file '+n)
    names.append(f)
 examine(root)
 check(len(names)==len(e),'Missing lab files')
 return root,names,folders
def reclaim(block):
 root,files,folders=block
 realdir(root)
 check(root.is_relative_to(LAB) and len(root.relative_to(LAB).parts)>=2,'Not a dedicated lab subfolder')
 for f in files:
  check(f.resolve().is_relative_to(root) and regular(f),f)
  f.unlink()
 for d in [*folders,root]:realdir(d).rmdir()
def main():
 ap=argparse.ArgumentParser()
 ap.add_argument('case')
 ap.add_argument('run')
 ap.add_argument('--release-lab-copies',action='store_true')
 ap.add_argument('--also-release-extraction',action='store_true')
 args=ap.parse_args()
 check(re.fullmatch(r'(?:win|mac)-local-[0-9]{2}',args.case) and re.fullmatch(r'[a-z0-9]{6,14}',args.run),'Test id')
 case=realdir(LAB/args.case)
 lab=realdir(case/('隔离用户 (甲) AppData '+args.run))
 archive=realdir(EVIDENCE)/(args.case+'-'+args.run)
 log=case/('result-'+args.run+'.jsonl');check(regular(log),'Missing results')
 records=[json.loads(x) for x in log.read_text('utf8').splitlines()]
 check(records[-1].get('kind')=='done' and len(records)==records[-1]['passed']+2 and all(x['ok'] for x in records[1:-1]),'Requires completed tests')
 current=realdir(case/'Candidate (Dove & Rust!)')
 check(digest(current/'Installer/setup.cjs')==records[0]['productionScript'],'Wrong launcher')
 stateFile=lab/'DoveRust-Packages/index.json'
 check(digest(stateFile)==records[-2]['index'],'State changed after test')
 meta=json.loads(stateFile.read_text('utf8'))['state']
 active,prior=meta['active'],meta['previous']
 check(set(meta['versions'])=={active,prior} and all(re.fullmatch('[0-9a-f]{64}',x) for x in [active,prior]),'Unexpected installations')
 check(meta['versions'][active]['code']==records[0]['source']['code'] and meta['versions'][prior]['code']==records[0]['prior']['code'],'Content mismatch')
 files=meta['versions'][active]['files']
 sheets={n for n in files if n.startswith('img/studio/')}
 large=(args.case.startswith('win-') and {'css/atelier.css','img/dove-script.svg','js/card-previews.js'}<=files.keys()
        and len(sheets)==121 and not sheets.intersection({'img/studio/'+k+'.png' for k in ('pip','slit','portal')}))
 check(records[-1]['labBytes']<=(1664*1024**2 if large else int(1.4*1024**3)),'Lab quota')
 sums=current/'SHA256SUMS.txt'
 values={n:h for row in sums.read_text('utf8').splitlines() for h,n in [row.split('  ',1)]}
 values['SHA256SUMS.txt']=digest(sums)
 check({k[9:]:h for k,h in values.items() if k.startswith('DoveRust/')}==meta['versions'][active]['files'],'Candidate source drift')
 blocks=[proof(lab/'Adobe/CEP/extensions/DoveRust',meta['versions'][active]['files']),
  proof(lab/'DoveRust-Packages/versions'/prior,meta['versions'][prior]['files']),proof(current,values)]
 archive.mkdir()
 for p,n in [(log,'events.jsonl'),(stateFile,'readback.json'),(sums,'extracted-files.txt'),(current/'Installer/setup.cjs','tested-setup.cjs')]:save(archive/n,p.read_bytes())
 report=dict(controls=records[-1],extractedArchive=records[0]['source'],testedInstaller=digest(current/'Installer/setup.cjs'),
  readbackFiles=[len(l) for root,l,dirs in blocks],cpuHost=sys.platform,
  archiveRecord=records[0]['installationScripts'],scopes='Live, backup and extraction verified against final receipts. No system AE or installed CEP involved.')
 save(archive/'proof.json',(json.dumps(report,indent=2,ensure_ascii=False)+'\n').encode())
 if args.release_lab_copies:
  for entry in blocks[:3 if args.also_release_extraction else 2]:reclaim(entry)
 print(json.dumps(report))
if __name__=='__main__':main()
