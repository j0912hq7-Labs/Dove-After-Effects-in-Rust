#!/usr/bin/env python3
"""Fast negative controls: no real package assembly, no installation, no network."""
import sys
sys.dont_write_bytecode=True
import json,stat,runpy,argparse,zipfile,io,re
from pathlib import Path
import bundle as b
a=b.TOOLS
Guide=runpy.run_path(str(b.HERE/'verify-release.py'))['Guide']
def audit(source,content):
 cases=[]
 def reject(name,job,match):
  try:job()
  except (ValueError,AssertionError) as e:
   b.require(re.search(match,str(e),re.I),name+' wrong reason '+str(e));cases.append({'name':name,'rejected':str(e)[:130]});return
  raise ValueError('Negative control was accepted '+name)
 def archive(*rows):
  packet=io.BytesIO()
  with zipfile.ZipFile(packet,'w') as z:
   for entry in rows:
    name,mode=entry if isinstance(entry,tuple) else (entry,stat.S_IFREG|0o644)
    info=zipfile.ZipInfo('Package/'+name,b.STAMP);info.create_system=3;info.external_attr=mode<<16
    z.writestr(info,b'fixture')
  with zipfile.ZipFile(packet) as z:return a['names_in'](z)
 b.require(set(archive('A','B/file'))=={'A','B/file'},'Valid synthetic ZIP failed')
 for name,parts,match in [
  ('directory traversal',['../elsewhere'],'unsafe path'),('drive and ADS',['C:/elsewhere'],'unsafe path'),
  ('trailing dot',['ab./cd'],'unsafe path'),
  ('empty segment',['a//b'],'unsafe path'),('case collision',['A','a'],'duplicate'),
  ('normalized unicode collision',['e\u0301.txt','\u00e9.txt'],'duplicate'),
  ('same file and parent',['a','a/b'],'collision'),
  ('symlink',[('bin/model',stat.S_IFLNK|0o755)],'regular file'),
  ('write by others',[('bin/win/node/node.exe',stat.S_IFREG|0o666)],'unsafe mode'),
  ('SUID',[('bin/mac/node/arm64/node',stat.S_IFREG|0o4755)],'unsafe mode')]:
   reject(name,lambda:archive(*parts),match)
 reject('Windows separator lexical check',lambda:a['normalized']('dir\\file'),'unsafe path')
 files=b.tree(source)
 lookup=lambda name:(source/name).read_bytes()
 def manifest(reader=lookup,known=set(files),wanted=content):
  return a['manifest'](reader,known,'DoveRust',wanted)
 ident=manifest()
 reject('wrong content id',lambda:manifest(wanted='ffffffff' if content!='ffffffff' else '00000000'),'differs')
 reject('extra debug file',lambda:manifest(known=set(files)|{'.debug'}),'debug')
 reject('unknown file',lambda:manifest(known=set(files)|{'js/foreign.js'}),'incomplete')
 reject('missing bootstrap target',lambda:manifest(known=set(files)-{'wasm/engine.wasm'}),'bootstrap')
 reject('version mismatch',lambda:manifest(lambda k:lookup(k).replace(b'3.4.0',b'9.9.9') if k=='CSXS/manifest.xml' else lookup(k)),'identity')
 reject('bundle identity mismatch',lambda:manifest(lambda k:lookup(k).replace(b'com.local.dove.rust',b'com.local.dove.test') if k=='CSXS/manifest.xml' else lookup(k)),'identity')
 reject('injected XML declaration',lambda:manifest(lambda k:b'<!DOCTYPE external>'+lookup(k) if k=='CSXS/manifest.xml' else lookup(k)),'unexpected')
 reject('stale bootstrap component',lambda:manifest(lambda k:lookup(k)+b'\x00' if k=='js/panel.js' else lookup(k)),'bootstrap')
 reject('bootstrap table omitted',lambda:manifest(lambda k:b'' if k=='jsx/bootstrap.jsx' else lookup(k)),'bootstrap')
 guides={}
 for kind in ('win','mac'):
  data=b.guide(kind,content,len(files),133 if kind=='win' else 7).decode('utf8')
  ext='.cmd' if kind=='win' else '.command'
  names={'Notices/README.md','SHA256SUMS.txt'}|{k+ext for k in b.ACTIONS}
  def test_doc(text):
   g=Guide();g.feed(text);g.close();return g.check(names,kind,content)
  guides[kind]=test_doc(data)
  reject(kind+' missing navigation anchor',lambda:test_doc(data.replace('id="help"','id="broken"')),'link')
  reject(kind+' active guide',lambda:test_doc(data.replace('<body>','<body><script></script>')),'active')
  reject(kind+' external guide link',lambda:test_doc(data.replace('href="#help"','href="https://example.invalid"')),'link')
  reject(kind+' wrong action name',lambda:test_doc(data.replace('回退'+ext,'旧入口'+ext)),'entry')
 return dict(schema='static-release-controls-v1',kind='synthetic-archive-and-real-source',identity=ident,negativeTests=len(cases),
  refused=cases,guide=guides,physicalPackageTested=False,appleExecutionTested=False)
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--source',type=Path,required=True);p.add_argument('--content',required=True)
 args=p.parse_args()
 print(json.dumps(audit(args.source,args.content),ensure_ascii=False,indent=2))
