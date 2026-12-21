#!/usr/bin/env python3
"""Read-only release identity verification. Reads source, ZIP and approved notices.
Does not extract, execute an installer, create a macOS stage, or run Adobe code."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
import argparse,zipfile,json,re
from html.parser import HTMLParser
import bundle as b
ok=b.require
class Guide(HTMLParser):
 def __init__(self):
  super().__init__();self.links=[];self.ids=[];self.csp=False;self.words=[];self.lang=False;self.viewport=False
 def handle_starttag(self,tag,attrs):
  items=dict(attrs)
  ok(tag not in ('script','base','img','iframe','object','form','embed','link','video','source'),'Unrecognized active guide element')
  ok(not any(k.startswith('on') or k in ('src','srcdoc','action') for k in items),'Unexpected active attribute')
  if tag=='html':self.lang=items.get('lang')=='zh-CN'
  if tag=='meta' and items.get('http-equiv')=='Content-Security-Policy':self.csp="default-src 'none'" in items['content']
  if tag=='meta' and items.get('name')=='viewport':self.viewport='width=device-width' in items['content']
  if 'id' in items:self.ids.append(items['id'])
  if 'href' in items:self.links.append(items['href'])
 def handle_data(self,s):self.words.append(s)
 def check(self,names,platform,content):
  ok(self.csp and self.lang and self.viewport and len(self.ids)==len(set(self.ids)),'Guide language/CSP/navigation')
  for k in self.links:ok(k in names or k.startswith('#') and k[1:] in self.ids,'Unresolved guide link '+k)
  words=' '.join(self.words)
  for n in list(b.ACTIONS)+[content,'DoveRust-Packages','com.local.dove.rust','Pending','3.4.0','工程副本']:
   ok(n in words,'Guide does not mention '+n)
  ext='.command' if platform=='mac' else '.cmd'
  ok(all(label+ext in words and label+ext in names for label in b.ACTIONS),'Entry names do not match the guide')
  ok('Notices/README.md' in self.links and 'SHA256SUMS.txt' in self.links and '@media' in words,'Guide omits local references or narrow-screen CSS')
  if platform=='mac':ok('Verify-Mac.command' in words and 'macOS 14' in words,'Mac support limits not shown')
  return {'links':len(self.links),'actions':len(b.ACTIONS),'scope':'static markup and labels only'}
def validate_mac_kit(payload,identity,extra):
 # Recompute release facts without writing out a second copy of the executable payload.
 qa=b.QA
 content=identity['content']
 cli=(qa/'mac-check.cjs').read_text('utf8').encode('utf8')
 notes=(qa/'mac-guide.md').read_text('utf8').encode('utf8')
 coffee=(qa/'mac-coffee.png').read_bytes()
 ok(extra['MacQA/check.cjs']==cli and extra['MacQA/coffee.png']==coffee and
  extra['MacQA/README.md']==notes,'MacQA kit differs from current approved inputs')
 value={'schema':'dove-mac-check-v1','folder':'DoveRust','identity':identity,'payload':payload,
   'fixture':{'name':'coffee.png','sha256':b.sha(coffee),'width':600,'height':400},
   'minimumBackendMajor':14,'node':'v22.14.0','kit':b.sha(cli)}
 table=(json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode('utf8')
 ok(table==extra['MacQA/expected.json'],'MacQA data drift')
 command=(qa/'mac-launch.command.in').read_text('utf8')
 for k,h in {'SCRIPT':b.sha(cli),'TABLE':b.sha(table),'FIXTURE':b.sha(coffee),'CONTENT':content,
    'ARM':payload[b.TOOLS['ARM']],'X64':payload[b.TOOLS['INTEL']]}.items():command=command.replace('@'+k+'@',h)
 ok(command.encode('utf8')==extra['Verify-Mac.command'],'MacQA command drift')
def verify(archive,source,platform,content):
 ok(platform in b.PLATFORMS and re.fullmatch('[0-9a-f]{8}',content),'Missing platform or content')
 source=b.normalized(source)
 if isinstance(archive,Path):
  ok(archive.is_file() and not archive.is_symlink() and not getattr(archive.lstat(),'st_file_attributes',0)&0x400,'Expected a local ZIP')
 common=b.tree(source)
 ok(not any(k.startswith('bin/') or k.startswith('.') for k in common),'Expected a sealed shared tree, without .debug and bin')
 identity=b.TOOLS['manifest'](lambda k:(source/k).read_bytes(),set(common),'DoveRust',content)
 runtime,extra=b.reviewed_inputs(common,content,platform)
 payload={**common,**runtime}
 with zipfile.ZipFile(archive) as z:
  files=b.TOOLS['names_in'](z)
  def take(n):
   ok(n in files and files[n].file_size<8*1024*1024,'Unexpected file size or missing '+n)
   return z.read(files[n])
  if platform=='mac':
   for k in ('MacQA/check.cjs','MacQA/expected.json','MacQA/coffee.png','MacQA/README.md','Verify-Mac.command'):extra[k]=take(k)
   validate_mac_kit(payload,identity,extra)
  guide=Guide()
  guide.feed(take('使用说明.html').decode('utf8'));guide.close()
  markup=guide.check(set(files),platform,content)
  stuff,sums=b.materials(platform,content,identity,payload,extra)
  b.check_materials(platform,content,payload,sums)
  for n,data in stuff.items():ok(data==take(n),'Current trusted template differs from ZIP '+n)
  ok(not any(n.endswith(('.debug','.pdb','.aep','.aex')) for n in files),'Unexpected debug or project data')
  if platform=='win':
   for name in b.ACTIONS:
    cmd=take(name+'.cmd')
    ok(cmd.startswith(b'@echo off\r\n') and b'\n' not in cmd.replace(b'\r\n',b'') and
       b'[Security.Cryptography.SHA256]::Create()' in cmd and b'Get-FileHash' not in cmd and
       b'[IO.File]::OpenRead' in cmd,'Windows bootstrap drift')
 report=b.audit(archive,source,platform,content,None,(identity,payload,sums))
 report.update(guide=markup,installer=sums['Installer/setup.cjs'],sourceFiles=len(common),runtimeFiles=len(runtime))
 return report
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('archive',type=Path)
 parser.add_argument('--source',type=Path,required=True)
 parser.add_argument('--platform',choices=('win','mac'),required=True)
 parser.add_argument('--content',required=True)
 parser.add_argument('--full',action='store_true')
 a=parser.parse_args()
 try:
  report=verify(a.archive,a.source,a.platform,a.content.lower())
  if not a.full:report={k:v for k,v in report.items() if k not in ('payload','mac')}
  print(b.js({'ok':True,**report}))
 except Exception as e:
  print(b.js({'ok':False,'reason':type(e).__name__+': '+str(e)}))
  raise SystemExit(1)
if __name__=='__main__':main()
