#!/usr/bin/env python3
"""Prepare a fresh local installation lab, never a release. Writes only to the
dedicated Windows lab. Use an independently verified bundle.py output as input."""
from pathlib import Path
import sys,zipfile,shutil,json,os,re,argparse,stat
sys.dont_write_bytecode=True
import bundle as b
LAB=Path('C:/DoveLab/RN20261219/installer-test')
BACKUPS=LAB.parent/'backup'
def copy(src,dst):
 dst.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
 with src.open('rb') as a,dst.open('xb') as f:shutil.copyfileobj(a,f,512*1024)
def prior_case(case,kind,content,source,archive):
 # An exact source snapshot plus the selected release's unchanged runtime.
 # This is an isolated upgrade fixture, not evidence of an old shipping package.
 old=case/'Previous'
 common=b.tree(source)
 identity=b.TOOLS['manifest'](lambda key:(source/key).read_bytes(),set(common),'DoveRust',content)
 cached=archive/'DoveRust'
 runtime={'bin/'+k:h for k,h in b.tree(cached/'bin').items()}
 trusted=b.NOTICE['json_file']('runtime-evidence.json')['runtime']
 b.require(runtime=={k:v['sha256'] for k,v in trusted.items() if k.startswith('bin/'+kind+'/')},'Unknown prior runtime')
 payload={**runtime,**common}
 old.mkdir(mode=0o700)
 for k,h in sorted(payload.items()):
  dst=old/'DoveRust'/k
  copy((cached if k in runtime else source)/k,dst)
  b.require(b.filehash(dst)==h,'Historical copy changed')
 if content=='1684170f':
  # This early upgrade fixture predates per-content release reviews.
  # It is used only inside the isolated lab, never as a release package.
  b.require('wasm/audio-hints.wasm' not in common and 'js/audio-hints.js' not in common,'Unrecognized legacy fixture')
  b.NOTICE['P']['stock']()
  extras={k:(b.LICENSES/k).read_bytes() for k in b.NOTICE['json_file']('notice-files.json')}
 else:
  needed,extras=b.reviewed_inputs(common,content,kind)
  b.require(needed==runtime,'Historical runtime changed')
 if kind=='mac':extras.update(b.KIT['generated'](old,content))
 extras,sums=b.materials(kind,content,identity,payload,extras)
 for k,data in extras.items():
  dst=old/k;dst.parent.mkdir(exist_ok=True,parents=True)
  with dst.open('xb') as f:f.write(data)
 return dict(code=content,shared=len(common),entries=len(sums)+1,setup=sums['Installer/setup.cjs'],
   scope='historical development source with same test runtime and current installer template')
def extract(archive,folder,kind,content,reportRoot=None):
 report=reportRoot if isinstance(reportRoot,dict) else json.loads(((reportRoot or archive.parent)/(kind+'-archive.json')).read_text('utf8'))
 b.require(report['archive']==archive.name and b.filehash(archive)==report['sha256'] and report['identity']['content']==content,'Archive fingerprint differs from independent report')
 with zipfile.ZipFile(archive) as z:
  files=b.TOOLS['names_in'](z)
  b.require(len(files)==report['entries'],'Archive length changed')
  manifest=z.read(files['SHA256SUMS.txt'])
  sums={n:h for row in manifest.decode('utf8').splitlines() for h,n in [row.split('  ',1)]}
  b.require(set(sums)==set(files)-{'SHA256SUMS.txt'},'Incomplete manifest')
  b.require({k[9:]:h for k,h in sums.items() if k.startswith('DoveRust/')}==report['payload'],'Unrecognized payload')
  folder.mkdir(mode=0o700)
  for k,item in files.items():
   p=folder/k;p.parent.mkdir(exist_ok=True,parents=True)
   with z.open(item) as a,p.open('xb') as out:shutil.copyfileobj(a,out,512*1024)
   b.require(b.filehash(p)==(sums[k] if k!='SHA256SUMS.txt' else b.sha(manifest)),'Extraction mismatch '+k)
  b.require(b.filehash(archive)==report['sha256'],'Archive changed while extracting')
 return dict(archive=archive.name,entries=report['entries'],sha256=report['sha256'],code=content,
   setup=sums['Installer/setup.cjs'],sums=b.sha(manifest),scope='exact release archive')
def lab_cap(kind,records):
 # C: isolated lab only. The 288x162 gallery and its independent copies are
 # larger than the earlier 192x108 fixtures. The free-disk reserve is fixed.
 payload=(records or {}).get('payload',{})
 sheets={k for k in payload if k.startswith('img/studio/')}
 gallery=(kind=='win' and {'css/atelier.css','img/dove-script.svg','js/card-previews.js'}<=payload.keys()
          and len(sheets)==121 and not sheets.intersection({'img/studio/'+k+'.png' for k in ('pip','slit','portal')}))
 return 1664*1024**2 if gallery else int(1.4*1024**3)
def assembled(case,kind,content,prior,archive,source,records=None,*,reserve=8*1024**3,projected=0):
 b.require(os.name=='nt' and re.fullmatch(kind+'-local-[0-9]{2}',case),'Use a fresh Windows lab identifier')
 b.require(kind in ('win','mac') and all(re.fullmatch('[0-9a-f]{8}',x) for x in (content,prior)) and content!=prior,'Arguments')
 home=b.normalized(LAB)/case
 b.require(not os.path.lexists(home),'Test directory exists')
 if reserve<8*1024**3:
  b.require(reserve==4352*1024**2 and records and len(archive.getbuffer())>0,'Unknown private budget')
  b.require(3*len(archive.getbuffer())<=projected<=lab_cap(kind,records),'Incomplete lab projection')
 b.require(shutil.disk_usage(LAB).free>reserve+projected,'Insufficient disk for the bounded lab run')
 home.mkdir(mode=0o700)
 staged=home/'Candidate (Dove & Rust!)'
 current=extract(archive,staged,kind,content,records)
 history=prior_case(home,kind,prior,source,staged)
 description={'kind':kind,'current':staged.name,'prior':'Previous','source':current,'previous':history}
 b.emit(home/'fixture.json',description)
 return description
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('kind',choices=('win','mac'))
 parser.add_argument('content')
 parser.add_argument('prior')
 parser.add_argument('archives',type=Path)
 parser.add_argument('case')
 parser.add_argument('--reports',type=Path,help='Independent bundle verify output, if in another directory')
 parser.add_argument('--prior-source',type=Path,help='Frozen previous Dove directory, no bin files')
 args=parser.parse_args()
 archive=b.normalized(args.archives)/b.filename(args.kind,args.content)
 source=args.prior_source or BACKUPS/args.prior/'Dove'
 details=assembled(args.case,args.kind,args.content,args.prior,archive,source,args.reports)
 print(b.js(details))
if __name__=='__main__':main()
