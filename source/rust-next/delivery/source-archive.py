"""Build or read back the private source snapshot. Never writes into a CEP folder."""
from pathlib import Path, PurePosixPath
import argparse, json, hashlib, re, zipfile, sys
def require(check,why):
 if not check:raise ValueError(why)
def sha(data):return hashlib.sha256(data).hexdigest()
def digest(file):
 h=hashlib.sha256()
 with file.open('rb') as stream:
  for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def clean(n):
 p=PurePosixPath(n)
 require(isinstance(n,str) and len(n)<211 and not p.is_absolute() and str(p)==n and len(p.parts)>0,n)
 for x in p.parts:
  require(x not in ('.','..','node_modules','.git','.fast','target','bin-cache','__pycache__') and
   not re.search(r'[\\:\x00-\x1f*?"<>|]',x) and x.rstrip(' .')==x and
   not re.fullmatch(r'(?i)(?:prn|aux|nul|con|com\d|lpt\d)(?:\..*)?',x),n)
 require(not re.search(r'(?i)\.(?:aepx?|zip|pfx|p12|pem|key|debug|exe|mp[34]|wav|jpe?g|log|onnx|node|dll|aex)$',n),n)
 require(not re.search(r'(?i)(^|/)(?:\.env[^/]*|\.npmrc|\.cargo|\.netrc|credentials[^/]*)$',n),n)
 return n
def tree(directory):
 result={}
 for file in sorted(directory.rglob('*')):
  require(not file.is_symlink() and not getattr(file,'is_junction',lambda:False)(),str(file))
  if file.is_dir():continue
  require(file.is_file() and file.stat().st_size<=24*1024**2,str(file))
  key=clean(file.relative_to(directory).as_posix())
  result[key]=digest(file)
 require(len(result)==len(set(k.casefold() for k in result)),'Case collision')
 return result
def assemble(source,sums,seal,build,content):
 files=tree(source);require(files==json.loads(sums.read_bytes()),'Source differs from frozen manifest')
 shared={k[5:]:h for k,h in files.items() if k.startswith('Dove/')}
 m=json.loads(seal.read_bytes());require(m['snap']==shared and m['content']==content,'Different CEP seal')
 require(m['build']=='com.local.dove.rust/3.4.0','Unexpected identity')
 i=json.loads(build.read_bytes());require(i['schema']=='dove-rust-build-v1' and i['sources']==shared,'Installer input differs')
 require(set(i['archives'])=={'win','mac'},'Missing platform')
 for key,r in i['archives'].items():
  require(r['identity']['content']==content and r['identity']['shared']==len(shared),'Unexpected platform content')
  name=r['archive'];require(isinstance(name,str) and name.endswith('.zip') and '/' not in name and clean(name[:-4]),'Invalid archive name')
  z=build.parent/name
  require(not z.is_symlink() and z.is_file() and z.stat().st_size==r['bytes'] and digest(z)==r['sha256'],'Wrong '+key+' archive')
 return files
def inside(files,source,sums,seal,build):
 for n in sorted(files):
  data=(source/n).read_bytes();require(sha(data)==files[n],n)
  yield 'rust-next/'+n,data
 for n,f in [('frozen.json',seal),('source-sha256.json',sums),('inventory.json',build)]:
  yield 'proof/'+n,f.read_bytes()
def write(file,stream):
 with zipfile.ZipFile(file,'x') as z:
  for n,data in stream:
   info=zipfile.ZipInfo(n,(2026,12,19,0,0,0))
   info.create_system=3;info.external_attr=0o100644<<16
   z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
def check(file,stream):
 with zipfile.ZipFile(file,'r') as z:
  names=[]
  for n,data in stream:
   names.append(n)
   item=z.getinfo(n)
   require(item.file_size==len(data) and item.external_attr>>16==0o100644 and z.read(item)==data,n)
  require(names==z.namelist(),'Missing, reordered or additional entries')
def main():
 ap=argparse.ArgumentParser(description=__doc__)
 ap.add_argument('action',choices=['build','check']);ap.add_argument('--content',required=True)
 for opt in ('source','sums','seal','inventory','archive'):ap.add_argument('--'+opt,type=Path,required=True)
 args=ap.parse_args();source=args.source.resolve(strict=True)
 require(re.fullmatch('[0-9a-f]{8}',args.content),'Invalid ID')
 require(not args.archive.resolve().is_relative_to(source) and args.archive.suffix=='.zip','Choose a ZIP outside the source')
 files=assemble(source,args.sums,args.seal,args.inventory,args.content)
 def payload():return inside(files,source,args.sums,args.seal,args.inventory)
 if args.action=='build':write(args.archive,payload())
 check(args.archive,payload())
 print(json.dumps(dict(content=args.content,files=len(files),shared=sum(n.startswith('Dove/') for n in files),
  sourceManifest=digest(args.sums),frozen=digest(args.seal),inventory=digest(args.inventory),
  archive=args.archive.name,sha256=digest(args.archive),bytes=args.archive.stat().st_size,readback=True),ensure_ascii=True))
if __name__=='__main__':main()